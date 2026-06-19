import React, { useState, useEffect, useRef, useCallback } from 'react';
import Titlebar from './components/layout/Titlebar';
import Sidebar from './components/layout/Sidebar';
import InputBar from './components/layout/InputBar';
import StatusBar from './components/layout/StatusBar';
import EditorPanel from './components/layout/EditorPanel';
import TerminalPanel from './components/layout/TerminalPanel';
import MatrixRain from './components/effects/MatrixRain';
import type { Message, ContentBlock, StreamEvent } from './types/chat';
import { createEmptyMessage } from './types/chat';
import MessageList from './components/MessageList';
import './components/Chat.css';
import './styles/theme.css';
import './App.css';

type AppState = 'idle' | 'thinking' | 'responding' | 'error' | 'sleeping' | 'greeting';

declare global {
  interface Window {
    cloudyAPI: {
      sendMessageStream: (requestId: string, msg: string, cwd?: string, sessionId?: string) => void;
      onStreamEvent: (cb: (e: StreamEvent) => void) => void;
      removeStreamListener: () => void;
      pickDirectory: () => Promise<string | null>;
      getClaudeStatus: () => Promise<{ installed: boolean; path: string | null; version: string | null }>;
      minimizeWindow: () => void;
      maximizeWindow: () => void;
      closeWindow: () => void;
      listSessions: () => Promise<any[]>;
      getSessionMessages: (id: string) => Promise<any[]>;
      deleteSession: (id: string) => Promise<boolean>;
      configureSupabase: (url: string, key: string) => Promise<boolean>;
      supabaseSignUp: (email: string, password: string) => Promise<{ success: boolean; error?: string }>;
      supabaseLogin: (email: string, password: string) => Promise<{ success: boolean; error?: string }>;
      supabaseLogout: () => Promise<boolean>;
      supabaseStatus: () => Promise<{ configured: boolean; loggedIn: boolean }>;
      platform: string;
    };
  }
}

interface FileChange {
  file: string;
  additions: number;
  deletions: number;
  accepted: boolean;
}

const GREETINGS = ["Hi \u{1F44B}", "Howdy \u{1F920}", "Ready when you are \u{1F4BB}", "Whatcha need?", "Let's get to work.", "Ask me anything."];
let msgIdCounter = 1;
let reqIdCounter = 1;

