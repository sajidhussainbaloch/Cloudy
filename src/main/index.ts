import { app, BrowserWindow, ipcMain } from 'electron';
import path from 'path';
import fs from 'fs';
import { startProxy, stopProxy, getConfig, updateConfig } from './proxy';
import { detectClaude, getClaudeVersion } from './claude';
import { spawnTerminal, writeToTerminal, resizeTerminal, killTerminal, restartTerminal, setTerminalWindow, isTerminalActive } from './terminal';
import { startMcpServer, stopMcpServer, setupMcpIpc, setModelVisionCapability } from './mcp/McpServer';
import { ensureMcpConfig } from './mcp/mcpConfig';
import { openBrowserWindow, closeBrowserWindow, isBrowserOpen } from './browser/browser';
import type { SyncedSession } from './sync';

function readEnvFromFile(): Record<string, string> {
  const envPaths = [
    path.resolve(__dirname, '..', '..', '.env'),
    path.resolve(process.cwd(), '.env'),
  ];
  for (const envPath of envPaths) {
    try {
      if (fs.existsSync(envPath)) {
        const content = fs.readFileSync(envPath, 'utf-8');
        const result: Record<string, string> = {};
        for (const line of content.split('\n')) {
          const match = line.trim().match(/^(\w+)=(.+)$/);
          if (match) result[match[1]] = match[2].trim();
        }
        return result;
      }
    } catch { /* skip */ }
  }
  return {};
}

const isDev = process.env.NODE_ENV === 'development';
let mainWindow: BrowserWindow | null = null;

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1400,
    height: 900,
    minWidth: 900,
    minHeight: 600,
    title: 'Cloudy',
    icon: path.join(__dirname, '../../resources/icon.ico'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      backgroundThrottling: false,
      webviewTag: true,
    },
    show: false,
    backgroundColor: '#0d1117',
    titleBarStyle: 'hiddenInset',
    frame: false,
  });
  mainWindow!.once('ready-to-show', () => mainWindow?.show());
  if (isDev) {
    mainWindow!.loadURL('http://localhost:5173');
    mainWindow!.webContents.openDevTools({ mode: 'detach' });
  } else {
    mainWindow!.loadFile(path.join(__dirname, '../renderer/index.html'));
  }

  setTerminalWindow(mainWindow!);
  return mainWindow!;
}

