import React from 'react';
import { FiTerminal, FiCode, FiMaximize2 } from 'react-icons/fi';
import './StatusBar.css';

interface StatusBarProps {
  mode: string;
  model: string;
  effort: string;
  tokens: number;
  cost: number;
  sessionTime: number;
  hasTerminal: boolean;
  hasEditor: boolean;
  onToggleTerminal: () => void;
  onToggleEditor: () => void;
}

function StatusBar({ mode, model, effort, tokens, cost, sessionTime, hasTerminal, hasEditor, onToggleTerminal, onToggleEditor }: StatusBarProps) {
  const m = Math.floor(sessionTime / 60);
  const s = sessionTime % 60;

  return (
    <div className="status-bar">
      <div className="status-bar-left">
        <span className="status-item">{mode}</span>
        <span className="status-sep">|</span>
        <span className="status-item">{model}</span>
        <span className="status-sep">|</span>
        <span className="status-item">effort: {effort}</span>
      </div>
      <div className="status-bar-center" />
      <div className="status-bar-right">
        <span className="status-item">{tokens.toLocaleString()} tokens</span>
        <span className="status-sep">|</span>
        <span className="status-item">${cost.toFixed(4)}</span>
        <span className="status-item" style={{ marginLeft: 8 }}>{m}m {s.toString().padStart(2, '0')}s</span>
        <button className={`status-toggle ${hasTerminal ? 'active' : ''}`} onClick={onToggleTerminal} title="Toggle terminal (Ctrl+`)">
          <FiTerminal size={12} />
        </button>
        <button className={`status-toggle ${hasEditor ? 'active' : ''}`} onClick={onToggleEditor} title="Toggle editor (Ctrl+E)">
          <FiCode size={12} />
        </button>
      </div>
    </div>
  );
}

export default StatusBar;
