export type MessageRole = 'user' | 'assistant' | 'system';

export type ContentBlock =
  | TextBlock
  | ToolUseBlock
  | ToolResultBlock
  | ThinkingBlock;

export interface TextBlock {
  type: 'text';
  text: string;
}

export interface ToolUseBlock {
  type: 'tool_use';
  id: string;
  name: string;
  input: string;
  state: 'pending' | 'running' | 'done' | 'error';
}

export interface ToolResultBlock {
  type: 'tool_result';
  tool_use_id: string;
  content: string;
  is_error?: boolean;
}

export interface ThinkingBlock {
  type: 'thinking';
  text: string;
}

export interface Message {
  id: string;
  role: MessageRole;
  content: ContentBlock[];
  timestamp: number;
}

export interface ChatSession {
  id: string;
  title: string;
  messages: Message[];
  createdAt: number;
  updatedAt: number;
  modelId?: string;
  providerId?: string;
}

export interface ImageAttachment {
  id: string;
  dataUrl: string;
  fileName: string;
}

export interface StreamEvent {
  type: 'text_delta' | 'tool_start' | 'tool_delta' | 'tool_done' | 'thinking_delta' | 'complete' | 'error';
  text?: string;
  toolName?: string;
  toolId?: string;
  toolInput?: string;
  toolOutput?: string;
  toolError?: boolean;
  result?: string;
  error?: string;
  sessionId?: string;
  durationMs?: number;
  numTurns?: number;
  costUsd?: number;
}

export function createEmptyMessage(role: MessageRole, id?: string): Message {
  return {
    id: id || `msg-${Date.now().toString(36)}`,
    role,
    content: [],
    timestamp: Date.now(),
  };
}

export function blockToText(block: ContentBlock): string {
  switch (block.type) {
    case 'text': return block.text;
    case 'tool_use': return `[Using ${block.name}...]`;
    case 'tool_result': return block.is_error ? `Error: ${block.content}` : block.content;
    case 'thinking': return block.text;
  }
}
