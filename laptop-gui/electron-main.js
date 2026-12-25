const { app, BrowserWindow, shell } = require('electron');
const { createMirrorServer } = require('./server');

let mainWindow = null;
let mirrorServer = null;

// Prevent multiple instances from fighting over the same port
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

async function createWindow() {
  mirrorServer = createMirrorServer({ autoOpenBrowser: false });

  let url;
  try {
    const started = await mirrorServer.start();
    url = started.url;
  } catch (err) {
    // Fallback to an ephemeral port if 4789 is already in use
    mirrorServer = createMirrorServer({ port: 0, autoOpenBrowser: false });
    const started = await mirrorServer.start();
    url = started.url;
  }

  mainWindow = new BrowserWindow({
    width: 1220,
    height: 800,
    minWidth: 920,
    minHeight: 620,
    title: 'Phone Mirror — Local Wi-Fi Only',
    backgroundColor: '#0b0f17',
    autoHideMenuBar: true,
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
    },
  });

  // Never allow navigating away from the local GUI inside Electron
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

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

app.whenReady().then(createWindow);

app.on('window-all-closed', async () => {
  if (mirrorServer) {
    await mirrorServer.stop();
    mirrorServer = null;
  }
  app.quit();
});

app.on('before-quit', async () => {
  if (mirrorServer) {
    await mirrorServer.stop();
    mirrorServer = null;
  }
});
