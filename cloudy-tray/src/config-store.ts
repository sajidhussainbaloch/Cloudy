import * as fs from 'fs';
import * as path from 'path';
import type { ProviderConfig } from './types';

export interface AppConfig {
  port: number;
  provider: ProviderConfig;
  debug: boolean;
  vision: boolean;
  autoStartProxy: boolean;
  setEnvVars: boolean;
}

const DEFAULT_CONFIG: AppConfig = {
  port: 3456,
  provider: {
    name: 'OpenCode',
    baseUrl: 'https://opencode.ai/zen/v1',
    apiKey: '',
    model: 'deepseek-v4-flash-free',
  },
  debug: false,
  vision: false,
  autoStartProxy: true,
  setEnvVars: true,
};

function getConfigPath(): string {
  const appData = process.env.APPDATA || path.join(process.env.USERPROFILE || '', '.config');
  const dir = path.join(appData, 'cloudy-tray');
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  return path.join(dir, 'config.json');
}

export function loadConfig(): AppConfig {
  try {
    const configPath = getConfigPath();
    if (fs.existsSync(configPath)) {
      const data = JSON.parse(fs.readFileSync(configPath, 'utf-8'));
      return { ...DEFAULT_CONFIG, ...data, provider: { ...DEFAULT_CONFIG.provider, ...data.provider } };
    }
  } catch {}
  return { ...DEFAULT_CONFIG };
}

export function saveConfig(config: AppConfig): void {
  try {
    const configPath = getConfigPath();
    fs.writeFileSync(configPath, JSON.stringify(config, null, 2), 'utf-8');
  } catch (err) {
    console.error('Failed to save config:', err);
  }
}
