// Synthetic benchmark inputs. The recorder is a labeled mock, not market data.
import { writeFileSync } from 'node:fs';
const n = Number(process.argv[2] || 20);
if (n !== 1 && n !== 20) throw new Error('window must be 1 or 20');
const cmp = (op, a, b) => ({ Compare: [op, a, b] });
const sma = { Sma: n }, low = { Low: n }, high = { High: n };
const a = () => cmp('Ge', sma, low);
const falseRule = { postfix: [a(), a(), 'And', a(), cmp('Lt', sma, low), 'And', 'And'], target: 0 };
const tradeRule = (op, target) => ({ postfix: [a(), cmp('Ge', high, sma), 'And', a(), 'And', cmp(op, 'Position', { Constant: '5000' }), 'And'], target });
const rules = { fee_bps: 200, min_trade_bps: 0, cooldown_ticks: 0, rules: [falseRule, falseRule, tradeRule('Gt', 0), tradeRule('Le', 10000)] };
writeFileSync(`.tools/g2-rules-${n}.json`, JSON.stringify(rules));
writeFileSync('.tools/g2-params.json', JSON.stringify({ k: 3, path_len: 24, drift_bps: 200, limit_bps: 100 }));
writeFileSync('.tools/g2-path.json', JSON.stringify(Array.from({length: 24}, (_, i) => i % 2 ? 200 : -200)));
