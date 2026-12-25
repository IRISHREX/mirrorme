const els = {
  workspace: document.getElementById('workspace'),
  toggleSidebarBtn: document.getElementById('toggleSidebarBtn'),
  toggleSidebarText: document.getElementById('toggleSidebarText'),
  settingsBtn: document.getElementById('settingsBtn'),
  settingsModal: document.getElementById('settingsModal'),
  closeSettingsBtn: document.getElementById('closeSettingsBtn'),
  statusPill: document.getElementById('statusPill'),
  statusText: document.getElementById('statusText'),

  // Stats (inside Settings)
  deviceChip: document.getElementById('deviceChip'),
  resChip: document.getElementById('resChip'),
  fpsChip: document.getElementById('fpsChip'),
  bwChip: document.getElementById('bwChip'),

  // Tabs
  tabLocal: document.getElementById('tabLocal'),
  tabOnline: document.getElementById('tabOnline'),
  tabShare: document.getElementById('tabShare'),

  // Local
  qrImage: document.getElementById('qrImage'),
  ifaceSelect: document.getElementById('ifaceSelect'),
  manualHost: document.getElementById('manualHost'),
  manualToken: document.getElementById('manualToken'),
  copyManualBtn: document.getElementById('copyManualBtn'),
  regenBtn: document.getElementById('regenBtn'),

  // Online
  relayUrlInput: document.getElementById('relayUrlInput'),
  onlineCode: document.getElementById('onlineCode'),
  onlinePin: document.getElementById('onlinePin'),
  onlineQrFrame: document.getElementById('onlineQrFrame'),
  onlineQrImage: document.getElementById('onlineQrImage'),
  regenOnlineBtn: document.getElementById('regenOnlineBtn'),
  connectOnlineBtn: document.getElementById('connectOnlineBtn'),
  disconnectOnlineBtn: document.getElementById('disconnectOnlineBtn'),

  // Share GUI-to-GUI
  refreshSourcesBtn: document.getElementById('refreshSourcesBtn'),
  sourceSelect: document.getElementById('sourceSelect'),
  shareModeSelect: document.getElementById('shareModeSelect'),
  shareLocalFields: document.getElementById('shareLocalFields'),
  shareOnlineFields: document.getElementById('shareOnlineFields'),
  targetHostInput: document.getElementById('targetHostInput'),
  targetPortInput: document.getElementById('targetPortInput'),
  targetTokenInput: document.getElementById('targetTokenInput'),
  shareCodeInput: document.getElementById('shareCodeInput'),
  sharePinInput: document.getElementById('sharePinInput'),
  startShareBtn: document.getElementById('startShareBtn'),
  stopShareBtn: document.getElementById('stopShareBtn'),
  shareStatusNote: document.getElementById('shareStatusNote'),

  // Settings controls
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
  rotateBtn: document.getElementById('rotateBtn'),
  landscapeBtn: document.getElementById('landscapeBtn'),
  zoomOutBtn: document.getElementById('zoomOutBtn'),
  zoomInBtn: document.getElementById('zoomInBtn'),
  zoomVal: document.getElementById('zoomVal'),
  muteBtn: document.getElementById('muteBtn'),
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

let ws = null;
let onlineWs = null;
let shareWs = null;
let shareStream = null;
let shareTimer = null;
let activeReceiveMode = 'local';

let currentPayload = null;
let onlineSession = { code: '', pin: '' };
let lastBitmap = null;
let rotation = 0; // 0, 90, 180, 270
let zoomFactor = 1.0; // Strictly manual zoom (NO auto-zoom / NO auto-crop!)
let phoneConnected = false;
let hasFrame = false;
let decodingFrame = false;
let sidebarHidden = false;

// Audio playback state (Web Audio PCM16LE)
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
  showToast._timer = setTimeout(() => els.toast.classList.remove('show'), 2400);
}

