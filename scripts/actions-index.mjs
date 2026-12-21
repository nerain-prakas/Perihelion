import {readFile, writeFile} from 'node:fs/promises';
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
collected.push(...await readContract(config.recorder, 'ticks'));
const merged = mergeTicks([], collected);
const retained = mergeTicks([], merged.ticks.slice(-2000));
await writeFile('ticks.json', JSON.stringify({recorder:config.recorder, ...retained}));
const latest = retained.ticks.at(-1);
const age = latest ? Math.floor(Date.now()/1000) - latest.timestamp : null;
console.log(JSON.stringify({count:retained.ticks.length, latest:latest?.timestamp ?? null, ageSeconds:age, gaps:retained.gaps.length}));
if (age === null || age > 900) process.exitCode = 2;

