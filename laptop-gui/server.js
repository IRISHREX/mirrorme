const http = require('http');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { exec } = require('child_process');
const express = require('express');
const QRCode = require('qrcode');
const { WebSocketServer, WebSocket } = require('ws');

const DEFAULT_PORT = Number(process.env.PORT) || 4789;
const MAX_DEVICES = 4;
const NO_OPEN = process.argv.includes('--no-open');

function normalizeIp(rawIp) {
  if (!rawIp) return '';
  if (rawIp.startsWith('::ffff:')) return rawIp.slice(7);
  return rawIp;
}

function isLoopbackIp(rawIp) {
  const ip = normalizeIp(rawIp);
  return ip === '127.0.0.1' || ip === '::1';
}

function ipv4ToInt(ip) {
  const parts = String(ip).split('.').map((p) => Number(p));
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
    return null;
  }
  return (((parts[0] << 24) >>> 0) + (parts[1] << 16) + (parts[2] << 8) + parts[3]) >>> 0;
}

function isPrivateIPv4(rawIp) {
  const ip = normalizeIp(rawIp);
  const num = ipv4ToInt(ip);
  if (num === null) return false;
  if ((num & 0xff000000) >>> 0 === 0x0a000000) return true; // 10.0.0.0/8
  if ((num & 0xfff00000) >>> 0 === 0xac100000) return true; // 172.16.0.0/12
  if ((num & 0xffff0000) >>> 0 === 0xc0a80000) return true; // 192.168.0.0/16
  if ((num & 0xff000000) >>> 0 === 0x7f000000) return true; // 127.0.0.0/8
  return false;
}

function isSameSubnet(clientIp, hostIp, netmask) {
  const c = ipv4ToInt(normalizeIp(clientIp));
  const h = ipv4ToInt(normalizeIp(hostIp));
  const m = ipv4ToInt(netmask || '255.255.255.0');
  if (c === null || h === null || m === null) return false;
  return ((c & m) >>> 0) === ((h & m) >>> 0);
}

function getLocalIPv4Interfaces() {
  const nets = os.networkInterfaces();
  const candidates = [];
  for (const [name, addrs] of Object.entries(nets)) {
    for (const addr of addrs || []) {
      if (addr.family === 'IPv4' && !addr.internal && isPrivateIPv4(addr.address)) {
        const isVirtual = /virtual|vmware|vbox|hyper-v|wsl|docker|vethernet|loopback/i.test(name);
        const isWifi = /wi-fi|wlan|wireless/i.test(name);
        candidates.push({
          name,
          address: addr.address,
          netmask: addr.netmask || '255.255.255.0',
          score: 10 + (isVirtual ? -12 : 5) + (isWifi ? 6 : 0),
        });
      }
    }
  }
  candidates.sort((a, b) => b.score - a.score);
  return candidates;
}

function generateToken() {
  return crypto.randomBytes(16).toString('hex');
}

function tokensEqual(a, b) {
  const expected = Buffer.from(String(a || ''), 'utf8');
  const provided = Buffer.from(String(b || ''), 'utf8');
  return expected.length > 0 && expected.length === provided.length && crypto.timingSafeEqual(expected, provided);
}

function openBrowser(url) {
  if (NO_OPEN) return;
  const platform = process.platform;
  const cmd =
    platform === 'win32'
      ? `start "" "${url}"`
      : platform === 'darwin'
      ? `open "${url}"`
      : `xdg-open "${url}"`;
  exec(cmd, () => {});
}

function createDeviceSlot(id) {
  return {
    id,
    token: generateToken(),
    phoneSocket: null,
    phoneInfo: null,
    phoneState: 'idle',
    phoneStateMessage: '',
    lastDisconnectReason: '',
    lastDisconnectUnexpected: false,
    stoppedByUser: false,
    lastAppliedConfig: null,
    viewerSockets: new Set(),
  };
}

