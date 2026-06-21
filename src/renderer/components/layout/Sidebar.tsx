import React, { useState } from 'react';
import { FiPlus, FiCpu } from 'react-icons/fi';
import Mascot from './Mascot';
import './Sidebar.css';

type AppState = 'idle' | 'thinking' | 'responding' | 'error' | 'sleeping' | 'greeting';

interface ProviderInfo {
  id: string;
  name: string;
  modelCount: number;
}

interface SidebarProps {
  open: boolean;
  onNewSession: () => void;
  claudeStatus: string;
  providers?: ProviderInfo[];
  onOpenProviders?: () => void;
  mascotState?: AppState;
  onMascotClick?: () => void;
}

function Sidebar({ open, onNewSession, claudeStatus, providers, onOpenProviders, mascotState = 'idle', onMascotClick }: SidebarProps) {
  const [providersOpen, setProvidersOpen] = useState(false);

  if (!open) {
    return (
      <div className="sidebar sidebar-collapsed">
        <div className="sidebar-collapsed-brand" title="Cloudy AI Coding Assistant">
          <Mascot state={mascotState} onClick={onMascotClick || (() => {})} size={20} silent />
        </div>
        <button className="sidebar-collapsed-new-chat" onClick={onNewSession} title="New Session">
          <FiPlus size={16} />
        </button>
        <div className="sidebar-collapsed-scroll">
          <div className="sidebar-collapsed-item" onClick={onOpenProviders} title="Providers">
            <FiCpu size={14} />
          </div>
        </div>
        <div className="sidebar-collapsed-status" title={claudeStatus}>
          <span className="sidebar-status-dot online" />
        </div>
      </div>
    );
  }

  return (
    <div className="sidebar">
      {/* Brand / Mascot */}
      <div className="sidebar-brand">
        <div className="sidebar-mascot">
          <Mascot state={mascotState} onClick={onMascotClick || (() => {})} size={32} silent />
        </div>
        <div className="sidebar-brand-text">
          <span className="sidebar-brand-name">Cloudy</span>
          <span className="sidebar-brand-sub">AI Coding Assistant</span>
        </div>
      </div>

      <div className="sidebar-new-chat-row">
        <button className="sidebar-new-chat" onClick={onNewSession}>
          <FiPlus size={14} />
          <span>New Session</span>
        </button>
      </div>

      <div className="sidebar-scroll">
        {/* Status */}
        <div className="sidebar-section">
          <div className="sidebar-status-row">
            <span className="sidebar-status-dot online" />
            <span className="sidebar-status-text">{claudeStatus}</span>
          </div>
        </div>

        {/* Providers */}
        <div className="sidebar-section">
          <div className="sidebar-section-header" onClick={() => setProvidersOpen(!providersOpen)}>
            <span>Providers</span>
            <button className="sidebar-add-btn" onClick={(e) => { e.stopPropagation(); onOpenProviders?.(); }} title="Add provider">
              <FiPlus size={12} />
            </button>
          </div>
          {providersOpen && (
            <div className="sidebar-section-body">
              {providers && providers.length > 0 ? providers.map(p => (
                <div key={p.id} className="sidebar-item" onClick={onOpenProviders}>
                  <FiCpu size={12} />
                  <span className="sidebar-item-title">{p.name}</span>
                  <span className="sidebar-badge">{p.modelCount}</span>
                </div>
              )) : (
                <div className="sidebar-item" onClick={onOpenProviders}>
                  <FiPlus size={12} />
                  <span className="sidebar-item-title" style={{ color: 'var(--text-muted)' }}>Add provider...</span>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export default Sidebar;
