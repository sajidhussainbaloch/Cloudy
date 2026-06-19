import React, { useState, useRef, useCallback, useEffect } from 'react';
import './InputBar.css';

interface InputBarProps {
  onSend: (text: string) => void;
  onStop: () => void;
  disabled: boolean;
  streaming: boolean;
  mode: string;
  onModeChange: () => void;
}

function InputBar({ onSend, onStop, disabled, streaming, mode, onModeChange }: InputBarProps) {
  const [text, setText] = useState('');
  const [focused, setFocused] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const adjustHeight = useCallback(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = Math.min(el.scrollHeight, 140) + 'px';
  }, []);

  useEffect(() => { adjustHeight(); }, [text, adjustHeight]);

  const handleSend = useCallback(() => {
    if (!text.trim() || disabled) return;
    onSend(text.trim());
    setText('');
  }, [text, disabled, onSend]);

  const handleKeyDown = useCallback((e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); handleSend(); }
  }, [handleSend]);

  return (
    <div className={`input-bar ${focused ? 'focused' : ''}`}>
      <div className="input-bar-textarea-row">
        <textarea
          ref={textareaRef}
          className="input-bar-field"
          value={text}
          onChange={e => setText(e.target.value)}
          onKeyDown={handleKeyDown}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          placeholder="Ask anything..."
          rows={1}
          disabled={disabled}
        />
      </div>
      <div className="input-bar-toolbar">
        <div className="input-bar-toolbar-left">
          <button className="input-bar-tool" title="Attach file" disabled>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M21.44 11.05l-9.19 9.19a6 6 0 0 1-8.49-8.49l9.19-9.19a4 4 0 0 1 5.66 5.66l-9.2 9.19a2 2 0 0 1-2.83-2.83l8.49-8.48"/></svg>
            <span>File</span>
          </button>
          <button className="input-bar-tool" title="Image" disabled>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><polyline points="21 15 16 10 5 21"/></svg>
            <span>Image</span>
          </button>
        </div>
        <div className="input-bar-toolbar-right">
          <button className={`input-bar-mode-btn`} onClick={onModeChange} title={`Mode: ${mode}`}>
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/></svg>
            <span>Mode: {mode}</span>
          </button>
          {streaming ? (
            <button className="input-bar-send stop" onClick={onStop} title="Stop">
              <svg width="14" height="14" viewBox="0 0 14 14"><rect x="2" y="2" width="10" height="10" rx="1" fill="currentColor"/></svg>
            </button>
          ) : (
            <button className={`input-bar-send ${text.trim() ? 'active' : ''}`} onClick={handleSend} disabled={!text.trim() || disabled} title="Send">
              <span>Send →</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

export default InputBar;
