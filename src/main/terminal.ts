import fs from 'fs';
import os from 'os';
import { detectClaude, resolveCmdScript } from './claude';
import { BrowserWindow } from 'electron';

let ptyModule: any = null;

function getPty(): any {
  if (!ptyModule) {
    try {
      ptyModule = require('node-pty');
    } catch {
      return null;
    }
  }
  return ptyModule;
}

export interface TerminalSession {
  pty: any;
  cwd: string;
  providerId: string;
  modelName: string;
  cols: number;
  rows: number;
}

let activeTerminal: TerminalSession | null = null;
let terminalWin: BrowserWindow | null = null;

export function setTerminalWindow(win: BrowserWindow) {
  terminalWin = win;
}

function log(msg: string): void {
  console.log(`[terminal] ${msg}`);
}

function sendToRenderer(type: string, data: Record<string, unknown>) {
  if (terminalWin && !terminalWin.isDestroyed()) {
    terminalWin.webContents.send('terminal:data', { type, ...data });
  }
}

// Chain concurrent spawn calls to prevent double-spawn races
let spawnChain: Promise<boolean> | null = null;

export async function spawnTerminal(params: {
  cwd?: string;
  providerId?: string;
  modelName?: string;
  cols?: number;
  rows?: number;
}): Promise<boolean> {
  const prev = spawnChain;
  spawnChain = (async () => {
    // Wait for any previous spawn to finish before starting a new one
    if (prev) await prev.catch(() => {});
    return executeSpawn(params);
  })();
  return spawnChain;
}

async function executeSpawn(params: {
  cwd?: string;
  providerId?: string;
  modelName?: string;
  cols?: number;
  rows?: number;
}): Promise<boolean> {
  const pty = getPty();
  if (!pty) {
    log('node-pty not available');
    sendToRenderer('error', { error: 'node-pty not available. Install with: npm install node-pty' });
    return false;
  }

  const binary = detectClaude();
  if (!binary) {
    log('Claude CLI not found');
    sendToRenderer('error', { error: 'Claude Code CLI not found. Install from https://claude.ai' });
    return false;
  }

  let cwd = params.cwd || os.homedir();
  if (!fs.existsSync(cwd)) {
    log(`cwd does not exist: ${cwd}, falling back to ${os.homedir()}`);
    cwd = os.homedir();
  }

  if (activeTerminal) {
    await killTerminal();
  }

  const env = {
    ...process.env,
    ANTHROPIC_BASE_URL: 'http://localhost:3456',
    ANTHROPIC_API_KEY: 'any-value',
    CLAUDE_CODE_SIMPLE: '1',
    TERM: 'xterm-256color',
    COLORTERM: 'truecolor',
    FORCE_COLOR: '3',
  };

  const args: string[] = [];
  if (params.modelName) {
    args.push('--model', params.modelName);
  }

  // On Windows, .cmd/.bat files cannot be spawned directly via CreateProcess.
  // Resolve the wrapper to the actual node executable + script path.
  let spawnBinary = binary;
  let spawnArgs = args;
  if (process.platform === 'win32' && /\.(cmd|bat)$/i.test(binary)) {
    const resolved = resolveCmdScript(binary);
    if (resolved) {
      spawnBinary = resolved.exe;
      spawnArgs = [...resolved.args, ...args];
      log(`Resolved ${binary} → ${spawnBinary}${resolved.args.length ? ' ' + resolved.args.join(' ') : ''}`);
    } else {
      // Fallback: route through cmd.exe /c
      spawnBinary = 'cmd.exe';
      spawnArgs = ['/c', binary, ...args];
      log(`Failed to resolve .cmd file, falling back to cmd.exe /c`);
    }
  }

  log(`Starting Claude CLI | binary=${binary} cwd=${cwd}`);
  log(`Args: ${args.join(' ') || '(none)'}`);

  try {
    const cols = params.cols || 120;
    const rows = params.rows || 40;

    const term = pty.spawn(spawnBinary, spawnArgs, {
      name: 'xterm-256color',
      cols,
      rows,
      cwd,
      env,
      handleFlowControl: false,
    });

    activeTerminal = {
      pty: term,
      cwd,
      providerId: params.providerId || 'deepseek',
      modelName: params.modelName || 'deepseek-chat',
      cols,
      rows,
    };

    term.onData((data: string) => {
      sendToRenderer('output', { data });
    });

    const thisTerm = term;
    term.onExit(({ exitCode, signal }: { exitCode: number; signal: number }) => {
      log(`Claude CLI exited (code ${exitCode}, signal ${signal})`);

      // Only act if this terminal is still the active one (not replaced by a new spawn)
      if (activeTerminal?.pty !== thisTerm) return;

      activeTerminal = null;

      sendToRenderer('exit', { code: exitCode });
    });

    log(`Terminal spawned successfully (binary=${spawnBinary})`);
    sendToRenderer('ready', { cwd });

    return true;
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    log(`Failed to spawn terminal: ${msg}`);
    sendToRenderer('error', { error: msg });
    return false;
  }
}

export function writeToTerminal(data: string): void {
  if (activeTerminal?.pty) {
    try {
      activeTerminal.pty.write(data);
    } catch (e) {
      log(`Write error: ${e}`);
    }
  }
}

export function resizeTerminal(cols: number, rows: number): void {
  if (activeTerminal?.pty) {
    try {
      activeTerminal.pty.resize(cols, rows);
    } catch (e) {
      log(`Resize failed: ${e}`);
    }
  }
}

function delay(ms: number): Promise<void> {
  return new Promise(r => setTimeout(r, ms));
}

export async function killTerminal(): Promise<void> {
  if (!activeTerminal) return;

  await new Promise<void>((resolve) => {
    const term = activeTerminal!.pty;
    const timeout = setTimeout(() => {
      try { term.kill(); } catch {}
      activeTerminal = null;
      resolve();
    }, 3000);

    term.onExit(() => {
      clearTimeout(timeout);
      activeTerminal = null;
      resolve();
    });

    try {
      term.write('\x03');
    } catch {
      clearTimeout(timeout);
      activeTerminal = null;
      resolve();
    }
  });

  // Windows conpty needs time to fully release before a new spawn
  if (process.platform === 'win32') {
    await delay(500);
  }
}

export async function restartTerminal(params?: {
  cwd?: string;
  providerId?: string;
  modelName?: string;
  cols?: number;
  rows?: number;
}): Promise<boolean> {
  const prevCwd = activeTerminal?.cwd;
  const prevProviderId = activeTerminal?.providerId;
  const prevModelName = activeTerminal?.modelName;
  const prevCols = activeTerminal?.cols;
  const prevRows = activeTerminal?.rows;

  // Tell the renderer to ignore stale 'exit' events from the old PTY
  sendToRenderer('restarting', {});

  await killTerminal();

  const cwd = params?.cwd || prevCwd || process.cwd();
  const providerId = params?.providerId || prevProviderId || 'deepseek';
  const modelName = params?.modelName || prevModelName || 'deepseek-chat';
  const cols = params?.cols || prevCols || 120;
  const rows = params?.rows || prevRows || 40;

  return await spawnTerminal({ cwd, providerId, modelName, cols, rows });
}

export function isTerminalActive(): boolean {
  return activeTerminal !== null && activeTerminal.pty !== null;
}

export function getTerminalInfo(): { cwd: string; providerId: string; modelName: string } | null {
  if (!activeTerminal) return null;
  return {
    cwd: activeTerminal.cwd,
    providerId: activeTerminal.providerId,
    modelName: activeTerminal.modelName,
  };
}
