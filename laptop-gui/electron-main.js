const path = require('path');
const fs = require('fs');
const os = require('os');
const crypto = require('crypto');
const { spawn } = require('child_process');
const { app, BrowserWindow, clipboard, desktopCapturer, globalShortcut, ipcMain, shell } = require('electron');
const { createMirrorServer } = require('./server');

let mainWindow = null;
let mirrorServer = null;
let remoteControlActive = false;
let inputHelper = null;

// --- Persistent Device Identity & Saved Sessions Store ---
function getStorePath() {
  return path.join(app.getPath('userData'), 'biomechasoft-peers.json');
}

function generateDeviceId() {
  return String(Math.floor(100000000 + Math.random() * 900000000));
}

function readStore() {
  const file = getStorePath();
  let data = null;
  try {
    if (fs.existsSync(file)) {
      data = JSON.parse(fs.readFileSync(file, 'utf8'));
    }
  } catch {}
  if (!data || typeof data !== 'object') {
    data = {};
  }
  let dirty = false;
  if (!data.identity || !data.identity.deviceId || !data.identity.token) {
    data.identity = {
      deviceId: generateDeviceId(),
      token: crypto.randomBytes(24).toString('hex'),
      name: os.hostname() || 'Biomechasoft PC',
    };
    dirty = true;
  }
  if (!Array.isArray(data.peers)) {
    data.peers = [];
    dirty = true;
  }
  if (!data.lanShareToken) {
    data.lanShareToken = crypto.randomBytes(16).toString('hex');
    dirty = true;
  }
  if (!Array.isArray(data.slotTokens) || data.slotTokens.length < 4) {
    data.slotTokens = Array.from({ length: 4 }, (_, i) =>
      (Array.isArray(data.slotTokens) && data.slotTokens[i]) || crypto.randomBytes(16).toString('hex')
    );
    dirty = true;
  }
  if (!Array.isArray(data.trustedControllers)) {
    data.trustedControllers = [];
    dirty = true;
  }
  if (!Array.isArray(data.trustedHosts)) {
    data.trustedHosts = [];
    dirty = true;
  }
  if (dirty) writeStore(data);
  return data;
}

function writeStore(data) {
  try {
    fs.mkdirSync(path.dirname(getStorePath()), { recursive: true });
    fs.writeFileSync(getStorePath(), JSON.stringify(data, null, 2), 'utf8');
  } catch (err) {
    console.error('[Store write error]', err.message);
  }
}

// --- Windows Win32 Input Injection Helper (Strictly gated by remoteControlActive) ---
const PS_HELPER_SCRIPT = `
Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
public static class BmInput {
  [DllImport("user32.dll")] public static extern bool SetCursorPos(int X, int Y);
  [DllImport("user32.dll")] public static extern void mouse_event(uint dwFlags, int dx, int dy, int dwData, UIntPtr dwExtraInfo);
  [DllImport("user32.dll")] public static extern void keybd_event(byte bVk, byte bScan, uint dwFlags, UIntPtr dwExtraInfo);
  [DllImport("user32.dll")] public static extern int GetSystemMetrics(int nIndex);
  public const uint LEFTDOWN = 0x0002;
  public const uint LEFTUP = 0x0004;
  public const uint RIGHTDOWN = 0x0008;
  public const uint RIGHTUP = 0x0010;
  public const uint MIDDLEDOWN = 0x0020;
  public const uint MIDDLEUP = 0x0040;
  public const uint WHEEL = 0x0800;
  public const uint KEYUP = 0x0002;
}
"@
$sw = [BmInput]::GetSystemMetrics(0)
$sh = [BmInput]::GetSystemMetrics(1)
while (($line = [Console]::In.ReadLine()) -ne $null) {
  if ($line.Length -eq 0) { continue }
  try {
    $parts = $line.Split('|')
    $t = $parts[0]
    if ($t -eq 'M') {
      $x = [int]([double]$parts[1] * ($sw - 1))
      $y = [int]([double]$parts[2] * ($sh - 1))
      [BmInput]::SetCursorPos($x, $y) | Out-Null
    } elseif ($t -eq 'D') {
      $x = [int]([double]$parts[2] * ($sw - 1))
      $y = [int]([double]$parts[3] * ($sh - 1))
      [BmInput]::SetCursorPos($x, $y) | Out-Null
      $b = $parts[1]
      if ($b -eq 'L') { [BmInput]::mouse_event([BmInput]::LEFTDOWN, 0, 0, 0, [UIntPtr]::Zero) }
      elseif ($b -eq 'R') { [BmInput]::mouse_event([BmInput]::RIGHTDOWN, 0, 0, 0, [UIntPtr]::Zero) }
      elseif ($b -eq 'M') { [BmInput]::mouse_event([BmInput]::MIDDLEDOWN, 0, 0, 0, [UIntPtr]::Zero) }
    } elseif ($t -eq 'U') {
      $x = [int]([double]$parts[2] * ($sw - 1))
      $y = [int]([double]$parts[3] * ($sh - 1))
      [BmInput]::SetCursorPos($x, $y) | Out-Null
      $b = $parts[1]
      if ($b -eq 'L') { [BmInput]::mouse_event([BmInput]::LEFTUP, 0, 0, 0, [UIntPtr]::Zero) }
      elseif ($b -eq 'R') { [BmInput]::mouse_event([BmInput]::RIGHTUP, 0, 0, 0, [UIntPtr]::Zero) }
      elseif ($b -eq 'M') { [BmInput]::mouse_event([BmInput]::MIDDLEUP, 0, 0, 0, [UIntPtr]::Zero) }
    } elseif ($t -eq 'W') {
      $d = [int]$parts[1]
      [BmInput]::mouse_event([BmInput]::WHEEL, 0, 0, $d, [UIntPtr]::Zero)
    } elseif ($t -eq 'K') {
      $vk = [byte][int]$parts[1]
      $up = $parts[2] -eq '1'
      if ($up) { [BmInput]::keybd_event($vk, 0, [BmInput]::KEYUP, [UIntPtr]::Zero) }
      else { [BmInput]::keybd_event($vk, 0, 0, [UIntPtr]::Zero) }
    }
  } catch {}
}
`;

