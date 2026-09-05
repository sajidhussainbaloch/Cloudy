import React, { useState, useEffect, useRef, useCallback } from 'react';
import { FiRefreshCw, FiSearch, FiCrosshair, FiArrowLeft, FiHome, FiSend, FiX } from 'react-icons/fi';
import './BrowserPanel.css';

const CLOUDY_ELEMENT_PREFIX = '__CLOUDY_ELEMENT__:';

interface BrowserPanelProps {
  onClose: () => void;
  workingDir?: string;
}

interface SelectedElement {
  tag: string;
  selector: string;
  xpath: string;
  text: string;
  html: string;
  attributes: Record<string, string>;
  parentChain: string[];
  computedStyles: Record<string, string>;
  boxModel: { x: number; y: number; width: number; height: number };
  aria: Record<string, string>;
  pageUrl: string;
  pageTitle: string;
}

function BrowserPanel({ onClose, workingDir }: BrowserPanelProps) {
  const [url, setUrl] = useState('http://localhost:3000');
  const [currentUrl, setCurrentUrl] = useState('http://localhost:3000');
  const [selecting, setSelecting] = useState(false);
  const [selectedEl, setSelectedEl] = useState<SelectedElement | null>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [promptText, setPromptText] = useState('');
  const [sending, setSending] = useState(false);
  const webviewRef = useRef<any>(null);
  const promptRef = useRef<HTMLTextAreaElement>(null);

  // ── Handle element selection from webview ──
  const handleElementSelected = useCallback((data: any) => {
    const el: SelectedElement = {
      tag: data.tag,
      selector: data.selector,
      xpath: data.xpath || '',
      text: (data.text || '').slice(0, 1000),
      html: (data.html || '').slice(0, 2000),
      attributes: data.attributes || {},
      parentChain: data.parentChain || [data.tag],
      computedStyles: data.computedStyles || {},
      boxModel: data.boxModel || { x: 0, y: 0, width: 0, height: 0 },
      aria: data.aria || {},
      pageUrl: data.pageUrl || '',
      pageTitle: data.pageTitle || '',
    };
    setSelectedEl(el);
    setSelecting(false);
    window.cloudyAPI?.mcpSetSelectedElement({
      tag: el.tag,
      selector: el.selector,
      xpath: el.xpath,
      text: el.text,
      html: el.html,
      attributes: el.attributes,
      parentChain: el.parentChain,
      boxModel: el.boxModel,
      aria: el.aria,
      pageUrl: el.pageUrl,
      pageTitle: el.pageTitle,
    });
    setTimeout(() => promptRef.current?.focus(), 100);
  }, []);

  // ── MCP: Execute JavaScript ────────────────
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

  // ── MCP: Capture screenshot ────────────────
  useEffect(() => {
    const handler = async ({ id }: { id: string }) => {
      const wv = webviewRef.current;
      if (!wv || !wv.capturePage) {
        window.cloudyAPI?.mcpScreenshotResult(id, null, 'Webview not available');
        return;
      }
      try {
        const img = await wv.capturePage();
        const dataUrl = img.toDataURL('image/png');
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

  // ── Professional Element Selector ──────────
  const injectElementSelector = useCallback(() => {
    const wv = webviewRef.current;
    if (!wv) return;
    try {
      wv.executeJavaScript(`
        (function(){
          if(window.__cloudySelector)return;

          var overlay=document.createElement('div');
          overlay.style.cssText='position:fixed;pointer-events:none;z-index:999999;border:2px solid #818cf8;background:rgba(99,102,241,0.12);display:none;transition:all 0.05s';
          document.body.appendChild(overlay);

          var tooltip=document.createElement('div');
          tooltip.style.cssText='position:fixed;pointer-events:none;z-index:999999;background:#1e1e2e;color:#cdd6f4;padding:6px 10px;border-radius:6px;font:11px/1.4 monospace;display:none;box-shadow:0 4px 12px rgba(0,0,0,0.4);border:1px solid rgba(129,140,248,0.3);max-width:400px';
          document.body.appendChild(tooltip);

          var breadcrumb=document.createElement('div');
          breadcrumb.style.cssText='position:fixed;pointer-events:none;z-index:999999;background:#1e1e2e;color:#a6adc8;padding:3px 8px;border-radius:4px;font:10px/1.3 monospace;display:none;bottom:8px;left:8px;box-shadow:0 2px 8px rgba(0,0,0,0.3);border:1px solid rgba(129,140,248,0.2)';
          document.body.appendChild(breadcrumb);

          window.__cloudySelector={active:true,overlay,tooltip,breadcrumb};
          document.body.style.cursor='crosshair';

          function getParentChain(el){
            var chain=[];
            var cur=el;
            for(var i=0;i<6&&cur&&cur!==document.body;i++){
              var t=cur.tagName.toLowerCase(),id=cur.id?'#'+cur.id:'';
              var cls='';
              if(cur.className&&typeof cur.className==='string'){
                var parts=cur.className.trim().split(/\\s+/).filter(function(c){return c&&!c.startsWith('__')});
                if(parts.length)cls='.'+parts.slice(0,2).join('.');
              }
              chain.push(t+id+cls);
              cur=cur.parentElement;
            }
            return chain;
          }

          function getComputedStyles(el){
            var cs=window.getComputedStyle(el);
            var props=['color','backgroundColor','fontSize','fontWeight','padding','margin','borderRadius','border','display','position','width','height','flexDirection','alignItems','justifyContent','gap','opacity','overflow','zIndex','transform','transition','boxShadow'];
            var styles={};
            for(var i=0;i<props.length;i++){
              var v=cs.getPropertyValue(props[i]);
              if(v&&v!='none'&&v!='normal'&&v!='0px'&&!v.includes('initial'))styles[props[i]]=v;
            }
            return styles;
          }

          function getAttributes(el){
            var attrs={};
            for(var i=0;i<el.attributes.length;i++){
              var a=el.attributes[i];
              if(a.name!='style')attrs[a.name]=a.value;
            }
            return attrs;
          }

          function getAriaInfo(el){
            var aria={};
            ['role','label','describedby','labelledby','hidden','expanded','selected','checked','pressed','current'].forEach(function(a){
              var v=el.getAttribute('aria-'+a);
              if(v!==null&&v!==undefined&&v!=='false')aria[a]=v;
            });
            if(el.getAttribute('role'))aria['role']=el.getAttribute('role');
            return aria;
          }

          function getXpath(el){
            var parts=[];
            while(el&&el.nodeType===1){
              var idx=1;
              var sib=el.previousSibling;
              while(sib){if(sib.nodeType===1&&sib.tagName===el.tagName)idx++;sib=sib.previousSibling;}
              parts.unshift(el.tagName.toLowerCase()+(idx>1?'['+idx+']':''));
              el=el.parentElement;
            }
            return '/'+parts.join('/');
          }

          document.addEventListener('mousemove',function(e){
            if(!window.__cloudySelector||!window.__cloudySelector.active)return;
            var el=e.target,rect=el.getBoundingClientRect(),o=window.__cloudySelector.overlay,t=window.__cloudySelector.tooltip,b=window.__cloudySelector.breadcrumb;
            o.style.left=rect.left+'px';o.style.top=rect.top+'px';o.style.width=rect.width+'px';o.style.height=rect.height+'px';o.style.display='block';
            var tag=el.tagName.toLowerCase(),id=el.id?'#'+el.id:'';
            var cls='';
            if(el.className&&typeof el.className==='string'){
              var parts=el.className.trim().split(/\\s+/).filter(function(c){return c});
              if(parts.length)cls='.'+parts.slice(0,3).join('.');
            }
            var chain=getParentChain(el);
            t.innerHTML='<strong style="color:#818cf8">'+tag+id+cls+'</strong> <span style="color:#585b70">'+Math.round(rect.width)+'×'+Math.round(rect.height)+'</span>';
            t.style.left=(e.clientX+14)+'px';t.style.top=(e.clientY-32)+'px';t.style.display='block';
            b.textContent=chain.join(' > ');
            b.style.display='block';
          },true);

          document.addEventListener('click',function(e){
            if(!window.__cloudySelector||!window.__cloudySelector.active)return;
            e.preventDefault();e.stopPropagation();
            var el=e.target,tag=el.tagName.toLowerCase();
            var id=el.id?'#'+el.id:'';
            var cls='';
            if(el.className&&typeof el.className==='string'){
              var parts=el.className.trim().split(/\\s+/).filter(function(c){return c&&!c.startsWith('__')});
              if(parts.length)cls='.'+parts.join('.');
            }
            var selector=tag+id+cls;
            var info={
              type:'cloudy-element',
              tag:tag,
              selector:selector,
              xpath:getXpath(el),
              text:(el.textContent||'').trim().slice(0,2000),
              html:el.outerHTML.slice(0,5000),
              attributes:getAttributes(el),
              parentChain:getParentChain(el),
              computedStyles:getComputedStyles(el),
              boxModel:{x:Math.round(el.getBoundingClientRect().x),y:Math.round(el.getBoundingClientRect().y),width:Math.round(el.getBoundingClientRect().width),height:Math.round(el.getBoundingClientRect().height)},
              aria:getAriaInfo(el),
              pageUrl:location.href,
              pageTitle:document.title
            };
            console.log('${CLOUDY_ELEMENT_PREFIX}'+JSON.stringify(info));
            window.__cloudySelector.active=false;
            if(window.__cloudySelector.overlay)window.__cloudySelector.overlay.remove();
            if(window.__cloudySelector.tooltip)window.__cloudySelector.tooltip.remove();
            if(window.__cloudySelector.breadcrumb)window.__cloudySelector.breadcrumb.remove();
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
    if (!selectedEl || !promptText.trim()) return;
    setSending(true);

    const chainStr = selectedEl.parentChain.join(' > ');
    const stylesStr = Object.entries(selectedEl.computedStyles)
      .map(([k, v]) => `  ${k}: ${v}`).join('\n');

    const message = [
      '[Browser element selected]',
      `Page: ${selectedEl.pageTitle} (${selectedEl.pageUrl})`,
      `Element: <${selectedEl.tag}>`,
      `Selector: ${selectedEl.selector}`,
      selectedEl.xpath ? `XPath: ${selectedEl.xpath}` : '',
      `Breadcrumb: ${chainStr}`,
      selectedEl.text ? `Text: "${selectedEl.text.slice(0, 200)}"` : '',
      selectedEl.html ? `HTML: ${selectedEl.html.slice(0, 500)}` : '',
      stylesStr ? `Styles:\n${stylesStr}` : '',
      '',
      `Change: ${promptText.trim()}`,
    ].filter(Boolean).join('\n');

    try {
      await window.cloudyAPI?.writeToTerminal(message + '\r');
      setPromptText('');
      setTimeout(() => setSending(false), 500);
    } catch {
      setSending(false);
    }
  }, [selectedEl, promptText]);

  const handleSendToClaudeKeyDown = useCallback((e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSendToClaude();
    }
  }, [handleSendToClaude]);

  const clearSelection = useCallback(() => {
    setSelectedEl(null);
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
      wv.addEventListener('did-finish-load', () => { injectConsoleCapture(); });
    }

    const consoleHandler = (e: any) => {
      const msg = e.message || '';
      if (msg.startsWith(CLOUDY_ELEMENT_PREFIX)) {
        try {
          const data = JSON.parse(msg.slice(CLOUDY_ELEMENT_PREFIX.length));
          handleElementSelected(data);
        } catch {}
      }
    };
    wv.addEventListener('console-message', consoleHandler);

    return () => {
      if (wv) wv.removeEventListener('console-message', consoleHandler);
    };
  }, [handleElementSelected, injectConsoleCapture]);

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
          <span>🎯 Click any element to select it</span>
          <button className="browser-btn" onClick={toggleSelecting}>Cancel</button>
        </div>
      )}

      {/* ── Webview ────────────────────────── */}
      <div className="browser-content" ref={webviewContainerRef} />

      {/* ── Element info + prompt ──────────── */}
      {selectedEl && (
        <div className="browser-element-section">
          <div className="browser-element-header-bar">
            <div className="browser-element-badge">
              <span className="browser-el-tag">&lt;{selectedEl.tag}&gt;</span>
              <span className="browser-el-dims">{selectedEl.boxModel.width}×{selectedEl.boxModel.height}</span>
            </div>
            <div className="browser-element-breadcrumb">
              {selectedEl.parentChain.join(' > ')}
            </div>
            <button className="browser-clear-btn" onClick={clearSelection} title="Clear selection">
              <FiX size={14} />
            </button>
          </div>

          <div className="browser-element-details">
            <div className="browser-el-row"><span className="browser-el-label">Selector</span><code>{selectedEl.selector}</code></div>
            {selectedEl.xpath && <div className="browser-el-row"><span className="browser-el-label">XPath</span><code>{selectedEl.xpath}</code></div>}
            {selectedEl.text && <div className="browser-el-row"><span className="browser-el-label">Text</span><span>{selectedEl.text.slice(0, 150)}</span></div>}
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
              {sending ? 'Sent' : 'Send'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

export default BrowserPanel;
