import test from 'node:test';
import assert from 'node:assert/strict';
import {isSafeOpenRouterRateLimit} from '../src/server.mjs';

test('only fixed rate-limit messages and bounded numeric retry times are safe', () => {
  for (const message of ['OpenRouter model provider is rate limited; try again later', 'OpenRouter free-model account rate limit reached; try again later', 'OpenRouter request rate limited; try again later']) {
    assert.equal(isSafeOpenRouterRateLimit(message), true);
    assert.equal(isSafeOpenRouterRateLimit(`${message} (retry in 1 seconds)`), true);
    assert.equal(isSafeOpenRouterRateLimit(`${message} (retry in 86400 seconds)`), true);
    assert.equal(isSafeOpenRouterRateLimit(`${message} (retry in 86401 seconds)`), false);
    assert.equal(isSafeOpenRouterRateLimit(`${message} (retry in 0 seconds)`), false);
    assert.equal(isSafeOpenRouterRateLimit(`${message} secret`), false);
  }
});
