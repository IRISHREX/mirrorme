const els = {
  statusPill: document.getElementById('statusPill'),
  statusText: document.getElementById('statusText'),
  unsupportedBanner: document.getElementById('unsupportedBanner'),
  codeInput: document.getElementById('codeInput'),
  pinInput: document.getElementById('pinInput'),
  nameInput: document.getElementById('nameInput'),
  presetSelect: document.getElementById('presetSelect'),
  previewWrap: document.getElementById('previewWrap'),
  previewVideo: document.getElementById('previewVideo'),
  metaRes: document.getElementById('metaRes'),
  metaFps: document.getElementById('metaFps'),
  metaAudio: document.getElementById('metaAudio'),
  startBtn: document.getElementById('startBtn'),
  stopBtn: document.getElementById('stopBtn'),
  messageText: document.getElementById('messageText'),
};

const PRESETS = {
  fast: { maxWidth: 540, fps: 20, quality: 0.5 },
  balanced: { maxWidth: 720, fps: 15, quality: 0.65 },
  hd: { maxWidth: 1080, fps: 12, quality: 0.72 },
};

let activeConfig = { ...PRESETS.balanced };
let ws = null;
let displayStream = null;
let captureTimer = null;
let sendingFrame = false;
let framesSent = 0;
let lastStatTick = performance.now();

// Audio capture state (optional tab/system audio -> Biomechasoft PCM16LE packet)
let audioCtx = null;
let audioSource = null;
let audioProcessor = null;

function setStatus(state, text) {
  els.statusPill.className = `pill pill-${state}`;
  els.statusText.textContent = text;
}

function defaultRelayBase() {
  const params = new URLSearchParams(location.search);
  const override = (params.get('relay') || '').trim();
  if (override) {
    const clean = override.replace(/\/+$/, '');
    const withScheme = clean.startsWith('ws://') || clean.startsWith('wss://') ? clean : `wss://${clean}`;
    return withScheme.endsWith('/relay') ? withScheme : `${withScheme}/relay`;
  }
  const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${proto}//${location.host}/relay`;
}

function initFromQuery() {
  const params = new URLSearchParams(location.search);
  const code = (params.get('code') || '').replace(/\D/g, '');
  const pin = (params.get('pin') || '').trim();
  const name = (params.get('name') || '').trim();
  if (code) els.codeInput.value = code;
  if (pin) els.pinInput.value = pin;
  els.nameInput.value = name || detectBrowserLabel();

  if (!navigator.mediaDevices || typeof navigator.mediaDevices.getDisplayMedia !== 'function') {
    els.unsupportedBanner.classList.remove('hidden');
    els.startBtn.disabled = true;
    setStatus('error', 'Unsupported');
  }
}

function detectBrowserLabel() {
  const ua = navigator.userAgent || '';
  const os = /Windows/i.test(ua)
    ? 'Windows'
    : /Mac OS X/i.test(ua)
    ? 'Mac'
    : /Linux/i.test(ua)
    ? 'Linux'
    : 'Browser';
  return `${os} Screen`;
}

function buildAudioPacket(float32Left, float32Right, sampleRate) {
  const channels = float32Right ? 2 : 1;
  const sampleCount = float32Left.length;
  const buf = new ArrayBuffer(7 + sampleCount * channels * 2);
  const u8 = new Uint8Array(buf);
  const dv = new DataView(buf);
  u8[0] = 0x41; // 'A'
  u8[1] = 0x55; // 'U'
  dv.setUint32(2, sampleRate, true);
  dv.setUint8(6, channels);

  let offset = 7;
  for (let i = 0; i < sampleCount; i += 1) {
    const l = Math.max(-1, Math.min(1, float32Left[i]));
    dv.setInt16(offset, l < 0 ? l * 0x8000 : l * 0x7fff, true);
    offset += 2;
    if (channels === 2) {
      const r = Math.max(-1, Math.min(1, float32Right[i]));
      dv.setInt16(offset, r < 0 ? r * 0x8000 : r * 0x7fff, true);
      offset += 2;
    }
  }
  return buf;
}

