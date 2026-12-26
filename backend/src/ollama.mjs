// A process-local guard limits accidental or abusive public cloud inference.
// It is not a billing cap: counters reset on restarts and are not shared.
export function createCloudQuota({limit = 10, intervalMs = 60 * 60 * 1000, now = Date.now} = {}) {
  if (!Number.isInteger(limit) || limit < 1 || limit > 60) throw new Error('Cloud model hourly limit must be between 1 and 60');
  let requests = [];
  let active = false;
  return {
    acquire() {
      const current = now();
      requests = requests.filter(time => current - time < intervalMs);
      if (active) throw new Error('Cloud model is busy; please try again shortly');
      if (requests.length >= limit) throw new Error('Cloud model hourly request limit reached; please try again later');
      active = true;
      requests.push(current);
      return () => { active = false; };
    },
  };
}

let cloudQuota;
export function acquireCloudQuota() {
  if (!cloudQuota) {
    const configured = process.env.LLM_MAX_REQUESTS_PER_HOUR;
    cloudQuota = createCloudQuota({limit:configured === undefined || configured === '' ? 10 : Number(configured)});
  }
  return cloudQuota.acquire();
}

// Explicitly invoked only; never makes requests at startup or submits transactions.
export async function ollamaChat(messages, {baseUrl, model, apiKey = '', request = fetch, format} = {}) {
  if (!baseUrl || !model || !Array.isArray(messages) || messages.length === 0) throw new Error('Ollama URL, model and messages are required');
  const base = new URL(baseUrl);
  if (!((base.protocol === 'https:' && base.hostname === 'ollama.com') || (base.protocol === 'http:' && ['localhost','127.0.0.1'].includes(base.hostname)))) throw new Error('Only Ollama Cloud or a local Ollama server is supported');
  if (base.hostname === 'ollama.com' && !apiKey) throw new Error('OLLAMA_API_KEY is required for Ollama Cloud');
  const release = base.hostname === 'ollama.com' ? acquireCloudQuota() : () => {};
  try {
    const response = await request(`${base.href.replace(/\/$/, '')}/chat`, {
      method:'POST', headers:{'Content-Type':'application/json', ...(base.hostname === 'ollama.com' && apiKey ? {Authorization:`Bearer ${apiKey}`} : {})},
      // Ollama Cloud does not currently support structured outputs. Keep the
      // JSON-only prompt and validate the response locally instead.
      body:JSON.stringify({model, messages, stream:false, ...(format && base.hostname !== 'ollama.com' ? {format} : {})}), signal:AbortSignal.timeout(120000),
    });
    if (!response.ok) throw new Error(response.status === 402 ? 'Ollama Cloud needs usage credits or an active subscription; check your Ollama account or configure a local model.' : `Ollama request failed (${response.status})`);
    const result = await response.json();
    if (typeof result?.message?.content !== 'string' || !result.message.content.trim()) throw new Error('Ollama returned no content');
    return result.message.content;
  } finally {
    release();
  }
}