const VK_MAP = {
  Backspace: 0x08,
  Tab: 0x09,
  Enter: 0x0d,
  Shift: 0x10,
  Control: 0x11,
  Alt: 0x12,
  Pause: 0x13,
  CapsLock: 0x14,
  Escape: 0x1b,
  ' ': 0x20,
  PageUp: 0x21,
  PageDown: 0x22,
  End: 0x23,
  Home: 0x24,
  ArrowLeft: 0x25,
  ArrowUp: 0x26,
  ArrowRight: 0x27,
  ArrowDown: 0x28,
  Delete: 0x2e,
  Insert: 0x2d,
  Meta: 0x5b,
  F1: 0x70, F2: 0x71, F3: 0x72, F4: 0x73, F5: 0x74, F6: 0x75,
  F7: 0x76, F8: 0x77, F9: 0x78, F10: 0x79, F11: 0x7a, F12: 0x7b,
  ';': 0xba, '=': 0xbb, ',': 0xbc, '-': 0xbd, '.': 0xbe, '/': 0xbf,
  '`': 0xc0, '[': 0xdb, '\\': 0xdc, ']': 0xdd, "'": 0xde,
};

function keyToVk(key) {
  if (typeof key !== 'string' || !key.length) return null;
  if (Object.prototype.hasOwnProperty.call(VK_MAP, key)) return VK_MAP[key];
  if (key.length === 1) {
    const code = key.toUpperCase().charCodeAt(0);
    if ((code >= 0x30 && code <= 0x39) || (code >= 0x41 && code <= 0x5a)) {
      return code;
    }
  }
  return null;
}

function startInputHelper() {
  if (process.platform !== 'win32') return false;
  if (inputHelper && !inputHelper.killed) return true;
  try {
    inputHelper = spawn(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-WindowStyle', 'Hidden', '-Command', PS_HELPER_SCRIPT],
      { stdio: ['pipe', 'ignore', 'ignore'], windowsHide: true }
    );
    inputHelper.on('exit', () => { inputHelper = null; });
    inputHelper.on('error', () => { inputHelper = null; });
    return true;
  } catch {
    inputHelper = null;
    return false;
  }
}

function flushStuckInputs() {
  if (!inputHelper || !inputHelper.stdin?.writable) return;
  try {
    // Release mouse buttons & modifier keys so disconnects never leave stuck input
    const lines = [
      'U|L|0.5|0.5',
      'U|R|0.5|0.5',
      'U|M|0.5|0.5',
      `K|${VK_MAP.Control}|1`,
      `K|${VK_MAP.Shift}|1`,
      `K|${VK_MAP.Alt}|1`,
      `K|${VK_MAP.Meta}|1`,
    ];
    inputHelper.stdin.write(`${lines.join('\n')}\n`);
  } catch {}
}

function stopInputHelper() {
  flushStuckInputs();
  remoteControlActive = false;
  if (inputHelper) {
    try { inputHelper.stdin.end(); } catch {}
    try { inputHelper.kill(); } catch {}
    inputHelper = null;
  }
}

function clamp01(n) {
  const v = Number(n);
  if (!Number.isFinite(v)) return 0.5;
  return Math.max(0, Math.min(1, v));
}

function sendHelperLine(line) {
  if (!remoteControlActive || !inputHelper || !inputHelper.stdin?.writable) return;
  try {
    inputHelper.stdin.write(`${line}\n`);
  } catch {}
}

