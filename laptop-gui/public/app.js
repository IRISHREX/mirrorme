const els = {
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
  pauseBtn: document.getElementById('pauseBtn'),
  rotateBtn: document.getElementById('rotateBtn'),
  shotBtn: document.getElementById('shotBtn'),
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
// Offscreen canvas for fast letterboxing bar detection
const detectCanvas = document.createElement('canvas');
const detectCtx = detectCanvas.getContext('2d', { willReadFrequently: true });

let ws = null;
let currentPayload = null;
let lastBitmap = null;
let rotation = 0; // 0, 90, 180, 270
let autoCrop = true; // Automatically crops black bars from letterboxed landscape videos!
let isPaused = false;
let phoneConnected = false;
let hasFrame = false;
let decodingFrame = false;

// Crop detection cache (re-checked every 10 frames for ultra-low CPU)
let cropRect = null; // { sx, sy, sw, sh }
let framesSinceCropCheck = 0;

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

function hideReconnect() {
  els.reconnectOverlay.classList.add('hidden');
}

function showReconnect(reasonText) {
  els.reconnectTitle.textContent = 'Connection lost';
  els.reconnectReason.textContent =
    reasonText || 'The phone disconnected unexpectedly. Tap "Allow & Mirror Again" on your phone or switch to Safe Mode.';
  els.reconnectOverlay.classList.remove('hidden');
}

function updateControlsEnabled() {
  els.applyConfigBtn.disabled = !phoneConnected;
  els.pauseBtn.disabled = !phoneConnected;
  els.stopBtn.disabled = !phoneConnected;
  els.rotateBtn.disabled = !hasFrame;
  els.shotBtn.disabled = !hasFrame;
  els.fullscreenBtn.disabled = !hasFrame;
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
    if (sent) {
      showToast(`Applied ${maxWidth}p • ${fps}fps • ${quality}%`);
    } else {
      showToast(`Saved ${maxWidth}p • ${fps}fps for reconnect`);
    }
  }
}

// Fast black-bar detector for Android's letterboxed landscape video inside a portrait VirtualDisplay
function detectBlackBars(bitmap) {
  const dw = 96;
  const dh = Math.max(16, Math.round((bitmap.height / bitmap.width) * dw));
  detectCanvas.width = dw;
  detectCanvas.height = dh;
  detectCtx.drawImage(bitmap, 0, 0, dw, dh);
  const data = detectCtx.getImageData(0, 0, dw, dh).data;

  const isRowDark = (y) => {
    let brightPixels = 0;
    const step = 3;
    for (let x = 2; x < dw - 2; x += step) {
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
  // Only crop when significant letterboxing bars are detected (> 25% of frame height)
  // AND the remaining content is landscape-shaped (wider than tall)
  if (barRatio > 0.25 && bottom - top > dh * 0.16) {
    const sy = Math.max(0, Math.floor((top / dh) * bitmap.height) - 2);
    const sh = Math.min(bitmap.height - sy, Math.ceil(((bottom - top + 1) / dh) * bitmap.height) + 4);
    // Add subtle bottom slack for subtitles when close to the video frame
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

  // Size canvas cleanly to fit inside the stage viewport while preserving exact aspect ratio
  const pad = 24;
  const availW = Math.max(200, els.stage.clientWidth - pad);
  const availH = Math.max(200, els.stage.clientHeight - pad);
  const scale = Math.min(availW / contentW, availH / contentH);

  const displayW = Math.max(1, Math.round(contentW * scale));
  const displayH = Math.max(1, Math.round(contentH * scale));

  // Render at crisp internal resolution (capped to 2x display or native crop size)
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const canvasW = Math.max(1, Math.round(displayW * dpr));
  const canvasH = Math.max(1, Math.round(displayH * dpr));

  if (els.mirrorCanvas.width !== canvasW || els.mirrorCanvas.height !== canvasH) {
    els.mirrorCanvas.width = canvasW;
    els.mirrorCanvas.height = canvasH;
  }
  els.mirrorCanvas.style.width = `${displayW}px`;
  els.mirrorCanvas.style.height = `${displayH}px`;

  ctx.save();
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, canvasW, canvasH);
  ctx.translate(canvasW / 2, canvasH / 2);
  ctx.rotate((rotation * Math.PI) / 180);
  const drawW = rotated ? canvasH : canvasW;
  const drawH = rotated ? canvasW : canvasH;
  ctx.drawImage(bitmap, sx, sy, sw, sh, -drawW / 2, -drawH / 2, drawW, drawH);
  ctx.restore();
}

window.addEventListener('resize', () => {
  if (lastBitmap) renderBitmap(lastBitmap);
});

async function loadSession() {
  const res = await fetch('/api/session');
  const data = await res.json();
  currentPayload = data.payload;
  els.qrImage.src = data.qrDataUrl;
  els.manualHost.textContent = `${data.payload.host}:${data.payload.port}`;
  els.manualToken.textContent = data.payload.token;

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
    setStatus('error', 'Disconnected — tap Retry');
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
    setStatus('requesting', message || 'Allow screen capture on phone…');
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
      if (decodingFrame) return; // Drop stale frame if decoder is busy (keeps latency low in HD)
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
        phoneConnected = false;
        isPaused = false;
        els.pauseBtn.textContent = 'Pause';
        els.fpsChip.textContent = '0 fps';
        els.bwChip.textContent = '0 KB/s';
        if (msg.unexpected && hasFrame) {
          setStatus('error', 'Connection lost — waiting to retry');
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

// Track live FPS & bandwidth once per second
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
  showEmpty('New QR code generated', 'Scan the new QR code on the left from your Phone Mirror app.');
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
  if (lastBitmap) renderBitmap(lastBitmap);
  showToast(autoCrop ? 'Auto-crop black bars enabled' : 'Showing full raw frame');
});

els.pauseBtn.addEventListener('click', () => {
  if (isPaused) {
    sendControl('resume');
  } else {
    sendControl('pause');
  }
});

els.stopBtn.addEventListener('click', () => {
  sendControl('stop');
});

els.rotateBtn.addEventListener('click', () => {
  rotation = (rotation + 90) % 360;
  if (lastBitmap) renderBitmap(lastBitmap);
});

els.shotBtn.addEventListener('click', () => {
  if (!hasFrame) return;
  const link = document.createElement('a');
  link.download = `phone-mirror-${Date.now()}.png`;
  link.href = els.mirrorCanvas.toDataURL('image/png');
  link.click();
  showToast('Screenshot saved');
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
