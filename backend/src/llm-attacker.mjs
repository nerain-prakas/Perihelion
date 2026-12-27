import './env.mjs';
import {modelChat} from './model.mjs';

// The model proposes a path only; the contract preview validates and judges it.
export async function llmAttack(claim, simulate, {chat = modelChat} = {}) {
  if (!claim || claim.status !== 'Live') throw new Error('Claim is not live');
  const content = JSON.stringify({strategy:claim.strategy, params:claim.params, step_cap:claim.step_cap});
  const answer = await chat([
    {role:'system',content:'Return only a JSON object with a path field: {"path":[integer price changes in basis points]}. Find a path that breaks the claim. Respect path_len, step_cap and final drift. Do not include prose.'},
    {role:'user',content},
  ], {baseUrl:process.env.OLLAMA_BASE_URL,model:process.env.OLLAMA_MODEL,apiKey:process.env.OLLAMA_API_KEY,format:'json'});
  if (answer.length > 8192) throw new Error('Proposed path too large');
  let path;
  try { const parsed = JSON.parse(answer); path = Array.isArray(parsed) ? parsed : parsed?.path; } catch { throw new Error('Model did not return a JSON path'); }
  if (!Array.isArray(path) || path.length > claim.params.path_len || path.some(step => !Number.isInteger(step) || Math.abs(step) > claim.step_cap)) throw new Error('Model proposed an invalid path');
  const trace = await simulate(path);
  if (!trace || !Number.isInteger(trace.max_drawdown_bps)) throw new Error('Invalid preview response');
  return {path, drawdown_bps:trace.max_drawdown_bps, refutation_found:trace.max_drawdown_bps > claim.params.limit_bps, submitted:false};
}
