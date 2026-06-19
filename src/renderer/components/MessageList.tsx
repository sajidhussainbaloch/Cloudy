import React, { useState } from 'react';
import type { Message, ContentBlock } from '../types/chat';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';

interface MessageListProps {
  messages: Message[];
  streamingId: string | null;
  appState?: string;
}

// SVG tool icons
const ToolIcon = ({ name }: { name: string }) => {
  switch (name) {
    case 'Bash': case 'PowerShell':
      return <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><polyline points="4 17 10 11 4 5"/><line x1="12" y1="19" x2="20" y2="19"/></svg>;
    case 'Read':
      return <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/></svg>;
    case 'Write':
      return <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M12 20h9"/><path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"/></svg>;
    case 'Edit':
      return <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>;
    case 'Glob': case 'Grep':
      return <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>;
    case 'WebSearch': case 'WebFetch':
      return <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="12" cy="12" r="10"/><line x1="2" y1="12" x2="22" y2="12"/><path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/></svg>;
    case 'Agent': case 'Task':
      return <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z"/></svg>;
    default:
      return <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>;
  }
};

// Mini mascot avatar
function MascotAvatar({ state }: { state?: string }) {
  const className = state === 'thinking' || state === 'responding' ? 'mascot-avatar mascot-avatar-anim' : 'mascot-avatar';
  return (
    <div className={className}>
      <svg width="22" height="22" viewBox="0 0 32 32" fill="none">
        <ellipse cx="16" cy="17" rx="11" ry="10" fill="url(#mav)" />
        <circle cx="12" cy="15" r="1.8" fill="#fff" /><circle cx="20" cy="15" r="1.8" fill="#fff" />
        <path d="M13 20 Q16 22 19 20" stroke="#fff" strokeWidth="0.8" fill="none" />
        <defs><linearGradient id="mav" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stopColor="#818cf8"/><stop offset="100%" stopColor="#6366f1"/></linearGradient></defs>
      </svg>
    </div>
  );
}

