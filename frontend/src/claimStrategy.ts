import type {Indicator, Node, Op, Strategy} from '../../bindings/perihelion-core/src/index';

type Operand = {const?:number; ind?:string; n?:number};
type Condition = Record<string, [Condition | Operand, Condition | Operand]>;
export type Draft = {version:number; default:string; fee_bps:number; min_trade_bps:number; cooldown_ticks:number; rules:{when:Condition; target:number}[]};

export function describeCondition(condition:Condition | Operand):string {
  const operand = condition as Operand;
  if (operand.const !== undefined) return String(operand.const);
  if (operand.ind === 'price') return 'the normalized price';
  if (operand.ind === 'position') return 'the position in basis points';
  if (operand.ind) return `the ${operand.n}-tick ${({sma:'moving average',ret:'return in basis points',high:'high',low:'low'})[operand.ind] ?? operand.ind}`;
  const [operator,[left,right]] = Object.entries(condition as Condition)[0];
  const phrase = ({gt:'is greater than',ge:'is at least',lt:'is less than',le:'is at most',and:'and',or:'or'})[operator];
  const comparison = `${describeCondition(left)} ${phrase} ${describeCondition(right)}`;
  return operator === 'and' || operator === 'or' ? `(${comparison})` : comparison;
}

function indicator(value:Operand):Indicator {
  if (value.const !== undefined) return {tag:'Constant', values:[BigInt(value.const)]};
  if (value.ind === 'price') return {tag:'Price', values:undefined};
  if (value.ind === 'position') return {tag:'Position', values:undefined};
  const tag = ({sma:'Sma', ret:'Return', high:'High', low:'Low'} as const)[value.ind as 'sma' | 'ret' | 'high' | 'low'];
  if (!tag || !Number.isInteger(value.n)) throw Error('Invalid strategy indicator');
  return {tag, values:[value.n!]} as Indicator;
}
function nodes(condition:Condition):Node[] {
  const entries = Object.entries(condition);
  if (entries.length !== 1 || !Array.isArray(entries[0][1]) || entries[0][1].length !== 2) throw Error('Invalid strategy condition');
  const [operator, args] = entries[0];
  if (operator === 'and' || operator === 'or') return [...nodes(args[0] as Condition), ...nodes(args[1] as Condition), {tag:operator === 'and' ? 'And' : 'Or', values:undefined}];
  const tag = ({lt:'Lt', le:'Le', gt:'Gt', ge:'Ge'} as const)[operator as 'lt' | 'le' | 'gt' | 'ge'];
  if (!tag) throw Error('Invalid comparison');
  return [{tag:'Compare', values:[{tag, values:undefined} as Op, indicator(args[0] as Operand), indicator(args[1] as Operand)]}];
}
export function toContractStrategy(draft:Draft):Strategy {
  if (draft.version !== 0 || draft.default !== 'hold' || !Array.isArray(draft.rules)) throw Error('Invalid strategy draft');
  return {fee_bps:draft.fee_bps, min_trade_bps:draft.min_trade_bps, cooldown_ticks:draft.cooldown_ticks, rules:draft.rules.map(rule => ({postfix:nodes(rule.when), target:rule.target}))};
}
