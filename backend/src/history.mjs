import {mergeTicks} from './indexer.mjs';
import {config} from './stellar.mjs';

const urls = ['a', 'b'].map(slot => `https://github.com/nerain-prakas/Perihelion/releases/download/tick-state/ticks-${slot}.json`);

export async function loadHistory(fetchImpl = fetch) {
  const results = await Promise.allSettled(urls.map(async url => {
    const response = await fetchImpl(url, {signal:AbortSignal.timeout(10000), headers:{'Cache-Control':'no-cache'}});
    if (!response.ok) throw new Error(`Snapshot unavailable (${response.status})`);
    const snapshot = await response.json();
    if (snapshot.recorder !== config.recorder || !Array.isArray(snapshot.ticks) || snapshot.ticks.length > 2000) throw new Error('Invalid snapshot');
    return snapshot.ticks;
  }));
  const available = results.filter(result => result.status === 'fulfilled');
  if (!available.length) throw new Error('Price history unavailable');
  return {...mergeTicks([], available.flatMap(result => result.value)), snapshotsAvailable:available.length};
}

export function historyReport(history, now = Math.floor(Date.now()/1000)) {
  const latest = history.ticks.at(-1)?.timestamp ?? null;
  const ageSeconds = latest === null ? null : now - latest;
  const lastGap = history.gaps.at(-1) ?? null;
  return {checkedAt:new Date(now*1000).toISOString(), latest, ageSeconds,
    stale:ageSeconds === null || ageSeconds > 900 || ageSeconds < -60,
    count:history.ticks.length, gapCount:history.gaps.length, lastGap,
    contiguousTicks:lastGap ? history.ticks.filter(t => t.timestamp >= lastGap.before).length : history.ticks.length,
    snapshotsAvailable:history.snapshotsAvailable};
}
