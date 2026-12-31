const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { WebSocketServer, WebSocket } = require('ws');

const PUBLIC_DIR = path.join(__dirname, 'public');
const STATIC_ROUTES = {
  '/share': { file: 'share.html', type: 'text/html; charset=utf-8' },
  '/share.html': { file: 'share.html', type: 'text/html; charset=utf-8' },
  '/share.css': { file: 'share.css', type: 'text/css; charset=utf-8' },
  '/share.js': { file: 'share.js', type: 'application/javascript; charset=utf-8' },
};

const PORT = Number(process.env.PORT) || 8080;
const MAX_SESSIONS = 500;
const MAX_PRESENCE = 2000;
const sessions = new Map(); // code -> { pin, viewer, sender, createdAt, senderDevice }
const presence = new Map(); // deviceId -> { ws, token, name, connectedAt }

function normalizeCode(raw) {
  return String(raw || '').replace(/\D/g, '').slice(0, 12);
}

function safeEqual(a, b) {
  const ba = Buffer.from(String(a || ''), 'utf8');
  const bb = Buffer.from(String(b || ''), 'utf8');
  return ba.length === bb.length && crypto.timingSafeEqual(ba, bb);
}

const server = http.createServer((req, res) => {
  const reqUrl = new URL(req.url || '/', `http://localhost:${PORT}`);
  const pathname = reqUrl.pathname;

  if (pathname === '/health' || pathname === '/') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(
      JSON.stringify({
        service: 'Biomechasoft Relay Server',
        status: 'ok',
        activeSessions: sessions.size,
        onlineDevices: presence.size,
      })
    );
    return;
  }

  const staticEntry = STATIC_ROUTES[pathname];
  if (staticEntry) {
    fs.readFile(path.join(PUBLIC_DIR, staticEntry.file), (err, data) => {
      if (err) {
        res.writeHead(404);
        res.end('Not found');
        return;
      }
      res.writeHead(200, {
        'Content-Type': staticEntry.type,
        'X-Content-Type-Options': 'nosniff',
        'Referrer-Policy': 'no-referrer',
      });
      res.end(data);
    });
    return;
  }

  res.writeHead(404);
  res.end('Not found');
});

const wss = new WebSocketServer({
  server,
  path: '/relay',
  maxPayload: 32 * 1024 * 1024,
  perMessageDeflate: false,
});

// Keepalive heartbeat
const heartbeat = setInterval(() => {
  for (const client of wss.clients) {
    if (client.readyState !== WebSocket.OPEN) continue;
    client._missedPongs = (client._missedPongs || 0) + 1;
    if (client._missedPongs >= 3) {
      try {
        client.terminate();
      } catch {}
      continue;
    }
    try {
      client.ping();
    } catch {}
  }
}, 15000);
heartbeat.unref();

