const http = require('http');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { exec } = require('child_process');
const express = require('express');
const QRCode = require('qrcode');
const { WebSocketServer, WebSocket } = require('ws');

const DEFAULT_PORT = Number(process.env.PORT) || 4789;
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

function createMirrorServer(options = {}) {
  const requestedPort = Number(options.port) || DEFAULT_PORT;
  const autoOpenBrowser = options.autoOpenBrowser !== undefined ? options.autoOpenBrowser : true;

  let activePort = requestedPort;
  let sessionToken = generateToken();
  let selectedHost = null;
  let phoneSocket = null;
  let phoneInfo = null;
  let phoneState = 'idle';
  let phoneStateMessage = '';
  let lastDisconnectReason = '';
  let lastDisconnectUnexpected = false;
  let stoppedByUser = false;
  let lastAppliedConfig = null;
  const viewerSockets = new Set();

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

  function buildPairingPayload() {
    const active = getActiveInterface();
    return {
      v: 1,
      app: 'phone-mirror',
      host: active.address,
      port: activePort,
      token: sessionToken,
      name: os.hostname(),
    };
  }

  function broadcastToViewers(message) {
    const serialized = typeof message === 'string' ? message : JSON.stringify(message);
    for (const client of viewerSockets) {
      if (client.readyState === WebSocket.OPEN) {
        client.send(serialized);
      }
    }
  }

  function broadcastBinaryToViewers(buffer) {
    for (const client of viewerSockets) {
      // Allow higher burst headroom for 1080p HD frames without dropping socket
      if (client.readyState === WebSocket.OPEN && client.bufferedAmount < 4 * 1024 * 1024) {
        client.send(buffer, { binary: true });
      }
    }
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
      res.status(403).type('text/plain').send('Forbidden: Phone Mirror GUI is restricted to this laptop only.');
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
      const payload = buildPairingPayload();
      const qrDataUrl = await QRCode.toDataURL(JSON.stringify(payload), {
        width: 320,
        margin: 2,
        errorCorrectionLevel: 'M',
        color: {
          dark: '#0f172a',
          light: '#ffffff',
        },
      });
      res.json({
        payload,
        qrDataUrl,
        interfaces,
        security: {
          localOnly: true,
          guiLoopbackOnly: true,
          subnetMask: active.netmask,
          hasLanInterface: active.address !== '127.0.0.1',
        },
        phoneConnected: Boolean(phoneSocket && phoneSocket.readyState === WebSocket.OPEN),
        phoneInfo,
        phoneState,
        phoneStateMessage,
        lastDisconnectReason,
        lastDisconnectUnexpected,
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

  app.post('/api/session/regenerate', (_req, res) => {
    stoppedByUser = true;
    if (phoneSocket && phoneSocket.readyState === WebSocket.OPEN) {
      try {
        phoneSocket.send(JSON.stringify({ type: 'control', action: 'stop' }));
      } catch {}
      phoneSocket.close(1000, 'Session regenerated');
    }
    sessionToken = generateToken();
    phoneSocket = null;
    phoneInfo = null;
    phoneState = 'idle';
    phoneStateMessage = '';
    lastDisconnectReason = '';
    lastDisconnectUnexpected = false;
    lastAppliedConfig = null;
    broadcastToViewers({ type: 'session-updated', token: sessionToken });
    res.json({ ok: true, token: sessionToken });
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
    // Disable Nagle's algorithm for lower frame latency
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

      const expected = Buffer.from(sessionToken, 'utf8');
      const provided = Buffer.from(token, 'utf8');
      const tokenOk = expected.length === provided.length && crypto.timingSafeEqual(expected, provided);
      if (!tokenOk) {
        ws.send(JSON.stringify({ type: 'error', message: 'Invalid or expired session token. Please rescan the QR code.' }));
        ws.close(4001, 'Invalid token');
        return;
      }

      if (phoneSocket && phoneSocket !== ws && phoneSocket.readyState === WebSocket.OPEN) {
        phoneSocket.close(1000, 'Replaced by new connection');
      }

      stoppedByUser = false;
      lastDisconnectReason = '';
      lastDisconnectUnexpected = false;
      phoneSocket = ws;
      phoneInfo = {
        device: url.searchParams.get('device') || 'Android Phone',
        ip: normalizeIp(remoteIp),
        connectedAt: Date.now(),
      };
      phoneState = 'connected';
      phoneStateMessage = 'Waiting for permission on phone...';

      console.log(`[Phone connected] ${phoneInfo.device} (${phoneInfo.ip})`);
      broadcastToViewers({
        type: 'phone-connected',
        device: phoneInfo.device,
        ip: phoneInfo.ip,
        state: phoneState,
        message: phoneStateMessage,
      });

      // Re-apply last safe config if the user clicked Safe Mode before reconnecting
      if (lastAppliedConfig) {
        try {
          ws.send(JSON.stringify({ type: 'control', action: 'config', ...lastAppliedConfig }));
        } catch {}
      }

      ws.on('message', (data, isBinary) => {
        ws._missedPongs = 0; // Active incoming frames also prove the socket is alive
        if (isBinary) {
          broadcastBinaryToViewers(data);
          return;
        }
        try {
          const msg = JSON.parse(data.toString());
          if (msg.type === 'status') {
            phoneState = msg.state || phoneState;
            phoneStateMessage = msg.message || '';
            broadcastToViewers({
              type: 'phone-status',
              state: phoneState,
              message: phoneStateMessage,
              device: phoneInfo?.device || 'Android Phone',
            });
          } else if (msg.type === 'frame-meta') {
            broadcastToViewers(msg);
          } else if (msg.type === 'hello') {
            phoneInfo = {
              ...phoneInfo,
              device: msg.device || phoneInfo?.device || 'Android Phone',
              width: msg.width,
              height: msg.height,
            };
            broadcastToViewers({
              type: 'phone-connected',
              device: phoneInfo.device,
              ip: phoneInfo.ip,
              width: phoneInfo.width,
              height: phoneInfo.height,
              state: phoneState,
            });
          }
        } catch {
          // Ignore malformed JSON
        }
      });

      ws.on('close', (code, reasonBuf) => {
        if (phoneSocket === ws) {
          const reasonText = reasonBuf ? reasonBuf.toString() : '';
          const unexpected = !stoppedByUser && code !== 1000;
          lastDisconnectUnexpected = unexpected;
          lastDisconnectReason =
            reasonText ||
            (code === 1006
              ? 'Connection dropped (likely Wi-Fi spike in HD mode)'
              : code === 1000
              ? 'Stopped normally'
              : `Disconnected (code ${code})`);

          console.log(`[Phone disconnected] code=${code} reason="${lastDisconnectReason}" unexpected=${unexpected}`);
          phoneSocket = null;
          phoneState = unexpected ? 'error' : 'idle';
          phoneStateMessage = lastDisconnectReason;
          broadcastToViewers({
            type: 'phone-disconnected',
            code,
            reason: lastDisconnectReason,
            unexpected,
            device: phoneInfo?.device || 'Android Phone',
          });
          stoppedByUser = false;
        }
      });

      ws.on('error', (err) => {
        console.error('[Phone WS error]', err.message);
        lastDisconnectReason = err.message;
        lastDisconnectUnexpected = true;
      });
      return;
    }

    // Viewer WebSocket: STRICT loopback-only
    if (!isLoopbackIp(remoteIp)) {
      console.warn(`[Blocked remote viewer attempt] ${normalizeIp(remoteIp)}`);
      ws.close(4003, 'Forbidden: Viewer GUI is restricted to this laptop only.');
      return;
    }

    viewerSockets.add(ws);
    ws.send(
      JSON.stringify({
        type: 'init',
        phoneConnected: Boolean(phoneSocket && phoneSocket.readyState === WebSocket.OPEN),
        device: phoneInfo?.device || null,
        ip: phoneInfo?.ip || null,
        state: phoneState,
        message: phoneStateMessage,
        lastDisconnectReason,
        lastDisconnectUnexpected,
      })
    );

    ws.on('message', (data, isBinary) => {
      if (isBinary) return;
      try {
        const msg = JSON.parse(data.toString());
        if (msg.type === 'control') {
          if (msg.action === 'stop') {
            stoppedByUser = true;
          }
          if (msg.action === 'config') {
            lastAppliedConfig = {
              fps: Number(msg.fps) || 15,
              quality: Number(msg.quality) || 65,
              maxWidth: Number(msg.maxWidth) || 720,
            };
          }
          if (phoneSocket && phoneSocket.readyState === WebSocket.OPEN) {
            phoneSocket.send(JSON.stringify(msg));
          }
        }
      } catch {
        // Ignore malformed JSON
      }
    });

    ws.on('close', () => {
      viewerSockets.delete(ws);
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
        console.log('  Phone Mirror GUI (LOCAL WI-FI ONLY)');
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
      stoppedByUser = true;
      if (phoneSocket && phoneSocket.readyState === WebSocket.OPEN) {
        try {
          phoneSocket.send(JSON.stringify({ type: 'control', action: 'stop' }));
        } catch {}
        try {
          phoneSocket.close(1000, 'Laptop GUI closed');
        } catch {}
      }
      for (const client of viewerSockets) {
        try {
          client.close(1000, 'Server stopping');
        } catch {}
      }
      viewerSockets.clear();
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
    console.error('Failed to start Phone Mirror server:', err.message);
    process.exit(1);
  });
}
