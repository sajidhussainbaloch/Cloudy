export interface ProviderPreset {
  name: string;
  baseUrl: string;
  apiKeyHint: string;
  knownModels: string[];
}

export const PROVIDER_PRESETS: ProviderPreset[] = [
  { name: 'DeepSeek', baseUrl: 'https://api.deepseek.com/v1', apiKeyHint: 'sk-...', knownModels: ['deepseek-chat', 'deepseek-reasoner'] },
  { name: 'OpenAI', baseUrl: 'https://api.openai.com/v1', apiKeyHint: 'sk-...', knownModels: ['gpt-4o', 'gpt-4o-mini', 'gpt-4-turbo'] },
  { name: 'Anthropic', baseUrl: 'https://api.anthropic.com', apiKeyHint: 'sk-ant-...', knownModels: ['claude-sonnet-4-20250514', 'claude-3-5-sonnet-20241022'] },
  { name: 'Groq', baseUrl: 'https://api.groq.com/openai/v1', apiKeyHint: 'gsk_...', knownModels: ['llama-3.3-70b-versatile', 'llama-3.1-8b-instant', 'mixtral-8x7b-32768'] },
  { name: 'Mistral', baseUrl: 'https://api.mistral.ai/v1', apiKeyHint: '...', knownModels: ['mistral-large-latest', 'mistral-small-latest', 'codestral-latest'] },
  { name: 'Together AI', baseUrl: 'https://api.together.xyz/v1', apiKeyHint: '...', knownModels: ['meta-llama/Llama-3.3-70B-Instruct-Turbo', 'deepseek-ai/DeepSeek-V3'] },
  { name: 'Fireworks AI', baseUrl: 'https://api.fireworks.ai/inference/v1', apiKeyHint: '...', knownModels: ['accounts/fireworks/models/llama-v3p3-70b-instruct'] },
  { name: 'Google Gemini', baseUrl: 'https://generativelanguage.googleapis.com/v1beta', apiKeyHint: 'AIza...', knownModels: ['gemini-2.0-flash', 'gemini-2.0-pro', 'gemini-1.5-pro'] },
  { name: 'OpenRouter', baseUrl: 'https://openrouter.ai/api/v1', apiKeyHint: 'sk-or-...', knownModels: ['anthropic/claude-3.5-sonnet', 'openai/gpt-4o', 'deepseek/deepseek-chat'] },
  { name: 'Perplexity', baseUrl: 'https://api.perplexity.ai', apiKeyHint: 'pplx-...', knownModels: ['sonar-pro', 'sonar'] },
  { name: 'xAI Grok', baseUrl: 'https://api.x.ai/v1', apiKeyHint: 'xai-...', knownModels: ['grok-2', 'grok-beta'] },
  { name: 'Cohere', baseUrl: 'https://api.cohere.com/v1', apiKeyHint: '...', knownModels: ['command-r-plus', 'command-r'] },
  { name: 'Replicate', baseUrl: 'https://api.replicate.com/v1', apiKeyHint: 'r8_...', knownModels: ['meta/meta-llama-3.3-70b-instruct'] },
  { name: 'Nebius AI', baseUrl: 'https://api.studio.nebius.ai/v1', apiKeyHint: '...', knownModels: ['meta-llama/Llama-3.3-70B-Instruct', 'deepseek-ai/DeepSeek-V3'] },
  { name: 'SambaNova', baseUrl: 'https://api.sambanova.ai/v1', apiKeyHint: '...', knownModels: ['Meta-Llama-3.3-70B-Instruct', 'DeepSeek-V3'] },
  { name: 'Lepton AI', baseUrl: 'https://api.lepton.ai/v1', apiKeyHint: '...', knownModels: ['llama3.3-70b', 'deepseek-v3'] },
  { name: 'DeepInfra', baseUrl: 'https://api.deepinfra.com/v1/openai', apiKeyHint: '...', knownModels: ['meta-llama/Llama-3.3-70B-Instruct'] },
  { name: 'LM Studio', baseUrl: 'http://localhost:1234/v1', apiKeyHint: 'not-needed (local)', knownModels: ['local-model'] },
  { name: 'Ollama', baseUrl: 'http://localhost:11434/v1', apiKeyHint: 'not-needed (local)', knownModels: ['llama3.3', 'codellama', 'mistral', 'deepseek-coder'] },
  { name: 'OpenCode', baseUrl: 'https://opencode.ai/zen/v1', apiKeyHint: 'sk-...', knownModels: ['deepseek-v4-flash-free', 'deepseek-v4-flash-pro', 'minimax-m3-free'] },
];

const INCOMPATIBLE_PATTERNS = [
  'embedding', 'embeddings', 'davinci', 'babbage', 'curie', 'ada',
  'whisper', 'tts', 'dall-e', 'dalle', 'moderation',
  'image', 'video', 'audio', 'transcription', 'translation',
  'preview', 'realtime', 'instruct',
];

export function filterCompatibleModels(models: string[]): string[] {
  return models.filter(name => !INCOMPATIBLE_PATTERNS.some(p => name.toLowerCase().includes(p)));
}
