import React, { useState, useRef, useEffect, useCallback } from 'react';
import type { Message, ImageAttachment, ContentBlock, StreamEvent } from '../types/chat';
import { createEmptyMessage } from '../types/chat';
import MessageList from './MessageList';
import MessageInput from './MessageInput';
import './Chat.css';

interface ChatProps {
  workingDir: string;
  onPickDirectory: () => void;
  visionEnabled: boolean;
  onClaudeStatusChange: (status: string) => void;
  onUsageUpdate: (tokens: number, cost: number) => void;
}

let msgIdCounter = 1;
let reqIdCounter = 1;

function Chat({ workingDir, visionEnabled, onClaudeStatusChange, onUsageUpdate }: ChatProps) {
  const [messages, setMessages] = useState<Message[]>([]);
  const [images, setImages] = useState<ImageAttachment[]>([]);
  const [loading, setLoading] = useState(false);
  const [streamingMsgId, setStreamingMsgId] = useState<string | null>(null);
  const sessionIdRef = useRef<string | null>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  const scrollToBottom = useCallback(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, []);

  useEffect(() => { scrollToBottom(); }, [messages, scrollToBottom]);

  useEffect(() => {
    if (window.cloudyAPI) {
      window.cloudyAPI.getClaudeStatus().then(s => {
        if (s.installed) {
          onClaudeStatusChange(`Claude ${s.version}`);
        } else {
          onClaudeStatusChange('not installed');
        }
      }).catch(() => onClaudeStatusChange('error'));
    }
  }, [onClaudeStatusChange]);

  useEffect(() => {
    if (!window.cloudyAPI) return;

    window.cloudyAPI.onStreamEvent((evt: StreamEvent) => {
      if (evt.type === 'text_delta') {
        setMessages(prev => prev.map(m => {
          if (m.id === streamingMsgId) {
            const blocks = [...m.content];
            const last = blocks[blocks.length - 1];
            if (last && last.type === 'text') {
              blocks[blocks.length - 1] = { ...last, text: last.text + (evt.text || '') };
            } else {
              blocks.push({ type: 'text', text: evt.text || '' });
            }
            return { ...m, content: blocks };
          }
          return m;
        }));
      } else if (evt.type === 'tool_start') {
        setMessages(prev => prev.map(m => {
          if (m.id === streamingMsgId) {
            return { ...m, content: [...m.content, {
              type: 'tool_use' as const, id: evt.toolId || '', name: evt.toolName || '', input: '', state: 'running' as const,
            }]};
          }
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
          if (m.id === streamingMsgId) {
            return { ...m, content: m.content.map(b =>
              b.type === 'tool_use' && b.id === evt.toolId ? { ...b, state: 'done' as const } : b
            )};
          }
          return m;
        }));
      } else if (evt.type === 'thinking_delta') {
        setMessages(prev => prev.map(m => {
          if (m.id === streamingMsgId) {
            const blocks = [...m.content];
            const last = blocks[blocks.length - 1];
            if (last && last.type === 'thinking') {
              blocks[blocks.length - 1] = { ...last, text: last.text + (evt.text || '') };
            } else {
              blocks.push({ type: 'thinking', text: evt.text || '' });
            }
            return { ...m, content: blocks };
          }
          return m;
        }));
      } else if (evt.type === 'complete') {
        setStreamingMsgId(null);
        setLoading(false);
        if (evt.sessionId) sessionIdRef.current = evt.sessionId;
        if (evt.error) {
          setMessages(prev => prev.map(m =>
            m.id === streamingMsgId ? { ...m, content: [...m.content, { type: 'text', text: `Error: ${evt.error}` }] } : m
          ));
        }
      } else if (evt.type === 'error') {
        setStreamingMsgId(null);
        setLoading(false);
        setMessages(prev => prev.map(m =>
          m.id === streamingMsgId ? { ...m, content: [...m.content, { type: 'text', text: `Error: ${evt.error}` }] } : m
        ));
      }
    });

    return () => { window.cloudyAPI?.removeStreamListener(); };
  }, [streamingMsgId, onUsageUpdate]);

  const handleSend = useCallback(async (text: string) => {
    if (!text.trim() || loading) return;

    const userMsg: Message = { id: `msg-${++msgIdCounter}`, role: 'user', content: [{ type: 'text', text: text.trim() }], timestamp: Date.now() };
    const assistantId = `msg-${++msgIdCounter}`;

    setMessages(prev => [...prev, userMsg, createEmptyMessage('assistant', assistantId)]);
    setStreamingMsgId(assistantId);
    setLoading(true);
    if (images.length > 0) setImages([]);

    try {
      window.cloudyAPI.sendMessageStream(`req-${++reqIdCounter}`, text.trim(), workingDir || undefined, sessionIdRef.current || undefined);
    } catch (err) {
      setStreamingMsgId(null); setLoading(false);
      setMessages(prev => prev.map(m =>
        m.id === assistantId ? { ...m, content: [{ type: 'text', text: `Error: ${err}` }] } : m
      ));
    }
  }, [loading, images, workingDir]);

  const handleImageSelect = useCallback((file: File) => {
    const reader = new FileReader();
    reader.onload = () => setImages(prev => [...prev, { id: `img-${Date.now()}`, dataUrl: reader.result as string, fileName: file.name }]);
    reader.readAsDataURL(file);
  }, []);

  const handleRemoveImage = useCallback((id: string) => setImages(prev => prev.filter(img => img.id !== id)), []);

  return (
    <div className="chat">
      <div className="chat-messages">
        {messages.length === 0 ? (
          <div className="chat-empty">
            <div className="chat-empty-icon">&#9670;</div>
            <h2>Cloudy</h2>
            <p>Your desktop coding assistant</p>
          </div>
        ) : (
          <MessageList messages={messages} streamingId={streamingMsgId} />
        )}
        {loading && !streamingMsgId && (
          <div className="message message-assistant">
            <div className="message-avatar">C</div>
            <div className="message-body"><div className="message-content"><span className="loading-dots">Thinking<span className="dot-1">.</span><span className="dot-2">.</span><span className="dot-3">.</span></span></div></div>
          </div>
        )}
        <div ref={messagesEndRef} />
      </div>
      <div className="chat-input-area">
        {images.length > 0 && (
          <div className="chat-image-previews">
            {images.map(img => (
              <div key={img.id} className="chat-image-preview">
                <img src={img.dataUrl} alt={img.fileName} />
                <button className="chat-image-remove" onClick={() => handleRemoveImage(img.id)} title="Remove">&times;</button>
              </div>
            ))}
          </div>
        )}
        <MessageInput onSend={handleSend} onImageSelect={handleImageSelect} visionEnabled={visionEnabled} disabled={loading} />
      </div>
    </div>
  );
}

export default Chat;
