#!/usr/bin/env node
// Cloudy Browser MCP — stdio-to-HTTP bridge for Claude Code.
// Spawned by Claude Code via .mcp.json. Reads JSON-RPC from stdin,
// proxies to the Cloudy MCP HTTP server, writes responses to stdout.

const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');

const MCP_HOST = '127.0.0.1';

// Read port from temp file written by the MCP server, fall back to 3457
let MCP_PORT = 3457;
try {
  const portFile = path.join(os.tmpdir(), '.cloudy-mcp-port.json');
  if (fs.existsSync(portFile)) {
    const data = JSON.parse(fs.readFileSync(portFile, 'utf-8'));
    if (data && data.port) MCP_PORT = data.port;
    process.stderr.write('[cloudy-mcp] Using MCP port ' + MCP_PORT + ' from ' + portFile + '\n');
  } else {
    process.stderr.write('[cloudy-mcp] Port file not found at ' + portFile + ', using default ' + MCP_PORT + '\n');
  }
} catch (e) {
  process.stderr.write('[cloudy-mcp] Error reading port file: ' + (e.message || String(e)) + ', using default ' + MCP_PORT + '\n');
}

const TIMEOUT_MS = 30000;
const MAX_RETRIES = 3;
const RETRY_DELAY_MS = 1000;

// Reuse connections to the MCP server
const agent = new http.Agent({ keepAlive: true, maxSockets: 1 });

function postToServer(body, attempt = 0) {
  return new Promise((resolve) => {
    const data = JSON.stringify(body);
    const resolved = false;

    const req = http.request(
      {
        hostname: MCP_HOST,
        port: MCP_PORT,
        path: '/mcp',
        method: 'POST',
        agent,
        headers: {
          'Content-Type': 'application/json',
          'Content-Length': Buffer.byteLength(data),
          Connection: 'keep-alive',
        },
        timeout: TIMEOUT_MS,
      },
      (res) => {
        let chunk = '';
        res.on('data', (c) => (chunk += c));
        res.on('end', () => {
          if (resolved) return;
          try {
            resolve(JSON.parse(chunk));
          } catch {
            resolve({
              jsonrpc: '2.0',
              id: body.id != null ? body.id : null,
              error: { code: -32603, message: 'Invalid JSON response from MCP server' },
            });
          }
        });
      },
    );

    const cleanup = () => {
      req.destroy();
    };

    const onError = (err) => {
      if (resolved) return;
      if (attempt < MAX_RETRIES && err.code === 'ECONNREFUSED') {
        // Server might still be starting up — retry
        process.stderr.write('[cloudy-mcp] Connection refused (attempt ' + (attempt + 1) + '/3), retrying in ' + RETRY_DELAY_MS + 'ms\n');
        setTimeout(() => {
          resolve(postToServer(body, attempt + 1));
        }, RETRY_DELAY_MS);
      } else {
        const errMsg = attempt > 0
          ? 'MCP server at ' + MCP_HOST + ':' + MCP_PORT + ' not ready yet (attempt ' + (attempt + 1) + '/3). Make sure Cloudy is running with browser open (Ctrl+B).'
          : 'Cannot connect to MCP server at ' + MCP_HOST + ':' + MCP_PORT + '. Make sure Cloudy is running with browser open (Ctrl+B).';
        process.stderr.write('[cloudy-mcp] Error: ' + errMsg + ' (' + (err.code || err.message || String(err)) + ')\n');
        resolve({
          jsonrpc: '2.0',
          id: body.id != null ? body.id : null,
          error: { code: -32000, message: errMsg },
        });
      }
    };

    req.on('error', onError);
    req.on('timeout', () => {
      req.destroy();
      onError(new Error('timeout'));
    });

    req.write(data);
    req.end();
  });
}

let buffer = '';

process.stdin.on('data', async (chunk) => {
  buffer += chunk.toString();
  const lines = buffer.split('\n');
  buffer = lines.pop() || '';

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) continue;

    let parsed;
    try {
      parsed = JSON.parse(trimmed);
    } catch {
      process.stdout.write(
        JSON.stringify({
          jsonrpc: '2.0',
          id: null,
          error: { code: -32700, message: 'Parse error' },
        }) + '\n',
      );
      continue;
    }

    // Notifications — forward but don't wait for response
    if (parsed.id == null) {
      postToServer(parsed).catch(() => {});
      continue;
    }

    try {
      const response = await postToServer(parsed);
      process.stdout.write(JSON.stringify(response) + '\n');
    } catch {
      process.stdout.write(
        JSON.stringify({
          jsonrpc: '2.0',
          id: parsed.id,
          error: { code: -32000, message: 'Bridge error processing request' },
        }) + '\n',
      );
    }
  }
});

process.stdin.on('end', () => {
  const remaining = buffer.trim();
  if (remaining) {
    try {
      const parsed = JSON.parse(remaining);
      if (parsed.id != null) {
        postToServer(parsed).then((response) => {
          process.stdout.write(JSON.stringify(response) + '\n');
        });
      }
    } catch {
      // ignore parse errors on end
    }
  }
});

// Prevent crash on disconnected pipe or broken HTTP response
process.on('uncaughtException', () => {});
process.on('unhandledRejection', () => {});

process.stderr.write('[cloudy-mcp] Bridge started, connecting to ' + MCP_HOST + ':' + MCP_PORT + '\n');

// Startup health check — ping the MCP server
(function healthCheck() {
  const req = http.get('http://' + MCP_HOST + ':' + MCP_PORT + '/mcp', { timeout: 3000 }, (res) => {
    process.stderr.write('[cloudy-mcp] Health check: server responded (status ' + res.statusCode + ')\n');
    res.resume();
  });
  req.on('error', (err) => {
    process.stderr.write('[cloudy-mcp] Health check: ' + (err.code || err.message || String(err)) + ' — is Cloudy running with browser open?\n');
  });
  req.on('timeout', () => { req.destroy(); });
})();
