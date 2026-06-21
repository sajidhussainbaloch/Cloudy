import React, { useState } from 'react';
import './SettingsModal.css';

interface SettingsModalProps {
  open: boolean;
  onClose: () => void;
  isLoggedIn: boolean;
  userEmail: string;
  onLoginClick: () => void;
  onLogoutClick: () => void;
  claudeStatus: string;
  proxyStatus: string;
  activeProvider: string;
  activeModel: string;
}

const TABS = ['General', 'Providers', 'Claude', 'Account', 'Shortcuts', 'About'];

function SettingsModal({ open, onClose, isLoggedIn, userEmail, onLoginClick, onLogoutClick, claudeStatus, proxyStatus, activeProvider, activeModel }: SettingsModalProps) {
  const [tab, setTab] = useState('General');

  if (!open) return null;

  return (
    <div className="settings-overlay" onClick={onClose}>
      <div className="settings-modal" onClick={e => e.stopPropagation()}>
        <div className="settings-header">
          <h3>Settings</h3>
          <button onClick={onClose} className="settings-close-btn">&times;</button>
        </div>

        <div className="settings-tabs">
          {TABS.map(t => (
            <button key={t} className={`settings-tab ${tab === t ? 'active' : ''}`} onClick={() => setTab(t)}>{t}</button>
          ))}
        </div>

        <div className="settings-body">
          {tab === 'General' && (
            <div className="settings-section">
              <div className="settings-row">
                <label>Theme</label>
                <span className="settings-value">Dark (default)</span>
              </div>
              <div className="settings-row">
                <label>Font</label>
                <span className="settings-value">Inter + JetBrains Mono</span>
              </div>
              <div className="settings-row">
                <label>Font Size</label>
                <span className="settings-value">13px base</span>
              </div>
              <div className="settings-row">
                <label>Default Directory</label>
                <span className="settings-value">Last used project</span>
              </div>
            </div>
          )}

          {tab === 'Providers' && (
            <div className="settings-section">
              <div className="settings-row">
                <label>Active Provider</label>
                <span className="settings-value">{activeProvider} / {activeModel}</span>
              </div>
              <div className="settings-row">
                <label>Proxy</label>
                <span className="settings-value">{proxyStatus}</span>
              </div>
              <p className="settings-hint">Use the [+] button in the input bar to add or manage providers.</p>
            </div>
          )}

          {tab === 'Claude' && (
            <div className="settings-section">
              <div className="settings-row">
                <label>Status</label>
                <span className="settings-value">{claudeStatus}</span>
              </div>
              <div className="settings-row">
                <label>Model</label>
                <span className="settings-value">claude-sonnet-4-20250514</span>
              </div>
              <div className="settings-row">
                <label>Max Turns</label>
                <span className="settings-value">15</span>
              </div>
              <div className="settings-row">
                <label>Permission Mode</label>
                <span className="settings-value">bypassPermissions</span>
              </div>
            </div>
          )}

          {tab === 'Account' && (
            <div className="settings-section">
              {isLoggedIn ? (
                <>
                  <div className="settings-row">
                    <label>Email</label>
                    <span className="settings-value">{userEmail}</span>
                  </div>
                  <div className="settings-row">
                    <label>Status</label>
                    <span className="settings-value" style={{ color: 'var(--success)' }}>Logged in</span>
                  </div>
                  <p className="settings-hint">Conversations sync automatically to Supabase.</p>
                  <button className="settings-btn danger" onClick={onLogoutClick}>Logout</button>
                </>
              ) : (
                <>
                  <p className="settings-hint">Sign in to sync your conversations across devices with Supabase.</p>
                  <button className="settings-btn primary" onClick={onLoginClick}>Sign in / Create account</button>
                </>
              )}
            </div>
          )}

          {tab === 'Shortcuts' && (
            <div className="settings-section">
              <div className="settings-row"><label>Ctrl + `</label><span className="settings-value">Toggle Terminal</span></div>
              <div className="settings-row"><label>Ctrl + E</label><span className="settings-value">Toggle Editor</span></div>
              <div className="settings-row"><label>Ctrl + ,</label><span className="settings-value">Open Settings</span></div>
              <div className="settings-row"><label>Ctrl + B</label><span className="settings-value">Toggle Sidebar</span></div>
              <div className="settings-row"><label>Enter</label><span className="settings-value">Send message</span></div>
              <div className="settings-row"><label>Shift + Enter</label><span className="settings-value">New line</span></div>
            </div>
          )}

          {tab === 'About' && (
            <div className="settings-section">
              <div className="settings-row"><label>App</label><span className="settings-value">Cloudy</span></div>
              <div className="settings-row"><label>Version</label><span className="settings-value">0.1.0</span></div>
              <div className="settings-row"><label>Electron</label><span className="settings-value">35.6</span></div>
              <div className="settings-row"><label>React</label><span className="settings-value">19.1</span></div>
              <div className="settings-row"><label>Claude Code</label><span className="settings-value">CLI v2.1+</span></div>
              <div className="settings-row"><label>License</label><span className="settings-value">MIT</span></div>
              <p className="settings-hint">Cloudy wraps Claude Code CLI in a desktop GUI with multi-provider support.</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export default SettingsModal;
