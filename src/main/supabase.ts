import { createClient, SupabaseClient } from '@supabase/supabase-js';

let supabase: SupabaseClient | null = null;

export function getSupabase(): SupabaseClient | null {
  return supabase;
}

function getEnvConfig(): { url: string; key: string } | null {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_ANON_KEY;
  if (url && key && key.length > 10 && url.startsWith('https://')) {
    return { url, key };
  }
  return null;
}

export async function initSupabase(): Promise<boolean> {
  // Try env vars first
  const envCfg = getEnvConfig();
  if (envCfg) {
    supabase = createClient(envCfg.url, envCfg.key, {
      auth: { persistSession: true, autoRefreshToken: true },
    });
    return true;
  }

  return false;
}

export function isConfigured(): boolean {
  return supabase !== null;
}

export async function signUp(email: string, password: string): Promise<{ success: boolean; error?: string }> {
  if (!supabase) return { success: false, error: 'Supabase not configured. Add SUPABASE_URL and SUPABASE_ANON_KEY to .env' };
  const { data, error } = await supabase.auth.signUp({ email, password });
  if (error) return { success: false, error: error.message };
  if (data.user?.identities?.length === 0) {
    return { success: false, error: 'User already exists. Please login instead.' };
  }
  return { success: true };
}

export async function supabaseLogin(email: string, password: string): Promise<{ success: boolean; error?: string; userId?: string }> {
  if (!supabase) return { success: false, error: 'Supabase not configured' };
  const { data, error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) return { success: false, error: error.message };
  return { success: true, userId: data.user?.id };
}

export async function supabaseLogout(): Promise<void> {
  if (supabase) await supabase.auth.signOut();
}

export async function isLoggedIn(): Promise<boolean> {
  if (!supabase) return false;
  const { data } = await supabase.auth.getSession();
  return !!data.session;
}

export async function getUserEmail(): Promise<string | null> {
  if (!supabase) return null;
  const { data } = await supabase.auth.getSession();
  return data.session?.user?.email || null;
}

export async function syncSessionToCloud(session: {
  id: string; title: string; created_at: number; updated_at: number;
  model_id: string; provider_id: string; message_count: number;
}): Promise<boolean> {
  if (!supabase || !(await isLoggedIn())) return false;
  const { error } = await supabase.from('sessions').upsert({
    id: session.id, title: session.title, created_at: new Date(session.created_at).toISOString(),
    updated_at: new Date(session.updated_at).toISOString(), model_id: session.model_id,
    provider_id: session.provider_id, message_count: session.message_count,
  });
  return !error;
}

export async function syncMessageToCloud(msg: {
  id: string; session_id: string; role: string; content: string;
  timestamp: number; sequence: number;
}): Promise<boolean> {
  if (!supabase || !(await isLoggedIn())) return false;
  const { error } = await supabase.from('messages').upsert({
    id: msg.id, session_id: msg.session_id, role: msg.role,
    content: msg.content, timestamp: new Date(msg.timestamp).toISOString(), sequence: msg.sequence,
  });
  return !error;
}

export async function pullSessions(): Promise<Array<{
  id: string; title: string; created_at: string; updated_at: string;
}> | null> {
  if (!supabase || !(await isLoggedIn())) return null;
  const { data, error } = await supabase.from('sessions').select('*').order('updated_at', { ascending: false });
  if (error) return null;
  return data;
}

export async function pullMessages(sessionId: string): Promise<Array<{
  id: string; session_id: string; role: string; content: string; sequence: number;
}> | null> {
  if (!supabase || !(await isLoggedIn())) return null;
  const { data, error } = await supabase.from('messages')
    .select('*').eq('session_id', sessionId).order('sequence', { ascending: true });
  if (error) return null;
  return data;
}
