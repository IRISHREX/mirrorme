const els = {
  workspace: document.getElementById('workspace'),
  toggleSidebarBtn: document.getElementById('toggleSidebarBtn'),
  toggleSidebarText: document.getElementById('toggleSidebarText'),
  modeBadge: document.getElementById('modeBadge'),
  statusPill: document.getElementById('statusPill'),
  statusText: document.getElementById('statusText'),
  deviceChip: document.getElementById('deviceChip'),
  resChip: document.getElementById('resChip'),
  fpsChip: document.getElementById('fpsChip'),
  bwChip: document.getElementById('bwChip'),
  cropChip: document.getElementById('cropChip'),

  // Tabs
  tabLocal: document.getElementById('tabLocal'),
  tabOnline: document.getElementById('tabOnline'),
  tabShare: document.getElementById('tabShare'),

  // Local controls
  qrImage: document.getElementById('qrImage'),
  ifaceSelect: document.getElementById('ifaceSelect'),
  manualHost: document.getElementById('manualHost'),
  manualToken: document.getElementById('manualToken'),
  copyManualBtn: document.getElementById('copyManualBtn'),
  regenBtn: document.getElementById('regenBtn'),

  // Online controls
  relayUrlInput: document.getElementById('relayUrlInput'),
  onlineCode: document.getElementById('onlineCode'),
  onlinePin: document.getElementById('onlinePin'),
  onlineQrFrame: document.getElementById('onlineQrFrame'),
  onlineQrImage: document.getElementById('onlineQrImage'),
  regenOnlineBtn: document.getElementById('regenOnlineBtn'),
  connectOnlineBtn: document.getElementById('connectOnlineBtn'),
  disconnectOnlineBtn: document.getElementById('disconnectOnlineBtn'),

  // GUI-to-GUI sender controls
  refreshSourcesBtn: document.getElementById('refreshSourcesBtn'),
  sourceSelect: document.getElementById('sourceSelect'),
  shareModeSelect: document.getElementById('shareModeSelect'),
  shareLocalFields: document.getElementById('shareLocalFields'),
  shareOnlineFields: document.getElementById('shareOnlineFields'),
  targetHostInput: document.getElementById('targetHostInput'),
  targetPortInput: document.getElementById('targetPortInput'),
  targetTokenInput: document.getElementById('targetTokenInput'),
  shareRelayInput: document.getElementById('shareRelayInput'),
  shareCodeInput: document.getElementById('shareCodeInput'),
  sharePinInput: document.getElementById('sharePinInput'),
  startShareBtn: document.getElementById('startShareBtn'),
  stopShareBtn: document.getElementById('stopShareBtn'),
  shareStatusNote: document.getElementById('shareStatusNote'),

  // Stream & audio controls
  presetFastBtn: document.getElementById('presetFastBtn'),
  presetBalancedBtn: document.getElementById('presetBalancedBtn'),
  presetSafeHdBtn: document.getElementById('presetSafeHdBtn'),
  fpsRange: document.getElementById('fpsRange'),
  fpsVal: document.getElementById('fpsVal'),
  qualityRange: document.getElementById('qualityRange'),
  qualityVal: document.getElementById('qualityVal'),
  widthRange: document.getElementById('widthRange'),
  widthVal: document.getElementById('widthVal'),
  audioRouteSelect: document.getElementById('audioRouteSelect'),
  volumeRange: document.getElementById('volumeRange'),
  volumeVal: document.getElementById('volumeVal'),
  applyConfigBtn: document.getElementById('applyConfigBtn'),

  // Dock & stage
  viewModeBtn: document.getElementById('viewModeBtn'),
  rotateBtn: document.getElementById('rotateBtn'),
  landscapeBtn: document.getElementById('landscapeBtn'),
  muteBtn: document.getElementById('muteBtn'),
  pauseBtn: document.getElementById('pauseBtn'),
  shotBtn: document.getElementById('shotBtn'),
  recordBtn: document.getElementById('recordBtn'),
  recordText: document.getElementById('recordText'),
  fullscreenBtn: document.getElementById('fullscreenBtn'),
  stopBtn: document.getElementById('stopBtn'),
  stage: document.getElementById('stage'),
  emptyState: document.getElementById('emptyState'),
  emptyTitle: document.getElementById('emptyTitle'),
  emptyDesc: document.getElementById('emptyDesc'),
  screenWrap: document.getElementById('screenWrap'),
  mirrorCanvas: document.getElementById('mirrorCanvas'),
  reconnectOverlay: document.getElementById('reconnectOverlay'),
  reconnectTitle: document.getElementById('reconnectTitle'),
  reconnectReason: document.getElementById('reconnectReason'),
  retryBtn: document.getElementById('retryBtn'),
  safeModeBtn: document.getElementById('safeModeBtn'),
  toast: document.getElementById('toast'),
};