function setStatus(state, text) {
  els.statusPill.className = `status-pill status-${state}`;
  els.statusText.textContent = text;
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

  // Audio Packet: 'A' 'U' + uint32LE sampleRate + uint8 channels + PCM16LE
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
      const chData = audioBuf.getChannelData(ch);
      for (let i = 0; i < sampleCount; i += 1) {
        chData[i] = pcmView.getInt16((i * channels + ch) * 2, true) / 32768;
      }
    }

    const src = ac.createBufferSource();
    src.buffer = audioBuf;
    src.connect(gainNode);
    const now = ac.currentTime;
    if (nextAudioTime < now || nextAudioTime > now + 0.5) nextAudioTime = now + 0.06;
    src.start(nextAudioTime);
    nextAudioTime += audioBuf.duration;
    return;
  }

  // Video JPEG frame (no auto-crop, no auto-zoom!)
  frameCount += 1;
  if (decodingFrame) return;
  decodingFrame = true;
  try {
    const bitmap = await createImageBitmap(new Blob([buf], { type: 'image/jpeg' }));
    if (lastBitmap) {
      try { lastBitmap.close(); } catch {}
    }
    lastBitmap = bitmap;
    if (!hasFrame) showMirror();
    hideReconnect();
    renderBitmap(bitmap);
  } catch {
  } finally {
    decodingFrame = false;
  }
}

// Pure exact-frame rendering with manual rotation & manual zoom ONLY
function renderBitmap(bitmap) {
  if (!bitmap) return;

  const sw = bitmap.width;
  const sh = bitmap.height;
  const rotated = rotation === 90 || rotation === 270;
  const contentW = rotated ? sh : sw;
  const contentH = rotated ? sw : sh;

  const rect = els.screenWrap.getBoundingClientRect();
  const availW = Math.max(120, Math.floor(rect.width) - 8);
  const availH = Math.max(120, Math.floor(rect.height) - 8);
  const fitScale = Math.min(availW / contentW, availH / contentH);

  // Apply ONLY manual zoomFactor (default 1.0 = exact full frame, zero cropping!)
  const displayW = Math.max(1, Math.floor(contentW * fitScale * zoomFactor));
  const displayH = Math.max(1, Math.floor(contentH * fitScale * zoomFactor));

  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const canvasW = Math.max(1, Math.floor(contentW * fitScale * dpr));
  const canvasH = Math.max(1, Math.floor(contentH * fitScale * dpr));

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
  const s = Math.min(cw / contentW, ch / contentH);
  ctx.drawImage(bitmap, 0, 0, sw, sh, (-sw * s) / 2, (-sh * s) / 2, sw * s, sh * s);
  ctx.restore();
}

function updateControlsEnabled() {
  els.applyConfigBtn.disabled = !phoneConnected;
  els.stopBtn.disabled = !phoneConnected;
  els.rotateBtn.disabled = !hasFrame;
  els.landscapeBtn.disabled = !hasFrame;
  els.zoomOutBtn.disabled = !hasFrame;
  els.zoomInBtn.disabled = !hasFrame;
  els.shotBtn.disabled = !hasFrame;
  els.recordBtn.disabled = !hasFrame && !isRecording;
  els.fullscreenBtn.disabled = !hasFrame;
  els.landscapeBtn.classList.toggle('active', rotation === 90 || rotation === 270);
  els.muteBtn.classList.toggle('active', !audioMuted);
  els.muteBtn.textContent = audioMuted ? 'Audio: OFF' : 'Audio: ON';
  els.zoomVal.textContent = `${Math.round(zoomFactor * 100)}%`;
}

function showEmpty(title, desc) {
  hasFrame = false;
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

function hideReconnect() { els.reconnectOverlay.classList.add('hidden'); }
function showReconnect(reasonText) {
  els.reconnectReason.textContent = reasonText || 'Connection dropped. Retry or switch to Safe Mode.';
  els.reconnectOverlay.classList.remove('hidden');
}

function getActiveControlSocket() {
  return activeReceiveMode === 'online' && onlineWs?.readyState === WebSocket.OPEN ? onlineWs : ws;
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
    sendControl('config', { fps, quality, maxWidth });
    showToast(`${maxWidth}p • ${fps}fps • ${quality}%`);
  }
}

