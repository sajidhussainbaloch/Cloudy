import React, { useRef, useEffect } from 'react';
import { Terminal } from '@xterm/xterm';
import { FitAddon } from '@xterm/addon-fit';
import { FiX, FiMaximize2 } from 'react-icons/fi';
import '@xterm/xterm/css/xterm.css';
import './TerminalPanel.css';

interface TerminalPanelProps {
  visible: boolean;
  onClose: () => void;
  onToggleMaximize: () => void;
  maximized: boolean;
}

let termInstance: Terminal | null = null;

export function writeToTerminal(text: string) {
  if (termInstance) {
    termInstance.writeln(text);
  }
}

function TerminalPanel({ visible, onClose, onToggleMaximize, maximized }: TerminalPanelProps) {
  const termRef = useRef<HTMLDivElement>(null);
  const xtermRef = useRef<Terminal | null>(null);
  const fitAddonRef = useRef<FitAddon | null>(null);

  useEffect(() => {
    if (!visible || !termRef.current || xtermRef.current) return;

    const term = new Terminal({
      cursorBlink: true,
      fontSize: 13,
      fontFamily: "'JetBrains Mono', 'Fira Code', 'Cascadia Code', monospace",
      theme: {
        background: '#0d1117',
        foreground: '#c9d1d9',
        cursor: '#58a6ff',
        selectionBackground: '#264f78',
        black: '#484f58',
        red: '#f85149',
        green: '#3fb950',
        yellow: '#d29922',
        blue: '#58a6ff',
        magenta: '#bc8cff',
        cyan: '#39c5cf',
        white: '#b1bac4',
        brightBlack: '#6e7681',
        brightRed: '#ff7b72',
        brightGreen: '#56d364',
        brightYellow: '#e3b341',
        brightBlue: '#79c0ff',
        brightMagenta: '#d2a8ff',
        brightCyan: '#56d4dd',
        brightWhite: '#f0f6fc',
      },
    });

    const fitAddon = new FitAddon();
    term.loadAddon(fitAddon);
    term.open(termRef.current);
    fitAddon.fit();

    term.writeln('Cloudy Terminal');
    term.writeln('');

    xtermRef.current = term;
    fitAddonRef.current = fitAddon;
    termInstance = term;

    const handleResize = () => fitAddon.fit();
    window.addEventListener('resize', handleResize);

    return () => {
      window.removeEventListener('resize', handleResize);
      term.dispose();
      xtermRef.current = null;
      termInstance = null;
    };
  }, [visible]);

  useEffect(() => {
    fitAddonRef.current?.fit();
  }, [maximized]);

  if (!visible) return null;

  return (
    <div className={`terminal-panel ${maximized ? 'maximized' : ''}`}>
      <div className="terminal-panel-header">
        <span className="terminal-panel-title">Terminal</span>
        <div className="terminal-panel-actions">
          <button className="terminal-action-btn" onClick={onToggleMaximize} title={maximized ? 'Restore' : 'Maximize'}>
            <FiMaximize2 size={12} />
          </button>
          <button className="terminal-action-btn" onClick={onClose} title="Close">
            <FiX size={14} />
          </button>
        </div>
      </div>
      <div className="terminal-panel-body" ref={termRef} />
    </div>
  );
}

export default TerminalPanel;
