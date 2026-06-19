import React, { useState, useEffect } from 'react';
import { FiCloud, FiLogIn, FiUserPlus, FiLogOut, FiCheck } from 'react-icons/fi';
import './SupabaseSettings.css';

function SupabaseSettings() {
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<'login' | 'signup'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [configured, setConfigured] = useState(false);
  const [loggedIn, setLoggedIn] = useState(false);
  const [loading, setLoading] = useState(false);
  const [msg, setMsg] = useState('');
  const [msgType, setMsgType] = useState<'ok' | 'err'>('ok');

  useEffect(() => {
    if (open) {
      window.cloudyAPI.supabaseStatus()
        .then((s: any) => { setConfigured(s.configured); setLoggedIn(s.loggedIn); });
    }
  }, [open]);

  const showMsg = (text: string, type: 'ok' | 'err' = 'ok') => { setMsg(text); setMsgType(type); };

  const handleLogin = async () => {
    if (!email || !password) { showMsg('Enter email and password', 'err'); return; }
    setLoading(true);
    const r = await window.cloudyAPI.supabaseLogin(email, password);
    if (r.success) { setLoggedIn(true); showMsg('Logged in!'); }
    else showMsg(r.error || 'Login failed', 'err');
    setLoading(false);
  };

  const handleSignUp = async () => {
    if (!email || !password) { showMsg('Enter email and password', 'err'); return; }
    if (password.length < 6) { showMsg('Password must be 6+ characters', 'err'); return; }
    setLoading(true);
    const r = await (window.cloudyAPI as any).supabaseSignUp?.(email, password);
    if (r?.success) {
      showMsg('Check your email! Confirmation link sent.');
      setTab('login');
    } else {
      showMsg(r?.error || 'Signup failed', 'err');
    }
    setLoading(false);
  };

  const handleLogout = async () => {
    await window.cloudyAPI.supabaseLogout();
    setLoggedIn(false); showMsg('Logged out');
  };

  return (
    <>
      <div className="sidebar-supabase-btn" onClick={() => setOpen(true)}>
        <FiCloud size={12} />
        <span>{loggedIn ? 'Sync on' : configured ? 'Sign in' : 'No cloud config'}</span>
        <span className={`supabase-dot ${loggedIn ? 'online' : configured ? 'configured' : ''}`} />
      </div>

      {open && (
        <div className="supabase-modal-overlay" onClick={() => setOpen(false)}>
          <div className="supabase-modal" onClick={e => e.stopPropagation()}>
            <div className="supabase-modal-header">
              <h3>Cloud Sync</h3>
              <button className="supabase-close" onClick={() => setOpen(false)}>×</button>
            </div>

            {!configured ? (
              <div className="supabase-not-configured">
                <p>Add to your <code>.env</code> file:</p>
                <pre>{`SUPABASE_URL=https://your-project.supabase.co
SUPABASE_ANON_KEY=eyJhbGciOi...`}</pre>
                <p className="supabase-hint">Then restart the app</p>
              </div>
            ) : !loggedIn ? (
              <>
                {msg && <div className={`supabase-msg ${msgType === 'err' ? 'error' : ''}`}>{msg}</div>}
                <div className="supabase-tabs">
                  <button className={`supabase-tab ${tab === 'login' ? 'active' : ''}`} onClick={() => { setTab('login'); setMsg(''); }}>Login</button>
                  <button className={`supabase-tab ${tab === 'signup' ? 'active' : ''}`} onClick={() => { setTab('signup'); setMsg(''); }}>Create Account</button>
                </div>
                <div className="supabase-section">
                  <label>Email</label>
                  <input placeholder="you@email.com" value={email} onChange={e => setEmail(e.target.value)} />
                </div>
                <div className="supabase-section">
                  <label>Password</label>
                  <input placeholder="••••••" value={password} onChange={e => setPassword(e.target.value)} type="password" />
                </div>
                {tab === 'login' ? (
                  <button className="supabase-btn primary" onClick={handleLogin} disabled={loading}>
                    <FiLogIn size={12} /> Login
                  </button>
                ) : (
                  <button className="supabase-btn primary" onClick={handleSignUp} disabled={loading}>
                    <FiUserPlus size={12} /> Create Account
                  </button>
                )}
                <p className="supabase-hint" style={{ marginTop: 8 }}>
                  {tab === 'signup' ? 'Confirmation email will be sent' : "Don't have an account? Create one above"}
                </p>
              </>
            ) : (
              <>
                {msg && <div className="supabase-msg">{msg}</div>}
                <div className="supabase-logged-in">
                  <FiCheck size={16} className="supabase-check" />
                  <span>You're logged in. Conversations sync automatically.</span>
                </div>
                <button className="supabase-btn danger" onClick={handleLogout} style={{ marginTop: 12 }}>
                  <FiLogOut size={12} /> Logout
                </button>
              </>
            )}

            <div className="supabase-status-row">
              <span className={`supabase-status ${configured ? 'ok' : ''}`}>
                {configured ? '●' : '○'} {configured ? 'Configured' : 'Add to .env'}
              </span>
              <span className={`supabase-status ${loggedIn ? 'ok' : ''}`}>
                {loggedIn ? '●' : '○'} {loggedIn ? 'Logged in' : 'Signed out'}
              </span>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

export default SupabaseSettings;
