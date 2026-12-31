const fs = require('fs');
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

function createDeviceSlot(id, initialToken) {
  return {
    id,
    token: initialToken || generateToken(),
    phoneSocket: null,
    phoneInfo: null,
    phoneState: 'idle',
    phoneStateMessage: '',
    lastDisconnectReason: '',
    lastDisconnectUnexpected: false,
    stoppedByUser: false,
    lastAppliedConfig: null,
    lastFrameBuffer: null,
    lastFrameAt: 0,
    lastUiTree: null,
    lastUiTreeAt: 0,
    uiTreeWaiters: [],
    lastTelemetry: null,
    lastTelemetryAt: 0,
    telemetryWaiters: [],
    controlAllowed: false,
    viewerSockets: new Set(),
  };
}

function createMirrorServer(options = {}) {
  const requestedPort = options.port !== undefined ? Number(options.port) : DEFAULT_PORT;
  const autoOpenBrowser = options.autoOpenBrowser !== undefined ? options.autoOpenBrowser : true;

  let activePort = requestedPort;
  let selectedHost = null;
  let lanShareToken = options.lanShareToken || generateToken();
  let lanShareSender = null;
  const lanShareViewers = new Set();
  const initialSlotTokens = Array.isArray(options.slotTokens) ? options.slotTokens : [];
  const slots = Array.from({ length: MAX_DEVICES }, (_, idx) => createDeviceSlot(idx + 1, initialSlotTokens[idx]));

  // Semantic Macro Record & Replay Engine (#2)
  const macros = new Map();
  let recordingMacroName = null;
  let recordingSteps = [];
  function recordMacroStep(step) {
    if (!recordingMacroName) return;
    if (recordingSteps.length < 200) {
      recordingSteps.push({ ...step, ts: Date.now() });
    }
  }

  // Tamper-Evident Hash-Chained JSONL Audit Log (#3 Security & Compliance)
  const AUDIT_DIR = path.join(os.homedir(), '.biomechasoft');
  const AUDIT_PATH = path.join(AUDIT_DIR, 'audit.jsonl');
  let auditSeq = 0;
  let auditPrevHash = '0'.repeat(64);
  try {
    if (fs.existsSync(AUDIT_PATH)) {
      const lines = fs.readFileSync(AUDIT_PATH, 'utf8').trim().split('\n').filter(Boolean);
      if (lines.length > 0) {
        const last = JSON.parse(lines[lines.length - 1]);
        auditSeq = Number(last.seq) || lines.length;
        auditPrevHash = String(last.hash || auditPrevHash);
      }
    }
  } catch {}

  function redactDetails(obj) {
    if (!obj || typeof obj !== 'object') return obj;
    const out = {};
    for (const [k, v] of Object.entries(obj)) {
      if (/pass|secret|token|pin|text|otp/i.test(k)) {
        out[k] = '[REDACTED]';
      } else {
        out[k] = v;
      }
    }
    return out;
  }

  function appendAuditLog(slotId, event, details = {}) {
    try {
      fs.mkdirSync(AUDIT_DIR, { recursive: true });
      auditSeq += 1;
      const entry = {
        seq: auditSeq,
        ts: new Date().toISOString(),
        slot: slotId || 0,
        event: String(event || ''),
        details: redactDetails(details),
        prevHash: auditPrevHash,
      };
      const hash = crypto.createHash('sha256').update(JSON.stringify(entry)).digest('hex');
      entry.hash = hash;
      auditPrevHash = hash;
      fs.appendFileSync(AUDIT_PATH, `${JSON.stringify(entry)}\n`, 'utf8');
    } catch {}
  }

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
      relayUrl: options.relayUrl || 'wss://biomechasoft-relay.onrender.com',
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
    if (typeof options.onSlotTokenChange === 'function') {
      try { options.onSlotTokenChange(slot.id, slot.token); } catch {}
    }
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

  // Persistent LAN PC Share session (so phones can view/control this laptop over Local Wi-Fi)
  app.get('/api/share-session', async (_req, res) => {
    try {
      const active = getActiveInterface();
      const payload = {
        v: 1,
        mode: 'lan-pc',
        host: active.address,
        port: activePort,
        token: lanShareToken,
        name: os.hostname(),
        hostType: 'laptop',
      };
      const qrDataUrl = await QRCode.toDataURL(JSON.stringify(payload), {
        width: 280,
        margin: 2,
        errorCorrectionLevel: 'M',
        color: { dark: '#0f172a', light: '#ffffff' },
      });
      res.json({
        payload,
        qrDataUrl,
        viewerCount: lanShareViewers.size,
      });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  app.post('/api/share-session/regenerate', (_req, res) => {
    lanShareToken = generateToken();
    if (typeof options.onLanShareTokenChange === 'function') {
      try { options.onLanShareTokenChange(lanShareToken); } catch {}
    }
    for (const v of lanShareViewers) {
      try { v.close(1000, 'LAN share token regenerated'); } catch {}
    }
    lanShareViewers.clear();
    res.json({ ok: true, token: lanShareToken });
  });

  // --- Loopback-only AI Connector API (Strictly consent-gated by phone Allow Control) ---
  app.get('/api/ai/status', (_req, res) => {
    res.json({
      ok: true,
      maxDevices: MAX_DEVICES,
      slots: slots.map((s) => ({
        id: s.id,
        connected: Boolean(s.phoneSocket && s.phoneSocket.readyState === WebSocket.OPEN),
        device: s.phoneInfo?.device || null,
        ip: s.phoneInfo?.ip || null,
        state: s.phoneState,
        width: s.phoneInfo?.width || null,
        height: s.phoneInfo?.height || null,
        hasFrame: Boolean(s.lastFrameBuffer),
        lastFrameAt: s.lastFrameAt,
        controlAllowed: Boolean(s.controlAllowed),
      })),
    });
  });

  app.get('/api/ai/frame', (req, res) => {
    const slot = getSlot(req.query.slot || 1);
    if (!slot.lastFrameBuffer) {
      res.status(404).json({ error: `No video frame yet for slot ${slot.id}` });
      return;
    }
    res.setHeader('Content-Type', 'image/jpeg');
    res.setHeader('Cache-Control', 'no-store');
    res.send(slot.lastFrameBuffer);
  });

  app.post('/api/ai/action', (req, res) => {
    const body = req.body || {};
    const slot = getSlot(body.slot || 1);
    const action = String(body.action || '').trim();
    if (!slot.phoneSocket || slot.phoneSocket.readyState !== WebSocket.OPEN) {
      res.status(409).json({ error: `Slot ${slot.id} is not connected.` });
      return;
    }
    const sendPhone = (obj) => slot.phoneSocket.send(JSON.stringify(obj));
    const clamp01 = (v) => Math.max(0, Math.min(1, Number(v) || 0));

    if (action === 'request-control') {
      sendPhone({ type: 'control-request', fromName: String(body.fromName || 'AI Assistant').slice(0, 48) });
      res.json({ ok: true, status: 'control-requested', slot: slot.id });
      return;
    }
    if (action === 'release-control') {
      slot.controlAllowed = false;
      sendPhone({ type: 'control-release' });
      res.json({ ok: true, status: 'control-released', slot: slot.id });
      return;
    }

    if (!slot.controlAllowed) {
      res.status(403).json({
        error: `Control is NOT granted yet on slot ${slot.id}. Send action "request-control" and have the user tap Allow Control on the phone.`,
      });
      return;
    }

    if (action === 'tap') {
      const x = clamp01(body.x ?? 0.5);
      const y = clamp01(body.y ?? 0.5);
      sendPhone({ type: 'input', evt: { t: 'down', b: 'left', x, y } });
      setTimeout(() => {
        if (slot.phoneSocket && slot.phoneSocket.readyState === WebSocket.OPEN && slot.controlAllowed) {
          sendPhone({ type: 'input', evt: { t: 'up', b: 'left', x, y } });
        }
      }, 65);
      res.json({ ok: true, action: 'tap', x, y, slot: slot.id });
      return;
    }
    if (action === 'swipe') {
      const x1 = clamp01(body.x1 ?? 0.5);
      const y1 = clamp01(body.y1 ?? 0.75);
      const x2 = clamp01(body.x2 ?? 0.5);
      const y2 = clamp01(body.y2 ?? 0.25);
      sendPhone({ type: 'input', evt: { t: 'down', b: 'left', x: x1, y: y1 } });
      setTimeout(() => {
        if (slot.phoneSocket && slot.phoneSocket.readyState === WebSocket.OPEN && slot.controlAllowed) {
          sendPhone({ type: 'input', evt: { t: 'up', b: 'left', x: x2, y: y2 } });
        }
      }, 220);
      res.json({ ok: true, action: 'swipe', x1, y1, x2, y2, slot: slot.id });
      return;
    }
    if (action === 'scroll') {
      const d = body.direction === 'up' ? 180 : -180;
      sendPhone({ type: 'input', evt: { t: 'wheel', d } });
      res.json({ ok: true, action: 'scroll', direction: d > 0 ? 'up' : 'down', slot: slot.id });
      return;
    }
    if (action === 'back' || action === 'home' || action === 'recents' || action === 'notifications') {
      sendPhone({ type: 'android-action', global: action });
      res.json({ ok: true, action, slot: slot.id });
      return;
    }
    if (action === 'text') {
      const text = String(body.text || '');
      sendPhone({ type: 'android-action', text });
      res.json({ ok: true, action: 'text', length: text.length, slot: slot.id });
      return;
    }
    if (action === 'key') {
      const key = String(body.key || '');
      if (!key) {
        res.status(400).json({ error: 'Missing key' });
        return;
      }
      sendPhone({ type: 'input', evt: { t: 'key', k: key, down: true } });
      sendPhone({ type: 'input', evt: { t: 'key', k: key, down: false } });
      res.json({ ok: true, action: 'key', key, slot: slot.id });
      return;
    }

    res.status(400).json({ error: `Unknown action: ${action}` });
  });

  // Fast Atomic Tap-and-Grab (tap + wait + return frame in single request)
  app.post('/api/ai/tap-and-grab', async (req, res) => {
    const body = req.body || {};
    const slot = getSlot(body.slot || 1);
    if (!slot.phoneSocket || slot.phoneSocket.readyState !== WebSocket.OPEN) {
      res.status(409).json({ error: `Slot ${slot.id} is not connected.` });
      return;
    }
    if (!slot.controlAllowed) {
      res.status(403).json({ error: `Control is NOT granted yet on slot ${slot.id}.` });
      return;
    }
    const clamp01 = (v) => Math.max(0, Math.min(1, Number(v) || 0));
    const x = clamp01(body.x ?? 0.5);
    const y = clamp01(body.y ?? 0.5);
    const waitMs = Number(body.waitMs) || 180;

    const sendPhone = (obj) => slot.phoneSocket.send(JSON.stringify(obj));
    sendPhone({ type: 'input', evt: { t: 'down', b: 'left', x, y } });
    setTimeout(() => {
      if (slot.phoneSocket && slot.phoneSocket.readyState === WebSocket.OPEN && slot.controlAllowed) {
        sendPhone({ type: 'input', evt: { t: 'up', b: 'left', x, y } });
      }
    }, 50);

    // Wait for frame update
    await new Promise((r) => setTimeout(r, waitMs));

    res.json({
      ok: true,
      action: 'tap-and-grab',
      x,
      y,
      slot: slot.id,
      hasFrame: Boolean(slot.lastFrameBuffer),
      frameBase64: slot.lastFrameBuffer ? slot.lastFrameBuffer.toString('base64') : null,
      frameAt: slot.lastFrameAt,
    });
  });

  // Semantic Accessibility UI Tree (strictly consent-gated)
  app.get('/api/ai/ui-tree', async (req, res) => {
    const slot = getSlot(req.query.slot || 1);
    if (!slot.phoneSocket || slot.phoneSocket.readyState !== WebSocket.OPEN) {
      res.status(409).json({ error: `Slot ${slot.id} is not connected.` });
      return;
    }
    if (!slot.controlAllowed) {
      res.status(403).json({ error: `Control is NOT granted yet on slot ${slot.id}.` });
      return;
    }
    const refresh = req.query.refresh !== '0';
    if (refresh || !slot.lastUiTree) {
      const waitPromise = new Promise((resolve) => {
        const timer = setTimeout(() => {
          slot.uiTreeWaiters = slot.uiTreeWaiters.filter((fn) => fn !== onTree);
          resolve(false);
        }, 1200);
        const onTree = () => {
          clearTimeout(timer);
          resolve(true);
        };
        slot.uiTreeWaiters.push(onTree);
      });
      slot.phoneSocket.send(JSON.stringify({ type: 'android-action', dumpUi: true }));
      await waitPromise;
    }
    if (!slot.lastUiTree) {
      res.status(504).json({ error: 'Timed out waiting for UI tree (requires Biomechasoft Control APK with dumpUi support).' });
      return;
    }
    res.json({ ok: true, slot: slot.id, ts: slot.lastUiTreeAt, count: slot.lastUiTree.length, nodes: slot.lastUiTree });
  });

  // Deterministic tap-by-label using cached/fresh semantic UI tree
  app.post('/api/ai/tap-node', async (req, res) => {
    const body = req.body || {};
    const slot = getSlot(body.slot || 1);
    const query = String(body.query || '').trim().toLowerCase();
    if (!query) {
      res.status(400).json({ error: 'Missing query text' });
      return;
    }
    if (!slot.phoneSocket || slot.phoneSocket.readyState !== WebSocket.OPEN) {
      res.status(409).json({ error: `Slot ${slot.id} is not connected.` });
      return;
    }
    if (!slot.controlAllowed) {
      res.status(403).json({ error: `Control is NOT granted yet on slot ${slot.id}.` });
      return;
    }
    const nodes = Array.isArray(slot.lastUiTree) ? slot.lastUiTree : [];
    const match = nodes.find((n) =>
      String(n.text || '').toLowerCase().includes(query) ||
      String(n.desc || '').toLowerCase().includes(query) ||
      String(n.id || '').toLowerCase().includes(query)
    );
    if (!match) {
      res.status(404).json({ error: `No node matching "${query}" in latest UI tree. Call GET /api/ai/ui-tree?slot=${slot.id} first.` });
      return;
    }
    const x = Math.max(0, Math.min(1, Number(match.cx) || 0.5));
    const y = Math.max(0, Math.min(1, Number(match.cy) || 0.5));
    slot.phoneSocket.send(JSON.stringify({ type: 'input', evt: { t: 'down', b: 'left', x, y } }));
    setTimeout(() => {
      if (slot.phoneSocket && slot.phoneSocket.readyState === WebSocket.OPEN && slot.controlAllowed) {
        slot.phoneSocket.send(JSON.stringify({ type: 'input', evt: { t: 'up', b: 'left', x, y } }));
      }
    }, 55);
    res.json({ ok: true, slot: slot.id, matched: match, x, y });
    recordMacroStep({ kind: 'tap-node', query });
  });

  // Bidirectional Clipboard Sync / Paste-to-Remote (consent-gated)
  app.post('/api/ai/clipboard', (req, res) => {
    const body = req.body || {};
    const slot = getSlot(body.slot || 1);
    const text = String(body.text || '').slice(0, 8192);
    if (!text) {
      res.status(400).json({ error: 'Missing text' });
      return;
    }
    if (!slot.phoneSocket || slot.phoneSocket.readyState !== WebSocket.OPEN) {
      res.status(409).json({ error: `Slot ${slot.id} is not connected.` });
      return;
    }
    if (!slot.controlAllowed) {
      res.status(403).json({ error: `Control is NOT granted yet on slot ${slot.id}.` });
      return;
    }
    slot.phoneSocket.send(JSON.stringify({ type: 'clipboard-sync', text, autoPaste: Boolean(body.autoPaste) }));
    recordMacroStep({ kind: 'clipboard', text, autoPaste: Boolean(body.autoPaste) });
    res.json({ ok: true, slot: slot.id, length: text.length, autoPaste: Boolean(body.autoPaste) });
  });

  // Record & Replay Semantic Macro Engine (#2)
  app.post('/api/ai/macro/start', (req, res) => {
    const name = String(req.body?.name || '').trim().slice(0, 64);
    if (!name) {
      res.status(400).json({ error: 'Macro name required' });
      return;
    }
    recordingMacroName = name;
    recordingSteps = [];
    res.json({ ok: true, recording: name });
  });

  app.post('/api/ai/macro/stop', (_req, res) => {
    if (!recordingMacroName) {
      res.status(409).json({ error: 'No macro is currently recording' });
      return;
    }
    const name = recordingMacroName;
    const steps = recordingSteps.slice();
    macros.set(name, steps);
    recordingMacroName = null;
    recordingSteps = [];
    res.json({ ok: true, saved: name, stepCount: steps.length });
  });

  app.get('/api/ai/macro/list', (_req, res) => {
    res.json({
      ok: true,
      recording: recordingMacroName,
      macros: Array.from(macros.entries()).map(([name, steps]) => ({ name, stepCount: steps.length })),
    });
  });

  app.post('/api/ai/macro/play', async (req, res) => {
    const name = String(req.body?.name || '').trim();
    const slot = getSlot(req.body?.slot || 1);
    const steps = macros.get(name);
    if (!steps) {
      res.status(404).json({ error: `Macro "${name}" not found` });
      return;
    }
    if (!slot.phoneSocket || slot.phoneSocket.readyState !== WebSocket.OPEN) {
      res.status(409).json({ error: `Slot ${slot.id} is not connected.` });
      return;
    }
    if (!slot.controlAllowed) {
      res.status(403).json({ error: `Control is NOT granted yet on slot ${slot.id}.` });
      return;
    }
    const sendPhone = (obj) => slot.phoneSocket.send(JSON.stringify(obj));
    for (const step of steps) {
      if (!slot.phoneSocket || slot.phoneSocket.readyState !== WebSocket.OPEN || !slot.controlAllowed) break;
      if (step.kind === 'tap') {
        sendPhone({ type: 'input', evt: { t: 'down', b: 'left', x: step.x, y: step.y } });
        await new Promise((r) => setTimeout(r, 60));
        sendPhone({ type: 'input', evt: { t: 'up', b: 'left', x: step.x, y: step.y } });
      } else if (step.kind === 'tap-node' && Array.isArray(slot.lastUiTree)) {
        const q = String(step.query || '').toLowerCase();
        const match = slot.lastUiTree.find((n) =>
          String(n.text || '').toLowerCase().includes(q) ||
          String(n.desc || '').toLowerCase().includes(q) ||
          String(n.id || '').toLowerCase().includes(q)
        );
        if (match) {
          const x = Math.max(0, Math.min(1, Number(match.cx) || 0.5));
          const y = Math.max(0, Math.min(1, Number(match.cy) || 0.5));
          sendPhone({ type: 'input', evt: { t: 'down', b: 'left', x, y } });
          await new Promise((r) => setTimeout(r, 60));
          sendPhone({ type: 'input', evt: { t: 'up', b: 'left', x, y } });
        }
      } else if (step.kind === 'clipboard') {
        sendPhone({ type: 'clipboard-sync', text: step.text, autoPaste: Boolean(step.autoPaste) });
      } else if (step.kind === 'global') {
        sendPhone({ type: 'android-action', global: step.action });
      }
      await new Promise((r) => setTimeout(r, 180));
    }
    res.json({ ok: true, played: name, slot: slot.id, stepCount: steps.length });
    appendAuditLog(slot.id, 'macro-play', { name, stepCount: steps.length });
  });

  // #1 ADB-Less UI Selector Exporter (tap-node, Appium, Maestro)
  app.get('/api/ai/selectors', (req, res) => {
    const slot = getSlot(req.query.slot || 1);
    const nodes = Array.isArray(slot.lastUiTree) ? slot.lastUiTree : [];
    const selectors = nodes.map((n, idx) => {
      const label = n.text || n.desc || n.id || '';
      return {
        index: idx,
        cls: n.cls || '',
        clickable: Boolean(n.clickable),
        cx: n.cx,
        cy: n.cy,
        tapNode: label ? `node ai-connector.js tap-node ${slot.id} "${String(label).replace(/"/g, '\\"')}"` : null,
        appium: n.id ? `~${n.id}` : n.desc ? `~${n.desc}` : n.text ? `//*[@text="${n.text}"]` : null,
        maestro: n.id ? { id: n.id } : n.text ? { text: n.text } : null,
      };
    });
    res.json({ ok: true, slot: slot.id, count: selectors.length, selectors });
  });

  // #2 Non-Root Device Telemetry & #4 AppSec Triage
  async function fetchSlotTelemetry(slot, refresh = true) {
    if (refresh || !slot.lastTelemetry) {
      const waitPromise = new Promise((resolve) => {
        const timer = setTimeout(() => {
          slot.telemetryWaiters = slot.telemetryWaiters.filter((fn) => fn !== onData);
          resolve(false);
        }, 1400);
        const onData = () => {
          clearTimeout(timer);
          resolve(true);
        };
        slot.telemetryWaiters.push(onData);
      });
      slot.phoneSocket.send(JSON.stringify({ type: 'android-action', getTelemetry: true }));
      await waitPromise;
    }
    return slot.lastTelemetry;
  }

  app.get('/api/ai/telemetry', async (req, res) => {
    const slot = getSlot(req.query.slot || 1);
    if (!slot.phoneSocket || slot.phoneSocket.readyState !== WebSocket.OPEN) {
      res.status(409).json({ error: `Slot ${slot.id} is not connected.` });
      return;
    }
    if (!slot.controlAllowed) {
      res.status(403).json({ error: `Control is NOT granted yet on slot ${slot.id}.` });
      return;
    }
    const data = await fetchSlotTelemetry(slot, req.query.refresh !== '0');
    if (!data) {
      res.status(504).json({ error: 'Timed out waiting for telemetry (requires updated Control APK).' });
      return;
    }
    res.json({ ok: true, slot: slot.id, ts: slot.lastTelemetryAt, telemetry: data });
  });

  app.get('/api/ai/appsec', async (req, res) => {
    const slot = getSlot(req.query.slot || 1);
    if (!slot.phoneSocket || slot.phoneSocket.readyState !== WebSocket.OPEN) {
      res.status(409).json({ error: `Slot ${slot.id} is not connected.` });
      return;
    }
    if (!slot.controlAllowed) {
      res.status(403).json({ error: `Control is NOT granted yet on slot ${slot.id}.` });
      return;
    }
    const data = await fetchSlotTelemetry(slot, req.query.refresh !== '0');
    if (!data) {
      res.status(504).json({ error: 'Timed out waiting for AppSec telemetry.' });
      return;
    }
    res.json({
      ok: true,
      slot: slot.id,
      appsec: {
        foregroundPkg: data.foregroundPkg || '',
        androidVersion: data.androidVersion || '',
        vpnActive: Boolean(data.vpnActive),
        proxyConfigured: Boolean(data.proxyHost),
        proxyHost: data.proxyHost || '',
        proxyPort: data.proxyPort || '',
        userCaCertCount: Number(data.userCaCertCount) || 0,
      },
    });
  });

  // #2 1-Click Incident Bundle (screenshot + UI tree + telemetry + audit tail)
  app.post('/api/ai/incident-bundle', async (req, res) => {
    const slot = getSlot(req.body?.slot || 1);
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const dir = path.join(os.tmpdir(), 'biomechasoft-incidents', `slot${slot.id}-${stamp}`);
    fs.mkdirSync(dir, { recursive: true });
    const files = [];
    if (slot.lastFrameBuffer) {
      fs.writeFileSync(path.join(dir, 'screenshot.jpg'), slot.lastFrameBuffer);
      files.push('screenshot.jpg');
    }
    if (slot.lastUiTree) {
      fs.writeFileSync(path.join(dir, 'ui-tree.json'), JSON.stringify(slot.lastUiTree, null, 2));
      files.push('ui-tree.json');
    }
    if (slot.lastTelemetry) {
      fs.writeFileSync(path.join(dir, 'telemetry.json'), JSON.stringify(slot.lastTelemetry, null, 2));
      files.push('telemetry.json');
    }
    if (fs.existsSync(AUDIT_PATH)) {
      const tail = fs.readFileSync(AUDIT_PATH, 'utf8').trim().split('\n').slice(-100).join('\n');
      fs.writeFileSync(path.join(dir, 'audit-tail.jsonl'), `${tail}\n`);
      files.push('audit-tail.jsonl');
    }
    appendAuditLog(slot.id, 'incident-bundle', { files });
    res.json({ ok: true, slot: slot.id, bundleDir: dir, files });
  });

  // #3 Audit Log Viewer & SHA-256 Chain Verifier
  app.get('/api/ai/audit', (req, res) => {
    const limit = Math.max(1, Math.min(200, Number(req.query.limit) || 50));
    if (!fs.existsSync(AUDIT_PATH)) {
      res.json({ ok: true, count: 0, path: AUDIT_PATH, entries: [] });
      return;
    }
    const lines = fs.readFileSync(AUDIT_PATH, 'utf8').trim().split('\n').filter(Boolean);
    const entries = lines.slice(-limit).map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean);
    res.json({ ok: true, count: entries.length, total: lines.length, path: AUDIT_PATH, entries });
  });

  app.get('/api/ai/audit/verify', (_req, res) => {
    if (!fs.existsSync(AUDIT_PATH)) {
      res.json({ ok: true, valid: true, entries: 0, message: 'No audit entries yet.' });
      return;
    }
    const lines = fs.readFileSync(AUDIT_PATH, 'utf8').trim().split('\n').filter(Boolean);
    let expectedPrev = '0'.repeat(64);
    for (let i = 0; i < lines.length; i += 1) {
      const parsed = JSON.parse(lines[i]);
      const { hash, ...body } = parsed;
      if (parsed.prevHash !== expectedPrev) {
        res.json({ ok: true, valid: false, brokenAtLine: i + 1, reason: 'prevHash mismatch' });
        return;
      }
      const recomputed = crypto.createHash('sha256').update(JSON.stringify(body)).digest('hex');
      if (recomputed !== hash) {
        res.json({ ok: true, valid: false, brokenAtLine: i + 1, reason: 'hash mismatch (tampered)' });
        return;
      }
      expectedPrev = hash;
    }
    res.json({ ok: true, valid: true, entries: lines.length, tipHash: expectedPrev });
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

    // LAN PC Share: Laptop GUI sends frames (loopback-only) -> trusted phone views/controls on same Wi-Fi
    if (role === 'lan-sender') {
      if (!isLoopbackIp(remoteIp) || !tokensEqual(lanShareToken, token)) {
        ws.close(4003, 'Forbidden: LAN sender is loopback-only.');
        return;
      }
      if (lanShareSender && lanShareSender !== ws && lanShareSender.readyState === WebSocket.OPEN) {
        try { lanShareSender.close(1000, 'Replaced'); } catch {}
      }
      lanShareSender = ws;
      ws.on('message', (data, isBinary) => {
        ws._missedPongs = 0;
        for (const viewer of lanShareViewers) {
          if (viewer.readyState !== WebSocket.OPEN) continue;
          if (isBinary) {
            if (viewer.bufferedAmount < 4 * 1024 * 1024) viewer.send(data, { binary: true });
          } else {
            viewer.send(data.toString());
          }
        }
      });
      ws.on('close', () => {
        if (lanShareSender === ws) {
          lanShareSender = null;
          for (const viewer of lanShareViewers) {
            if (viewer.readyState === WebSocket.OPEN) {
              viewer.send(JSON.stringify({ type: 'phone-disconnected', reason: 'Laptop stopped sharing' }));
            }
          }
        }
      });
      return;
    }

    if (role === 'lan-viewer') {
      if (!isAllowedPhoneIp(remoteIp)) {
        ws.close(4003, 'Blocked: Only devices on the same local Wi-Fi network are allowed.');
        return;
      }
      if (!tokensEqual(lanShareToken, token)) {
        ws.close(4001, 'Invalid LAN share token.');
        return;
      }
      const viewerDevice = url.searchParams.get('device') || 'Phone';
      lanShareViewers.add(ws);
      ws.send(JSON.stringify({ type: 'relay-ready', mode: 'lan-pc' }));
      if (lanShareSender && lanShareSender.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ type: 'phone-connected', device: os.hostname(), mode: 'lan-pc' }));
        lanShareSender.send(JSON.stringify({ type: 'lan-viewer-joined', device: viewerDevice }));
      }
      ws.on('message', (data, isBinary) => {
        ws._missedPongs = 0;
        if (!lanShareSender || lanShareSender.readyState !== WebSocket.OPEN) return;
        if (isBinary) {
          const buf = Buffer.isBuffer(data) ? data : Buffer.from(data);
          if (buf.length > 7 && buf[0] === 0x41 && buf[1] === 0x55 && lanShareSender.bufferedAmount < 1024 * 1024) {
            lanShareSender.send(buf, { binary: true });
          }
          return;
        }
        lanShareSender.send(data.toString());
      });
      ws.on('close', () => {
        lanShareViewers.delete(ws);
        if (lanShareViewers.size === 0 && lanShareSender && lanShareSender.readyState === WebSocket.OPEN) {
          lanShareSender.send(JSON.stringify({ type: 'control-release' }));
        }
      });
      return;
    }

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
          // Cache latest JPEG frame (skip 'A' 'U' audio packets) for local AI Connector
          const buf = Buffer.isBuffer(data) ? data : Buffer.from(data);
          if (buf.length > 4 && buf[0] === 0xff && buf[1] === 0xd8) {
            slot.lastFrameBuffer = buf;
            slot.lastFrameAt = Date.now();
          }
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
          } else if (msg.type === 'frame-meta') {
            if (msg.width && msg.height) {
              slot.phoneInfo = { ...slot.phoneInfo, width: msg.width, height: msg.height };
            }
            broadcastToSlotViewers(slot, { ...msg, slot: slot.id });
          } else if (msg.type === 'control-response') {
            slot.controlAllowed = Boolean(msg.accepted);
            broadcastToSlotViewers(slot, { ...msg, slot: slot.id });
          } else if (msg.type === 'control-revoked') {
            slot.controlAllowed = false;
            broadcastToSlotViewers(slot, { ...msg, slot: slot.id });
          } else if (msg.type === 'ui-tree') {
            slot.lastUiTree = Array.isArray(msg.nodes) ? msg.nodes : [];
            slot.lastUiTreeAt = msg.ts || Date.now();
            const waiters = slot.uiTreeWaiters.splice(0);
            for (const fn of waiters) { try { fn(); } catch {} }
          } else if (msg.type === 'telemetry') {
            slot.lastTelemetry = msg.data && typeof msg.data === 'object' ? msg.data : {};
            slot.lastTelemetryAt = msg.ts || Date.now();
            const waiters = slot.telemetryWaiters.splice(0);
            for (const fn of waiters) { try { fn(); } catch {} }
          } else if (msg.type === 'clipboard-sync') {
            if (typeof msg.text === 'string' && msg.text.length <= 8192) {
              broadcastToSlotViewers(slot, { type: 'clipboard-sync', slot: slot.id, text: msg.text });
            }
          } else if (msg.type === 'hello') {
            slot.phoneInfo = {
              ...slot.phoneInfo,
              device: msg.device || slot.phoneInfo?.device || 'Android Phone',
              width: msg.width,
              height: msg.height,
              codec: msg.codec || 'jpeg',
              audioCodec: msg.audioCodec || 'pcm16',
            };
            broadcastToSlotViewers(slot, {
              type: 'phone-connected',
              slot: slot.id,
              device: slot.phoneInfo.device,
              ip: slot.phoneInfo.ip,
              width: slot.phoneInfo.width,
              height: slot.phoneInfo.height,
              codec: slot.phoneInfo.codec,
              audioCodec: slot.phoneInfo.audioCodec,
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
          slot.controlAllowed = false;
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
