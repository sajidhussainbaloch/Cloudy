import type {
  AnthropicRequest, AnthropicResponse, AnthropicContentBlock,
  OpenAIRequest, OpenAIResponse, OpenAIStreamChunk,
  AnthropicTool, OpenAITool, AnthropicMessage, OpenAIMessage,
} from './types';

export function anthropicToOpenAI(request: AnthropicRequest, targetModel: string, vision?: boolean): OpenAIRequest {
  const messages: OpenAIMessage[] = [];
  const canUseVision = vision !== false;

  if (request.system) {
    const systemContent = typeof request.system === 'string'
      ? request.system
      : request.system.filter((b: any) => b.type === 'text').map((b: any) => b.text).join('\n');
    if (systemContent) messages.push({ role: 'system', content: systemContent });
  }

  for (const msg of request.messages) {
    messages.push(...convertAnthropicMessage(msg, canUseVision));
  }

  const openaiReq: OpenAIRequest = {
    model: targetModel, messages,
    max_tokens: request.max_tokens,
    temperature: request.temperature,
    top_p: request.top_p,
    stream: request.stream,
  };
  if (request.stop_sequences?.length) openaiReq.stop = request.stop_sequences;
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
  const textParts = contentBlocks.filter((b: any) => b.type === 'text').map((b: any) => b.text);
  const toolUseParts = contentBlocks.filter((b: any) => b.type === 'tool_use');
  const toolResultParts = contentBlocks.filter((b: any) => b.type === 'tool_result');

  const imageParts: { type: 'image_url'; image_url: { url: string } }[] = [];
  if (canUseVision !== false) {
    const imgBlocks = contentBlocks.filter((b: any) => b.type === 'image' || b.type === 'image_url');
    for (const b of imgBlocks) {
      if (b.type === 'image') {
        imageParts.push({ type: 'image_url' as const, image_url: { url: `data:${(b as any).source.media_type};base64,${(b as any).source.data}` } });
      } else {
        imageParts.push(b as any);
      }
    }
  }

  if (toolUseParts.length > 0 && msg.role === 'assistant') {
    return [{
      role: 'assistant', content: textParts.join('\n') || null,
      tool_calls: toolUseParts.map((tu: any) => ({
        id: tu.id, type: 'function' as const,
        function: { name: tu.name, arguments: JSON.stringify(tu.input) },
      })),
    }];
  }
  if (toolResultParts.length > 0 && msg.role === 'user') {
    return toolResultParts.map((tr: any) => ({ role: 'tool' as const, tool_call_id: tr.tool_use_id, content: tr.content }));
  }
  if (msg.role === 'user' && imageParts.length > 0) {
    const parts: ({ type: 'text'; text: string } | { type: 'image_url'; image_url: { url: string } })[] = [...imageParts];
    if (textParts.length > 0) parts.unshift({ type: 'text', text: textParts.join('\n') });
    return [{ role: 'user', content: parts as unknown as string }];
  }
  return [{ role: msg.role as 'user' | 'assistant', content: textParts.join('\n') }];
}

function convertTool(tool: AnthropicTool): OpenAITool {
  return { type: 'function', function: { name: tool.name, description: tool.description, parameters: tool.input_schema as any } };
}

export function openAIResponseToAnthropic(response: OpenAIResponse, modelName: string, requestId?: string): AnthropicResponse {
  const choice = response.choices[0];
  const content: AnthropicContentBlock[] = [];
  if (choice.message.content) content.push({ type: 'text', text: choice.message.content as string });
  if (choice.message.tool_calls) {
    for (const tc of choice.message.tool_calls) {
      let parsedInput: Record<string, unknown>;
      try { parsedInput = JSON.parse(tc.function.arguments); } catch { parsedInput = {}; }
      content.push({ type: 'tool_use', id: tc.id, name: tc.function.name, input: parsedInput });
    }
  }
  const stopReasonMap: Record<string, AnthropicResponse['stop_reason']> = { stop: 'end_turn', length: 'max_tokens', tool_calls: 'tool_use', content_filter: 'end_turn' };
  return {
    id: response.id || requestId || `msg_${Date.now().toString(36)}`,
    type: 'message', role: 'assistant', content, model: modelName,
    stop_reason: stopReasonMap[choice.finish_reason || ''] || null,
    usage: response.usage ? { input_tokens: response.usage.prompt_tokens, output_tokens: response.usage.completion_tokens } : { input_tokens: 0, output_tokens: 0 },
  };
}

export function buildAnthropicStreamStart(messageId: string, modelName: string, inputTokens: number): string {
  return (
    `event: message_start\ndata: ${JSON.stringify({ type: 'message_start', message: { id: messageId, type: 'message', role: 'assistant', model: modelName, content: [], usage: { input_tokens: inputTokens } } })}\n\n` +
    `event: content_block_start\ndata: ${JSON.stringify({ type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } })}\n\n`
  );
}
