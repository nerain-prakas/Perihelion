import {appendFile, readFile, writeFile} from 'node:fs/promises';
import {mergeTicks} from '../backend/src/indexer.mjs';
import {config, readContract} from '../backend/src/stellar.mjs';

// Keep a rolling history: two release assets provide a recovery copy if an upload fails.
const collected = [];
for (const file of process.argv.slice(2)) {
  try {
    const snapshot = JSON.parse(await readFile(file, 'utf8'));
    if (snapshot.recorder !== config.recorder || !Array.isArray(snapshot.ticks)) throw new Error('Snapshot has wrong recorder or format');
    collected.push(...snapshot.ticks);
  } catch (error) { if (error.code !== 'ENOENT') throw error; }
}
const previous = mergeTicks([], collected).ticks.at(-1)?.timestamp ?? null;
collected.push(...await readContract(config.recorder, 'ticks'));
const merged = mergeTicks([], collected);
const retained = mergeTicks([], merged.ticks.slice(-2000));
await writeFile('ticks.json', JSON.stringify({recorder:config.recorder, ...retained}));
const latest = retained.ticks.at(-1);
const age = latest ? Math.floor(Date.now()/1000) - latest.timestamp : null;
const newGaps = previous === null ? [] : merged.gaps.filter(gap => gap.before > previous);
const checkedAt = new Date().toISOString();
const unhealthy = age === null || age > 900 || age < -60 || newGaps.length > 0;
const lastGap = retained.gaps.at(-1);
const contiguous = lastGap ? retained.ticks.filter(tick => tick.timestamp >= lastGap.before).length : retained.ticks.length;
console.log(JSON.stringify({checkedAt, count:retained.ticks.length, latest:latest?.timestamp ?? null, ageSeconds:age, gaps:retained.gaps.length, contiguousTicks:contiguous, newGaps}));
if (process.env.GITHUB_STEP_SUMMARY) {
  await appendFile(process.env.GITHUB_STEP_SUMMARY, `## Keeper history report\n\n- Checked: ${checkedAt}\n- History status: ${unhealthy ? 'Unhealthy' : 'Healthy'}\n- Latest tick age: ${age === null ? 'unavailable' : `${age} seconds`}\n- Retained observations: ${retained.ticks.length} / 2000\n- Consecutive observations since last gap: ${contiguous}\n- Historical gaps: ${retained.gaps.length}; new gaps: ${newGaps.length}\n`);
}
if (unhealthy) process.exitCode = 2;
