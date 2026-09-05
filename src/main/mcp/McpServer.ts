import http from 'http';
import path from 'path';
import fs from 'fs';
import os from 'os';
import { ipcMain, BrowserWindow } from 'electron';
import { isBrowserOpen } from '../browser/browser';

const MCP_PORT_START = 3457;
const REQUEST_TIMEOUT = 15000;

interface PendingRequest {
  resolve: (value: unknown) => void;
  reject: (reason: unknown) => void;
  timer: ReturnType<typeof setTimeout>;
}

interface ToolDefinition {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
  handler: (args: Record<string, unknown>) => Promise<{ content: Array<{ type: string; text?: string; data?: string; mimeType?: string }> }>;
}

// ── Pending IPC maps ─────────────────────────
const pendingExecs = new Map<string, PendingRequest>();
const pendingScreenshots = new Map<string, PendingRequest>();

// ── Shared state ─────────────────────────────
let selectedElement: Record<string, unknown> | null = null;
let isVisionModel = false;

export function setSelectedElement(info: Record<string, unknown> | null) {
  selectedElement = info;
}

export function setModelVisionCapability(vision: boolean) {
  isVisionModel = vision;
  console.log(`[MCP] Vision capability set to ${vision}`);
}

// ── IPC Setup (called from main process) ─────
export function setupMcpIpc() {
  ipcMain.handle('mcp:exec-result', (_event, { id, result, error }: { id: string; result?: unknown; error?: string }) => {
    const pending = pendingExecs.get(id);
    if (!pending) return;
    clearTimeout(pending.timer);
    pendingExecs.delete(id);
    if (error) pending.reject(new Error(error));
    else pending.resolve(result);
  });

  ipcMain.handle('mcp:screenshot-result', (_event, { id, data, error }: { id: string; data?: string; error?: string }) => {
    const pending = pendingScreenshots.get(id);
    if (!pending) return;
    clearTimeout(pending.timer);
    pendingScreenshots.delete(id);
    if (error) pending.reject(new Error(error));
    else pending.resolve(data);
  });
}