function formatDuration(ms) {
  const t = Math.floor(ms / 1000);
  return `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`;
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
      a.download = `biomechasoft-${Date.now()}.webm`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 5000);
      showToast('Recording saved (.webm)');
    };
    mediaRecorder.start(250);
    isRecording = true;
    recordStartMs = Date.now();
    els.recordBtn.classList.add('recording');
    els.recordText.textContent = '00:00';
    recordTimer = setInterval(() => {
      els.recordText.textContent = formatDuration(Date.now() - recordStartMs);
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
      els.deviceChip.textContent = msg.device || 'Device';
      setStatus(msg.state === 'mirroring' ? 'mirroring' : 'connected', msg.state === 'mirroring' ? 'Live' : 'Connected');
    }
  } else if (msg.type === 'relay-ready') {
    setStatus('connected', 'Online Ready');
    showEmpty('Online Ready', `Share ID ${els.onlineCode.textContent} & PIN ${onlineSession.pin}`);
  } else if (msg.type === 'phone-connected') {
    phoneConnected = true;
    hideReconnect();
    els.deviceChip.textContent = msg.device || 'Device';
    setStatus('connected', 'Connected');
    showToast(`${msg.device || 'Device'} connected`);
  } else if (msg.type === 'phone-status') {
    phoneConnected = true;
    if (msg.state === 'mirroring') { hideReconnect(); setStatus('mirroring', 'Live'); }
    else if (msg.state === 'paused') setStatus('paused', 'Paused');
    else if (msg.state === 'stopped') {
      if (isRecording) stopRecording();
      setStatus('connected', 'Stopped');
      showEmpty('Stopped', 'Reconnect anytime from the sender.');
    }
  } else if (msg.type === 'frame-meta') {
    if (msg.width && msg.height) els.resChip.textContent = `${msg.width} × ${msg.height}`;
  } else if (msg.type === 'audio-mode') {
    els.audioRouteSelect.value = msg.mode;
  } else if (msg.type === 'phone-disconnected') {
    if (isRecording) stopRecording();
    phoneConnected = false;
    els.fpsChip.textContent = '0 fps';
    els.bwChip.textContent = '0 KB/s';
    if (msg.unexpected && hasFrame) {
      setStatus('error', 'Dropped');
      showReconnect(msg.reason);
    } else {
      els.deviceChip.textContent = 'No device';
      els.resChip.textContent = '— × —';
      hideReconnect();
      setStatus('idle', 'Ready');
      showEmpty('Ready to view', 'Scan the QR code from Biomechasoft on your phone.');
    }
  } else if (msg.type === 'session-updated') {
    if (isRecording) stopRecording();
    hideReconnect();
    loadSession().then(() => connectLocalWebSocket());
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
  phoneConnected = Boolean(data.phoneConnected);
  updateControlsEnabled();
}

function connectLocalWebSocket() {
  if (ws) { try { ws.onclose = null; ws.close(); } catch {} }
  const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
  ws = new WebSocket(`${proto}//${location.host}/ws?role=viewer&token=${encodeURIComponent(currentPayload?.token || '')}`);
  ws.binaryType = 'blob';
  ws.onmessage = async (e) => {
    if (activeReceiveMode !== 'local') return;
    if (e.data instanceof Blob) await handleIncomingBinary(e.data);
    else try { handleIncomingJson(JSON.parse(e.data)); } catch {}
  };
  ws.onclose = () => setTimeout(() => { if (document.visibilityState !== 'hidden') connectLocalWebSocket(); }, 1500);
}

