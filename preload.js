const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('neko', {
  setIgnore: ignore => ipcRenderer.send('set-ignore', ignore),
  getPos: () => ipcRenderer.invoke('get-pos'),
  moveTo: (x, y) => ipcRenderer.send('move-to', [x, y]),
  moveEnd: () => ipcRenderer.send('move-end'),
  menu: () => ipcRenderer.send('menu'),
  mask: poseId => ipcRenderer.invoke('mask', poseId),
  poses: () => ipcRenderer.invoke('poses'),
  lines: () => ipcRenderer.invoke('lines'),
  on: (ch, fn) => ipcRenderer.on(ch, (e, d) => fn(d)),
})