const ctx = els.mirrorCanvas.getContext('2d');
const detectCanvas = document.createElement('canvas');
const detectCtx = detectCanvas.getContext('2d', { willReadFrequently: true });

let ws = null;
let onlineWs = null;
let shareWs = null;
let shareStream = null;
let shareTimer = null;
let activeReceiveMode = 'local'; // 'local' | 'online'

let currentPayload = null;
let onlineSession = { code: '', pin: '' };
let lastBitmap = null;
let rotation = 0;
let autoCrop = true;
let isPaused = false;
let phoneConnected = false;
let hasFrame = false;
let decodingFrame = false;
let sidebarHidden = false;
let cropRect = null;
let framesSinceCropCheck = 0;

// Audio playback state (Web Audio API PCM16LE jitter buffer)
let audioCtx = null;
let gainNode = null;
let nextAudioTime = 0;
let audioMuted = false;

// Recording state
let mediaRecorder = null;
let recordedChunks = [];
let isRecording = false;
let recordStartMs = 0;
let recordTimer = null;

// Stats
let frameCount = 0;
let bytesCount = 0;
let lastStatsTick = performance.now();

function showToast(msg) {
  els.toast.textContent = msg;
  els.toast.classList.add('show');
  clearTimeout(showToast._timer);
  showToast._timer = setTimeout(() => els.toast.classList.remove('show'), 2600);
}

function setStatus(state, text) {
  els.statusPill.className = `status-pill status-${state}`;
  els.statusText.textContent = text;
}

function updateModeBadge() {
  if (activeReceiveMode === 'online') {
    els.modeBadge.textContent = 'Online Relay (View-Only)';
    els.modeBadge.classList.add('online');
  } else {
    els.modeBadge.textContent = 'Local Wi-Fi Only';
    els.modeBadge.classList.remove('online');
  }
}

function generateOnlineSession() {
  const code = String(Math.floor(100000000 + Math.random() * 900000000));
  const pin = String(Math.floor(100000 + Math.random() * 900000));
  onlineSession = { code, pin };
  els.onlineCode.textContent = `${code.slice(0, 3)} ${code.slice(3, 6)} ${code.slice(6)}`;
  els.onlinePin.textContent = pin;
}

function normalizeRelayBase(raw) {
  const trimmed = String(raw || '').trim().replace(/\/+$/, '');
  if (!trimmed) return '';
  const withScheme = trimmed.startsWith('ws://') || trimmed.startsWith('wss://') ? trimmed : `wss://${trimmed}`;
  return withScheme.endsWith('/relay') ? withScheme : `${withScheme}/relay`;
}

