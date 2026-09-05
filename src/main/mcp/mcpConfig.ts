import { app } from 'electron';
import path from 'path';
import fs from 'fs';
import os from 'os';

const MCP_CONFIG_FILENAME = '.mcp.json';
const MCP_SERVER_KEY = 'cloudy-browser';

function getMcpScriptPath(): string {
  const appPath = app.getAppPath();
  const searchPaths = [
    path.join(appPath, 'cloudy-mcp.js'),
    path.join(process.resourcesPath || '', 'cloudy-mcp.js'),
    path.join(appPath, '..', 'cloudy-mcp.js'),
  ];
  for (const p of searchPaths) {
    if (fs.existsSync(p)) return p;
  }
  return path.join(appPath, 'cloudy-mcp.js');
}

export function ensureMcpConfig(cwd: string): boolean {
  try {
    if (!cwd || !fs.existsSync(cwd)) return false;

    const homeDir = os.homedir();
    const normalizedCwd = path.resolve(cwd);
    const normalizedHome = path.resolve(homeDir);

    if (normalizedCwd === normalizedHome) {
      console.log(`[mcpConfig] Skipping home directory: ${normalizedCwd}`);
      return false;
    }

    const mcpPath = getMcpScriptPath();
    if (!fs.existsSync(mcpPath)) {
      console.log(`[mcpConfig] cloudy-mcp.js not found at: ${mcpPath}`);
      return false;
    }

    const configPath = path.join(normalizedCwd, MCP_CONFIG_FILENAME);
    let config: Record<string, unknown> = {};

    if (fs.existsSync(configPath)) {
      const content = fs.readFileSync(configPath, 'utf-8');
      try {
        config = JSON.parse(content);
      } catch {
        config = {};
      }
    }

    if (!config.mcpServers || typeof config.mcpServers !== 'object') {
      config.mcpServers = {};
    }

    const servers = config.mcpServers as Record<string, unknown>;
    if (servers[MCP_SERVER_KEY]) {
      console.log(`[mcpConfig] ${MCP_SERVER_KEY} already in ${configPath}`);
      return true;
    }

    servers[MCP_SERVER_KEY] = {
      command: 'node',
      args: [mcpPath],
      env: {},
    };

    fs.writeFileSync(configPath, JSON.stringify(config, null, 2), 'utf-8');
    console.log(`[mcpConfig] Created ${configPath}`);
    return true;
  } catch (err) {
    console.error('[mcpConfig] Error:', err);
    return false;
  }
}
