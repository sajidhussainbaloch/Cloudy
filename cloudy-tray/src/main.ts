import { app, Tray, Menu, BrowserWindow, ipcMain, nativeImage, Notification } from 'electron';
import * as path from 'path';
import * as fs from 'fs';
import { execSync } from 'child_process';
import { startProxy, stopProxy, updateConfig, getConfig, isRunning, getRequestCount } from './proxy-server';
import { loadConfig, saveConfig } from './config-store';
import type { AppConfig } from './config-store';
import { PROVIDER_PRESETS } from './provider-presets';

let tray: Tray | null = null;
let configWindow: BrowserWindow | null = null;
let appConfig: AppConfig;

function getAssetPath(filename: string): string {
  const devPath = path.join(__dirname, '..', 'assets', filename);
  const prodPath = path.join(process.resourcesPath || '', 'assets', filename);
  return fs.existsSync(devPath) ? devPath : prodPath;
}

function createTrayIcon(): Electron.NativeImage {
  const iconPath = getAssetPath('tray-icon.png');
  if (fs.existsSync(iconPath)) {
    const img = nativeImage.createFromPath(iconPath);
    if (!img.isEmpty()) return img;
  }
  const size = 32;
  const buf = Buffer.alloc(size * size * 4, 0);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const cx = size / 2, cy = size / 2;
      const dx = x - cx + 0.5, dy = y - cy + 0.5;
      const r = Math.sqrt(dx * dx + dy * dy) / (size / 2);
      if (r < 1) {
        const idx = (y * size + x) * 4;
        buf[idx] = 80; buf[idx + 1] = 160; buf[idx + 2] = 255; buf[idx + 3] = 255;
      }
    }
  }
  const img = nativeImage.createFromBuffer(buf, { width: size, height: size });
  return img.isEmpty() ? nativeImage.createEmpty() : img;
}

function createTray(): void {
  const icon = createTrayIcon();
  tray = new Tray(icon);
  tray.setToolTip('Cloudy Proxy — Click to open settings');
  tray.on('click', () => openConfigWindow());
  updateTrayMenu();
}

function updateTrayMenu(): void {
  if (!tray) return;
  const running = isRunning();
  const cfg = getConfig();
  const count = getRequestCount();

  const contextMenu = Menu.buildFromTemplate([
    { label: `Proxy: ${running ? 'Running' : 'Stopped'}`, enabled: false },
    { label: `Provider: ${cfg.provider.name}`, enabled: false },
    { label: `Model: ${cfg.provider.model}`, enabled: false },
    { label: `Requests: ${count}`, enabled: false },
    { type: 'separator' },
    { label: 'Open Settings', click: () => openConfigWindow() },
    { type: 'separator' },
    {
      label: running ? 'Restart Proxy' : 'Start Proxy',
      click: () => {
        stopProxy().then(() => startProxyFromConfig());
      },
    },
    {
      label: 'Toggle Claude Code Env Vars',
      type: 'checkbox',
      checked: appConfig.setEnvVars,
      click: (menuItem) => {
        appConfig.setEnvVars = menuItem.checked;
        saveConfig(appConfig);
        if (appConfig.setEnvVars) setEnvVars(); else clearEnvVars();
        if (configWindow) configWindow.webContents.send('config-changed', appConfig);
      },
    },
    { type: 'separator' },
    {
      label: 'Stop Proxy & Disable',
      click: () => {
        stopProxy();
        clearEnvVars();
        appConfig.setEnvVars = false;
        saveConfig(appConfig);
        updateTrayMenu();
        new Notification({ title: 'Cloudy Proxy', body: 'Proxy stopped. Claude Code uses default API now.' }).show();
        if (configWindow) configWindow.webContents.send('proxy-status', { running: false });
      },
    },
    { type: 'separator' },
    {
      label: 'Quit',
      click: () => { app.quit(); },
    },
  ]);
  tray.setContextMenu(contextMenu);
}

function setEnvVars(): void {
  if (!appConfig.provider.apiKey) return;
  try {
    execSync(`setx ANTHROPIC_BASE_URL "http://127.0.0.1:${appConfig.port}"`, { windowsHide: true });
    execSync(`setx ANTHROPIC_API_KEY "cloudy-proxy-key"`, { windowsHide: true });
  } catch (err) { console.error('Failed to set env vars:', err); }
}

function clearEnvVars(): void {
  try {
    execSync(`setx ANTHROPIC_BASE_URL ""`, { windowsHide: true });
    execSync(`setx ANTHROPIC_API_KEY ""`, { windowsHide: true });
  } catch {}
}

