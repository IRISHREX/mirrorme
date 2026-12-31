const MAX_DEVICES = 4;
const DEFAULT_RELAY_URL = 'wss://biomechasoft-relay.onrender.com';

const els = {
  workspace: document.getElementById('workspace'),
  drawerBackdrop: document.getElementById('drawerBackdrop'),
  toggleSidebarBtn: document.getElementById('toggleSidebarBtn'),
  toggleSidebarText: document.getElementById('toggleSidebarText'),
  manualBtn: document.getElementById('manualBtn'),
  manualModal: document.getElementById('manualModal'),
  closeManualBtn: document.getElementById('closeManualBtn'),
  settingsBtn: document.getElementById('settingsBtn'),
  settingsModal: document.getElementById('settingsModal'),
  settingsTitle: document.getElementById('settingsTitle'),
  closeSettingsBtn: document.getElementById('closeSettingsBtn'),
  statusPill: document.getElementById('statusPill'),
  statusText: document.getElementById('statusText'),
  deviceGrid: document.getElementById('deviceGrid'),
  stage: document.getElementById('stage'),

  // Identity / Presence
  myIdBadge: document.getElementById('myIdBadge'),
  presenceDot: document.getElementById('presenceDot'),
  myIdTopText: document.getElementById('myIdTopText'),
  myDeviceId: document.getElementById('myDeviceId'),
  myDeviceNameInput: document.getElementById('myDeviceNameInput'),
  saveMyNameBtn: document.getElementById('saveMyNameBtn'),
  copyMyIdBtn: document.getElementById('copyMyIdBtn'),
  presenceStatusText: document.getElementById('presenceStatusText'),

  // Saved Peers / Ping
  pingIdInput: document.getElementById('pingIdInput'),
  pingNameInput: document.getElementById('pingNameInput'),
  pingPeerBtn: document.getElementById('pingPeerBtn'),
  refreshPeersBtn: document.getElementById('refreshPeersBtn'),
  savedCountBadge: document.getElementById('savedCountBadge'),
  savedPeersList: document.getElementById('savedPeersList'),

  // Sharing / Control Safety Banner (Sender Side)
  sharingBanner: document.getElementById('sharingBanner'),
  sharingBannerText: document.getElementById('sharingBannerText'),
  senderPttBtn: document.getElementById('senderPttBtn'),
  revokeControlBtn: document.getElementById('revokeControlBtn'),
  bannerStopShareBtn: document.getElementById('bannerStopShareBtn'),

  // Consent Modals
  pingModal: document.getElementById('pingModal'),
  pingFromName: document.getElementById('pingFromName'),
  pingFromId: document.getElementById('pingFromId'),
  pingCountdown: document.getElementById('pingCountdown'),
  allowPingBtn: document.getElementById('allowPingBtn'),
  denyPingBtn: document.getElementById('denyPingBtn'),
  controlModal: document.getElementById('controlModal'),
  ctrlFromName: document.getElementById('ctrlFromName'),
  ctrlCountdown: document.getElementById('ctrlCountdown'),
  allowCtrlBtn: document.getElementById('allowCtrlBtn'),
  denyCtrlBtn: document.getElementById('denyCtrlBtn'),

  // Slot selector
  slotPills: document.querySelectorAll('.slot-pill'),
  setupFourBtn: document.getElementById('setupFourBtn'),
  layoutBtns: document.querySelectorAll('.layout-btn'),

  // Stats
  deviceChip: document.getElementById('deviceChip'),
  resChip: document.getElementById('resChip'),
  fpsChip: document.getElementById('fpsChip'),
  bwChip: document.getElementById('bwChip'),

  // Tabs
  tabPeers: document.getElementById('tabPeers'),
  tabLocal: document.getElementById('tabLocal'),
  tabOnline: document.getElementById('tabOnline'),
  tabShare: document.getElementById('tabShare'),

  // Local
  localCardTitle: document.getElementById('localCardTitle'),
  qrImage: document.getElementById('qrImage'),
  ifaceSelect: document.getElementById('ifaceSelect'),
  manualHost: document.getElementById('manualHost'),
  manualToken: document.getElementById('manualToken'),
  copyManualBtn: document.getElementById('copyManualBtn'),
  regenBtn: document.getElementById('regenBtn'),
  regenAllBtn: document.getElementById('regenAllBtn'),

  // Online
  onlineCardTitle: document.getElementById('onlineCardTitle'),
  relayUrlInput: document.getElementById('relayUrlInput'),
  onlineCode: document.getElementById('onlineCode'),
  onlinePin: document.getElementById('onlinePin'),
  onlineQrFrame: document.getElementById('onlineQrFrame'),
  onlineQrImage: document.getElementById('onlineQrImage'),
  regenOnlineBtn: document.getElementById('regenOnlineBtn'),
  connectOnlineBtn: document.getElementById('connectOnlineBtn'),
  disconnectOnlineBtn: document.getElementById('disconnectOnlineBtn'),
  copyShareLinkBtn: document.getElementById('copyShareLinkBtn'),
  connectAllOnlineBtn: document.getElementById('connectAllOnlineBtn'),
  stopAllOnlineBtn: document.getElementById('stopAllOnlineBtn'),

  // Share GUI-to-GUI
  roleControllerBtn: document.getElementById('roleControllerBtn'),
  roleHostBtn: document.getElementById('roleHostBtn'),
  trustedCountBadge: document.getElementById('trustedCountBadge'),
  trustedControllersList: document.getElementById('trustedControllersList'),
  refreshSourcesBtn: document.getElementById('refreshSourcesBtn'),
  sourceSelect: document.getElementById('sourceSelect'),
  shareModeSelect: document.getElementById('shareModeSelect'),
  shareLanHostFields: document.getElementById('shareLanHostFields'),
  lanShareQrImg: document.getElementById('lanShareQrImg'),
  lanShareHost: document.getElementById('lanShareHost'),
  lanShareToken: document.getElementById('lanShareToken'),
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
  applyAllConfigBtn: document.getElementById('applyAllConfigBtn'),

  // Dock
  dockDeviceBadge: document.getElementById('dockDeviceBadge'),
  requestCtrlBtn: document.getElementById('requestCtrlBtn'),
  androidNavGroup: document.getElementById('androidNavGroup'),
  androidBackBtn: document.getElementById('androidBackBtn'),
  androidHomeBtn: document.getElementById('androidHomeBtn'),
  androidRecentsBtn: document.getElementById('androidRecentsBtn'),
  pttBtn: document.getElementById('pttBtn'),
  rotateBtn: document.getElementById('rotateBtn'),
  landscapeBtn: document.getElementById('landscapeBtn'),
  fillModeBtn: document.getElementById('fillModeBtn'),
  zoomOutBtn: document.getElementById('zoomOutBtn'),
  zoomInBtn: document.getElementById('zoomInBtn'),
  zoomVal: document.getElementById('zoomVal'),
  muteBtn: document.getElementById('muteBtn'),
  shotBtn: document.getElementById('shotBtn'),
  recordBtn: document.getElementById('recordBtn'),
  recordText: document.getElementById('recordText'),
  fullscreenBtn: document.getElementById('fullscreenBtn'),
  stopBtn: document.getElementById('stopBtn'),
  toast: document.getElementById('toast'),
};

const detectCanvas = document.createElement('canvas');
const detectCtx = detectCanvas.getContext('2d', { willReadFrequently: true });

const feedbackCanvas = document.createElement('canvas');
const feedbackCtx = feedbackCanvas.getContext('2d');

function drawClickFeedback(slot, x, y) {
  const canvas = slot.canvas;
  const ctx = canvas.getContext('2d');
  if (!ctx || canvas.width <= 0 || canvas.height <= 0) return;
  const rect = canvas.getBoundingClientRect();
  const scaleX = rect.width > 0 ? canvas.width / rect.width : 1;
  const scaleY = rect.height > 0 ? canvas.height / rect.height : 1;
  const cx = x * scaleX;
  const cy = y * scaleY;
  const r = Math.min(canvas.width, canvas.height) * 0.05;
  feedbackCanvas.width = canvas.width;
  feedbackCanvas.height = canvas.height;
  feedbackCtx.clearRect(0, 0, feedbackCanvas.width, feedbackCanvas.height);
  const grad = feedbackCtx.createRadialGradient(cx, cy, 0, cx, cy, r);
  grad.addColorStop(0, 'rgba(91, 143, 249, 0.5)');
  grad.addColorStop(1, 'rgba(91, 143, 249, 0)');
  feedbackCtx.fillStyle = grad;
  feedbackCtx.beginPath();
  feedbackCtx.arc(cx, cy, r, 0, Math.PI * 2);
  feedbackCtx.fill();
  ctx.drawImage(feedbackCanvas, 0, 0);
  setTimeout(() => {
    if (slot.lastBitmap) renderSlotBitmap(slot, slot.lastBitmap);
  }, 120);
}

// Global UI state
let selectedSlotId = 1;
let layoutMode = 'auto';
let previousLayoutBeforeFocus = 'auto';
let sidebarHidden = true;
let sessionInterfaces = [];
let sessionHostName = 'Biomechasoft';

// Identity & Presence state
let myIdentity = { deviceId: '', token: '', name: 'Biomechasoft PC' };
let savedPeers = [];
let peerStatuses = {}; // deviceId -> { online, name }
let presenceWs = null;
let presenceTimer = null;
let pendingPing = null;
let pingCountdownTimer = null;
let pendingCtrlRequest = null;
let ctrlCountdownTimer = null;
let senderControlGranted = false;
let senderRemoteName = '';
let senderRemotePeerId = '';
let trustedControllers = [];
let trustedHosts = [];

// Share GUI-to-GUI state
let shareWs = null;
let shareStream = null;
let shareTimer = null;
let sharePeerName = '';

// Shared Web Audio playback
let audioCtx = null;
let masterGain = null;
let senderAudioNextTime = 0;

// Walkie-Talkie Mic (Push-to-Talk) state
let pttStream = null;
let pttCtx = null;
let pttSource = null;
let pttProcessor = null;
let pttActiveTarget = null; // 'viewer' | 'sender' | null

// Recording state
let mediaRecorder = null;
let recordedChunks = [];
let recordingSlotId = null;
let recordStartMs = 0;
let recordTimer = null;

function showToast(msg) {
  els.toast.textContent = msg;
  els.toast.classList.add('show');
  clearTimeout(showToast._timer);
  showToast._timer = setTimeout(() => els.toast.classList.remove('show'), 2600);
}

function normalizeRelayBase(raw) {
  const trimmed = String(raw || '').trim().replace(/\/+$/, '');
  if (!trimmed) return '';
  const withScheme = trimmed.startsWith('ws://') || trimmed.startsWith('wss://') ? trimmed : `wss://${trimmed}`;
  return withScheme.endsWith('/relay') ? withScheme : `${withScheme}/relay`;
}

