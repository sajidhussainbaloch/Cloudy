import React, { useEffect, useRef, useCallback, useState } from 'react';
import { Terminal } from '@xterm/xterm';
import { FitAddon } from '@xterm/addon-fit';
import '@xterm/xterm/css/xterm.css';
import './TerminalView.css';

interface TerminalViewProps {
  onReady?: () => void;
  onExit?: (code: number) => void;
  onFirstPrompt?: (text: string) => void;
  providerId?: string;
  modelName?: string;
  workingDir?: string;
}

const FORM_TAGS = new Set(['INPUT', 'TEXTAREA', 'SELECT', 'BUTTON', 'OPTION']);
// App shortcut keys that shouldn't reach the PTY
const APP_SHORTCUTS = new Set(['b', 'e', '`', ',']);

function keyToTerminal(e: KeyboardEvent): string | null {
  if (e.defaultPrevented) return null;

  // Ctrl+Shift+letter → reserved for app shortcuts (copy/paste/etc.), don't send to terminal
  if (e.ctrlKey && e.shiftKey && e.key.length === 1) return null;

  // Skip keys that App.tsx handles as shortcuts (Ctrl+B, Ctrl+E, Ctrl+`, Ctrl+,)
  if (e.ctrlKey && APP_SHORTCUTS.has(e.key)) return null;

  // Ctrl+letter combos (including Ctrl+C for interrupt, Ctrl+D for EOF, etc.)
  if (e.ctrlKey && !e.shiftKey && !e.altKey && !e.metaKey && e.key.length === 1) {
    e.preventDefault();
    const code = e.key.toLowerCase().charCodeAt(0) - 96;
    if (code >= 1 && code <= 26) return String.fromCharCode(code);
  }

  if (e.key === 'Enter') { e.preventDefault(); return '\r'; }
  if (e.key === 'Backspace') { e.preventDefault(); return '\x7f'; }
  if (e.key === 'Tab') { e.preventDefault(); return '\t'; }
  if (e.key === 'Escape') { e.preventDefault(); return '\x1b'; }

  if (e.key === 'ArrowUp') { e.preventDefault(); return '\x1b[A'; }
  if (e.key === 'ArrowDown') { e.preventDefault(); return '\x1b[B'; }
  if (e.key === 'ArrowLeft') { e.preventDefault(); return '\x1b[D'; }
  if (e.key === 'ArrowRight') { e.preventDefault(); return '\x1b[C'; }

  if (e.key === 'Home') { e.preventDefault(); return '\x1b[H'; }
  if (e.key === 'End') { e.preventDefault(); return '\x1b[F'; }
  if (e.key === 'PageUp') { e.preventDefault(); return '\x1b[5~'; }
  if (e.key === 'PageDown') { e.preventDefault(); return '\x1b[6~'; }
  if (e.key === 'Delete') { e.preventDefault(); return '\x1b[3~'; }
  if (e.key === 'Insert') { e.preventDefault(); return '\x1b[2~'; }

  // Regular printable characters (including Shift+letter → uppercase)
  if (e.key.length === 1 && !e.ctrlKey && !e.altKey && !e.metaKey) {
    e.preventDefault();
    return e.key;
  }

  return null;
}

