import test from 'node:test';
import assert from 'node:assert/strict';
import { mergeTicks } from '../src/indexer.mjs';

test('tick index deduplicates, sorts, records gaps and rejects conflicts', () => {
  const result = mergeTicks([{timestamp:300,price:'10'}], [{timestamp:1200,price:'12'},{timestamp:300,price:'10'},{timestamp:600,price:'11'}]);
  assert.deepEqual(result.ticks.map(t => t.timestamp), [300,600,1200]);
  assert.deepEqual(result.gaps, [{after:600,before:1200}]);
  assert.throws(() => mergeTicks(result.ticks, [{timestamp:300,price:'99'}]), /Conflicting/);
  assert.throws(() => mergeTicks([], [{timestamp:1,price:'0'}]), /Invalid/);
});