function startAudioStreaming(stream) {
  const audioTracks = stream.getAudioTracks();
  if (!audioTracks || audioTracks.length === 0) {
    els.metaAudio.textContent = 'Audio: OFF';
    return;
  }
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    audioCtx = new AudioCtx();
    audioSource = audioCtx.createMediaStreamSource(new MediaStream(audioTracks));
    audioProcessor = audioCtx.createScriptProcessor(2048, Math.min(2, audioSource.channelCount || 1), 1);
    const muteGain = audioCtx.createGain();
    muteGain.gain.value = 0;

    audioProcessor.onaudioprocess = (ev) => {
      if (!ws || ws.readyState !== WebSocket.OPEN || ws.bufferedAmount > 1024 * 1024) return;
      const inBuf = ev.inputBuffer;
      const left = inBuf.getChannelData(0);
      const right = inBuf.numberOfChannels > 1 ? inBuf.getChannelData(1) : null;
      ws.send(buildAudioPacket(left, right, inBuf.sampleRate));
    };

    audioSource.connect(audioProcessor);
    audioProcessor.connect(muteGain);
    muteGain.connect(audioCtx.destination);
    els.metaAudio.textContent = 'Audio: ON';
  } catch {
    els.metaAudio.textContent = 'Audio: OFF';
  }
}

function stopAudioStreaming() {
  if (audioProcessor) {
    try { audioProcessor.disconnect(); } catch {}
    audioProcessor = null;
  }
  if (audioSource) {
    try { audioSource.disconnect(); } catch {}
    audioSource = null;
  }
  if (audioCtx) {
    try { audioCtx.close(); } catch {}
    audioCtx = null;
  }
  els.metaAudio.textContent = 'Audio: OFF';
}

function startFrameLoop() {
  if (captureTimer) clearInterval(captureTimer);
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  const intervalMs = Math.max(33, Math.round(1000 / Math.max(5, activeConfig.fps)));

  captureTimer = setInterval(() => {
    if (!ws || ws.readyState !== WebSocket.OPEN || !displayStream || sendingFrame) return;
    if (ws.bufferedAmount > 1024 * 1024) return;
    const vw = els.previewVideo.videoWidth;
    const vh = els.previewVideo.videoHeight;
    if (!vw || !vh) return;

    const scale = vw > activeConfig.maxWidth ? activeConfig.maxWidth / vw : 1;
    const tw = Math.max(2, Math.round(vw * scale));
    const th = Math.max(2, Math.round(vh * scale));
    if (canvas.width !== tw || canvas.height !== th) {
      canvas.width = tw;
      canvas.height = th;
    }

    ctx.drawImage(els.previewVideo, 0, 0, tw, th);
    sendingFrame = true;
    canvas.toBlob(
      (blob) => {
        sendingFrame = false;
        if (blob && ws && ws.readyState === WebSocket.OPEN) {
          ws.send(blob);
          ws.send(JSON.stringify({ type: 'frame-meta', width: tw, height: th }));
          framesSent += 1;
          els.metaRes.textContent = `${tw} × ${th}`;
        }
      },
      'image/jpeg',
      activeConfig.quality
    );
  }, intervalMs);
}