async function startOnlineReceiveSession() {
  const relayBase = normalizeRelayBase(els.relayUrlInput.value);
  if (!relayBase) {
    els.settingsModal.classList.remove('hidden');
    showToast('Set your Relay Server URL in Settings');
    return;
  }
  localStorage.setItem('biomechasoft_relay_url', els.relayUrlInput.value.trim());
  if (onlineWs) try { onlineWs.close(); } catch {}
  activeReceiveMode = 'online';

  try {
    const qrRes = await fetch('/api/qr', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        text: JSON.stringify({
          mode: 'online',
          relayUrl: els.relayUrlInput.value.trim(),
          code: onlineSession.code,
          pin: onlineSession.pin,
          name: currentPayload?.name || 'Biomechasoft',
        }),
      }),
    });
    const qrData = await qrRes.json();
    if (qrData.qrDataUrl) {
      els.onlineQrImage.src = qrData.qrDataUrl;
      els.onlineQrFrame.classList.remove('hidden');
    }
  } catch {}

  onlineWs = new WebSocket(`${relayBase}?role=viewer&code=${onlineSession.code}&pin=${onlineSession.pin}`);
  onlineWs.binaryType = 'blob';
  els.connectOnlineBtn.disabled = true;
  els.disconnectOnlineBtn.disabled = false;
  setStatus('requesting', 'Connecting…');
  onlineWs.onmessage = async (e) => {
    if (e.data instanceof Blob) await handleIncomingBinary(e.data);
    else try { handleIncomingJson(JSON.parse(e.data)); } catch {}
  };
  onlineWs.onerror = () => showToast('Relay error — check URL in Settings');
  onlineWs.onclose = () => {
    els.connectOnlineBtn.disabled = false;
    els.disconnectOnlineBtn.disabled = true;
    phoneConnected = false;
    if (activeReceiveMode === 'online') setStatus('idle', 'Ready');
    updateControlsEnabled();
  };
}

function stopOnlineReceiveSession() {
  if (onlineWs) { try { onlineWs.close(1000, 'Stopped'); } catch {} onlineWs = null; }
  activeReceiveMode = 'local';
  els.connectOnlineBtn.disabled = false;
  els.disconnectOnlineBtn.disabled = true;
  els.onlineQrFrame.classList.add('hidden');
  setStatus('idle', 'Ready');
  updateControlsEnabled();
}

// --- GUI-to-GUI Sender ---
async function refreshDesktopSources() {
  els.sourceSelect.innerHTML = '';
  if (!window.biomechasoftDesktop?.getSources) {
    const opt = document.createElement('option');
    opt.value = '';
    opt.textContent = 'Run inside Biomechasoft app';
    els.sourceSelect.appendChild(opt);
    return;
  }
  const sources = await window.biomechasoftDesktop.getSources();
  for (const s of sources) {
    const opt = document.createElement('option');
    opt.value = s.id;
    opt.textContent = `${s.isScreen ? 'Screen' : 'Window'}: ${s.name}`;
    els.sourceSelect.appendChild(opt);
  }
}

