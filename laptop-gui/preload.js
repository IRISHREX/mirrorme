const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('biomechasoftDesktop', {
  isElectron: true,
  getSources: () => ipcRenderer.invoke('desktop:getSources'),
  getIdentity: () => ipcRenderer.invoke('identity:get'),
  renameIdentity: (name) => ipcRenderer.invoke('identity:rename', name),
  savePeer: (peer) => ipcRenderer.invoke('peers:save', peer),
  removePeer: (deviceId) => ipcRenderer.invoke('peers:remove', deviceId),
  getTrust: () => ipcRenderer.invoke('trust:get'),
  grantTrustedController: (entry) => ipcRenderer.invoke('trust:grantController', entry),
  revokeTrustedController: (peerId) => ipcRenderer.invoke('trust:revokeController', peerId),
  removeTrustedController: (peerId) => ipcRenderer.invoke('trust:removeController', peerId),
  saveTrustedHost: (entry) => ipcRenderer.invoke('trust:saveHost', entry),
  focusWindow: () => ipcRenderer.invoke('window:focus'),
  readClipboard: () => ipcRenderer.invoke('clipboard:readText'),
  writeClipboard: (text) => ipcRenderer.invoke('clipboard:writeText', String(text || '')),
  setControlActive: (active) => ipcRenderer.invoke('control:setActive', Boolean(active)),
  injectInput: (evt) => ipcRenderer.send('control:inject', evt),
  onControlRevoked: (cb) => {
    ipcRenderer.removeAllListeners('control:revoked');
    ipcRenderer.on('control:revoked', (_ev, reason) => cb(reason));
  },
});
