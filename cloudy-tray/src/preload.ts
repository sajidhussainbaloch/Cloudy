import { contextBridge, ipcRenderer } from 'electron';

contextBridge.exposeInMainWorld('cloudyTray', {
  getConfig: () => ipcRenderer.invoke('get-config'),
  updateConfig: (cfg: any) => ipcRenderer.invoke('update-config', cfg),
  getProviders: () => ipcRenderer.invoke('get-providers'),
  getProxyStatus: () => ipcRenderer.invoke('get-proxy-status'),
  setEnvVars: (enabled: boolean) => ipcRenderer.invoke('set-env-vars', enabled),
  restartProxy: () => ipcRenderer.invoke('restart-proxy'),
  getRequestCount: () => ipcRenderer.invoke('get-request-count'),
  minimizeWindow: () => ipcRenderer.invoke('minimize-window'),
  closeWindow: () => ipcRenderer.invoke('close-window'),
  onConfigChanged: (cb: (cfg: any) => void) => {
    ipcRenderer.on('config-changed', (_event, cfg) => cb(cfg));
  },
  onProxyStatus: (cb: (status: any) => void) => {
    ipcRenderer.on('proxy-status', (_event, status) => cb(status));
  },
  listRemoteModels: (params: { baseUrl: string; apiKey: string }) => ipcRenderer.invoke('list-remote-models', params),
  testConnection: (params: { baseUrl: string; apiKey: string; model: string }) => ipcRenderer.invoke('test-connection', params),
});
