import test from 'node:test';
import assert from 'node:assert/strict';
import {ollamaChat, createCloudQuota} from '../src/ollama.mjs';

test('Ollama adapter requires cloud credentials and rejects unrelated hosts', async () => {
  await assert.rejects(() => ollamaChat([{role:'user',content:'hello'}], {baseUrl:'https://ollama.com/api',model:'example'}), /API_KEY/);
  await assert.rejects(() => ollamaChat([{role:'user',content:'hello'}], {baseUrl:'https://example.com/api',model:'example',apiKey:'secret'}), /Only Ollama/);
  const requests = [];
  const result = await ollamaChat([{role:'user',content:'hello'}], {baseUrl:'http://127.0.0.1:11434/api',model:'example', request:async (url, options) => { requests.push({url,options}); return {ok:true,json:async () => ({message:{content:'answer'}})}; }});
  assert.equal(result, 'answer');
  assert.equal(requests[0].url, 'http://127.0.0.1:11434/api/chat');
  assert.equal(requests[0].options.headers.Authorization, undefined);
  await assert.rejects(() => ollamaChat([{role:'user',content:'hello'}], {baseUrl:'https://ollama.com/api',model:'example',apiKey:'secret',request:async () => ({ok:false,status:402})}), /needs usage credits/);
});

test('cloud omits unsupported structured output format while local Ollama receives it', async () => {
  const requests = [];
  const request = async (url, options) => {
    requests.push({url, options});
    return {ok:true, json:async () => ({message:{content:'{}'}})};
  };
  const messages = [{role:'user',content:'return JSON'}];
  await ollamaChat(messages, {baseUrl:'https://ollama.com/api', model:'example', apiKey:'test-key', format:'json', request});
  await ollamaChat(messages, {baseUrl:'http://localhost:11434/api', model:'example', format:'json', request});
  assert.equal(requests[0].options.headers.Authorization, 'Bearer test-key');
  assert.equal(JSON.parse(requests[0].options.body).format, undefined);
  assert.equal(JSON.parse(requests[1].options.body).format, 'json');
});

test('cloud quota limits concurrent requests and counts attempts within a rolling hour', () => {
  let time = 0;
  const quota = createCloudQuota({limit:2, now:() => time});
  const release = quota.acquire();
  assert.throws(() => quota.acquire(), /busy/);
  release();
  time = 1;
  quota.acquire()();
  assert.throws(() => quota.acquire(), /hourly request limit/);
  time = 3600000;
  quota.acquire()();
  assert.throws(() => createCloudQuota({limit:0}), /between 1 and 60/);
});
