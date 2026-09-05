import type {
  AnthropicRequest,
  AnthropicResponse,
  AnthropicContentBlock,
  AnthropicStreamEvent,
  OpenAIRequest,
  OpenAIResponse,
  OpenAIStreamChunk,
  AnthropicTool,
  OpenAITool,
  AnthropicMessage,
  OpenAIMessage,
} from './types';

export function anthropicToOpenAI(request: AnthropicRequest, targetModel: string, vision?: boolean): OpenAIRequest {
  const messages: OpenAIMessage[] = [];
  const canUseVision = vision !== false;

  if (request.system) {
    const systemContent = typeof request.system === 'string'
      ? request.system
      : request.system
          .filter((b) => b.type === 'text')
          .map((b) => (b as { type: 'text'; text: string }).text)
          .join('\n');

    if (systemContent) {
      messages.push({ role: 'system', content: systemContent });
    }
  }

  for (const msg of request.messages) {
    const converted = convertAnthropicMessage(msg, canUseVision);
    messages.push(...converted);
  }

  const openaiReq: OpenAIRequest = {
    model: targetModel,
    messages,
    max_tokens: request.max_tokens,
    temperature: request.temperature,
    top_p: request.top_p,
    stream: request.stream,
  };

  if (request.stop_sequences?.length) {
    openaiReq.stop = request.stop_sequences;
  }

  if (request.tools?.length) {
    openaiReq.tools = request.tools.map(convertTool);
    openaiReq.tool_choice = 'auto';
  }

  return openaiReq;
}

function convertAnthropicMessage(msg: AnthropicMessage, canUseVision?: boolean): OpenAIMessage[] {
  const contentBlocks = typeof msg.content === 'string'
    ? [{ type: 'text' as const, text: msg.content }]
    : msg.content;

  const textParts = contentBlocks
    .filter((b) => b.type === 'text')
    .map((b) => (b as { type: 'text'; text: string }).text);

  const toolUseParts = contentBlocks
    .filter((b) => b.type === 'tool_use')
    .map((b) => b as { type: 'tool_use'; id: string; name: string; input: Record<string, unknown> });

  const toolResultParts = contentBlocks
    .filter((b) => b.type === 'tool_result')
    .map((b) => b as { type: 'tool_result'; tool_use_id: string; content: string });

  // Only process images if the model supports vision
  const imageParts: { type: 'image_url'; image_url: { url: string } }[] = [];
  if (canUseVision !== false) {
    const imgBlocks = contentBlocks.filter((b) => b.type === 'image' || b.type === 'image_url');
    for (const b of imgBlocks) {
      if (b.type === 'image') {
        const img = b as { type: 'image'; source: { type: 'base64'; media_type: string; data: string } };
        imageParts.push({
          type: 'image_url' as const,
          image_url: { url: `data:${img.source.media_type};base64,${img.source.data}` },
        });
      } else {
        imageParts.push(b as { type: 'image_url'; image_url: { url: string } });
      }
    }
  }

  if (toolUseParts.length > 0 && msg.role === 'assistant') {
    return [{
      role: 'assistant',
      content: textParts.join('\n') || null,
      tool_calls: toolUseParts.map((tu) => ({
        id: tu.id,
        type: 'function' as const,
        function: {
          name: tu.name,
          arguments: JSON.stringify(tu.input),
        },
      })),
    }];
  }

  if (toolResultParts.length > 0 && msg.role === 'user') {
    return toolResultParts.map((tr) => ({
      role: 'tool' as const,
      tool_call_id: tr.tool_use_id,
      content: tr.content,
    }));
  }

  if (msg.role === 'user' && imageParts.length > 0) {
    const parts: ({ type: 'text'; text: string } | { type: 'image_url'; image_url: { url: string } })[] = [
      ...imageParts,
    ];
    if (textParts.length > 0) {
      parts.unshift({ type: 'text', text: textParts.join('\n') });
    }
    return [{ role: 'user', content: parts as unknown as string }];
  }

  return [{
    role: msg.role as 'user' | 'assistant',
    content: textParts.join('\n'),
  }];
}

function convertTool(tool: AnthropicTool): OpenAITool {
  return {
    type: 'function',
    function: {
      name: tool.name,
      description: tool.description,
      parameters: tool.input_schema,
    },
  };
}

