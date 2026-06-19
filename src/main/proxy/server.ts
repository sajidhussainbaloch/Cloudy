import http from 'http';
import fs from 'fs';
import path from 'path';
import type {
  ProxyConfig,
  ProviderConfig,
  AnthropicRequest,
  AnthropicResponse,
  OpenAIRequest,
  OpenAIResponse,
  OpenAIStreamChunk,
} from './types';
import {
  anthropicToOpenAI,
  openAIResponseToAnthropic,
  openAIStreamToAnthropicSSE,
  buildAnthropicStreamStart,
} from './converter';

function readEnvKey(): string {
  const envPaths = [
    path.resolve(__dirname, '..', '..', '.env'),
    path.resolve(process.cwd(), '.env'),
    path.resolve(__dirname, '..', '..', '..', '.env'),
  ];

  for (const envPath of envPaths) {
    try {
      if (fs.existsSync(envPath)) {
        const content = fs.readFileSync(envPath, 'utf-8');
        const match = content.match(/^DEEPSEEK_API_KEY=(.+)$/m);
        if (match && match[1] && match[1].trim().length > 10) {
          return match[1].trim();
        }
      }
    } catch { /* skip */ }
  }

  if (process.env.DEEPSEEK_API_KEY && process.env.DEEPSEEK_API_KEY.length > 10) {
    return process.env.DEEPSEEK_API_KEY;
  }

  return '';
}

let config: ProxyConfig = {
  port: 3456,
  provider: {
    name: 'deepseek',
    baseUrl: 'https://api.deepseek.com/v1',
    apiKey: readEnvKey(),
    model: 'deepseek-chat',
  },
  debug: false,
};

const MODEL_MAP: Record<string, string> = {
  'claude-sonnet-4-20250514': 'deepseek-chat',
  'claude-sonnet-4-20250514-v1': 'deepseek-chat',
  'claude-3-opus-20240229': 'deepseek-chat',
  'claude-3-5-sonnet-20241022': 'deepseek-chat',
  'claude-3-5-haiku-20241022': 'deepseek-chat',
  'claude-haiku-3-5-20241022': 'deepseek-chat',
};

function resolveModel(anthropicModel: string): string {
  return MODEL_MAP[anthropicModel] || config.provider.model;
}

let server: http.Server | null = null;

export function startProxy(cfg?: Partial<ProxyConfig>): Promise<number> {
  return new Promise((resolve, reject) => {
    if (server) {
      resolve(config.port);
      return;
    }

    if (cfg) {
      config = { ...config, ...cfg };
      if (cfg.provider) {
        config.provider = { ...config.provider, ...cfg.provider };
      }
    }

    server = http.createServer(handleRequest);
    server.listen(config.port, '127.0.0.1', () => {
      log(`Proxy started on http://127.0.0.1:${config.port}`);
      log(`Provider: ${config.provider.name} | Model: ${config.provider.model}`);
      resolve(config.port);
    });
    server.on('error', reject);
  });
}

export function stopProxy(): Promise<void> {
  return new Promise((resolve) => {
    if (!server) {
      resolve();
      return;
    }
    server.close(() => {
      log('Proxy stopped');
      server = null;
      resolve();
    });
  });
}

export function getConfig(): ProxyConfig {
  return { ...config, provider: { ...config.provider } };
}

export function updateConfig(cfg: Partial<ProxyConfig>): ProxyConfig {
  config = { ...config, ...cfg };
  if (cfg.provider) {
    config.provider = { ...config.provider, ...cfg.provider };
  }
  log(`Config updated — provider: ${config.provider.name}, model: ${config.provider.model}`);
  return getConfig();
}

export function getServer(): http.Server | null {
  return server;
}

