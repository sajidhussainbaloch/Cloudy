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
  d.run(`
    CREATE TABLE IF NOT EXISTS providers (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      base_url TEXT NOT NULL,
      api_key TEXT NOT NULL DEFAULT '',
      created_at INTEGER NOT NULL
    )
  `);
  d.run(`
    CREATE TABLE IF NOT EXISTS models (
      id TEXT PRIMARY KEY,
      provider_id TEXT NOT NULL,
      name TEXT NOT NULL,
      supports_vision INTEGER DEFAULT 0,
      context_window INTEGER DEFAULT 0,
      status TEXT DEFAULT 'pending',
      FOREIGN KEY (provider_id) REFERENCES providers(id) ON DELETE CASCADE
    )
  `);

  // Migrate old DBs — add status column if missing
  try { d.run('ALTER TABLE models ADD COLUMN status TEXT DEFAULT \'pending\''); } catch {}

  // Seed default DeepSeek provider if providers table is empty
  const count = d.exec('SELECT COUNT(*) as c FROM providers');
  const existing = count.length > 0 ? count[0].values[0][0] as number : 0;
  if (existing === 0) {
    const defaultKey = process.env.DEEPSEEK_API_KEY || '';
    d.run(
      'INSERT INTO providers (id, name, base_url, api_key, created_at) VALUES (?, ?, ?, ?, ?)',
      ['deepseek', 'DeepSeek', 'https://api.deepseek.com/v1', defaultKey, Date.now()]
    );
    d.run(
      'INSERT INTO models (id, provider_id, name, supports_vision, context_window) VALUES (?, ?, ?, ?, ?)',
      ['deepseek_deepseek-chat', 'deepseek', 'deepseek-chat', 0, 8192]
    );
    d.run(
      'INSERT INTO models (id, provider_id, name, supports_vision, context_window) VALUES (?, ?, ?, ?, ?)',
      ['deepseek_deepseek-reasoner', 'deepseek', 'deepseek-reasoner', 0, 65536]
    );
    console.log('[db] Seeded default DeepSeek provider');
  }
  saveDb();
}

export async function createSession(session: Omit<SessionRow, 'message_count'>): Promise<void> {
  const d = await getDb();
  d.run(
    'INSERT OR REPLACE INTO sessions (id, title, created_at, updated_at, model_id, provider_id, working_dir, message_count) VALUES (?, ?, ?, ?, ?, ?, ?, 0)',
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
  const rows = d.exec('SELECT * FROM sessions WHERE id = ?', [id]);
  if (rows.length === 0 || rows[0].values.length === 0) return null;
  const v = rows[0].values[0];
  return {
    id: v[0] as string, title: v[1] as string, created_at: v[2] as number,
    updated_at: v[3] as number, model_id: v[4] as string, provider_id: v[5] as string,
    working_dir: v[6] as string, message_count: v[7] as number,
  };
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
  const rows = d.exec('SELECT value FROM kv WHERE key = ?', [key]);
  if (rows.length === 0 || rows[0].values.length === 0) return null;
  return rows[0].values[0][0] as string | null;
}

export async function closeDatabase(): Promise<void> {
  if (db) {
    saveDb();
    db.close();
    db = null;
  }
}

// ── Provider CRUD ──────────────────────────────

export interface ProviderRow {
  id: string;
  name: string;
  base_url: string;
  api_key: string;
  created_at: number;
}

export interface ModelRow {
  id: string;
  provider_id: string;
  name: string;
  supports_vision: number;
  context_window: number;
}

export async function saveProvider(provider: Omit<ProviderRow, 'created_at'> & { created_at?: number }): Promise<void> {
  const d = await getDb();
  d.run(
    'INSERT OR REPLACE INTO providers (id, name, base_url, api_key, created_at) VALUES (?, ?, ?, ?, ?)',
    [provider.id, provider.name, provider.base_url, provider.api_key, provider.created_at || Date.now()]
  );
  saveDb();
}

export async function listProviders(): Promise<Omit<ProviderRow, 'api_key'>[]> {
  const d = await getDb();
  const rows = d.exec('SELECT id, name, base_url, created_at FROM providers ORDER BY created_at ASC');
  if (rows.length === 0) return [];
  return rows[0].values.map((v: unknown[]) => ({
    id: v[0] as string,
    name: v[1] as string,
    base_url: v[2] as string,
    created_at: v[3] as number,
  }));
}

export async function getProvider(id: string): Promise<ProviderRow | null> {
  const d = await getDb();
  const rows = d.exec('SELECT * FROM providers WHERE id = ?', [id]);
  if (rows.length === 0 || rows[0].values.length === 0) return null;
  const v = rows[0].values[0];
  return {
    id: v[0] as string, name: v[1] as string, base_url: v[2] as string,
    api_key: v[3] as string, created_at: v[4] as number,
  };
}

export async function deleteProvider(id: string): Promise<void> {
  const d = await getDb();
  d.run('DELETE FROM models WHERE provider_id = ?', [id]);
  d.run('DELETE FROM providers WHERE id = ?', [id]);
  saveDb();
}

export async function saveModels(providerId: string, models: Array<{ name: string; supports_vision?: boolean; context_window?: number }>): Promise<void> {
  const d = await getDb();
  d.run('DELETE FROM models WHERE provider_id = ?', [providerId]);
  for (const m of models) {
    const modelId = `${providerId}_${m.name.replace(/[^a-zA-Z0-9-_.]/g, '_')}`;
    d.run(
      'INSERT INTO models (id, provider_id, name, supports_vision, context_window) VALUES (?, ?, ?, ?, ?)',
      [modelId, providerId, m.name, m.supports_vision ? 1 : 0, m.context_window || 0]
    );
  }
  saveDb();
}

export async function getModels(providerId: string): Promise<ModelRow[]> {
  const d = await getDb();
  const rows = d.exec('SELECT * FROM models WHERE provider_id = ? ORDER BY name ASC', [providerId]);
  if (rows.length === 0) return [];
  return rows[0].values.map((v: unknown[]) => ({
    id: v[0] as string,
    provider_id: v[1] as string,
    name: v[2] as string,
    supports_vision: v[3] as number,
    context_window: v[4] as number,
  }));
}

export async function updateModelStatus(providerId: string, modelName: string, status: string): Promise<void> {
  const d = await getDb();
  const modelId = `${providerId}_${modelName.replace(/[^a-zA-Z0-9-_.]/g, '_')}`;
  d.run('UPDATE models SET status = ? WHERE id = ?', [status, modelId]);
  saveDb();
}

export async function getModelStatuses(providerId: string): Promise<Record<string, string>> {
  const d = await getDb();
  const rows = d.exec('SELECT name, status FROM models WHERE provider_id = ?', [providerId]);
  if (rows.length === 0) return {};
  const result: Record<string, string> = {};
  for (const v of rows[0].values) {
    result[v[0] as string] = (v[1] as string) || 'pending';
  }
  return result;
}

export async function getAllModels(): Promise<(ModelRow & { provider_name: string })[]> {
  const d = await getDb();
  const rows = d.exec(
    'SELECT models.*, providers.name as provider_name FROM models JOIN providers ON models.provider_id = providers.id ORDER BY providers.name ASC, models.name ASC'
  );
  if (rows.length === 0) return [];
  return rows[0].values.map((v: unknown[]) => ({
    id: v[0] as string,
    provider_id: v[1] as string,
    name: v[2] as string,
    supports_vision: v[3] as number,
    context_window: v[4] as number,
    provider_name: v[5] as string,
  }));
}