// --- Web Audio PCM16LE Playback ---
function ensureAudioContext() {
  if (!audioCtx) {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return null;
    audioCtx = new AudioCtx();
    gainNode = audioCtx.createGain();
    gainNode.gain.value = audioMuted ? 0 : Number(els.volumeRange.value) / 100;
    gainNode.connect(audioCtx.destination);
  }
  if (audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

async function handleIncomingBinary(blob) {
  bytesCount += blob.size;
  const buf = await blob.arrayBuffer();
  const u8 = new Uint8Array(buf);

  // Check for Biomechasoft Audio Packet: 'A' (0x41) 'U' (0x55) + uint32LE sampleRate + uint8 channels + PCM16LE
  if (u8.length > 7 && u8[0] === 0x41 && u8[1] === 0x55) {
    if (audioMuted) return;
    const ac = ensureAudioContext();
    if (!ac) return;
    const dv = new DataView(buf);
    const sampleRate = dv.getUint32(2, true);
    const channels = Math.max(1, dv.getUint8(6));
    const pcmBytes = buf.slice(7);
    const sampleCount = Math.floor(pcmBytes.byteLength / (2 * channels));
    if (sampleCount <= 0) return;

    const pcmView = new DataView(pcmBytes);
    const audioBuf = ac.createBuffer(channels, sampleCount, sampleRate);
    for (let ch = 0; ch < channels; ch += 1) {
      const channelData = audioBuf.getChannelData(ch);
      for (let i = 0; i < sampleCount; i += 1) {
        const offset = (i * channels + ch) * 2;
        channelData[i] = pcmView.getInt16(offset, true) / 32768;
      }
    }

    const src = ac.createBufferSource();
    src.buffer = audioBuf;
    src.connect(gainNode);
    const now = ac.currentTime;
    if (nextAudioTime < now || nextAudioTime > now + 0.5) {
      nextAudioTime = now + 0.06;
    }
    src.start(nextAudioTime);
    nextAudioTime += audioBuf.duration;
    return;
  }

  // Otherwise treat as JPEG video frame
  frameCount += 1;
  if (decodingFrame) return;
  decodingFrame = true;
  try {
    const bitmap = await createImageBitmap(new Blob([buf], { type: 'image/jpeg' }));
    if (lastBitmap) {
      try {
        lastBitmap.close();
      } catch {}
    }
    lastBitmap = bitmap;
    if (!hasFrame) showMirror();
    hideReconnect();
    renderBitmap(bitmap);
  } catch {
    // Ignore corrupt partial frame
  } finally {
    decodingFrame = false;
  }
}

function setSidebarHidden(hidden) {
  sidebarHidden = Boolean(hidden);
  els.workspace.classList.toggle('sidebar-hidden', sidebarHidden);
  els.toggleSidebarText.textContent = sidebarHidden ? 'Pair / QR' : 'Hide Panel';
  requestAnimationFrame(() => {
    if (lastBitmap) renderBitmap(lastBitmap);
  });
}

function hideReconnect() { els.reconnectOverlay.classList.add('hidden'); }
function showReconnect(reasonText) {
  els.reconnectTitle.textContent = 'Connection lost';
  els.reconnectReason.textContent =
    reasonText || 'The sender disconnected unexpectedly. Reconnect or switch to Safe Mode.';
  els.reconnectOverlay.classList.remove('hidden');
}

function updateControlsEnabled() {
  els.applyConfigBtn.disabled = !phoneConnected;
  els.pauseBtn.disabled = !phoneConnected;
  els.stopBtn.disabled = !phoneConnected;
  els.rotateBtn.disabled = !hasFrame;
  els.landscapeBtn.disabled = !hasFrame;
  els.shotBtn.disabled = !hasFrame;
  els.recordBtn.disabled = !hasFrame && !isRecording;
  els.fullscreenBtn.disabled = !hasFrame;
  els.landscapeBtn.classList.toggle('active', rotation === 90 || rotation === 270);
  els.muteBtn.classList.toggle('active', !audioMuted);
  els.muteBtn.textContent = audioMuted ? 'Audio: MUTED' : 'Audio: ON';
}

function showEmpty(title, desc) {
  hasFrame = false;
  cropRect = null;
  els.cropChip.classList.add('hidden');
  els.screenWrap.classList.add('hidden');
  els.emptyState.classList.remove('hidden');
  els.emptyTitle.textContent = title;
  els.emptyDesc.textContent = desc;
  updateControlsEnabled();
}

function showMirror() {
  hasFrame = true;
  hideReconnect();
  els.emptyState.classList.add('hidden');
  els.screenWrap.classList.remove('hidden');
  updateControlsEnabled();
}

function getActiveControlSocket() {
  if (activeReceiveMode === 'online' && onlineWs && onlineWs.readyState === WebSocket.OPEN) {
    return onlineWs;
  }
  return ws;
}

function sendControl(action, extra = {}) {
  const sock = getActiveControlSocket();
  if (!sock || sock.readyState !== WebSocket.OPEN) return false;
  sock.send(JSON.stringify({ type: 'control', action, ...extra }));
  return true;
}

function setPreset(fps, quality, maxWidth, sendNow = true) {
  els.fpsRange.value = String(fps);
  els.fpsVal.textContent = `${fps} fps`;
  els.qualityRange.value = String(quality);
  els.qualityVal.textContent = `${quality}%`;
  els.widthRange.value = String(maxWidth);
  els.widthVal.textContent = `${maxWidth} px`;
  if (sendNow) {
    const sent = sendControl('config', { fps, quality, maxWidth });
    showToast(sent ? `Applied ${maxWidth}p • ${fps}fps • ${quality}%` : `Saved ${maxWidth}p • ${fps}fps`);
  }
}

function detectBlackBars(bitmap) {
  const dw = 96;
  const dh = Math.max(16, Math.round((bitmap.height / bitmap.width) * dw));
  detectCanvas.width = dw;
  detectCanvas.height = dh;
  detectCtx.drawImage(bitmap, 0, 0, dw, dh);
  const data = detectCtx.getImageData(0, 0, dw, dh).data;

  const isRowDark = (y) => {
    let brightPixels = 0;
    for (let x = 2; x < dw - 2; x += 3) {
      const i = (y * dw + x) * 4;
      const lum = data[i] * 0.299 + data[i + 1] * 0.587 + data[i + 2] * 0.114;
      if (lum > 18) brightPixels += 1;
    }
    return brightPixels <= 1;
  };

  let top = 0;
  while (top < dh * 0.45 && isRowDark(top)) top += 1;
  let bottom = dh - 1;
  while (bottom > dh * 0.55 && isRowDark(bottom)) bottom -= 1;

  const barRatio = (top + (dh - 1 - bottom)) / dh;
  if (barRatio > 0.25 && bottom - top > dh * 0.16) {
    const sy = Math.max(0, Math.floor((top / dh) * bitmap.height) - 2);
    const sh = Math.min(bitmap.height - sy, Math.ceil(((bottom - top + 1) / dh) * bitmap.height) + 4);
    if (bitmap.width > sh * 1.15) return { sx: 0, sy, sw: bitmap.width, sh };
  }
  return null;
}

function renderBitmap(bitmap) {
  if (!bitmap) return;
  if (autoCrop) {
    framesSinceCropCheck += 1;
    if (framesSinceCropCheck >= 10 || cropRect === null) {
      framesSinceCropCheck = 0;
      cropRect = detectBlackBars(bitmap);
    }
  } else {
    cropRect = null;
  }

  const sx = cropRect ? cropRect.sx : 0;
  const sy = cropRect ? cropRect.sy : 0;
  const sw = cropRect ? cropRect.sw : bitmap.width;
  const sh = cropRect ? cropRect.sh : bitmap.height;
  els.cropChip.classList.toggle('hidden', !cropRect);

  const rotated = rotation === 90 || rotation === 270;
  const contentW = rotated ? sh : sw;
  const contentH = rotated ? sw : sh;

  const rect = els.screenWrap.getBoundingClientRect();
  const availW = Math.max(120, Math.floor(rect.width) - 8);
  const availH = Math.max(120, Math.floor(rect.height) - 8);
  const scale = Math.min(availW / contentW, availH / contentH);
  const displayW = Math.max(1, Math.floor(contentW * scale));
  const displayH = Math.max(1, Math.floor(contentH * scale));

  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const canvasW = Math.max(1, Math.floor(displayW * dpr));
  const canvasH = Math.max(1, Math.floor(displayH * dpr));

  if (!isRecording && (els.mirrorCanvas.width !== canvasW || els.mirrorCanvas.height !== canvasH)) {
    els.mirrorCanvas.width = canvasW;
    els.mirrorCanvas.height = canvasH;
  }
  els.mirrorCanvas.style.width = `${displayW}px`;
  els.mirrorCanvas.style.height = `${displayH}px`;

  const cw = els.mirrorCanvas.width;
  const ch = els.mirrorCanvas.height;
  ctx.save();
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, cw, ch);
  ctx.translate(cw / 2, ch / 2);
  ctx.rotate((rotation * Math.PI) / 180);
  const fitScale = Math.min(cw / contentW, ch / contentH);
  ctx.drawImage(bitmap, sx, sy, sw, sh, (-sw * fitScale) / 2, (-sh * fitScale) / 2, sw * fitScale, sh * fitScale);
  ctx.restore();
}

function formatDuration(ms) {
  const totalSec = Math.floor(ms / 1000);
  return `${String(Math.floor(totalSec / 60)).padStart(2, '0')}:${String(totalSec % 60).padStart(2, '0')}`;
}

function startRecording() {
  if (!hasFrame || isRecording) return;
  try {
    const stream = els.mirrorCanvas.captureStream(24);
    const mimeType = ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'].find((t) =>
      window.MediaRecorder?.isTypeSupported?.(t)
    ) || '';
    recordedChunks = [];
    mediaRecorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
    mediaRecorder.ondataavailable = (e) => { if (e.data?.size > 0) recordedChunks.push(e.data); };
    mediaRecorder.onstop = () => {
      const url = URL.createObjectURL(new Blob(recordedChunks, { type: mimeType || 'video/webm' }));
      const a = document.createElement('a');
      a.href = url;
      a.download = `biomechasoft-recording-${Date.now()}.webm`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 5000);
      showToast('Recording saved (.webm)');
    };
    mediaRecorder.start(250);
    isRecording = true;
    recordStartMs = Date.now();
    els.recordBtn.classList.add('recording');
    els.recordText.textContent = 'Stop 00:00';
    recordTimer = setInterval(() => {
      els.recordText.textContent = `Stop ${formatDuration(Date.now() - recordStartMs)}`;
    }, 500);
  } catch (err) {
    showToast(`Recording error: ${err.message}`);
  }
}