async function startSharing() {
  const code = els.codeInput.value.replace(/\D/g, '');
  const pin = els.pinInput.value.trim();
  const device = (els.nameInput.value || detectBrowserLabel()).trim();

  if (code.length < 6 || pin.length < 4) {
    setStatus('error', 'Missing ID/PIN');
    els.messageText.textContent = 'Enter a valid Session ID (6+ digits) and PIN (4+ digits).';
    return;
  }

  activeConfig = { ...(PRESETS[els.presetSelect.value] || PRESETS.balanced) };
  setStatus('connecting', 'Waiting for permission…');
  els.startBtn.disabled = true;

  try {
    try {
      displayStream = await navigator.mediaDevices.getDisplayMedia({
        video: { frameRate: { ideal: activeConfig.fps, max: 30 } },
        audio: true,
      });
    } catch {
      displayStream = await navigator.mediaDevices.getDisplayMedia({
        video: { frameRate: { ideal: activeConfig.fps, max: 30 } },
        audio: false,
      });
    }
  } catch (err) {
    setStatus('idle', 'Ready');
    els.startBtn.disabled = false;
    els.messageText.textContent =
      err?.name === 'NotAllowedError'
        ? 'Screen sharing was cancelled.'
        : `Could not capture screen: ${err.message}`;
    return;
  }

  const videoTrack = displayStream.getVideoTracks()[0];
  if (videoTrack) {
    videoTrack.addEventListener('ended', () => stopSharing('Screen sharing ended.'));
  }

  els.previewVideo.srcObject = displayStream;
  await els.previewVideo.play().catch(() => {});
  els.previewWrap.classList.remove('hidden');

  const wsUrl = `${defaultRelayBase()}?role=sender&code=${encodeURIComponent(code)}&pin=${encodeURIComponent(pin)}&device=${encodeURIComponent(device)}`;
  ws = new WebSocket(wsUrl);
  ws.binaryType = 'arraybuffer';
  setStatus('connecting', 'Connecting…');
  els.stopBtn.classList.remove('hidden');
  els.startBtn.classList.add('hidden');
  els.messageText.textContent = 'Connecting to Biomechasoft viewer…';

  ws.onopen = () => {
    setStatus('live', 'Sharing Live');
    els.messageText.textContent = 'Your screen is live (view-only). Click Stop Sharing anytime.';
    ws.send(
      JSON.stringify({
        type: 'hello',
        device,
        width: els.previewVideo.videoWidth || 1280,
        height: els.previewVideo.videoHeight || 720,
      })
    );
    ws.send(JSON.stringify({ type: 'status', state: 'mirroring', message: 'Live' }));
    startFrameLoop();
    startAudioStreaming(displayStream);
  };

  ws.onmessage = (ev) => {
    if (typeof ev.data !== 'string') return;
    try {
      const msg = JSON.parse(ev.data);
      if (msg.type === 'control') {
        if (msg.action === 'stop') {
          stopSharing('Viewer stopped the session.');
        } else if (msg.action === 'config') {
          if (msg.fps) activeConfig.fps = Math.max(5, Math.min(30, Number(msg.fps)));
          if (msg.quality) activeConfig.quality = Math.max(0.25, Math.min(0.9, Number(msg.quality) / 100));
          if (msg.maxWidth) activeConfig.maxWidth = Math.max(360, Math.min(1280, Number(msg.maxWidth)));
          startFrameLoop();
        }
      }
    } catch {}
  };

  ws.onerror = () => {
    els.messageText.textContent = 'Relay connection error. Check the Session ID, PIN, and internet connection.';
  };

  ws.onclose = (ev) => {
    if (displayStream) {
      const msg =
        ev.code === 4001
          ? 'Invalid PIN for this session.'
          : ev.code === 4004
          ? 'Session not found or receiver Biomechasoft GUI is offline.'
          : 'Disconnected from relay.';
      stopSharing(msg);
    }
  };
}

function stopSharing(reason) {
  if (captureTimer) {
    clearInterval(captureTimer);
    captureTimer = null;
  }
  stopAudioStreaming();
  if (displayStream) {
    displayStream.getTracks().forEach((t) => t.stop());
    displayStream = null;
  }
  if (ws) {
    const oldWs = ws;
    ws = null;
    try { oldWs.close(1000, 'Stopped by sender'); } catch {}
  }
  els.previewVideo.srcObject = null;
  els.previewWrap.classList.add('hidden');
  els.startBtn.classList.remove('hidden');
  els.startBtn.disabled = !navigator.mediaDevices?.getDisplayMedia;
  els.stopBtn.classList.add('hidden');
  els.metaFps.textContent = '0 fps';
  setStatus('idle', 'Ready');
  if (reason) els.messageText.textContent = reason;
}

els.presetSelect.addEventListener('change', () => {
  activeConfig = { ...(PRESETS[els.presetSelect.value] || PRESETS.balanced) };
  if (ws && ws.readyState === WebSocket.OPEN) {
    startFrameLoop();
  }
});

els.startBtn.addEventListener('click', () => void startSharing());
els.stopBtn.addEventListener('click', () => stopSharing('Sharing stopped.'));

setInterval(() => {
  const dt = (performance.now() - lastStatTick) / 1000;
  if (dt > 0 && ws && ws.readyState === WebSocket.OPEN) {
    els.metaFps.textContent = `${Math.round(framesSent / dt)} fps`;
  }
  framesSent = 0;
  lastStatTick = performance.now();
}, 1000);

initFromQuery();