function buildOnlineShareLink(slot = getSlot(selectedSlotId)) {
  const raw = String(els.relayUrlInput.value || DEFAULT_RELAY_URL).trim().replace(/\/+$/, '').replace(/\/relay$/, '');
  const httpBase = raw.replace(/^wss:\/\//i, 'https://').replace(/^ws:\/\//i, 'http://');
  const baseWithScheme = /^https?:\/\//i.test(httpBase) ? httpBase : `https://${httpBase}`;
  return `${baseWithScheme}/share?code=${encodeURIComponent(slot.onlineSession.code)}&pin=${encodeURIComponent(slot.onlineSession.pin)}`;
}

function formatCode(code) {
  const s = String(code || '').replace(/\D/g, '');
  if (s.length < 9) return s || '—';
  return `${s.slice(0, 3)} ${s.slice(3, 6)} ${s.slice(6, 9)}`;
}

function generateOnlineCredentials() {
  return {
    code: String(Math.floor(100000000 + Math.random() * 900000000)),
    pin: String(Math.floor(100000 + Math.random() * 900000)),
    qrDataUrl: '',
  };
}

function ensureAudioContext() {
  if (!audioCtx) {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return null;
    audioCtx = new AudioCtx();
    masterGain = audioCtx.createGain();
    masterGain.gain.value = Number(els.volumeRange.value) / 100;
    masterGain.connect(audioCtx.destination);
    for (const s of slots) {
      s.gainNode = audioCtx.createGain();
      s.gainNode.gain.value = s.audioMuted ? 0 : 1;
      s.gainNode.connect(masterGain);
    }
  }
  if (audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

function playPcmPacket(buf, targetGainNode, timeRefKey, slotObj = null) {
  const ac = ensureAudioContext();
  if (!ac || !targetGainNode) return;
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
  src.connect(targetGainNode);
  const now = ac.currentTime;
  if (slotObj) {
    if (slotObj.nextAudioTime < now || slotObj.nextAudioTime > now + 0.5) slotObj.nextAudioTime = now + 0.06;
    src.start(slotObj.nextAudioTime);
    slotObj.nextAudioTime += audioBuf.duration;
  } else {
    if (senderAudioNextTime < now || senderAudioNextTime > now + 0.5) senderAudioNextTime = now + 0.06;
    src.start(senderAudioNextTime);
    senderAudioNextTime += audioBuf.duration;
  }
}

// --- Walkie-Talkie (Push-to-Talk) Mic ---
function buildAudioPacket(float32Left, sampleRate) {
  const sampleCount = float32Left.length;
  const buf = new ArrayBuffer(7 + sampleCount * 2);
  const u8 = new Uint8Array(buf);
  const dv = new DataView(buf);
  u8[0] = 0x41; // 'A'
  u8[1] = 0x55; // 'U'
  dv.setUint32(2, sampleRate, true);
  dv.setUint8(6, 1); // mono
  let offset = 7;
  for (let i = 0; i < sampleCount; i += 1) {
    const l = Math.max(-1, Math.min(1, float32Left[i]));
    dv.setInt16(offset, l < 0 ? l * 0x8000 : l * 0x7fff, true);
    offset += 2;
  }
  return buf;
}

async function startWalkieTalkie(mode) {
  if (pttActiveTarget) return;
  const targetWs = mode === 'sender' ? shareWs : getActiveControlSocket(getSlot(selectedSlotId));
  if (!targetWs || targetWs.readyState !== WebSocket.OPEN) {
    showToast('No active connection to talk on');
    return;
  }

  pttActiveTarget = mode;
  const btn = mode === 'sender' ? els.senderPttBtn : els.pttBtn;
  btn.classList.add('talking');
  btn.textContent = '🔴 Talking…';

  try {
    pttStream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
    if (pttActiveTarget !== mode) {
      pttStream.getTracks().forEach((t) => t.stop());
      pttStream = null;
      return;
    }
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    pttCtx = new AudioCtx({ sampleRate: 16000 });
    pttSource = pttCtx.createMediaStreamSource(pttStream);
    pttProcessor = pttCtx.createScriptProcessor(1024, 1, 1);
    const muteGain = pttCtx.createGain();
    muteGain.gain.value = 0;

    pttProcessor.onaudioprocess = (ev) => {
      if (!pttActiveTarget) return;
      const ws = mode === 'sender' ? shareWs : getActiveControlSocket(getSlot(selectedSlotId));
      if (!ws || ws.readyState !== WebSocket.OPEN || ws.bufferedAmount > 512 * 1024) return;
      const samples = ev.inputBuffer.getChannelData(0);
      ws.send(buildAudioPacket(samples, ev.inputBuffer.sampleRate));
    };

    pttSource.connect(pttProcessor);
    pttProcessor.connect(muteGain);
    muteGain.connect(pttCtx.destination);
  } catch (err) {
    stopWalkieTalkie();
    showToast(`Mic unavailable: ${err.message}`);
  }
}

const SVG_MIC = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z"/><path d="M19 10v2a7 7 0 0 1-14 0v-2"/><line x1="12" y1="19" x2="12" y2="23"/></svg>';
const SVG_VOL_ON = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/></svg>';
const SVG_VOL_OFF = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><line x1="23" y1="9" x2="17" y2="15"/><line x1="17" y1="9" x2="23" y2="15"/></svg>';

function stopWalkieTalkie() {
  pttActiveTarget = null;
  els.pttBtn.classList.remove('talking');
  els.pttBtn.innerHTML = SVG_MIC;
  els.senderPttBtn.classList.remove('talking');
  els.senderPttBtn.innerHTML = SVG_MIC;

  if (pttProcessor) { try { pttProcessor.disconnect(); } catch {} pttProcessor = null; }
  if (pttSource) { try { pttSource.disconnect(); } catch {} pttSource = null; }
  if (pttCtx) { try { pttCtx.close(); } catch {} pttCtx = null; }
  if (pttStream) { pttStream.getTracks().forEach((t) => t.stop()); pttStream = null; }
}

function bindPttButton(btn, mode) {
  const down = (e) => { e.preventDefault(); void startWalkieTalkie(mode); };
  const up = () => stopWalkieTalkie();
  btn.addEventListener('pointerdown', down);
  btn.addEventListener('pointerup', up);
  btn.addEventListener('pointercancel', up);
  btn.addEventListener('pointerleave', up);
}

// --- Create 4 Independent Device Slots ---
const slots = Array.from({ length: MAX_DEVICES }, (_, idx) => {
  const id = idx + 1;
  const tile = document.createElement('div');
  tile.className = 'device-tile';
  tile.dataset.slot = String(id);
  tile.innerHTML = `
    <div class="tile-bar">
      <div class="tile-chip">
        <span class="dot"></span>
        <span class="tile-chip-title">Device ${id}</span>
        <span class="tile-chip-meta"></span>
      </div>
      <div class="tile-actions">
        <button class="tile-btn tile-audio-btn active" title="Toggle Audio">🔊</button>
        <button class="tile-btn tile-land-btn active" title="Toggle Landscape Mode">Land: Auto</button>
        <button class="tile-btn tile-focus-btn" title="Focus / Expand">⛶</button>
        <button class="tile-btn danger tile-stop-btn hidden" title="Disconnect">✕</button>
      </div>
    </div>
    <div class="tile-body">
      <div class="empty-state">
        <h3 class="empty-title">DEVICE ${id} — READY</h3>
        <div class="tile-qr-wrap">
          <img class="tile-qr-img" alt="Device ${id} QR" />
        </div>
        <div class="tile-online-badge hidden"></div>
        <p class="empty-desc">Scan QR from <strong>Biomechasoft</strong> phone app or Ping a saved peer.</p>
      </div>
      <div class="screen-wrap hidden">
        <canvas tabindex="0" aria-label="Device ${id} screen mirror"></canvas>
      </div>
      <div class="reconnect-overlay hidden" role="alert">
        <div class="reconnect-card">
          <h3>CONNECTION LOST</h3>
          <p class="reconnect-reason">Waiting for sender to reconnect…</p>
          <div class="reconnect-actions">
            <button class="btn btn-primary btn-sm retry-btn">Retry</button>
            <button class="btn btn-secondary btn-sm safe-btn">Safe 720p</button>
          </div>
        </div>
      </div>
    </div>
  `;

  const canvas = tile.querySelector('canvas');
  const slot = {
    id,
    tile,
    chipTitle: tile.querySelector('.tile-chip-title'),
    chipMeta: tile.querySelector('.tile-chip-meta'),
    audioBtn: tile.querySelector('.tile-audio-btn'),
    landBtn: tile.querySelector('.tile-land-btn'),
    focusBtn: tile.querySelector('.tile-focus-btn'),
    stopBtn: tile.querySelector('.tile-stop-btn'),
    emptyState: tile.querySelector('.empty-state'),
    emptyTitle: tile.querySelector('.empty-title'),
    emptyDesc: tile.querySelector('.empty-desc'),
    tileQrWrap: tile.querySelector('.tile-qr-wrap'),
    tileQrImg: tile.querySelector('.tile-qr-img'),
    tileOnlineBadge: tile.querySelector('.tile-online-badge'),
    screenWrap: tile.querySelector('.screen-wrap'),
    canvas,
    ctx: canvas.getContext('2d'),
    reconnectOverlay: tile.querySelector('.reconnect-overlay'),
    reconnectReason: tile.querySelector('.reconnect-reason'),
    retryBtn: tile.querySelector('.retry-btn'),
    safeBtn: tile.querySelector('.safe-btn'),

    // Connection state
    receiveMode: 'local',
    localWs: null,
    onlineWs: null,
    payload: null,
    localQrDataUrl: '',
    onlineSession: generateOnlineCredentials(),
    onlineConnected: false,
    connected: false,
    deviceName: '',
    phoneState: 'idle',
    remoteControlGranted: false,
    remoteControlPending: false,

    // Video & Landscape state
    lastBitmap: null,
    hasFrame: false,
    decodingFrame: false,
    decodeLock: false,
    rotation: 0,
    landscapeMode: 'auto',
    fillMode: 'fit',
    zoomFactor: 1.0,
    srcWidth: 0,
    srcHeight: 0,
    cropRect: null,
    framesSinceCropCheck: 0,
    cropHitCount: 0,
    cropMissCount: 0,
    cropShrinkCount: 0,
    lastRawW: 0,
    lastRawH: 0,

    // Audio
    audioMuted: false,
    gainNode: null,
    nextAudioTime: 0,

    // Stats
    frameCount: 0,
    bytesCount: 0,
    fps: 0,
    bwKbps: 0,
  };

  tile.addEventListener('mousedown', () => selectSlot(id));
  tile.addEventListener('dblclick', (e) => {
    if (e.target.closest('button')) return;
    toggleFocusSlot(id);
  });
  slot.audioBtn.addEventListener('click', (e) => { e.stopPropagation(); toggleSlotMute(slot); });
  slot.landBtn.addEventListener('click', (e) => { e.stopPropagation(); cycleSlotLandscapeMode(slot); });
  slot.focusBtn.addEventListener('click', (e) => { e.stopPropagation(); toggleFocusSlot(id); });
  slot.stopBtn.addEventListener('click', (e) => { e.stopPropagation(); stopSlotDevice(slot); });
  slot.retryBtn.addEventListener('click', (e) => { e.stopPropagation(); void retrySlotConnection(slot); });
  slot.safeBtn.addEventListener('click', (e) => { e.stopPropagation(); selectSlot(id); setPreset(15, 65, 720, true); });

  // Remote control input forwarding (ONLY active when remoteControlGranted === true)
  const mapMousePos = (ev) => {
    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    const x = Math.max(0, Math.min(1, (ev.clientX - rect.left) / rect.width));
    const y = Math.max(0, Math.min(1, (ev.clientY - rect.top) / rect.height));
    return { x, y };
  };
  let lastMoveSend = 0;
  canvas.addEventListener('mousemove', (ev) => {
    if (!slot.remoteControlGranted) return;
    const now = performance.now();
    if (now - lastMoveSend < 25) return;
    lastMoveSend = now;
    const pos = mapMousePos(ev);
    if (pos) sendInputToSlot(slot, { t: 'move', x: pos.x, y: pos.y });
  });
  canvas.addEventListener('mousedown', (ev) => {
    if (!slot.remoteControlGranted) return;
    ev.preventDefault();
    canvas.focus();
    const rect = canvas.getBoundingClientRect();
    drawClickFeedback(slot, ev.clientX - rect.left, ev.clientY - rect.top);
    const pos = mapMousePos(ev);
    const b = ev.button === 2 ? 'right' : ev.button === 1 ? 'middle' : 'left';
    if (pos) sendInputToSlot(slot, { t: 'down', b, x: pos.x, y: pos.y });
  });
  canvas.addEventListener('mouseup', (ev) => {
    if (!slot.remoteControlGranted) return;
    const pos = mapMousePos(ev);
    const b = ev.button === 2 ? 'right' : ev.button === 1 ? 'middle' : 'left';
    if (pos) sendInputToSlot(slot, { t: 'up', b, x: pos.x, y: pos.y });
  });
  canvas.addEventListener('contextmenu', (ev) => {
    if (slot.remoteControlGranted) ev.preventDefault();
  });
  canvas.addEventListener('wheel', (ev) => {
    if (!slot.remoteControlGranted) return;
    ev.preventDefault();
    sendInputToSlot(slot, { t: 'wheel', d: ev.deltaY > 0 ? -120 : 120 });
  }, { passive: false });
  canvas.addEventListener('keydown', (ev) => {
    if (!slot.remoteControlGranted) return;
    ev.preventDefault();
    sendInputToSlot(slot, { t: 'key', k: ev.key, down: true });
  });
  canvas.addEventListener('keyup', (ev) => {
    if (!slot.remoteControlGranted) return;
    ev.preventDefault();
    sendInputToSlot(slot, { t: 'key', k: ev.key, down: false });
  });

  els.deviceGrid.appendChild(tile);
  return slot;
});

function getSlot(id = selectedSlotId) {
  return slots[Math.max(0, Math.min(MAX_DEVICES - 1, Number(id) - 1))] || slots[0];
}

// 4-Device Broadcast Mode ("Sync All") — Ctrl+Shift+B toggles mirroring inputs to all control-granted slots
let broadcastMode = false;
window.addEventListener('keydown', (ev) => {
  if (ev.ctrlKey && ev.shiftKey && ev.key.toLowerCase() === 'b') {
    ev.preventDefault();
    broadcastMode = !broadcastMode;
    showToast(broadcastMode ? 'Broadcast Mode ON (syncing all controlled slots)' : 'Broadcast Mode OFF');
  }
});

function sendInputToSlot(slot, evt) {
  if (broadcastMode) {
    for (const s of slots) {
      if (!s.remoteControlGranted) continue;
      const sock = getActiveControlSocket(s);
      if (sock && sock.readyState === WebSocket.OPEN) {
        sock.send(JSON.stringify({ type: 'input', evt }));
      }
    }
    return;
  }
  const sock = getActiveControlSocket(slot);
  if (!sock || sock.readyState !== WebSocket.OPEN) return;
  sock.send(JSON.stringify({ type: 'input', evt }));
}

// --- Smart Landscape Letterbox Detector ---
function detectLandscapeCandidate(bitmap) {
  const dw = 96;
  const dh = Math.max(24, Math.round((bitmap.height / bitmap.width) * dw));
  detectCanvas.width = dw;
  detectCanvas.height = dh;
  detectCtx.drawImage(bitmap, 0, 0, dw, dh);
  const data = detectCtx.getImageData(0, 0, dw, dh).data;

  const sampleStart = 4;
  const sampleEnd = dw - 4;
  const sampleStep = 2;

  const isRowDark = (y) => {
    let total = 0, dark = 0, veryBright = 0;
    for (let x = sampleStart; x < sampleEnd; x += sampleStep) {
      const i = (y * dw + x) * 4;
      const lum = data[i] * 0.299 + data[i + 1] * 0.587 + data[i + 2] * 0.114;
      total += 1;
      if (lum <= 20) dark += 1;
      if (lum > 48) veryBright += 1;
    }
    return total > 0 && dark / total >= 0.92 && veryBright <= 2;
  };

  if (bitmap.width < bitmap.height) {
    let top = 0;
    if (!isRowDark(0) && isRowDark(2) && isRowDark(3) && isRowDark(4)) top = 2;
    while (top < Math.floor(dh * 0.48) && isRowDark(top)) top += 1;

    let bottom = dh - 1;
    if (!isRowDark(dh - 1) && isRowDark(dh - 3) && isRowDark(dh - 4) && isRowDark(dh - 5)) bottom = dh - 3;
    while (bottom > Math.ceil(dh * 0.52) && isRowDark(bottom)) bottom -= 1;

    const topBarRatio = top / dh;
    const bottomBarRatio = (dh - 1 - bottom) / dh;
    const barRatio = topBarRatio + bottomBarRatio;

    if (topBarRatio >= 0.08 && bottomBarRatio >= 0.08 && barRatio >= 0.22 && bottom - top > dh * 0.14) {
      let contentSamples = 0, contentBright = 0;
      const rowStep = Math.max(1, Math.floor((bottom - top) / 16));
      for (let y = top; y <= bottom; y += rowStep) {
        for (let x = sampleStart; x < sampleEnd; x += 4) {
          const i = (y * dw + x) * 4;
          const lum = data[i] * 0.299 + data[i + 1] * 0.587 + data[i + 2] * 0.114;
          contentSamples += 1;
          if (lum > 22) contentBright += 1;
        }
      }
      if (contentSamples === 0 || contentBright / contentSamples < 0.02) return null;

      const isColDark = (x) => {
        let total = 0, dark = 0;
        for (let y = top + 2; y <= bottom - 2; y += 2) {
          const i = (y * dw + x) * 4;
          const lum = data[i] * 0.299 + data[i + 1] * 0.587 + data[i + 2] * 0.114;
          total += 1;
          if (lum <= 18) dark += 1;
        }
        return total > 0 && dark / total >= 0.94;
      };
      let left = 0;
      while (left < Math.floor(dw * 0.16) && isColDark(left)) left += 1;
      let right = dw - 1;
      while (right > Math.ceil(dw * 0.84) && isColDark(right)) right -= 1;

      const useSideTrim = left / dw >= 0.04 && (dw - 1 - right) / dw >= 0.04;
      const sx = useSideTrim ? Math.max(0, Math.floor((left / dw) * bitmap.width)) : 0;
      const sw = useSideTrim
        ? Math.min(bitmap.width - sx, Math.ceil(((right - left + 1) / dw) * bitmap.width))
        : bitmap.width;
      const sy = Math.max(0, Math.floor((top / dh) * bitmap.height));
      const sh = Math.min(bitmap.height - sy, Math.ceil(((bottom - top + 1) / dh) * bitmap.height));

      if (sw / sh >= 1.22) return { sx, sy, sw, sh, barRatio };
    }
    return null;
  }

  const isFullColDark = (x) => {
    let total = 0, dark = 0;
    for (let y = 2; y < dh - 2; y += 2) {
      const i = (y * dw + x) * 4;
      const lum = data[i] * 0.299 + data[i + 1] * 0.587 + data[i + 2] * 0.114;
      total += 1;
      if (lum <= 16) dark += 1;
    }
    return total > 0 && dark / total >= 0.94;
  };
  let left = 0;
  while (left < Math.floor(dw * 0.22) && isFullColDark(left)) left += 1;
  let right = dw - 1;
  while (right > Math.ceil(dw * 0.78) && isFullColDark(right)) right -= 1;
  if (left / dw >= 0.06 && (dw - 1 - right) / dw >= 0.06) {
    const sx = Math.max(0, Math.floor((left / dw) * bitmap.width));
    const sw = Math.min(bitmap.width - sx, Math.ceil(((right - left + 1) / dw) * bitmap.width));
    if (sw / bitmap.height >= 1.22) {
      return { sx, sy: 0, sw, sh: bitmap.height, barRatio: (left + (dw - 1 - right)) / dw };
    }
  }
  return null;
}

function updateSlotAutoCrop(slot, bitmap) {
  const dimsChanged = bitmap.width !== slot.lastRawW || bitmap.height !== slot.lastRawH;
  slot.lastRawW = bitmap.width;
  slot.lastRawH = bitmap.height;

  if (slot.landscapeMode === 'full') { slot.cropRect = null; return; }
  if (slot.landscapeMode === '16:9') {
    const targetAspect = 16 / 9;
    if (bitmap.width / bitmap.height < targetAspect - 0.05) {
      const sh = Math.max(2, Math.round(bitmap.width / targetAspect));
      slot.cropRect = { sx: 0, sy: Math.max(0, Math.floor((bitmap.height - sh) / 2)), sw: bitmap.width, sh };
    } else if (bitmap.width / bitmap.height > targetAspect + 0.1) {
      const sw = Math.max(2, Math.round(bitmap.height * targetAspect));
      slot.cropRect = { sx: Math.max(0, Math.floor((bitmap.width - sw) / 2)), sy: 0, sw, sh: bitmap.height };
    } else {
      slot.cropRect = null;
    }
    return;
  }

  slot.framesSinceCropCheck += 1;
  if (!dimsChanged && slot.framesSinceCropCheck < 4 && slot.cropHitCount === 0 && slot.cropMissCount === 0) return;
  slot.framesSinceCropCheck = 0;

  const candidate = detectLandscapeCandidate(bitmap);
  if (!slot.cropRect) {
    if (candidate) {
      slot.cropHitCount += 1;
      if (slot.cropHitCount >= 2 || candidate.barRatio >= 0.34) {
        slot.cropRect = { sx: candidate.sx, sy: candidate.sy, sw: candidate.sw, sh: candidate.sh };
        slot.cropHitCount = 0; slot.cropMissCount = 0; slot.cropShrinkCount = 0;
      }
    } else {
      slot.cropHitCount = 0;
    }
    return;
  }

  if (!candidate) {
    slot.cropMissCount += 1; slot.cropShrinkCount = 0;
    if (slot.cropMissCount >= 2) { slot.cropRect = null; slot.cropMissCount = 0; }
    return;
  }
  slot.cropMissCount = 0;
  const cur = slot.cropRect;
  const tolY = Math.max(6, bitmap.height * 0.03);
  const tolX = Math.max(6, bitmap.width * 0.03);
  const expandsOutward =
    candidate.sy < cur.sy - tolY || candidate.sy + candidate.sh > cur.sy + cur.sh + tolY ||
    candidate.sx < cur.sx - tolX || candidate.sx + candidate.sw > cur.sx + cur.sw + tolX;

  if (expandsOutward) {
    const nx1 = Math.min(cur.sx, candidate.sx), ny1 = Math.min(cur.sy, candidate.sy);
    const nx2 = Math.max(cur.sx + cur.sw, candidate.sx + candidate.sw);
    const ny2 = Math.max(cur.sy + cur.sh, candidate.sy + candidate.sh);
    slot.cropRect = { sx: nx1, sy: ny1, sw: nx2 - nx1, sh: ny2 - ny1 };
    slot.cropShrinkCount = 0;
    return;
  }
  if (candidate.sh < cur.sh - tolY * 1.5 || candidate.sw < cur.sw - tolX * 1.5) {
    slot.cropShrinkCount += 1;
    if (slot.cropShrinkCount >= 15) {
      slot.cropRect = { sx: candidate.sx, sy: candidate.sy, sw: candidate.sw, sh: candidate.sh };
      slot.cropShrinkCount = 0;
    }
  } else {
    slot.cropShrinkCount = 0;
  }
}

function renderSlotBitmap(slot, bitmap = slot.lastBitmap) {
  if (!bitmap) return;
  updateSlotAutoCrop(slot, bitmap);

  const sx = slot.cropRect ? slot.cropRect.sx : 0;
  const sy = slot.cropRect ? slot.cropRect.sy : 0;
  const sw = slot.cropRect ? slot.cropRect.sw : bitmap.width;
  const sh = slot.cropRect ? slot.cropRect.sh : bitmap.height;

  const rotated = slot.rotation === 90 || slot.rotation === 270;
  const contentW = rotated ? sh : sw;
  const contentH = rotated ? sw : sh;

  const rect = slot.screenWrap.getBoundingClientRect();
  if (rect.width < 20 || rect.height < 20) return;

  const availW = Math.max(100, Math.floor(rect.width) - 6);
  const availH = Math.max(100, Math.floor(rect.height) - 6);
  const baseScale = slot.fillMode === 'fill'
    ? Math.max(availW / contentW, availH / contentH)
    : Math.min(availW / contentW, availH / contentH);

  const displayW = Math.max(1, Math.floor(contentW * baseScale * slot.zoomFactor));
  const displayH = Math.max(1, Math.floor(contentH * baseScale * slot.zoomFactor));
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const canvasW = Math.max(1, Math.floor(contentW * baseScale * dpr));
  const canvasH = Math.max(1, Math.floor(contentH * baseScale * dpr));

  if (recordingSlotId !== slot.id && (slot.canvas.width !== canvasW || slot.canvas.height !== canvasH)) {
    slot.canvas.width = canvasW;
    slot.canvas.height = canvasH;
  }
  slot.canvas.style.width = `${displayW}px`;
  slot.canvas.style.height = `${displayH}px`;

  const cw = slot.canvas.width, ch = slot.canvas.height, c = slot.ctx;
  c.save();
  c.fillStyle = '#000';
  c.fillRect(0, 0, cw, ch);
  c.translate(cw / 2, ch / 2);
  c.rotate((slot.rotation * Math.PI) / 180);
  const s = slot.fillMode === 'fill' ? Math.max(cw / contentW, ch / contentH) : Math.min(cw / contentW, ch / contentH);
  c.drawImage(bitmap, sx, sy, sw, sh, (-sw * s) / 2, (-sh * s) / 2, sw * s, sh * s);
  c.restore();

  updateTileBadge(slot);
}

// --- Incoming Binary Audio & Video ---
async function handleIncomingBinary(slot, blob) {
  slot.bytesCount += blob.size;
  const buf = await blob.arrayBuffer();
  const u8 = new Uint8Array(buf);

  if (u8.length > 7 && u8[0] === 0x41 && u8[1] === 0x55) {
    if (slot.audioMuted) return;
    ensureAudioContext();
    playPcmPacket(buf, slot.gainNode, null, slot);
    return;
  }

  slot.frameCount += 1;
  // Per-slot latest-frame-only decode (zero queue buildup / lowest latency)
  slot.pendingFrameBuf = buf;
  if (slot.decodingFrame) return;
  slot.decodingFrame = true;
  try {
    while (slot.pendingFrameBuf) {
      const nextBuf = slot.pendingFrameBuf;
      slot.pendingFrameBuf = null;
      const bitmap = await createImageBitmap(new Blob([nextBuf], { type: 'image/jpeg' }));
      if (slot.lastBitmap) { try { slot.lastBitmap.close(); } catch {} }
      slot.lastBitmap = bitmap;
      slot.srcWidth = bitmap.width;
      slot.srcHeight = bitmap.height;
      if (!slot.hasFrame) showSlotMirror(slot);
      hideSlotReconnect(slot);
      renderSlotBitmap(slot, bitmap);
    }
  } catch {
  } finally {
    slot.decodingFrame = false;
  }
}

// --- Slot Layout & UI Sync ---
function getEffectiveLayoutCount() {
  if (layoutMode === '1') return 1;
  if (layoutMode === '2') return 2;
  if (layoutMode === '4') return 4;
  const activeCount = slots.filter((s) => s.connected || s.onlineConnected || s.hasFrame).length;
  if (activeCount <= 1) return 1;
  if (activeCount === 2) return 2;
  return 4;
}

function updateGridLayout() {
  const count = getEffectiveLayoutCount();
  els.deviceGrid.classList.remove('layout-1', 'layout-2', 'layout-4');
  els.deviceGrid.classList.add(`layout-${count}`);

  let visibleIds;
  if (count === 1) {
    visibleIds = new Set([selectedSlotId]);
  } else if (count === 2) {
    const active = slots.filter((s) => s.connected || s.onlineConnected || s.hasFrame).map((s) => s.id);
    const picks = [selectedSlotId, ...active.filter((id) => id !== selectedSlotId), 1, 2];
    visibleIds = new Set(picks.slice(0, 2));
  } else {
    visibleIds = new Set([1, 2, 3, 4]);
  }

  for (const slot of slots) {
    slot.tile.classList.toggle('hidden', !visibleIds.has(slot.id));
    slot.tile.classList.toggle('selected', slot.id === selectedSlotId);
    slot.focusBtn.textContent = count === 1 ? '⊞' : '⛶';
    slot.focusBtn.title = count === 1 ? 'Back to Grid' : 'Focus Device';
  }
  els.layoutBtns.forEach((btn) => btn.classList.toggle('active', btn.dataset.layout === layoutMode));
  requestAnimationFrame(() => {
    for (const slot of slots) {
      if (!slot.tile.classList.contains('hidden') && slot.lastBitmap) renderSlotBitmap(slot, slot.lastBitmap);
    }
  });
}

function setLayoutMode(nextMode) { layoutMode = nextMode; updateGridLayout(); }
function toggleFocusSlot(slotId) {
  const count = getEffectiveLayoutCount();
  if (count === 1) layoutMode = previousLayoutBeforeFocus === '1' ? '4' : previousLayoutBeforeFocus;
  else { previousLayoutBeforeFocus = layoutMode; selectedSlotId = slotId; layoutMode = '1'; }
  syncAllUI();
}

function updateTileBadge(slot) {
  const title = slot.deviceName ? `${slot.id}. ${slot.deviceName}` : `Device ${slot.id}`;
  slot.chipTitle.textContent = title;
  if (slot.hasFrame) {
    const w = slot.cropRect ? slot.cropRect.sw : slot.srcWidth;
    const h = slot.cropRect ? slot.cropRect.sh : slot.srcHeight;
    const rotated = slot.rotation === 90 || slot.rotation === 270;
    const ctrlTag = slot.remoteControlGranted ? ' · CTRL' : '';
    const landTag = slot.cropRect ? ' · LAND' : '';
    slot.chipMeta.textContent = `${rotated ? h : w}×${rotated ? w : h}${landTag}${ctrlTag}`;
  } else if (slot.receiveMode === 'online' && slot.onlineConnected) {
    slot.chipMeta.textContent = `ONLINE · ${formatCode(slot.onlineSession.code)}`;
  } else {
    slot.chipMeta.textContent = '';
  }

  slot.canvas.classList.toggle('ctrl-active', slot.remoteControlGranted);
  slot.tile.classList.remove('state-idle', 'state-connected', 'state-requesting', 'state-mirroring', 'state-paused', 'state-error');
  slot.tile.classList.add(`state-${slot.phoneState || 'idle'}`);
  slot.audioBtn.innerHTML = slot.audioMuted ? SVG_VOL_OFF : SVG_VOL_ON;
  slot.audioBtn.classList.toggle('active', !slot.audioMuted);
  slot.landBtn.textContent = slot.landscapeMode === 'auto' ? 'Land: Auto' : slot.landscapeMode === '16:9' ? 'Land: 16:9' : 'Full';
  slot.landBtn.classList.toggle('active', slot.landscapeMode !== 'full');
  slot.stopBtn.classList.toggle('hidden', !slot.connected);
}

function updateTileEmptyCard(slot) {
  if (slot.receiveMode === 'online' && slot.onlineConnected) {
    slot.emptyTitle.textContent = `DEVICE ${slot.id} — ONLINE`;
    slot.tileOnlineBadge.textContent = `ID ${formatCode(slot.onlineSession.code)} • PIN ${slot.onlineSession.pin}`;
    slot.tileOnlineBadge.classList.remove('hidden');
    if (slot.onlineSession.qrDataUrl) {
      slot.tileQrImg.src = slot.onlineSession.qrDataUrl;
      slot.tileQrWrap.classList.remove('hidden');
    } else slot.tileQrWrap.classList.add('hidden');
    slot.emptyDesc.textContent = 'Waiting for remote device or Ping response…';
  } else {
    slot.emptyTitle.textContent = `DEVICE ${slot.id} — READY`;
    slot.tileOnlineBadge.classList.add('hidden');
    if (slot.localQrDataUrl) {
      slot.tileQrImg.src = slot.localQrDataUrl;
      slot.tileQrWrap.classList.remove('hidden');
    } else slot.tileQrWrap.classList.add('hidden');
    slot.emptyDesc.innerHTML = `Scan QR with <strong>Biomechasoft</strong> app or Ping a saved peer.`;
  }
}

function showSlotEmpty(slot, title, desc) {
  slot.hasFrame = false;
  slot.cropRect = null;
  slot.remoteControlGranted = false;
  slot.remoteControlPending = false;
  slot.screenWrap.classList.add('hidden');
  slot.emptyState.classList.remove('hidden');
  if (title || desc) {
    slot.emptyTitle.textContent = title || `DEVICE ${slot.id}`;
    slot.emptyDesc.textContent = desc || '';
    slot.tileQrWrap.classList.add('hidden');
    slot.tileOnlineBadge.classList.add('hidden');
  } else updateTileEmptyCard(slot);
  updateTileBadge(slot);
}

function showSlotMirror(slot) {
  slot.hasFrame = true;
  hideSlotReconnect(slot);
  slot.emptyState.classList.add('hidden');
  slot.screenWrap.classList.remove('hidden');
  updateTileBadge(slot);
  if (slot.id === selectedSlotId) syncDockAndSettings();
}

function hideSlotReconnect(slot) { slot.reconnectOverlay.classList.add('hidden'); }
function showSlotReconnect(slot, reasonText) {
  slot.reconnectReason.textContent = reasonText || 'Connection dropped. Retry or switch to Safe 720p.';
  slot.reconnectOverlay.classList.remove('hidden');
}

function syncGlobalStatus() {
  const connected = slots.filter((s) => s.connected).length;
  const live = slots.filter((s) => s.phoneState === 'mirroring').length;
  if (live > 0) {
    els.statusPill.className = 'status-pill status-mirroring';
    els.statusText.textContent = `${live}/${MAX_DEVICES} LIVE`;
  } else if (connected > 0) {
    els.statusPill.className = 'status-pill status-connected';
    els.statusText.textContent = `${connected}/${MAX_DEVICES} CONN`;
  } else if (slots.some((s) => s.onlineConnected)) {
    els.statusPill.className = 'status-pill status-requesting';
    els.statusText.textContent = 'ONLINE READY';
  } else {
    els.statusPill.className = 'status-pill status-idle';
    els.statusText.textContent = `0/${MAX_DEVICES} READY`;
  }

  els.slotPills.forEach((pill) => {
    const id = Number(pill.dataset.slot);
    const s = getSlot(id);
    pill.className = `slot-pill state-${s.phoneState || 'idle'}${id === selectedSlotId ? ' active' : ''}`;
    pill.title = s.deviceName ? `Device ${id}: ${s.deviceName}` : `Device ${id}`;
  });
}

function syncSidebarToSelectedSlot() {
  const slot = getSlot(selectedSlotId);
  els.localCardTitle.textContent = `Scan for Device ${slot.id}`;
  if (slot.localQrDataUrl) els.qrImage.src = slot.localQrDataUrl;
  if (slot.payload) {
    els.manualHost.textContent = `${slot.payload.host}:${slot.payload.port}`;
    els.manualToken.textContent = slot.payload.token;
    els.manualToken.title = slot.payload.token;
  }

  els.onlineCardTitle.textContent = `Online — Device ${slot.id}`;
  els.onlineCode.textContent = formatCode(slot.onlineSession.code);
  els.onlinePin.textContent = slot.onlineSession.pin;
  if (slot.onlineSession.qrDataUrl && slot.onlineConnected) {
    els.onlineQrImage.src = slot.onlineSession.qrDataUrl;
    els.onlineQrFrame.classList.remove('hidden');
  } else els.onlineQrFrame.classList.add('hidden');
  els.connectOnlineBtn.disabled = slot.onlineConnected;
  els.disconnectOnlineBtn.disabled = !slot.onlineConnected;
}

function syncDockAndSettings() {
  const slot = getSlot(selectedSlotId);
  const anyConnected = slots.some((s) => s.connected);

  els.dockDeviceBadge.textContent = slot.deviceName ? `DEV ${slot.id}` : `DEV ${slot.id}`;
  els.settingsTitle.textContent = `Settings — Device ${slot.id}`;

  els.applyConfigBtn.disabled = !slot.connected;
  els.applyAllConfigBtn.disabled = !anyConnected;
  els.stopBtn.disabled = !slot.connected;
  els.rotateBtn.disabled = !slot.hasFrame;
  els.landscapeBtn.disabled = !slot.hasFrame;
  els.fillModeBtn.disabled = !slot.hasFrame;
  els.zoomOutBtn.disabled = !slot.hasFrame;
  els.zoomInBtn.disabled = !slot.hasFrame;
  els.shotBtn.disabled = !slot.hasFrame;
  els.recordBtn.disabled = !slot.hasFrame && !recordingSlotId;

  // Control & Walkie-Talkie buttons (available for BOTH Local Wi-Fi and Online connections)
  const canControl = slot.connected;
  els.requestCtrlBtn.disabled = !canControl;
  els.requestCtrlBtn.classList.toggle('ctrl-granted', slot.remoteControlGranted);
  els.requestCtrlBtn.textContent = slot.remoteControlGranted
    ? '✕ Ctrl'
    : slot.remoteControlPending
    ? '…'
    : '⊕ Ctrl';
  els.androidNavGroup.classList.toggle('hidden', !slot.remoteControlGranted);

  els.pttBtn.disabled = !slot.connected;

  els.landscapeBtn.textContent = slot.landscapeMode === 'auto' ? '▭ Auto' : slot.landscapeMode === '16:9' ? '▭ 16:9' : '▭ Full';
  els.landscapeBtn.classList.toggle('active', slot.landscapeMode !== 'full');
  els.fillModeBtn.textContent = slot.fillMode === 'fill' ? 'Fill' : 'Fit';
  els.fillModeBtn.classList.toggle('active', slot.fillMode === 'fill');

  els.muteBtn.classList.toggle('active', !slot.audioMuted);
  els.muteBtn.innerHTML = slot.audioMuted ? SVG_VOL_OFF : SVG_VOL_ON;
  els.zoomVal.textContent = `${Math.round(slot.zoomFactor * 100)}%`;

  els.recordBtn.classList.toggle('recording', Boolean(recordingSlotId));
  if (!recordingSlotId) els.recordText.textContent = 'Rec';
  else if (recordingSlotId === slot.id) els.recordText.textContent = formatDuration(Date.now() - recordStartMs);

  els.deviceChip.textContent = slot.deviceName || `Device ${slot.id} (idle)`;
  els.resChip.textContent = slot.srcWidth && slot.srcHeight
    ? (slot.cropRect ? `${slot.cropRect.sw}×${slot.cropRect.sh} (land)` : `${slot.srcWidth}×${slot.srcHeight}`)
    : '— × —';
  els.fpsChip.textContent = `${slot.fps} fps`;
  els.bwChip.textContent = `${slot.bwKbps} KB/s`;
}

function syncAllUI() {
  syncGlobalStatus();
  syncSidebarToSelectedSlot();
  syncDockAndSettings();
  updateGridLayout();
}

function selectSlot(id) { selectedSlotId = id; syncAllUI(); }

// --- Control Helpers ---
function getActiveControlSocket(slot = getSlot(selectedSlotId)) {
  if (slot.receiveMode === 'online' && slot.onlineWs?.readyState === WebSocket.OPEN) return slot.onlineWs;
  return slot.localWs;
}

function sendControlToSlot(slot, action, extra = {}) {
  const sock = getActiveControlSocket(slot);
  if (!sock || sock.readyState !== WebSocket.OPEN) return false;
  sock.send(JSON.stringify({ type: 'control', action, ...extra }));
  return true;
}

function setPreset(fps, quality, maxWidth, sendNow = true) {
  els.fpsRange.value = String(fps); els.fpsVal.textContent = `${fps} fps`;
  els.qualityRange.value = String(quality); els.qualityVal.textContent = `${quality}%`;
  els.widthRange.value = String(maxWidth); els.widthVal.textContent = `${maxWidth} px`;
  if (sendNow) {
    sendControlToSlot(getSlot(selectedSlotId), 'config', { fps, quality, maxWidth });
    showToast(`DEV ${selectedSlotId}: ${maxWidth}p • ${fps}fps • ${quality}%`);
  }
}

function toggleSlotMute(slot) {
  slot.audioMuted = !slot.audioMuted;
  ensureAudioContext();
  if (slot.gainNode) slot.gainNode.gain.value = slot.audioMuted ? 0 : 1;
  updateTileBadge(slot);
  if (slot.id === selectedSlotId) syncDockAndSettings();
}

function cycleSlotLandscapeMode(slot) {
  const order = ['auto', '16:9', 'full'];
  const next = order[(order.indexOf(slot.landscapeMode) + 1) % order.length];
  slot.landscapeMode = next;
  slot.cropHitCount = 0; slot.cropMissCount = 0; slot.cropShrinkCount = 0;
  if (next === 'full') slot.cropRect = null;
  if (slot.lastBitmap) renderSlotBitmap(slot, slot.lastBitmap);
  updateTileBadge(slot);
  if (slot.id === selectedSlotId) syncDockAndSettings();
  showToast(`DEV ${slot.id}: ${next === 'auto' ? 'Auto Landscape' : next === '16:9' ? 'Forced 16:9' : 'Full Frame'}`);
}

function stopSlotDevice(slot) {
  if (recordingSlotId === slot.id) stopRecording();
  slot.remoteControlGranted = false;
  slot.remoteControlPending = false;
  sendControlToSlot(slot, 'stop');
}

async function retrySlotConnection(slot) {
  if (slot.receiveMode === 'online') await startOnlineReceiveSession(slot);
  else { await loadSessions(); connectLocalWebSocket(slot); }
}

// --- Saved Sessions & Relay Presence ---
async function initIdentityAndPeers() {
  if (window.biomechasoftDesktop?.getIdentity) {
    const store = await window.biomechasoftDesktop.getIdentity();
    myIdentity = store.identity;
    savedPeers = store.peers || [];
  } else {
    let saved = null;
    try { saved = JSON.parse(localStorage.getItem('biomechasoft_identity') || 'null'); } catch {}
    if (!saved) {
      saved = {
        deviceId: String(Math.floor(100000000 + Math.random() * 900000000)),
        token: Math.random().toString(36).slice(2) + Math.random().toString(36).slice(2),
        name: 'Browser Viewer',
      };
      localStorage.setItem('biomechasoft_identity', JSON.stringify(saved));
    }
    myIdentity = saved;
    try { savedPeers = JSON.parse(localStorage.getItem('biomechasoft_peers') || '[]'); } catch { savedPeers = []; }
  }

  els.myIdTopText.textContent = formatCode(myIdentity.deviceId);
  els.myDeviceId.textContent = formatCode(myIdentity.deviceId);
  els.myDeviceNameInput.value = myIdentity.name;
  renderSavedPeers();
  connectPresence();
}

function renderSavedPeers() {
  els.savedCountBadge.textContent = String(savedPeers.length);
  els.savedPeersList.innerHTML = '';
  if (savedPeers.length === 0) {
    els.savedPeersList.innerHTML = '<p class="hint" style="margin:0;">No saved peers yet. Ping a Device ID above to save it.</p>';
    return;
  }
  for (const peer of savedPeers) {
    const st = peerStatuses[peer.deviceId];
    const online = Boolean(st?.online);
    const item = document.createElement('div');
    item.className = 'peer-item';
    item.innerHTML = `
      <div class="peer-info">
        <span class="led ${online ? 'led-online' : ''}" title="${online ? 'Online' : 'Offline'}"></span>
        <div class="peer-text">
          <div class="peer-name">${escapeHtml(st?.name || peer.name || peer.deviceId)}</div>
          <div class="peer-id">${formatCode(peer.deviceId)}</div>
        </div>
      </div>
      <div class="peer-actions">
        <button class="btn btn-amber btn-xs peer-ping-btn" data-id="${peer.deviceId}">Ping</button>
        <button class="btn btn-ghost btn-xs icon-only peer-del-btn" data-id="${peer.deviceId}" title="Remove">×</button>
      </div>
    `;
    item.querySelector('.peer-ping-btn').addEventListener('click', () => {
      void pingPeerById(peer.deviceId, st?.name || peer.name);
    });
    item.querySelector('.peer-del-btn').addEventListener('click', () => {
      void removeSavedPeer(peer.deviceId);
    });
    els.savedPeersList.appendChild(item);
  }
}

function escapeHtml(s) {
  return String(s || '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

async function savePeerRecord(deviceId, name) {
  const clean = String(deviceId || '').replace(/\D/g, '');
  if (clean.length < 6) return;
  if (window.biomechasoftDesktop?.savePeer) {
    savedPeers = await window.biomechasoftDesktop.savePeer({ deviceId: clean, name });
  } else {
    const existing = savedPeers.find((p) => p.deviceId === clean);
    if (existing) { existing.name = name || existing.name; existing.lastConnectedAt = Date.now(); }
    else savedPeers.unshift({ deviceId: clean, name: name || `Device ${clean}`, lastConnectedAt: Date.now() });
    localStorage.setItem('biomechasoft_peers', JSON.stringify(savedPeers));
  }
  renderSavedPeers();
  checkPresence();
}

async function removeSavedPeer(deviceId) {
  if (window.biomechasoftDesktop?.removePeer) {
    savedPeers = await window.biomechasoftDesktop.removePeer(deviceId);
  } else {
    savedPeers = savedPeers.filter((p) => p.deviceId !== deviceId);
    localStorage.setItem('biomechasoft_peers', JSON.stringify(savedPeers));
  }
  renderSavedPeers();
}

function connectPresence() {
  if (presenceWs) { try { presenceWs.onclose = null; presenceWs.close(); } catch {} presenceWs = null; }
  const relayBase = normalizeRelayBase(els.relayUrlInput.value);
  if (!relayBase || !myIdentity.deviceId) return;

  const wsUrl = `${relayBase}?role=register&deviceId=${encodeURIComponent(myIdentity.deviceId)}&token=${encodeURIComponent(myIdentity.token)}&name=${encodeURIComponent(myIdentity.name)}`;
  const sock = new WebSocket(wsUrl);
  presenceWs = sock;
  els.presenceDot.className = 'led led-warn';
  els.presenceStatusText.textContent = 'Connecting to relay…';

  sock.onopen = () => {
    els.presenceDot.className = 'led led-online';
    els.presenceStatusText.textContent = 'Online — teammates can ping your ID.';
    checkPresence();
  };

  sock.onmessage = (ev) => {
    try {
      const msg = JSON.parse(ev.data);
      if (msg.type === 'presence-status' && msg.statuses) {
        peerStatuses = msg.statuses;
        renderSavedPeers();
      } else if (msg.type === 'ping-sent') {
        showToast(`Ping sent to ${msg.targetName || formatCode(msg.targetId)}`);
      } else if (msg.type === 'ping-failed') {
        showToast(msg.reason || 'Peer is offline');
      } else if (msg.type === 'ping-response') {
        if (msg.accepted) {
          showToast(`${msg.fromName || 'Peer'} allowed — opening screen…`);
          void savePeerRecord(msg.fromId, msg.fromName);
        } else {
          showToast(`${msg.fromName || 'Peer'} denied the request.`);
        }
      } else if (msg.type === 'incoming-ping') {
        showIncomingPingModal(msg);
      }
    } catch {}
  };

  sock.onclose = () => {
    if (presenceWs !== sock) return;
    presenceWs = null;
    els.presenceDot.className = 'led led-err';
    els.presenceStatusText.textContent = 'Offline from relay (retrying…).';
    setTimeout(() => connectPresence(), 4000);
  };

  clearInterval(presenceTimer);
  presenceTimer = setInterval(checkPresence, 10000);
}

function checkPresence() {
  if (!presenceWs || presenceWs.readyState !== WebSocket.OPEN || savedPeers.length === 0) return;
  presenceWs.send(JSON.stringify({ type: 'check-presence', deviceIds: savedPeers.map((p) => p.deviceId) }));
}

async function pingPeerById(rawId, nickname) {
  const targetId = String(rawId || '').replace(/\D/g, '');
  if (targetId.length < 6) return showToast('Enter a valid 9-digit Device ID');
  if (targetId === myIdentity.deviceId) return showToast("You can't ping your own Device ID");
  if (!presenceWs || presenceWs.readyState !== WebSocket.OPEN) {
    return showToast('Relay offline — check internet or Relay URL');
  }

  await savePeerRecord(targetId, nickname || peerStatuses[targetId]?.name || `Device ${targetId}`);

  // Pick a free slot (or selected slot if idle)
  const targetSlot = slots.find((s) => !s.connected && !s.onlineConnected) || getSlot(selectedSlotId);
  selectedSlotId = targetSlot.id;
  targetSlot.onlineSession = generateOnlineCredentials();
  await startOnlineReceiveSession(targetSlot);

  presenceWs.send(JSON.stringify({
    type: 'ping-peer',
    targetId,
    fromId: myIdentity.deviceId,
    fromName: myIdentity.name,
    code: targetSlot.onlineSession.code,
    pin: targetSlot.onlineSession.pin,
  }));
}

// --- Consent Modals (Ping & Remote Control) ---
function showIncomingPingModal(msg) {
  pendingPing = msg;
  els.pingFromName.textContent = msg.fromName || 'A teammate';
  els.pingFromId.textContent = formatCode(msg.fromId);
  els.pingModal.classList.remove('hidden');
  window.biomechasoftDesktop?.focusWindow?.();

  let secs = 30;
  els.pingCountdown.textContent = `${secs}s`;
  clearInterval(pingCountdownTimer);
  pingCountdownTimer = setInterval(() => {
    secs -= 1;
    els.pingCountdown.textContent = `${secs}s`;
    if (secs <= 0) respondToPing(false);
  }, 1000);
}

async function respondToPing(accepted) {
  clearInterval(pingCountdownTimer);
  els.pingModal.classList.add('hidden');
  const req = pendingPing;
  pendingPing = null;
  if (!req) return;

  if (presenceWs && presenceWs.readyState === WebSocket.OPEN) {
    presenceWs.send(JSON.stringify({
      type: 'ping-response',
      targetId: req.fromId,
      fromId: myIdentity.deviceId,
      fromName: myIdentity.name,
      code: req.code,
      accepted,
    }));
  }

  if (accepted) {
    await savePeerRecord(req.fromId, req.fromName);
    await startOutgoingShareToSession(req.code, req.pin, req.fromName || 'Teammate');
  }
}

function renderTrustedControllers() {
  if (!els.trustedControllersList) return;
  if (els.trustedCountBadge) els.trustedCountBadge.textContent = String(trustedControllers.length);
  els.trustedControllersList.innerHTML = '';
  if (!trustedControllers.length) {
    els.trustedControllersList.innerHTML = '<p class="hint" style="margin:0;">No trusted controllers yet.</p>';
    return;
  }
  for (const ctrl of trustedControllers) {
    const row = document.createElement('div');
    row.className = 'peer-item';
    const granted = Boolean(ctrl.controlGranted);
    row.innerHTML = `
      <span class="led ${granted ? 'led-online' : ''}"></span>
      <div class="peer-meta">
        <div class="peer-name">${ctrl.peerName || 'Device'}</div>
        <div class="peer-id">${granted ? 'Trusted · Control ON' : 'Revoked'}</div>
      </div>
      ${granted ? '<button class="btn btn-danger btn-xs ctrl-revoke-btn" title="Revoke control permission">Revoke</button>' : ''}
      <button class="btn btn-ghost btn-xs ctrl-del-btn" title="Remove">×</button>
    `;
    const revokeBtn = row.querySelector('.ctrl-revoke-btn');
    if (revokeBtn) {
      revokeBtn.addEventListener('click', async () => {
        if (window.biomechasoftDesktop?.revokeTrustedController) {
          trustedControllers = await window.biomechasoftDesktop.revokeTrustedController(ctrl.peerId);
        } else {
          ctrl.controlGranted = false;
        }
        if (senderControlGranted && (!senderRemotePeerId || senderRemotePeerId === ctrl.peerId)) {
          revokeLocalControl(`Revoked control for ${ctrl.peerName}`);
        }
        renderTrustedControllers();
        showToast(`Revoked ${ctrl.peerName}`);
      });
    }
    row.querySelector('.ctrl-del-btn').addEventListener('click', async () => {
      if (window.biomechasoftDesktop?.removeTrustedController) {
        trustedControllers = await window.biomechasoftDesktop.removeTrustedController(ctrl.peerId);
      } else {
        trustedControllers = trustedControllers.filter((c) => c.peerId !== ctrl.peerId);
      }
      if (senderControlGranted && (!senderRemotePeerId || senderRemotePeerId === ctrl.peerId)) {
        revokeLocalControl(`Removed ${ctrl.peerName}`);
      }
      renderTrustedControllers();
    });
    els.trustedControllersList.appendChild(row);
  }
}

async function loadTrustStore() {
  try {
    if (window.biomechasoftDesktop?.getTrust) {
      const t = await window.biomechasoftDesktop.getTrust();
      trustedControllers = Array.isArray(t?.trustedControllers) ? t.trustedControllers : [];
      trustedHosts = Array.isArray(t?.trustedHosts) ? t.trustedHosts : [];
    }
  } catch {}
  renderTrustedControllers();
}

function showIncomingControlModal(fromName, peerId, trustToken) {
  pendingCtrlRequest = { fromName: fromName || 'Your helper', peerId: peerId || '', trustToken: trustToken || '' };
  els.ctrlFromName.textContent = pendingCtrlRequest.fromName;
  els.controlModal.classList.remove('hidden');
  window.biomechasoftDesktop?.focusWindow?.();

  let secs = 30;
  els.ctrlCountdown.textContent = `${secs}s`;
  clearInterval(ctrlCountdownTimer);
  ctrlCountdownTimer = setInterval(() => {
    secs -= 1;
    els.ctrlCountdown.textContent = `${secs}s`;
    if (secs <= 0) void respondToControlRequest(false);
  }, 1000);
}

async function respondToControlRequest(accepted) {
  clearInterval(ctrlCountdownTimer);
  els.controlModal.classList.add('hidden');
  const req = pendingCtrlRequest;
  pendingCtrlRequest = null;

  if (accepted) {
    const res = await window.biomechasoftDesktop?.setControlActive?.(true);
    if (res && !res.ok) {
      showToast(`Cannot enable control: ${res.reason || 'Unsupported OS'}`);
      shareWs?.send(JSON.stringify({ type: 'control-response', accepted: false }));
      return;
    }
    senderControlGranted = true;
    senderRemoteName = req?.fromName || sharePeerName || 'Teammate';
    senderRemotePeerId = req?.peerId || senderRemoteName;
    let issuedToken = req?.trustToken || '';
    if (!issuedToken) {
      issuedToken = Array.from(crypto.getRandomValues(new Uint8Array(16)))
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('');
    }
    if (window.biomechasoftDesktop?.grantTrustedController) {
      trustedControllers = await window.biomechasoftDesktop.grantTrustedController({
        peerId: senderRemotePeerId,
        peerName: senderRemoteName,
        trustToken: issuedToken,
      });
      renderTrustedControllers();
    }
    updateSharingBanner();
    shareWs?.send(JSON.stringify({
      type: 'control-response',
      accepted: true,
      trustToken: issuedToken,
      hostId: myIdentity.deviceId,
      hostName: myIdentity.name,
    }));
    showToast('Control ALLOWED & saved — revoke anytime in Trusted Devices');
  } else {
    senderControlGranted = false;
    updateSharingBanner();
    shareWs?.send(JSON.stringify({ type: 'control-response', accepted: false }));
    showToast('Remote control denied');
  }
}

function revokeLocalControl(reason) {
  senderControlGranted = false;
  window.biomechasoftDesktop?.setControlActive?.(false);
  updateSharingBanner();
  if (shareWs && shareWs.readyState === WebSocket.OPEN) {
    shareWs.send(JSON.stringify({ type: 'control-revoked', reason: reason || 'Stopped by host' }));
  }
  if (reason) showToast(reason);
}

function updateSharingBanner() {
  const active = Boolean(shareWs && shareWs.readyState === WebSocket.OPEN);
  els.sharingBanner.classList.toggle('hidden', !active);
  els.sharingBanner.classList.toggle('control-active', senderControlGranted);
  els.revokeControlBtn.classList.toggle('hidden', !senderControlGranted);
  els.sharingBannerText.textContent = senderControlGranted
    ? `REMOTE CONTROL ACTIVE — ${senderRemoteName} • Ctrl+Alt+Shift+Q to Revoke`
    : `SHARING SCREEN LIVE (VIEW-ONLY) TO ${sharePeerName || 'VIEWER'}`;
}

// --- Outgoing Screen Share (Supports Ping Auto-Share & Manual Share Tab) ---
async function startOutgoingShareToSession(code, pin, peerName) {
  const relayBase = normalizeRelayBase(els.relayUrlInput.value);
  if (!relayBase) return showToast('Relay URL missing in Settings');
  let sourceId = '';
  if (window.biomechasoftDesktop?.getSources) {
    const sources = await window.biomechasoftDesktop.getSources();
    const screen = sources.find((s) => s.isScreen) || sources[0];
    if (screen) sourceId = screen.id;
  }
  if (!sourceId) return showToast('No screen source found to share');

  sharePeerName = peerName || 'Viewer';
  const wsUrl = `${relayBase}?role=sender&code=${encodeURIComponent(code)}&pin=${encodeURIComponent(pin)}&device=${encodeURIComponent(myIdentity.name || sessionHostName)}`;
  await openOutgoingShare(sourceId, wsUrl);
}

async function openOutgoingShare(sourceId, wsUrl) {
  stopGuiScreenShare();
  try {
    shareStream = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: {
        mandatory: {
          chromeMediaSource: 'desktop',
          chromeMediaSourceId: sourceId,
          maxWidth: Number(els.widthRange.value) || 1080,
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
  shareWs.binaryType = 'arraybuffer';
  els.startShareBtn.disabled = true;
  els.stopShareBtn.disabled = false;
  els.shareStatusNote.textContent = 'Connecting…';

  shareWs.onopen = () => {
    els.shareStatusNote.textContent = 'Sharing live (view-only until control allowed).';
    updateSharingBanner();
    shareWs.send(JSON.stringify({
      type: 'hello',
      device: myIdentity.name || `${sessionHostName} (GUI)`,
      width: video.videoWidth,
      height: video.videoHeight,
    }));
    shareWs.send(JSON.stringify({ type: 'status', state: 'mirroring', message: 'Live' }));

    shareTimer = setInterval(() => {
      if (!shareWs || shareWs.readyState !== WebSocket.OPEN || !shareStream || shareWs.bufferedAmount > 1024 * 1024) return;
      const maxW = Number(els.widthRange.value) || 1080;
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
    if (e.data instanceof ArrayBuffer) {
      const u8 = new Uint8Array(e.data);
      if (u8.length > 7 && u8[0] === 0x41 && u8[1] === 0x55) {
        ensureAudioContext();
        playPcmPacket(e.data, masterGain, null, null);
      }
      return;
    }
    try {
      const msg = JSON.parse(e.data);
      if (msg.type === 'control' && msg.action === 'stop') {
        stopGuiScreenShare();
      } else if (msg.type === 'control-request') {
        const pid = String(msg.peerId || '').trim();
        const tok = String(msg.trustToken || '').trim();
        const matched = pid && tok && trustedControllers.find(
          (c) => c.peerId === pid && c.trustToken === tok && c.controlGranted
        );
        if (matched) {
          window.biomechasoftDesktop?.setControlActive?.(true).then((res) => {
            if (res && !res.ok) {
              shareWs?.send(JSON.stringify({ type: 'control-response', accepted: false }));
              return;
            }
            senderControlGranted = true;
            senderRemoteName = msg.fromName || matched.peerName || 'Trusted Device';
            senderRemotePeerId = matched.peerId;
            updateSharingBanner();
            shareWs?.send(JSON.stringify({
              type: 'control-response',
              accepted: true,
              autoGranted: true,
              trustToken: matched.trustToken,
              hostId: myIdentity.deviceId,
              hostName: myIdentity.name,
            }));
            showToast(`Trusted device connected: ${senderRemoteName} (control active)`);
          });
        } else {
          showIncomingControlModal(msg.fromName, pid, tok);
        }
      } else if (msg.type === 'control-release') {
        revokeLocalControl('Remote peer released control');
      } else if (msg.type === 'input' && senderControlGranted && msg.evt) {
        window.biomechasoftDesktop?.injectInput?.(msg.evt);
      }
    } catch {}
  };

  shareWs.onclose = () => stopGuiScreenShare();
}

function stopGuiScreenShare() {
  if (pttActiveTarget === 'sender') stopWalkieTalkie();
  if (senderControlGranted) {
    senderControlGranted = false;
    window.biomechasoftDesktop?.setControlActive?.(false);
  }
  clearInterval(ctrlCountdownTimer);
  els.controlModal.classList.add('hidden');
  if (shareTimer) { clearInterval(shareTimer); shareTimer = null; }
  if (shareStream) { shareStream.getTracks().forEach((t) => t.stop()); shareStream = null; }
  if (shareWs) { try { shareWs.onclose = null; shareWs.close(1000, 'Stopped'); } catch {} shareWs = null; }
  els.startShareBtn.disabled = false;
  els.stopShareBtn.disabled = true;
  els.shareStatusNote.textContent = 'View-only until you allow remote control.';
  updateSharingBanner();
}

// --- Recording ---
function formatDuration(ms) {
  const t = Math.floor(ms / 1000);
  return `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`;
}

function startRecording() {
  const slot = getSlot(selectedSlotId);
  if (!slot.hasFrame || recordingSlotId) return;
  try {
    const stream = slot.canvas.captureStream(24);
    const mimeType = ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'].find((t) =>
      window.MediaRecorder?.isTypeSupported?.(t)
    ) || '';
    recordedChunks = [];
    mediaRecorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
    const targetId = slot.id;
    mediaRecorder.ondataavailable = (e) => { if (e.data?.size > 0) recordedChunks.push(e.data); };
    mediaRecorder.onstop = () => {
      const url = URL.createObjectURL(new Blob(recordedChunks, { type: mimeType || 'video/webm' }));
      const a = document.createElement('a');
      a.href = url;
      a.download = `biomechasoft-dev${targetId}-${Date.now()}.webm`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 5000);
      showToast(`DEV ${targetId} recording saved (.webm)`);
    };
    mediaRecorder.start(250);
    recordingSlotId = slot.id;
    recordStartMs = Date.now();
    els.recordBtn.classList.add('recording');
    els.recordText.textContent = '00:00';
    recordTimer = setInterval(() => { els.recordText.textContent = formatDuration(Date.now() - recordStartMs); }, 500);
  } catch (err) {
    showToast(`Recording error: ${err.message}`);
  }
}

function stopRecording() {
  if (!recordingSlotId) return;
  recordingSlotId = null;
  clearInterval(recordTimer); recordTimer = null;
  els.recordBtn.classList.remove('recording');
  els.recordText.textContent = 'Rec';
  try { mediaRecorder?.stop(); } catch {}
  mediaRecorder = null;
  syncDockAndSettings();
}

// --- Incoming JSON Messages per Slot ---
function handleIncomingJson(slot, msg) {
  if (msg.type === 'init') {
    slot.connected = Boolean(msg.phoneConnected);
    slot.deviceName = msg.device || '';
    slot.phoneState = slot.connected ? (msg.state === 'mirroring' ? 'mirroring' : 'connected') : 'idle';
    if (msg.width && msg.height) { slot.srcWidth = msg.width; slot.srcHeight = msg.height; }
    if (!slot.connected && !slot.hasFrame) showSlotEmpty(slot);
    updateTileBadge(slot);
  } else if (msg.type === 'relay-ready') {
    slot.phoneState = 'requesting';
    showSlotEmpty(slot);
    updateTileBadge(slot);
  } else if (msg.type === 'phone-connected') {
    slot.connected = true;
    slot.deviceName = msg.device || `Device ${slot.id}`;
    slot.phoneState = 'connected';
    hideSlotReconnect(slot);
    updateTileBadge(slot);
    showToast(`DEV ${slot.id}: ${slot.deviceName} connected`);
    updateGridLayout();
  } else if (msg.type === 'phone-status') {
    slot.connected = true;
    if (msg.state === 'mirroring') { slot.phoneState = 'mirroring'; hideSlotReconnect(slot); }
    else if (msg.state === 'paused') slot.phoneState = 'paused';
    else if (msg.state === 'stopped') {
      if (recordingSlotId === slot.id) stopRecording();
      slot.phoneState = 'connected';
      showSlotEmpty(slot, `DEVICE ${slot.id} — STOPPED`, 'Reconnect anytime from the remote device.');
    }
    updateTileBadge(slot);
  } else if (msg.type === 'frame-meta') {
    if (msg.width && msg.height) { slot.srcWidth = msg.width; slot.srcHeight = msg.height; updateTileBadge(slot); }
  } else if (msg.type === 'audio-mode') {
    if (slot.id === selectedSlotId) els.audioRouteSelect.value = msg.mode;
  } else if (msg.type === 'control-response') {
    slot.remoteControlPending = false;
    slot.remoteControlGranted = Boolean(msg.accepted);
    if (slot.remoteControlGranted) {
      if (msg.trustToken && window.biomechasoftDesktop?.saveTrustedHost) {
        const hostId = msg.hostId || slot.deviceName || `slot-${slot.id}`;
        window.biomechasoftDesktop.saveTrustedHost({
          peerId: hostId,
          peerName: msg.hostName || slot.deviceName || `Device ${slot.id}`,
          trustToken: msg.trustToken,
          mode: slot.receiveMode,
          controlGranted: true,
        }).then((next) => { trustedHosts = next; }).catch(() => {});
      }
      showToast(msg.autoGranted ? `Trusted control active on DEV ${slot.id}` : `Remote control GRANTED for DEV ${slot.id}`);
      slot.canvas.focus();
    } else {
      showToast(`Remote control denied for DEV ${slot.id}`);
    }
    updateTileBadge(slot);
  } else if (msg.type === 'control-revoked') {
    slot.remoteControlGranted = false;
    slot.remoteControlPending = false;
    showToast(msg.reason || 'Remote control revoked');
    updateTileBadge(slot);
  } else if (msg.type === 'phone-disconnected') {
    if (recordingSlotId === slot.id) stopRecording();
    if (pttActiveTarget === 'viewer' && slot.id === selectedSlotId) stopWalkieTalkie();
    slot.connected = false;
    slot.remoteControlGranted = false;
    slot.remoteControlPending = false;
    slot.fps = 0; slot.bwKbps = 0;
    if (msg.unexpected && slot.hasFrame) {
      slot.phoneState = 'error';
      showSlotReconnect(slot, msg.reason);
      updateTileBadge(slot);
    } else {
      slot.deviceName = '';
      slot.phoneState = 'idle';
      slot.srcWidth = 0; slot.srcHeight = 0;
      hideSlotReconnect(slot);
      showSlotEmpty(slot);
      updateGridLayout();
    }
  } else if (msg.type === 'session-updated') {
    if (recordingSlotId === slot.id) stopRecording();
    hideSlotReconnect(slot);
    loadSessions().then(() => connectLocalWebSocket(slot));
  }

  syncGlobalStatus();
  if (slot.id === selectedSlotId) {
    syncSidebarToSelectedSlot();
    syncDockAndSettings();
  }
}

// --- Session & WebSocket Connections ---
async function loadSessions() {
  const res = await fetch('/api/session');
  const data = await res.json();
  sessionInterfaces = data.interfaces || [];
  sessionHostName = data.payload?.name || 'Biomechasoft';

  els.ifaceSelect.innerHTML = '';
  for (const iface of sessionInterfaces) {
    const opt = document.createElement('option');
    opt.value = iface.address;
    opt.textContent = `${iface.address} (${iface.name})`;
    if (iface.address === data.payload?.host) opt.selected = true;
    els.ifaceSelect.appendChild(opt);
  }

  for (const sData of data.slots || []) {
    const slot = getSlot(sData.id);
    slot.payload = sData.payload;
    slot.localQrDataUrl = sData.qrDataUrl;
    slot.connected = Boolean(sData.phoneConnected);
    if (sData.phoneInfo?.device) slot.deviceName = sData.phoneInfo.device;
    if (!slot.hasFrame) updateTileEmptyCard(slot);
    updateTileBadge(slot);
  }
  syncAllUI();
}

function connectLocalWebSocket(slot) {
  if (slot.localWs) { try { slot.localWs.onclose = null; slot.localWs.close(); } catch {} }
  const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
  const token = slot.payload?.token || '';
  const sock = new WebSocket(`${proto}//${location.host}/ws?role=viewer&slot=${slot.id}&token=${encodeURIComponent(token)}`);
  sock.binaryType = 'blob';
  slot.localWs = sock;

  sock.onmessage = async (e) => {
    if (slot.receiveMode !== 'local') return;
    if (e.data instanceof Blob) await handleIncomingBinary(slot, e.data);
    else try { handleIncomingJson(slot, JSON.parse(e.data)); } catch {}
  };
  sock.onclose = () => {
    setTimeout(() => {
      if (document.visibilityState !== 'hidden' && slot.localWs === sock) connectLocalWebSocket(slot);
    }, 1500);
  };
}

async function startOnlineReceiveSession(slot = getSlot(selectedSlotId)) {
  const relayBase = normalizeRelayBase(els.relayUrlInput.value);
  if (!relayBase) {
    els.settingsModal.classList.remove('hidden');
    showToast('Set Relay Server URL in Settings');
    return;
  }
  localStorage.setItem('biomechasoft_relay_url', els.relayUrlInput.value.trim());
  if (slot.onlineWs) { try { slot.onlineWs.onclose = null; slot.onlineWs.close(); } catch {} }
  slot.receiveMode = 'online';

  try {
    const qrRes = await fetch('/api/qr', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        text: JSON.stringify({
          mode: 'online',
          relayUrl: els.relayUrlInput.value.trim(),
          code: slot.onlineSession.code,
          pin: slot.onlineSession.pin,
          name: `${sessionHostName} #${slot.id}`,
        }),
      }),
    });
    const qrData = await qrRes.json();
    if (qrData.qrDataUrl) slot.onlineSession.qrDataUrl = qrData.qrDataUrl;
  } catch {}

  const sock = new WebSocket(`${relayBase}?role=viewer&code=${slot.onlineSession.code}&pin=${slot.onlineSession.pin}`);
  sock.binaryType = 'blob';
  slot.onlineWs = sock;
  slot.onlineConnected = true;
  slot.phoneState = 'requesting';
  if (!slot.hasFrame) updateTileEmptyCard(slot);
  updateTileBadge(slot);
  syncAllUI();

  sock.onmessage = async (e) => {
    if (e.data instanceof Blob) await handleIncomingBinary(slot, e.data);
    else try { handleIncomingJson(slot, JSON.parse(e.data)); } catch {}
  };
  sock.onerror = () => showToast(`DEV ${slot.id} relay error — check URL in Settings`);
  sock.onclose = () => {
    if (slot.onlineWs !== sock) return;
    slot.onlineWs = null;
    slot.onlineConnected = false;
    slot.connected = false;
    slot.remoteControlGranted = false;
    slot.remoteControlPending = false;
    if (slot.receiveMode === 'online') {
      slot.receiveMode = 'local';
      slot.phoneState = 'idle';
      if (!slot.hasFrame) updateTileEmptyCard(slot);
    }
    updateTileBadge(slot);
    syncAllUI();
  };
}

function stopOnlineReceiveSession(slot = getSlot(selectedSlotId)) {
  if (slot.onlineWs) { try { slot.onlineWs.onclose = null; slot.onlineWs.close(1000, 'Stopped'); } catch {} slot.onlineWs = null; }
  slot.onlineConnected = false;
  slot.receiveMode = 'local';
  slot.connected = false;
  slot.remoteControlGranted = false;
  slot.remoteControlPending = false;
  slot.phoneState = 'idle';
  if (!slot.hasFrame) updateTileEmptyCard(slot);
  updateTileBadge(slot);
  syncAllUI();
}

// --- Manual Share Sources ---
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

let lanShareSession = null;
async function loadLanShareSession() {
  try {
    const res = await fetch('/api/share-session');
    const data = await res.json();
    lanShareSession = data.payload;
    if (data.qrDataUrl && els.lanShareQrImg) els.lanShareQrImg.src = data.qrDataUrl;
    if (els.lanShareHost) els.lanShareHost.textContent = `${data.payload.host}:${data.payload.port}`;
    if (els.lanShareToken) {
      els.lanShareToken.textContent = data.payload.token;
      els.lanShareToken.title = data.payload.token;
    }
  } catch {}
}

async function startGuiScreenShare() {
  const sourceId = els.sourceSelect.value;
  if (!sourceId) return showToast('Pick a screen or window');

  let wsUrl;
  const mode = els.shareModeSelect.value;
  localStorage.setItem('biomechasoft_share_mode', mode);
  if (mode === 'lan-host') {
    if (!lanShareSession) await loadLanShareSession();
    if (!lanShareSession) return showToast('LAN share session unavailable');
    sharePeerName = 'LAN Phone';
    wsUrl = `ws://127.0.0.1:${lanShareSession.port}/ws?role=lan-sender&token=${encodeURIComponent(lanShareSession.token)}`;
  } else if (mode === 'online') {
    const relayBase = normalizeRelayBase(els.relayUrlInput.value);
    const code = els.shareCodeInput.value.replace(/\D/g, '');
    const pin = els.sharePinInput.value.trim();
    if (!relayBase || code.length < 6 || pin.length < 4) {
      els.settingsModal.classList.remove('hidden');
      return showToast('Set Relay URL in Settings and enter ID & PIN');
    }
    localStorage.setItem('biomechasoft_share_code', code);
    localStorage.setItem('biomechasoft_share_pin', pin);
    sharePeerName = `Session ${formatCode(code)}`;
    wsUrl = `${relayBase}?role=sender&code=${code}&pin=${encodeURIComponent(pin)}&device=${encodeURIComponent(myIdentity.name || 'Laptop')}`;
  } else {
    const host = els.targetHostInput.value.trim();
    const port = Number(els.targetPortInput.value.trim()) || 4789;
    const token = els.targetTokenInput.value.trim();
    if (!host || !token) return showToast('Enter receiver IP and token');
    localStorage.setItem('biomechasoft_target_host', host);
    localStorage.setItem('biomechasoft_target_port', String(port));
    localStorage.setItem('biomechasoft_target_token', token);
    sharePeerName = host;
    wsUrl = `ws://${host}:${port}/ws?role=phone&token=${encodeURIComponent(token)}&device=${encodeURIComponent(myIdentity.name || 'Laptop')}`;
  }
  await openOutgoingShare(sourceId, wsUrl);
}

// --- Events ---
bindPttButton(els.pttBtn, 'viewer');
bindPttButton(els.senderPttBtn, 'sender');

els.myIdBadge.addEventListener('click', async () => {
  try { await navigator.clipboard.writeText(myIdentity.deviceId); showToast(`Copied My ID: ${formatCode(myIdentity.deviceId)}`); } catch {}
});
els.copyMyIdBtn.addEventListener('click', async () => {
  try { await navigator.clipboard.writeText(myIdentity.deviceId); showToast(`Copied My ID: ${formatCode(myIdentity.deviceId)}`); } catch {}
});
els.saveMyNameBtn.addEventListener('click', async () => {
  const newName = els.myDeviceNameInput.value.trim();
  if (!newName) return;
  if (window.biomechasoftDesktop?.renameIdentity) {
    myIdentity = await window.biomechasoftDesktop.renameIdentity(newName);
  } else {
    myIdentity.name = newName;
    localStorage.setItem('biomechasoft_identity', JSON.stringify(myIdentity));
  }
  if (presenceWs && presenceWs.readyState === WebSocket.OPEN) {
    presenceWs.send(JSON.stringify({ type: 'rename', name: myIdentity.name }));
  }
  showToast(`Saved name: ${myIdentity.name}`);
});

els.pingPeerBtn.addEventListener('click', () => {
  void pingPeerById(els.pingIdInput.value, els.pingNameInput.value.trim());
});
els.refreshPeersBtn.addEventListener('click', () => {
  checkPresence();
  showToast('Checking online status…');
});

els.allowPingBtn.addEventListener('click', () => void respondToPing(true));
els.denyPingBtn.addEventListener('click', () => void respondToPing(false));
els.allowCtrlBtn.addEventListener('click', () => void respondToControlRequest(true));
els.denyCtrlBtn.addEventListener('click', () => void respondToControlRequest(false));
els.revokeControlBtn.addEventListener('click', () => revokeLocalControl('Remote control stopped'));
els.bannerStopShareBtn.addEventListener('click', () => stopGuiScreenShare());

els.requestCtrlBtn.addEventListener('click', () => {
  const slot = getSlot(selectedSlotId);
  if (!slot.connected) return;
  if (slot.remoteControlGranted) {
    slot.remoteControlGranted = false;
    slot.remoteControlPending = false;
    const sock = getActiveControlSocket(slot);
    sock?.send(JSON.stringify({ type: 'control-release' }));
    updateTileBadge(slot);
    syncDockAndSettings();
    showToast('Released remote control');
    return;
  }
  const sock = getActiveControlSocket(slot);
  if (!sock || sock.readyState !== WebSocket.OPEN) return;
  slot.remoteControlPending = true;
  const savedHost = trustedHosts.find(
    (h) => h.peerName && slot.deviceName && h.peerName === slot.deviceName && h.controlGranted
  );
  sock.send(JSON.stringify({
    type: 'control-request',
    fromName: myIdentity.name,
    peerId: myIdentity.deviceId,
    trustToken: savedHost?.trustToken || '',
  }));
  syncDockAndSettings();
  showToast(savedHost ? 'Reconnecting with saved permission…' : 'Asking remote device for control…');
});

const sendAndroidGlobal = (globalAction) => {
  const slot = getSlot(selectedSlotId);
  if (!slot.remoteControlGranted) return;
  const sock = getActiveControlSocket(slot);
  sock?.send(JSON.stringify({ type: 'android-action', global: globalAction }));
};
els.androidBackBtn.addEventListener('click', () => sendAndroidGlobal('back'));
els.androidHomeBtn.addEventListener('click', () => sendAndroidGlobal('home'));
els.androidRecentsBtn.addEventListener('click', () => sendAndroidGlobal('recents'));

els.manualBtn.addEventListener('click', () => els.manualModal.classList.remove('hidden'));
els.closeManualBtn.addEventListener('click', () => els.manualModal.classList.add('hidden'));
els.manualModal.addEventListener('click', (e) => {
  if (e.target === els.manualModal) els.manualModal.classList.add('hidden');
});

els.slotPills.forEach((pill) => pill.addEventListener('click', () => selectSlot(Number(pill.dataset.slot))));
els.setupFourBtn.addEventListener('click', () => { setLayoutMode('4'); showToast('Showing all 4 device slots'); });
els.layoutBtns.forEach((btn) => btn.addEventListener('click', () => setLayoutMode(btn.dataset.layout)));

const setDrawerRole = (role) => {
  els.roleControllerBtn?.classList.toggle('active', role === 'controller');
  els.roleHostBtn?.classList.toggle('active', role === 'host');
  const targetTab = role === 'host' ? 'share' : 'peers';
  const btn = document.querySelector(`.mode-tab[data-tab="${targetTab}"]`);
  if (btn) btn.click();
};
els.roleControllerBtn?.addEventListener('click', () => setDrawerRole('controller'));
els.roleHostBtn?.addEventListener('click', () => setDrawerRole('host'));

document.querySelectorAll('.mode-tab').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.mode-tab').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    const tab = btn.dataset.tab;
    els.roleControllerBtn?.classList.toggle('active', tab !== 'share');
    els.roleHostBtn?.classList.toggle('active', tab === 'share');
    els.tabPeers.classList.toggle('hidden', tab !== 'peers');
    els.tabLocal.classList.toggle('hidden', tab !== 'local');
    els.tabOnline.classList.toggle('hidden', tab !== 'online');
    els.tabShare.classList.toggle('hidden', tab !== 'share');
    if (tab === 'share') {
      void refreshDesktopSources();
      syncShareModeFields();
      renderTrustedControllers();
    }
  });
});

const toggleDrawer = (forceHide) => {
  sidebarHidden = typeof forceHide === 'boolean' ? forceHide : !sidebarHidden;
  els.workspace.classList.toggle('sidebar-hidden', sidebarHidden);
  els.toggleSidebarText.textContent = sidebarHidden ? '☰' : '✕';
};
els.toggleSidebarBtn.addEventListener('click', () => toggleDrawer());
els.drawerBackdrop?.addEventListener('click', () => toggleDrawer(true));

els.settingsBtn.addEventListener('click', () => els.settingsModal.classList.remove('hidden'));
els.closeSettingsBtn.addEventListener('click', () => els.settingsModal.classList.add('hidden'));
els.settingsModal.addEventListener('click', (e) => {
  if (e.target === els.settingsModal) els.settingsModal.classList.add('hidden');
});

const syncShareModeFields = () => {
  const m = els.shareModeSelect.value;
  els.shareLanHostFields?.classList.toggle('hidden', m !== 'lan-host');
  els.shareLocalFields.classList.toggle('hidden', m !== 'local');
  els.shareOnlineFields.classList.toggle('hidden', m !== 'online');
  if (m === 'lan-host') void loadLanShareSession();
};
els.shareModeSelect.addEventListener('change', syncShareModeFields);
els.refreshSourcesBtn.addEventListener('click', () => void refreshDesktopSources());
els.startShareBtn.addEventListener('click', () => void startGuiScreenShare());
els.stopShareBtn.addEventListener('click', () => stopGuiScreenShare());

els.regenOnlineBtn.addEventListener('click', () => {
  const slot = getSlot(selectedSlotId);
  slot.onlineSession = generateOnlineCredentials();
  syncSidebarToSelectedSlot();
  if (!slot.hasFrame) updateTileEmptyCard(slot);
  showToast(`New Online ID for DEV ${slot.id}`);
});
els.connectOnlineBtn.addEventListener('click', () => void startOnlineReceiveSession(getSlot(selectedSlotId)));
els.disconnectOnlineBtn.addEventListener('click', () => stopOnlineReceiveSession(getSlot(selectedSlotId)));
els.copyShareLinkBtn.addEventListener('click', async () => {
  const slot = getSlot(selectedSlotId);
  const link = buildOnlineShareLink(slot);
  try { await navigator.clipboard.writeText(link); showToast(`Copied share link for DEV ${slot.id}`); }
  catch { showToast(link); }
  if (!slot.onlineConnected) await startOnlineReceiveSession(slot);
});
els.connectAllOnlineBtn.addEventListener('click', async () => {
  setLayoutMode('4');
  for (const slot of slots) { if (!slot.onlineConnected) await startOnlineReceiveSession(slot); }
  showToast('All 4 Online sessions started');
});
els.stopAllOnlineBtn.addEventListener('click', () => {
  for (const slot of slots) { if (slot.onlineConnected) stopOnlineReceiveSession(slot); }
  showToast('All Online sessions stopped');
});

els.ifaceSelect.addEventListener('change', async () => {
  await fetch('/api/session/host', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ host: els.ifaceSelect.value }),
  });
  await loadSessions();
});
els.regenBtn.addEventListener('click', async () => {
  const slot = getSlot(selectedSlotId);
  await fetch('/api/session/regenerate', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ slot: slot.id }),
  });
  await loadSessions();
  connectLocalWebSocket(slot);
  showToast(`Refreshed QR for DEV ${slot.id}`);
});
els.regenAllBtn.addEventListener('click', async () => {
  await fetch('/api/session/regenerate', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ slot: 'all' }),
  });
  await loadSessions();
  for (const slot of slots) connectLocalWebSocket(slot);
  showToast('Refreshed all 4 QRs');
});
els.copyManualBtn.addEventListener('click', async () => {
  const slot = getSlot(selectedSlotId);
  if (!slot.payload) return;
  try { await navigator.clipboard.writeText(JSON.stringify(slot.payload)); showToast(`Copied DEV ${slot.id} JSON`); } catch {}
});