function stopRecording() {
  if (!isRecording) return;
  isRecording = false;
  clearInterval(recordTimer);
  recordTimer = null;
  els.recordBtn.classList.remove('recording');
  els.recordText.textContent = 'Record';
  try { mediaRecorder?.stop(); } catch {}
  mediaRecorder = null;
  updateControlsEnabled();
}

function handleIncomingJson(msg) {
  if (msg.type === 'init') {
    phoneConnected = Boolean(msg.phoneConnected);
    if (phoneConnected) {
      els.deviceChip.textContent = msg.device || 'Remote Device';
      applyPhoneState(msg.state || 'connected', msg.message || '');
    }
  } else if (msg.type === 'relay-ready') {
    setStatus('connected', `Online ID ready`);
    showEmpty(
      'Online Session Ready',
      `Share Session ID ${els.onlineCode.textContent} and PIN ${onlineSession.pin} (or scan the QR) from Biomechasoft.`
    );
  } else if (msg.type === 'phone-connected') {
    phoneConnected = true;
    hideReconnect();
    els.deviceChip.textContent = msg.device || 'Remote Device';
    applyPhoneState(msg.state || 'connected', msg.message || '');
    showToast(`${msg.device || 'Device'} connected`);
  } else if (msg.type === 'phone-status') {
    phoneConnected = true;
    applyPhoneState(msg.state, msg.message);
  } else if (msg.type === 'frame-meta') {
    if (msg.width && msg.height) els.resChip.textContent = `${msg.width} × ${msg.height}`;
  } else if (msg.type === 'audio-mode') {
    els.audioRouteSelect.value = msg.mode;
  } else if (msg.type === 'phone-disconnected') {
    if (isRecording) stopRecording();
    phoneConnected = false;
    isPaused = false;
    els.pauseBtn.textContent = 'Pause';
    els.fpsChip.textContent = '0 fps';
    els.bwChip.textContent = '0 KB/s';
    if (msg.unexpected && hasFrame) {
      setStatus('error', 'Connection lost — Retry');
      showReconnect(msg.reason);
    } else {
      els.deviceChip.textContent = 'No device';
      els.resChip.textContent = '— × —';
      hideReconnect();
      setStatus('idle', 'Waiting…');
      showEmpty('Disconnected', 'Scan the QR code or share your Online Session ID & PIN to reconnect.');
    }
    updateControlsEnabled();
  } else if (msg.type === 'session-updated') {
    if (isRecording) stopRecording();
    hideReconnect();
    loadSession().then(() => connectLocalWebSocket());
  }
}

