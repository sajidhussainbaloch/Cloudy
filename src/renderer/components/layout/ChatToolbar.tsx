import React from 'react';
import { FiFolder, FiZap, FiShield, FiCpu } from 'react-icons/fi';
import './ChatToolbar.css';

interface ChatToolbarProps {
  workingDir: string;
  onPickDirectory: () => void;
  modelName: string;
  permissionMode: string;
  effortLevel: string;
  onChangeMode: () => void;
}

function ChatToolbar({ workingDir, onPickDirectory, modelName, permissionMode, effortLevel, onChangeMode }: ChatToolbarProps) {
  return (
    <div className="chat-toolbar">
      <div className="chat-toolbar-left">
        <button className="chat-toolbar-btn" onClick={onPickDirectory} title="Choose directory">
          <FiFolder size={13} />
          <span>{workingDir ? workingDir.split(/[\\/]/).pop() || 'project' : 'No folder'}</span>
        </button>
      </div>
      <div className="chat-toolbar-right">
        <div className="chat-toolbar-item" title="Model">
          <FiCpu size={12} />
          <span>{modelName}</span>
        </div>
        <div className="chat-toolbar-item" title="Permission mode" onClick={onChangeMode}>
          <FiShield size={12} />
          <span>{permissionMode}</span>
        </div>
        <div className="chat-toolbar-item" title="Effort level">
          <FiZap size={12} />
          <span>{effortLevel}</span>
        </div>
      </div>
    </div>
  );
}

export default ChatToolbar;
