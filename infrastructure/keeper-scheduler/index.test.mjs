import test from 'node:test';
import assert from 'node:assert/strict';
import {dispatchKeeper} from './index.mjs';

test('dispatches the keeper and surfaces GitHub errors', async () => {
  let request;
  await dispatchKeeper('test-token', async (url, options) => {
    request = {url, options};
    return {ok:true};
  });
  assert.match(request.url, /automatic-keeper\.yml\/dispatches$/);
  assert.equal(request.options.headers.Authorization, 'Bearer test-token');
  assert.deepEqual(JSON.parse(request.options.body), {ref:'main'});
  await assert.rejects(dispatchKeeper('test-token', async () => ({ok:false, status:403})), /HTTP 403/);
  await assert.rejects(dispatchKeeper('', async () => ({ok:true})), /not configured/);
});