function applyPhoneState(state, message) {
  if (state === 'mirroring') {
    isPaused = false;
    els.pauseBtn.textContent = 'Pause';
    hideReconnect();
    setStatus('mirroring', message || 'Live');
  } else if (state === 'paused') {
    isPaused = true;
    els.pauseBtn.textContent = 'Resume';
    setStatus('paused', message || 'Paused');
  } else if (state === 'requesting') {
    setStatus('requesting', message || 'Allow on phone…');
  } else if (state === 'connected') {
    hideReconnect();
    setStatus('connected', message || 'Connected');
  } else if (state === 'error') {
    setStatus('error', message || 'Error');
  } else if (state === 'stopped') {
    if (isRecording) stopRecording();
    isPaused = false;
    els.pauseBtn.textContent = 'Pause';
    hideReconnect();
    setStatus('connected', 'Stopped');
    showEmpty('Sharing stopped', 'Reconnect anytime from the phone or sender GUI.');
  }
  updateControlsEnabled();
}

async function loadSession() {
  const res = await fetch('/api/session');
  const data = await res.json();
  currentPayload = data.payload;
  els.qrImage.src = data.qrDataUrl;
  els.manualHost.textContent = `${data.payload.host}:${data.payload.port}`;
  els.manualToken.textContent = data.payload.token;
  els.manualToken.title = data.payload.token;

  els.ifaceSelect.innerHTML = '';
  for (const iface of data.interfaces || []) {
    const opt = document.createElement('option');
    opt.value = iface.address;
    opt.textContent = `${iface.address} (${iface.name})`;
    if (iface.address === data.payload.host) opt.selected = true;
    els.ifaceSelect.appendChild(opt);
  }
  if (!data.interfaces?.length) {
    const opt = document.createElement('option');
    opt.value = data.payload.host;
    opt.textContent = data.payload.host;
    els.ifaceSelect.appendChild(opt);
  }

  phoneConnected = Boolean(data.phoneConnected);
  updateControlsEnabled();
}

function connectLocalWebSocket() {
  if (ws) {
    try { ws.onclose = null; ws.close(); } catch {}
  }
  const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
  const token = currentPayload?.token || '';
  ws = new WebSocket(`${proto}//${location.host}/ws?role=viewer&token=${encodeURIComponent(token)}`);
  ws.binaryType = 'blob';
  ws.onmessage = async (event) => {
    if (activeReceiveMode !== 'local') return;
    if (event.data instanceof Blob) {
      await handleIncomingBinary(event.data);
      return;
    }
    try { handleIncomingJson(JSON.parse(event.data)); } catch {}
  };
  ws.onclose = () => {
    setTimeout(() => {
      if (document.visibilityState !== 'hidden') connectLocalWebSocket();
    }, 1500);
  };
}

