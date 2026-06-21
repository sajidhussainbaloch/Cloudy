import { spawn, ChildProcess, execSync } from 'child_process';
import path from 'path';
import fs from 'fs';

const DEFAULT_CLAUDE_PATHS = [
  path.join(process.env.APPDATA || '', 'npm', 'claude.cmd'),
  path.join(process.env.USERPROFILE || '~', '.local', 'bin', 'claude.exe'),
  'claude.cmd',
  'claude',
];

/**
 * Parse a .cmd/.bat file to extract the actual executable it launches.
 * Handles both node-script wrappers and native .exe wrappers.
 *   "%dp0%\node_modules\@scope\pkg\bin\claude.exe" %*   → { exe, args: [] }
 *   "%~dp0\node.exe" "%~dp0\node_modules\pkg\cli.js" %* → { exe: node.exe, args: [script] }
 * Returns { exe, args } or null if parsing fails.
 */
export function resolveCmdScript(cmdPath: string): { exe: string; args: string[] } | null {
  try {
    const content = fs.readFileSync(cmdPath, 'utf-8');
    const dir = path.dirname(cmdPath);

    // Replace batch variable patterns with the actual directory
    const expand = (s: string) =>
      s.replace(/%dp0%/gi, dir).replace(/%~dp0%/gi, dir).replace(/%~dp0/gi, dir);

    // Find the first quoted pair on a line with %*: "exe" "script" %*
    // or: "native.exe" %*
    const quotedLine = content.match(/"([^"]+)"(?:\s+"([^"]+)")?\s+%\*/);
    if (quotedLine) {
      const exe = expand(quotedLine[1]);
      const script = quotedLine[2] ? expand(quotedLine[2]) : null;
      return { exe: path.resolve(dir, exe), args: script ? [script] : [] };
    }

    // Fallback: any quoted executable path followed by %*
    const exeMatch = content.match(/"([^"]+\.\w+)"\s+%\*/);
    if (exeMatch) {
      const exe = expand(exeMatch[1]);
      return { exe: path.resolve(dir, exe), args: [] };
    }

    return null;
  } catch {
    return null;
  }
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

export interface ClaudeStreamCallbacks {
  onText?: (text: string) => void;
  onToolStart?: (name: string, id: string) => void;
  onToolProgress?: (data: string) => void;
  onComplete?: (result: ClaudeResult) => void;
  onError?: (error: string) => void;
}

let claudePath: string | null = null;

export function detectClaude(): string | null {
  if (claudePath) return claudePath;

  for (const p of DEFAULT_CLAUDE_PATHS) {
    try {
      execSync(`"${p}" --version`, { timeout: 5000, stdio: 'pipe' });
      claudePath = p;
      return p;
    } catch { /* not found */ }
  }

  return null;
}

export function getClaudeVersion(): string | null {
  const binary = detectClaude();
  if (!binary) return null;

  try {
    const result = execSync(`"${binary}" --version`, { timeout: 5000, encoding: 'utf-8' });
    return result.trim();
  } catch {
    return null;
  }
}

export function runClaude(params: {
  prompt: string;
  cwd?: string;
  debug?: boolean;
  stream?: boolean;
  maxTurns?: number;
  sessionId?: string;
}): ChildProcess {
  const binary = detectClaude();
  if (!binary) {
    throw new Error('Claude Code CLI not found. Install it from https://claude.ai');
  }

  const args: string[] = [];

  if (params.sessionId) {
    args.push('-r', params.sessionId, '-p', params.prompt);
  } else {
    args.push('-p', params.prompt);
  }

  args.push(
    '--output-format', params.stream ? 'stream-json' : 'json',
    '--max-turns', String(params.maxTurns ?? 10),
    '--dangerously-skip-permissions',
  );

  if (params.stream) {
    args.push('--verbose', '--include-partial-messages');
  }

  if (params.debug) {
    args.push('--debug');
  }

  const env = {
    ...process.env,
    ANTHROPIC_BASE_URL: 'http://localhost:3456',
    ANTHROPIC_API_KEY: 'any-value',
    CLAUDE_CODE_SIMPLE: '1',
  };

  const proc = spawn(binary, args, {
    env,
    cwd: params.cwd || process.cwd(),
    stdio: ['pipe', 'pipe', 'pipe'],
    shell: process.platform === 'win32',
  });

  return proc;
}