// --- Single Instance ---
const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });
}

// --- IPC Handlers ---
ipcMain.handle('desktop:getSources', async () => {
  const sources = await desktopCapturer.getSources({
    types: ['screen', 'window'],
    thumbnailSize: { width: 240, height: 140 },
    fetchWindowIcons: false,
  });
  return sources.map((s) => ({
    id: s.id,
    name: s.name,
    isScreen: s.id.startsWith('screen:'),
    thumbnail: s.thumbnail.toDataURL(),
  }));
});

ipcMain.handle('identity:get', () => {
  const store = readStore();
  return store;
});

ipcMain.handle('identity:rename', (_ev, newName) => {
  const store = readStore();
  const clean = String(newName || '').trim().slice(0, 48);
  if (clean) {
    store.identity.name = clean;
    writeStore(store);
  }
  return store.identity;
});

ipcMain.handle('peers:save', (_ev, peer) => {
  const store = readStore();
  const deviceId = String(peer?.deviceId || '').replace(/\D/g, '').slice(0, 12);
  if (deviceId.length < 6) return store.peers;
  const name = String(peer?.name || `Device ${deviceId}`).trim().slice(0, 48);
  const now = Date.now();
  const existing = store.peers.find((p) => p.deviceId === deviceId);
  if (existing) {
    existing.name = name || existing.name;
    existing.lastConnectedAt = now;
  } else {
    store.peers.unshift({ deviceId, name, lastConnectedAt: now });
  }
  store.peers = store.peers.slice(0, 50);
  writeStore(store);
  return store.peers;
});

ipcMain.handle('peers:remove', (_ev, deviceId) => {
  const store = readStore();
  const clean = String(deviceId || '').replace(/\D/g, '');
  store.peers = store.peers.filter((p) => p.deviceId !== clean);
  writeStore(store);
  return store.peers;
});

ipcMain.handle('trust:get', () => {
  const store = readStore();
  return {
    trustedControllers: store.trustedControllers || [],
    trustedHosts: store.trustedHosts || [],
  };
});

ipcMain.handle('clipboard:readText', () => {
  try { return clipboard.readText() || ''; } catch { return ''; }
});

ipcMain.handle('clipboard:writeText', (_ev, text) => {
  try {
    clipboard.writeText(String(text || '').slice(0, 8192));
    return true;
  } catch {
    return false;
  }
});

ipcMain.handle('trust:grantController', (_ev, entry) => {
  const store = readStore();
  const peerId = String(entry?.peerId || '').trim().slice(0, 64);
  if (!peerId) return store.trustedControllers;
  const peerName = String(entry?.peerName || 'Device').trim().slice(0, 48);
  const trustToken = String(entry?.trustToken || crypto.randomBytes(16).toString('hex')).trim();
  const existing = store.trustedControllers.find((c) => c.peerId === peerId);
  const now = Date.now();
  if (existing) {
    existing.peerName = peerName || existing.peerName;
    existing.trustToken = trustToken;
    existing.controlGranted = true;
    existing.lastSeenAt = now;
  } else {
    store.trustedControllers.unshift({ peerId, peerName, trustToken, controlGranted: true, lastSeenAt: now });
  }
  store.trustedControllers = store.trustedControllers.slice(0, 50);
  writeStore(store);
  return store.trustedControllers;
});

ipcMain.handle('trust:revokeController', (_ev, peerId) => {
  const store = readStore();
  const clean = String(peerId || '').trim();
  const entry = store.trustedControllers.find((c) => c.peerId === clean);
  if (entry) {
    entry.controlGranted = false;
    entry.revokedAt = Date.now();
  }
  writeStore(store);
  return store.trustedControllers;
});

ipcMain.handle('trust:removeController', (_ev, peerId) => {
  const store = readStore();
  const clean = String(peerId || '').trim();
  store.trustedControllers = store.trustedControllers.filter((c) => c.peerId !== clean);
  writeStore(store);
  return store.trustedControllers;
});

ipcMain.handle('trust:saveHost', (_ev, entry) => {
  const store = readStore();
  const peerId = String(entry?.peerId || '').trim().slice(0, 64);
  if (!peerId) return store.trustedHosts;
  const existing = store.trustedHosts.find((h) => h.peerId === peerId);
  const now = Date.now();
  const record = {
    peerId,
    peerName: String(entry?.peerName || 'Host').trim().slice(0, 48),
    trustToken: String(entry?.trustToken || ''),
    mode: entry?.mode || 'online',
    host: entry?.host || '',
    port: Number(entry?.port) || 0,
    token: String(entry?.token || ''),
    hostType: entry?.hostType || 'phone',
    controlGranted: Boolean(entry?.controlGranted),
    lastSeenAt: now,
  };
  if (existing) Object.assign(existing, record);
  else store.trustedHosts.unshift(record);
  store.trustedHosts = store.trustedHosts.slice(0, 50);
  writeStore(store);
  return store.trustedHosts;
});