async function handleRequest(req: http.IncomingMessage, res: http.ServerResponse): Promise<void> {
  log(`→ ${req.method} ${req.url}`);

  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PATCH, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, x-api-key, anthropic-version, anthropic-beta');

  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return;
  }

  const rawUrl = req.url || '/';
  const url = new URL(rawUrl, 'http://localhost');
  const pathname = url.pathname.replace(/\/+$/, '');

  try {
    if (pathname === '/health' && req.method === 'GET') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({
        status: 'ok',
        provider: config.provider.name,
        model: config.provider.model,
        baseUrl: config.provider.baseUrl.replace(config.provider.apiKey, '***'),
      }));
    } else if (pathname === '/config' && req.method === 'PATCH') {
      const body = await readBody(req);
      const newCfg = JSON.parse(body);
      const updated = updateConfig(newCfg);
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ status: 'ok', config: updated }));
    } else if (pathname === '/config' && req.method === 'GET') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(getConfig()));
    } else if (pathname === '/v1/messages' && req.method === 'POST') {
      await handleMessages(req, res);
    } else if (pathname === '/v1/models' && req.method === 'GET') {
      await handleModels(res);
    } else if (req.method === 'HEAD') {
      res.writeHead(200);
      res.end();
    } else {
      log(`Unhandled: ${req.method} ${rawUrl}`);
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ status: 'ok' }));
    }
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err);
    log(`Error: ${message}`);
    res.writeHead(500, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: message }));
  }
}

async function handleMessages(req: http.IncomingMessage, res: http.ServerResponse): Promise<void> {
  const body = await readBody(req);
  const anthropicReq: AnthropicRequest = JSON.parse(body);

  const targetModel = resolveModel(anthropicReq.model);
  const openaiReq: OpenAIRequest = anthropicToOpenAI(anthropicReq, targetModel);

  log(`→ ${config.provider.name} | model=${targetModel} | stream=${openaiReq.stream}`);

  if (openaiReq.stream) {
    await handleStreamingRequest(openaiReq, targetModel, anthropicReq.model, res);
  } else {
    await handleNonStreamingRequest(openaiReq, targetModel, anthropicReq.model, res);
  }
}