function App() {
  const [appState, setAppState] = useState<AppState>('greeting');
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [editorOpen, setEditorOpen] = useState(false);
  const [terminalOpen, setTerminalOpen] = useState(false);
  const [terminalMax, setTerminalMax] = useState(false);
  const [workingDir, setWorkingDir] = useState('');
  const [mode, setMode] = useState('Standard');
  const [tokenCount, setTokenCount] = useState(0);
  const [costUsd, setCostUsd] = useState(0);
  const [sessionTime, setSessionTime] = useState(0);
  const [claudeStatus, setClaudeStatus] = useState('checking...');
  const [messages, setMessages] = useState<Message[]>([]);
  const [loading, setLoading] = useState(false);
  const [streamingMsgId, setStreamingMsgId] = useState<string | null>(null);
  const [matrixActive, setMatrixActive] = useState(false);
  const [cyberMode, setCyberMode] = useState(false);
  const [cleanMode, setCleanMode] = useState(false);
  const [greetingPhrase] = useState(() => GREETINGS[Math.floor(Math.random() * GREETINGS.length)]);
  const [showScrollPill, setShowScrollPill] = useState(false);
  const [fileChanges, setFileChanges] = useState<FileChange[]>([]);
  const [trusted, setTrusted] = useState(false);
  const [showTrustPrompt, setShowTrustPrompt] = useState(false);
  const [sessions, setSessions] = useState<Array<{ id: string; title: string; created_at: number; updated_at: number; message_count: number }>>([]);
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);

  const sessionIdRef = useRef<string | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const idleTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const thinkingStartRef = useRef<number>(0);
  const userScrolledRef = useRef(false);
  const greetingTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Trust prompt
  useEffect(() => {
    const t = setTimeout(() => setShowTrustPrompt(!trusted), 2000);
    return () => clearTimeout(t);
  }, [trusted]);

  // Load sessions from DB
  useEffect(() => {
    (window.cloudyAPI as any)?.listSessions?.().then((list: any[]) => {
      if (list) {
        setSessions(list.map((s: any) => ({
          id: s.id, title: s.title || 'Untitled',
          created_at: s.created_at, updated_at: s.updated_at,
          message_count: s.message_count || 0,
        })));
      }
    }).catch(() => {});
  }, []);

  // Start greeting → fade to idle
  useEffect(() => {
    if (appState === 'greeting') {
      greetingTimerRef.current = setTimeout(() => setAppState('idle'), 3000);
    }
    return () => { if (greetingTimerRef.current) clearTimeout(greetingTimerRef.current); };
  }, [appState]);

  // Timer
  useEffect(() => {
    const i = setInterval(() => setSessionTime(t => t + 1), 1000);
    return () => clearInterval(i);
  }, []);

  // Claude status
  useEffect(() => {
    window.cloudyAPI?.getClaudeStatus().then(s =>
      setClaudeStatus(s.installed ? `Claude ${s.version}` : 'not installed')
    ).catch(() => setClaudeStatus('error'));
  }, []);

  // Auto-scroll
  const autoScrollToBottom = useCallback(() => {
    if (!userScrolledRef.current && messagesEndRef.current) {
      messagesEndRef.current.scrollIntoView({ behavior: 'smooth' });
    }
  }, []);
  useEffect(() => { autoScrollToBottom(); }, [messages, autoScrollToBottom]);

  const handleChatScroll = useCallback(() => {
    const el = scrollRef.current; if (!el) return;
    const atBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
    userScrolledRef.current = !atBottom;
    setShowScrollPill(!atBottom);
  }, []);

  // Idle detection
  const resetIdleTimer = useCallback(() => {
    if (idleTimerRef.current) clearTimeout(idleTimerRef.current);
    if (appState === 'sleeping') setAppState('idle');
    idleTimerRef.current = setTimeout(() => { if (appState === 'idle') setAppState('sleeping'); }, 120000);
  }, [appState]);
  useEffect(() => {
    const onActivity = () => resetIdleTimer();
    window.addEventListener('keydown', onActivity); window.addEventListener('mousemove', onActivity);
    resetIdleTimer();
    return () => { window.removeEventListener('keydown', onActivity); window.removeEventListener('mousemove', onActivity); };
  }, [resetIdleTimer]);

  // Stream events
  useEffect(() => {
    if (!window.cloudyAPI) return;
    window.cloudyAPI.onStreamEvent((evt: StreamEvent) => {
      if (evt.type === 'text_delta') {
        setAppState('responding');
        setMessages(prev => prev.map(m => {
          if (m.id === streamingMsgId) {
            const blocks = [...m.content];
            const last = blocks[blocks.length - 1];
            if (last && last.type === 'text') {
              blocks[blocks.length - 1] = { ...last, text: last.text + (evt.text || '') };
            } else blocks.push({ type: 'text', text: evt.text || '' });
            return { ...m, content: blocks };
          }
          return m;
        }));
      } else if (evt.type === 'tool_start') {
        setMessages(prev => prev.map(m => {
          if (m.id === streamingMsgId) return {
            ...m, content: [...m.content, { type: 'tool_use' as const, id: evt.toolId || '', name: evt.toolName || '', input: '', state: 'running' as const }]
          };
          return m;
        }));
      } else if (evt.type === 'tool_delta') {
        setMessages(prev => prev.map(m => {
          if (m.id === streamingMsgId) {
            const blocks = [...m.content];
            for (let i = blocks.length - 1; i >= 0; i--) {
              const block = blocks[i];
              if (block.type === 'tool_use' && block.id === evt.toolId) {
                blocks[i] = { ...block, input: block.input + (evt.toolInput || '') };
                break;
              }
            }
            return { ...m, content: blocks };
          }
          return m;
        }));
      } else if (evt.type === 'tool_done') {
        setMessages(prev => prev.map(m => {
          if (m.id === streamingMsgId) return {
            ...m, content: m.content.map(b => b.type === 'tool_use' && b.id === evt.toolId ? { ...b, state: 'done' as const, input: JSON.stringify({ ...JSON.parse((b as any).input || '{}'), output: evt.toolOutput, error: evt.toolError }) } : b)
          };
          return m;
        }));
        // Track file changes
        const toolName = evt.toolName || '';
        if ((toolName === 'Write' || toolName === 'Edit') && evt.toolOutput) {
          const output = evt.toolOutput;
          const lines = output.split('\n').length;
          const adds = output.match(/^\+/gm)?.length || 0;
          const dels = output.match(/^-/gm)?.length || 0;
          const fileName = (messages.find(m => m.id === streamingMsgId)?.content
            .find(b => b.type === 'tool_use' && b.id === evt.toolId) as any)?.input || '';
          try {
            const parsed = JSON.parse(fileName);
            const path = parsed.file_path || parsed.filePath || '';
            if (path) {
              setFileChanges(prev => [...prev.filter(f => f.file !== path), {
                file: path, additions: adds > 0 ? adds : lines, deletions: dels, accepted: false,
              }]);
            }
          } catch {}
        }
      } else if (evt.type === 'complete') {
        setStreamingMsgId(null); setLoading(false); setAppState('idle');
        userScrolledRef.current = false;
        if (evt.sessionId) sessionIdRef.current = evt.sessionId;
        if (evt.costUsd) setCostUsd(c => c + evt.costUsd!);
      } else if (evt.type === 'error') {
        setStreamingMsgId(null); setLoading(false); setAppState('error');
        setTimeout(() => setAppState('idle'), 3000);
        setMessages(prev => prev.map(m => m.id === streamingMsgId ? { ...m, content: [...m.content, { type: 'text', text: `Error: ${evt.error}` }] } : m));
      }
    });
    return () => { window.cloudyAPI?.removeStreamListener(); };
  }, [streamingMsgId]);

  const handleSend = useCallback((text: string) => {
    if (!text.trim() || loading) return;
    const cmd = text.trim().toLowerCase();
    if (cmd === '/matrix') { setMatrixActive(true); setTimeout(() => setMatrixActive(false), 1500); return; }
    if (cmd === '/hello') { setAppState('greeting'); setTimeout(() => setAppState('idle'), 2500); return; }
    if (cmd === '/cyber') { setCyberMode(!cyberMode); setCleanMode(false); return; }
    if (cmd === '/clean') { setCleanMode(!cleanMode); setCyberMode(false); return; }
    if (cmd === '/sleep') { setAppState('sleeping'); return; }

    const userMsg: Message = { id: `msg-${++msgIdCounter}`, role: 'user', content: [{ type: 'text', text: text.trim() }], timestamp: Date.now() };
    const assistantId = `msg-${++msgIdCounter}`;
    setMessages(prev => [...prev, userMsg, createEmptyMessage('assistant', assistantId)]);
    setStreamingMsgId(assistantId); setLoading(true); setAppState('thinking');
    userScrolledRef.current = false;
    window.cloudyAPI.sendMessageStream(`req-${++reqIdCounter}`, text.trim(), workingDir || undefined, sessionIdRef.current || undefined);
  }, [loading, workingDir, cyberMode, cleanMode]);

  const handleStop = useCallback(() => { setStreamingMsgId(null); setLoading(false); setAppState('idle'); }, []);
  const handlePickDirectory = useCallback(async () => {
    const dir = await window.cloudyAPI.pickDirectory();
    if (dir) setWorkingDir(dir);
  }, []);
  const handleModeChange = useCallback(() => {
    const modes = ['Standard', 'Extended Context', 'Deep Think'];
    setMode(modes[(modes.indexOf(mode) + 1) % modes.length]);
  }, [mode]);

  const handleTrust = () => { setTrusted(true); setShowTrustPrompt(false); };
  const handleAcceptFile = (file: string) => {
    setFileChanges(prev => prev.map(f => f.file === file ? { ...f, accepted: true } : f));
  };

  const rootClass = `app-shell${cyberMode ? ' cyber-mode' : ''}${cleanMode ? ' clean-mode' : ''}`;

  return (
    <div className={rootClass}>
      <Titlebar appState={appState} onMascotClick={() => {}} onMinimize={() => window.cloudyAPI?.minimizeWindow()}
        onMaximize={() => window.cloudyAPI?.maximizeWindow()} onClose={() => window.cloudyAPI?.closeWindow()}
        onToggleSidebar={() => setSidebarOpen(!sidebarOpen)} sidebarOpen={sidebarOpen} />

      <div className="app-main">
        <Sidebar open={sidebarOpen} workingDir={workingDir}
          sessions={sessions.map(s => ({ id: s.id, title: s.title, date: 'Older', active: s.id === activeSessionId }))}
          onNewSession={() => { setMessages([]); setActiveSessionId(null); sessionIdRef.current = null; setAppState('greeting'); }}
          onSelectSession={async (id) => {
            setActiveSessionId(id);
            sessionIdRef.current = id;
            const msgs = await (window.cloudyAPI as any)?.getSessionMessages?.(id);
            if (msgs?.length) {
              const parsed = msgs.map((m: any) => ({
                id: m.id, role: m.role,
                content: JSON.parse(m.content || '[]'),
                timestamp: m.timestamp,
              }));
              setMessages(parsed);
            }
          }} onPickDirectory={handlePickDirectory} claudeStatus={claudeStatus} />

        <div className="center-panel">
          {/* Trust prompt */}
          {showTrustPrompt && (
            <div className="trust-prompt">
              <div className="trust-card">
                <h3>Trust this workspace?</h3>
                <p>Claude can read and edit files in <code>{workingDir || 'this directory'}</code>. Do you trust this folder?</p>
                <div className="trust-actions">
                  <button className="trust-btn accept" onClick={handleTrust}>Yes, trust folder</button>
                  <button className="trust-btn deny" onClick={() => setShowTrustPrompt(false)}>No, browse only</button>
                </div>
              </div>
            </div>
          )}

          {/* File change indicators */}
          {fileChanges.length > 0 && (
            <div className="file-changes-bar">
              {fileChanges.filter(f => !f.accepted).map(fc => (
                <div key={fc.file} className="file-change-item">
                  <span className="file-change-icon">{fc.additions > 0 ? '+' : ''}{fc.deletions > 0 ? '-' : ''}</span>
                  <span className="file-change-name">{fc.file}</span>
                  <span className="file-change-stats">+{fc.additions} -{fc.deletions}</span>
                  <button className="file-change-accept" onClick={() => handleAcceptFile(fc.file)}>Accept</button>
                </div>
              ))}
            </div>
          )}

          <div className="chat-area" ref={scrollRef} onScroll={handleChatScroll}>
            {messages.length === 0 ? (
              <div className="chat-empty">
                <MascotGreeting state={appState} phrase={greetingPhrase} />
                <h2>Cloudy</h2>
                <p>Your AI-powered desktop coding assistant</p>
              </div>
            ) : (
              <MessageList messages={messages} streamingId={streamingMsgId} appState={appState} />
            )}
            {loading && appState === 'thinking' && (
              <div className="think-indicator">
                <MascotMini state="thinking" />
                <span>Thinking</span>
                <span className="think-dots"><span className="dot d1">.</span><span className="dot d2">.</span><span className="dot d3">.</span></span>
              </div>
            )}
            <div ref={messagesEndRef} />
          </div>

          {showScrollPill && (
            <button className="scroll-pill" onClick={() => { userScrolledRef.current = false; autoScrollToBottom(); }}>↓ Jump to latest</button>
          )}

          <InputBar onSend={handleSend} onStop={handleStop} disabled={false} streaming={loading} mode={mode} onModeChange={handleModeChange} />

          {terminalOpen && <TerminalPanel visible={terminalOpen} onClose={() => setTerminalOpen(false)} onToggleMaximize={() => setTerminalMax(!terminalMax)} maximized={terminalMax} />}
        </div>
        {editorOpen && <EditorPanel visible={editorOpen} onClose={() => setEditorOpen(false)} />}
      </div>

      <StatusBar mode="bypass" model="deepseek-chat" effort="medium" tokens={tokenCount} cost={costUsd}
        sessionTime={sessionTime} hasTerminal={terminalOpen} hasEditor={editorOpen}
        onToggleTerminal={() => setTerminalOpen(!terminalOpen)} onToggleEditor={() => setEditorOpen(!editorOpen)} />
      <MatrixRain active={matrixActive} />
    </div>
  );
}

