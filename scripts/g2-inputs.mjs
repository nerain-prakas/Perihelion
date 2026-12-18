// Synthetic benchmark inputs. The recorder is a labeled mock, not market data.
import { writeFileSync } from 'node:fs';
const n = Number(process.argv[2] || 20);
if (!Number.isInteger(n) || n < 1 || n > 20) throw new Error('window must be between 1 and 20');
const cmp = (op, a, b) => ({ Compare: [op, a, b] });
const sma = { Sma: n };
const a = () => cmp('Ge', sma, sma);
const falseRule = { postfix: [a(), a(), 'And', a(), 'And', cmp('Lt', sma, sma), 'And'], target: 0 };
const tradeRule = { postfix: [a(), a(), 'And', a(), 'And', a(), 'And'], target: 5000 };
const rules = { fee_bps: 200, min_trade_bps: 0, cooldown_ticks: 0, rules: [falseRule, falseRule, falseRule, tradeRule] };
writeFileSync(`.tools/g2-rules-${n}.json`, JSON.stringify(rules));
writeFileSync('.tools/g2-params.json', JSON.stringify({ k: 3, path_len: 24, drift_bps: 200, limit_bps: 100 }));
writeFileSync('.tools/g2-path.json', JSON.stringify(Array.from({length: 24}, (_, i) => i % 2 ? 250 : -250)));