function setupIPC() {
  ipcMain.handle('proxy:status', () => getConfig());
  ipcMain.handle('proxy:update', (_e, c) => updateConfig(c));
  ipcMain.handle('app:version', () => app.getVersion());
  ipcMain.handle('app:home-dir', () => require('os').homedir());
  ipcMain.handle('app:check-dir', (_e, dirPath: string) => {
    try { return fs.existsSync(dirPath); } catch { return false; }
  });
  ipcMain.handle('claude:status', () => {
    const pth = detectClaude();
    return { installed: !!pth, path: pth, version: getClaudeVersion() };
  });

  ipcMain.handle('dialog:pick-directory', async () => {
    const { dialog } = require('electron');
    const result = await dialog.showOpenDialog({
      properties: ['openDirectory'],
      title: 'Choose project directory',
    });
    return result.canceled ? null : result.filePaths[0];
  });

  // Window controls
  ipcMain.on('window:minimize', () => mainWindow?.minimize());
  ipcMain.on('window:maximize', () => {
    if (mainWindow?.isMaximized()) mainWindow.unmaximize();
    else mainWindow?.maximize();
  });
  ipcMain.on('window:close', () => mainWindow?.close());

  // ── Terminal IPC ──────────────────────────
  ipcMain.handle('terminal:spawn', async (_e, params: { cwd?: string; providerId?: string; modelName?: string; cols?: number; rows?: number }) => {
    return await spawnTerminal(params);
  });

  ipcMain.handle('terminal:write', async (_e, data: string) => {
    writeToTerminal(data);
    return true;
  });

  ipcMain.handle('terminal:resize', async (_e, cols: number, rows: number) => {
    resizeTerminal(cols, rows);
    return true;
  });

  ipcMain.handle('terminal:kill', async () => {
    await killTerminal();
    return true;
  });

  ipcMain.handle('terminal:restart', async (_e, params?: { cwd?: string; providerId?: string; modelName?: string; cols?: number; rows?: number }) => {
    return await restartTerminal(params);
  });

  ipcMain.handle('terminal:status', async () => {
    return isTerminalActive();
  });

  // ── Session DB ────────────────────────────
  const { createSession, listSessions, deleteSession, getSessionMessages, updateSession } = require('./db');

  ipcMain.handle('sessions:list', async () => {
    return await listSessions();
  });
  ipcMain.handle('sessions:get-messages', async (_e, sessionId: string) => {
    return await getSessionMessages(sessionId);
  });
  ipcMain.handle('sessions:delete', async (_e, sessionId: string) => {
    await deleteSession(sessionId);
    return true;
  });
  ipcMain.handle('sessions:save', async (_e, data: { id: string; title: string; cwd: string; modelId?: string; providerId?: string }) => {
    await createSession({
      id: data.id,
      title: data.title,
      created_at: Date.now(),
      updated_at: Date.now(),
      model_id: data.modelId || '',
      provider_id: data.providerId || '',
      working_dir: data.cwd || '',
    });
    return true;
  });
  ipcMain.handle('sessions:update', async (_e, data: { id: string; title?: string }) => {
    await updateSession(data.id, {
      updated_at: Date.now(),
      ...(data.title ? { title: data.title } : {}),
    });
    return true;
  });

  // ── Browser window (external) ─────────────
  ipcMain.handle('browser:open', () => {
    openBrowserWindow();
    return true;
  });
  ipcMain.handle('browser:close', () => {
    closeBrowserWindow();
    return true;
  });
  ipcMain.handle('browser:is-open', () => {
    return isBrowserOpen();
  });

  // ── MCP ────────────────────────────────────
  const { setSelectedElement, setModelVisionCapability } = require('./mcp/McpServer');
  ipcMain.handle('mcp:set-selected-element', (_e, info: any) => {
    setSelectedElement(info || null);
  });

  ipcMain.handle('mcp:ensure-config', (_e, cwd: string) => {
    return ensureMcpConfig(cwd);
  });

  ipcMain.handle('mcp:set-vision-capability', (_e, vision: boolean) => {
    setModelVisionCapability(vision);
  });

  // ── Sync: Claude project sessions ─────────
  const { listClaudeSessions, watchClaudeSessions } = require('./sync');
  let sessionWatchers = new Map<string, () => void>();

  ipcMain.handle('sync:list-claude-sessions', async (_e, cwd: string) => {
    return listClaudeSessions(cwd);
  });

  ipcMain.handle('sync:watch', async (_e, cwd: string) => {
    // Stop ALL existing watchers (only one active at a time)
    for (const [, stop] of sessionWatchers) stop();
    sessionWatchers.clear();

    const stop = watchClaudeSessions(cwd, async (sessions: SyncedSession[]) => {
      if (mainWindow && !mainWindow.isDestroyed()) {
        // Sync to our DB — lightweight, messages loaded lazily on resume
        for (const s of sessions) {
          try {
            await createSession({
              id: s.id,
              title: s.title,
              created_at: s.created_at,
              updated_at: s.updated_at,
              model_id: '',
              provider_id: '',
              working_dir: s.cwd,
            });
          } catch {
            try {
              await updateSession(s.id, {
                title: s.title,
                updated_at: s.updated_at,
              });
            } catch { /* ignore */ }
          }
        }

        mainWindow.webContents.send('sync:sessions-updated', sessions);
      }
    });

    sessionWatchers.set(cwd, stop);
    return true;
  });

  ipcMain.handle('sync:unwatch', async (_e, cwd: string) => {
    const stop = sessionWatchers.get(cwd);
    if (stop) {
      stop();
      sessionWatchers.delete(cwd);
    }
    return true;
  });

  // ── Supabase ──────────────────────────────
  const { signUp, supabaseLogin, supabaseLogout, isLoggedIn, isConfigured, initSupabase } = require('./supabase');

  initSupabase().catch(() => {});

  ipcMain.handle('supabase:signup', async (_e, { email, password }: { email: string; password: string }) => {
    return await signUp(email, password);
  });
  ipcMain.handle('supabase:login', async (_e, { email, password }: { email: string; password: string }) => {
    return await supabaseLogin(email, password);
  });
  ipcMain.handle('supabase:logout', async () => {
    await supabaseLogout();
    return true;
  });
  ipcMain.handle('supabase:status', async () => {
    return { configured: isConfigured(), loggedIn: await isLoggedIn() };
  });

  // ── Provider IPC ──────────────────────────
  const { saveProvider, listProviders, deleteProvider, getProvider, saveModels, getModels, getAllModels, updateModelStatus, getModelStatuses } = require('./db');

  ipcMain.handle('providers:save', async (_e, data: { name: string; baseUrl: string; apiKey: string; models: Array<{ name: string; supportsVision?: boolean; contextWindow?: number }> }) => {
    const id = `prov_${Date.now().toString(36)}`;
    await saveProvider({ id, name: data.name, base_url: data.baseUrl, api_key: data.apiKey });
    if (data.models.length > 0) {
      await saveModels(id, data.models);
    }
    return { id, name: data.name };
  });

  ipcMain.handle('providers:list', async () => {
    return await listProviders();
  });

  ipcMain.handle('providers:delete', async (_e, id: string) => {
    await deleteProvider(id);
    return true;
  });

  ipcMain.handle('providers:get-models', async (_e, providerId: string) => {
    return await getModels(providerId);
  });

  ipcMain.handle('providers:get-all-models', async () => {
    return await getAllModels();
  });

  ipcMain.handle('providers:activate', async (_e, data: { providerId: string; modelName: string; cwd?: string }) => {
    console.log(`[main] Activating provider: ${data.providerId} model: ${data.modelName}`);
    const provider = await getProvider(data.providerId);
    if (!provider) {
      console.log(`[main] Provider not found: ${data.providerId}`);
      return { success: false, error: 'Provider not found in database' };
    }

    console.log(`[main] Loaded provider: ${provider.name} | base: ${provider.base_url} | key: ${provider.api_key ? provider.api_key.slice(0, 8) + '...' : 'MISSING'}`);

    updateConfig({
      provider: {
        name: provider.name,
        baseUrl: provider.base_url,
        apiKey: provider.api_key,
        model: data.modelName,
      },
    });

    console.log(`[main] Proxy updated to: ${provider.name}/${data.modelName}`);

    // Detect vision support for MCP screenshot tool and proxy
    try {
      const models = await getModels(data.providerId);
      const model = models.find((m: any) => m.name === data.modelName);
      const supportsVision = model ? !!(model.supports_vision) : false;
      setModelVisionCapability(supportsVision);
      updateConfig({ vision: supportsVision });
      console.log(`[main] MCP + proxy vision capability set to ${supportsVision} for model ${data.modelName}`);
    } catch (err) {
      console.warn('[main] Could not determine vision capability:', err);
      updateConfig({ vision: false });
      setModelVisionCapability(false);
    }

    // TerminalView (renderer) will spawn the terminal — don't duplicate here
    return { success: true, provider: provider.name, model: data.modelName };
  });

  ipcMain.handle('providers:list-remote-models', async (_e, { baseUrl, apiKey }: { baseUrl: string; apiKey: string }) => {
    try {
      const url = baseUrl.replace(/\/+$/, '') + '/models';
      const res = await fetch(url, {
        headers: { 'Authorization': `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
        signal: AbortSignal.timeout(10000),
      });
      if (!res.ok) {
        // Provider doesn't support listing — return empty
        return [];
      }
      const data = await res.json();
      const models = (data.data || data || []).map((m: any) => m.id || m.name || '').filter(Boolean);
      return models;
    } catch {
      return [];
    }
  });

  ipcMain.handle('providers:update-model-status', async (_e, { providerId, modelName, status }: { providerId: string; modelName: string; status: string }) => {
    await updateModelStatus(providerId, modelName, status);
    return true;
  });

  ipcMain.handle('providers:get-model-statuses', async (_e, providerId: string) => {
    return await getModelStatuses(providerId);
  });

  // ── KV store ──────────────────────────────
  const { saveKv, getKv } = require('./db');
  ipcMain.handle('kv:save', async (_e, { key, value }: { key: string; value: string }) => {
    await saveKv(key, value);
  });
  ipcMain.handle('kv:get', async (_e, key: string) => {
    return await getKv(key);
  });

  // ── MCP IPC listeners ──────────────────────
  setupMcpIpc();
}

// Catch node-pty AttachConsole crashes on Windows
process.on('uncaughtException', (err) => {
  if (err?.message?.includes?.('AttachConsole') || err?.stack?.includes?.('conpty_console_list_agent')) {
    console.warn('[main] node-pty AttachConsole error (non-fatal):', err.message);
    return;
  }
  console.error('[main] Uncaught exception:', err);
});

app.whenReady().then(async () => {
  const { initDatabase } = require('./db');
  await initDatabase();
  console.log('[main] Database initialized');

  // Set app icon
  const iconPath = path.join(__dirname, '../../resources/icon_64.png');
  if (fs.existsSync(iconPath)) {
    app.setAppUserModelId('com.cloudy.app');
  }

  setupIPC();

  const env = readEnvFromFile();
  if (env.DEEPSEEK_API_KEY) process.env.DEEPSEEK_API_KEY = env.DEEPSEEK_API_KEY;

  try {
    await startProxy({ debug: true });
    console.log('[main] Proxy started on http://127.0.0.1:3456');
  } catch (err) {
    console.error('[main] Failed to start proxy:', err);
  }

  // Start MCP server for browser tools
  try {
    const { port } = await startMcpServer();
    console.log(`[main] MCP server started on port ${port}`);
  } catch (err) {
    console.error('[main] Failed to start MCP server:', err);
  }

  createWindow();
});

app.on('before-quit', async () => {
  await killTerminal();
  await stopProxy();
  await stopMcpServer();
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0) createWindow();
});
