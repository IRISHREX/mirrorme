const els = {
  workspace: document.getElementById('workspace'),
  sidebar: document.getElementById('sidebar'),
  toggleSidebarBtn: document.getElementById('toggleSidebarBtn'),
  toggleSidebarText: document.getElementById('toggleSidebarText'),
  closeSidebarBtn: document.getElementById('closeSidebarBtn'),
  statusPill: document.getElementById('statusPill'),
  statusText: document.getElementById('statusText'),
  qrImage: document.getElementById('qrImage'),
  ifaceSelect: document.getElementById('ifaceSelect'),
  manualHost: document.getElementById('manualHost'),
  manualToken: document.getElementById('manualToken'),
  copyManualBtn: document.getElementById('copyManualBtn'),
  regenBtn: document.getElementById('regenBtn'),
  presetFastBtn: document.getElementById('presetFastBtn'),
  presetBalancedBtn: document.getElementById('presetBalancedBtn'),
  presetSafeHdBtn: document.getElementById('presetSafeHdBtn'),
  fpsRange: document.getElementById('fpsRange'),
  fpsVal: document.getElementById('fpsVal'),
  qualityRange: document.getElementById('qualityRange'),
  qualityVal: document.getElementById('qualityVal'),
  widthRange: document.getElementById('widthRange'),
  widthVal: document.getElementById('widthVal'),
  applyConfigBtn: document.getElementById('applyConfigBtn'),
  deviceChip: document.getElementById('deviceChip'),
  resChip: document.getElementById('resChip'),
  fpsChip: document.getElementById('fpsChip'),
  bwChip: document.getElementById('bwChip'),
  cropChip: document.getElementById('cropChip'),
  viewModeBtn: document.getElementById('viewModeBtn'),
  rotateBtn: document.getElementById('rotateBtn'),
  landscapeBtn: document.getElementById('landscapeBtn'),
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
let currentPayload = null;
let lastBitmap = null;
let rotation = 0; // 0, 90, 180, 270
let autoCrop = true;
let isPaused = false;
let phoneConnected = false;
let hasFrame = false;
let decodingFrame = false;
let sidebarHidden = false;

// Crop detection cache
let cropRect = null;
let framesSinceCropCheck = 0;

// Screen recording state (MediaRecorder capturing the mirror canvas locally)
let mediaRecorder = null;
let recordedChunks = [];
let isRecording = false;
let recordStartMs = 0;
let recordTimer = null;

// Live metrics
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

function setSidebarHidden(hidden) {
  sidebarHidden = Boolean(hidden);
  els.workspace.classList.toggle('sidebar-hidden', sidebarHidden);
  els.toggleSidebarText.textContent = sidebarHidden ? 'Pair / QR' : 'Hide Panel';
  requestAnimationFrame(() => {
    if (lastBitmap) renderBitmap(lastBitmap);
  });
}

function hideReconnect() {
  els.reconnectOverlay.classList.add('hidden');
}

function showReconnect(reasonText) {
  els.reconnectTitle.textContent = 'Connection lost';
  els.reconnectReason.textContent =
    reasonText ||
    'The phone disconnected unexpectedly. Tap "Allow & Mirror Again" on your phone or switch to Safe Mode.';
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

function sendControl(action, extra = {}) {
  if (!ws || ws.readyState !== WebSocket.OPEN) return false;
  ws.send(JSON.stringify({ type: 'control', action, ...extra }));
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
    showToast(sent ? `Applied ${maxWidth}p • ${fps}fps • ${quality}%` : `Saved ${maxWidth}p • ${fps}fps for reconnect`);
  }
}

// Fast black-bar detector for Android letterboxed landscape video inside portrait VirtualDisplay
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
    if (bitmap.width > sh * 1.15) {
      return { sx: 0, sy, sw: bitmap.width, sh };
    }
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

  // Compute exact available box inside stage (accounts for floating dock height & padding)
  const rect = els.screenWrap.getBoundingClientRect();
  const availW = Math.max(120, Math.floor(rect.width) - 8);
  const availH = Math.max(120, Math.floor(rect.height) - 8);
  const scale = Math.min(availW / contentW, availH / contentH);

  const displayW = Math.max(1, Math.floor(contentW * scale));
  const displayH = Math.max(1, Math.floor(contentH * scale));

  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const canvasW = Math.max(1, Math.floor(displayW * dpr));
  const canvasH = Math.max(1, Math.floor(displayH * dpr));

  // Don't resize canvas backing store while recording to avoid breaking MediaRecorder stream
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

  // Preserve exact aspect ratio inside the canvas backing store
  const fitScale = Math.min(cw / contentW, ch / contentH);
  const unrotW = sw * fitScale;
  const unrotH = sh * fitScale;
  ctx.drawImage(bitmap, sx, sy, sw, sh, -unrotW / 2, -unrotH / 2, unrotW, unrotH);
  ctx.restore();
}

