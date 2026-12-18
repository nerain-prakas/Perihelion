// Explicitly invoked only; never makes requests at startup or submits transactions.
export async function ollamaChat(messages, {baseUrl, model, apiKey = '', request = fetch, format} = {}) {
  if (!baseUrl || !model || !Array.isArray(messages) || messages.length === 0) throw new Error('Ollama URL, model and messages are required');
  const base = new URL(baseUrl);
  if (!((base.protocol === 'https:' && base.hostname === 'ollama.com') || (base.protocol === 'http:' && ['localhost','127.0.0.1'].includes(base.hostname)))) throw new Error('Only Ollama Cloud or a local Ollama server is supported');
  if (base.hostname === 'ollama.com' && !apiKey) throw new Error('OLLAMA_API_KEY is required for Ollama Cloud');
  const response = await request(`${base.href.replace(/\/$/, '')}/chat`, {
    method:'POST', headers:{'Content-Type':'application/json', ...(base.hostname === 'ollama.com' && apiKey ? {Authorization:`Bearer ${apiKey}`} : {})},
    body:JSON.stringify({model, messages, stream:false, ...(format ? {format} : {})}), signal:AbortSignal.timeout(120000),
  });
  if (!response.ok) throw new Error(response.status === 402 ? 'Ollama Cloud needs usage credits or an active subscription; check your Ollama account or configure a local model.' : `Ollama request failed (${response.status})`);
  const result = await response.json();
  if (typeof result?.message?.content !== 'string' || !result.message.content.trim()) throw new Error('Ollama returned no content');
  return result.message.content;
}
