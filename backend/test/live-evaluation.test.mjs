import test from 'node:test';
import assert from 'node:assert/strict';
import {runEvaluation} from '../../eval/live-attackers.mjs';

test('live evaluation records seeded runs and failures without submitting transactions', async () => {
  const calls = [];
  const fetchImpl = async (url, options = {}) => {
    calls.push({url, options});
    if (calls.length === 1) return {ok:true, json:async () => ({status:'Live', expires:4102444800, step_cap:90, params:{limit_bps:100,path_len:24}})};
    if (url.endsWith('llm-search')) return {ok:false, status:503};
    return {ok:true, json:async () => ({calls:5, failed_simulations:0, best:{drawdown_bps:51}, refutation_found:false, first_break_call:null, time_to_first_break_ms:null})};
  };
  const report = await runEvaluation('3', {fetchImpl, now:() => 1700000000000});
  assert.equal(report.runs.length, 5);
  assert.deepEqual(report.runs.slice(0,3).map(run => run.seed), [42,1729,65537]);
  assert.equal(report.runs[4].error, 'HTTP 503');
  assert.deepEqual(report.summary.baseline, {attempted:3, completed:3, successful:0, success_rate:0, preview_calls:15, failed_simulations:0});
  assert.equal(report.summary.cloud.success_rate, null);
  assert.equal(report.summary.cloud.preview_calls, null);
  assert.equal(report.summary.cloud.failed_simulations, null);
  assert.ok(calls.slice(1).every(call => call.options.method === 'POST' && /\/(search|llm-search)$/.test(call.url)));
  await assert.rejects(() => runEvaluation('3', {now:() => 1700000000000, fetchImpl:async () => ({ok:true, json:async () => ({status:'Survived'})})}), /live, unexpired/);
});