async function startGuiScreenShare() {
  const sourceId = els.sourceSelect.value;
  if (!sourceId) return showToast('Pick a screen or window');

  let wsUrl;
  if (els.shareModeSelect.value === 'online') {
    const relayBase = normalizeRelayBase(els.relayUrlInput.value);
    const code = els.shareCodeInput.value.replace(/\D/g, '');
    const pin = els.sharePinInput.value.trim();
    if (!relayBase || code.length < 6 || pin.length < 4) {
      els.settingsModal.classList.remove('hidden');
      return showToast('Set Relay URL in Settings and enter ID & PIN');
    }
    wsUrl = `${relayBase}?role=sender&code=${code}&pin=${encodeURIComponent(pin)}&device=${encodeURIComponent(currentPayload?.name || 'Laptop')}`;
  } else {
    const host = els.targetHostInput.value.trim();
    const port = Number(els.targetPortInput.value.trim()) || 4789;
    const token = els.targetTokenInput.value.trim();
    if (!host || !token) return showToast('Enter receiver IP and token');
    wsUrl = `ws://${host}:${port}/ws?role=phone&token=${encodeURIComponent(token)}&device=${encodeURIComponent(currentPayload?.name || 'Laptop')}`;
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
    return showToast(`Capture failed: ${err.message}`);
  }

  const video = document.createElement('video');
  video.srcObject = shareStream;
  video.muted = true;
  await video.play();
  const c = document.createElement('canvas');
  const cx = c.getContext('2d');

  shareWs = new WebSocket(wsUrl);
  els.startShareBtn.disabled = true;
  els.stopShareBtn.disabled = false;
  els.shareStatusNote.textContent = 'Connecting…';

  shareWs.onopen = () => {
    els.shareStatusNote.textContent = 'Sharing live (view-only).';
    shareWs.send(JSON.stringify({ type: 'hello', device: `${currentPayload?.name || 'Laptop'} (GUI)`, width: video.videoWidth, height: video.videoHeight }));
    shareWs.send(JSON.stringify({ type: 'status', state: 'mirroring', message: 'Live' }));

    shareTimer = setInterval(() => {
      if (!shareWs || shareWs.readyState !== WebSocket.OPEN || !shareStream || shareWs.bufferedAmount > 1024 * 1024) return;
      const maxW = Number(els.widthRange.value) || 720;
      const scale = video.videoWidth > maxW ? maxW / video.videoWidth : 1;
      c.width = Math.max(2, Math.round(video.videoWidth * scale));
      c.height = Math.max(2, Math.round(video.videoHeight * scale));
      cx.drawImage(video, 0, 0, c.width, c.height);
      c.toBlob((blob) => {
        if (blob && shareWs?.readyState === WebSocket.OPEN) {
          shareWs.send(blob);
          shareWs.send(JSON.stringify({ type: 'frame-meta', width: c.width, height: c.height }));
        }
      }, 'image/jpeg', (Number(els.qualityRange.value) || 65) / 100);
    }, Math.max(33, Math.round(1000 / (Number(els.fpsRange.value) || 15))));
  };
  shareWs.onmessage = (e) => {
    try { if (JSON.parse(e.data).action === 'stop') stopGuiScreenShare(); } catch {}
  };
  shareWs.onclose = () => stopGuiScreenShare();
}

function stopGuiScreenShare() {
  if (shareTimer) { clearInterval(shareTimer); shareTimer = null; }
  if (shareStream) { shareStream.getTracks().forEach((t) => t.stop()); shareStream = null; }
  if (shareWs) { try { shareWs.close(1000, 'Stopped'); } catch {} shareWs = null; }
  els.startShareBtn.disabled = false;
  els.stopShareBtn.disabled = true;
  els.shareStatusNote.textContent = 'View-only (no remote control).';
}

// --- Events ---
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

els.toggleSidebarBtn.addEventListener('click', () => {
  sidebarHidden = !sidebarHidden;
  els.workspace.classList.toggle('sidebar-hidden', sidebarHidden);
  els.toggleSidebarText.textContent = sidebarHidden ? 'Connect' : 'Hide Connect';
  requestAnimationFrame(() => { if (lastBitmap) renderBitmap(lastBitmap); });
});

els.settingsBtn.addEventListener('click', () => els.settingsModal.classList.remove('hidden'));
els.closeSettingsBtn.addEventListener('click', () => els.settingsModal.classList.add('hidden'));
els.settingsModal.addEventListener('click', (e) => {
  if (e.target === els.settingsModal) els.settingsModal.classList.add('hidden');
});

els.shareModeSelect.addEventListener('change', () => {
  const isOnline = els.shareModeSelect.value === 'online';
  els.shareLocalFields.classList.toggle('hidden', isOnline);
  els.shareOnlineFields.classList.toggle('hidden', !isOnline);
});

els.refreshSourcesBtn.addEventListener('click', () => void refreshDesktopSources());
els.startShareBtn.addEventListener('click', () => void startGuiScreenShare());
els.stopShareBtn.addEventListener('click', () => stopGuiScreenShare());
els.regenOnlineBtn.addEventListener('click', () => { generateOnlineSession(); showToast('New ID generated'); });
els.connectOnlineBtn.addEventListener('click', () => void startOnlineReceiveSession());
els.disconnectOnlineBtn.addEventListener('click', () => stopOnlineReceiveSession());

