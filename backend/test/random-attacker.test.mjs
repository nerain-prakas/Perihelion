import test from 'node:test';
import assert from 'node:assert/strict';
import { randomSearch } from '../src/random-attacker.mjs';

test('baseline is reproducible and only reports simulated outcomes', async () => {
  const claim = {step_cap:300, params:{path_len:8, limit_bps:100}};
  const simulate = async path => ({max_drawdown_bps: Math.abs(path[0])});
  const a = await randomSearch(claim, simulate, {seed:3, calls:5});
  const b = await randomSearch(claim, simulate, {seed:3, calls:5});
  assert.deepEqual({...a, time_to_first_break_ms:null}, {...b, time_to_first_break_ms:null});
  assert.equal(a.calls, 5);
  assert.equal(a.failed_simulations, 0);
  assert.equal(a.refutation_found, a.best.drawdown_bps > 100);
  assert.equal(a.first_break_call === null, !a.refutation_found);
  assert.equal(a.time_to_first_break_ms, null);
  const timed = await randomSearch(claim, async () => ({max_drawdown_bps:101}), {seed:3, calls:2, measureTiming:true});
  assert.equal(timed.first_break_call, 1);
  assert.ok(timed.time_to_first_break_ms >= 0);
  const failed = await randomSearch(claim, async () => { throw Error('rejected'); }, {calls:2});
  assert.equal(failed.best, null);
  assert.equal(failed.refutation_found, false);
  assert.equal(failed.failed_simulations, 2);
});

test('zero-cap and odd-length claims produce full valid paths', async () => {
  const result = await randomSearch({step_cap:0, params:{path_len:9,limit_bps:100}}, async path => {
    assert.equal(path.length, 9);
    assert.ok(path.every(step => step === 0));
    return {max_drawdown_bps:0};
  }, {calls:1});
  assert.equal(result.failed_simulations, 0);
});
