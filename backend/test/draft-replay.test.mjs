import test from 'node:test';
import assert from 'node:assert/strict';
import {challengeDraft} from '../src/draft-replay.mjs';

test('draft challenger returns a deterministic engine trace for the selected path', async () => {
  const strategy = {version:0,fee_bps:10,min_trade_bps:0,cooldown_ticks:0,rules:[{when:{gt:[{ind:'sma',n:5},{ind:'sma',n:10}]},target:5000}],default:'hold'};
  const ticks = Array.from({length:20}, (_, i) => ({price:String(9900 + i * 10),timestamp:i+1}));
  const a = await challengeDraft(strategy, ticks);
  const b = await challengeDraft(strategy, ticks);
  assert.deepEqual(a, b);
  assert.equal(a.search.best.path.length, 24);
  assert.equal(a.replay.trace.length, 25);
  assert.equal(a.search.best.drawdown_bps, a.replay.max_drawdown_bps);
  assert.equal(a.warmup_timestamp, 20);
  assert.equal(a.replay.trace[0].matched_rule, 0);
  assert.equal(a.search.calls, 40);
  assert.equal(a.baseline.calls, 20);
  assert.equal(a.structured.calls, 20);
  assert.equal(a.search.best.drawdown_bps, Math.max(a.baseline.best.drawdown_bps, a.structured.best.drawdown_bps));
  await assert.rejects(() => challengeDraft({...strategy, fee_bps:1000}, ticks));
  await assert.rejects(() => challengeDraft(strategy, ticks.slice(1)), /20 valid recorded ticks/);
});
