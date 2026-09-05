import React, { useState, useEffect, useRef, useCallback } from 'react';

import Titlebar from './components/layout/Titlebar';
import Sidebar from './components/layout/Sidebar';
import ProviderModal from './components/layout/ProviderModal';
import SettingsModal from './components/layout/SettingsModal';
import AuthModal from './components/layout/AuthModal';
import StatusBar from './components/layout/StatusBar';
import EditorPanel from './components/layout/EditorPanel';
import TerminalPanel from './components/layout/TerminalPanel';

import TerminalView from './components/layout/TerminalView';
import MatrixRain from './components/effects/MatrixRain';
import './styles/theme.css';
import './App.css';

type AppState = 'idle' | 'thinking' | 'responding' | 'error' | 'sleeping' | 'greeting';

declare global {
  interface Window {
    cloudyAPI: {
      spawnTerminal: (params?: { cwd?: string; providerId?: string; modelName?: string; cols?: number; rows?: number }) => Promise<boolean>;
      writeToTerminal: (data: string) => Promise<boolean>;
      resizeTerminal: (cols: number, rows: number) => Promise<boolean>;
      killTerminal: () => Promise<boolean>;
      restartTerminal: (params?: { cwd?: string; providerId?: string; modelName?: string; cols?: number; rows?: number }) => Promise<boolean>;
      getTerminalStatus: () => Promise<boolean>;
      onTerminalData: (cb: (e: { type: string; data?: string; code?: number; error?: string; cwd?: string }) => void) => void;
      removeTerminalListener: () => void;
      listClaudeSessions: (cwd: string) => Promise<any[]>;
      watchClaudeSessions: (cwd: string) => Promise<boolean>;
      unwatchClaudeSessions: (cwd: string) => Promise<boolean>;
      onSessionsUpdated: (cb: (sessions: any[]) => void) => void;
      removeSessionsListener: () => void;
      pickDirectory: () => Promise<string | null>;
      getClaudeStatus: () => Promise<{ installed: boolean; path: string | null; version: string | null }>;
      minimizeWindow: () => void;
      maximizeWindow: () => void;
      closeWindow: () => void;
      listSessions: () => Promise<any[]>;
      deleteSession: (id: string) => Promise<boolean>;
      saveSession: (data: { id: string; title: string; cwd: string; modelId?: string; providerId?: string }) => Promise<boolean>;
      updateSession: (data: { id: string; title?: string }) => Promise<boolean>;
      supabaseSignUp: (email: string, password: string) => Promise<{ success: boolean; error?: string }>;
      supabaseLogin: (email: string, password: string) => Promise<{ success: boolean; error?: string }>;
      supabaseLogout: () => Promise<boolean>;
      supabaseStatus: () => Promise<{ configured: boolean; loggedIn: boolean }>;
      saveSetting: (key: string, value: string) => Promise<void>;
      getSetting: (key: string) => Promise<string | null>;
      saveProvider: (data: { name: string; baseUrl: string; apiKey: string; models: Array<{ name: string; supportsVision?: boolean; contextWindow?: number }> }) => Promise<any>;
      listProviders: () => Promise<Array<{ id: string; name: string; base_url: string; created_at: number }>>;
      deleteProvider: (id: string) => Promise<boolean>;
      getProviderModels: (providerId: string) => Promise<Array<{ id: string; provider_id: string; name: string; supports_vision: number; context_window: number }>>;
      getAllModels: () => Promise<Array<{ id: string; provider_id: string; name: string; supports_vision: number; context_window: number; provider_name: string }>>;
      activateProvider: (data: { providerId: string; modelName: string; cwd?: string }) => Promise<{ success: boolean; provider?: string; model?: string; error?: string }>;
      listRemoteModels: (data: { baseUrl: string; apiKey: string }) => Promise<string[]>;
      updateModelStatus: (data: { providerId: string; modelName: string; status: string }) => Promise<boolean>;
      getModelStatuses: (providerId: string) => Promise<Record<string, string>>;
      getProxyStatus: () => Promise<any>;
      updateProxy: (config: any) => Promise<any>;
      getHomeDir: () => Promise<string>;
      checkDirExists: (dirPath: string) => Promise<boolean>;
      mcpSetSelectedElement: (info: unknown) => void;
      mcpExecResult: (id: string, result: unknown, error: string | null) => void;
      mcpScreenshotResult: (id: string, data: string | null, error: string | null) => void;
      onMcpExecuteJs: (callback: (data: { id: string; code: string }) => void) => void;
      removeMcpExecuteJsListener: () => void;
      onMcpCaptureScreenshot: (callback: (data: { id: string }) => void) => void;
      removeMcpCaptureScreenshotListener: () => void;
      mcpSetVisionCapability: (vision: boolean) => Promise<boolean>;
      ensureMcpConfig: (cwd: string) => Promise<boolean>;
      platform: string;
      browserOpen: () => Promise<boolean>;
      browserClose: () => Promise<boolean>;
      browserIsOpen: () => Promise<boolean>;
    };
  }
}

