import {acquireCloudQuota, ollamaChat} from './ollama.mjs';

// This adapter intentionally accepts only OpenRouter's free router or free
// model variants. It never enables paid fallback or accepts a caller URL.
const DEFAULT_FREE_MODEL = 'google/gemma-4-31b-it:free';

async function openRouterRateLimit(response) {
  let metadata;
  try { metadata = (await response.json())?.error?.metadata; } catch { /* Use a generic message for malformed upstream responses. */ }
  const source = metadata?.limit_source;
  let message = source === 'upstream_provider_shared_pool'
    ? 'OpenRouter model provider is rate limited; try again later'
    : source === 'openrouter_free_tier_per_minute'
      ? 'OpenRouter free-model account rate limit reached; try again later'
      : 'OpenRouter request rate limited; try again later';
  const header = response.headers?.get?.('retry-after');
  const candidate = metadata?.retry_after_seconds ?? (typeof header === 'string' && /^\d+$/.test(header) ? Number(header) : undefined);
  if (typeof candidate === 'number' && Number.isFinite(candidate) && candidate >= 1 && candidate <= 86400) {
    message += ` (retry in ${Math.ceil(candidate)} seconds)`;
  }
  const error = new Error(message);
  if (source === 'upstream_provider_shared_pool') error.code = 'OPENROUTER_PROVIDER_LIMIT';
  return error;
}

export async function openRouterChat(messages, {apiKey, model = DEFAULT_FREE_MODEL, format, request = fetch, acquire = acquireCloudQuota} = {}) {
  if (!apiKey) throw new Error('OpenRouter API key is required');
  if (model !== 'openrouter/free' && !/^[a-z0-9][a-z0-9._-]*\/[a-z0-9][a-z0-9._-]*:free$/i.test(model)) {
    throw new Error('OpenRouter model must be openrouter/free or a :free model');
  }
  // Earlier configurations used the random free router. Pin that alias to a
  // free instruct model so a randomly selected reasoning model cannot consume
  // the entire output budget without returning a response.
  const selectedModel = model === 'openrouter/free' ? DEFAULT_FREE_MODEL : model;
  if (!Array.isArray(messages) || !messages.length) throw new Error('OpenRouter messages are required');
  async function send(selected) {
    const release = acquire();
    try {
    let response;
    try { response = await request('https://openrouter.ai/api/v1/chat/completions', {
      method:'POST',
      headers:{'Content-Type':'application/json', Authorization:`Bearer ${apiKey}`},
      // This free instruct model supports disabling optional reasoning and JSON
      // object output. Do not assume other free models support these options.
      body:JSON.stringify({model:selected, messages, max_tokens:2048, stream:false,
        ...((selected === DEFAULT_FREE_MODEL || selected === 'openrouter/free') ? {reasoning:{enabled:false}} : {}),
        ...((selected === DEFAULT_FREE_MODEL || selected === 'openrouter/free') && format === 'json' ? {response_format:{type:'json_object'}} : {}),
      }),
      signal:AbortSignal.timeout(30000),
    }); } catch (cause) {
      if (!['AbortError', 'TimeoutError', 'TypeError'].includes(cause?.name)) throw cause;
      const error = new Error('OpenRouter temporarily unavailable; try again later');
      error.code = 'OPENROUTER_UNAVAILABLE';
      throw error;
    }
    if (!response.ok) {
      if (response.status === 429) throw await openRouterRateLimit(response);
      if ([500, 502, 503, 504].includes(response.status)) {
        const error = new Error('OpenRouter temporarily unavailable; try again later');
        error.code = 'OPENROUTER_UNAVAILABLE';
        throw error;
      }
      throw new Error(`OpenRouter request failed (${response.status})`);
    }
    const result = await response.json();
    const content = result?.choices?.[0]?.message?.content;
    if (typeof content !== 'string' || !content.trim()) {
      const error = new Error('OpenRouter returned no content');
      error.code = 'OPENROUTER_EMPTY_CONTENT';
      throw error;
    }
    return content;
    } finally {
      release();
    }
  }
  try {
    return await send(selectedModel);
  } catch (error) {
    // A single free-router retry can recover from a busy provider or empty
    // model output. Account limits and other errors do not consume a retry.
    if (!['OPENROUTER_PROVIDER_LIMIT', 'OPENROUTER_EMPTY_CONTENT', 'OPENROUTER_UNAVAILABLE'].includes(error?.code)) throw error;
    return send('openrouter/free');
  }
}

export async function modelChat(messages, options = {}) {
  const provider = (process.env.LLM_PROVIDER || 'ollama').toLowerCase();
  if (provider === 'ollama') return ollamaChat(messages, options);
  if (provider === 'openrouter') return openRouterChat(messages, {apiKey:process.env.OPENROUTER_API_KEY, model:process.env.OPENROUTER_MODEL || DEFAULT_FREE_MODEL, format:options.format});
  throw new Error('Cloud model provider is not supported');
}
