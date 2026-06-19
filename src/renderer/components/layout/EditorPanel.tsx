import React, { useCallback } from 'react';
import Editor, { DiffEditor, OnMount } from '@monaco-editor/react';
import { FiX, FiCheck } from 'react-icons/fi';
import './EditorPanel.css';

interface EditorPanelProps {
  visible: boolean;
  onClose: () => void;
  content?: string;
  fileName?: string;
  language?: string;
  diff?: { original: string; modified: string };
  onAcceptDiff?: () => void;
  readOnly?: boolean;
}

function EditorPanel({ visible, onClose, content, fileName, language, diff, onAcceptDiff, readOnly }: EditorPanelProps) {
  const handleEditorMount: OnMount = useCallback((editor) => {
    editor.updateOptions({ fontSize: 13, fontFamily: "'Fira Code', 'Cascadia Code', 'JetBrains Mono', monospace" });
  }, []);

  const handleDiffMount = useCallback((editor: any) => {
    const original = editor.getOriginalEditor();
    const modified = editor.getModifiedEditor();
    const opts = { fontSize: 13, fontFamily: "'Fira Code', 'Cascadia Code', 'JetBrains Mono', monospace" };
    original?.updateOptions?.(opts);
    modified?.updateOptions?.(opts);
  }, []);

  if (!visible) return null;

  return (
    <div className="editor-panel">
      <div className="editor-panel-header">
        <div className="editor-panel-title">
          <span className="editor-file-name">{fileName || 'untitled'}</span>
          {language && <span className="editor-file-lang">{language}</span>}
        </div>
        <div className="editor-panel-actions">
          {onAcceptDiff && (
            <button className="editor-action-btn accept" onClick={onAcceptDiff} title="Accept changes"><FiCheck size={14} /></button>
          )}
          <button className="editor-action-btn" onClick={onClose} title="Close"><FiX size={14} /></button>
        </div>
      </div>
      <div className="editor-panel-body">
        {content && (
          <Editor
            height="100%"
            language={language || 'plaintext'}
            value={content}
            theme="vs-dark"
            onMount={handleEditorMount}
            options={{
              readOnly: readOnly ?? true,
              minimap: { enabled: false },
              scrollBeyondLastLine: false,
              lineNumbers: 'on',
              renderLineHighlight: 'line',
              folding: true,
              automaticLayout: true,
            }}
          />
        )}
        {!content && !diff && (
          <div className="editor-panel-empty">
            <p>Open a file from the chat to view it here</p>
          </div>
        )}
        {diff && (
          <DiffEditor
            height="100%"
            language={language || 'plaintext'}
            original={diff.original}
            modified={diff.modified}
            theme="vs-dark"
            onMount={handleDiffMount}
            options={{
              readOnly: true,
              minimap: { enabled: false },
              scrollBeyondLastLine: false,
              automaticLayout: true,
            }}
          />
        )}
      </div>
    </div>
  );
}

export default EditorPanel;
