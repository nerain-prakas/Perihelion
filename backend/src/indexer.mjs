import { promises as fs } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { config, readContract } from './stellar.mjs';

// The deployed recorder has no Poked events. Poll its rolling history and
// retain distinct observations; gaps are reported rather than fabricated.
export function mergeTicks(existing, incoming) {
  const byTime = new Map();
  for (const tick of [...existing, ...incoming]) {
    if (!Number.isSafeInteger(tick.timestamp) || tick.timestamp < 0 || !/^\d+$/.test(String(tick.price)) || BigInt(tick.price) <= 0n) throw new Error('Invalid tick');
    const price = String(tick.price);
    if (byTime.has(tick.timestamp) && byTime.get(tick.timestamp) !== price) throw new Error('Conflicting price at recorded timestamp');
    byTime.set(tick.timestamp, price);
  }
  const ticks = [...byTime].sort(([a], [b]) => a - b).map(([timestamp, price]) => ({timestamp, price}));
  const gaps = [];
  for (let i=1; i<ticks.length; i++) if (ticks[i].timestamp - ticks[i-1].timestamp > 450) gaps.push({after:ticks[i-1].timestamp, before:ticks[i].timestamp});
  return {ticks, gaps};
}

export async function updateIndex(file, incoming, recorder = config.recorder) {
  let current = {recorder, ticks:[]};
  try { current = JSON.parse(await fs.readFile(file, 'utf8')); } catch (error) { if (error.code !== 'ENOENT') throw error; }
  if (current.recorder !== recorder || !Array.isArray(current.ticks)) throw new Error('Index belongs to a different recorder or is invalid');
  const result = {recorder, ...mergeTicks(current.ticks, incoming)};
  await fs.mkdir(path.dirname(file), {recursive:true});
  const temporary = `${file}.tmp`;
  await fs.writeFile(temporary, JSON.stringify(result));
  await fs.rename(temporary, file);
  return result;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const file = process.env.TICK_INDEX_FILE || path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../data/ticks.json');
  async function poll() {
    try { const result = await updateIndex(file, await readContract(config.recorder, 'ticks')); console.log(`Indexed ${result.ticks.length} ticks; ${result.gaps.length} gaps`); }
    catch (error) { console.error(`Tick indexing failed: ${error.message}`); }
    setTimeout(poll, 300000);
  }
  poll();
}
