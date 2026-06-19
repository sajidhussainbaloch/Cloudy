import React, { useState, useRef, useCallback, KeyboardEvent } from 'react';

interface MessageInputProps {
  onSend: (text: string) => void;
  onImageSelect: (file: File) => void;
  visionEnabled: boolean;
  disabled?: boolean;
}

function MessageInput({ onSend, onImageSelect, visionEnabled, disabled }: MessageInputProps) {
  const [text, setText] = useState('');
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleSend = useCallback(() => {
    if (!text.trim()) return;
    onSend(text);
    setText('');
  }, [text, onSend]);

  const handleKeyDown = useCallback(
    (e: KeyboardEvent<HTMLTextAreaElement>) => {
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        handleSend();
      }
    },
    [handleSend]
  );

  const handleImageClick = useCallback(() => {
    if (visionEnabled) {
      fileInputRef.current?.click();
    }
  }, [visionEnabled]);

  const handleFileChange = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      if (file) {
        onImageSelect(file);
      }
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    },
    [onImageSelect]
  );

  return (
    <div className="message-input">
      <div className="message-input-row">
        <textarea
          className="message-input-field"
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder={disabled ? 'Waiting for response...' : 'Ask Cloudy anything... (Enter to send, Shift+Enter for new line)'}
          rows={1}
          aria-label="Message input"
          disabled={disabled}
        />
        <div className="message-input-actions">
          <button
            className={`message-input-btn image-btn ${visionEnabled ? '' : 'disabled'}`}
            onClick={handleImageClick}
            disabled={!visionEnabled}
            title={visionEnabled ? 'Attach image' : 'Image upload unavailable (current model lacks vision)'}
            aria-label="Attach image"
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <rect x="3" y="3" width="18" height="18" rx="2" ry="2" />
              <circle cx="8.5" cy="8.5" r="1.5" />
              <polyline points="21,15 16,10 5,21" />
            </svg>
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            onChange={handleFileChange}
            style={{ display: 'none' }}
          />
          <button
            className={`message-input-btn send-btn ${text.trim() ? 'active' : ''}`}
            onClick={handleSend}
            disabled={!text.trim()}
            title="Send message"
            aria-label="Send message"
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <line x1="22" y1="2" x2="11" y2="13" />
              <polygon points="22,2 15,22 11,13 2,9 22,2" />
            </svg>
          </button>
        </div>
      </div>
    </div>
  );
}

export default MessageInput;
