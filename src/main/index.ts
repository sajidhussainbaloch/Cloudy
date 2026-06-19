import { app, BrowserWindow, ipcMain } from 'electron';
import path from 'path';
import fs from 'fs';
import { startProxy, stopProxy, getConfig, updateConfig } from './proxy';
import { detectClaude, getClaudeVersion } from './claude';
import { ensureSession, stopActiveSession, getActiveSession } from './session';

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
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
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

  return mainWindow!
}

function setupIPC() {
  ipcMain.handle('proxy:status', () => getConfig());
  ipcMain.handle('proxy:update', (_e, c) => updateConfig(c));
  ipcMain.handle('app:version', () => app.getVersion());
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

  // Session DB
  const { createSession, listSessions, deleteSession, getSessionMessages } = require('./db');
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

  // Supabase — auto-configured from .env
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
}

function setupStreamingIPC() {
  const { saveMessage, createSession, updateSession } = require('./db');
  const { syncMessageToCloud, syncSessionToCloud, initSupabase, isLoggedIn } = require('./supabase');

  // Initialize supabase from stored config
  initSupabase().catch(() => {});

  ipcMain.on('chat:send-stream', async (event, data: {
    requestId: string; message: string; cwd?: string; sessionId?: string;
  }) => {
    const { requestId, message, cwd, sessionId } = data;
    const win = BrowserWindow.fromWebContents(event.sender);
    if (!win) return;

    const send = (chunk: Record<string, unknown>) => {
      if (!win.isDestroyed()) {
        win.webContents.send('chat:stream-event', { requestId, ...chunk });
      }
    };

    // Auto-create session if not exists
    let activeSessionId = sessionId;
    if (!activeSessionId) {
      activeSessionId = `session_${Date.now().toString(36)}`;
      await createSession({
        id: activeSessionId, title: message.slice(0, 100),
        created_at: Date.now(), updated_at: Date.now(),
        model_id: 'deepseek-chat', provider_id: 'deepseek', working_dir: cwd || '',
      });
      send({ type: 'session_created', sessionId: activeSessionId });
    }

    // Save user message
    const userMsgId = `msg_${Date.now().toString(36)}_u`;
    await saveMessage({
      id: userMsgId, session_id: activeSessionId, role: 'user',
      content: JSON.stringify([{ type: 'text', text: message }]),
      timestamp: Date.now(), sequence: Date.now(),
    });

    let currentToolCmd = '';
    let fullResponse = '';

    try {
      const session = await ensureSession(cwd || process.cwd());
      await session.send(requestId, message, {
        onText(text) {
          fullResponse += text;
          send({ type: 'text_delta', text });
        },
        onToolStart(name, id) {
          currentToolCmd = '';
          send({ type: 'tool_start', toolName: name, toolId: id });
        },
        onToolProgress(data) {
          try {
            const parsed = JSON.parse(data);
            if (parsed.done) {
              send({ type: 'tool_done', toolId: parsed.id, toolOutput: parsed.output || '', toolError: parsed.error || false });
            } else {
              currentToolCmd += data;
              try {
                const cmd = JSON.parse(currentToolCmd);
                const display = cmd.command || cmd.file_path || cmd.path || cmd.query || '';
                send({ type: 'tool_delta', toolInput: display.slice(0, 200) });
              } catch { /* partial JSON, skip */ }
            }
          } catch { /* non-JSON data, skip */ }
        },
        onComplete(result) {
          // Save assistant response
          const assistantContent = JSON.stringify(
            fullResponse ? [{ type: 'text', text: fullResponse }] : []
          );
          saveMessage({
            id: `msg_${Date.now().toString(36)}_a`,
            session_id: activeSessionId,
            role: 'assistant',
            content: assistantContent,
            timestamp: Date.now(),
            sequence: Date.now(),
          }).catch(() => {});

          // Update session
          updateSession(activeSessionId, {
            updated_at: Date.now(),
            title: message.slice(0, 100),
          }).catch(() => {});

          // Cloud sync
          isLoggedIn().then((loggedIn: boolean) => {
            if (loggedIn) {
              syncSessionToCloud({
                id: activeSessionId, title: message.slice(0, 100),
                created_at: Date.now(), updated_at: Date.now(),
                model_id: 'deepseek-chat', provider_id: 'deepseek', message_count: 1,
              }).catch(() => {});
              syncMessageToCloud({
                id: `msg_${Date.now().toString(36)}_a`,
                session_id: activeSessionId, role: 'assistant',
                content: JSON.stringify(fullResponse ? [{ type: 'text', text: fullResponse }] : []),
                timestamp: Date.now(), sequence: Date.now(),
              }).catch(() => {});
            }
          }).catch(() => {});

          send({
            type: 'complete',
            result: result.result,
            success: result.success,
            error: result.error,
            sessionId: result.sessionId || activeSessionId,
            durationMs: result.durationMs,
            numTurns: result.numTurns,
            costUsd: result.costUsd,
          });
        },
        onError(error) { send({ type: 'error', error }); },
      });
    } catch (err) {
      send({ type: 'error', error: String(err) });
    }
  });

  ipcMain.handle('session:change-dir', async (_event, dir: string) => {
    const session = getActiveSession();
    if (session) await session.restart();
    return true;
  });
}

app.whenReady().then(async () => {
  setupIPC();
  setupStreamingIPC();

  const env = readEnvFromFile();
  if (env.DEEPSEEK_API_KEY) process.env.DEEPSEEK_API_KEY = env.DEEPSEEK_API_KEY;

  try {
    await startProxy({ debug: isDev });
    console.log('[main] Proxy started on http://127.0.0.1:3456');
  } catch (err) {
    console.error('[main] Failed to start proxy:', err);
  }

  // Start persistent Claude session eagerly
  try {
    await ensureSession();
    console.log('[main] Claude session ready');
  } catch (err) {
    console.error('[main] Failed to start Claude session:', err);
  }

  createWindow();
});

app.on('before-quit', async () => {
  await stopActiveSession();
  await stopProxy();
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0) createWindow();
});
