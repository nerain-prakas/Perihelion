import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from '../src/server.mjs';

test('read-only API serves recorder data and handles upstream failures', async (t) => {
  const server = createServer(async (_id, method, args) => {
    if (method === 'ticks') return [{price:'123', timestamp:42}];
    if (method === 'preview') return {max_drawdown_bps:5, trace:[]};
    if (method === 'claim_status' && args[1] === '2') return {status:'Live',expires:'4102444800',step_cap:300,params:{path_len:8,limit_bps:100}};
    throw new Error('unavailable');
  }, async () => ({ticks:[{price:'123',timestamp:42}],gaps:[],snapshotsAvailable:2}));
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => server.close());
  const base = `http://127.0.0.1:${server.address().port}`;
  const ticks = await fetch(`${base}/api/ticks`);
  assert.deepEqual(await ticks.json(), {source:'real recorder', ticks:[{price:'123',timestamp:42}]});
  const history = await (await fetch(`${base}/api/history`)).json();
  assert.equal(history.ticks[0].timestamp, 42);
  assert.equal(history.report.stale, true);
  assert.equal((await (await fetch(`${base}/api/monitor`)).json()).snapshotsAvailable, 2);
  assert.equal((await fetch(`${base}/api/claims/1`)).status, 502);
  assert.equal((await fetch(`${base}/api/claims/18446744073709551616`)).status, 400);
  assert.equal((await fetch(`${base}/api/ticks`, {method:'POST',headers:{'Content-Type':'application/json'}})).status, 405);
  const preview = await fetch(`${base}/api/claims/1/preview`, {method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({path:[-100,100]})});
  assert.deepEqual(await preview.json(), {max_drawdown_bps:5, trace:[]});
  assert.equal((await fetch(`${base}/api/claims/1/preview`, {method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({path:[1.5]})})).status, 400);
  const search = await fetch(`${base}/api/claims/2/search`, {method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({seed:1,calls:2})});
  assert.equal((await search.json()).calls, 2);
  assert.equal((await fetch(`${base}/api/claims/2/search`, {method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({seed:1,calls:101})})).status, 400);
  assert.equal((await fetch(`${base}/api/compiler`, {method:'POST', body:'{}'})).status, 415);
  const events = await fetch(`${base}/api/events`);
  const reader = events.body.getReader();
  const chunk = await reader.read();
  assert.match(new TextDecoder().decode(chunk.value), /event: ticks/);
  await reader.cancel();
});

test('cloud attacker reports safe model errors without exposing unexpected error text', async (t) => {
  let message = 'Model did not return a JSON path';
  const server = createServer(async () => ({status:'Live', expires:'4102444800'}), undefined, async () => { throw new Error(message); });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => server.close());
  const url = `http://127.0.0.1:${server.address().port}/api/claims/2/llm-search`;
  const request = () => fetch(url, {method:'POST', headers:{'Content-Type':'application/json'}, body:'{}'});
  assert.deepEqual(await (await request()).json(), {error:message});
  message = 'private upstream data';
  assert.deepEqual(await (await request()).json(), {error:'Cloud attacker or Testnet preview failed'});
});


test('showdown streams actual previews for five lanes and keeps cloud failure unknown', async t => {
  let previews = 0, active = 0, maximum = 0;
  const server = createServer(async (_id, method) => {
    if (method === 'claim_status') return {status:'Live',expires:'4102444800',step_cap:300,params:{path_len:8,limit_bps:100}};
    if (method === 'preview') { active++; maximum = Math.max(maximum, active); await new Promise(resolve => setTimeout(resolve, 2)); active--; previews++; return {max_drawdown_bps:101}; }
    throw Error('unexpected method');
  }, undefined, async () => { throw Error('secret cloud failure'); });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => server.close());
  const response = await fetch(`http://127.0.0.1:${server.address().port}/api/claims/2/showdown`, {method:'POST',headers:{'Content-Type':'application/json'},body:'{}'});
  const events = (await response.text()).trim().split('\n\n').map(line => JSON.parse(line.slice(6)));
  assert.equal(previews, 20); assert.ok(maximum <= 4);
  for (const id of ['random-42','random-1729','random-65537','structured']) {
    const lane = events.filter(event => event.attacker === id);
    assert.equal(lane[0].type, 'started');
    assert.deepEqual(lane.filter(event => event.type === 'progress').map(event => event.completed), [1,2,3,4,5]);
    assert.equal(lane.at(-1).type, 'finished');
    assert.equal(lane.at(-1).first_break_call, 1);
  }
  const cloud = events.filter(event => event.attacker === 'cloud');
  assert.equal(cloud.at(-1).type, 'error'); assert.match(cloud.at(-1).error, /unknown/);
  assert.doesNotMatch(JSON.stringify(cloud), /secret/);
});


test('showdown enforces one cloud preview and reports a failed attempt', async t => {
  let cloudCalls = 0;
  const server = createServer(async (_id, method) => {
    if (method === 'claim_status') return {status:'Live',expires:'4102444800',step_cap:300,params:{path_len:8,limit_bps:100}};
    return {max_drawdown_bps:101};
  }, undefined, async (_claim, preview) => {
    await preview([0]); cloudCalls++;
    await preview([0]); cloudCalls++;
    return {};
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => server.close());
  const response = await fetch(`http://127.0.0.1:${server.address().port}/api/claims/2/showdown`, {method:'POST',headers:{'Content-Type':'application/json'},body:'{}'});
  const cloud = (await response.text()).trim().split('\n\n').map(line => JSON.parse(line.slice(6))).filter(event => event.attacker === 'cloud');
  assert.equal(cloudCalls, 1);
  assert.deepEqual(cloud.map(event => event.type), ['started','progress','error']);
  assert.equal(cloud.at(-1).completed, 1);
});
