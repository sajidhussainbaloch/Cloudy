import React, { useState, useEffect, useRef, useCallback } from 'react';
import { FiRefreshCw, FiSearch, FiCrosshair, FiArrowLeft, FiHome, FiSend } from 'react-icons/fi';
import './BrowserPanel.css';

interface BrowserPanelProps {
  visible: boolean;
  onClose: () => void;
  workingDir?: string;
}

function BrowserPanel({ visible, onClose, workingDir }: BrowserPanelProps) {
  const [url, setUrl] = useState('http://localhost:3000');
  const [currentUrl, setCurrentUrl] = useState('http://localhost:3000');
  const [selecting, setSelecting] = useState(false);
  const [selectedInfo, setSelectedInfo] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [promptText, setPromptText] = useState('');
  const [sending, setSending] = useState(false);
  const webviewRef = useRef<any>(null);
  const promptRef = useRef<HTMLTextAreaElement>(null);

  // ── Element selection handler ──────────────
  useEffect(() => {
    const handler = (e: MessageEvent) => {
      if (e.data?.type === 'cloudy-element') {
        const info = {
          tag: e.data.tag,
          selector: e.data.selector,
          text: (e.data.text || '').slice(0, 1000),
          html: (e.data.html || '').slice(0, 2000),
        };
        const displayText = [
          `Tag: ${info.tag}`,
          `Selector: ${info.selector}`,
          `Text: ${(info.text || '').slice(0, 300)}`,
          `HTML: ${(info.html || '').slice(0, 600)}`,
        ].join('\n');
        setSelectedInfo(displayText);
        setSelecting(false);

        // Share with MCP server for Claude to inspect
        window.cloudyAPI?.mcpSetSelectedElement(info);

        // Focus the prompt textarea
        setTimeout(() => promptRef.current?.focus(), 100);
      }
    };
    window.addEventListener('message', handler);
    return () => window.removeEventListener('message', handler);
  }, []);

  // ── MCP: Execute JavaScript in webview ─────
  useEffect(() => {
    const handler = async ({ id, code }: { id: string; code: string }) => {
      const wv = webviewRef.current;
      if (!wv || !wv.executeJavaScript) {
        window.cloudyAPI?.mcpExecResult(id, null, 'Webview not available');
        return;
      }
      try {
        const result = await wv.executeJavaScript(code);
        window.cloudyAPI?.mcpExecResult(id, result, null);
      } catch (err: any) {
        window.cloudyAPI?.mcpExecResult(id, null, String(err?.message || err));
      }
    };
    window.cloudyAPI?.onMcpExecuteJs(handler);
    return () => window.cloudyAPI?.removeMcpExecuteJsListener();
  }, []);

  // ── MCP: Capture screenshot from webview ───
  useEffect(() => {
    const handler = async ({ id }: { id: string }) => {
      const wv = webviewRef.current;
      if (!wv || !wv.capturePage) {
        window.cloudyAPI?.mcpScreenshotResult(id, null, 'Webview not available or capturePage not supported');
        return;
      }
      try {
        const img = await wv.capturePage();
        const dataUrl = img.toDataURL('image/png');
        // Strip the data:image/png;base64, prefix — just return raw base64
        const base64 = dataUrl.includes(',') ? dataUrl.split(',')[1] : dataUrl;
        window.cloudyAPI?.mcpScreenshotResult(id, base64, null);
      } catch (err: any) {
        window.cloudyAPI?.mcpScreenshotResult(id, null, String(err?.message || err));
      }
    };
    window.cloudyAPI?.onMcpCaptureScreenshot(handler);
    return () => window.cloudyAPI?.removeMcpCaptureScreenshotListener();
  }, []);

  // ── Inject console capture on page load ─
  const injectConsoleCapture = useCallback(() => {
    const wv = webviewRef.current;
    if (!wv) return;
    try {
      wv.executeJavaScript(`
        if (!window.__cloudyConsole) {
          window.__cloudyConsole = [];
          var _log = console.log, _warn = console.warn, _error = console.error;
          console.log = function() {
            window.__cloudyConsole.push({ level: 'log', text: Array.from(arguments).map(function(a){return typeof a==='object'?JSON.stringify(a):String(a)}).join(' '), timestamp: Date.now() });
            _log.apply(console, arguments);
          };
          console.warn = function() {
            window.__cloudyConsole.push({ level: 'warn', text: Array.from(arguments).map(function(a){return typeof a==='object'?JSON.stringify(a):String(a)}).join(' '), timestamp: Date.now() });
            _warn.apply(console, arguments);
          };
          console.error = function() {
            window.__cloudyConsole.push({ level: 'error', text: Array.from(arguments).map(function(a){return typeof a==='object'?JSON.stringify(a):String(a)}).join(' '), timestamp: Date.now() });
            _error.apply(console, arguments);
          };
        }
      `);
    } catch {}
  }, []);

  // ── Navigation ─────────────────────────────
  const navigate = useCallback(() => {
    const wv = webviewRef.current;
    if (wv) try { wv.loadURL(url); } catch {}
  }, [url]);

  const handleNavigate = useCallback((e: React.KeyboardEvent) => {
    if (e.key === 'Enter') navigate();
  }, [navigate]);

  const goBack = useCallback(() => { try { webviewRef.current?.goBack(); } catch {} }, []);
  const goHome = useCallback(() => { setUrl('http://localhost:3000'); navigate(); }, [navigate]);

  // ── Element Selector ───────────────────────
  const injectElementSelector = useCallback(() => {
    const wv = webviewRef.current;
    if (!wv) return;
    try {
      wv.executeJavaScript(`
        (function(){
          if(window.__cloudySelector)return;
          var overlay=document.createElement('div');
          overlay.style.cssText='position:fixed;pointer-events:none;z-index:999999;border:2px solid #818cf8;background:rgba(99,102,241,0.15);display:none';
          document.body.appendChild(overlay);
          var tooltip=document.createElement('div');
          tooltip.style.cssText='position:fixed;pointer-events:none;z-index:999999;background:#111;color:#e2e8f0;padding:4px 8px;border-radius:4px;font:11px monospace;display:none';
          document.body.appendChild(tooltip);
          window.__cloudySelector={active:true,overlay,tooltip};
          document.body.style.cursor='crosshair';
          document.addEventListener('mousemove',function(e){
            if(!window.__cloudySelector||!window.__cloudySelector.active)return;
            var el=e.target,rect=el.getBoundingClientRect(),o=window.__cloudySelector.overlay,t=window.__cloudySelector.tooltip;
            o.style.left=rect.left+'px';o.style.top=rect.top+'px';o.style.width=rect.width+'px';o.style.height=rect.height+'px';o.style.display='block';
            var tag=el.tagName.toLowerCase(),id=el.id?'#'+el.id:'',cls=el.className&&typeof el.className==='string'?'.'+el.className.trim().split(' ').slice(0,2).join('.'):'';
            t.textContent=tag+id+cls+' '+Math.round(rect.width)+'x'+Math.round(rect.height);
            t.style.left=(e.clientX+12)+'px';t.style.top=(e.clientY-24)+'px';t.style.display='block';
          },true);
          document.addEventListener('click',function(e){
            if(!window.__cloudySelector||!window.__cloudySelector.active)return;
            e.preventDefault();e.stopPropagation();
            var el=e.target,tag=el.tagName.toLowerCase(),id=el.id?'#'+el.id:'',cls=el.className&&typeof el.className==='string'?'.'+el.className.trim().split(' ').join('.'):'',selector=tag+id+(cls?'.'+cls:'');
            window.postMessage({type:'cloudy-element',tag:tag,selector:selector,text:el.textContent,html:el.outerHTML},'*');
            window.__cloudySelector.active=false;
            if(window.__cloudySelector.overlay)window.__cloudySelector.overlay.remove();
            if(window.__cloudySelector.tooltip)window.__cloudySelector.tooltip.remove();
            window.__cloudySelector=null;
            document.body.style.cursor='';
          },true);
        })();
      `);
    } catch {}
  }, []);

  const removeElementSelector = useCallback(() => {
    try {
      webviewRef.current?.executeJavaScript(`
        if(window.__cloudySelector){window.__cloudySelector.active=false;document.body.style.cursor='';}
      `);
    } catch {}
  }, []);

  const toggleSelecting = useCallback(() => {
    if (!selecting) {
      setSelecting(true);
      injectElementSelector();
    } else {
      setSelecting(false);
      removeElementSelector();
    }
  }, [selecting, injectElementSelector, removeElementSelector]);

  // ── Search in page ─────────────────────────
  const searchInPage = useCallback(() => {
    const wv = webviewRef.current;
    if (!wv || !searchTerm) return;
    try {
      wv.executeJavaScript(`
        (function(){
          var t='${searchTerm.replace(/'/g, "\\'")}';
          if(window.__cloudyMarks)window.__cloudyMarks.forEach(function(s){s.remove()});
          window.__cloudyMarks=[];
          if(!t)return;
          var r=new RegExp('('+t.replace(/[.*+?^\${}()|[\\]\\\\]/g,'\\\\$&')+')','gi');
          function w(n){
            if(n.nodeType===3&&n.textContent&&r.test(n.textContent)){
              var s=document.createElement('span');
              s.innerHTML=n.textContent.replace(r,'<mark style="background:#fbbf24;color:#000;padding:1px 2px;border-radius:2px;">$1</mark>');
              n.parentNode.replaceChild(s,n);
              window.__cloudyMarks.push(s);
            } else if(n.nodeType===1&&!/SCRIPT|STYLE|MARK/i.test(n.tagName)){
              for(var i=0;i<n.childNodes.length;i++)w(n.childNodes[i]);
            }
          }
          w(document.body);
          return window.__cloudyMarks.length;
        })();
      `);
    } catch {}
  }, [searchTerm]);

  // ── Send to Claude ─────────────────────────
  const handleSendToClaude = useCallback(async () => {
    if (!selectedInfo || !promptText.trim()) return;
    setSending(true);

    // Format the prompt for Claude
    const message = `[Browser element selected — use available MCP tools to inspect it further if needed]\n${selectedInfo}\n\nChange: ${promptText.trim()}`;

    try {
      await window.cloudyAPI?.writeToTerminal(message + '\r');
      setPromptText('');
      setTimeout(() => setSending(false), 500);
    } catch {
      setSending(false);
    }
  }, [selectedInfo, promptText]);

  const handleSendToClaudeKeyDown = useCallback((e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSendToClaude();
    }
  }, [handleSendToClaude]);

  // ── Clear selection ────────────────────────
  const clearSelection = useCallback(() => {
    setSelectedInfo('');
    setPromptText('');
    window.cloudyAPI?.mcpSetSelectedElement(null);
  }, []);

  // ── Webview setup ──────────────────────────
  const webviewContainerRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const container = webviewContainerRef.current;
    if (!container) return;

    let wv = container.querySelector('webview') as any;
    if (!wv) {
      wv = document.createElement('webview');
      wv.src = currentUrl;
      wv.className = 'browser-webview';
      wv.style.cssText = 'width:100%;height:100%;border:none;display:flex;';
      container.appendChild(wv);
      webviewRef.current = wv;

      wv.addEventListener('did-navigate', (e: any) => { setCurrentUrl(e.url); setUrl(e.url); });
      wv.addEventListener('did-navigate-in-page', (e: any) => { setCurrentUrl(e.url); setUrl(e.url); });
      wv.addEventListener('did-finish-load', () => {
        injectConsoleCapture();
      });
    }
  }, [visible]); // Only re-create if visibility changes

  if (!visible) return null;

  return (
    <div className="browser-panel">
      {/* ── Toolbar ────────────────────────── */}
      <div className="browser-toolbar">
        <button className="browser-btn" onClick={goBack} title="Back"><FiArrowLeft size={12} /></button>
        <button className="browser-btn" onClick={goHome} title="Home"><FiHome size={12} /></button>
        <button className="browser-btn" onClick={navigate} title="Refresh"><FiRefreshCw size={12} /></button>
        <input
          className="browser-url"
          value={url}
          onChange={e => setUrl(e.target.value)}
          onKeyDown={handleNavigate}
          placeholder="https://example.com"
        />
        <button
          className={`browser-btn ${selecting ? 'active' : ''}`}
          onClick={toggleSelecting}
          title="Toggle element selector"
        >
          <FiCrosshair size={12} />
        </button>
        <button
          className={`browser-btn ${searchOpen ? 'active' : ''}`}
          onClick={() => setSearchOpen(!searchOpen)}
          title="Search in page"
        >
          <FiSearch size={12} />
        </button>
        <button className="browser-btn" onClick={onClose} title="Close">&times;</button>
      </div>

      {/* ── Search bar ─────────────────────── */}
      {searchOpen && (
        <div className="browser-search-bar">
          <input
            className="browser-search-input"
            value={searchTerm}
            onChange={e => setSearchTerm(e.target.value)}
            onKeyDown={e => { if (e.key === 'Enter') searchInPage(); }}
            placeholder="Find in page..."
          />
          <button className="browser-btn" onClick={searchInPage}>Find</button>
        </div>
      )}

      {/* ── Selector bar ───────────────────── */}
      {selecting && (
        <div className="browser-selector-bar">
          <span>Element Selector Active — Click any element</span>
          <button className="browser-btn" onClick={toggleSelecting}>Done</button>
        </div>
      )}

      {/* ── Webview ────────────────────────── */}
      <div className="browser-content" ref={webviewContainerRef} />

      {/* ── Element info + prompt ──────────── */}
      {selectedInfo && (
        <div className="browser-element-section">
          <div className="browser-element-info">
            <div className="browser-element-header">
              <span className="browser-element-label">Selected Element</span>
              <button className="browser-clear-btn" onClick={clearSelection} title="Clear selection">&times;</button>
            </div>
            <pre>{selectedInfo}</pre>
          </div>

          <div className="browser-prompt-area">
            <textarea
              ref={promptRef}
              className="browser-prompt-input"
              value={promptText}
              onChange={e => setPromptText(e.target.value)}
              onKeyDown={handleSendToClaudeKeyDown}
              placeholder="Describe what to change (e.g. &quot;Make this button purple with 12px padding&quot;)..."
              rows={2}
            />
            <button
              className="browser-send-btn"
              onClick={handleSendToClaude}
              disabled={!promptText.trim() || sending}
              title="Send to Claude (Enter)"
            >
              <FiSend size={14} />
              {sending ? 'Sent' : 'Send to Claude'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

export default BrowserPanel;