async function startOnlineReceiveSession() {
  const relayBase = normalizeRelayBase(els.relayUrlInput.value);
  if (!relayBase) {
    showToast('Enter your Relay Server URL (e.g. wss://your-relay.onrender.com)');
    return;
  }
  localStorage.setItem('biomechasoft_relay_url', els.relayUrlInput.value.trim());

  if (onlineWs) {
    try { onlineWs.close(); } catch {}
  }

  activeReceiveMode = 'online';
  updateModeBadge();

  const qrPayload = JSON.stringify({
    mode: 'online',
    relayUrl: els.relayUrlInput.value.trim(),
    code: onlineSession.code,
    pin: onlineSession.pin,
    name: currentPayload?.name || 'Biomechasoft Laptop',
  });
  try {
    const qrRes = await fetch('/api/qr', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: qrPayload }),
    });
    const qrData = await qrRes.json();
    if (qrData.qrDataUrl) {
      els.onlineQrImage.src = qrData.qrDataUrl;
      els.onlineQrFrame.classList.remove('hidden');
    }
  } catch {}

  const url = `${relayBase}?role=viewer&code=${encodeURIComponent(onlineSession.code)}&pin=${encodeURIComponent(
    onlineSession.pin
  )}`;
  onlineWs = new WebSocket(url);
  onlineWs.binaryType = 'blob';
  els.connectOnlineBtn.disabled = true;
  els.disconnectOnlineBtn.disabled = false;
  setStatus('requesting', 'Connecting to relay…');

  onlineWs.onmessage = async (event) => {
    if (event.data instanceof Blob) {
      await handleIncomingBinary(event.data);
      return;
    }
    try { handleIncomingJson(JSON.parse(event.data)); } catch {}
  };
  onlineWs.onerror = () => showToast('Relay connection error — check URL');
  onlineWs.onclose = () => {
    els.connectOnlineBtn.disabled = false;
    els.disconnectOnlineBtn.disabled = true;
    phoneConnected = false;
    if (activeReceiveMode === 'online') {
      setStatus('idle', 'Online session ended');
    }
    updateControlsEnabled();
  };
}

function stopOnlineReceiveSession() {
  if (onlineWs) {
    try { onlineWs.close(1000, 'Stopped by user'); } catch {}
    onlineWs = null;
  }
  activeReceiveMode = 'local';
  updateModeBadge();
  els.connectOnlineBtn.disabled = false;
  els.disconnectOnlineBtn.disabled = true;
  els.onlineQrFrame.classList.add('hidden');
  setStatus('idle', 'Waiting for phone…');
  updateControlsEnabled();
}

// --- GUI-to-GUI Screen Sharing Sender ---
async function refreshDesktopSources() {
  els.sourceSelect.innerHTML = '';
  if (!window.biomechasoftDesktop?.getSources) {
    const opt = document.createElement('option');
    opt.value = '';
    opt.textContent = 'Run inside Biomechasoft desktop app';
    els.sourceSelect.appendChild(opt);
    return;
  }
  const sources = await window.biomechasoftDesktop.getSources();
  for (const s of sources) {
    const opt = document.createElement('option');
    opt.value = s.id;
    opt.textContent = `${s.isScreen ? '[Screen]' : '[Window]'} ${s.name}`;
    els.sourceSelect.appendChild(opt);
  }
}

async function startGuiScreenShare() {
  const sourceId = els.sourceSelect.value;
  if (!sourceId) {
    showToast('Select a screen or window to share');
    return;
  }

  const targetMode = els.shareModeSelect.value;
  let wsUrl;
  if (targetMode === 'online') {
    const relayBase = normalizeRelayBase(els.shareRelayInput.value);
    const code = els.shareCodeInput.value.replace(/\D/g, '');
    const pin = els.sharePinInput.value.trim();
    if (!relayBase || code.length < 6 || pin.length < 4) {
      showToast('Enter Relay URL, 9-digit Session ID, and PIN');
      return;
    }
    wsUrl = `${relayBase}?role=sender&code=${encodeURIComponent(code)}&pin=${encodeURIComponent(
      pin
    )}&device=${encodeURIComponent(currentPayload?.name || 'Biomechasoft Laptop')}`;
  } else {
    const host = els.targetHostInput.value.trim();
    const port = Number(els.targetPortInput.value.trim()) || 4789;
    const token = els.targetTokenInput.value.trim();
    if (!host || !token) {
      showToast('Enter receiver IP and pairing token');
      return;
    }
    wsUrl = `ws://${host}:${port}/ws?role=phone&token=${encodeURIComponent(token)}&device=${encodeURIComponent(
      currentPayload?.name || 'Biomechasoft Laptop'
    )}`;
  }

  try {
    shareStream = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: {
        mandatory: {
          chromeMediaSource: 'desktop',
          chromeMediaSourceId: sourceId,
          maxWidth: Number(els.widthRange.value) || 720,
          maxFrameRate: Number(els.fpsRange.value) || 15,
        },
      },
    });
  } catch (err) {
    showToast(`Capture failed: ${err.message}`);
    return;
  }

  const video = document.createElement('video');
  video.srcObject = shareStream;
  video.muted = true;
  await video.play();

  const sendCanvas = document.createElement('canvas');
  const sendCtx = sendCanvas.getContext('2d');

  shareWs = new WebSocket(wsUrl);
  els.startShareBtn.disabled = true;
  els.stopShareBtn.disabled = false;
  els.shareStatusNote.textContent = 'Connecting to receiver…';

  shareWs.onopen = () => {
    els.shareStatusNote.textContent = 'Sharing your screen live (view-only).';
    shareWs.send(
      JSON.stringify({
        type: 'hello',
        device: `${currentPayload?.name || 'Laptop'} (GUI Share)`,
        width: video.videoWidth,
        height: video.videoHeight,
      })
    );
    shareWs.send(JSON.stringify({ type: 'status', state: 'mirroring', message: 'Laptop screen live' }));

    const sendFrame = () => {
      if (!shareWs || shareWs.readyState !== WebSocket.OPEN || !shareStream) return;
      if (shareWs.bufferedAmount > 1024 * 1024) return;
      const maxW = Number(els.widthRange.value) || 720;
      const scale = video.videoWidth > maxW ? maxW / video.videoWidth : 1;
      sendCanvas.width = Math.max(2, Math.round(video.videoWidth * scale));
      sendCanvas.height = Math.max(2, Math.round(video.videoHeight * scale));
      sendCtx.drawImage(video, 0, 0, sendCanvas.width, sendCanvas.height);
      const q = (Number(els.qualityRange.value) || 65) / 100;
      sendCanvas.toBlob(
        (blob) => {
          if (blob && shareWs && shareWs.readyState === WebSocket.OPEN) {
            shareWs.send(blob);
            shareWs.send(
              JSON.stringify({ type: 'frame-meta', width: sendCanvas.width, height: sendCanvas.height })
            );
          }
        },
        'image/jpeg',
        q
      );
    };

    const intervalMs = Math.max(33, Math.round(1000 / (Number(els.fpsRange.value) || 15)));
    shareTimer = setInterval(sendFrame, intervalMs);
    showToast('GUI screen sharing started');
  };

  shareWs.onmessage = (e) => {
    try {
      const msg = JSON.parse(e.data);
      if (msg.type === 'control' && msg.action === 'stop') stopGuiScreenShare();
    } catch {}
  };
  shareWs.onerror = () => showToast('Failed to reach receiver');
  shareWs.onclose = () => stopGuiScreenShare();
}