els.presetFastBtn.addEventListener('click', () => setPreset(20, 50, 540, true));
els.presetBalancedBtn.addEventListener('click', () => setPreset(15, 65, 720, true));
els.presetSafeHdBtn.addEventListener('click', () => setPreset(10, 70, 1080, true));
els.fpsRange.addEventListener('input', () => { els.fpsVal.textContent = `${els.fpsRange.value} fps`; });
els.qualityRange.addEventListener('input', () => { els.qualityVal.textContent = `${els.qualityRange.value}%`; });
els.widthRange.addEventListener('input', () => { els.widthVal.textContent = `${els.widthRange.value} px`; });
els.volumeRange.addEventListener('input', () => {
  els.volumeVal.textContent = `${els.volumeRange.value}%`;
  if (masterGain) masterGain.gain.value = Number(els.volumeRange.value) / 100;
});
els.audioRouteSelect.addEventListener('change', () => {
  const slot = getSlot(selectedSlotId);
  const mode = els.audioRouteSelect.value;
  slot.audioMuted = mode === 'phone';
  if (slot.gainNode) slot.gainNode.gain.value = slot.audioMuted ? 0 : 1;
  sendControlToSlot(slot, 'audioMode', { mode });
  updateTileBadge(slot); syncDockAndSettings();
});
els.applyConfigBtn.addEventListener('click', () => {
  const slot = getSlot(selectedSlotId);
  sendControlToSlot(slot, 'config', {
    fps: Number(els.fpsRange.value), quality: Number(els.qualityRange.value), maxWidth: Number(els.widthRange.value),
  });
  sendControlToSlot(slot, 'audioMode', { mode: els.audioRouteSelect.value });
  showToast(`Applied to DEV ${slot.id}`);
});
els.applyAllConfigBtn.addEventListener('click', () => {
  let count = 0;
  for (const slot of slots) {
    if (slot.connected) {
      sendControlToSlot(slot, 'config', {
        fps: Number(els.fpsRange.value), quality: Number(els.qualityRange.value), maxWidth: Number(els.widthRange.value),
      });
      sendControlToSlot(slot, 'audioMode', { mode: els.audioRouteSelect.value });
      count += 1;
    }
  }
  showToast(`Applied to ${count} device(s)`);
});

