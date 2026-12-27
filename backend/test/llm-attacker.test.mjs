import test from 'node:test';
import assert from 'node:assert/strict';
import {llmAttack} from '../src/llm-attacker.mjs';

test('LLM paths are validated and outcomes come from preview', async () => {
  const claim = {status:'Live',step_cap:100,params:{path_len:4,limit_bps:50},strategy:{}};
  const result = await llmAttack(claim, async () => ({max_drawdown_bps:51}), {chat:async () => '[-50,50]'});
  assert.equal(result.refutation_found, true);
  assert.equal(result.submitted, false);
  const objectResult = await llmAttack(claim, async path => ({max_drawdown_bps:path.length}), {chat:async (_messages, options) => {
    assert.equal(options.format, 'json');
    return '{"path":[-50,50]}';
  }});
  assert.deepEqual(objectResult.path, [-50,50]);
  await assert.rejects(() => llmAttack(claim, async () => ({}), {chat:async () => '[101]'}), /invalid path/);
  await assert.rejects(() => llmAttack(claim, async () => {throw Error('drift rejected');}, {chat:async () => '[-50,50]'}), /drift rejected/);
});