function formatDuration(ms) {
  const totalSec = Math.floor(ms / 1000);
  const m = String(Math.floor(totalSec / 60)).padStart(2, '0');
  const s = String(totalSec % 60).padStart(2, '0');
  return `${m}:${s}`;
}

function startRecording() {
  if (!hasFrame || isRecording) return;
  try {
    const stream = els.mirrorCanvas.captureStream(24);
    const mimeCandidates = ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'];
    const mimeType = mimeCandidates.find((t) => window.MediaRecorder?.isTypeSupported?.(t)) || '';
    recordedChunks = [];
    mediaRecorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);

    mediaRecorder.ondataavailable = (e) => {
      if (e.data && e.data.size > 0) recordedChunks.push(e.data);
    };

    mediaRecorder.onstop = () => {
      const blob = new Blob(recordedChunks, { type: mimeType || 'video/webm' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `phone-mirror-recording-${Date.now()}.webm`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 5000);
      showToast('Screen recording saved (.webm)');
    };

    mediaRecorder.start(250);
    isRecording = true;
    recordStartMs = Date.now();
    els.recordBtn.classList.add('recording');
    els.recordText.textContent = 'Stop 00:00';
    recordTimer = setInterval(() => {
      els.recordText.textContent = `Stop ${formatDuration(Date.now() - recordStartMs)}`;
    }, 500);
    showToast('Recording started (video only)');
  } catch (err) {
    showToast(`Could not start recording: ${err.message}`);
  }
}

function stopRecording() {
  if (!isRecording) return;
  isRecording = false;
  clearInterval(recordTimer);
  recordTimer = null;
  els.recordBtn.classList.remove('recording');
  els.recordText.textContent = 'Record';
  try {
    mediaRecorder?.stop();
  } catch {}
  mediaRecorder = null;
  updateControlsEnabled();
}

window.addEventListener('resize', () => {
  if (lastBitmap) renderBitmap(lastBitmap);
});

document.addEventListener('fullscreenchange', () => {
  els.fullscreenBtn.textContent = document.fullscreenElement ? 'Exit Full' : 'Fullscreen';
  requestAnimationFrame(() => {
    if (lastBitmap) renderBitmap(lastBitmap);
  });
});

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
  if (!data.interfaces || data.interfaces.length === 0) {
    const opt = document.createElement('option');
    opt.value = data.payload.host;
    opt.textContent = data.payload.host;
    els.ifaceSelect.appendChild(opt);
  }

  phoneConnected = Boolean(data.phoneConnected);
  if (phoneConnected) {
    els.deviceChip.textContent = data.phoneInfo?.device || 'Android Phone';
    applyPhoneState(data.phoneState || 'connected', data.phoneStateMessage || '');
  } else if (data.lastDisconnectUnexpected && hasFrame) {
    setStatus('error', 'Disconnected — Retry');
    showReconnect(data.lastDisconnectReason);
  } else {
    els.deviceChip.textContent = 'No device';
    setStatus('idle', 'Waiting for phone…');
  }
  updateControlsEnabled();
}

