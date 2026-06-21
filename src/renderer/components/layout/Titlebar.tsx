import React from 'react';
import './Titlebar.css';

type AppState = 'idle' | 'thinking' | 'responding' | 'error' | 'sleeping' | 'greeting';

interface TitlebarProps {
  appState: AppState;
  onMascotClick: () => void;
  onMinimize: () => void;
  onMaximize: () => void;
  onClose: () => void;
  onToggleSidebar: () => void;
  sidebarOpen: boolean;
  isLoggedIn: boolean;
  userEmail: string;
  onLoginClick: () => void;
  onLogoutClick: () => void;
  onSettingsClick: () => void;
  workingDir: string;
  activeModel: string;
  activeProviderName: string;
  terminalReady: boolean;
}

function Titlebar({ appState, onToggleSidebar, sidebarOpen, isLoggedIn, userEmail, onLogoutClick, onLoginClick, onSettingsClick, onMinimize, onMaximize, onClose, workingDir, activeModel, activeProviderName, terminalReady }: TitlebarProps) {
  const statusColor: Record<string, string> = {
    idle: 'var(--green)', thinking: 'var(--amber)', responding: 'var(--blue)', error: 'var(--red)', sleeping: 'var(--text-muted)', greeting: 'var(--green)',
  };
  const statusLabels: Record<string, string> = {
    idle: 'Idle', thinking: 'Thinking', responding: 'Responding', error: 'Error', sleeping: 'Sleeping', greeting: 'Ready',
  };
  const isPulsing = appState === 'thinking' || appState === 'responding';

  return (
    <div className="titlebar">
      <div className="titlebar-left">
        <button className="titlebar-toggle" onClick={onToggleSidebar} title={sidebarOpen ? 'Close sidebar' : 'Open sidebar'}>
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="3" y="3" width="18" height="18" rx="2"/><line x1="9" y1="3" x2="9" y2="21"/></svg>
        </button>
        <span className="titlebar-logo">
          <img src="./icon.png" width="18" height="18" alt="Cloudy" className="titlebar-icon-img" />
          Cloudy
        </span>
      </div>

      <div className="titlebar-center" />

      <div className="titlebar-right">
        <div className="titlebar-model-info">
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z"/>
          </svg>
          <span className="titlebar-model-text">{activeProviderName}/{activeModel}</span>
        </div>

        <div className="titlebar-status">
          <span className={`titlebar-dot ${isPulsing ? 'pulsing' : ''}`} style={{ backgroundColor: statusColor[appState] }} />
          <span className="titlebar-status-label">{statusLabels[appState]}</span>
        </div>

        {isLoggedIn ? (
          <button className="titlebar-icon-btn" onClick={onLogoutClick} title={userEmail}>
            <span className="titlebar-avatar">{userEmail.charAt(0).toUpperCase()}</span>
          </button>
        ) : (
          <button className="titlebar-icon-btn" onClick={onLoginClick} title="Sign in">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4"/><polyline points="10 17 15 12 10 7"/><line x1="15" y1="12" x2="3" y2="12"/></svg>
          </button>
        )}

        <button className="titlebar-icon-btn" title="Settings" onClick={onSettingsClick}>
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>
        </button>

        <div className="titlebar-win-controls">
          <button onClick={onMinimize} title="Minimize">
            <svg width="12" height="12" viewBox="0 0 12 12"><rect x="1" y="5.5" width="10" height="1" fill="currentColor"/></svg>
          </button>
          <button onClick={onMaximize} title="Maximize">
            <svg width="12" height="12" viewBox="0 0 12 12"><rect x="1.5" y="1.5" width="9" height="9" rx="1" fill="none" stroke="currentColor" strokeWidth="1"/></svg>
          </button>
          <button onClick={onClose} title="Close" className="titlebar-close">
            <svg width="12" height="12" viewBox="0 0 12 12"><path d="M1 1l10 10M11 1L1 11" stroke="currentColor" strokeWidth="1.2"/></svg>
          </button>
        </div>
      </div>
    </div>
  );
}

export default Titlebar;