els.ifaceSelect.addEventListener('change', async () => {
  await fetch('/api/session/host', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ host: els.ifaceSelect.value }),
  });
  await loadSession();
});

els.regenBtn.addEventListener('click', async () => {
  await fetch('/api/session/regenerate', { method: 'POST' });
  await loadSession();
  connectLocalWebSocket();
});

els.copyManualBtn.addEventListener('click', async () => {
  if (!currentPayload) return;
  try { await navigator.clipboard.writeText(JSON.stringify(currentPayload)); showToast('Copied'); } catch {}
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
});

els.applyConfigBtn.addEventListener('click', () => {
  sendControl('config', {
    fps: Number(els.fpsRange.value),
    quality: Number(els.qualityRange.value),
    maxWidth: Number(els.widthRange.value),
  });
  sendControl('audioMode', { mode: els.audioRouteSelect.value });
  showToast('Applied');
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

els.zoomOutBtn.addEventListener('click', () => {
  zoomFactor = Math.max(0.5, Math.round((zoomFactor - 0.15) * 100) / 100);
  updateControlsEnabled();
  if (lastBitmap) renderBitmap(lastBitmap);
});

els.zoomInBtn.addEventListener('click', () => {
  zoomFactor = Math.min(3.0, Math.round((zoomFactor + 0.15) * 100) / 100);
  updateControlsEnabled();
  if (lastBitmap) renderBitmap(lastBitmap);
});

els.muteBtn.addEventListener('click', () => {
  audioMuted = !audioMuted;
  ensureAudioContext();
  if (gainNode) gainNode.gain.value = audioMuted ? 0 : Number(els.volumeRange.value) / 100;
  updateControlsEnabled();
});

els.shotBtn.addEventListener('click', () => {
  if (!hasFrame) return;
  const a = document.createElement('a');
  a.download = `biomechasoft-${Date.now()}.png`;
  a.href = els.mirrorCanvas.toDataURL('image/png');
  a.click();
  showToast('Screenshot saved');
});

els.recordBtn.addEventListener('click', () => (isRecording ? stopRecording() : startRecording()));
els.fullscreenBtn.addEventListener('click', () => {
  if (!document.fullscreenElement) els.stage.requestFullscreen?.();
  else document.exitFullscreen?.();
});

els.stopBtn.addEventListener('click', () => {
  if (isRecording) stopRecording();
  sendControl('stop');
});

els.retryBtn.addEventListener('click', async () => {
  if (activeReceiveMode === 'online') await startOnlineReceiveSession();
  else { await loadSession(); connectLocalWebSocket(); }
});

els.safeModeBtn.addEventListener('click', () => setPreset(15, 65, 720, true));

window.addEventListener('resize', () => { if (lastBitmap) renderBitmap(lastBitmap); });
document.addEventListener('fullscreenchange', () => {
  els.fullscreenBtn.textContent = document.fullscreenElement ? 'Exit' : 'Full';
  requestAnimationFrame(() => { if (lastBitmap) renderBitmap(lastBitmap); });
});

setInterval(() => {
  const dt = (performance.now() - lastStatsTick) / 1000;
  if (dt > 0 && phoneConnected) {
    els.fpsChip.textContent = `${Math.round(frameCount / dt)} fps`;
    els.bwChip.textContent = `${Math.round(bytesCount / 1024 / dt)} KB/s`;
  }
  frameCount = 0;
  bytesCount = 0;
  lastStatsTick = performance.now();
}, 1000);

const DEFAULT_RELAY_URL = 'wss://biomechasoft-relay.onrender.com';

(async () => {
  generateOnlineSession();
  const savedRelay = localStorage.getItem('biomechasoft_relay_url') || DEFAULT_RELAY_URL;
  els.relayUrlInput.value = savedRelay;
  await loadSession();
  connectLocalWebSocket();
  updateControlsEnabled();
})();