wss.on('connection', (ws, req) => {
  ws._missedPongs = 0;
  ws.on('pong', () => {
    ws._missedPongs = 0;
  });
  try {
    req.socket?.setNoDelay?.(true);
  } catch {}

  const url = new URL(req.url, `http://localhost:${PORT}`);
  const role = url.searchParams.get('role'); // 'viewer' | 'sender' | 'register'

  // Persistent GUI-to-GUI presence registration & Ping -> Allow signaling
  if (role === 'register') {
    const deviceId = normalizeCode(url.searchParams.get('deviceId'));
    const token = String(url.searchParams.get('token') || '').trim();
    const name = String(url.searchParams.get('name') || 'Biomechasoft GUI').slice(0, 60);

    if (deviceId.length < 6 || token.length < 8) {
      ws.close(4000, 'deviceId (min 6 digits) and token (min 8 chars) are required.');
      return;
    }

    const existing = presence.get(deviceId);
    if (existing) {
      if (!safeEqual(existing.token, token)) {
        ws.close(4001, 'Device ID already registered with a different token.');
        return;
      }
      if (existing.ws && existing.ws !== ws && existing.ws.readyState === WebSocket.OPEN) {
        try { existing.ws.close(1000, 'Replaced by new connection'); } catch {}
      }
    } else if (presence.size >= MAX_PRESENCE) {
      ws.close(4008, 'Presence registry full.');
      return;
    }

    presence.set(deviceId, { ws, token, name, connectedAt: Date.now() });
    ws.send(JSON.stringify({ type: 'registered', deviceId, name }));

    ws.on('message', (data, isBinary) => {
      ws._missedPongs = 0;
      if (isBinary) return;
      try {
        const msg = JSON.parse(data.toString());
        if (msg.type === 'check-presence' && Array.isArray(msg.deviceIds)) {
          const statuses = {};
          for (const rawId of msg.deviceIds.slice(0, 100)) {
            const id = normalizeCode(rawId);
            const entry = presence.get(id);
            const online = Boolean(entry && entry.ws && entry.ws.readyState === WebSocket.OPEN);
            statuses[id] = { online, name: online ? entry.name : null };
          }
          ws.send(JSON.stringify({ type: 'presence-status', statuses }));
        } else if (msg.type === 'rename') {
          const entry = presence.get(deviceId);
          if (entry && typeof msg.name === 'string') {
            entry.name = msg.name.trim().slice(0, 60) || entry.name;
          }
        } else if (msg.type === 'ping-peer') {
          const targetId = normalizeCode(msg.targetId);
          const target = presence.get(targetId);
          if (!target || !target.ws || target.ws.readyState !== WebSocket.OPEN) {
            ws.send(JSON.stringify({ type: 'ping-failed', targetId, reason: 'Device is offline.' }));
            return;
          }
          const senderEntry = presence.get(deviceId);
          target.ws.send(
            JSON.stringify({
              type: 'incoming-ping',
              fromId: deviceId,
              fromName: String(msg.fromName || senderEntry?.name || 'Biomechasoft GUI').slice(0, 60),
              code: normalizeCode(msg.code),
              pin: String(msg.pin || '').trim().slice(0, 16),
            })
          );
          ws.send(JSON.stringify({ type: 'ping-sent', targetId, targetName: target.name }));
        } else if (msg.type === 'ping-response') {
          const targetId = normalizeCode(msg.targetId);
          const target = presence.get(targetId);
          if (target && target.ws && target.ws.readyState === WebSocket.OPEN) {
            const senderEntry = presence.get(deviceId);
            target.ws.send(
              JSON.stringify({
                type: 'ping-response',
                fromId: deviceId,
                fromName: String(msg.fromName || senderEntry?.name || 'Biomechasoft GUI').slice(0, 60),
                code: normalizeCode(msg.code),
                accepted: Boolean(msg.accepted),
              })
            );
          }
        }
      } catch {
        // Ignore malformed JSON
      }
    });

    ws.on('close', () => {
      const entry = presence.get(deviceId);
      if (entry && entry.ws === ws) {
        presence.delete(deviceId);
      }
    });
    return;
  }

  const code = normalizeCode(url.searchParams.get('code'));
  const pin = String(url.searchParams.get('pin') || '').trim();
  const device = String(url.searchParams.get('device') || 'Remote Device').slice(0, 60);

  if (code.length < 6 || pin.length < 4) {
    ws.close(4000, 'Session ID (min 6 digits) and PIN (min 4 chars) are required.');
    return;
  }

  if (role === 'viewer') {
    if (!sessions.has(code) && sessions.size >= MAX_SESSIONS) {
      ws.close(4008, 'Relay server is at capacity.');
      return;
    }

    const existing = sessions.get(code);
    if (existing && existing.viewer && existing.viewer.readyState === WebSocket.OPEN) {
      if (!safeEqual(existing.pin, pin)) {
        ws.close(4001, 'Session ID already in use with a different PIN.');
        return;
      }
      existing.viewer.close(1000, 'Replaced by new viewer');
    }

    const session = existing || { pin, viewer: null, sender: null, createdAt: Date.now(), senderDevice: '' };
    session.pin = pin;
    session.viewer = ws;
    sessions.set(code, session);

    ws.send(
      JSON.stringify({
        type: 'relay-ready',
        code,
        senderConnected: Boolean(session.sender && session.sender.readyState === WebSocket.OPEN),
        device: session.senderDevice || null,
      })
    );

    ws.on('message', (data, isBinary) => {
      ws._missedPongs = 0;
      const s = sessions.get(code);
      if (!s?.sender || s.sender.readyState !== WebSocket.OPEN) return;
      if (isBinary) {
        // Allow only 'A' 'U' walkie-talkie PCM16LE audio packets from viewer -> sender
        const buf = Buffer.isBuffer(data) ? data : Buffer.from(data);
        if (buf.length > 7 && buf[0] === 0x41 && buf[1] === 0x55 && s.sender.bufferedAmount < 1024 * 1024) {
          s.sender.send(buf, { binary: true });
        }
        return;
      }
      s.sender.send(data.toString());
    });

    ws.on('close', () => {
      const s = sessions.get(code);
      if (s && s.viewer === ws) {
        s.viewer = null;
        if (s.sender && s.sender.readyState === WebSocket.OPEN) {
          s.sender.send(JSON.stringify({ type: 'viewer-disconnected' }));
          s.sender.close(1000, 'Viewer disconnected');
        }
        sessions.delete(code);
      }
    });
    return;
  }

    if (role === 'sender') {
    if (!sessions.has(code) && sessions.size >= MAX_SESSIONS) {
      ws.close(4008, 'Relay server is at capacity.');
      return;
    }

    let session = sessions.get(code);
    if (!session) {
      // Symmetric join: allow sender to create & wait for viewer (no 4004)
      session = { pin, viewer: null, sender: null, createdAt: Date.now(), senderDevice: '', hostType: url.searchParams.get('hostType') || 'phone', hostId: url.searchParams.get('hostId') || '' };
      sessions.set(code, session);
    } else if (!safeEqual(session.pin, pin)) {
      ws.close(4001, 'Incorrect PIN for this session ID.');
      return;
    }

    if (session.sender && session.sender !== ws && session.sender.readyState === WebSocket.OPEN) {
      session.sender.close(1000, 'Replaced by new sender');
    }

    session.sender = ws;
    session.senderDevice = device;
    session.hostType = url.searchParams.get('hostType') || session.hostType || 'phone';
    session.hostId = url.searchParams.get('hostId') || session.hostId || '';

    if (session.viewer && session.viewer.readyState === WebSocket.OPEN) {
      session.viewer.send(
        JSON.stringify({
          type: 'phone-connected',
          device,
          hostType: session.hostType,
          hostId: session.hostId,
          mode: 'online',
          state: 'connected',
          message: `${device} connected via relay`,
        })
      );
    }

    ws.send(
      JSON.stringify({
        type: 'relay-paired',
        code,
        device,
        viewerConnected: Boolean(session.viewer && session.viewer.readyState === WebSocket.OPEN),
        capabilities: { webrtcSignaling: true, clipboardSync: true, codecNegotiation: true },
      })
    );

    ws.on('message', (data, isBinary) => {
      ws._missedPongs = 0;
      const s = sessions.get(code);
      if (!s?.viewer || s.viewer.readyState !== WebSocket.OPEN) return;

      if (isBinary) {
        if (s.viewer.bufferedAmount < 4 * 1024 * 1024) {
          s.viewer.send(data, { binary: true });
        }
      } else {
        const text = data.toString();
        if (text.length > 64 * 1024) return; // Cap signaling / clipboard payloads
        s.viewer.send(text);
      }
    });

    ws.on('close', (codeNum, reasonBuf) => {
      const s = sessions.get(code);
      if (s && s.sender === ws) {
        s.sender = null;
        if (s.viewer && s.viewer.readyState === WebSocket.OPEN) {
          s.viewer.send(
            JSON.stringify({
              type: 'phone-disconnected',
              code: codeNum,
              reason: reasonBuf ? reasonBuf.toString() : 'Sender disconnected',
              unexpected: codeNum !== 1000,
              device,
            })
          );
        }
      }
    });
    return;
  }

  ws.close(4000, 'Invalid role parameter.');
});

wss.on('close', () => clearInterval(heartbeat));

server.listen(PORT, '0.0.0.0', () => {
  console.log(`Biomechasoft Relay Server listening on port ${PORT}`);
});
