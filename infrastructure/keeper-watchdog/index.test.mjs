import test from 'node:test';
import assert from 'node:assert/strict';
import {checkKeeper} from './index.mjs';
const recorder = 'CCFLMKHYV7EVT7Q5FUCOHOTQQ4W6PZP37PZURQ54HYU6KA6SRPYGTS2S';
const ok = timestamp => ({ok:true, json:async () => ({recorder,ticks:[{timestamp,price:'100'}]})});
test('watchdog reports fresh, stale, unavailable and future snapshots', async () => {
  assert.equal((await checkKeeper(async () => ok(900), 1000)).healthy, true);
  assert.equal((await checkKeeper(async () => ok(1), 1000)).healthy, false);
  assert.equal((await checkKeeper(async () => ({ok:false}), 1000)).healthy, false);
  assert.equal((await checkKeeper(async () => ok(1200), 1000)).healthy, false);
  const one = await checkKeeper(async url => url.includes('ticks-a') ? ok(900) : {ok:false}, 1000);
  assert.equal(one.healthy, true);
  assert.equal(one.snapshotsAvailable, 1);
});
