// Read-only comparison: three existing demo claims and 30 deterministic paths.
// Usage: node scripts/equivalence.mjs <core-id> <claim-id-1> <claim-id-2> <claim-id-3>
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const [core, ...ids] = process.argv.slice(2);
if (!core || ids.length !== 3 || ids.some(id => !/^\d+$/.test(id))) throw new Error('Provide core ID and three numeric claim IDs');
const stellar = path.join(root, '.tools', 'stellar', 'stellar.exe');
const native = path.join(root, 'target', 'debug', 'examples', 'native_trace.exe');
const common = ['--quiet', 'contract', 'invoke', '--id', core, '--source', 'perihelion-g2-attacker', '--config-dir', path.join(root, '.tools', 'stellar', 'config'), '--network', 'testnet', '--send', 'no', '--'];
const call = args => JSON.parse(execFileSync(stellar, [...common, ...args], {cwd:root, encoding:'utf8', timeout:120000}));
let seed = 0x12345678, matched = 0;
for (let index = 0; index < ids.length; index++) {
  const claim = call(['claim_status', '--id', ids[index]]);
  if (!claim || claim.step_cap < 1) throw new Error(`Claim ${ids[index]} missing or has zero step cap`);
  for (let attempt = 0; attempt < 10; attempt++) {
    const steps = [];
    for (let i = 0; i < 12; i++) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      const step = 1 + seed % Math.min(250, claim.step_cap);
      steps.push(-step, step);
    }
    const remote = call(['preview', '--id', ids[index], '--path', JSON.stringify(steps)]);
    const text = execFileSync(native, [String(index + 1), String(claim.step_cap), claim.warmup.join(','), steps.join(',')], {cwd:root, encoding:'utf8', timeout:120000}).trim();
    const [drawdown, ...nativeTicks] = text.split(/\r?\n/);
    const remoteTicks = remote.trace.map(t => [t.price,t.equity,t.position,t.fees,t.drawdown_bps].join(','));
    if (String(remote.max_drawdown_bps) !== drawdown || JSON.stringify(remoteTicks) !== JSON.stringify(nativeTicks)) throw new Error(`Trace mismatch for claim ${ids[index]}, case ${attempt}`);
    matched++;
  }
}
console.log(`Testnet/native full traces matched: ${matched}/30; seed=0x12345678; windows=1,2,3`);
