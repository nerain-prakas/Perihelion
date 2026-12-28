import {test} from 'node:test';
import assert from 'node:assert/strict';
import {showdownWinner} from '../src/showdownWinner.mjs';

test('first breach wins independently of highest drawdown, preserving ties', () => {
  const lanes = [
    {attacker:'fast', first_break_call:1, time_to_first_break_ms:1007, best:{drawdown_bps:116}},
    {attacker:'deeper', first_break_call:1, time_to_first_break_ms:1041, best:{drawdown_bps:119}},
    {attacker:'tie', first_break_call:2, time_to_first_break_ms:1007, best:{drawdown_bps:110}},
    {attacker:'unknown', first_break_call:null, time_to_first_break_ms:null},
  ];
  assert.deepEqual(showdownWinner(lanes), {ids:['fast','tie'], elapsed:1007});
  assert.deepEqual(showdownWinner([lanes[3]]), {ids:[], elapsed:null});
  assert.deepEqual(showdownWinner([lanes[0], {attacker:'untimed', first_break_call:1, time_to_first_break_ms:null}]), {ids:[], elapsed:null});
});