function App() {
  const [appState, setAppState] = useState<AppState>('greeting');
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [editorOpen, setEditorOpen] = useState(false);
  const [terminalOpen, setTerminalOpen] = useState(false);
  const [terminalMax, setTerminalMax] = useState(false);
  const [browserOpen, setBrowserOpen] = useState(false);
  const [workingDir, setWorkingDir] = useState('');
  const [sessionTime, setSessionTime] = useState(0);
  const [claudeStatus, setClaudeStatus] = useState('checking...');
  const [terminalReady, setTerminalReady] = useState(false);
  const [matrixActive, setMatrixActive] = useState(false);
  const [sessionActive, setSessionActive] = useState(false);

  // Providers
  const [providers, setProviders] = useState<Array<{ id: string; name: string; base_url: string }>>([]);
  const [providerModels, setProviderModels] = useState<Array<{ id: string; provider_id: string; name: string; provider_name: string; supports_vision: number; context_window: number }>>([]);
  const [activeProvider, setActiveProvider] = useState({ id: 'deepseek', name: 'DeepSeek' });
  const [activeModel, setActiveModel] = useState('deepseek-chat');
  const [modelStatuses, setModelStatuses] = useState<Record<string, string>>({});
  const [providerModalOpen, setProviderModalOpen] = useState(false);

  // Refs so callbacks can read current values without causing re-creation
  const activeProviderRef = useRef(activeProvider);
  const activeModelRef = useRef(activeModel);
  activeProviderRef.current = activeProvider;
  activeModelRef.current = activeModel;
  const [settingsOpen, setSettingsOpen] = useState(false);

  // Auth
  const [supabaseLoggedIn, setSupabaseLoggedIn] = useState(false);
  const [supabaseEmail, setSupabaseEmail] = useState('');
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [lightMode, setLightMode] = useState(false);
  const [autoMcpEnabled, setAutoMcpEnabled] = useState(true);

  // ── Theme ──────────────────────────────────
  useEffect(() => {
    document.documentElement.classList.toggle('light-mode', lightMode);
    window.cloudyAPI?.saveSetting?.('light_mode', lightMode ? '1' : '0').catch(() => {});
  }, [lightMode]);

  useEffect(() => {
    window.cloudyAPI?.getSetting?.('light_mode').then((v: string | null) => {
      if (v === '1') setLightMode(true);
    }).catch(() => {});
  }, []);

  // ── Session timer ──────────────────────────
  useEffect(() => {
    const i = setInterval(() => setSessionTime(t => t + 1), 1000);
    return () => clearInterval(i);
  }, []);

  // ── Idle detection ─────────────────────────
  const idleTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const resetIdleTimer = useCallback(() => {
    if (idleTimerRef.current) clearTimeout(idleTimerRef.current);
    if (appState === 'sleeping') setAppState('idle');
    idleTimerRef.current = setTimeout(() => { if (appState === 'idle') setAppState('sleeping'); }, 120000);
  }, [appState]);

  useEffect(() => {
    const onActivity = () => resetIdleTimer();
    window.addEventListener('keydown', onActivity);
    window.addEventListener('mousemove', onActivity);
    resetIdleTimer();
    return () => {
      window.removeEventListener('keydown', onActivity);
      window.removeEventListener('mousemove', onActivity);
    };
  }, [resetIdleTimer]);

  // ── Greeting auto-dismiss ──────────────────
  useEffect(() => {
    if (appState === 'greeting') {
      const t = setTimeout(() => setAppState('idle'), 3000);
      return () => clearTimeout(t);
    }
  }, [appState]);

  // ── Initial load ───────────────────────────
  useEffect(() => {
    window.cloudyAPI?.getClaudeStatus().then(s =>
      setClaudeStatus(s.installed ? `Claude ${s.version}` : 'not installed')
    ).catch(() => setClaudeStatus('error'));

    // Always default to home directory
    window.cloudyAPI?.getHomeDir().then((home: string) => {
      if (home) setWorkingDir(home);
    }).catch(() => {});

    window.cloudyAPI?.getSetting?.('auto_mcp_enabled').then((v: string | null) => {
      if (v !== null) setAutoMcpEnabled(v === '1');
    }).catch(() => {});

    window.cloudyAPI?.getSetting?.('last_provider').then((json: string | null) => {
      if (json) try { const p = JSON.parse(json); setActiveProvider(p); } catch {}
    }).catch(() => {});

    window.cloudyAPI?.getSetting?.('last_model').then((model: string | null) => {
      if (model) setActiveModel(model);
    }).catch(() => {});

    window.cloudyAPI?.supabaseStatus().then((s: any) => {
      setSupabaseLoggedIn(s?.loggedIn || false);
    }).catch(() => {});

    refreshProviders();
  }, []);

  // ── Data refresh ───────────────────────────
  const refreshProviders = useCallback(async () => {
    const list = await window.cloudyAPI.listProviders();
    if (list) setProviders(list.map((p: any) => ({ id: p.id, name: p.name, base_url: p.base_url })));
    const allModels = await window.cloudyAPI.getAllModels();
    if (allModels) setProviderModels(allModels);
  }, []);

  // ── Keyboard shortcuts ─────────────────────
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.ctrlKey && e.key === '`') { e.preventDefault(); setTerminalOpen(t => !t); }
      else if (e.ctrlKey && e.key === 'e') { e.preventDefault(); setEditorOpen(t => !t); }
      else if (e.ctrlKey && e.key === 'b') { e.preventDefault(); toggleBrowser(); }
      else if (e.ctrlKey && e.key === ',') { e.preventDefault(); setSettingsOpen(true); }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, []);

  // Sync browserOpen state with actual window state
  useEffect(() => {
    const t = setInterval(async () => {
      const isOpen = await window.cloudyAPI?.browserIsOpen();
      setBrowserOpen(!!isOpen);
    }, 2000);
    return () => clearInterval(t);
  }, []);

  // ── Browser external window ───────────────
  const toggleBrowser = useCallback(async () => {
    const open = await window.cloudyAPI?.browserIsOpen();
    if (open) {
      await window.cloudyAPI?.browserClose();
      setBrowserOpen(false);
    } else {
      await window.cloudyAPI?.browserOpen();
      setBrowserOpen(true);
    }
  }, []);

  // ── Actions ────────────────────────────────
  const handlePickDirectory = useCallback(async () => {
    const dir = await window.cloudyAPI.pickDirectory();
    if (dir) {
      setWorkingDir(dir);

      if (autoMcpEnabled) {
        window.cloudyAPI?.ensureMcpConfig(dir).catch(() => {});
      }

      if (!sessionActive) {
        await window.cloudyAPI.restartTerminal({ cwd: dir, providerId: activeProvider.id, modelName: activeModel });
        setTerminalReady(true);
      }
    }
  }, [activeProvider.id, activeModel, sessionActive, autoMcpEnabled]);

  const cleanTitle = (raw: string): string => {
    let t = raw.trim().replace(/[.,!?;:]+$/, '');
    if (t.length > 42) t = t.slice(0, 39) + '...';
    return t || raw.slice(0, 42);
  };

  const handleFirstPrompt = useCallback(async (_text: string) => {
    // no-op: session auto-rename removed with session tracking
  }, []);

  const handleTerminalReady = useCallback(() => {
    setTerminalReady(true);
    setAppState('idle');
    // Mark current model as verified on successful terminal start
    const pid = activeProviderRef.current.id;
    const mn = activeModelRef.current;
    window.cloudyAPI?.updateModelStatus({ providerId: pid, modelName: mn, status: 'verified' }).catch(() => {});
  }, []);

  const handleTerminalExit = useCallback((code: number) => {
    setTerminalReady(false);
  }, []);

  const handleNewSession = useCallback(async () => {
    setSessionActive(false);
    setTerminalReady(false);
    await window.cloudyAPI?.killTerminal();
    setAppState('greeting');
    setTimeout(() => setAppState('idle'), 2500);
  }, []);

  const handlePickModel = useCallback(async (providerId: string, providerName: string, modelName: string) => {
    const dir = workingDir || '';
    setActiveProvider({ id: providerId, name: providerName });
    setActiveModel(modelName);
    setSessionActive(true);

    // Pass vision capability to MCP server
    const model = providerModels.find(m => m.name === modelName && m.provider_id === providerId);
    const supportsVision = model ? !!(model.supports_vision) : true;
    window.cloudyAPI?.mcpSetVisionCapability(supportsVision).catch(() => {});

    await window.cloudyAPI.activateProvider({ providerId, modelName, cwd: dir || undefined });

    // Auto-create .mcp.json if enabled and not home dir
    if (autoMcpEnabled && dir) {
      window.cloudyAPI?.ensureMcpConfig(dir).catch(() => {});
    }

    setTerminalReady(true);
  }, [workingDir, providerModels, autoMcpEnabled]);

  const handleModelSelect = useCallback(async (providerId: string, providerName: string, modelName: string) => {
    setActiveProvider({ id: providerId, name: providerName });
    setActiveModel(modelName);

    // Update MCP server with vision capability
    const model = providerModels.find(m => m.name === modelName && m.provider_id === providerId);
    const supportsVision = model ? !!(model.supports_vision) : false;
    window.cloudyAPI?.mcpSetVisionCapability(supportsVision).catch(() => {});

    try {
      const result = await window.cloudyAPI.activateProvider({ providerId, modelName });
      if (!result.success) {
        setActiveProvider({ id: 'deepseek', name: 'DeepSeek' });
        setActiveModel('deepseek-chat');
      }
    } catch {
      setActiveProvider({ id: 'deepseek', name: 'DeepSeek' });
      setActiveModel('deepseek-chat');
    }

    window.cloudyAPI.saveSetting('last_provider', JSON.stringify({ id: providerId, name: providerName })).catch(() => {});
    window.cloudyAPI.saveSetting('last_model', modelName).catch(() => {});
  }, [providerModels]);

  const handleProviderChange = useCallback((e: React.ChangeEvent<HTMLSelectElement>) => {
    const pid = e.target.value;
    const p = providers.find(p => p.id === pid);
    if (!p) return;
    const firstModel = providerModels.find(m => m.provider_id === pid);
    if (firstModel) {
      handleModelSelect(pid, p.name, firstModel.name);
    }
  }, [providers, providerModels, handleModelSelect]);

  const handleModelChange = useCallback((e: React.ChangeEvent<HTMLSelectElement>) => {
    const modelName = e.target.value;
    const model = providerModels.find(m => m.name === modelName && m.provider_id === activeProvider.id);
    if (model) {
      handleModelSelect(model.provider_id, model.provider_name, model.name);
    }
  }, [providerModels, activeProvider.id, handleModelSelect]);

  // Load model statuses when provider changes
  useEffect(() => {
    window.cloudyAPI?.getModelStatuses(activeProvider.id).then(s => {
      if (s) setModelStatuses(s);
    }).catch(() => {});
  }, [activeProvider.id]);

  // Auto-select first provider when none is saved
  useEffect(() => {
    if (providers.length === 0) return;
    const exists = providers.some(p => p.id === activeProvider.id);
    if (!exists) {
      const first = providers[0];
      setActiveProvider({ id: first.id, name: first.name });
      const firstModel = providerModels.find(m => m.provider_id === first.id);
      if (firstModel) setActiveModel(firstModel.name);
    }
  }, [providers, providerModels]);

  const handleProviderSave = useCallback(async (data: { name: string; baseUrl: string; apiKey: string; models: Array<{ name: string; supportsVision: boolean; contextWindow: number }> }) => {
    const result = await window.cloudyAPI.saveProvider(data);
    await refreshProviders();
    setProviderModalOpen(false);
    if (result?.id && data.models.length > 0) {
      handleModelSelect(result.id, data.name, data.models[0].name);
    }
  }, [refreshProviders, handleModelSelect]);

  const handleDeleteProvider = useCallback(async (id: string) => {
    await window.cloudyAPI.deleteProvider(id);
    await refreshProviders();
  }, [refreshProviders]);

  // ── Auth ───────────────────────────────────
  const handleLoginClick = useCallback(() => setAuthModalOpen(true), []);
  const handleLogoutClick = useCallback(async () => {
    await window.cloudyAPI.supabaseLogout();
    setSupabaseLoggedIn(false);
    setSupabaseEmail('');
  }, []);

  const handleMascotClick = useCallback(async () => {
    setAppState('greeting');
    setTimeout(() => setAppState('idle'), 2500);
  }, []);

  return (
    <div className="app-shell">
      <Titlebar
        appState={appState}
        onMascotClick={handleMascotClick}
        onMinimize={() => window.cloudyAPI?.minimizeWindow()}
        onMaximize={() => window.cloudyAPI?.maximizeWindow()}
        onClose={() => window.cloudyAPI?.closeWindow()}
        onToggleSidebar={() => setSidebarOpen(!sidebarOpen)}
        sidebarOpen={sidebarOpen}
        isLoggedIn={supabaseLoggedIn}
        userEmail={supabaseEmail}
        onLoginClick={handleLoginClick}
        onLogoutClick={handleLogoutClick}
        onSettingsClick={() => setSettingsOpen(true)}
        workingDir={workingDir}
        activeModel={activeModel}
        activeProviderName={activeProvider.name}
        terminalReady={terminalReady}
      />

      <div className="app-main">
        <Sidebar
          open={sidebarOpen}
          onNewSession={handleNewSession}
          claudeStatus={claudeStatus}
          providers={providers.map(p => ({ id: p.id, name: p.name, modelCount: providerModels.filter(m => m.provider_id === p.id).length }))}
          onOpenProviders={() => setProviderModalOpen(true)}
          mascotState={appState}
          onMascotClick={handleMascotClick}
        />

        <div className="center-panel">
          {/* Compact action bar */}
          <div className="action-bar">
            <div className="action-bar-left">
              {providers.length === 0 && (
                <span className="toolbar-no-provider" onClick={() => setProviderModalOpen(true)}>
                  No provider — add one
                </span>
              )}
              {!terminalReady && providers.length > 0 && (
                <span className="toolbar-status starting">Starting Claude...</span>
              )}
              {terminalReady && providers.length > 0 && (
                <span className="toolbar-status ready">Ready</span>
              )}
            </div>
            <div className="action-bar-right">
              <button className="toolbar-icon-btn" onClick={() => setProviderModalOpen(true)} title="Manage providers">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z"/>
                </svg>
              </button>
              <button className="toolbar-icon-btn" onClick={toggleBrowser} title="Toggle browser (Ctrl+B)">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <circle cx="12" cy="12" r="10"/><line x1="2" y1="12" x2="22" y2="12"/>
                  <path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/>
                </svg>
              </button>
              <button className="toolbar-icon-btn" onClick={async () => {
                await window.cloudyAPI.killTerminal();
                await window.cloudyAPI.spawnTerminal({ cwd: workingDir || undefined, providerId: activeProvider.id, modelName: activeModel });
                setTerminalReady(true);
              }} title="Restart Claude">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <polyline points="23 4 23 10 17 10"/><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"/>
                </svg>
              </button>
            </div>
          </div>

          <div className="chat-area">
            {!sessionActive ? (
              <StartScreen
                providers={providers}
                providerModels={providerModels}
                modelStatuses={modelStatuses}
                workingDir={workingDir}
                autoMcpEnabled={autoMcpEnabled}
                onPickModel={handlePickModel}
                onPickDirectory={handlePickDirectory}
                onOpenProviders={() => setProviderModalOpen(true)}
                onToggleAutoMcp={() => {
                  const next = !autoMcpEnabled;
                  setAutoMcpEnabled(next);
                  window.cloudyAPI?.saveSetting('auto_mcp_enabled', next ? '1' : '0').catch(() => {});
                }}
              />
            ) : (
              <TerminalView
                onReady={handleTerminalReady}
                onExit={handleTerminalExit}
                onFirstPrompt={handleFirstPrompt}
                providerId={activeProvider.id}
                modelName={activeModel}
                workingDir={workingDir}
              />
            )}
          </div>

          {terminalOpen && (
            <TerminalPanel
              visible={terminalOpen}
              onClose={() => setTerminalOpen(false)}
              onToggleMaximize={() => setTerminalMax(!terminalMax)}
              maximized={terminalMax}
            />
          )}
        </div>

        {/* Editor panel (Ctrl+E) */}
        {editorOpen && (
          <EditorPanel visible={editorOpen} onClose={() => setEditorOpen(false)} />
        )}
      </div>

      <StatusBar
        mode={terminalReady ? 'live' : 'offline'}
        model={`${activeProvider.name} / ${activeModel}`}
        tokens={0}
        cost={0}
        sessionTime={sessionTime}
        hasTerminal={terminalOpen}
        hasEditor={editorOpen}
        hasBrowser={browserOpen}
        lightMode={lightMode}
        onToggleTerminal={() => setTerminalOpen(!terminalOpen)}
        onToggleEditor={() => setEditorOpen(!editorOpen)}
        onToggleBrowser={toggleBrowser}
        onToggleTheme={() => setLightMode(!lightMode)}
        showInfo={sessionActive}
      />

      <MatrixRain active={matrixActive} />

      <ProviderModal
        open={providerModalOpen}
        onClose={() => setProviderModalOpen(false)}
        onSave={handleProviderSave}
        onDelete={handleDeleteProvider}
        savedProviders={providers.map(p => ({ id: p.id, name: p.name, baseUrl: p.base_url, apiKey: '' }))}
        onRefresh={refreshProviders}
      />

      <SettingsModal
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        isLoggedIn={supabaseLoggedIn}
        userEmail={supabaseEmail}
        onLoginClick={() => { setSettingsOpen(false); setSidebarOpen(true); }}
        onLogoutClick={handleLogoutClick}
        claudeStatus={claudeStatus}
        proxyStatus={`${activeProvider.name} / ${activeModel}`}
        activeProvider={activeProvider.name}
        activeModel={activeModel}
      />

      <AuthModal
        open={authModalOpen}
        onClose={() => setAuthModalOpen(false)}
        onLoginSuccess={(email: string) => { setSupabaseLoggedIn(true); setSupabaseEmail(email); }}
      />
    </div>
  );
}

