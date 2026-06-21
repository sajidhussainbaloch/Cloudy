import { spawn, ChildProcess } from 'child_process';
import { detectClaude } from './claude';
import type { ClaudeResult, ClaudeStreamCallbacks } from './claude';

interface PendingRequest {
  requestId: string;
  callbacks: ClaudeStreamCallbacks;
}

function log(msg: string): void {
  console.log(`[session] ${msg}`);
}

export class ClaudeSession {
  private proc: ChildProcess | null = null;
  private binary: string | null = null;
  private cwd: string;
  private pending: PendingRequest | null = null;
  private buffer = '';
  private started = false;
  private stopping = false;
  private mode: string;
  private effort: string;
  private toolNames: Record<string, string> = {};
  private streamedText = false; // deduplicate stream_event + assistant_event

  constructor(cwd?: string, mode?: string, effort?: string) {
    this.cwd = cwd || process.cwd();
    this.mode = mode || 'standard';
    this.effort = effort || 'medium';
  }

  setMode(mode: string) { this.mode = mode; }
  setEffort(effort: string) { this.effort = effort; }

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

    log(`Starting | mode=${this.mode} effort=${this.effort} cwd=${this.cwd}`);

    const env = {
      ...process.env,
      ANTHROPIC_BASE_URL: 'http://localhost:3456',
      ANTHROPIC_API_KEY: 'any-value',
    };

    const toolSets: Record<string, string> = {
      standard: 'Bash(*) Read Write Edit Glob Grep WebSearch WebFetch Task',
      plan: 'Read Glob Grep WebSearch WebFetch',
      agent: 'Bash(*) Read Write Edit Glob Grep WebSearch WebFetch Task',
      ask: '',
    };
    const tools = toolSets[this.mode] || toolSets.standard;

    const args = [
      '--output-format', 'stream-json',
      '--input-format', 'stream-json',
      '--verbose',
      '--include-partial-messages',
      '--dangerously-skip-permissions',
      '--model', 'claude-sonnet-4-20250514',
      '--max-turns', '15',
      '--effort', this.effort,
    ];

    if (tools) {
      args.push('--allowedTools', tools);
    }

    log(`Args: ${this.binary} ${args.join(' ')}`);

    this.proc = spawn(this.binary, args, {
      env,
      cwd: this.cwd,
      stdio: ['pipe', 'pipe', 'pipe'],
      shell: process.platform === 'win32',
    });

    this.proc.stdout?.on('data', (d: Buffer) => this.onStdout(d));
    this.proc.stderr?.on('data', (d: Buffer) => this.onStderr(d));

    this.proc.on('close', (code: number | null) => {
      log(`Exited (code ${code})`);
      this.started = false;
      const wasStopping = this.stopping;
      if (!wasStopping && this.pending) {
        this.pending.callbacks.onError?.(`Claude exited (code ${code})`);
        this.pending = null;
      }
      if (!wasStopping) {
        log('Auto-restarting session...');
        this.start().catch(() => {});
      }
    });

    this.proc.on('error', (err: Error) => {
      log(`Process error: ${err.message}`);
      this.started = false;
      if (this.pending) {
        this.pending.callbacks.onError?.(`Claude error: ${err.message}`);
        this.pending = null;
      }
      log('Auto-restarting after process error...');
      this.start().catch(() => {});
    });

