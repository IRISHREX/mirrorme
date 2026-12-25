const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('biomechasoftDesktop', {
  isElectron: true,
  getSources: () => ipcRenderer.invoke('desktop:getSources'),
});
