const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('biomechasoftDesktop', {
  isElectron: true,
  getSources: () => ipcRenderer.invoke('desktop:getSources'),
  getIdentity: () => ipcRenderer.invoke('identity:get'),
  renameIdentity: (name) => ipcRenderer.invoke('identity:rename', name),
  savePeer: (peer) => ipcRenderer.invoke('peers:save', peer),
  removePeer: (deviceId) => ipcRenderer.invoke('peers:remove', deviceId),
  focusWindow: () => ipcRenderer.invoke('window:focus'),
  setControlActive: (active) => ipcRenderer.invoke('control:setActive', Boolean(active)),
  injectInput: (evt) => ipcRenderer.send('control:inject', evt),
  onControlRevoked: (cb) => {
    ipcRenderer.removeAllListeners('control:revoked');
    ipcRenderer.on('control:revoked', (_ev, reason) => cb(reason));
  },
});
