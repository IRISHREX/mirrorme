const http = require('http');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { exec } = require('child_process');
const express = require('express');
const QRCode = require('qrcode');
const { WebSocketServer, WebSocket } = require('ws');

const PORT = Number(process.env.PORT) || 4789;
const NO_OPEN = process.argv.includes('--no-open');

const app = express();
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

let sessionToken = generateToken();
let selectedHost = null;
let phoneSocket = null;
let phoneInfo = null;
let phoneState = 'idle';
let phoneStateMessage = '';
let viewerSockets = new Set();

function generateToken() {
  return crypto.randomBytes(6).toString('hex');
}

function getLocalIPv4Interfaces() {
  const nets = os.networkInterfaces();
  const candidates = [];
  for (const [name, addrs] of Object.entries(nets)) {
    for (const addr of addrs || []) {
      if (addr.family === 'IPv4' && !addr.internal) {
        const isVirtual = /virtual|vmware|vbox|hyper-v|wsl|docker|vethernet|loopback/i.test(name);
        const isPrivate =
          addr.address.startsWith('192.168.') ||
          addr.address.startsWith('10.') ||
          /^172\.(1[6-9]|2\d|3[0-1])\./.test(addr.address);
        candidates.push({
          name,
          address: addr.address,
          score: (isPrivate ? 10 : 0) + (isVirtual ? -8 : 5) + (/wi-fi|wlan|wireless/i.test(name) ? 4 : 0),
        });
      }
    }
  }
  candidates.sort((a, b) => b.score - a.score);
  return candidates;
}

function getActiveHost() {
  const list = getLocalIPv4Interfaces();
  if (selectedHost && list.some((i) => i.address === selectedHost)) {
    return selectedHost;
  }
  return list[0]?.address || '127.0.0.1';
}

function buildPairingPayload() {
  const host = getActiveHost();
  return {
    v: 1,
    app: 'phone-mirror',
    host,
    port: PORT,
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
    if (client.readyState === WebSocket.OPEN) {
      // Avoid unbounded memory growth if a viewer tab falls behind
      if (client.bufferedAmount < 2 * 1024 * 1024) {
        client.send(buffer, { binary: true });
      }
    }
  }
}

app.get('/api/session', async (_req, res) => {
  try {
    const interfaces = getLocalIPv4Interfaces();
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
      phoneConnected: Boolean(phoneSocket && phoneSocket.readyState === WebSocket.OPEN),
      phoneInfo,
      phoneState,
      phoneStateMessage,
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/session/host', (req, res) => {
  const { host } = req.body || {};
  if (typeof host === 'string' && host.length > 0) {
    selectedHost = host;
  }
  res.json({ host: getActiveHost() });
});

app.post('/api/session/regenerate', (_req, res) => {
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
  broadcastToViewers({ type: 'session-updated', token: sessionToken });
  res.json({ ok: true, token: sessionToken });
});

const server = http.createServer(app);
const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 16 * 1024 * 1024 });

wss.on('connection', (ws, req) => {
  const url = new URL(req.url, `http://127.0.0.1:${PORT}`);
  const role = url.searchParams.get('role') || 'viewer';
  const token = url.searchParams.get('token') || '';

  if (role === 'phone') {
    if (token !== sessionToken) {
      ws.send(JSON.stringify({ type: 'error', message: 'Invalid or expired session token. Please rescan the QR code.' }));
      ws.close(4001, 'Invalid token');
      return;
    }

    // Replace existing phone connection if any
    if (phoneSocket && phoneSocket !== ws && phoneSocket.readyState === WebSocket.OPEN) {
      phoneSocket.close(1000, 'Replaced by new connection');
    }

    phoneSocket = ws;
    phoneInfo = {
      device: url.searchParams.get('device') || 'Android Phone',
      connectedAt: Date.now(),
    };
    phoneState = 'connected';
    phoneStateMessage = 'Waiting for permission on phone...';

    console.log(`[Phone connected] ${phoneInfo.device}`);
    broadcastToViewers({
      type: 'phone-connected',
      device: phoneInfo.device,
      state: phoneState,
      message: phoneStateMessage,
    });

    ws.on('message', (data, isBinary) => {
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
            width: phoneInfo.width,
            height: phoneInfo.height,
            state: phoneState,
          });
        }
      } catch {
        // Ignore malformed JSON
      }
    });

    ws.on('close', () => {
      if (phoneSocket === ws) {
        console.log('[Phone disconnected]');
        phoneSocket = null;
        phoneInfo = null;
        phoneState = 'idle';
        phoneStateMessage = '';
        broadcastToViewers({ type: 'phone-disconnected' });
      }
    });

    ws.on('error', (err) => {
      console.error('[Phone WS error]', err.message);
    });
    return;
  }

  // Browser viewer role (only allow localhost viewers or matching token)
  const remote = req.socket.remoteAddress || '';
  const isLocal = remote === '127.0.0.1' || remote === '::1' || remote === '::ffff:127.0.0.1';
  if (!isLocal && token !== sessionToken) {
    ws.close(4001, 'Unauthorized viewer');
    return;
  }

  viewerSockets.add(ws);
  ws.send(
    JSON.stringify({
      type: 'init',
      phoneConnected: Boolean(phoneSocket && phoneSocket.readyState === WebSocket.OPEN),
      device: phoneInfo?.device || null,
      state: phoneState,
      message: phoneStateMessage,
    })
  );

  ws.on('message', (data, isBinary) => {
    if (isBinary) return;
    try {
      const msg = JSON.parse(data.toString());
      if (msg.type === 'control' && phoneSocket && phoneSocket.readyState === WebSocket.OPEN) {
        phoneSocket.send(JSON.stringify(msg));
      }
    } catch {
      // Ignore malformed JSON
    }
  });

  ws.on('close', () => {
    viewerSockets.delete(ws);
  });
});

function openBrowser(url) {
  if (NO_OPEN) return;
  const platform = process.platform;
  let cmd;
  if (platform === 'win32') {
    cmd = `start "" "${url}"`;
  } else if (platform === 'darwin') {
    cmd = `open "${url}"`;
  } else {
    cmd = `xdg-open "${url}"`;
  }
  exec(cmd, () => {});
}

server.listen(PORT, '0.0.0.0', () => {
  const host = getActiveHost();
  const localUrl = `http://localhost:${PORT}`;
  console.log('');
  console.log('==============================================');
  console.log('  Phone Mirror GUI is running!');
  console.log(`  GUI (open on laptop): ${localUrl}`);
  console.log(`  LAN endpoint:         ws://${host}:${PORT}/ws`);
  console.log('==============================================');
  console.log('');
  openBrowser(localUrl);
});