function applyPhoneState(state, message) {
  if (state === 'mirroring') {
    isPaused = false;
    els.pauseBtn.textContent = 'Pause';
    hideReconnect();
    setStatus('mirroring', message || 'Mirroring live');
  } else if (state === 'paused') {
    isPaused = true;
    els.pauseBtn.textContent = 'Resume';
    setStatus('paused', message || 'Paused');
  } else if (state === 'requesting') {
    setStatus('requesting', message || 'Allow on phone…');
    if (!hasFrame) {
      showEmpty(
        'Allow Screen Mirroring on your phone',
        'Tap "Start now" / "Allow" on the Android permission prompt to begin mirroring.'
      );
    }
  } else if (state === 'connected') {
    hideReconnect();
    setStatus('connected', message || 'Phone connected');
    if (!hasFrame) {
      showEmpty('Phone connected', 'Waiting for screen sharing permission on your phone…');
    }
  } else if (state === 'error') {
    setStatus('error', message || 'Error on phone');
  } else if (state === 'stopped') {
    if (isRecording) stopRecording();
    isPaused = false;
    els.pauseBtn.textContent = 'Pause';
    hideReconnect();
    setStatus('connected', 'Mirroring stopped');
    showEmpty('Mirroring stopped', 'Tap "Allow & Mirror Again" on your phone to mirror again.');
  }
  updateControlsEnabled();
}

function connectWebSocket() {
  if (ws) {
    try {
      ws.onclose = null;
      ws.close();
    } catch {}
  }
  const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
  const token = currentPayload?.token || '';
  ws = new WebSocket(`${proto}//${location.host}/ws?role=viewer&token=${encodeURIComponent(token)}`);
  ws.binaryType = 'blob';

  ws.onmessage = async (event) => {
    if (event.data instanceof Blob) {
      frameCount += 1;
      bytesCount += event.data.size;
      if (decodingFrame) return;
      decodingFrame = true;
      try {
        const bitmap = await createImageBitmap(event.data);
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
      return;
    }

    try {
      const msg = JSON.parse(event.data);
      if (msg.type === 'init') {
        phoneConnected = Boolean(msg.phoneConnected);
        if (phoneConnected) {
          els.deviceChip.textContent = msg.device || 'Android Phone';
          applyPhoneState(msg.state || 'connected', msg.message || '');
        }
      } else if (msg.type === 'phone-connected') {
        phoneConnected = true;
        hideReconnect();
        els.deviceChip.textContent = msg.device || 'Android Phone';
        applyPhoneState(msg.state || 'connected', msg.message || '');
        showToast(`${msg.device || 'Phone'} connected`);
      } else if (msg.type === 'phone-status') {
        phoneConnected = true;
        applyPhoneState(msg.state, msg.message);
      } else if (msg.type === 'frame-meta') {
        if (msg.width && msg.height) {
          els.resChip.textContent = `${msg.width} × ${msg.height}`;
        }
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
          showToast('Connection dropped — ready to retry');
        } else {
          els.deviceChip.textContent = 'No device';
          els.resChip.textContent = '— × —';
          hideReconnect();
          setStatus('idle', 'Waiting for phone…');
          showEmpty('Phone disconnected', 'Scan the QR code from the Phone Mirror app to reconnect.');
          showToast('Phone disconnected');
        }
        updateControlsEnabled();
      } else if (msg.type === 'session-updated') {
        if (isRecording) stopRecording();
        hideReconnect();
        loadSession().then(() => connectWebSocket());
      }
    } catch {
      // ignore
    }
  };

  ws.onclose = () => {
    setTimeout(() => {
      if (document.visibilityState !== 'hidden') {
        connectWebSocket();
      }
    }, 1500);
  };
}