export async function runClaudeOneShot(params: {
  prompt: string;
  cwd?: string;
  maxTurns?: number;
  sessionId?: string;
}): Promise<ClaudeResult> {
  return new Promise((resolve) => {
    try {
      const proc = runClaude({ ...params, stream: false });

      let stdout = '';
      let stderr = '';

      proc.stdout?.on('data', (d: Buffer) => { stdout += d.toString(); });
      proc.stderr?.on('data', (d: Buffer) => { stderr += d.toString(); });

      proc.on('close', (code: number | null) => {
        if (code !== 0 && !stdout) {
          resolve({
            success: false,
            error: stderr || `Claude exited with code ${code}`,
          });
          return;
        }

        try {
          const parsed = JSON.parse(stdout);
          resolve({
            success: !parsed.is_error,
            result: parsed.result,
            error: parsed.is_error ? parsed.result : undefined,
            sessionId: parsed.session_id,
            durationMs: parsed.duration_ms,
            numTurns: parsed.num_turns,
            costUsd: parsed.total_cost_usd,
          });
        } catch {
          resolve({
            success: false,
            error: `Failed to parse Claude output: ${stdout.slice(0, 200)}`,
          });
        }
      });

      proc.on('error', (err: Error) => {
        resolve({
          success: false,
          error: `Failed to start Claude: ${err.message}`,
        });
      });

      setTimeout(() => {
        if (proc.exitCode === null) {
          proc.kill();
          resolve({ success: false, error: 'Claude timed out after 120s' });
        }
      }, 120000);
    } catch (err) {
      resolve({
        success: false,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  });
}

export function runClaudeStream(
  params: { prompt: string; cwd?: string; maxTurns?: number; sessionId?: string },
  callbacks: ClaudeStreamCallbacks
): ChildProcess {
  const proc = runClaude({ ...params, stream: true });

  let buffer = '';
  const seenText = new Set<string>();

  proc.stdout?.on('data', (d: Buffer) => {
    buffer += d.toString();
    const lines = buffer.split('\n');
    buffer = lines.pop() || '';

    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed) continue;

      try {
        const event = JSON.parse(trimmed);

        if (event.type === 'stream_event') {
          const e = event.event || {};
          if (e.type === 'content_block_delta') {
            const delta = e.delta || {};
            if (delta.type === 'text_delta' && delta.text) {
              callbacks.onText?.(delta.text);
            } else if (delta.type === 'input_json_delta' && delta.partial_json) {
              callbacks.onToolProgress?.(delta.partial_json);
            }
          } else if (e.type === 'content_block_start') {
            const block = e.content_block || {};
            if (block.type === 'tool_use') {
              callbacks.onToolStart?.(block.name || '', block.id || '');
            }
          }
        } else if (event.type === 'assistant') {
          const msg = event.message || {};
          const content = msg.content || [];
          for (const block of content) {
            if (block.type === 'text' && block.text && !seenText.has(block.text)) {
              seenText.add(block.text);
            }
          }
        } else if (event.type === 'result') {
          callbacks.onComplete?.({
            success: !event.is_error,
            result: event.result,
            error: event.is_error ? event.result : undefined,
            sessionId: event.session_id,
            durationMs: event.duration_ms,
            numTurns: event.num_turns,
            costUsd: event.total_cost_usd,
          });
        }
      } catch {
        // skip malformed JSON
      }
    }
  });

  proc.stderr?.on('data', () => { /* suppress */ });

  proc.on('error', (err: Error) => {
    callbacks.onError?.(`Claude process error: ${err.message}`);
  });

  proc.on('close', (code: number | null) => {
    if (code !== 0 && code !== null) {
      callbacks.onError?.(`Claude exited with code ${code}`);
    }
  });

  return proc;
}
