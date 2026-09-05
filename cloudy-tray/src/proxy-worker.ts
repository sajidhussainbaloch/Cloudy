import * as fs from 'fs';
import * as path from 'path';
import { startProxy, stopProxy, updateConfig } from './proxy-server';

function getDataDir(): string {
  const appData = process.env.APPDATA || path.join(process.env.USERPROFILE || '', '.config');
  const dir = path.join(appData, 'cloudy-tray');
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function loadConfig() {
  try {
    const configPath = path.join(getDataDir(), 'config.json');
    if (fs.existsSync(configPath)) {
      return JSON.parse(fs.readFileSync(configPath, 'utf-8'));
    }
  } catch {}
  return { port: 3456, provider: { name: 'DeepSeek', baseUrl: 'https://api.deepseek.com/v1', apiKey: '', model: 'deepseek-chat' }, debug: false, vision: false };
}

function writePid(pid: number) {
  try {
    fs.writeFileSync(path.join(getDataDir(), 'proxy.pid'), String(pid), 'utf-8');
  } catch {}
}

function removePid() {
  try {
    const p = path.join(getDataDir(), 'proxy.pid');
    if (fs.existsSync(p)) fs.unlinkSync(p);
  } catch {}
}

async function main() {
  const cfg = loadConfig();

  process.on('SIGINT', async () => {
    await stopProxy();
    removePid();
    process.exit(0);
  });
  process.on('SIGTERM', async () => {
    await stopProxy();
    removePid();
    process.exit(0);
  });

  // Watch config file for changes
  let lastConfig = JSON.stringify(cfg);
  fs.watchFile(path.join(getDataDir(), 'config.json'), { interval: 1500 }, async () => {
    try {
      const newConfig = loadConfig();
      const str = JSON.stringify(newConfig);
      if (str !== lastConfig) {
        lastConfig = str;
        await stopProxy();
        updateConfig({
          port: newConfig.port || 3456,
          provider: newConfig.provider || cfg.provider,
          debug: newConfig.debug || false,
          vision: newConfig.vision || false,
        });
        await startProxy();
        console.log('[worker] Config changed, proxy restarted');
      }
    } catch (e) {
      console.error('[worker] Config watch error:', e);
    }
  });

  writePid(process.pid);
  await startProxy({
    port: cfg.port || 3456,
    provider: cfg.provider || { name: 'DeepSeek', baseUrl: 'https://api.deepseek.com/v1', apiKey: '', model: 'deepseek-chat' },
    debug: cfg.debug || false,
    vision: cfg.vision || false,
  });

  console.log(`[worker] Proxy running on :${cfg.port || 3456} with PID ${process.pid}`);

  // Keep alive
  setInterval(() => {}, 60000);
}

main().catch(err => {
  console.error('[worker] Fatal:', err);
  removePid();
  process.exit(1);
});
