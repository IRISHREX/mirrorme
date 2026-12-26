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
const sessions = new Map(); // code -> { pin, viewer, sender, createdAt, senderDevice }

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
  const role = url.searchParams.get('role'); // 'viewer' | 'sender'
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
      if (isBinary) return; // View-only: viewers only send JSON control messages (stop/pause/config)
      const s = sessions.get(code);
      if (s?.sender && s.sender.readyState === WebSocket.OPEN) {
        s.sender.send(data.toString());
      }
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
    const session = sessions.get(code);
    if (!session || !session.viewer || session.viewer.readyState !== WebSocket.OPEN) {
      ws.close(4004, 'Session ID not found or receiver GUI is offline.');
      return;
    }

    if (!safeEqual(session.pin, pin)) {
      ws.close(4001, 'Incorrect PIN for this session ID.');
      return;
    }

    if (session.sender && session.sender !== ws && session.sender.readyState === WebSocket.OPEN) {
      session.sender.close(1000, 'Replaced by new sender');
    }

    session.sender = ws;
    session.senderDevice = device;

    if (session.viewer.readyState === WebSocket.OPEN) {
      session.viewer.send(
        JSON.stringify({
          type: 'phone-connected',
          device,
          mode: 'online',
          state: 'connected',
          message: `${device} connected via relay`,
        })
      );
    }

    ws.send(JSON.stringify({ type: 'relay-paired', code, device }));

    ws.on('message', (data, isBinary) => {
      ws._missedPongs = 0;
      const s = sessions.get(code);
      if (!s?.viewer || s.viewer.readyState !== WebSocket.OPEN) return;

      if (isBinary) {
        if (s.viewer.bufferedAmount < 4 * 1024 * 1024) {
          s.viewer.send(data, { binary: true });
        }
      } else {
        s.viewer.send(data.toString());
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