els.rotateBtn.addEventListener('click', () => {
  const slot = getSlot(selectedSlotId);
  slot.rotation = (slot.rotation + 90) % 360;
  if (slot.lastBitmap) renderSlotBitmap(slot, slot.lastBitmap);
  syncDockAndSettings();
});
els.landscapeBtn.addEventListener('click', () => cycleSlotLandscapeMode(getSlot(selectedSlotId)));
els.fillModeBtn.addEventListener('click', () => {
  const slot = getSlot(selectedSlotId);
  slot.fillMode = slot.fillMode === 'fit' ? 'fill' : 'fit';
  if (slot.lastBitmap) renderSlotBitmap(slot, slot.lastBitmap);
  syncDockAndSettings();
});
els.zoomOutBtn.addEventListener('click', () => {
  const slot = getSlot(selectedSlotId);
  slot.zoomFactor = Math.max(0.5, Math.round((slot.zoomFactor - 0.15) * 100) / 100);
  if (slot.lastBitmap) renderSlotBitmap(slot, slot.lastBitmap);
  syncDockAndSettings();
});
els.zoomInBtn.addEventListener('click', () => {
  const slot = getSlot(selectedSlotId);
  slot.zoomFactor = Math.min(3.0, Math.round((slot.zoomFactor + 0.15) * 100) / 100);
  if (slot.lastBitmap) renderSlotBitmap(slot, slot.lastBitmap);
  syncDockAndSettings();
});
els.muteBtn.addEventListener('click', () => toggleSlotMute(getSlot(selectedSlotId)));
els.shotBtn.addEventListener('click', () => {
  const slot = getSlot(selectedSlotId);
  if (!slot.hasFrame) return;
  const a = document.createElement('a');
  a.download = `biomechasoft-dev${slot.id}-${Date.now()}.png`;
  a.href = slot.canvas.toDataURL('image/png');
  a.click();
  showToast(`Screenshot saved (DEV ${slot.id})`);
});
els.recordBtn.addEventListener('click', () => (recordingSlotId ? stopRecording() : startRecording()));
els.fullscreenBtn.addEventListener('click', () => {
  if (!document.fullscreenElement) els.stage.requestFullscreen?.();
  else document.exitFullscreen?.();
});
els.stopBtn.addEventListener('click', () => stopSlotDevice(getSlot(selectedSlotId)));

