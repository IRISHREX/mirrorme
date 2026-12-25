const path = require('path');
const { app, BrowserWindow, desktopCapturer, ipcMain, shell } = require('electron');
const { createMirrorServer } = require('./server');

let mainWindow = null;
let mirrorServer = null;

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

// Expose screen/window list safely to renderer for GUI-to-GUI view-only screen sharing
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

async function createWindow() {
  mirrorServer = createMirrorServer({ autoOpenBrowser: false });

  let url;
  try {
    const started = await mirrorServer.start();
    url = started.url;
  } catch {
    mirrorServer = createMirrorServer({ port: 0, autoOpenBrowser: false });
    const started = await mirrorServer.start();
    url = started.url;
  }

  mainWindow = new BrowserWindow({
    width: 1280,
    height: 820,
    minWidth: 960,
    minHeight: 640,
    title: 'Biomechasoft',
    icon: path.join(__dirname, 'build', 'icon.ico'),
    backgroundColor: '#070a12',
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
