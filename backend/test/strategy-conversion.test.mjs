import test from 'node:test';
import assert from 'node:assert/strict';
import {toContractStrategy} from '../../frontend/src/claimStrategy.ts';

test('draft conditions become contract postfix rules without changing operands', () => {
  const draft = {version:0,default:'hold',fee_bps:10,min_trade_bps:0,cooldown_ticks:0,rules:[{when:{and:[{gt:[{ind:'sma',n:5},{const:100}]},{le:[{ind:'position'},{const:5000}]}]},target:5000}]};
  const nodes = toContractStrategy(draft).rules[0].postfix;
  assert.deepEqual(nodes.map(node => node.tag), ['Compare','Compare','And']);
  assert.deepEqual(nodes[0].values, [{tag:'Gt',values:undefined},{tag:'Sma',values:[5]},{tag:'Constant',values:[100n]}]);
  assert.deepEqual(nodes[1].values[1], {tag:'Position',values:undefined});
});