export function openAIResponseToAnthropic(
  response: OpenAIResponse,
  modelName: string,
  requestId?: string
): AnthropicResponse {
  const choice = response.choices[0];
  const content: AnthropicContentBlock[] = [];

  if (choice.message.content) {
    content.push({
      type: 'text',
      text: choice.message.content as string,
    });
  }

  if (choice.message.tool_calls) {
    for (const tc of choice.message.tool_calls) {
      let parsedInput: Record<string, unknown>;
      try {
        parsedInput = JSON.parse(tc.function.arguments);
      } catch {
        parsedInput = {};
      }
      content.push({
        type: 'tool_use',
        id: tc.id,
        name: tc.function.name,
        input: parsedInput,
      });
    }
  }

  const stopReasonMap: Record<string, AnthropicResponse['stop_reason']> = {
    stop: 'end_turn',
    length: 'max_tokens',
    tool_calls: 'tool_use',
    content_filter: 'end_turn',
  };

  return {
    id: response.id || requestId || generateId(),
    type: 'message',
    role: 'assistant',
    content,
    model: modelName,
    stop_reason: stopReasonMap[choice.finish_reason || ''] || null,
    usage: response.usage
      ? {
          input_tokens: response.usage.prompt_tokens,
          output_tokens: response.usage.completion_tokens,
        }
      : { input_tokens: 0, output_tokens: 0 },
  };
}

export function openAIStreamToAnthropicSSE(
  chunk: OpenAIStreamChunk,
  messageId: string,
  modelName: string
): string | null {
  const choice = chunk.choices[0];
  if (!choice) return null;

  const finishReason = choice.finish_reason;

  if (finishReason === 'tool_calls') {
    return formatSSE('message_delta', {
      type: 'message_delta',
      delta: { stop_reason: 'tool_use' },
      usage: chunk.usage
        ? { output_tokens: chunk.usage.completion_tokens || 0 }
        : undefined,
    });
  }

  if (finishReason === 'stop' || finishReason === 'length') {
    const stopReason = finishReason === 'length' ? 'max_tokens' : 'end_turn';
    return (
      formatSSE('message_delta', {
        type: 'message_delta',
        delta: { stop_reason: stopReason },
        usage: chunk.usage
          ? { output_tokens: chunk.usage.completion_tokens || 0 }
          : undefined,
      }) +
      '\n' +
      formatSSE('message_stop', { type: 'message_stop' })
    );
  }

  const delta = choice.delta;

  if (delta.tool_calls) {
    const parts: string[] = [];
    for (const tc of delta.tool_calls) {
      if (tc.id && tc.function?.name) {
        parts.push(
          formatSSE('content_block_start', {
            type: 'content_block_start',
            index: tc.index ?? 0,
            content_block: {
              type: 'tool_use',
              id: tc.id,
              name: tc.function.name,
              input: {},
            },
          })
        );
      }
      if (tc.function?.arguments) {
        parts.push(
          formatSSE('content_block_delta', {
            type: 'content_block_delta',
            index: tc.index ?? 0,
            delta: {
              type: 'input_json_delta',
              partial_json: tc.function.arguments,
            },
          })
        );
      }
    }
    return parts.join('\n') || null;
  }

  if (delta.content !== undefined && delta.content !== null) {
    return formatSSE('content_block_delta', {
      type: 'content_block_delta',
      index: 0,
      delta: {
        type: 'text_delta',
        text: delta.content,
      },
    });
  }

  return null;
}

export function buildAnthropicStreamStart(messageId: string, modelName: string, inputTokens: number): string {
  return (
    formatSSE('message_start', {
      type: 'message_start',
      message: {
        id: messageId,
        type: 'message',
        role: 'assistant',
        model: modelName,
        content: [],
        usage: { input_tokens: inputTokens },
      },
    }) +
    '\n' +
    formatSSE('content_block_start', {
      type: 'content_block_start',
      index: 0,
      content_block: { type: 'text', text: '' },
    })
  );
}

export function buildAnthropicPing(): string {
  return formatSSE('ping', { type: 'ping' });
}

function formatSSE(event: string, data: unknown): string {
  return `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
}

function generateId(): string {
  return `msg_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}
