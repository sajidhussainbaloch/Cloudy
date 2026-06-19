import React, { useState } from 'react';
import { FiPlus, FiSearch, FiChevronRight, FiChevronDown, FiFolder, FiCpu, FiMessageSquare, FiEdit2, FiTrash2 } from 'react-icons/fi';
import SupabaseSettings from './SupabaseSettings';
import './SupabaseSettings.css';
import './Sidebar.css';

interface SidebarProps {
  open: boolean;
  workingDir: string;
  sessions: { id: string; title: string; date: string; active: boolean }[];
  onNewSession: () => void;
  onSelectSession: (id: string) => void;
  onPickDirectory: () => void;
  claudeStatus: string;
}

function Sidebar({ open, workingDir, sessions, onNewSession, onSelectSession, onPickDirectory, claudeStatus }: SidebarProps) {
  const [sessionsOpen, setSessionsOpen] = useState(true);
  const [projectOpen, setProjectOpen] = useState(true);
  const [modelsOpen, setModelsOpen] = useState(true);
  const [search, setSearch] = useState('');
  const [contextMenu, setContextMenu] = useState<{ id: string; x: number; y: number } | null>(null);

  const todaySessions = sessions.filter(s => s.date === 'Today');
  const olderSessions = sessions.filter(s => s.date !== 'Today');

  const handleContextMenu = (e: React.MouseEvent, id: string) => {
    e.preventDefault();
    setContextMenu({ id, x: e.clientX, y: e.clientY });
  };

  if (!open) return <div className="sidebar sidebar-collapsed" />;

  return (
    <div className="sidebar" onClick={() => setContextMenu(null)}>
      <div className="sidebar-actions">
        <button className="sidebar-new-chat" onClick={onNewSession}>
          [ + New Chat ]
        </button>
        <div className="sidebar-search">
          <FiSearch size={12} />
          <input placeholder="Search chats..." value={search} onChange={e => setSearch(e.target.value)} />
        </div>
      </div>

      <div className="sidebar-scroll">
        {/* Sessions */}
        <div className="sidebar-section">
          <div className="sidebar-section-header" onClick={() => setSessionsOpen(!sessionsOpen)}>
            {sessionsOpen ? <FiChevronDown size={12} /> : <FiChevronRight size={12} />}
            <span>Sessions</span>
          </div>
          {sessionsOpen && (
            <div className="sidebar-section-body">
              {todaySessions.length > 0 && (
                <>
                  <div className="sidebar-group-label">— Today —</div>
                  {todaySessions.map(s => (
                    <div key={s.id} className={`sidebar-item ${s.active ? 'active' : ''}`} onClick={() => onSelectSession(s.id)} onContextMenu={e => handleContextMenu(e, s.id)}>
                      <FiMessageSquare size={12} />
                      <span className="sidebar-item-title" title={s.title}>{s.title}</span>
                      {s.active && <div className="sidebar-item-accent" />}
                    </div>
                  ))}
                </>
              )}
              {olderSessions.length > 0 && (
                <>
                  <div className="sidebar-group-label">— Older —</div>
                  {olderSessions.map(s => (
                    <div key={s.id} className={`sidebar-item`} onClick={() => onSelectSession(s.id)} onContextMenu={e => handleContextMenu(e, s.id)}>
                      <FiMessageSquare size={12} />
                      <span className="sidebar-item-title" title={s.title}>{s.title}</span>
                    </div>
                  ))}
                </>
              )}
              {sessions.length === 0 && (
                <div className="sidebar-empty">No sessions yet</div>
              )}
            </div>
          )}
        </div>

        {/* Project */}
        <div className="sidebar-section">
          <div className="sidebar-section-header" onClick={() => setProjectOpen(!projectOpen)}>
            {projectOpen ? <FiChevronDown size={12} /> : <FiChevronRight size={12} />}
            <span>Project</span>
          </div>
          {projectOpen && (
            <div className="sidebar-section-body">
              <div className="sidebar-item" onClick={onPickDirectory}>
                <FiFolder size={12} />
                <span className="sidebar-item-title">{workingDir ? workingDir.split(/[\\/]/).pop() || workingDir : 'Open folder...'}</span>
              </div>
            </div>
          )}
        </div>

        {/* Models */}
        <div className="sidebar-section">
          <div className="sidebar-section-header" onClick={() => setModelsOpen(!modelsOpen)}>
            {modelsOpen ? <FiChevronDown size={12} /> : <FiChevronRight size={12} />}
            <span>Models</span>
          </div>
          {modelsOpen && (
            <div className="sidebar-section-body">
              <div className="sidebar-item active">
                <FiCpu size={12} />
                <span className="sidebar-item-title">deepseek-chat</span>
                <span className="sidebar-badge">active</span>
              </div>
            </div>
          )}
        </div>

        {/* Status */}
        <div className="sidebar-section">
          <div className="sidebar-status-row">
            <span className="sidebar-status-dot online" />
            <span className="sidebar-status-text">{claudeStatus}</span>
          </div>
        </div>

        {/* Cloud Sync */}
        <div className="sidebar-section">
          <SupabaseSettings />
        </div>
      </div>

      {/* Context menu */}
      {contextMenu && (
        <div className="sidebar-context-menu" style={{ left: contextMenu.x, top: contextMenu.y }} onClick={e => e.stopPropagation()}>
          <div className="sidebar-context-item" onClick={() => setContextMenu(null)}><FiEdit2 size={12} /><span>Rename</span></div>
          <div className="sidebar-context-item" onClick={() => setContextMenu(null)}><span>📌 Pin to top</span></div>
          <div className="sidebar-context-item danger" onClick={() => setContextMenu(null)}><FiTrash2 size={12} /><span>Delete</span></div>
        </div>
      )}
    </div>
  );
}

export default Sidebar;