    this.started = true;
    log('Started successfully');
  }

  async send(requestId: string, message: string, callbacks: ClaudeStreamCallbacks): Promise<void> {
    if (this.pending) {
      callbacks.onError?.('Another request is already in progress');
      return;
    }

    if (!this.ready) {
      try {
        log('Session not ready, restarting...');
        await this.start();
      } catch (e) {
        callbacks.onError?.('Claude session is not ready and could not restart');
        return;
      }
    }

    this.pending = { requestId, callbacks };
    this.streamedText = false;

    const userMsg = JSON.stringify({
      type: 'user',
      message: {
        role: 'user',
        content: [{ type: 'text', text: message }],
      },
    }) + '\n';

    log(`Sending: ${message.slice(0, 80)}...`);
    
    try {
      this.proc!.stdin?.write(userMsg);
    } catch (e) {
      log(`Failed to write to stdin: ${e}`);
      this.pending.callbacks.onError?.('Failed to send message to Claude');
      this.pending = null;
    }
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

        switch (event.type) {
          case 'stream_event':
            this.handleStreamEvent(event);
            break;
          case 'assistant':
            this.handleAssistantEvent(event);
            break;
          case 'user':
            this.handleUserEvent(event);
            break;
          case 'result':
            this.handleResultEvent(event);
            break;
          case 'system':
            this.handleSystemEvent(event);
            break;
        }
      } catch {
        // skip malformed JSON
      }
    }
  }

  private handleStreamEvent(event: Record<string, unknown>): void {
    if (!this.pending) return;
    const e = (event.event || {}) as Record<string, unknown>;
    const delta = (e.delta || {}) as Record<string, unknown>;
    const block = (e.content_block || {}) as Record<string, unknown>;
    const eventType = e.type as string;

    switch (eventType) {
      case 'content_block_start': {
        if (block.type === 'tool_use') {
          const name = (block.name as string) || '';
          const id = (block.id as string) || '';
          this.toolNames[id] = name;
          this.pending.callbacks.onToolStart?.(name, id);
        } else if (block.type === 'text') {
          // text block started - text_delta will follow
        }
        break;
      }
      case 'content_block_delta': {
        if (delta.type === 'text_delta' && delta.text) {
          this.streamedText = true;
          this.pending.callbacks.onText?.(delta.text as string);
        } else if (delta.type === 'input_json_delta' && delta.partial_json) {
          this.pending.callbacks.onToolProgress?.(delta.partial_json as string);
        }
        break;
      }
      case 'content_block_stop':
        break;
      case 'message_delta':
        break;
      case 'message_stop':
        break;
    }
  }

  private handleAssistantEvent(event: Record<string, unknown>): void {
    if (!this.pending) return;
    const msg = (event.message || {}) as Record<string, unknown>;
    const content = (msg.content || []) as Array<Record<string, unknown>>;

    for (const block of content) {
      if (block.type === 'text' && block.text) {
        if (!this.streamedText) {
          this.pending.callbacks.onText?.(block.text as string);
        }
      } else if (block.type === 'tool_use') {
        const name = (block.name as string) || '';
        const id = (block.id as string) || '';
        this.toolNames[id] = name;
        this.pending.callbacks.onToolStart?.(name, id);
        const input = block.input;
        if (input) {
          this.pending.callbacks.onToolProgress?.(JSON.stringify(input));
        }
      } else if (block.type === 'thinking' && block.thinking) {
        this.pending.callbacks.onText?.(block.thinking as string);
      }
    }
  }

  private handleUserEvent(event: Record<string, unknown>): void {
    if (!this.pending) return;
    const msg = (event.message || {}) as Record<string, unknown>;
    const content = (msg.content || []) as Array<Record<string, unknown>>;

    for (const block of content) {
      if (block.type === 'tool_result') {
        const toolUseId = block.tool_use_id as string;
        const blockContent = block.content as string;
        const isError = block.is_error as boolean;
        const toolName = this.toolNames[toolUseId] || '';

        this.pending.callbacks.onToolProgress?.(
          JSON.stringify({
            done: true,
            id: toolUseId,
            output: typeof blockContent === 'string' ? blockContent.slice(0, 10000) : JSON.stringify(blockContent),
            error: isError || false,
            toolName,
          })
        );
      }
    }
  }

  private handleSystemEvent(event: Record<string, unknown>): void {
    const subtype = event.subtype as string;
    if (subtype === 'init') {
      log('System init received');
    }
  }

  private handleResultEvent(event: Record<string, unknown>): void {
    if (!this.pending) return;
    
    const isError = event.is_error as boolean;
    const result = event.result as string | undefined;
    const sessionId = event.session_id as string | undefined;
    const durationMs = event.duration_ms as number | undefined;
    const numTurns = event.num_turns as number | undefined;
    const costUsd = event.total_cost_usd as number | undefined;

    log(`Result: success=${!isError} turns=${numTurns} duration=${durationMs}ms`);

    // Call onComplete BEFORE clearing pending so saveMessage can run
    this.pending.callbacks.onComplete?.({
      success: !isError,
      result: result,
      error: isError ? result : undefined,
      sessionId,
      durationMs,
      numTurns,
      costUsd,
    });
    this.pending = null;
  }

  private onStderr(data: Buffer): void {
    const text = data.toString().trim();
    if (!text) return;
    log(`stderr: ${text.slice(0, 300)}`);

    if (text.includes('Warning:')) return;
    if (text.includes('DEP')) return;
    if (text.includes('ExperimentalWarning')) return;
    if (text.includes('node:')) return;

    const isRealError = 
      text.includes('401') || text.includes('403') || text.includes('404') ||
      text.includes('429') || text.includes('500') || text.includes('502') ||
      text.includes('503') || text.includes('ENOENT') || text.includes('ECONNREFUSED') ||
      text.includes('ETIMEDOUT') || text.includes('ENOTFOUND') ||
      (text.includes('Error') && (text.includes('API') || text.includes('auth') || text.includes('key') || text.includes('token') || text.includes('model') || text.includes('rate')));
    
    if (this.pending && isRealError) {
      this.pending.callbacks.onError?.(`Claude error: ${text.slice(0, 300)}`);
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

// Singleton
let activeSession: ClaudeSession | null = null;

export function getActiveSession(): ClaudeSession | null {
  return activeSession;
}

export async function ensureSession(cwd?: string, mode?: string, effort?: string): Promise<ClaudeSession> {
  const targetDir = cwd || process.cwd();
  const needsNew = !activeSession || activeSession.workingDir !== targetDir;
  const needsRestart = activeSession && (
    (activeSession as any).mode !== (mode || 'standard') ||
    (activeSession as any).effort !== (effort || 'medium')
  );

  if (!activeSession || needsNew) {
    if (activeSession) await activeSession.stop();
    activeSession = new ClaudeSession(cwd, mode, effort);
    await activeSession.start();
  } else if (needsRestart) {
    if (mode !== undefined) (activeSession as any).mode = mode;
    if (effort !== undefined) (activeSession as any).effort = effort;
    await activeSession.restart();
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
