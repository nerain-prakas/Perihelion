import {spawn} from 'node:child_process';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {randomSearch} from './random-attacker.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
function replay(strategy, warmup, pathSteps) {
  return new Promise((resolve, reject) => {
    const child = spawn(path.join(root, 'target', 'debug', 'examples', process.platform === 'win32' ? 'validate_strategy.exe' : 'validate_strategy'), [], {cwd:root, windowsHide:true, stdio:['pipe','pipe','pipe']});
    let output = '', error = '';
    const timer = setTimeout(() => child.kill(), 10000);
    child.stdout.on('data', chunk => { output += chunk; });
    child.stderr.on('data', chunk => { error += chunk; });
    child.stdin.on('error', () => {});
    child.on('error', () => { clearTimeout(timer); reject(new Error('Replay engine unavailable. Build the validate_strategy example.')); });
    child.on('close', code => { clearTimeout(timer); if (code !== 0) return reject(new Error(`Replay rejected: ${error.trim()}`)); try { resolve(JSON.parse(output)); } catch { reject(new Error('Invalid replay response')); } });
    child.stdin.end(JSON.stringify({strategy,warmup,path:pathSteps}));
  });
}
export async function challengeDraft(strategy, ticks) {
  const recent = ticks.slice(-20);
  if (recent.length !== 20 || recent.some((tick, i) => !/^\d+$/.test(String(tick.price)) || BigInt(tick.price) <= 0n || !Number.isSafeInteger(Number(tick.timestamp)) || (i > 0 && Number(tick.timestamp) <= Number(recent[i-1].timestamp)))) {
    throw new Error('Draft simulation needs 20 valid recorded ticks.');
  }
  const latest = recent.at(-1);
  const warmup = recent.map(tick => Number(BigInt(tick.price) * 10000n / BigInt(latest.price)));
  const claim = {step_cap:200, params:{path_len:24,limit_bps:300}};
  // Exercise trends and reversals at several lengths and magnitudes, then try seeded whipsaws.
  const candidates = [50, 100, 170].flatMap(size => [2, 4, 8, 12].flatMap(length =>
    [-1, 1].map(direction => Array.from({length:24}, (_, i) => i < length ? direction * size : i < length * 2 ? -direction * size : 0))));
  const simulate = steps => replay(strategy, warmup, steps);
  const baseline = await randomSearch(claim, simulate, {seed:42,calls:20});
  const structured = await randomSearch(claim, simulate, {seed:42,calls:20,candidates});
  const winner = !baseline.best ? structured : !structured.best ? baseline :
    structured.best.drawdown_bps > baseline.best.drawdown_bps ? structured : baseline;
  const search = {...winner, calls:baseline.calls + structured.calls,
    failed_simulations:baseline.failed_simulations + structured.failed_simulations};
  if (!search.best) throw new Error('The replay engine could not simulate this draft.');
  const trace = await replay(strategy, warmup, search.best.path);
  return {search, baseline, structured, replay:trace, limit_bps:300, step_cap:200, warmup_timestamp:Number(latest.timestamp)};
}
