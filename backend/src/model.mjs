import {acquireCloudQuota, ollamaChat} from './ollama.mjs';

// This adapter intentionally accepts only OpenRouter's free router or free
// model variants. It never enables paid fallback or accepts a caller URL.
export async function openRouterChat(messages, {apiKey, model = 'openrouter/free', request = fetch} = {}) {
  if (!apiKey) throw new Error('OpenRouter API key is required');
  if (model !== 'openrouter/free' && !/^[a-z0-9][a-z0-9._-]*\/[a-z0-9][a-z0-9._-]*:free$/i.test(model)) {
    throw new Error('OpenRouter model must be openrouter/free or a :free model');
  }
  if (!Array.isArray(messages) || !messages.length) throw new Error('OpenRouter messages are required');
  const release = acquireCloudQuota();
  try {
    const response = await request('https://openrouter.ai/api/v1/chat/completions', {
      method:'POST',
      headers:{'Content-Type':'application/json', Authorization:`Bearer ${apiKey}`},
      body:JSON.stringify({model, messages, max_tokens:2048, stream:false}),
      signal:AbortSignal.timeout(120000),
    });
    if (!response.ok) {
      if (response.status === 429) throw new Error('OpenRouter free model quota or rate limit reached; try again later');
      throw new Error(`OpenRouter request failed (${response.status})`);
    }
    const result = await response.json();
    const content = result?.choices?.[0]?.message?.content;
    if (typeof content !== 'string' || !content.trim()) throw new Error('OpenRouter returned no content');
    return content;
  } finally {
    release();
  }
}

export async function modelChat(messages, options = {}) {
  const provider = (process.env.LLM_PROVIDER || 'ollama').toLowerCase();
  if (provider === 'ollama') return ollamaChat(messages, options);
  if (provider === 'openrouter') return openRouterChat(messages, {apiKey:process.env.OPENROUTER_API_KEY, model:process.env.OPENROUTER_MODEL || 'openrouter/free'});
  throw new Error('Cloud model provider is not supported');
}