// Mini mascot for thinking indicator
function MascotMini({ state }: { state: string }) {
  return (
    <svg width="18" height="18" viewBox="0 0 32 32" fill="none" className={state === 'thinking' ? 'mascot-mini-think' : ''}>
      <ellipse cx="16" cy="17" rx="11" ry="10" fill="#818cf8" />
      <circle cx="12" cy="15" r="1.8" fill="#fff" />
      <circle cx="20" cy="15" r="1.8" fill="#fff" />
    </svg>
  );
}

// Inline mascot greeting
function MascotGreeting({ state, phrase }: { state: AppState; phrase: string }) {
  return (
    <div className={`mascot-greeting mascot-greet-${state}`}>
      <div className="mascot-greet-bubble">{phrase}</div>
      <svg width="48" height="48" viewBox="0 0 32 32" fill="none" className={state === 'greeting' ? 'mascot-wave' : ''}>
        <ellipse cx="16" cy="17" rx="11" ry="10" fill="url(#mg)" />
        <circle cx="12" cy="15" r="1.8" fill="#fff" /><circle cx="20" cy="15" r="1.8" fill="#fff" />
        <path d="M13 20 Q16 22 19 20" stroke="#fff" strokeWidth="1" fill="none" />
        <defs><linearGradient id="mg" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stopColor="#818cf8"/><stop offset="100%" stopColor="#6366f1"/></linearGradient></defs>
      </svg>
    </div>
  );
}

export default App;
