const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('electronAPI', {
  loadData: () => ipcRenderer.invoke('load-data'),
  saveData: (data) => ipcRenderer.invoke('save-data', data),
  expandPanel: () => ipcRenderer.invoke('expand-panel'),
  collapsePanel: () => ipcRenderer.invoke('collapse-panel'),
  // Window drag via JS (replaces -webkit-app-region)
  startDrag: (screenX, screenY) => ipcRenderer.send('start-drag', screenX, screenY),
  moveDrag: (screenX, screenY) => ipcRenderer.send('move-drag', screenX, screenY),
  resizeWindow: (w, h) => ipcRenderer.send('resize-window', w, h),
});
