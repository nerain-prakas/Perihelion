import {writeFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';

// Explicitly invoked, read-only Testnet evaluation. One report replaces the
// previous report so repeated runs do not grow the repository indefinitely.
const base = 'https://perihelion-two.vercel.app';
export async function runEvaluation(claimId, {fetchImpl = fetch, now = () => Date.now()} = {}) {
  if (!/^(0|[1-9]\d{0,19})$/.test(String(claimId))) throw new Error('Provide a valid claim ID');
  const started = new Date(now()).toISOString();
  const claimResponse = await fetchImpl(`${base}/api/claims/${claimId}`, {signal:AbortSignal.timeout(60000)});
  if (!claimResponse.ok) throw new Error(`Claim lookup failed (${claimResponse.status})`);
  const claim = await claimResponse.json();
  if (claim.status !== 'Live' || Number(claim.expires) * 1000 <= now()) throw new Error('Evaluation needs a live, unexpired claim');
  const runs = [];
  async function evaluate(name, seed) {
    const start = now();
    try {
      const cloud = name === 'cloud';
      const response = await fetchImpl(`${base}/api/claims/${claimId}/${cloud ? 'llm-search' : 'search'}`, {
        method:'POST', headers:{'Content-Type':'application/json'},
        body:JSON.stringify(cloud ? {} : {seed, calls:5, mode:name}), signal:AbortSignal.timeout(100000),
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const result = await response.json();
      const duration_ms = now() - start;
      return cloud
        ? {name, duration_ms, model_attempts:result.model_attempts ?? null, calls:1, failed_simulations:0, refutation_found:result.refutation_found, best_drawdown_bps:result.drawdown_bps, first_break_call:result.refutation_found ? 1 : null, time_to_first_break_ms:result.refutation_found ? duration_ms : null}
        : {name, seed, duration_ms, calls:result.calls, failed_simulations:result.failed_simulations, refutation_found:result.refutation_found, best_drawdown_bps:result.best?.drawdown_bps ?? null, first_break_call:result.first_break_call ?? null, time_to_first_break_ms:result.time_to_first_break_ms ?? null};
    } catch (error) {
      return {name, ...(seed === undefined ? {} : {seed}), duration_ms:now() - start, error:error instanceof Error && /^HTTP \d{3}$/.test(error.message) ? error.message : 'request failed'};
    }
  }
  for (const seed of [42, 1729, 65537]) runs.push(await evaluate('baseline', seed));
  runs.push(await evaluate('structured', 42));
  runs.push(await evaluate('cloud'));
  const summary = Object.fromEntries(['baseline','structured','cloud'].map(name => {
    const matching = runs.filter(run => run.name === name);
    const completed = matching.filter(run => !run.error && run.calls > run.failed_simulations);
    const successes = completed.filter(run => run.refutation_found).length;
    return [name, {attempted:matching.length, completed:completed.length, successful:successes,
      success_rate:completed.length ? successes / completed.length : null,
      preview_calls:matching.some(run => run.error) ? null : matching.reduce((sum, run) => sum + run.calls, 0),
      failed_simulations:matching.some(run => run.error) ? null : matching.reduce((sum, run) => sum + run.failed_simulations, 0)}];
  }));
  return {started, claimId:String(claimId), network:'Testnet', mode:'read-only contract preview; no transactions submitted', claim:{step_cap:claim.step_cap, limit_bps:claim.params.limit_bps, path_len:claim.params.path_len}, runs, summary};
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const report = await runEvaluation(process.argv[2]);
  await writeFile(new URL('./results/live-latest.json', import.meta.url), JSON.stringify(report, null, 2) + '\n');
  console.table(report.runs);
}
