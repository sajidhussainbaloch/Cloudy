import React, { useState, useEffect } from 'react';
import { FiLogIn, FiUserPlus, FiCheck, FiX } from 'react-icons/fi';
import './SupabaseSettings.css';

interface AuthModalProps {
  open: boolean;
  onClose: () => void;
  onLoginSuccess: (email: string) => void;
}

function AuthModal({ open, onClose, onLoginSuccess }: AuthModalProps) {
  const [tab, setTab] = useState<'login' | 'signup'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [msg, setMsg] = useState('');
  const [msgType, setMsgType] = useState<'ok' | 'err'>('ok');
  const [configured, setConfigured] = useState(false);

  useEffect(() => {
    if (open) {
      window.cloudyAPI.supabaseStatus().then((s: any) => setConfigured(s.configured));
    }
  }, [open]);

  const showMsg = (text: string, type: 'ok' | 'err' = 'ok') => { setMsg(text); setMsgType(type); };

  const handleLogin = async () => {
    if (!email || !password) { showMsg('Enter email and password', 'err'); return; }
    setLoading(true);
    const r = await window.cloudyAPI.supabaseLogin(email, password);
    if (r.success) { onLoginSuccess(email); onClose(); }
    else showMsg(r.error || 'Login failed', 'err');
    setLoading(false);
  };

  const handleSignUp = async () => {
    if (!email || !password) { showMsg('Enter email and password', 'err'); return; }
    if (password.length < 6) { showMsg('Password must be 6+ characters', 'err'); return; }
    setLoading(true);
    const r = await (window.cloudyAPI as any).supabaseSignUp?.(email, password);
    if (r?.success) {
      showMsg('Check your email for confirmation link.', 'ok');
      setTab('login');
    } else showMsg(r?.error || 'Signup failed', 'err');
    setLoading(false);
  };

  if (!open) return null;

  return (
    <div className="supabase-modal-overlay" onClick={onClose}>
      <div className="supabase-modal" onClick={e => e.stopPropagation()}>
        <div className="supabase-modal-header">
          <h3>Cloud Sync</h3>
          <button className="supabase-close" onClick={onClose}><FiX size={14} /></button>
        </div>

        {!configured ? (
          <div className="supabase-not-configured">
            <p>Supabase is not configured. Add credentials to <code>.env</code> and restart.</p>
          </div>
        ) : (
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
              <input placeholder="password" value={password} onChange={e => setPassword(e.target.value)} type="password" />
            </div>
            {tab === 'login' ? (
              <button className="supabase-btn primary" onClick={handleLogin} disabled={loading}><FiLogIn size={12} /> Login</button>
            ) : (
              <button className="supabase-btn primary" onClick={handleSignUp} disabled={loading}><FiUserPlus size={12} /> Create Account</button>
            )}
          </>
        )}
      </div>
    </div>
  );
}

export default AuthModal;
