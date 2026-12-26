import test from 'node:test';
import assert from 'node:assert/strict';
import {loadHistory, historyReport} from '../src/history.mjs';
import {config} from '../src/stellar.mjs';

test('saved snapshots merge, expose gaps and freshness, and tolerate one unavailable copy', async () => {
  const data = {recorder:config.recorder, ticks:[{timestamp:100,price:'5'}, {timestamp:700,price:'6'}]};
  const result = await loadHistory(async url => url.includes('ticks-a') ? {ok:true,json:async () => data} : {ok:false,status:404});
  assert.equal(result.snapshotsAvailable, 1);
  assert.equal(result.gaps.length, 1);
  assert.deepEqual(historyReport(result, 800).contiguousTicks, 1);
  assert.equal(historyReport(result, 1700).stale, true);
  await assert.rejects(loadHistory(async () => ({ok:true,json:async () => ({...data,recorder:'wrong'})})), /unavailable/);
});