function stopGuiScreenShare() {
  if (shareTimer) { clearInterval(shareTimer); shareTimer = null; }
  if (shareStream) { shareStream.getTracks().forEach((t) => t.stop()); shareStream = null; }
  if (shareWs) { try { shareWs.close(1000, 'Stopped by sender'); } catch {} shareWs = null; }
  els.startShareBtn.disabled = false;
  els.stopShareBtn.disabled = true;
  els.shareStatusNote.textContent =
    'View-only GUI-to-GUI sharing: the receiver can see your screen and cannot control your mouse or keyboard.';
}

// --- Event Wiring ---
document.querySelectorAll('.mode-tab').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.mode-tab').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    const tab = btn.dataset.tab;
    els.tabLocal.classList.toggle('hidden', tab !== 'local');
    els.tabOnline.classList.toggle('hidden', tab !== 'online');
    els.tabShare.classList.toggle('hidden', tab !== 'share');
    if (tab === 'share') void refreshDesktopSources();
  });
});

els.toggleSidebarBtn.addEventListener('click', () => setSidebarHidden(!sidebarHidden));
document.querySelectorAll('.close-sidebar-btn').forEach((b) =>
  b.addEventListener('click', () => setSidebarHidden(true))
);

els.shareModeSelect.addEventListener('change', () => {
  const isOnline = els.shareModeSelect.value === 'online';
  els.shareLocalFields.classList.toggle('hidden', isOnline);
  els.shareOnlineFields.classList.toggle('hidden', !isOnline);
});

els.refreshSourcesBtn.addEventListener('click', () => void refreshDesktopSources());
els.startShareBtn.addEventListener('click', () => void startGuiScreenShare());
els.stopShareBtn.addEventListener('click', () => stopGuiScreenShare());

els.regenOnlineBtn.addEventListener('click', () => {
  generateOnlineSession();
  showToast('Generated new Online Session ID & PIN');
});
els.connectOnlineBtn.addEventListener('click', () => void startOnlineReceiveSession());
els.disconnectOnlineBtn.addEventListener('click', () => stopOnlineReceiveSession());

els.ifaceSelect.addEventListener('change', async () => {
  await fetch('/api/session/host', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ host: els.ifaceSelect.value }),
  });
  await loadSession();
  showToast(`QR updated for ${els.ifaceSelect.value}`);
});

els.regenBtn.addEventListener('click', async () => {
  await fetch('/api/session/regenerate', { method: 'POST' });
  await loadSession();
  connectLocalWebSocket();
  showToast('Generated new local pairing session');
});

els.copyManualBtn.addEventListener('click', async () => {
  if (!currentPayload) return;
  try {
    await navigator.clipboard.writeText(JSON.stringify(currentPayload));
    showToast('Pairing JSON copied');
  } catch {}
});

