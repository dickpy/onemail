import { contextBridge, ipcRenderer } from 'electron'

contextBridge.exposeInMainWorld('notch', {
  open: (id: string) => ipcRenderer.invoke('notch:open', id),
  markRead: (id: string) => ipcRenderer.invoke('notch:read', id),
  dismiss: () => ipcRenderer.invoke('notch:dismiss'),
  onData: (callback: (data: unknown) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, data: unknown) => callback(data)
    ipcRenderer.on('notch:data', listener)
    return () => ipcRenderer.removeListener('notch:data', listener)
  }
})
