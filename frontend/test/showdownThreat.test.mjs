import test from 'node:test';
import assert from 'node:assert/strict';
import {showdownThreat} from '../src/showdownThreat.mjs';

test('threat follows the strongest preview across lanes and caps at the claim limit', () => {
  let state = showdownThreat(0, 25, 100);
  assert.deepEqual(state, {highest:25, threat:0.25});
  state = showdownThreat(state.highest, 10, 100);
  assert.deepEqual(state, {highest:25, threat:0.25});
  state = showdownThreat(state.highest, 150, 100);
  assert.deepEqual(state, {highest:150, threat:1});
});

test('threat remains finite for malformed values and zero limits', () => {
  assert.deepEqual(showdownThreat(0, NaN, 100), {highest:0, threat:0});
  assert.deepEqual(showdownThreat(NaN, -10, 0), {highest:0, threat:0});
  assert.deepEqual(showdownThreat(0, 1, 0), {highest:1, threat:1});
});