function openConfigWindow(): void {
  if (configWindow && !configWindow.isDestroyed()) { configWindow.focus(); return; }
  configWindow = new BrowserWindow({
    width: 640, height: 720, resizable: true, frame: true,
    title: 'Cloudy Proxy Settings',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true, nodeIntegration: false,
    },
  });
  configWindow.setMenuBarVisibility(false);
  configWindow.loadFile(path.join(__dirname, '..', 'public', 'index.html'));
  configWindow.on('close', (e) => {
    e.preventDefault();
    configWindow?.hide();
  });
  configWindow.on('closed', () => { configWindow = null; });
}

function startProxyFromConfig(): Promise<void> {
  return startProxy({
    port: appConfig.port,
    provider: { ...appConfig.provider },
    debug: appConfig.debug,
    vision: appConfig.vision,
  }).then(() => {
    updateTrayMenu();
    if (configWindow) configWindow.webContents.send('proxy-status', { running: true, config: getConfig() });
  }).catch((err) => {
    console.error('Failed to start proxy:', err);
    if (configWindow) configWindow.webContents.send('proxy-status', { running: false, error: String(err) });
  });
}

function setupIPC(): void {
  ipcMain.handle('get-config', () => ({ ...appConfig, provider: { ...appConfig.provider } }));

  ipcMain.handle('update-config', (_event, newCfg: Partial<AppConfig>) => {
    appConfig = { ...appConfig, ...newCfg };
    if (newCfg.provider) appConfig.provider = { ...appConfig.provider, ...newCfg.provider };
    saveConfig(appConfig);
    // Update the running proxy's config immediately
    updateConfig({ provider: { ...appConfig.provider }, vision: appConfig.vision, port: appConfig.port });
    if (appConfig.setEnvVars) setEnvVars();
    updateTrayMenu();
    return { ...appConfig, provider: { ...appConfig.provider } };
  });

  ipcMain.handle('get-providers', () => PROVIDER_PRESETS);

  ipcMain.handle('get-proxy-status', () => ({
    running: isRunning(),
    config: getConfig(),
    requestCount: getRequestCount(),
    envSet: appConfig.setEnvVars,
  }));

  ipcMain.handle('set-env-vars', (_event, enabled: boolean) => {
    appConfig.setEnvVars = enabled;
    saveConfig(appConfig);
    if (enabled) setEnvVars(); else clearEnvVars();
  });

  ipcMain.handle('restart-proxy', async () => {
    await stopProxy();
    await startProxyFromConfig();
    if (appConfig.setEnvVars) setEnvVars();
    updateTrayMenu();
    return { running: isRunning() };
  });

  ipcMain.handle('minimize-window', () => { if (configWindow) configWindow.minimize(); });
  ipcMain.handle('close-window', () => { if (configWindow) configWindow.close(); });

  ipcMain.handle('list-remote-models', async (_event, params: { baseUrl: string; apiKey: string }) => {
    try {
      const response = await fetch(`${params.baseUrl.replace(/\/+$/, '')}/models`, {
        headers: { 'Authorization': `Bearer ${params.apiKey}` },
        signal: AbortSignal.timeout(10000),
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const data = await response.json() as any;
      const models = (data.data || []).map((m: any) => m.id).filter((id: string) =>
        !['embedding', 'davinci', 'whisper', 'tts', 'dall-e', 'dalle', 'image', 'audio', 'preview'].some(p => id.toLowerCase().includes(p))
      );
      return { success: true, models };
    } catch (err: any) {
      return { success: false, error: err.message };
    }
  });

  ipcMain.handle('test-connection', async (_event, params: { baseUrl: string; apiKey: string; model: string }) => {
    try {
      const response = await fetch(`${params.baseUrl.replace(/\/+$/, '')}/chat/completions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${params.apiKey}` },
        body: JSON.stringify({ model: params.model, messages: [{ role: 'user', content: 'OK' }], max_tokens: 10 }),
        signal: AbortSignal.timeout(15000),
      });
      if (!response.ok) {
        const err = await response.text();
        throw new Error(`HTTP ${response.status}: ${err.slice(0, 200)}`);
      }
      const data = await response.json() as any;
      return { success: true, reply: data.choices?.[0]?.message?.content || 'OK' };
    } catch (err: any) {
      return { success: false, error: err.message };
    }
  });
}

app.whenReady().then(async () => {
  appConfig = loadConfig();
  setupIPC();
  createTray();
  await startProxyFromConfig();
  if (appConfig.setEnvVars) setEnvVars();
  updateTrayMenu();
});

app.on('window-all-closed', () => {});
app.on('before-quit', () => {
  stopProxy();
});
