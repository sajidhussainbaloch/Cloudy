import { contextBridge, ipcRenderer } from 'electron';

export interface ClaudeStatus {
  installed: boolean;
  path: string | null;
  version: string | null;
}

export interface ClaudeResult {
  success: boolean;
  result?: string;
  error?: string;
  sessionId?: string;
  durationMs?: number;
  numTurns?: number;
  costUsd?: number;
}

export type StreamEventHandler = (event: {
  requestId: string;
  type: string;
  text?: string;
  toolName?: string;
  toolId?: string;
  toolInput?: string;
  result?: string;
  success?: boolean;
  error?: string;
  sessionId?: string;
  durationMs?: number;
  numTurns?: number;
  costUsd?: number;
}) => void;

const streamHandlers = new Map<string, (...args: unknown[]) => void>();

contextBridge.exposeInMainWorld('cloudyAPI', {
  sendMessage: (message: string): Promise<ClaudeResult> =>
    ipcRenderer.invoke('chat:send-one-shot', { message }),

  sendMessageStream: (requestId: string, message: string, cwd?: string, sessionId?: string): void => {
    ipcRenderer.send('chat:send-stream', { requestId, message, cwd, sessionId });
  },

  pickDirectory: (): Promise<string | null> =>
    ipcRenderer.invoke('dialog:pick-directory'),

  onStreamEvent: (callback: StreamEventHandler): void => {
    const handler = (_event: unknown, data: StreamEventHandler extends (e: infer E) => void ? E : never) => callback(data as Parameters<StreamEventHandler>[0]);
    ipcRenderer.on('chat:stream-event', handler as (...args: unknown[]) => void);
    streamHandlers.set('stream', handler as (...args: unknown[]) => void);
  },

  removeStreamListener: (): void => {
    const handler = streamHandlers.get('stream');
    if (handler) {
      ipcRenderer.removeListener('chat:stream-event', handler);
      streamHandlers.delete('stream');
    }
  },

  getClaudeStatus: (): Promise<ClaudeStatus> =>
    ipcRenderer.invoke('claude:status'),

  minimizeWindow: () => ipcRenderer.send('window:minimize'),
  maximizeWindow: () => ipcRenderer.send('window:maximize'),
  closeWindow: () => ipcRenderer.send('window:close'),

  getAppVersion: () => ipcRenderer.invoke('app:version'),
  getProxyStatus: () => ipcRenderer.invoke('proxy:status'),
  updateProxy: (config: unknown) => ipcRenderer.invoke('proxy:update', config),

  // Sessions
  listSessions: (): Promise<any[]> => ipcRenderer.invoke('sessions:list'),
  getSessionMessages: (sessionId: string): Promise<any[]> => ipcRenderer.invoke('sessions:get-messages', sessionId),
  deleteSession: (sessionId: string): Promise<boolean> => ipcRenderer.invoke('sessions:delete', sessionId),

  // Supabase
  supabaseSignUp: (email: string, password: string): Promise<any> => ipcRenderer.invoke('supabase:signup', { email, password }),
  supabaseLogin: (email: string, password: string): Promise<any> => ipcRenderer.invoke('supabase:login', { email, password }),
  supabaseLogout: (): Promise<boolean> => ipcRenderer.invoke('supabase:logout'),
  supabaseStatus: (): Promise<{ configured: boolean; loggedIn: boolean }> => ipcRenderer.invoke('supabase:status'),

  platform: process.platform,
});