els.presetFastBtn.addEventListener('click', () => setPreset(20, 50, 540, true));
els.presetBalancedBtn.addEventListener('click', () => setPreset(15, 65, 720, true));
els.presetSafeHdBtn.addEventListener('click', () => setPreset(10, 70, 1080, true));
els.fpsRange.addEventListener('input', () => { els.fpsVal.textContent = `${els.fpsRange.value} fps`; });
els.qualityRange.addEventListener('input', () => { els.qualityVal.textContent = `${els.qualityRange.value}%`; });
els.widthRange.addEventListener('input', () => { els.widthVal.textContent = `${els.widthRange.value} px`; });

els.volumeRange.addEventListener('input', () => {
  els.volumeVal.textContent = `${els.volumeRange.value}%`;
  if (gainNode) gainNode.gain.value = audioMuted ? 0 : Number(els.volumeRange.value) / 100;
});

els.audioRouteSelect.addEventListener('change', () => {
  const mode = els.audioRouteSelect.value;
  audioMuted = mode === 'phone';
  if (gainNode) gainNode.gain.value = audioMuted ? 0 : Number(els.volumeRange.value) / 100;
  sendControl('audioMode', { mode });
  updateControlsEnabled();
  showToast(`Audio output: ${mode}`);
});

els.muteBtn.addEventListener('click', () => {
  audioMuted = !audioMuted;
  ensureAudioContext();
  if (gainNode) gainNode.gain.value = audioMuted ? 0 : Number(els.volumeRange.value) / 100;
  updateControlsEnabled();
});

els.applyConfigBtn.addEventListener('click', () => {
  sendControl('config', {
    fps: Number(els.fpsRange.value),
    quality: Number(els.qualityRange.value),
    maxWidth: Number(els.widthRange.value),
  });
  sendControl('audioMode', { mode: els.audioRouteSelect.value });
  showToast('Applied settings to sender');
});

els.viewModeBtn.addEventListener('click', () => {
  autoCrop = !autoCrop;
  framesSinceCropCheck = 10;
  els.viewModeBtn.textContent = autoCrop ? 'Auto Crop: ON' : 'Auto Crop: OFF';
  els.viewModeBtn.classList.toggle('active', autoCrop);
  if (lastBitmap) renderBitmap(lastBitmap);
});

els.rotateBtn.addEventListener('click', () => {
  rotation = (rotation + 90) % 360;
  updateControlsEnabled();
  if (lastBitmap) renderBitmap(lastBitmap);
});

els.landscapeBtn.addEventListener('click', () => {
  rotation = rotation === 90 || rotation === 270 ? 0 : 90;
  updateControlsEnabled();
  if (lastBitmap) renderBitmap(lastBitmap);
});

els.pauseBtn.addEventListener('click', () => sendControl(isPaused ? 'resume' : 'pause'));
els.stopBtn.addEventListener('click', () => {
  if (isRecording) stopRecording();
  sendControl('stop');
});

els.shotBtn.addEventListener('click', () => {
  if (!hasFrame) return;
  const link = document.createElement('a');
  link.download = `biomechasoft-${Date.now()}.png`;
  link.href = els.mirrorCanvas.toDataURL('image/png');
  link.click();
  showToast('Screenshot saved');
});

els.recordBtn.addEventListener('click', () => (isRecording ? stopRecording() : startRecording()));
els.fullscreenBtn.addEventListener('click', () => {
  if (!document.fullscreenElement) els.stage.requestFullscreen?.();
  else document.exitFullscreen?.();
});

els.retryBtn.addEventListener('click', async () => {
  if (activeReceiveMode === 'online') await startOnlineReceiveSession();
  else { await loadSession(); connectLocalWebSocket(); }
});

els.safeModeBtn.addEventListener('click', () => setPreset(15, 65, 720, true));

window.addEventListener('resize', () => { if (lastBitmap) renderBitmap(lastBitmap); });
document.addEventListener('fullscreenchange', () => {
  els.fullscreenBtn.textContent = document.fullscreenElement ? 'Exit Full' : 'Fullscreen';
  requestAnimationFrame(() => { if (lastBitmap) renderBitmap(lastBitmap); });
});

// Live FPS & bandwidth
setInterval(() => {
  const now = performance.now();
  const dt = (now - lastStatsTick) / 1000;
  if (dt > 0 && phoneConnected) {
    els.fpsChip.textContent = `${Math.round(frameCount / dt)} fps`;
    els.bwChip.textContent = `${Math.round(bytesCount / 1024 / dt)} KB/s`;
  }
  frameCount = 0;
  bytesCount = 0;
  lastStatsTick = now;
}, 1000);

// Init
(async () => {
  generateOnlineSession();
  const savedRelay = localStorage.getItem('biomechasoft_relay_url') || '';
  if (savedRelay) {
    els.relayUrlInput.value = savedRelay;
    els.shareRelayInput.value = savedRelay;
  }
  await loadSession();
  connectLocalWebSocket();
  updateControlsEnabled();
})();
