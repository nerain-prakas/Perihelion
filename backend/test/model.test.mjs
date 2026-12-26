import test from 'node:test';
import assert from 'node:assert/strict';
import {modelChat, openRouterChat} from '../src/model.mjs';

test('OpenRouter sends authenticated requests to the fixed endpoint using a free model only', async () => {
  let sent;
  const request = async (url, options) => {
    sent = {url, options};
    return {ok:true, json:async () => ({choices:[{message:{content:'{"version":0}'}}]})};
  };
  const messages = [{role:'user',content:'draft'}];
  assert.equal(await openRouterChat(messages, {apiKey:'test-key', request}), '{"version":0}');
  assert.equal(sent.url, 'https://openrouter.ai/api/v1/chat/completions');
  assert.equal(sent.options.headers.Authorization, 'Bearer test-key');
  const body = JSON.parse(sent.options.body);
  assert.equal(body.model, 'google/gemma-4-31b-it:free');
  assert.deepEqual(body.reasoning, {enabled:false});
  assert.equal(body.response_format, undefined);
  assert.equal(body.models, undefined);
  await openRouterChat(messages, {apiKey:'test-key', format:'json', request});
  assert.deepEqual(JSON.parse(sent.options.body).response_format, {type:'json_object'});
  await openRouterChat(messages, {apiKey:'test-key', model:'openrouter/free', request});
  assert.equal(JSON.parse(sent.options.body).model, 'google/gemma-4-31b-it:free');
  await assert.rejects(() => openRouterChat(messages, {apiKey:'test-key', model:'openai/gpt-4o', request}), /must be/);
  await assert.rejects(() => openRouterChat(messages, {model:'openrouter/free', request}), /API key/);
  await assert.rejects(() => openRouterChat(messages, {apiKey:'test-key', model:'vendor/example:free', request:async () => ({ok:false, status:429})}), /quota or rate limit/);
});

test('provider selection routes compiler and attacker chat to OpenRouter configuration', async () => {
  const before = {provider:process.env.LLM_PROVIDER, model:process.env.OPENROUTER_MODEL, key:process.env.OPENROUTER_API_KEY, fetch:globalThis.fetch};
  try {
    process.env.LLM_PROVIDER = 'openrouter';
    process.env.OPENROUTER_MODEL = 'vendor/example:free';
    process.env.OPENROUTER_API_KEY = 'test-key';
    globalThis.fetch = async (url, options) => {
      assert.equal(url, 'https://openrouter.ai/api/v1/chat/completions');
      assert.equal(JSON.parse(options.body).model, 'vendor/example:free');
      return {ok:true, json:async () => ({choices:[{message:{content:'ok'}}]})};
    };
    assert.equal(await modelChat([{role:'user',content:'test'}], {baseUrl:'ignored'}), 'ok');
  } finally {
    for (const [name, value] of [['LLM_PROVIDER',before.provider], ['OPENROUTER_MODEL',before.model], ['OPENROUTER_API_KEY',before.key]]) {
      if (value === undefined) delete process.env[name]; else process.env[name] = value;
    }
    globalThis.fetch = before.fetch;
  }
});
