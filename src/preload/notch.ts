import { contextBridge, ipcRenderer } from 'electron'

contextBridge.exposeInMainWorld('notch', {
  act: (id: string, action:string) => ipcRenderer.invoke('notch:act',id,action),
  dismiss: () => ipcRenderer.invoke('notch:dismiss'),
  onData: (callback: (data: unknown) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, data: unknown) => callback(data)
    ipcRenderer.on('notch:data', listener)
    return () => ipcRenderer.removeListener('notch:data', listener)
  }
})
