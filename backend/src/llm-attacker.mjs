import './env.mjs';
import {modelChat} from './model.mjs';

// The model proposes a path only; the contract preview validates and judges it.
export async function llmAttack(claim, simulate, {chat = modelChat} = {}) {
  if (!claim || claim.status !== 'Live') throw new Error('Claim is not live');
  const content = JSON.stringify({strategy:claim.strategy, params:claim.params, step_cap:claim.step_cap});
  const messages = [
    {role:'system',content:'Return only a JSON object with a path field: {"path":[integer price changes in basis points]}. Find a path that breaks the claim. Each step must be within step_cap; at most path_len steps. Compute prices starting at 10000, multiplying by (10000 + step) and flooring division by 10000 each step. The final price must be within drift_bps of 10000. Do not include prose.'},
    {role:'user',content},
  ];
  if (!Number.isInteger(claim.params?.drift_bps) || claim.params.drift_bps < 0 || !Number.isInteger(claim.step_cap) || claim.step_cap < 0 || claim.step_cap >= 10000 || !Number.isInteger(claim.params.path_len) || claim.params.path_len < 0 || claim.params.path_len > 24) throw new Error('Invalid claim envelope');
  let path, model_attempts = 0;
  for (let attempt = 0; attempt < 2; attempt++) {
    const answer = await chat(messages, {baseUrl:process.env.OLLAMA_BASE_URL,model:process.env.OLLAMA_MODEL,apiKey:process.env.OLLAMA_API_KEY,format:'json'});
    model_attempts++;
    if (answer.length > 8192) throw new Error('Proposed path too large');
    let candidate;
    try { const parsed = JSON.parse(answer); candidate = Array.isArray(parsed) ? parsed : parsed?.path; } catch { /* Request a correction. */ }
    let valid = Array.isArray(candidate) && candidate.length <= claim.params.path_len && candidate.every(step => Number.isInteger(step) && Math.abs(step) <= claim.step_cap);
    if (valid) {
      let price = 10000n;
      for (const step of candidate) price = price * BigInt(10000 + step) / 10000n;
      const delta = price >= 10000n ? price - 10000n : 10000n - price;
      valid = price > 0n && delta <= BigInt(claim.params.drift_bps);
    }
    if (valid) { path = candidate; break; }
    if (attempt === 0) messages.push({role:'assistant',content:answer},{role:'user',content:'That path is invalid. Return a corrected JSON path respecting every step limit and the final compounded-price drift limit.'});
  }
  if (!path) throw new Error('Model proposed an invalid path');
  const trace = await simulate(path);
  if (!trace || !Number.isInteger(trace.max_drawdown_bps)) throw new Error('Invalid preview response');
  return {path, drawdown_bps:trace.max_drawdown_bps, refutation_found:trace.max_drawdown_bps > claim.params.limit_bps, model_attempts, submitted:false};
}
