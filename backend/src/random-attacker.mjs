// Reproducible baseline. Every reported drawdown comes from contract preview.
export async function randomSearch(claim, simulate, {seed = 1, calls = 10, candidates = [], measureTiming = false, onProgress = () => {}} = {}) {
  if (!Number.isInteger(seed) || seed < 0 || seed > 0xffffffff || !Number.isInteger(calls) || calls < 1 || calls > 100) throw new Error('Invalid search parameters');
  const cap = claim?.step_cap;
  const length = claim?.params?.path_len;
  if (!Number.isInteger(cap) || cap < 0 || !Number.isInteger(length) || length < 2 || length > 24) throw new Error('Claim cannot be searched');
  let state = seed >>> 0;
  let best = null;
  let failed_simulations = 0;
  let first_break_call = null;
  let time_to_first_break_ms = null;
  const started = Date.now();
  for (let i = 0; i < calls; i++) {
    const path = [];
    for (let t = 0; t + 1 < length; t += 2) {
      state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
      const step = cap ? 1 + state % Math.min(cap, 500) : 0;
      path.push(-step, step);
    }
    if (path.length < length) path.push(0);
    const candidate = candidates[i] ?? path;
    try {
      const trace = await simulate(candidate);
      if (!trace || !Number.isInteger(trace.max_drawdown_bps)) throw new Error('Invalid preview response');
      if (first_break_call === null && trace.max_drawdown_bps > claim.params.limit_bps) {
        first_break_call = i + 1;
        if (measureTiming) time_to_first_break_ms = Date.now() - started;
      }
      if (!best || trace.max_drawdown_bps > best.drawdown_bps) best = {path:candidate, drawdown_bps:trace.max_drawdown_bps};
    } catch { failed_simulations++; }
    onProgress({completed:i + 1, total:calls, failed_simulations, best, first_break_call, time_to_first_break_ms});
  }
  return {seed, calls, failed_simulations, best, refutation_found: best !== null && best.drawdown_bps > claim.params.limit_bps, first_break_call, time_to_first_break_ms};
}
