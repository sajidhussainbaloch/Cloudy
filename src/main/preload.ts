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

export type TerminalDataHandler = (event: { type: string; data?: string; code?: number; error?: string; cwd?: string }) => void;

const terminalHandlers = new Map<string, (...args: unknown[]) => void>();
const syncHandlers = new Map<string, (...args: unknown[]) => void>();
const mcpHandlers = new Map<string, (...args: unknown[]) => void>();

contextBridge.exposeInMainWorld('cloudyAPI', {
  // ── Terminal (PTY) ────────────────────────
  spawnTerminal: (params?: { cwd?: string; providerId?: string; modelName?: string; cols?: number; rows?: number }): Promise<boolean> =>
    ipcRenderer.invoke('terminal:spawn', params || {}),

  writeToTerminal: (data: string): Promise<boolean> =>
    ipcRenderer.invoke('terminal:write', data),

  resizeTerminal: (cols: number, rows: number): Promise<boolean> =>
    ipcRenderer.invoke('terminal:resize', cols, rows),

  killTerminal: (): Promise<boolean> =>
    ipcRenderer.invoke('terminal:kill'),

  restartTerminal: (params?: { cwd?: string; providerId?: string; modelName?: string; cols?: number; rows?: number }): Promise<boolean> =>
    ipcRenderer.invoke('terminal:restart', params || {}),

  getTerminalStatus: (): Promise<boolean> =>
    ipcRenderer.invoke('terminal:status'),

  onTerminalData: (callback: TerminalDataHandler): void => {
    const handler = (_event: unknown, data: unknown) => callback(data as Parameters<TerminalDataHandler>[0]);
    ipcRenderer.on('terminal:data', handler as (...args: unknown[]) => void);
    terminalHandlers.set('data', handler as (...args: unknown[]) => void);
  },

  removeTerminalListener: (): void => {
    const handler = terminalHandlers.get('data');
    if (handler) {
      ipcRenderer.removeListener('terminal:data', handler);
      terminalHandlers.delete('data');
    }
  },

  // ── Sync ──────────────────────────────────
  listClaudeSessions: (cwd: string): Promise<any[]> =>
    ipcRenderer.invoke('sync:list-claude-sessions', cwd),

  watchClaudeSessions: (cwd: string): Promise<boolean> =>
    ipcRenderer.invoke('sync:watch', cwd),

  unwatchClaudeSessions: (cwd: string): Promise<boolean> =>
    ipcRenderer.invoke('sync:unwatch', cwd),

  onSessionsUpdated: (callback: (sessions: any[]) => void): void => {
    const handler = (_event: unknown, sessions: unknown) => callback(sessions as any[]);
    ipcRenderer.on('sync:sessions-updated', handler as (...args: unknown[]) => void);
    syncHandlers.set('sync', handler as (...args: unknown[]) => void);
  },

  removeSessionsListener: (): void => {
    const handler = syncHandlers.get('sync');
    if (handler) {
      ipcRenderer.removeListener('sync:sessions-updated', handler);
      syncHandlers.delete('sync');
    }
  },

  // ── Directory ─────────────────────────────
  pickDirectory: (): Promise<string | null> =>
    ipcRenderer.invoke('dialog:pick-directory'),

  getClaudeStatus: (): Promise<ClaudeStatus> =>
    ipcRenderer.invoke('claude:status'),

  // ── Window ────────────────────────────────
  minimizeWindow: () => ipcRenderer.send('window:minimize'),
  maximizeWindow: () => ipcRenderer.send('window:maximize'),
  closeWindow: () => ipcRenderer.send('window:close'),

  getAppVersion: () => ipcRenderer.invoke('app:version'),
  getHomeDir: () => ipcRenderer.invoke('app:home-dir'),
  checkDirExists: (dirPath: string) => ipcRenderer.invoke('app:check-dir', dirPath),
  getProxyStatus: () => ipcRenderer.invoke('proxy:status'),
  updateProxy: (config: unknown) => ipcRenderer.invoke('proxy:update', config),

  // ── Sessions ──────────────────────────────
  listSessions: (): Promise<any[]> => ipcRenderer.invoke('sessions:list'),
  getSessionMessages: (sessionId: string): Promise<any[]> => ipcRenderer.invoke('sessions:get-messages', sessionId),
  deleteSession: (sessionId: string): Promise<boolean> => ipcRenderer.invoke('sessions:delete', sessionId),
  saveSession: (data: { id: string; title: string; cwd: string; modelId?: string; providerId?: string }): Promise<boolean> =>
    ipcRenderer.invoke('sessions:save', data),
  updateSession: (data: { id: string; title?: string }): Promise<boolean> =>
    ipcRenderer.invoke('sessions:update', data),

  // ── Providers ─────────────────────────────
  saveProvider: (data: { name: string; baseUrl: string; apiKey: string; models: Array<{ name: string; supportsVision?: boolean; contextWindow?: number }> }) =>
    ipcRenderer.invoke('providers:save', data),
  listProviders: (): Promise<Array<{ id: string; name: string; base_url: string; created_at: number }>> =>
    ipcRenderer.invoke('providers:list'),
  deleteProvider: (id: string): Promise<boolean> =>
    ipcRenderer.invoke('providers:delete', id),
  getProviderModels: (providerId: string): Promise<Array<{ id: string; provider_id: string; name: string; supports_vision: number; context_window: number }>> =>
    ipcRenderer.invoke('providers:get-models', providerId),
  getAllModels: (): Promise<Array<{ id: string; provider_id: string; name: string; supports_vision: number; context_window: number; provider_name: string }>> =>
    ipcRenderer.invoke('providers:get-all-models'),
  activateProvider: (data: { providerId: string; modelName: string; cwd?: string }): Promise<{ success: boolean; provider?: string; model?: string; error?: string }> =>
    ipcRenderer.invoke('providers:activate', data),

  listRemoteModels: (data: { baseUrl: string; apiKey: string }): Promise<string[]> =>
    ipcRenderer.invoke('providers:list-remote-models', data),

  updateModelStatus: (data: { providerId: string; modelName: string; status: string }): Promise<boolean> =>
    ipcRenderer.invoke('providers:update-model-status', data),

  getModelStatuses: (providerId: string): Promise<Record<string, string>> =>
    ipcRenderer.invoke('providers:get-model-statuses', providerId),

  // ── Supabase ──────────────────────────────
  supabaseSignUp: (email: string, password: string): Promise<any> => ipcRenderer.invoke('supabase:signup', { email, password }),
  supabaseLogin: (email: string, password: string): Promise<any> => ipcRenderer.invoke('supabase:login', { email, password }),
  supabaseLogout: (): Promise<boolean> => ipcRenderer.invoke('supabase:logout'),
  supabaseStatus: (): Promise<{ configured: boolean; loggedIn: boolean }> => ipcRenderer.invoke('supabase:status'),

  // ── MCP (Browser tools) ────────────────────
  mcpSetSelectedElement: (info: unknown): void => {
    ipcRenderer.invoke('mcp:set-selected-element', info);
  },

  mcpSetVisionCapability: (vision: boolean): Promise<boolean> =>
    ipcRenderer.invoke('mcp:set-vision-capability', vision),

  ensureMcpConfig: (cwd: string): Promise<boolean> =>
    ipcRenderer.invoke('mcp:ensure-config', cwd),

  mcpExecResult: (id: string, result: unknown, error: string | null): void => {
    ipcRenderer.invoke('mcp:exec-result', { id, result, error });
  },

  mcpScreenshotResult: (id: string, data: string | null, error: string | null): void => {
    ipcRenderer.invoke('mcp:screenshot-result', { id, data, error });
  },

  onMcpExecuteJs: (callback: (data: { id: string; code: string }) => void): void => {
    const handler = (_event: unknown, data: unknown) => callback(data as { id: string; code: string });
    ipcRenderer.on('mcp:execute-js', handler as (...args: unknown[]) => void);
    mcpHandlers.set('mcp:execute-js', handler as (...args: unknown[]) => void);
  },

  removeMcpExecuteJsListener: (): void => {
    const handler = mcpHandlers.get('mcp:execute-js');
    if (handler) {
      ipcRenderer.removeListener('mcp:execute-js', handler);
      mcpHandlers.delete('mcp:execute-js');
    }
  },

  onMcpCaptureScreenshot: (callback: (data: { id: string }) => void): void => {
    const handler = (_event: unknown, data: unknown) => callback(data as { id: string });
    ipcRenderer.on('mcp:capture-screenshot', handler as (...args: unknown[]) => void);
    mcpHandlers.set('mcp:capture-screenshot', handler as (...args: unknown[]) => void);
  },

  removeMcpCaptureScreenshotListener: (): void => {
    const handler = mcpHandlers.get('mcp:capture-screenshot');
    if (handler) {
      ipcRenderer.removeListener('mcp:capture-screenshot', handler);
      mcpHandlers.delete('mcp:capture-screenshot');
    }
  },

  platform: process.platform,

  // ── Browser external window ────────────────
  browserOpen: () => ipcRenderer.invoke('browser:open'),
  browserClose: () => ipcRenderer.invoke('browser:close'),
  browserIsOpen: () => ipcRenderer.invoke('browser:is-open'),

  // ── KV store ──────────────────────────────
  saveSetting: (key: string, value: string): Promise<void> => ipcRenderer.invoke('kv:save', { key, value }),
  getSetting: (key: string): Promise<string | null> => ipcRenderer.invoke('kv:get', key),
});