const rerenderAllVisible = () => {
  for (const slot of slots) {
    if (!slot.tile.classList.contains('hidden') && slot.lastBitmap) renderSlotBitmap(slot, slot.lastBitmap);
  }
};
window.addEventListener('resize', rerenderAllVisible);
if (window.ResizeObserver) new ResizeObserver(rerenderAllVisible).observe(els.deviceGrid);
document.addEventListener('fullscreenchange', () => {
  els.fullscreenBtn.textContent = document.fullscreenElement ? 'Exit' : 'Full';
  requestAnimationFrame(rerenderAllVisible);
});

window.biomechasoftDesktop?.onControlRevoked?.((reason) => revokeLocalControl(reason));

let lastStatsTick = performance.now();
setInterval(() => {
  const dt = (performance.now() - lastStatsTick) / 1000;
  if (dt > 0) {
    for (const slot of slots) {
      if (slot.connected) {
        slot.fps = Math.round(slot.frameCount / dt);
        slot.bwKbps = Math.round(slot.bytesCount / 1024 / dt);
      } else { slot.fps = 0; slot.bwKbps = 0; }
      slot.frameCount = 0; slot.bytesCount = 0;
    }
    const sel = getSlot(selectedSlotId);
    els.fpsChip.textContent = `${sel.fps} fps`;
    els.bwChip.textContent = `${sel.bwKbps} KB/s`;
    if (sel.srcWidth && sel.srcHeight) {
      els.resChip.textContent = sel.cropRect ? `${sel.cropRect.sw}×${sel.cropRect.sh} (land)` : `${sel.srcWidth}×${sel.srcHeight}`;
    }
  }
  lastStatsTick = performance.now();
}, 1000);

(async () => {
  toggleDrawer(true);
  const savedRelay = localStorage.getItem('biomechasoft_relay_url') || DEFAULT_RELAY_URL;
  els.relayUrlInput.value = savedRelay;
  const savedShareMode = localStorage.getItem('biomechasoft_share_mode') || 'lan-host';
  if (els.shareModeSelect) els.shareModeSelect.value = savedShareMode;
  if (els.targetHostInput) els.targetHostInput.value = localStorage.getItem('biomechasoft_target_host') || '';
  if (els.targetPortInput) els.targetPortInput.value = localStorage.getItem('biomechasoft_target_port') || '4789';
  if (els.targetTokenInput) els.targetTokenInput.value = localStorage.getItem('biomechasoft_target_token') || '';
  if (els.shareCodeInput) els.shareCodeInput.value = localStorage.getItem('biomechasoft_share_code') || '';
  if (els.sharePinInput) els.sharePinInput.value = localStorage.getItem('biomechasoft_share_pin') || '';
  syncShareModeFields();
  await loadSessions();
  for (const slot of slots) connectLocalWebSocket(slot);
  await initIdentityAndPeers();
  await loadTrustStore();
  syncAllUI();
})();
