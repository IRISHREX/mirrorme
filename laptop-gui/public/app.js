const els = {
  statusPill: document.getElementById('statusPill'),
  statusText: document.getElementById('statusText'),
  qrImage: document.getElementById('qrImage'),
  ifaceSelect: document.getElementById('ifaceSelect'),
  manualHost: document.getElementById('manualHost'),
  manualToken: document.getElementById('manualToken'),
  copyManualBtn: document.getElementById('copyManualBtn'),
  regenBtn: document.getElementById('regenBtn'),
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
  mirrorFrame: document.getElementById('mirrorFrame'),
  toast: document.getElementById('toast'),
};

let ws = null;
let currentPayload = null;
let currentObjectUrl = null;
let rotation = 0;
let isPaused = false;
let phoneConnected = false;
let hasFrame = false;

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
  els.screenWrap.classList.add('hidden');
  els.emptyState.classList.remove('hidden');
  els.emptyTitle.textContent = title;
  els.emptyDesc.textContent = desc;
  updateControlsEnabled();
}

function showMirror() {
  hasFrame = true;
  els.emptyState.classList.add('hidden');
  els.screenWrap.classList.remove('hidden');
  updateControlsEnabled();
}

function sendControl(action, extra = {}) {
  if (!ws || ws.readyState !== WebSocket.OPEN) return;
  ws.send(JSON.stringify({ type: 'control', action, ...extra }));
}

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
    setStatus('connected', message || 'Phone connected');
    if (!hasFrame) {
      showEmpty(
        'Phone connected',
        'Waiting for screen sharing permission on your phone…'
      );
    }
  } else if (state === 'error') {
    setStatus('error', message || 'Error on phone');
  } else if (state === 'stopped') {
    isPaused = false;
    els.pauseBtn.textContent = 'Pause';
    setStatus('connected', 'Mirroring stopped');
    showEmpty('Mirroring stopped', 'Tap "Allow & Start Mirroring" on your phone to mirror again.');
  }
  updateControlsEnabled();
}

function connectWebSocket() {
  if (ws) {
    try {
      ws.close();
    } catch {}
  }
  const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
  const token = currentPayload?.token || '';
  ws = new WebSocket(`${proto}//${location.host}/ws?role=viewer&token=${encodeURIComponent(token)}`);
  ws.binaryType = 'blob';

  ws.onmessage = (event) => {
    if (event.data instanceof Blob) {
      const nextUrl = URL.createObjectURL(event.data);
      els.mirrorFrame.src = nextUrl;
      if (currentObjectUrl) {
        URL.revokeObjectURL(currentObjectUrl);
      }
      currentObjectUrl = nextUrl;
      if (!hasFrame) showMirror();
      frameCount += 1;
      bytesCount += event.data.size;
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
        els.deviceChip.textContent = 'No device';
        els.resChip.textContent = '— × —';
        els.fpsChip.textContent = '0 fps';
        els.bwChip.textContent = '0 KB/s';
        setStatus('idle', 'Waiting for phone…');
        showEmpty(
          'Phone disconnected',
          'Scan the QR code from the Phone Mirror app to reconnect.'
        );
        showToast('Phone disconnected');
      } else if (msg.type === 'session-updated') {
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
  showEmpty(
    'New QR code generated',
    'Scan the new QR code on the left from your Phone Mirror app.'
  );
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
  els.mirrorFrame.style.transform = `rotate(${rotation}deg)`;
});

els.shotBtn.addEventListener('click', () => {
  if (!els.mirrorFrame.naturalWidth) return;
  const canvas = document.createElement('canvas');
  canvas.width = els.mirrorFrame.naturalWidth;
  canvas.height = els.mirrorFrame.naturalHeight;
  const ctx = canvas.getContext('2d');
  ctx.drawImage(els.mirrorFrame, 0, 0);
  const link = document.createElement('a');
  link.download = `phone-mirror-${Date.now()}.png`;
  link.href = canvas.toDataURL('image/png');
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

(async () => {
  await loadSession();
  connectWebSocket();
})();