// ── Renderer IPC helpers ─────────────────────
function sendToRenderer(type: 'execute-js' | 'capture-screenshot', payload: Record<string, unknown>): Promise<unknown> {
  if (!isBrowserOpen()) throw new Error('Browser is not open. Open the browser window first (Ctrl+B).');
  const wins = BrowserWindow.getAllWindows();
  const win = wins.find(w => !w.isDestroyed() && w.getTitle() === 'Cloudy Browser') || null;
  if (!win) throw new Error('Browser window is not available');

  const id = `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
  const map = type === 'execute-js' ? pendingExecs : pendingScreenshots;

  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      map.delete(id);
      reject(new Error(`IPC request timed out after ${REQUEST_TIMEOUT}ms`));
    }, REQUEST_TIMEOUT);
    map.set(id, { resolve, reject, timer });
    win.webContents.send(`mcp:${type}`, { id, ...payload });
  });
}

// ── Tool definitions ─────────────────────────
const tools: ToolDefinition[] = [
  {
    name: 'get_selected_element',
    description:
      'Returns the HTML element that the user last selected in the Cloudy browser panel using the crosshair element selector. Rich payload includes: tag name, CSS selector, XPath, text content, outer HTML, all attributes, parent DOM chain (breadcrumb up to 6 levels), computed CSS styles (~20 key properties), box model (x, y, width, height), ARIA info, page URL, and page title.',
    inputSchema: { type: 'object', properties: {}, required: [] },
    handler: async () => {
      if (!selectedElement) {
        return {
          content: [
            {
              type: 'text',
              text: JSON.stringify(
                {
                  error: 'No element selected',
                  hint: 'Use the crosshair tool (Ctrl+B → click crosshair icon) in the Cloudy browser panel to select an element first.',
                },
                null,
                2,
              ),
            },
          ],
        };
      }
      return { content: [{ type: 'text', text: JSON.stringify(selectedElement, null, 2) }] };
    },
  },
  {
    name: 'execute_javascript',
    description:
      'Execute arbitrary JavaScript code in the Chromium webview browser page and return the result. The code runs in the context of the current page. Return value is stringified.',
    inputSchema: {
      type: 'object',
      properties: { code: { type: 'string', description: 'JavaScript code to execute in the browser page' } },
      required: ['code'],
    },
    handler: async ({ code }) => {
      if (typeof code !== 'string') throw new Error('code must be a string');
      const result = await sendToRenderer('execute-js', { code });
      return { content: [{ type: 'text', text: String(result) }] };
    },
  },
  {
    name: 'get_dom_snapshot',
    description: "Returns the full outerHTML of the current page's document element. Useful for understanding the complete page structure including all DOM nodes.",
    inputSchema: { type: 'object', properties: {}, required: [] },
    handler: async () => {
      const html = await sendToRenderer('execute-js', { code: 'document.documentElement.outerHTML' });
      return { content: [{ type: 'text', text: String(html) }] };
    },
  },
  {
    name: 'capture_screenshot',
    description:
      'Capture a screenshot of the current browser page. Returns a base64-encoded PNG image that vision-capable models can analyze to understand the visual state.',
    inputSchema: { type: 'object', properties: {}, required: [] },
    handler: async () => {
      if (!isVisionModel) {
        return { content: [{ type: 'text', text: JSON.stringify({ error: 'The current model does not support vision/image processing. Screenshot capture is not available.' }) }] };
      }
      const data = await sendToRenderer('capture-screenshot', {});
      if (typeof data !== 'string') throw new Error('Screenshot capture failed');
      return { content: [{ type: 'image', data, mimeType: 'image/png' }] };
    },
  },
  {
    name: 'get_console_logs',
    description:
      'Returns captured console.log, console.warn, and console.error messages from the current browser page since it was loaded. Each entry includes severity level, text content, and timestamp.',
    inputSchema: { type: 'object', properties: {}, required: [] },
    handler: async () => {
      const logs = await sendToRenderer('execute-js', {
        code: 'JSON.stringify(window.__cloudyConsole || [])',
      });
      return { content: [{ type: 'text', text: String(logs) }] };
    },
  },
  {
    name: 'inspect_styles',
    description:
      'Get detailed computed styles and matched CSS rules for an element identified by a CSS selector. Returns all computed CSS properties, the actual rule declarations that apply, element box model, and attributes.',
    inputSchema: {
      type: 'object',
      properties: {
        selector: {
          type: 'string',
          description: 'CSS selector for the target element (e.g. ".btn-submit", "#header", "div.container > p")',
        },
      },
      required: ['selector'],
    },
    handler: async ({ selector }) => {
      if (typeof selector !== 'string') throw new Error('selector must be a string');
      const escaped = selector.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
      const code = [
        '(function(){',
        `  var sel = '${escaped}';`,
        "  var el = document.querySelector(sel);",
        "  if (!el) return JSON.stringify({ error: 'Element not found: ' + sel });",
        "  var cs = getComputedStyle(el);",
        "  var computed = {};",
        "  for (var i = 0; i < cs.length; i++) { var prop = cs[i]; computed[prop] = cs.getPropertyValue(prop); }",
        "  var rules = [];",
        "  try {",
        "    for (var s = 0; s < document.styleSheets.length; s++) {",
        "      var sheet = document.styleSheets[s];",
        "      try {",
        "        for (var r = 0; r < (sheet.cssRules || []).length; r++) {",
        "          var rule = sheet.cssRules[r];",
        "          if (rule.selectorText && el.matches(rule.selectorText))",
        "            rules.push({ selector: rule.selectorText, css: rule.cssText });",
        "        }",
        "      } catch(e) {}",
        "    }",
        "  } catch(e) {}",
        "  var attrs = {};",
        "  for (var a = 0; a < el.attributes.length; a++) attrs[el.attributes[a].name] = el.attributes[a].value;",
        "  var r = el.getBoundingClientRect();",
        "  return JSON.stringify({",
        "    tag: el.tagName.toLowerCase(),",
        "    id: el.id || null,",
        "    className: el.className || null,",
        "    attributes: attrs,",
        "    box: { x: r.x, y: r.y, width: r.width, height: r.height, top: r.top, right: r.right, bottom: r.bottom, left: r.left },",
        "    computed: computed,",
        "    matchedRules: rules",
        "  });",
        '})()',
      ].join('\n');
      const result = await sendToRenderer('execute-js', { code });
      return { content: [{ type: 'text', text: String(result) }] };
    },
  },
  {
    name: 'modify_styles',
    description:
      'Apply inline CSS style changes to an element identified by a CSS selector. Accepts a map of CSS property-value pairs. Changes are applied immediately via element.style and are visible in the browser live preview.',
    inputSchema: {
      type: 'object',
      properties: {
        selector: { type: 'string', description: 'CSS selector for the target element' },
        styles: {
          type: 'object',
          description:
            'CSS property-value map using camelCase keys (e.g. { "backgroundColor": "#8B5CF6", "padding": "12px", "borderRadius": "8px" })',
        },
      },
      required: ['selector', 'styles'],
    },
    handler: async ({ selector, styles }) => {
      if (typeof selector !== 'string') throw new Error('selector must be a string');
      if (!styles || typeof styles !== 'object') throw new Error('styles must be an object');
      const escaped = selector.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
      const stylesJson = JSON.stringify(styles);
      const code = [
        '(function(){',
        `  var sel = '${escaped}';`,
        "  var el = document.querySelector(sel);",
        "  if (!el) return JSON.stringify({ success: false, error: 'Element not found: ' + sel });",
        `  var styles = ${stylesJson};`,
        "  for (var prop in styles) { el.style[prop] = styles[prop]; }",
        "  return JSON.stringify({ success: true, applied: Object.keys(styles) });",
        '})()',
      ].join('\n');
      const result = await sendToRenderer('execute-js', { code });
      return { content: [{ type: 'text', text: String(result) }] };
    },
  },
  {
    name: 'get_page_info',
    description:
      'Get meta information about the current browser page including the URL, document title, and viewport dimensions.',
    inputSchema: { type: 'object', properties: {}, required: [] },
    handler: async () => {
      const code =
        'JSON.stringify({ url: location.href, title: document.title, viewport: { width: window.innerWidth, height: window.innerHeight } })';
      const result = await sendToRenderer('execute-js', { code });
      return { content: [{ type: 'text', text: String(result) }] };
    },
  },
  {
    name: 'reload_page',
    description: 'Reload the current page in the Cloudy Chromium browser. Useful after making CSS or DOM changes to verify the result in a fresh page load.',
    inputSchema: { type: 'object', properties: {}, required: [] },
    handler: async () => {
      await sendToRenderer('execute-js', { code: 'location.reload()' });
      return { content: [{ type: 'text', text: JSON.stringify({ success: true, message: 'Page reload initiated' }) }] };
    },
  },
  {
    name: 'navigate',
    description: 'Navigate the browser to a specified URL. Accepts a URL string (with or without protocol). Example: "https://www.youtube.com" or "youtube.com".',
    inputSchema: {
      type: 'object',
      properties: { url: { type: 'string', description: 'The URL to navigate to' } },
      required: ['url'],
    },
    handler: async ({ url }) => {
      if (typeof url !== 'string') throw new Error('url must be a string');
      const escaped = url.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
      await sendToRenderer('execute-js', {
        code: [
          '(function(){',
          `  var u = '${escaped}';`,
          "  if (u && !/^https?:\\/\\//i.test(u)) u = 'http://' + u;",
          "  location.href = u;",
          "  return JSON.stringify({ success: true, url: u });",
          '})()',
        ].join('\n'),
      });
      return { content: [{ type: 'text', text: JSON.stringify({ success: true, url }) }] };
    },
  },
];

// ── JSON-RPC handler ─────────────────────────

function handleJsonRpc(body: unknown): Promise<unknown> {
  const msg = body as Record<string, unknown> | undefined;
  const id = msg?.id ?? null;
  const method = msg?.method as string | undefined;
  const params = msg?.params as Record<string, unknown> | undefined;

  if (!method) {
    return Promise.resolve({ jsonrpc: '2.0', id, error: { code: -32600, message: 'Method not specified' } });
  }

  if (method === 'ping') {
    return Promise.resolve({ jsonrpc: '2.0', id, result: {} });
  }

  if (method === 'initialize') {
    return Promise.resolve({
      jsonrpc: '2.0',
      id,
      result: {
        protocolVersion: '2024-11-05',
        capabilities: { tools: {} },
        serverInfo: { name: 'cloudy-browser-mcp', version: '0.1.0' },
      },
    });
  }

  // Notifications have no id
  if (method === 'notifications/initialized') {
    return Promise.resolve(null);
  }

  if (method === 'tools/list') {
    const available = isVisionModel ? tools : tools.filter((t) => t.name !== 'capture_screenshot');
    return Promise.resolve({
      jsonrpc: '2.0',
      id,
      result: {
        tools: available.map((t) => ({ name: t.name, description: t.description, inputSchema: t.inputSchema })),
      },
    });
  }

  if (method === 'tools/call') {
    const available = isVisionModel ? tools : tools.filter((t) => t.name !== 'capture_screenshot');
    const tool = available.find((t) => t.name === params?.name);
    if (!tool) {
      return Promise.resolve({
        jsonrpc: '2.0',
        id,
        error: { code: -32601, message: `Tool not found: ${String(params?.name ?? '')}` },
      });
    }
    const args = (params?.arguments as Record<string, unknown>) || {};
    return tool.handler(args).then(
      (result) => ({ jsonrpc: '2.0', id, result }),
      (error: unknown) => ({
        jsonrpc: '2.0',
        id,
        error: { code: -32000, message: error instanceof Error ? error.message : String(error) },
      }),
    );
  }

  return Promise.resolve({
    jsonrpc: '2.0',
    id,
    error: { code: -32601, message: `Method not found: ${method}` },
  });
}

// ── HTTP Server lifecycle ────────────────────

let server: http.Server | null = null;
let actualPort = 0;

export async function startMcpServer(): Promise<{ port: number }> {
  return new Promise((resolve, reject) => {
    let attempt = 0;

    function tryPort(port: number) {
      const s = http.createServer((req, res) => {
        res.setHeader('Access-Control-Allow-Origin', '*');
        res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
        res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
        res.setHeader('Connection', 'keep-alive');

        if (req.method === 'OPTIONS') {
          res.writeHead(200);
          res.end();
          return;
        }

        if (req.method !== 'POST' || req.url !== '/mcp') {
          res.writeHead(404, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ jsonrpc: '2.0', error: { code: -32000, message: 'Not found. Use POST /mcp' } }));
          return;
        }

        let body = '';
        req.on('data', (chunk) => (body += chunk));
        req.on('end', () => {
          let parsed: unknown;
          try {
            parsed = JSON.parse(body);
          } catch {
            res.writeHead(400, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } }));
            return;
          }

          handleJsonRpc(parsed).then((response) => {
            if (response === null) {
              // Notification — no response body
              res.writeHead(202);
              res.end();
              return;
            }
            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify(response));
          });
        });
      });

      // Prevent idle connection drops (default 5s keepAliveTimeout kills bridges)
      s.keepAliveTimeout = 120000;
      s.headersTimeout = 125000;

      s.on('error', (err: NodeJS.ErrnoException) => {
        if (err.code === 'EADDRINUSE') {
          attempt++;
          if (attempt < 10) {
            tryPort(port + 1);
          } else {
            reject(new Error('Could not find a free port for MCP server'));
          }
        } else {
          reject(err);
        }
      });

      s.listen(port, '127.0.0.1', () => {
        server = s;
        actualPort = port;
        // Write port to temp file so the bridge script (cloudy-mcp.js) can discover it
        try {
          const portFile = path.join(os.tmpdir(), '.cloudy-mcp-port.json');
          fs.writeFileSync(portFile, JSON.stringify({ port }), 'utf-8');
        } catch (_) { /* non-critical */ }
        console.log(`[MCP] Server listening on http://127.0.0.1:${port}`);
        resolve({ port });
      });
    }

    tryPort(MCP_PORT_START);
  });
}

export async function stopMcpServer(): Promise<void> {
  if (!server) return;
  return new Promise((resolve) => {
    server!.close(() => {
      server = null;
      actualPort = 0;
      console.log('[MCP] Server stopped');
      resolve();
    });
  });
}

export function getMcpPort(): number {
  return actualPort;
}
