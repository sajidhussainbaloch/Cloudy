import { contextBridge, ipcRenderer } from 'electron';

contextBridge.exposeInMainWorld('browserAPI', {
  onExecuteJs: (callback: (data: { id: string; code: string }) => void) => {
    const handler = (_event: unknown, data: unknown) => callback(data as { id: string; code: string });
    ipcRenderer.on('mcp:execute-js', handler as (...args: unknown[]) => void);
  },

  execResult: (id: string, result: unknown, error: string | null) => {
    ipcRenderer.invoke('mcp:exec-result', { id, result, error });
  },

  onCaptureScreenshot: (callback: (data: { id: string }) => void) => {
    const handler = (_event: unknown, data: unknown) => callback(data as { id: string });
    ipcRenderer.on('mcp:capture-screenshot', handler as (...args: unknown[]) => void);
  },

  screenshotResult: (id: string, data: string | null, error: string | null) => {
    ipcRenderer.invoke('mcp:screenshot-result', { id, data, error });
  },

  elementSelected: (info: unknown) => {
    ipcRenderer.invoke('mcp:set-selected-element', info);
  },

  writeToTerminal: (data: string): Promise<boolean> =>
    ipcRenderer.invoke('terminal:write', data),
});