// ── Start Screen ──────────────────────────────
interface StartScreenProps {
  providers: Array<{ id: string; name: string; base_url: string }>;
  providerModels: Array<{ id: string; provider_id: string; name: string; provider_name: string; supports_vision: number; context_window: number }>;
  modelStatuses: Record<string, string>;
  workingDir: string;
  autoMcpEnabled: boolean;
  onPickModel: (providerId: string, providerName: string, modelName: string) => void;
  onPickDirectory: () => void;
  onOpenProviders: () => void;
  onToggleAutoMcp: () => void;
}

function StartScreen({ providers, providerModels, modelStatuses, workingDir, autoMcpEnabled, onPickModel, onPickDirectory, onOpenProviders, onToggleAutoMcp }: StartScreenProps) {
  const [selectedProviderId, setSelectedProviderId] = useState<string | null>(null);
  const [selectedModelName, setSelectedModelName] = useState<string | null>(null);

  const filteredModels = selectedProviderId
    ? providerModels.filter(m => m.provider_id === selectedProviderId)
    : [];

  const selectedProvider = selectedProviderId
    ? providers.find(p => p.id === selectedProviderId)
    : null;

  const handleProviderChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    setSelectedProviderId(e.target.value || null);
    setSelectedModelName(null);
  };

  const handleStart = () => {
    if (!selectedProviderId || !selectedModelName || !selectedProvider) return;
    onPickModel(selectedProviderId, selectedProvider.name, selectedModelName);
  };

  if (providers.length === 0) {
    return (
      <div className="start-screen">
        <div className="start-logo">
          <svg width="100" height="100" viewBox="0 0 690 690" xmlns="http://www.w3.org/2000/svg">
            <defs>
              <filter id="ss-glow"><feDropShadow dx="0" dy="8" stdDeviation="16" floodColor="#8B5CF6" floodOpacity="0.35"/></filter>
            </defs>
            <g transform="translate(345,345)" filter="url(#ss-glow)">
              <circle cx="0" cy="0" r="148" fill="none" stroke="#8B5CF6" strokeWidth="28" strokeLinecap="round" strokeDasharray="820 1000" transform="rotate(-108)">
                <animateTransform attributeName="transform" type="rotate" from="-108" to="252" dur="20s" repeatCount="indefinite"/>
              </circle>
              <circle cx="0" cy="0" r="148" fill="none" stroke="#A78BFA" strokeWidth="8" strokeLinecap="round" strokeDasharray="72 1000" strokeDashoffset="-836" transform="rotate(-108)">
                <animateTransform attributeName="transform" type="rotate" from="-108" to="252" dur="20s" repeatCount="indefinite"/>
              </circle>
              <circle cx="0" cy="0" r="84" fill="none" stroke="#8B5CF6" strokeWidth="14" strokeLinecap="round" strokeDasharray="456 1000" transform="rotate(-130)">
                <animateTransform attributeName="transform" type="rotate" from="-130" to="230" dur="15s" repeatCount="indefinite"/>
              </circle>
              <circle cx="0" cy="0" r="84" fill="none" stroke="#A78BFA" strokeWidth="5" strokeLinecap="round" strokeDasharray="34 1000" strokeDashoffset="-470" transform="rotate(-130)">
                <animateTransform attributeName="transform" type="rotate" from="-130" to="230" dur="15s" repeatCount="indefinite"/>
              </circle>
              <circle cx="0" cy="0" r="20" fill="#8B5CF6"/>
              <circle cx="0" cy="0" r="8" fill="#0B1020"/>
            </g>
          </svg>
        </div>
        <h2 className="start-title">Welcome to Cloudy</h2>
        <p className="start-subtitle">Add an API provider to get started</p>
        <button className="start-primary-btn" onClick={onOpenProviders}>Add provider</button>
      </div>
    );
  }

  return (
    <div className="start-screen">
      <div className="start-logo">
        <svg width="96" height="96" viewBox="0 0 690 690" xmlns="http://www.w3.org/2000/svg">
          <defs>
            <filter id="ss-glow2"><feDropShadow dx="0" dy="8" stdDeviation="16" floodColor="#8B5CF6" floodOpacity="0.35"/></filter>
          </defs>
          <g transform="translate(345,345)" filter="url(#ss-glow2)">
            <circle cx="0" cy="0" r="148" fill="none" stroke="#8B5CF6" strokeWidth="28" strokeLinecap="round" strokeDasharray="820 1000" transform="rotate(-108)">
              <animateTransform attributeName="transform" type="rotate" from="-108" to="252" dur="20s" repeatCount="indefinite"/>
            </circle>
            <circle cx="0" cy="0" r="148" fill="none" stroke="#A78BFA" strokeWidth="8" strokeLinecap="round" strokeDasharray="72 1000" strokeDashoffset="-836" transform="rotate(-108)">
              <animateTransform attributeName="transform" type="rotate" from="-108" to="252" dur="20s" repeatCount="indefinite"/>
            </circle>
            <circle cx="0" cy="0" r="84" fill="none" stroke="#8B5CF6" strokeWidth="14" strokeLinecap="round" strokeDasharray="456 1000" transform="rotate(-130)">
              <animateTransform attributeName="transform" type="rotate" from="-130" to="230" dur="15s" repeatCount="indefinite"/>
            </circle>
            <circle cx="0" cy="0" r="84" fill="none" stroke="#A78BFA" strokeWidth="5" strokeLinecap="round" strokeDasharray="34 1000" strokeDashoffset="-470" transform="rotate(-130)">
              <animateTransform attributeName="transform" type="rotate" from="-130" to="230" dur="15s" repeatCount="indefinite"/>
            </circle>
            <circle cx="0" cy="0" r="20" fill="#8B5CF6"/>
            <circle cx="0" cy="0" r="8" fill="#0B1020"/>
          </g>
        </svg>
      </div>
      <h2 className="start-title">Get Started</h2>
      <p className="start-subtitle">Select a model and project to begin your session</p>

      <div className="start-card">
        <div className="start-field">
          <label className="start-label">Provider</label>
          <select className="start-select" value={selectedProviderId || ''} onChange={handleProviderChange}>
            <option value="">Choose a provider...</option>
            {providers.map(p => (
              <option key={p.id} value={p.id}>{p.name}</option>
            ))}
          </select>
        </div>

        <div className="start-field">
          <label className="start-label">Model</label>
          <select className="start-select" value={selectedModelName || ''} onChange={e => setSelectedModelName(e.target.value || null)} disabled={!selectedProviderId}>
            <option value="">{selectedProviderId ? 'Choose a model...' : 'Select a provider first'}</option>
            {filteredModels.map(m => {
              const status = modelStatuses[m.name] || 'pending';
              return (
                <option key={m.id} value={m.name}>
                  {m.name}{status === 'verified' ? ' ✓' : status === 'low_balance' ? ' ⚠' : ''}
                </option>
              );
            })}
          </select>
        </div>

        <div className="start-field">
          <label className="start-label">Project</label>
          <div className="start-dir-row">
            <span className="start-dir-path">{workingDir || 'No folder selected'}</span>
            <button className="start-browse-btn" onClick={onPickDirectory}>Browse</button>
          </div>
        </div>

        <div className="start-field mcp-toggle-row">
          <label className="start-checkbox-label">
            <input
              type="checkbox"
              className="start-checkbox"
              checked={autoMcpEnabled}
              onChange={onToggleAutoMcp}
            />
            <span>Auto-add MCP server to project</span>
          </label>
          <span className="start-checkbox-hint">MCP server is never added to the home directory — only to project directories</span>
        </div>

        <button className="start-btn" disabled={!selectedModelName} onClick={handleStart}>
          Start Session
        </button>
      </div>

      <p className="start-footer">
        Need another provider?
        <button className="start-link-btn" onClick={onOpenProviders}>Add provider</button>
      </p>
    </div>
  );
}

export default App;
