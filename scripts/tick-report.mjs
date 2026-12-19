import {mergeTicks} from '../backend/src/indexer.mjs';
import {config, readContract} from '../backend/src/stellar.mjs';

const {ticks, gaps} = mergeTicks([], await readContract(config.recorder, 'ticks'));
const latest = ticks.at(-1);
const lastGap = gaps.at(-1);
const ageSeconds = latest ? Math.floor(Date.now()/1000) - latest.timestamp : null;
console.log(JSON.stringify({
  checkedAt: new Date().toISOString(),
  recorder: config.recorder,
  tickCount: ticks.length,
  ageSeconds,
  stale: ageSeconds === null || ageSeconds > 900,
  contiguousTicks: lastGap ? ticks.filter(tick => tick.timestamp >= lastGap.before).length : ticks.length,
  gaps,
}));