function TerminalView({ onReady, onExit, onFirstPrompt, providerId, modelName, workingDir }: TerminalViewProps) {
  const termRef = useRef<HTMLDivElement>(null);
  const terminalRef = useRef<Terminal | null>(null);
  const fitAddonRef = useRef<FitAddon | null>(null);
  const spawnedRef = useRef(false);
  const restartingRef = useRef(false);
  const dimsRef = useRef({ cols: 120, rows: 40 });
  const promptSubmittedRef = useRef(false);
  const promptBufferRef = useRef('');
  const pendingTitleRef = useRef('');
  const [initialFitDone, setInitialFitDone] = useState(false);

  const doFocus = useCallback(() => {
    const term = terminalRef.current;
    if (!term) return;
    term.focus();

    const el = termRef.current;
    if (el) {
      const ta = el.querySelector<HTMLTextAreaElement>('.xterm-helper-textarea');
      if (ta) {
        ta.focus({ preventScroll: true });
      }
    }
  }, []);

  const handleTerminalData = useCallback((evt: { type: string; data?: string; code?: number; error?: string; cwd?: string }) => {
    const term = terminalRef.current;
    if (!term) return;

    switch (evt.type) {
      case 'output':
        if (evt.data) term.write(evt.data);
        // On first Claude response after user's prompt, rename session
        if (promptSubmittedRef.current && pendingTitleRef.current) {
          const title = pendingTitleRef.current;
          pendingTitleRef.current = '';
          promptSubmittedRef.current = false;
          onFirstPrompt?.(title);
        }
        break;
      case 'restarting':
        restartingRef.current = true;
        break;
      case 'ready':
        restartingRef.current = false;
        promptSubmittedRef.current = false;
        promptBufferRef.current = '';
        pendingTitleRef.current = '';
        doFocus();
        onReady?.();
        // Fit and send correct dimensions — fixes Claude's TUI rendering
        try {
          fitAddonRef.current?.fit();
          const dims = fitAddonRef.current?.proposeDimensions();
          if (dims) window.cloudyAPI?.resizeTerminal(dims.cols, dims.rows);
        } catch {}
        break;
      case 'exit':
        if (restartingRef.current) {
          restartingRef.current = false;
          break;
        }
        term.reset();
        term.write(`\r\n\x1b[33m[Claude exited with code ${evt.code}]\x1b[0m\r\n`);
        term.write('\x1b[90mType anything to restart, or use the sidebar to manage sessions.\x1b[0m\r\n\n');
        onExit?.(evt.code || 0);
        break;
      case 'error':
        if (evt.error) term.write(`\r\n\x1b[31m[Error: ${evt.error}]\x1b[0m\r\n`);
        break;
    }
  }, [onReady, onExit, doFocus]);

  useEffect(() => {
    const containerEl = termRef.current;
    if (!containerEl) return;

    const term = new Terminal({
      cursorBlink: true,
      cursorStyle: 'bar',
      fontSize: 13,
      fontFamily: '"Cascadia Code", "Fira Code", "JetBrains Mono", Consolas, "Courier New", monospace',
      theme: {
        background: '#0d1117',
        foreground: '#e6edf3',
        cursor: '#818cf8',
        cursorAccent: '#0d1117',
        selectionBackground: '#818cf840',
        black: '#484f58', red: '#ff7b72', green: '#3fb950', yellow: '#d29922',
        blue: '#58a6ff', magenta: '#bc8cff', cyan: '#39c5cf', white: '#b1bac4',
        brightBlack: '#6e7681', brightRed: '#ffa198', brightGreen: '#56d364',
        brightYellow: '#e3b341', brightBlue: '#79c0ff', brightMagenta: '#d2a8ff',
        brightCyan: '#56d4dd', brightWhite: '#f0f6fc',
      },
      scrollback: 10000,
      tabStopWidth: 4,
    });

    const fitAddon = new FitAddon();
    term.loadAddon(fitAddon);
    terminalRef.current = term;
    fitAddonRef.current = fitAddon;

    term.open(containerEl);

    const fitTerminal = () => {
      try {
        fitAddon.fit();
        const dims = fitAddon.proposeDimensions();
        if (dims) dimsRef.current = { cols: dims.cols, rows: dims.rows };
      } catch {}
    };
    const fitAndFocus = () => {
      fitTerminal();
      doFocus();
    };

    // Immediate fit so PTY starts at correct dimensions
    fitTerminal();
    setInitialFitDone(true);

    // Delayed fits catch any layout shifts
    setTimeout(fitAndFocus, 50);
    setTimeout(fitAndFocus, 300);
    setTimeout(fitAndFocus, 1000);

    const resizeObserver = new ResizeObserver(() => fitTerminal());
    resizeObserver.observe(containerEl);

    // ── Primary input: xterm.js native onData ──
    term.onData((data) => {
      window.cloudyAPI?.writeToTerminal(data);

      // Buffer first user prompt — rename happens on Claude's first output
      if (!promptSubmittedRef.current) {
        if (data === '\r') {
          const text = promptBufferRef.current.trim();
          if (text.length > 0) {
            pendingTitleRef.current = text.slice(0, 80);
            promptSubmittedRef.current = true;
          }
          promptBufferRef.current = '';
        } else if (data === '\x7f' || data === '\b') {
          promptBufferRef.current = promptBufferRef.current.slice(0, -1);
        } else if (data.length === 1 && data >= ' ' && data <= '~') {
          promptBufferRef.current += data;
        }
      }
    });

    // ── Fallback input: document keydown forwarded directly to PTY ──
    const keyHandler = (e: KeyboardEvent) => {
      if (!containerEl.isConnected) return;

      const active = document.activeElement;

      // Block keyboard if user is actively typing in a form element OUTSIDE the terminal
      if (active && FORM_TAGS.has(active.tagName)) {
        if (!containerEl.contains(active)) return;
      }

      const output = keyToTerminal(e);
      if (output !== null) {
        window.cloudyAPI?.writeToTerminal(output);
      }
    };
    document.addEventListener('keydown', keyHandler);

    // Focus on click
    const clickFocusHandler = () => doFocus();
    containerEl.addEventListener('click', clickFocusHandler);

    // Listen for PTY output
    window.cloudyAPI?.onTerminalData(handleTerminalData);

    // Send resize to PTY
    term.onResize(({ cols, rows }) => {
      window.cloudyAPI?.resizeTerminal(cols, rows);
    });

    return () => {
      window.cloudyAPI?.removeTerminalListener();
      resizeObserver.disconnect();
      document.removeEventListener('keydown', keyHandler);
      containerEl.removeEventListener('click', clickFocusHandler);
      term.dispose();
      terminalRef.current = null;
    };
  }, [handleTerminalData, doFocus]);

  // Track previous provider/model to detect changes
  const prevProviderRef = useRef(providerId);
  const prevModelRef = useRef(modelName);

  // Spawn terminal on mount, restart when provider/model changes
  useEffect(() => {
    if (!initialFitDone) return;

    const providerChanged = providerId !== prevProviderRef.current;
    const modelChanged = modelName !== prevModelRef.current;
    prevProviderRef.current = providerId;
    prevModelRef.current = modelName;

    if (!spawnedRef.current) {
      // Initial spawn
      spawnedRef.current = true;
      const { cols, rows } = dimsRef.current;
      window.cloudyAPI?.spawnTerminal({ cwd: workingDir, providerId, modelName, cols, rows });
    } else if (providerChanged || modelChanged) {
      // Re-spawn with new provider/model
      const { cols, rows } = dimsRef.current;
      window.cloudyAPI?.restartTerminal({ cwd: workingDir, providerId, modelName, cols, rows });
    }
  }, [providerId, modelName, initialFitDone]);

  return (
    <div className="terminal-view" ref={termRef} />
  );
}

export default TerminalView;