function createMirrorServer(options = {}) {
  const requestedPort = options.port !== undefined ? Number(options.port) : DEFAULT_PORT;
  const autoOpenBrowser = options.autoOpenBrowser !== undefined ? options.autoOpenBrowser : true;

  let activePort = requestedPort;
  let selectedHost = null;
  const slots = Array.from({ length: MAX_DEVICES }, (_, idx) => createDeviceSlot(idx + 1));

  function getSlot(slotId) {
    const num = Number(slotId);
    if (!Number.isInteger(num) || num < 1 || num > MAX_DEVICES) return slots[0];
    return slots[num - 1];
  }

  function getActiveInterface() {
    const list = getLocalIPv4Interfaces();
    if (selectedHost) {
      const found = list.find((i) => i.address === selectedHost);
      if (found) return found;
    }
    return list[0] || { name: 'Loopback', address: '127.0.0.1', netmask: '255.0.0.0', score: 0 };
  }

  function isAllowedPhoneIp(remoteIp) {
    if (isLoopbackIp(remoteIp)) return true;
    const ip = normalizeIp(remoteIp);
    if (!isPrivateIPv4(ip)) return false;
    const active = getActiveInterface();
    if (active.address === '127.0.0.1') return false;
    return isSameSubnet(ip, active.address, active.netmask);
  }

  function buildPairingPayload(slot) {
    const active = getActiveInterface();
    return {
      v: 1,
      app: 'phone-mirror',
      host: active.address,
      port: activePort,
      token: slot.token,
      name: `${os.hostname()} #${slot.id}`,
      slot: slot.id,
    };
  }

  function broadcastToSlotViewers(slot, message) {
    const serialized = typeof message === 'string' ? message : JSON.stringify(message);
    for (const client of slot.viewerSockets) {
      if (client.readyState === WebSocket.OPEN) {
        client.send(serialized);
      }
    }
  }

  function broadcastBinaryToSlotViewers(slot, buffer) {
    for (const client of slot.viewerSockets) {
      // Allow higher burst headroom for 1080p HD frames without dropping socket
      if (client.readyState === WebSocket.OPEN && client.bufferedAmount < 4 * 1024 * 1024) {
        client.send(buffer, { binary: true });
      }
    }
  }

  function resetSlotSession(slot) {
    slot.stoppedByUser = true;
    if (slot.phoneSocket && slot.phoneSocket.readyState === WebSocket.OPEN) {
      try {
        slot.phoneSocket.send(JSON.stringify({ type: 'control', action: 'stop' }));
      } catch {}
      try {
        slot.phoneSocket.close(1000, 'Session regenerated');
      } catch {}
    }
    slot.token = generateToken();
    slot.phoneSocket = null;
    slot.phoneInfo = null;
    slot.phoneState = 'idle';
    slot.phoneStateMessage = '';
    slot.lastDisconnectReason = '';
    slot.lastDisconnectUnexpected = false;
    slot.lastAppliedConfig = null;
    broadcastToSlotViewers(slot, { type: 'session-updated', slot: slot.id, token: slot.token });
  }

  const app = express();
  app.disable('x-powered-by');

  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'no-referrer');
    // Allow wss:/ws: connections to configured relay servers & LAN senders in Online / GUI-to-GUI modes
    res.setHeader(
      'Content-Security-Policy',
      "default-src 'self'; img-src 'self' data: blob:; media-src 'self' blob:; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self' ws: wss: http://127.0.0.1:* http://localhost:*"
    );
    next();
  });

  // STRICT loopback-only access for GUI & pairing API
  app.use((req, res, next) => {
    if (!isLoopbackIp(req.socket.remoteAddress)) {
      res.status(403).type('text/plain').send('Forbidden: Biomechasoft GUI is restricted to this laptop only.');
      return;
    }
    next();
  });

  app.use(express.json({ limit: '16kb' }));
  app.use(express.static(path.join(__dirname, 'public')));

  app.get('/api/session', async (_req, res) => {
    try {
      const interfaces = getLocalIPv4Interfaces();
      const active = getActiveInterface();
      const slotPayloads = await Promise.all(
        slots.map(async (slot) => {
          const payload = buildPairingPayload(slot);
          const qrDataUrl = await QRCode.toDataURL(JSON.stringify(payload), {
            width: 300,
            margin: 2,
            errorCorrectionLevel: 'M',
            color: { dark: '#0f172a', light: '#ffffff' },
          });
          return {
            id: slot.id,
            payload,
            qrDataUrl,
            phoneConnected: Boolean(slot.phoneSocket && slot.phoneSocket.readyState === WebSocket.OPEN),
            phoneInfo: slot.phoneInfo,
            phoneState: slot.phoneState,
            phoneStateMessage: slot.phoneStateMessage,
            lastDisconnectReason: slot.lastDisconnectReason,
            lastDisconnectUnexpected: slot.lastDisconnectUnexpected,
          };
        })
      );

      const primary = slotPayloads[0];
      res.json({
        maxDevices: MAX_DEVICES,
        slots: slotPayloads,
        payload: primary.payload,
        qrDataUrl: primary.qrDataUrl,
        interfaces,
        security: {
          localOnly: true,
          guiLoopbackOnly: true,
          subnetMask: active.netmask,
          hasLanInterface: active.address !== '127.0.0.1',
        },
        phoneConnected: primary.phoneConnected,
        phoneInfo: primary.phoneInfo,
        phoneState: primary.phoneState,
        phoneStateMessage: primary.phoneStateMessage,
        lastDisconnectReason: primary.lastDisconnectReason,
        lastDisconnectUnexpected: primary.lastDisconnectUnexpected,
      });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  // Generate QR code data URL for Online Relay pairing (purely local, no external calls)
  app.post('/api/qr', async (req, res) => {
    try {
      const { text } = req.body || {};
      if (typeof text !== 'string' || text.length === 0 || text.length > 2048) {
        res.status(400).json({ error: 'Invalid QR text' });
        return;
      }
      const qrDataUrl = await QRCode.toDataURL(text, {
        width: 300,
        margin: 2,
        errorCorrectionLevel: 'M',
        color: { dark: '#0f172a', light: '#ffffff' },
      });
      res.json({ qrDataUrl });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  app.post('/api/session/host', (req, res) => {
    const { host } = req.body || {};
    const list = getLocalIPv4Interfaces();
    if (typeof host === 'string' && list.some((i) => i.address === host)) {
      selectedHost = host;
    }
    res.json({ host: getActiveInterface().address });
  });

  app.post('/api/session/regenerate', (req, res) => {
    const requestedSlot = req.body?.slot;
    if (requestedSlot === 'all') {
      slots.forEach(resetSlotSession);
      res.json({ ok: true, tokens: slots.map((s) => ({ slot: s.id, token: s.token })) });
      return;
    }
    const slot = getSlot(requestedSlot || 1);
    resetSlotSession(slot);
    res.json({ ok: true, slot: slot.id, token: slot.token });
  });

  const server = http.createServer(app);
  // Disable perMessageDeflate for binary JPEG frames: huge CPU & latency win in HD mode
  const wss = new WebSocketServer({
    server,
    path: '/ws',
    maxPayload: 32 * 1024 * 1024,
    perMessageDeflate: false,
  });

  // Gentle heartbeat: tolerates temporary Wi-Fi stalls during HD frame bursts
  const heartbeatInterval = setInterval(() => {
    for (const client of wss.clients) {
      if (client.readyState !== WebSocket.OPEN) continue;
      if (typeof client._missedPongs !== 'number') client._missedPongs = 0;
      if (client._missedPongs >= 3) {
        console.warn('[WS heartbeat] Terminating unresponsive socket after 3 missed pongs');
        try {
          client.terminate();
        } catch {}
        continue;
      }
      client._missedPongs += 1;
      try {
        client.ping();
      } catch {}
    }
  }, 10000);
  heartbeatInterval.unref();

  wss.on('close', () => {
    clearInterval(heartbeatInterval);
  });

  wss.on('connection', (ws, req) => {
    ws._missedPongs = 0;
    ws.on('pong', () => {
      ws._missedPongs = 0;
    });
    try {
      req.socket?.setNoDelay?.(true);
    } catch {}

    const remoteIp = req.socket.remoteAddress || '';
    const url = new URL(req.url, `http://127.0.0.1:${activePort}`);
    const role = url.searchParams.get('role') || 'viewer';
    const token = url.searchParams.get('token') || '';

    if (role === 'phone') {
      if (!isAllowedPhoneIp(remoteIp)) {
        console.warn(`[Blocked phone connection outside local Wi-Fi subnet] ${normalizeIp(remoteIp)}`);
        ws.close(4003, 'Blocked: Only devices on the same local Wi-Fi network are allowed.');
        return;
      }

      const matchedSlot = slots.find((s) => tokensEqual(s.token, token));
      if (!matchedSlot) {
        ws.send(JSON.stringify({ type: 'error', message: 'Invalid or expired session token. Please rescan the QR code.' }));
        ws.close(4001, 'Invalid token');
        return;
      }

      const cleanIp = normalizeIp(remoteIp);
      const deviceName = url.searchParams.get('device') || 'Android Phone';

      // Smart slot assignment:
      // 1. If the matched slot is empty, use it.
      // 2. If the same device/IP is reconnecting to a slot, reuse that slot.
      // 3. If a different live device is already on matchedSlot (e.g. multiple phones scanned the same QR),
      //    route the new phone into the next available empty slot so up to 4 phones can connect at once!
      let slot = matchedSlot;
      const isMatchedBusy =
        matchedSlot.phoneSocket && matchedSlot.phoneSocket.readyState === WebSocket.OPEN;
      const isSameDeviceOnMatched =
        matchedSlot.phoneInfo &&
        matchedSlot.phoneInfo.ip === cleanIp &&
        matchedSlot.phoneInfo.device === deviceName;

      if (isMatchedBusy && !isSameDeviceOnMatched) {
        const existingReconnectSlot = slots.find(
          (s) =>
            s.phoneInfo &&
            s.phoneInfo.ip === cleanIp &&
            s.phoneInfo.device === deviceName
        );
        const freeSlot = slots.find(
          (s) => !s.phoneSocket || s.phoneSocket.readyState !== WebSocket.OPEN
        );
        if (existingReconnectSlot) {
          slot = existingReconnectSlot;
        } else if (freeSlot) {
          slot = freeSlot;
        } else {
          ws.send(JSON.stringify({ type: 'error', message: 'Maximum 4 devices are already connected.' }));
          ws.close(4004, 'Max 4 devices connected');
          return;
        }
      }

      if (slot.phoneSocket && slot.phoneSocket !== ws && slot.phoneSocket.readyState === WebSocket.OPEN) {
        slot.phoneSocket.close(1000, 'Replaced by new connection');
      }

      slot.stoppedByUser = false;
      slot.lastDisconnectReason = '';
      slot.lastDisconnectUnexpected = false;
      slot.phoneSocket = ws;
      slot.phoneInfo = {
        device: deviceName,
        ip: cleanIp,
        connectedAt: Date.now(),
      };
      slot.phoneState = 'connected';
      slot.phoneStateMessage = 'Waiting for permission on phone...';

      console.log(`[Phone connected slot=${slot.id}] ${slot.phoneInfo.device} (${slot.phoneInfo.ip})`);
      broadcastToSlotViewers(slot, {
        type: 'phone-connected',
        slot: slot.id,
        device: slot.phoneInfo.device,
        ip: slot.phoneInfo.ip,
        state: slot.phoneState,
        message: slot.phoneStateMessage,
      });

      if (slot.lastAppliedConfig) {
        try {
          ws.send(JSON.stringify({ type: 'control', action: 'config', ...slot.lastAppliedConfig }));
        } catch {}
      }

      ws.on('message', (data, isBinary) => {
        ws._missedPongs = 0;
        if (isBinary) {
          broadcastBinaryToSlotViewers(slot, data);
          return;
        }
        try {
          const msg = JSON.parse(data.toString());
          if (msg.type === 'status') {
            slot.phoneState = msg.state || slot.phoneState;
            slot.phoneStateMessage = msg.message || '';
            broadcastToSlotViewers(slot, {
              type: 'phone-status',
              slot: slot.id,
              state: slot.phoneState,
              message: slot.phoneStateMessage,
              device: slot.phoneInfo?.device || 'Android Phone',
            });
          } else if (msg.type === 'frame-meta' || msg.type === 'control-response' || msg.type === 'control-revoked') {
            broadcastToSlotViewers(slot, { ...msg, slot: slot.id });
          } else if (msg.type === 'hello') {
            slot.phoneInfo = {
              ...slot.phoneInfo,
              device: msg.device || slot.phoneInfo?.device || 'Android Phone',
              width: msg.width,
              height: msg.height,
            };
            broadcastToSlotViewers(slot, {
              type: 'phone-connected',
              slot: slot.id,
              device: slot.phoneInfo.device,
              ip: slot.phoneInfo.ip,
              width: slot.phoneInfo.width,
              height: slot.phoneInfo.height,
              state: slot.phoneState,
            });
          }
        } catch {
          // Ignore malformed JSON
        }
      });

      ws.on('close', (code, reasonBuf) => {
        if (slot.phoneSocket === ws) {
          const reasonText = reasonBuf ? reasonBuf.toString() : '';
          const unexpected = !slot.stoppedByUser && code !== 1000;
          slot.lastDisconnectUnexpected = unexpected;
          slot.lastDisconnectReason =
            reasonText ||
            (code === 1006
              ? 'Connection dropped (likely Wi-Fi spike in HD mode)'
              : code === 1000
              ? 'Stopped normally'
              : `Disconnected (code ${code})`);

          console.log(`[Phone disconnected slot=${slot.id}] code=${code} reason="${slot.lastDisconnectReason}" unexpected=${unexpected}`);
          slot.phoneSocket = null;
          slot.phoneState = unexpected ? 'error' : 'idle';
          slot.phoneStateMessage = slot.lastDisconnectReason;
          broadcastToSlotViewers(slot, {
            type: 'phone-disconnected',
            slot: slot.id,
            code,
            reason: slot.lastDisconnectReason,
            unexpected,
            device: slot.phoneInfo?.device || 'Android Phone',
          });
          slot.stoppedByUser = false;
        }
      });

      ws.on('error', (err) => {
        console.error(`[Phone WS error slot=${slot.id}]`, err.message);
        slot.lastDisconnectReason = err.message;
        slot.lastDisconnectUnexpected = true;
      });
      return;
    }

    // Viewer WebSocket: STRICT loopback-only
    if (!isLoopbackIp(remoteIp)) {
      console.warn(`[Blocked remote viewer attempt] ${normalizeIp(remoteIp)}`);
      ws.close(4003, 'Forbidden: Viewer GUI is restricted to this laptop only.');
      return;
    }

    const slot = getSlot(url.searchParams.get('slot') || 1);
    slot.viewerSockets.add(ws);

    ws.send(
      JSON.stringify({
        type: 'init',
        slot: slot.id,
        phoneConnected: Boolean(slot.phoneSocket && slot.phoneSocket.readyState === WebSocket.OPEN),
        device: slot.phoneInfo?.device || null,
        ip: slot.phoneInfo?.ip || null,
        width: slot.phoneInfo?.width || null,
        height: slot.phoneInfo?.height || null,
        state: slot.phoneState,
        message: slot.phoneStateMessage,
        lastDisconnectReason: slot.lastDisconnectReason,
        lastDisconnectUnexpected: slot.lastDisconnectUnexpected,
      })
    );

    ws.on('message', (data, isBinary) => {
      if (isBinary) {
        // Forward viewer walkie-talkie 'A' 'U' PCM16LE audio to phone/sender if open
        const buf = Buffer.isBuffer(data) ? data : Buffer.from(data);
        if (
          buf.length > 7 &&
          buf[0] === 0x41 &&
          buf[1] === 0x55 &&
          slot.phoneSocket &&
          slot.phoneSocket.readyState === WebSocket.OPEN &&
          slot.phoneSocket.bufferedAmount < 1024 * 1024
        ) {
          slot.phoneSocket.send(buf, { binary: true });
        }
        return;
      }
      try {
        const msg = JSON.parse(data.toString());
        if (msg.type === 'control') {
          if (msg.action === 'stop') {
            slot.stoppedByUser = true;
          }
          if (msg.action === 'config') {
            slot.lastAppliedConfig = {
              fps: Number(msg.fps) || 15,
              quality: Number(msg.quality) || 65,
              maxWidth: Number(msg.maxWidth) || 720,
            };
          }
          if (slot.phoneSocket && slot.phoneSocket.readyState === WebSocket.OPEN) {
            slot.phoneSocket.send(JSON.stringify(msg));
          }
        } else if (
          msg.type === 'control-request' ||
          msg.type === 'control-release' ||
          msg.type === 'input' ||
          msg.type === 'android-action'
        ) {
          if (slot.phoneSocket && slot.phoneSocket.readyState === WebSocket.OPEN) {
            slot.phoneSocket.send(JSON.stringify(msg));
          }
        }
      } catch {
        // Ignore malformed JSON
      }
    });

    ws.on('close', () => {
      slot.viewerSockets.delete(ws);
    });
  });

  function start() {
    return new Promise((resolve, reject) => {
      server.once('error', reject);
      server.listen(requestedPort, '0.0.0.0', () => {
        server.removeListener('error', reject);
        const addr = server.address();
        activePort = typeof addr === 'object' && addr ? addr.port : requestedPort;
        const active = getActiveInterface();
        const localUrl = `http://127.0.0.1:${activePort}`;
        console.log('');
        console.log('==============================================');
        console.log('  Biomechasoft GUI (LOCAL WI-FI, UP TO 4 DEVICES)');
        console.log(`  GUI (this laptop only): ${localUrl}`);
        console.log(`  Phone LAN endpoint:     ws://${active.address}:${activePort}/ws`);
        console.log(`  Allowed subnet mask:    ${active.netmask}`);
        console.log('==============================================');
        console.log('');
        if (autoOpenBrowser) {
          openBrowser(localUrl);
        }
        resolve({ url: localUrl, port: activePort, host: active.address });
      });
    });
  }

  function stop() {
    clearInterval(heartbeatInterval);
    return new Promise((resolve) => {
      for (const slot of slots) {
        slot.stoppedByUser = true;
        if (slot.phoneSocket && slot.phoneSocket.readyState === WebSocket.OPEN) {
          try {
            slot.phoneSocket.send(JSON.stringify({ type: 'control', action: 'stop' }));
          } catch {}
          try {
            slot.phoneSocket.close(1000, 'Laptop GUI closed');
          } catch {}
        }
        for (const client of slot.viewerSockets) {
          try {
            client.close(1000, 'Server stopping');
          } catch {}
        }
        slot.viewerSockets.clear();
      }
      wss.close(() => {
        server.close(() => resolve());
      });
      setTimeout(() => resolve(), 1000).unref();
    });
  }

  return { start, stop, server };
}

module.exports = { createMirrorServer, isPrivateIPv4, isSameSubnet, isLoopbackIp };

if (require.main === module) {
  const instance = createMirrorServer({ autoOpenBrowser: true });
  instance.start().catch((err) => {
    console.error('Failed to start Biomechasoft server:', err.message);
    process.exit(1);
  });
}
