import {readFile, writeFile} from 'node:fs/promises';
import {challengeDraft} from '../backend/src/draft-replay.mjs';
import {config, readContract} from '../backend/src/stellar.mjs';

const fixture = process.argv[2] ? JSON.parse(await readFile(process.argv[2], 'utf8')) : null;
const ticks = fixture?.ticks ?? (await readContract(config.recorder, 'ticks')).slice(-20);
const base = {version:0,default:'hold',fee_bps:10,min_trade_bps:0,cooldown_ticks:0,rules:[]};
const rule = (when, target) => ({when,target});
const sma = n => ({ind:'sma',n});
const momentum = rule({gt:[sma(5),sma(10)]},5000);
const strategies = {
  cash:base,
  long:{...base,rules:[rule({gt:[{ind:'price'},{const:0}]},10000)]},
  momentum:{...base,rules:[momentum]},
  cooldown:{...base,cooldown_ticks:4,rules:[momentum,rule({lt:[sma(5),sma(10)]},0)]},
  whipsaw:{...base,fee_bps:100,rules:[rule({gt:[{ind:'ret',n:1},{const:0}]},10000),rule({lt:[{ind:'ret',n:1},{const:0}]},0)]},
};
const results = [];
for (const [name,strategy] of Object.entries(strategies)) {
  const {baseline,structured} = await challengeDraft(strategy,ticks);
  results.push({name,strategy,baseline,structured});
}
const report = {source:fixture?.source ?? 'Real Testnet recorder warmup and simulated price paths', seed:42, limit_bps:300,ticks,results};
await writeFile(new URL('./results/draft-search.json',import.meta.url), JSON.stringify(report,null,2)+'\n');
console.table(results.map(({name,baseline,structured}) => ({
  name, baseline_bps:baseline.best?.drawdown_bps, structured_bps:structured.best?.drawdown_bps,
  baseline_paths:baseline.calls-baseline.failed_simulations, structured_paths:structured.calls-structured.failed_simulations,
})));