ipcMain.handle('window:focus', () => {
  if (!mainWindow) return;
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
  mainWindow.setAlwaysOnTop(true);
  mainWindow.focus();
  setTimeout(() => {
    try { mainWindow?.setAlwaysOnTop(false); } catch {}
  }, 600);
});

ipcMain.handle('control:setActive', (_ev, active) => {
  if (active) {
    if (process.platform !== 'win32') return { ok: false, reason: 'Windows only' };
    remoteControlActive = true;
    const started = startInputHelper();
    if (!started) {
      remoteControlActive = false;
      return { ok: false, reason: 'Failed to start input helper' };
    }
    return { ok: true };
  }
  stopInputHelper();
  return { ok: true };
});

ipcMain.on('control:inject', (_ev, evt) => {
  if (!remoteControlActive || !evt || typeof evt !== 'object') return;
  if (evt.t === 'move') {
    sendHelperLine(`M|${clamp01(evt.x).toFixed(4)}|${clamp01(evt.y).toFixed(4)}`);
  } else if (evt.t === 'down' || evt.t === 'up') {
    const tag = evt.t === 'down' ? 'D' : 'U';
    const b = evt.b === 'right' ? 'R' : evt.b === 'middle' ? 'M' : 'L';
    sendHelperLine(`${tag}|${b}|${clamp01(evt.x).toFixed(4)}|${clamp01(evt.y).toFixed(4)}`);
  } else if (evt.t === 'wheel') {
    const d = Math.max(-1200, Math.min(1200, Math.round(Number(evt.d) || 0)));
    if (d !== 0) sendHelperLine(`W|${d}`);
  } else if (evt.t === 'key') {
    const vk = keyToVk(evt.k);
    if (vk !== null) {
      sendHelperLine(`K|${vk}|${evt.down ? '0' : '1'}`);
    }
  }
});

async function createWindow() {
  const store = readStore();
  const serverOpts = {
    autoOpenBrowser: false,
    lanShareToken: store.lanShareToken,
    slotTokens: store.slotTokens,
    onLanShareTokenChange: (newTok) => {
      const s = readStore();
      s.lanShareToken = newTok;
      writeStore(s);
    },
    onSlotTokenChange: (slotId, newTok) => {
      const s = readStore();
      if (!Array.isArray(s.slotTokens)) s.slotTokens = [];
      s.slotTokens[slotId - 1] = newTok;
      writeStore(s);
    },
  };
  mirrorServer = createMirrorServer(serverOpts);

  let url;
  try {
    const started = await mirrorServer.start();
    url = started.url;
  } catch {
    mirrorServer = createMirrorServer({ ...serverOpts, port: 0 });
    const started = await mirrorServer.start();
    url = started.url;
  }

  mainWindow = new BrowserWindow({
    width: 1320,
    height: 840,
    minWidth: 960,
    minHeight: 640,
    title: 'Biomechasoft',
    icon: path.join(__dirname, 'build', 'icon.ico'),
    backgroundColor: '#14161b',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
    },
  });

  mainWindow.webContents.setWindowOpenHandler(({ url: target }) => {
    if (target.startsWith('http://127.0.0.1') || target.startsWith('http://localhost')) {
      return { action: 'allow' };
    }
    shell.openExternal(target).catch(() => {});
    return { action: 'deny' };
  });

  mainWindow.webContents.on('will-navigate', (event, target) => {
    if (!target.startsWith('http://127.0.0.1') && !target.startsWith('http://localhost')) {
      event.preventDefault();
    }
  });

  await mainWindow.loadURL(url);

  // Panic hotkey to revoke remote control immediately at any time
  try {
    globalShortcut.register('CommandOrControl+Alt+Shift+Q', () => {
      if (remoteControlActive) {
        stopInputHelper();
        mainWindow?.webContents?.send('control:revoked', 'Panic hotkey pressed (Ctrl+Alt+Shift+Q)');
      }
    });
  } catch {}

  mainWindow.on('closed', () => {
    stopInputHelper();
    mainWindow = null;
  });
}

app.whenReady().then(createWindow);

app.on('window-all-closed', async () => {
  stopInputHelper();
  globalShortcut.unregisterAll();
  if (mirrorServer) {
    await mirrorServer.stop();
    mirrorServer = null;
  }
  app.quit();
});

app.on('before-quit', async () => {
  stopInputHelper();
  globalShortcut.unregisterAll();
  if (mirrorServer) {
    await mirrorServer.stop();
    mirrorServer = null;
  }
});