// Track live FPS & bandwidth
setInterval(() => {
  const now = performance.now();
  const dt = (now - lastStatsTick) / 1000;
  if (dt > 0) {
    const fps = Math.round(frameCount / dt);
    const kbps = Math.round(bytesCount / 1024 / dt);
    if (phoneConnected) {
      els.fpsChip.textContent = `${fps} fps`;
      els.bwChip.textContent = `${kbps} KB/s`;
    }
  }
  frameCount = 0;
  bytesCount = 0;
  lastStatsTick = now;
}, 1000);

// UI Events
els.toggleSidebarBtn.addEventListener('click', () => setSidebarHidden(!sidebarHidden));
els.closeSidebarBtn.addEventListener('click', () => setSidebarHidden(true));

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
  connectWebSocket();
  showEmpty('New QR code generated', 'Scan the new QR code in the left panel from your Phone Mirror app.');
  showToast('Generated new pairing session');
});

els.copyManualBtn.addEventListener('click', async () => {
  if (!currentPayload) return;
  try {
    await navigator.clipboard.writeText(JSON.stringify(currentPayload));
    showToast('Pairing JSON copied to clipboard');
  } catch {
    showToast('Could not copy automatically');
  }
});

els.presetFastBtn.addEventListener('click', () => setPreset(20, 50, 540, true));
els.presetBalancedBtn.addEventListener('click', () => setPreset(15, 65, 720, true));
els.presetSafeHdBtn.addEventListener('click', () => setPreset(10, 70, 1080, true));

els.fpsRange.addEventListener('input', () => {
  els.fpsVal.textContent = `${els.fpsRange.value} fps`;
});
els.qualityRange.addEventListener('input', () => {
  els.qualityVal.textContent = `${els.qualityRange.value}%`;
});
els.widthRange.addEventListener('input', () => {
  els.widthVal.textContent = `${els.widthRange.value} px`;
});

els.applyConfigBtn.addEventListener('click', () => {
  sendControl('config', {
    fps: Number(els.fpsRange.value),
    quality: Number(els.qualityRange.value),
    maxWidth: Number(els.widthRange.value),
  });
  showToast('Updated stream settings on phone');
});

els.viewModeBtn.addEventListener('click', () => {
  autoCrop = !autoCrop;
  framesSinceCropCheck = 10;
  els.viewModeBtn.textContent = autoCrop ? 'Auto Crop: ON' : 'Auto Crop: OFF';
  els.viewModeBtn.classList.toggle('active', autoCrop);
  if (lastBitmap) renderBitmap(lastBitmap);
  showToast(autoCrop ? 'Auto-crop black bars enabled' : 'Showing full raw frame');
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
  showToast(rotation === 90 ? 'Switched to Landscape view' : 'Switched to Portrait view');
});

els.pauseBtn.addEventListener('click', () => {
  sendControl(isPaused ? 'resume' : 'pause');
});

els.stopBtn.addEventListener('click', () => {
  if (isRecording) stopRecording();
  sendControl('stop');
});

els.shotBtn.addEventListener('click', () => {
  if (!hasFrame) return;
  const link = document.createElement('a');
  link.download = `phone-mirror-${Date.now()}.png`;
  link.href = els.mirrorCanvas.toDataURL('image/png');
  link.click();
  showToast('Screenshot saved');
});

els.recordBtn.addEventListener('click', () => {
  if (isRecording) {
    stopRecording();
  } else {
    startRecording();
  }
});

els.fullscreenBtn.addEventListener('click', () => {
  if (!document.fullscreenElement) {
    els.stage.requestFullscreen?.();
  } else {
    document.exitFullscreen?.();
  }
});

els.retryBtn.addEventListener('click', async () => {
  showToast('Retrying connection…');
  await loadSession();
  connectWebSocket();
});

els.safeModeBtn.addEventListener('click', () => {
  setPreset(15, 65, 720, true);
  showToast('Safe Mode (720p • 15fps) ready — tap Allow & Mirror Again on phone');
});

(async () => {
  await loadSession();
  connectWebSocket();
})();