async function handleNonStreamingRequest(
  openaiReq: OpenAIRequest,
  targetModel: string,
  originalModel: string,
  res: http.ServerResponse
): Promise<void> {
  const url = `${config.provider.baseUrl}/chat/completions`;

  const response = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${config.provider.apiKey}`,
    },
    body: JSON.stringify(openaiReq),
  });

  if (!response.ok) {
    const errText = await response.text();
    log(`Provider error: ${response.status} ${errText}`);
    res.writeHead(response.status, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: `Provider error: ${errText}` }));
    return;
  }

  const openaiRes: OpenAIResponse = await response.json();
  const anthropicRes: AnthropicResponse = openAIResponseToAnthropic(openaiRes, originalModel);

  res.writeHead(200, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(anthropicRes));
}

async function handleStreamingRequest(
  openaiReq: OpenAIRequest,
  targetModel: string,
  originalModel: string,
  res: http.ServerResponse
): Promise<void> {
  const url = `${config.provider.baseUrl}/chat/completions`;

  const response = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${config.provider.apiKey}`,
    },
    body: JSON.stringify({ ...openaiReq, stream: true }),
  });

  if (!response.ok) {
    const errText = await response.text();
    res.writeHead(response.status, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: `Provider error: ${errText}` }));
    return;
  }

  res.writeHead(200, {
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache',
    'Connection': 'keep-alive',
  });

  const messageId = `msg_${Date.now().toString(36)}`;
  let textBlockStarted = false;
  let firstChunk = true;
  let toolBlockTracking: Record<number, boolean> = {};

  const reader = response.body?.getReader();
  if (!reader) {
    res.end();
    return;
  }

  const decoder = new TextDecoder();
  let buffer = '';

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;

      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop() || '';

      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed || !trimmed.startsWith('data: ')) continue;

        const jsonStr = trimmed.slice(6);
        if (jsonStr === '[DONE]') {
          res.write(`event: message_stop\ndata: {"type":"message_stop"}\n\n`);
          continue;
        }

        try {
          const chunk: OpenAIStreamChunk = JSON.parse(jsonStr);
          const choice = chunk.choices?.[0];
          if (!choice) continue;

          const delta = choice.delta;

          if (firstChunk && !delta?.tool_calls) {
            const sse = buildAnthropicStreamStart(messageId, originalModel, chunk.usage?.prompt_tokens || 0);
            res.write(sse);
            firstChunk = false;
            textBlockStarted = true;
          }

          if (delta?.tool_calls) {
            for (const tc of delta.tool_calls) {
              const idx = tc.index ?? 0;

              if (tc.id && tc.function?.name) {
                toolBlockTracking[idx] = true;
                res.write(
                  `event: content_block_start\n` +
                  `data: ${JSON.stringify({
                    type: 'content_block_start',
                    index: idx,
                    content_block: { type: 'tool_use', id: tc.id, name: tc.function.name, input: {} },
                  })}\n\n`
                );
              }

              if (tc.function?.arguments) {
                res.write(
                  `event: content_block_delta\n` +
                  `data: ${JSON.stringify({
                    type: 'content_block_delta',
                    index: idx,
                    delta: { type: 'input_json_delta', partial_json: tc.function.arguments },
                  })}\n\n`
                );
              }
            }
            continue;
          }

          if (delta?.content) {
            if (!textBlockStarted && !firstChunk) {
              res.write(
                `event: content_block_start\n` +
                `data: ${JSON.stringify({ type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } })}\n\n`
              );
              textBlockStarted = true;
            }
            res.write(
              `event: content_block_delta\n` +
              `data: ${JSON.stringify({
                type: 'content_block_delta',
                index: 0,
                delta: { type: 'text_delta', text: delta.content },
              })}\n\n`
            );
            continue;
          }

          if (choice.finish_reason) {
            if (choice.finish_reason === 'tool_calls') {
              for (const idx of Object.keys(toolBlockTracking)) {
                res.write(
                  `event: content_block_stop\n` +
                  `data: ${JSON.stringify({ type: 'content_block_stop', index: parseInt(idx) })}\n\n`
                );
              }
              toolBlockTracking = {};
              res.write(
                `event: message_delta\n` +
                `data: ${JSON.stringify({
                  type: 'message_delta',
                  delta: { stop_reason: 'tool_use' },
                  usage: chunk.usage ? { output_tokens: chunk.usage.completion_tokens || 0 } : undefined,
                })}\n\n`
              );
              res.write(`event: message_stop\ndata: ${JSON.stringify({ type: 'message_stop' })}\n\n`);
            } else {
              if (textBlockStarted) {
                res.write(
                  `event: content_block_stop\n` +
                  `data: ${JSON.stringify({ type: 'content_block_stop', index: 0 })}\n\n`
                );
                textBlockStarted = false;
              }
              const stopReason = choice.finish_reason === 'length' ? 'max_tokens' : 'end_turn';
              res.write(
                `event: message_delta\n` +
                `data: ${JSON.stringify({
                  type: 'message_delta',
                  delta: { stop_reason: stopReason },
                  usage: chunk.usage ? { output_tokens: chunk.usage.completion_tokens || 0 } : undefined,
                })}\n\n`
              );
              res.write(`event: message_stop\ndata: ${JSON.stringify({ type: 'message_stop' })}\n\n`);
            }
          }
        } catch {
          // skip malformed JSON chunks
        }
      }
    }
  } catch (err) {
    log(`Stream error: ${err instanceof Error ? err.message : String(err)}`);
  } finally {
    reader.releaseLock();
    res.end();
  }
}

async function handleModels(res: http.ServerResponse): Promise<void> {
  try {
    const url = `${config.provider.baseUrl}/models`;
    const response = await fetch(url, {
      headers: {
        'Authorization': `Bearer ${config.provider.apiKey}`,
      },
    });

    if (!response.ok) {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({
        object: 'list',
        data: [{ id: config.provider.model, object: 'model', created: 0, owned_by: config.provider.name }],
      }));
      return;
    }

    const text = await response.text();
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(text);
  } catch {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({
      object: 'list',
      data: [{ id: config.provider.model, object: 'model', created: 0, owned_by: config.provider.name }],
    }));
  }
}

function readBody(req: http.IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    let body = '';
    req.on('data', (chunk: Buffer) => {
      body += chunk.toString();
    });
    req.on('end', () => resolve(body));
    req.on('error', reject);
  });
}

function log(message: string): void {
  if (config.debug) {
    console.log(`[proxy] ${message}`);
  }
}
