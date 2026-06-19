import { spawn, ChildProcess } from 'child_process';
import util from 'util';
import { detectClaude } from './claude';
import type { ClaudeResult, ClaudeStreamCallbacks } from './claude';

interface PendingRequest {
  requestId: string;
  callbacks: ClaudeStreamCallbacks;
}

export class ClaudeSession {
  private proc: ChildProcess | null = null;
  private binary: string | null = null;
  private cwd: string;
  private pending: PendingRequest | null = null;
  private buffer = '';
  private started = false;
  private stopping = false;

  constructor(cwd?: string) {
    this.cwd = cwd || process.cwd();
  }

  get ready(): boolean {
    return this.started && this.proc !== null && !this.proc.killed;
  }

  get workingDir(): string {
    return this.cwd;
  }

  async start(): Promise<void> {
    this.binary = detectClaude();
    if (!this.binary) {
      throw new Error('Claude Code CLI not found');
    }

    const env = {
      ...process.env,
      ANTHROPIC_BASE_URL: 'http://localhost:3456',
      ANTHROPIC_API_KEY: 'any-value',
      CLAUDE_CODE_SIMPLE: '1',
    };

    const args = [
      '--print',
      '--input-format', 'stream-json',
      '--output-format', 'stream-json',
      '--verbose',
      '--include-partial-messages',
      '--dangerously-skip-permissions',
      '--append-system-prompt', 'Always respond in English. Keep responses clear and concise.',
      '--max-turns', '8',
    ];

    this.proc = spawn(this.binary, args, {
      env,
      cwd: this.cwd,
      stdio: ['pipe', 'pipe', 'pipe'],
      shell: process.platform === 'win32',
    });

    this.proc.stdout?.on('data', (d: Buffer) => this.onStdout(d));
    this.proc.stderr?.on('data', (d: Buffer) => this.onStderr(d));

    this.proc.on('close', (code: number | null) => {
      console.log(`[session] Claude process exited (code ${code})`);
      this.started = false;
      if (!this.stopping && this.pending) {
        this.pending.callbacks.onError?.(`Claude process exited unexpectedly (code ${code})`);
        this.pending = null;
      }
    });

    this.proc.on('error', (err: Error) => {
      console.error(`[session] Claude process error:`, err.message);
      this.started = false;
      if (this.pending) {
        this.pending.callbacks.onError?.(`Claude process error: ${err.message}`);
        this.pending = null;
      }
    });

    // Claude with --input-format stream-json is ready immediately
    // It waits for stdin, emits system/init on first message
    this.started = true;
    console.log('[session] Persistent Claude session started');
  }

  async send(requestId: string, message: string, callbacks: ClaudeStreamCallbacks): Promise<void> {
    if (this.pending) {
      callbacks.onError?.('Another request is already in progress');
      return;
    }

    if (!this.ready) {
      callbacks.onError?.('Claude session is not ready');
      return;
    }

    this.pending = { requestId, callbacks };

    const userMsg = JSON.stringify({
      type: 'user',
      message: {
        role: 'user',
        content: [{ type: 'text', text: message }],
      },
    }) + '\n';

    this.proc!.stdin?.write(userMsg);
  }

  private onStdout(data: Buffer): void {
    this.buffer += data.toString();
    const lines = this.buffer.split('\n');
    this.buffer = lines.pop() || '';

    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed) continue;

      try {
        const event = JSON.parse(trimmed);

        if (event.type === 'stream_event') {
          this.handleStreamEvent(event);
        } else if (event.type === 'assistant') {
          this.handleAssistantEvent(event);
        } else if (event.type === 'user') {
          this.handleUserEvent(event);
        } else if (event.type === 'result') {
          this.handleResultEvent(event);
        } else if (event.type === 'system') {
          // skip system events (init, status, api_retry)
        }
      } catch {
        // skip malformed JSON / partial lines
      }
    }
  }

  private handleStreamEvent(event: Record<string, unknown>): void {
    if (!this.pending) return;
    const e = (event as { event?: Record<string, unknown> }).event || {};
    const delta = (e.delta || {}) as Record<string, unknown>;
    const block = (e.content_block || {}) as Record<string, unknown>;

    if (e.type === 'content_block_delta') {
      if (delta.type === 'text_delta' && delta.text) {
        this.pending.callbacks.onText?.(delta.text as string);
      } else if (delta.type === 'input_json_delta' && delta.partial_json) {
        this.pending.callbacks.onToolProgress?.(delta.partial_json as string);
      }
    } else if (e.type === 'content_block_start') {
      if (block.type === 'tool_use') {
        this.pending.callbacks.onToolStart?.(
          (block.name as string) || '',
          (block.id as string) || ''
        );
      }
    }
  }

  private handleAssistantEvent(event: Record<string, unknown>): void {
    // assistant events contain full message - we use stream_event for deltas
  }

  private handleUserEvent(event: Record<string, unknown>): void {
    if (!this.pending) return;
    const msg = (event as { message?: { content?: Array<{ type: string; tool_use_id?: string; content?: string; is_error?: boolean }> } }).message;
    if (!msg?.content) return;
    for (const block of msg.content) {
      if (block.type === 'tool_result') {
        this.pending.callbacks.onToolProgress?.(
          JSON.stringify({ done: true, id: block.tool_use_id, output: block.content?.slice(0, 2000), error: block.is_error })
        );
      }
    }
  }

  private handleResultEvent(event: Record<string, unknown>): void {
    if (!this.pending) return;
    const result = event as Record<string, unknown>;
    this.pending.callbacks.onComplete?.({
      success: !result.is_error,
      result: result.result as string | undefined,
      error: result.is_error ? (result.result as string) : undefined,
      sessionId: result.session_id as string | undefined,
      durationMs: result.duration_ms as number | undefined,
      numTurns: result.num_turns as number | undefined,
      costUsd: result.total_cost_usd as number | undefined,
    });
    this.pending = null;
  }

  private onStderr(data: Buffer): void {
    // Log but don't forward stderr (Claude uses it for warnings)
    const text = data.toString();
    if (!text.includes('Warning: no stdin') && !text.includes('DEP0190')) {
      console.error('[session] Claude stderr:', text.slice(0, 200));
    }
  }

  async stop(): Promise<void> {
    this.stopping = true;
    if (!this.proc || this.proc.killed) {
      this.stopping = false;
      return;
    }

    return new Promise((resolve) => {
      const timeout = setTimeout(() => {
        if (this.proc && !this.proc.killed) this.proc.kill();
        this.stopping = false;
        resolve();
      }, 5000);

      this.proc!.on('close', () => {
        clearTimeout(timeout);
        this.stopping = false;
        resolve();
      });

      this.proc!.stdin?.end();
    });
  }

  async restart(): Promise<void> {
    await this.stop();
    await this.start();
  }

  changeDirectory(dir: string): void {
    if (this.cwd !== dir) {
      this.cwd = dir;
      if (this.started) {
        this.restart();
      }
    }
  }
}

// Singleton for the app
let activeSession: ClaudeSession | null = null;

export function getActiveSession(): ClaudeSession | null {
  return activeSession;
}

export async function ensureSession(cwd?: string): Promise<ClaudeSession> {
  if (!activeSession || activeSession.workingDir !== (cwd || process.cwd())) {
    if (activeSession) await activeSession.stop();
    activeSession = new ClaudeSession(cwd);
    await activeSession.start();
  } else if (!activeSession.ready) {
    await activeSession.start();
  }
  return activeSession;
}

export async function stopActiveSession(): Promise<void> {
  if (activeSession) {
    await activeSession.stop();
    activeSession = null;
  }
}