function CodeBlock({ language, children }: { language?: string; children: string }) {
  const [copied, setCopied] = useState(false);
  const lines = children.split('\n');
  const isBash = language === 'bash' || language === 'sh' || language === 'shell';
  const lineCount = lines.filter(l => l.trim()).length;

  return (
    <div className="code-block-wrapper">
      <div className="code-block-header">
        <span className="code-block-lang" data-lang={language}>{language || 'text'}</span>
        <div className="code-block-header-right">
          <span className="code-block-lines">+{lineCount} lines</span>
          <button className="code-block-copy" onClick={() => { navigator.clipboard.writeText(children); setCopied(true); setTimeout(() => setCopied(false), 2000); }}>{copied ? 'Copied!' : 'Copy'}</button>
        </div>
      </div>
      <div className={`code-block-body ${isBash ? 'bash-block' : ''}`}>
        {lines.map((line, i) => {
          if (isBash) {
            const trimmed = line.trimStart();
            const isCmd = trimmed.startsWith('$');
            const isOutput = !isCmd && line.trim() !== '';
            return (
              <div key={i} className="bash-line">
                <span className="bash-gutter">{i + 1}</span>
                <span className="bash-content">{isCmd ? <><span className="bash-dollar">$</span> {trimmed.slice(1).trim()}</> : <>{line || '\u00A0'}</>}</span>
              </div>
            );
          }
          return (
            <div key={i} className="code-line">
              <span className="code-gutter">{i + 1}</span>
              <span className="code-content">{line}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function ToolUse({ block, streaming }: { block: ContentBlock & { type: 'tool_use' }; streaming?: boolean }) {
  const stateClass: Record<string, string> = { pending: 'tool-pending', running: 'tool-running', done: 'tool-done', error: 'tool-error' };
  const stateLabel: Record<string, string> = { pending: 'pending', running: 'running...', done: 'done', error: 'error' };
  const inputParsed = (() => { try { return JSON.parse(block.input); } catch { return null; } })();
  const commandPreview = inputParsed?.command || inputParsed?.description || inputParsed?.prompt || '';
  const subAgentName = inputParsed?.agent_type || '';

  return (
    <div className={`tool-block ${stateClass[block.state] || ''}`}>
      <div className="tool-header">
        <span className="tool-icon"><ToolIcon name={block.name} /></span>
        <span className="tool-name">{subAgentName || block.name}</span>
        <span className={`tool-state ${stateClass[block.state] || ''}`}>{stateLabel[block.state] || ''}</span>
      </div>
      {commandPreview && <div className="tool-command"><code>{commandPreview.slice(0, 300)}</code></div>}
      {block.state === 'done' && inputParsed?.output && (
        <div className="tool-output"><pre>{inputParsed.output.slice(0, 2000)}</pre></div>
      )}
    </div>
  );
}

function ThinkingBlock({ block }: { block: ContentBlock & { type: 'thinking' } }) {
  const [expanded, setExpanded] = useState(false);
  return (
    <div className="thinking-block-inline">
      <div className="thinking-header-inline" onClick={() => setExpanded(!expanded)}>
        <span>{expanded ? '\u25BC' : '\u25B6'}</span>
        <span>Thinking</span>
      </div>
      {expanded && <div className="thinking-content-inline">{block.text}</div>}
    </div>
  );
}

function MessageBubble({ message, streaming, showSep, appState }: { message: Message; streaming: boolean; showSep?: boolean; appState?: string }) {
  const isUser = message.role === 'user';
  const timeStr = new Date(message.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

  if (isUser) {
    return (
      <>
        {showSep && <hr className="exchange-sep" />}
        <div className="msg-user">
          <div className="msg-user-time">{timeStr}</div>
          <div className="msg-user-content">
            <span className="msg-user-prefix">&gt;</span>
            <span className="msg-user-text">{message.content.map(b => b.type === 'text' ? b.text : '').join('')}</span>
          </div>
        </div>
      </>
    );
  }

  const hasContent = message.content.length > 0;

  return (
    <div className="msg-assistant">
      <MascotAvatar state={streaming ? appState : undefined} />
      <div className="msg-assistant-body">
        {hasContent ? (
          <div className="msg-assistant-content">
            {message.content.map((block, i) => {
              switch (block.type) {
                case 'text':
                  return <ReactMarkdown key={i} remarkPlugins={[remarkGfm]} components={{ pre: ({ children }) => <>{children}</>, code: ({ className, children, ...props }) => { const match = /language-(\w+)/.exec(className || ''); const lang = match ? match[1] : undefined; return match ? <CodeBlock language={lang}>{String(children).replace(/\n$/, '')}</CodeBlock> : <code className={className} {...props}>{children}</code>; } }}>{block.text}</ReactMarkdown>;
                case 'tool_use': return <ToolUse key={i} block={block as ContentBlock & { type: 'tool_use' }} streaming={streaming} />;
                case 'tool_result': return <div key={i} className="tool-result"><pre>{(block as any).content?.slice(0, 500)}</pre></div>;
                case 'thinking': return <ThinkingBlock key={i} block={block as ContentBlock & { type: 'thinking' }} />;
                default: return null;
              }
            })}
            {streaming && <span className="stream-cursor">|</span>}
          </div>
        ) : (
          <div className="msg-assistant-content msg-empty">
            <span className="loading-dots">Waiting<span className="dot-1">.</span><span className="dot-2">.</span><span className="dot-3">.</span></span>
          </div>
        )}
      </div>
      {hasContent && <div className="msg-assistant-time">{timeStr}</div>}
    </div>
  );
}

function MessageList({ messages, streamingId, appState }: MessageListProps) {
  let lastWasAssistant = false;
  return (
    <div className="message-list">
      {messages.map((msg, idx) => {
        const isUser = msg.role === 'user';
        const showSep = isUser && lastWasAssistant && idx > 0;
        if (msg.role === 'assistant') lastWasAssistant = true;
        return <MessageBubble key={msg.id} message={msg} streaming={msg.id === streamingId} showSep={showSep} appState={appState} />;
      })}
    </div>
  );
}

export default MessageList;
