import test from 'node:test';
import assert from 'node:assert/strict';
import {ollamaChat} from '../src/ollama.mjs';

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
