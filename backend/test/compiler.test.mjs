import test from 'node:test';
import assert from 'node:assert/strict';
import {compileDraft} from '../src/compiler.mjs';

test('compiler returns only validated drafts and requires confirmation', async () => {
  let validated = false;
  const result = await compileDraft('hold cash', {chat:async () => '{"version":0}', validate:async text => { validated = text === '{"version":0}'; }});
  assert.equal(validated, true);
  assert.equal(result.requires_confirmation, true);
  await assert.rejects(() => compileDraft('hold cash', {chat:async () => 'bad', validate:async () => { throw Error('invalid'); }}), /invalid/);
});
