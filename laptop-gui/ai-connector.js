#!/usr/bin/env node
/**
 * Biomechasoft Local AI Connector CLI (loopback-only: 127.0.0.1:4789)
 *
 * Strictly consent-gated: control actions only work AFTER the phone user
 * explicitly taps "Allow Control" in Biomechasoft Control.
 *
 * Usage:
 *   node ai-connector.js status
 *   node ai-connector.js screenshot [slot=1] [out.jpg]
 *   node ai-connector.js request-control [slot=1] [fromName="AI Assistant"]
 *   node ai-connector.js release-control [slot=1]
 *   node ai-connector.js tap [slot=1] <x 0..1> <y 0..1>
 *   node ai-connector.js swipe [slot=1] <x1> <y1> <x2> <y2>
 *   node ai-connector.js scroll [slot=1] <up|down>
 *   node ai-connector.js back|home|recents|notifications [slot=1]
 *   node ai-connector.js text [slot=1] "<text>"
 *   node ai-connector.js key [slot=1] <KeyName>
 */
const fs = require('fs');
const BASE = process.env.BIOMECHASOFT_URL || 'http://127.0.0.1:4789';

async function postAction(body) {
  const res = await fetch(`${BASE}/api/ai/action`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const json = await res.json();
  if (!res.ok) {
    console.error('Error:', json.error || res.statusText);
    process.exit(1);
  }
  console.log(JSON.stringify(json, null, 2));
}

(async () => {
  const [, , cmd, a1, a2, a3, a4, a5] = process.argv;
  if (!cmd || cmd === 'status') {
    const res = await fetch(`${BASE}/api/ai/status`);
    console.log(JSON.stringify(await res.json(), null, 2));
    return;
  }
  if (cmd === 'screenshot') {
    const slot = Number(a1) || 1;
    const out = a2 || `slot${slot}.jpg`;
    const res = await fetch(`${BASE}/api/ai/frame?slot=${slot}`);
    if (!res.ok) {
      console.error('Error:', await res.text());
      process.exit(1);
    }
    const buf = Buffer.from(await res.arrayBuffer());
    fs.writeFileSync(out, buf);
    console.log(JSON.stringify({ ok: true, slot, saved: out, bytes: buf.length }));
    return;
  }
  if (cmd === 'request-control') {
    await postAction({ slot: Number(a1) || 1, action: 'request-control', fromName: a2 || 'AI Assistant' });
    return;
  }
  if (cmd === 'release-control') {
    await postAction({ slot: Number(a1) || 1, action: 'release-control' });
    return;
  }
  if (cmd === 'tap') {
    await postAction({ slot: Number(a1) || 1, action: 'tap', x: Number(a2), y: Number(a3) });
    return;
  }
  if (cmd === 'tap-and-grab') {
    const slot = Number(a1) || 1;
    const x = Number(a2) || 0.5;
    const y = Number(a3) || 0.5;
    const out = a4 || `slot${slot}_tapped.jpg`;
    const res = await fetch(`${BASE}/api/ai/tap-and-grab`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ slot, x, y }),
    });
    const json = await res.json();
    if (!res.ok) {
      console.error('Error:', json.error || res.statusText);
      process.exit(1);
    }
    if (json.frameBase64) {
      const buf = Buffer.from(json.frameBase64, 'base64');
      fs.writeFileSync(out, buf);
      json.saved = out;
      json.bytes = buf.length;
      delete json.frameBase64;
    }
    console.log(JSON.stringify(json, null, 2));
    return;
  }
  if (cmd === 'swipe') {
    await postAction({ slot: Number(a1) || 1, action: 'swipe', x1: Number(a2), y1: Number(a3), x2: Number(a4), y2: Number(a5) });
    return;
  }
  if (cmd === 'scroll') {
    await postAction({ slot: Number(a1) || 1, action: 'scroll', direction: a2 || 'down' });
    return;
  }
  if (['back', 'home', 'recents', 'notifications'].includes(cmd)) {
    await postAction({ slot: Number(a1) || 1, action: cmd });
    return;
  }
  if (cmd === 'text') {
    await postAction({ slot: Number(a1) || 1, action: 'text', text: a2 || '' });
    return;
  }
  if (cmd === 'key') {
    await postAction({ slot: Number(a1) || 1, action: 'key', key: a2 || '' });
    return;
  }
  if (cmd === 'ui-tree') {
    const slot = Number(a1) || 1;
    const res = await fetch(`${BASE}/api/ai/ui-tree?slot=${slot}&refresh=1`);
    const json = await res.json();
    if (!res.ok) {
      console.error('Error:', json.error || res.statusText);
      process.exit(1);
    }
    console.log(JSON.stringify(json, null, 2));
    return;
  }
  if (cmd === 'tap-node') {
    const slot = Number(a1) || 1;
    const query = a2 || '';
    const res = await fetch(`${BASE}/api/ai/tap-node`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ slot, query }),
    });
    const json = await res.json();
    if (!res.ok) {
      console.error('Error:', json.error || res.statusText);
      process.exit(1);
    }
    console.log(JSON.stringify(json, null, 2));
    return;
  }
  if (cmd === 'paste') {
    const slot = Number(a1) || 1;
    const text = a2 || '';
    const res = await fetch(`${BASE}/api/ai/clipboard`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ slot, text, autoPaste: true }),
    });
    const json = await res.json();
    if (!res.ok) {
      console.error('Error:', json.error || res.statusText);
      process.exit(1);
    }
    console.log(JSON.stringify(json, null, 2));
    return;
  }
  if (cmd === 'macro-start') {
    const res = await fetch(`${BASE}/api/ai/macro/start`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: a1 || 'macro1' }),
    });
    console.log(JSON.stringify(await res.json(), null, 2));
    return;
  }
  if (cmd === 'macro-stop') {
    const res = await fetch(`${BASE}/api/ai/macro/stop`, { method: 'POST' });
    console.log(JSON.stringify(await res.json(), null, 2));
    return;
  }
  if (cmd === 'macro-list') {
    const res = await fetch(`${BASE}/api/ai/macro/list`);
    console.log(JSON.stringify(await res.json(), null, 2));
    return;
  }
  if (cmd === 'macro-play') {
    const res = await fetch(`${BASE}/api/ai/macro/play`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: a1 || 'macro1', slot: Number(a2) || 1 }),
    });
    console.log(JSON.stringify(await res.json(), null, 2));
    return;
  }
  if (cmd === 'selectors') {
    const res = await fetch(`${BASE}/api/ai/selectors?slot=${Number(a1) || 1}`);
    console.log(JSON.stringify(await res.json(), null, 2));
    return;
  }
  if (cmd === 'telemetry') {
    const res = await fetch(`${BASE}/api/ai/telemetry?slot=${Number(a1) || 1}&refresh=1`);
    console.log(JSON.stringify(await res.json(), null, 2));
    return;
  }
  if (cmd === 'appsec') {
    const res = await fetch(`${BASE}/api/ai/appsec?slot=${Number(a1) || 1}&refresh=1`);
    console.log(JSON.stringify(await res.json(), null, 2));
    return;
  }
  if (cmd === 'incident-bundle') {
    const res = await fetch(`${BASE}/api/ai/incident-bundle`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ slot: Number(a1) || 1 }),
    });
    console.log(JSON.stringify(await res.json(), null, 2));
    return;
  }
  if (cmd === 'audit') {
    const res = await fetch(`${BASE}/api/ai/audit?limit=${Number(a1) || 20}`);
    console.log(JSON.stringify(await res.json(), null, 2));
    return;
  }
  if (cmd === 'audit-verify') {
    const res = await fetch(`${BASE}/api/ai/audit/verify`);
    console.log(JSON.stringify(await res.json(), null, 2));
    return;
  }
  console.error(`Unknown command: ${cmd}`);
  process.exit(1);
})().catch((err) => {
  console.error('Failed to connect to Biomechasoft GUI:', err.message);
  process.exit(1);
});
