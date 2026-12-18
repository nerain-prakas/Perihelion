import type {Draft} from '../claimStrategy';

const base: Draft = {version:0,default:'hold',fee_bps:10,min_trade_bps:0,cooldown_ticks:0,rules:[]};
export const samples: {name:string; description:string; strategy:Draft}[] = [
  {name:'Hold cash', description:'Stay in cash for the entire replay.', strategy:base},
  {name:'Always long', description:'Target a 100% position whenever the price is above zero. Use a fee of 10 basis points.',
    strategy:{...base,rules:[{when:{gt:[{ind:'price'},{const:0}]},target:10000}]}},
  {name:'5/10 SMA momentum', description:'Target 50% when the 5-tick moving average exceeds the 10-tick average. Otherwise hold. Use a fee of 10 basis points.',
    strategy:{...base,rules:[{when:{gt:[{ind:'sma',n:5},{ind:'sma',n:10}]},target:5000}]}},
];
