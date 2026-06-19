import initSqlJs, { Database, SqlJsStatic } from 'sql.js';
import path from 'path';
import fs from 'fs';
import { app } from 'electron';

let SQL: SqlJsStatic | null = null;
let db: Database | null = null;

function dbPath(): string {
  const userDataPath = app?.getPath?.('userData') || path.join(process.cwd(), '.cloudy');
  if (!fs.existsSync(userDataPath)) fs.mkdirSync(userDataPath, { recursive: true });
  return path.join(userDataPath, 'cloudy.db');
}

async function getDb(): Promise<Database> {
  if (db) return db;
  if (!SQL) {
    SQL = await initSqlJs();
  }
  const dbfile = dbPath();
  if (fs.existsSync(dbfile)) {
    const buffer = fs.readFileSync(dbfile);
    db = new SQL.Database(buffer);
  } else {
    db = new SQL.Database();
  }
  db.run('PRAGMA journal_mode=WAL');
  db.run('PRAGMA foreign_keys=ON');
  return db;
}

function saveDb(): void {
  if (!db) return;
  const data = db.export();
  const buffer = Buffer.from(data);
  fs.writeFileSync(dbPath(), buffer);
}

export interface SessionRow {
  id: string;
  title: string;
  created_at: number;
  updated_at: number;
  model_id: string;
  provider_id: string;
  working_dir: string;
  message_count: number;
}

export interface MessageRow {
  id: string;
  session_id: string;
  role: string;
  content: string;
  timestamp: number;
  sequence: number;
}

export async function initDatabase(): Promise<void> {
  const d = await getDb();
  d.run(`
    CREATE TABLE IF NOT EXISTS sessions (
      id TEXT PRIMARY KEY,
      title TEXT DEFAULT 'New session',
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL,
      model_id TEXT DEFAULT '',
      provider_id TEXT DEFAULT '',
      working_dir TEXT DEFAULT '',
      message_count INTEGER DEFAULT 0
    )
  `);
  d.run(`
    CREATE TABLE IF NOT EXISTS messages (
      id TEXT PRIMARY KEY,
      session_id TEXT NOT NULL,
      role TEXT NOT NULL,
      content TEXT NOT NULL DEFAULT '[]',
      timestamp INTEGER NOT NULL,
      sequence INTEGER NOT NULL,
      FOREIGN KEY (session_id) REFERENCES sessions(id) ON DELETE CASCADE
    )
  `);
  d.run(`
    CREATE TABLE IF NOT EXISTS kv (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    )
  `);
  saveDb();
}

export async function createSession(session: Omit<SessionRow, 'message_count'>): Promise<void> {
  const d = await getDb();
  d.run(
    'INSERT INTO sessions (id, title, created_at, updated_at, model_id, provider_id, working_dir) VALUES (?, ?, ?, ?, ?, ?, ?)',
    [session.id, session.title, session.created_at, session.updated_at, session.model_id, session.provider_id, session.working_dir]
  );
  saveDb();
}

export async function updateSession(id: string, updates: Partial<Pick<SessionRow, 'title' | 'updated_at' | 'model_id' | 'working_dir' | 'message_count'>>): Promise<void> {
  const d = await getDb();
  const set: string[] = [];
  const vals: unknown[] = [];
  for (const [k, v] of Object.entries(updates)) {
    set.push(`${k} = ?`);
    vals.push(v);
  }
  if (set.length === 0) return;
  vals.push(id);
  d.run(`UPDATE sessions SET ${set.join(', ')} WHERE id = ?`, vals);
  saveDb();
}

export async function deleteSession(id: string): Promise<void> {
  const d = await getDb();
  d.run('DELETE FROM messages WHERE session_id = ?', [id]);
  d.run('DELETE FROM sessions WHERE id = ?', [id]);
  saveDb();
}

export async function getSession(id: string): Promise<SessionRow | null> {
  const d = await getDb();
  const row = d.get('SELECT * FROM sessions WHERE id = ?', [id]) as SessionRow | undefined;
  return row || null;
}

export async function listSessions(): Promise<SessionRow[]> {
  const d = await getDb();
  const rows = d.exec('SELECT * FROM sessions ORDER BY updated_at DESC');
  if (rows.length === 0) return [];
  return rows[0].values.map((v: unknown[]) => ({
    id: v[0] as string,
    title: v[1] as string,
    created_at: v[2] as number,
    updated_at: v[3] as number,
    model_id: v[4] as string,
    provider_id: v[5] as string,
    working_dir: v[6] as string,
    message_count: v[7] as number,
  }));
}

export async function saveMessage(msg: MessageRow): Promise<void> {
  const d = await getDb();
  d.run(
    'INSERT OR REPLACE INTO messages (id, session_id, role, content, timestamp, sequence) VALUES (?, ?, ?, ?, ?, ?)',
    [msg.id, msg.session_id, msg.role, msg.content, msg.timestamp, msg.sequence]
  );
  d.run('UPDATE sessions SET updated_at = ?, message_count = message_count + 1 WHERE id = ?',
    [Date.now(), msg.session_id]);
  saveDb();
}

export async function getMessages(sessionId: string): Promise<MessageRow[]> {
  const d = await getDb();
  const rows = d.exec('SELECT * FROM messages WHERE session_id = ? ORDER BY sequence ASC', [sessionId]);
  if (rows.length === 0) return [];
  return rows[0].values.map((v: unknown[]) => ({
    id: v[0] as string,
    session_id: v[1] as string,
    role: v[2] as string,
    content: v[3] as string,
    timestamp: v[4] as number,
    sequence: v[5] as number,
  }));
}

export async function getSessionMessages(sessionId: string): Promise<MessageRow[]> {
  return getMessages(sessionId);
}

export async function saveKv(key: string, value: string): Promise<void> {
  const d = await getDb();
  d.run('INSERT OR REPLACE INTO kv (key, value) VALUES (?, ?)', [key, value]);
  saveDb();
}

export async function getKv(key: string): Promise<string | null> {
  const d = await getDb();
  const row = d.get('SELECT value FROM kv WHERE key = ?', [key]) as { value: string } | undefined;
  return row ? row.value : null;
}

export async function closeDatabase(): Promise<void> {
  if (db) {
    saveDb();
    db.close();
    db = null;
  }
}
