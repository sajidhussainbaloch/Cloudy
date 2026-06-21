import fs from 'fs';
import path from 'path';
import os from 'os';
import crypto from 'crypto';

function log(msg: string): void {
  console.log(`[sync] ${msg}`);
}

function getClaudeProjectsDir(): string {
  const home = os.homedir();
  return path.join(home, '.claude', 'projects');
}

function projectHash(absPath: string): string {
  // Claude Code uses a SHA256 hash of the normalized absolute path
  const normalized = path.resolve(absPath).toLowerCase();
  return crypto.createHash('sha256').update(normalized).digest('hex').slice(0, 16);
}

export interface SyncedSession {
  id: string;
  title: string;
  created_at: number;
  updated_at: number;
  cwd: string;
  message_count: number;
}

export function listClaudeSessions(cwd: string): SyncedSession[] {
  const projectsDir = getClaudeProjectsDir();
  const hash = projectHash(cwd);
  const projectPath = path.join(projectsDir, hash);

  if (!fs.existsSync(projectPath)) {
    return [];
  }

  const sessions: SyncedSession[] = [];

  try {
    const files = fs.readdirSync(projectPath);
    for (const file of files) {
      if (!file.endsWith('.json')) continue;

      const filePath = path.join(projectPath, file);
      try {
        const stat = fs.statSync(filePath);
        const content = fs.readFileSync(filePath, 'utf-8');
        const data = JSON.parse(content);

        // Claude Code session files may have different structures
        const sessionId = file.replace('.json', '');
        const title = extractTitle(data) || `Session ${sessionId.slice(0, 8)}`;
        const messageCount = countMessages(data);

        sessions.push({
          id: sessionId,
          title,
          created_at: stat.birthtimeMs || stat.mtimeMs,
          updated_at: stat.mtimeMs,
          cwd,
          message_count: messageCount,
        });
      } catch {
        // skip unreadable files
      }
    }
  } catch {
    // project directory inaccesible
  }

  // Sort by most recent first
  sessions.sort((a, b) => b.updated_at - a.updated_at);

  return sessions;
}

function extractTitle(data: any): string | null {
  // Try common fields in Claude Code session files
  if (typeof data.title === 'string') return data.title;
  if (typeof data.name === 'string') return data.name;
  if (typeof data.summary === 'string') return data.summary;

  // Try to find first user message
  if (Array.isArray(data.messages)) {
    const firstUser = data.messages.find((m: any) => m.role === 'user');
    if (firstUser?.content) {
      if (typeof firstUser.content === 'string') {
        return firstUser.content.slice(0, 100);
      }
      if (Array.isArray(firstUser.content)) {
        const textBlock = firstUser.content.find((b: any) => b.type === 'text');
        if (textBlock?.text) return textBlock.text.slice(0, 100);
      }
    }
  }

  return null;
}

function countMessages(data: any): number {
  if (Array.isArray(data.messages)) return data.messages.length;
  if (typeof data.message_count === 'number') return data.message_count;
  if (typeof data.num_turns === 'number') return data.num_turns;
  return 0;
}

export function extractMessagesFromData(data: any, sessionId: string): Array<{ role: string; content: string; sequence: number }> {
  if (!Array.isArray(data.messages)) return [];
  return data.messages.map((m: any, i: number) => ({
    role: m.role === 'assistant' ? 'assistant' : 'user',
    content: typeof m.content === 'string' ? m.content : JSON.stringify(m.content),
    sequence: i,
  }));
}

export function watchClaudeSessions(
  cwd: string,
  onChange: (sessions: SyncedSession[]) => void
): () => void {
  const projectsDir = getClaudeProjectsDir();
  const hash = projectHash(cwd);
  const projectPath = path.join(projectsDir, hash);

  // Ensure directory exists
  if (!fs.existsSync(projectPath)) {
    fs.mkdirSync(projectPath, { recursive: true });
  }

  let debounceTimer: ReturnType<typeof setTimeout> | null = null;

  const handleChange = () => {
    if (debounceTimer) clearTimeout(debounceTimer);
    debounceTimer = setTimeout(() => {
      try {
        const sessions = listClaudeSessions(cwd);
        onChange(sessions);
      } catch (e) {
        log(`Error syncing sessions: ${e}`);
      }
    }, 500);
  };

  try {
    const watcher = fs.watch(projectPath, { recursive: false }, handleChange);
    log(`Watching ${projectPath} for session changes`);

    // Initial sync
    handleChange();

    return () => {
      if (debounceTimer) clearTimeout(debounceTimer);
      watcher.close();
    };
  } catch (e) {
    log(`Failed to watch project directory: ${e}`);
    return () => {};
  }
}
