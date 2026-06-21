import React from 'react';
import { FiTerminal, FiCode, FiSun, FiMoon } from 'react-icons/fi';
import './StatusBar.css';

interface StatusBarProps {
  mode: string;
  model: string;
  tokens: number;
  cost: number;
  sessionTime: number;
  hasTerminal: boolean;
  hasEditor: boolean;
  hasBrowser: boolean;
  lightMode: boolean;
  onToggleTerminal: () => void;
  onToggleEditor: () => void;
  onToggleBrowser: () => void;
  onToggleTheme: () => void;
  showInfo: boolean;
}

function StatusBar({ mode, model, tokens, cost, sessionTime, hasTerminal, hasEditor, hasBrowser, lightMode, onToggleTerminal, onToggleEditor, onToggleBrowser, onToggleTheme, showInfo }: StatusBarProps) {
  const m = Math.floor(sessionTime / 60);
  const s = sessionTime % 60;

  return (
    <div className="status-bar">
      {showInfo && (
        <div className="status-bar-left">
          <span className={`status-dot ${mode === 'live' ? 'online' : 'offline'}`} />
          <span className="status-item model" title={model}>{model}</span>
          <span className="status-sep">·</span>
          <span className="status-item time">{m}m {s.toString().padStart(2, '0')}s</span>
        </div>
      )}
      <div className="status-bar-spacer" />
      <div className="status-bar-right">
        <button className={`status-toggle ${lightMode ? 'active' : ''}`} onClick={onToggleTheme} title={lightMode ? 'Dark' : 'Light'}>
          {lightMode ? <FiSun size={10} /> : <FiMoon size={10} />}
        </button>
        <button className={`status-toggle ${hasBrowser ? 'active' : ''}`} onClick={onToggleBrowser} title="Browser (Ctrl+B)">
          <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="12" cy="12" r="10"/><line x1="2" y1="12" x2="22" y2="12"/><path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/></svg>
        </button>
        <button className={`status-toggle ${hasTerminal ? 'active' : ''}`} onClick={onToggleTerminal} title="Terminal (Ctrl+`)"><FiTerminal size={10} /></button>
        <button className={`status-toggle ${hasEditor ? 'active' : ''}`} onClick={onToggleEditor} title="Editor (Ctrl+E)"><FiCode size={10} /></button>
      </div>
    </div>
  );
}

export default StatusBar;
