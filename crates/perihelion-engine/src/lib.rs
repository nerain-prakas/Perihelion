#![no_std]
extern crate alloc;

use alloc::{boxed::Box, vec, vec::Vec};

const BPS: i128 = 10_000;
const SCALE: i128 = 1_000_000;

#[derive(Clone, Debug, PartialEq, Eq)]
pub enum Error {
    InvalidInput,
    Overflow,
    OutOfEnvelope,
}

#[derive(Clone, Debug)]
pub enum Value {
    Constant(i128),
    Price,
    Position,
    Sma(u8),
    Return(u8),
    High(u8),
    Low(u8),
}
#[derive(Clone, Debug)]
pub enum Compare {
    Lt,
    Le,
    Gt,
    Ge,
}
#[derive(Clone, Debug)]
pub enum Condition {
    Compare(Compare, Value, Value),
    And(Box<Condition>, Box<Condition>),
    Or(Box<Condition>, Box<Condition>),
}
#[derive(Clone, Debug)]
pub struct Rule {
    pub when: Condition,
    pub target: u32,
}
#[derive(Clone, Debug)]
pub struct Strategy {
    pub fee_bps: u32,
    pub min_trade_bps: u32,
    pub cooldown_ticks: u32,
    pub rules: Vec<Rule>,
}
#[derive(Clone, Debug)]
pub struct Envelope {
    pub path_len: u32,
    pub step_cap: u32,
    pub drift_bps: u32,
}
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Tick {
    /// Zero-based index of the first matching rule, even if no trade followed.
    pub matched_rule: Option<usize>,
    pub price: i128,
    pub equity: i128,
    pub position: u32,
    pub fees: i128,
    pub drawdown_bps: u32,
}
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Replay {
    pub trace: Vec<Tick>,
    pub max_drawdown_bps: u32,
}

/// Strength scaled to integer hundredths; limit is in basis points.
pub fn strength_hundredths(k: u32, path_len: u32, limit_bps: u32) -> Result<u64, Error> {
    if k == 0 || path_len == 0 || limit_bps == 0 {
        return Err(Error::InvalidInput);
    }
    u64::from(k)
        .checked_mul(u64::from(path_len))
        .and_then(|x| x.checked_mul(10_000))
        .map(|x| x / u64::from(limit_bps))
        .ok_or(Error::Overflow)
}

/// Returns (attacker payout, protocol fee), with the fee rounded down.
pub fn payout(stake: i128, fee_bps: u32) -> Result<(i128, i128), Error> {
    if stake <= 0 || fee_bps > 10_000 {
        return Err(Error::InvalidInput);
    }
    let fee = mul(stake, i128::from(fee_bps))? / BPS;
    Ok((stake - fee, fee))
}

fn mul(a: i128, b: i128) -> Result<i128, Error> {
    a.checked_mul(b).ok_or(Error::Overflow)
}
fn add(a: i128, b: i128) -> Result<i128, Error> {
    a.checked_add(b).ok_or(Error::Overflow)
}
fn validate_condition(
    c: &Condition,
    warmup_len: usize,
    depth: u8,
    count: &mut u32,
) -> Result<(), Error> {
    if depth > 3 {
        return Err(Error::InvalidInput);
    }
    let check = |v: &Value| match v {
        Value::Sma(n) | Value::High(n) | Value::Low(n)
            if *n == 0 || *n > 20 || usize::from(*n) > warmup_len + 1 =>
        {
            Err(Error::InvalidInput)
        }
        Value::Return(n) if *n == 0 || *n > 20 || usize::from(*n) > warmup_len => {
            Err(Error::InvalidInput)
        }
        _ => Ok(()),
    };
    match c {
        Condition::Compare(_, a, b) => {
            *count += 1;
            if *count > 4 {
                return Err(Error::InvalidInput);
            }
            check(a)?;
            check(b)
        }
        Condition::And(a, b) | Condition::Or(a, b) => {
            validate_condition(a, warmup_len, depth + 1, count)?;
            validate_condition(b, warmup_len, depth + 1, count)
        }
    }
}
fn window(prices: &[i128], n: u8, extra: usize) -> Result<&[i128], Error> {
    let count = usize::from(n).checked_add(extra).ok_or(Error::Overflow)?;
    if n == 0 || n > 20 || prices.len() < count {
        return Err(Error::InvalidInput);
    }
    Ok(&prices[prices.len() - count..])
}
fn value(v: &Value, p: &[i128], pos: u32) -> Result<i128, Error> {
    let current = *p.last().ok_or(Error::InvalidInput)?;
    Ok(match v {
        Value::Constant(x) => *x,
        Value::Price => current,
        Value::Position => i128::from(pos),
        Value::Sma(n) => {
            let w = window(p, *n, 0)?;
            let mut sum = 0;
            for x in w {
                sum = add(sum, *x)?;
            }
            sum / i128::from(*n)
        }
        Value::Return(n) => {
            let w = window(p, *n, 1)?;
            mul(current - w[0], BPS)?.div_euclid(w[0])
        }
        Value::High(n) => *window(p, *n, 0)?.iter().max().ok_or(Error::InvalidInput)?,
        Value::Low(n) => *window(p, *n, 0)?.iter().min().ok_or(Error::InvalidInput)?,
    })
}
fn condition(c: &Condition, p: &[i128], pos: u32, depth: u8) -> Result<bool, Error> {
    if depth > 8 {
        return Err(Error::InvalidInput);
    }
    Ok(match c {
        Condition::Compare(op, a, b) => {
            let a = value(a, p, pos)?;
            let b = value(b, p, pos)?;
            match op {
                Compare::Lt => a < b,
                Compare::Le => a <= b,
                Compare::Gt => a > b,
                Compare::Ge => a >= b,
            }
        }
        Condition::And(a, b) => {
            condition(a, p, pos, depth + 1)? && condition(b, p, pos, depth + 1)?
        }
        Condition::Or(a, b) => condition(a, p, pos, depth + 1)? || condition(b, p, pos, depth + 1)?,
    })
}

/// Warmup prices are normalized to the same scale as the initial price (10,000),
/// oldest first and excluding the initial price. Equity starts at 10,000,000,000.
pub fn replay(
    strategy: &Strategy,
    envelope: &Envelope,
    warmup: &[i128],
    steps: &[i32],
) -> Result<Replay, Error> {
    if strategy.rules.len() > 4
        || strategy.fee_bps > 200
        || strategy.min_trade_bps > 10_000
        || warmup.len() > 20
        || warmup.iter().any(|p| *p <= 0 || *p > 1_000_000_000)
        || steps.len() > envelope.path_len as usize
        || envelope.path_len > 24
        || envelope.step_cap >= 10_000
        || envelope.drift_bps > 10_000
        || strategy.rules.iter().any(|r| r.target > 10_000)
    {
        return Err(Error::InvalidInput);
    }
    for rule in &strategy.rules {
        validate_condition(&rule.when, warmup.len(), 0, &mut 0)?;
    }
    let mut prices = warmup.to_vec();
    prices.push(BPS);
    for s in steps {
        if s.unsigned_abs() > envelope.step_cap {
            return Err(Error::OutOfEnvelope);
        }
        let price = mul(*prices.last().unwrap(), BPS + i128::from(*s))? / BPS;
        if price <= 0 {
            return Err(Error::OutOfEnvelope);
        }
        prices.push(price);
    }
    if mul((*prices.last().unwrap() - BPS).abs(), BPS)? > mul(BPS, i128::from(envelope.drift_bps))?
    {
        return Err(Error::OutOfEnvelope);
    }
    let end = prices.len();
    let start = warmup.len();
    let mut cash = 10_000 * SCALE;
    let mut units = 0;
    let mut peak = cash;
    let mut max_dd = 0;
    let mut fees = 0;
    let mut last_trade: Option<usize> = None;
    let mut trace = vec![];
    for t in start..end {
        let price = prices[t];
        let holdings = mul(units, price)? / SCALE;
        let mut equity = add(cash, holdings)?;
        let pos = if equity == 0 {
            0
        } else {
            u32::try_from(mul(holdings, BPS)? / equity).map_err(|_| Error::Overflow)?
        };
        let mut target = pos;
        let mut matched_rule = None;
        for (index, rule) in strategy.rules.iter().enumerate() {
            if condition(&rule.when, &prices[..=t], pos, 0)? {
                target = rule.target;
                matched_rule = Some(index);
                break;
            }
        }
        if target.abs_diff(pos) >= strategy.min_trade_bps
            && target != pos
            && last_trade.is_none_or(|last| t - last > strategy.cooldown_ticks as usize)
        {
            let desired = mul(equity, i128::from(target))? / BPS;
            if desired >= holdings {
                let buy = (desired - holdings)
                    .min(mul(cash, BPS)? / (BPS + i128::from(strategy.fee_bps)));
                let purchased = mul(buy, SCALE)? / price;
                let actual = mul(purchased, price)? / SCALE;
                let fee = mul(actual, i128::from(strategy.fee_bps))? / BPS;
                let cost = add(actual, fee)?;
                units = add(units, purchased)?;
                cash -= cost;
                fees = add(fees, fee)?;
            } else {
                let sell = holdings - desired;
                let sold = mul(sell, SCALE)?
                    .checked_add(price - 1)
                    .ok_or(Error::Overflow)?
                    / price;
                let sold = sold.min(units);
                let proceeds = mul(sold, price)? / SCALE;
                let fee = mul(proceeds, i128::from(strategy.fee_bps))? / BPS;
                if fee > proceeds {
                    return Err(Error::InvalidInput);
                }
                units -= sold;
                cash = add(cash, proceeds - fee)?;
                fees = add(fees, fee)?;
            }
            last_trade = Some(t);
            equity = add(cash, mul(units, price)? / SCALE)?;
        }
        peak = peak.max(equity);
        let dd = u32::try_from(mul(peak - equity, BPS)? / peak).map_err(|_| Error::Overflow)?;
        max_dd = max_dd.max(dd);
        let position = if equity == 0 {
            0
        } else {
            u32::try_from(mul(mul(units, price)? / SCALE, BPS)? / equity)
                .map_err(|_| Error::Overflow)?
        };
        trace.push(Tick {
            matched_rule,
            price,
            equity,
            position,
            fees,
            drawdown_bps: dd,
        });
    }
    Ok(Replay {
        trace,
        max_drawdown_bps: max_dd,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use proptest::{prop_assert, prop_assert_eq, proptest, test_runner::Config as ProptestConfig};
    fn env() -> Envelope {
        Envelope {
            path_len: 24,
            step_cap: 1000,
            drift_bps: 1000,
        }
    }
    #[test]
    fn flat_cash_stays_flat() {
        let s = Strategy {
            fee_bps: 0,
            min_trade_bps: 0,
            cooldown_ticks: 0,
            rules: vec![],
        };
        let r = replay(&s, &env(), &[], &[100, -100]).unwrap();
        assert_eq!(r.max_drawdown_bps, 0);
        assert_eq!(r.trace.len(), 3);
    }
    #[test]
    fn long_loses_on_fall() {
        let s = Strategy {
            fee_bps: 0,
            min_trade_bps: 0,
            cooldown_ticks: 0,
            rules: vec![Rule {
                when: Condition::Compare(Compare::Ge, Value::Price, Value::Constant(0)),
                target: 10000,
            }],
        };
        let r = replay(&s, &env(), &[], &[-500]).unwrap();
        assert_eq!(r.max_drawdown_bps, 500);
        assert_eq!(r.trace[1].equity, 9_500_000_000);
    }
    #[test]
    fn envelope_rejects_excess_step() {
        let s = Strategy {
            fee_bps: 0,
            min_trade_bps: 0,
            cooldown_ticks: 0,
            rules: vec![],
        };
        assert_eq!(replay(&s, &env(), &[], &[1001]), Err(Error::OutOfEnvelope));
    }
    #[test]
    fn invalid_hidden_rule_is_rejected() {
        let invalid = Condition::And(
            Box::new(Condition::Compare(
                Compare::Lt,
                Value::Price,
                Value::Constant(0),
            )),
            Box::new(Condition::Compare(Compare::Gt, Value::Sma(0), Value::Price)),
        );
        let s = Strategy {
            fee_bps: 0,
            min_trade_bps: 0,
            cooldown_ticks: 0,
            rules: vec![Rule {
                when: invalid,
                target: 0,
            }],
        };
        assert_eq!(replay(&s, &env(), &[], &[]), Err(Error::InvalidInput));
    }
    #[test]
    fn strength_and_payout_round_down() {
        assert_eq!(strength_hundredths(3, 48, 400), Ok(3600));
        assert_eq!(payout(101, 500), Ok((96, 5)));
        assert_eq!(payout(0, 500), Err(Error::InvalidInput));
    }
    #[test]
    fn bounded_paths_are_deterministic_and_positions_are_valid() {
        let s = Strategy {
            fee_bps: 30,
            min_trade_bps: 0,
            cooldown_ticks: 0,
            rules: vec![
                Rule {
                    when: Condition::Compare(Compare::Ge, Value::Price, Value::Constant(10000)),
                    target: 10000,
                },
                Rule {
                    when: Condition::Compare(Compare::Lt, Value::Price, Value::Constant(10000)),
                    target: 0,
                },
            ],
        };
        for a in -20..=20 {
            for b in -20..=20 {
                let r = replay(&s, &env(), &[], &[a, b]).unwrap();
                assert_eq!(r, replay(&s, &env(), &[], &[a, b]).unwrap());
                assert!(r.trace.iter().all(|t| t.position <= 10000 && t.equity >= 0));
            }
        }
    }

    #[test]
    fn indicator_and_comparison_golden_vectors() {
        let prices = [9800, 9900, 10000, 10200];
        let cases = [
            (Value::Price, 10200),
            (Value::Position, 2500),
            (Value::Constant(-7), -7),
            (Value::Sma(3), 10033),
            (Value::Return(2), 303),
            (Value::High(3), 10200),
            (Value::Low(3), 9900),
        ];
        for (input, expected) in cases {
            assert_eq!(value(&input, &prices, 2500), Ok(expected));
        }
        for (op, expected) in [
            (Compare::Lt, false),
            (Compare::Le, true),
            (Compare::Gt, false),
            (Compare::Ge, true),
        ] {
            assert_eq!(
                condition(
                    &Condition::Compare(op, Value::Price, Value::Constant(10200)),
                    &prices,
                    2500,
                    0
                ),
                Ok(expected)
            );
        }
        assert_eq!(value(&Value::Return(1), &[10000, 9999], 0), Ok(-1));
        let yes = || {
            Box::new(Condition::Compare(
                Compare::Gt,
                Value::Price,
                Value::Constant(10000),
            ))
        };
        let no = || {
            Box::new(Condition::Compare(
                Compare::Lt,
                Value::Price,
                Value::Constant(10000),
            ))
        };
        assert_eq!(
            condition(&Condition::And(yes(), no()), &prices, 2500, 0),
            Ok(false)
        );
        assert_eq!(
            condition(&Condition::Or(no(), yes()), &prices, 2500, 0),
            Ok(true)
        );
    }

    #[test]
    fn fees_and_cooldown_have_golden_trace() {
        let strategy = Strategy {
            fee_bps: 100,
            min_trade_bps: 1,
            cooldown_ticks: 1,
            rules: vec![
                Rule {
                    when: Condition::Compare(Compare::Ge, Value::Price, Value::Constant(10000)),
                    target: 10000,
                },
                Rule {
                    when: Condition::Compare(Compare::Lt, Value::Price, Value::Constant(10000)),
                    target: 0,
                },
            ],
        };
        let result = replay(&strategy, &env(), &[], &[-100, 102]).unwrap();
        assert_eq!(result.trace[0].fees, 99_009_900);
        assert_eq!(result.trace[0].equity, 9_900_990_100);
        assert_eq!(result.trace[1].equity, 9_801_980_199);
        assert_eq!(result.trace[1].fees, result.trace[0].fees);
        assert!(result.trace[1].position > 0);
        assert!(result.trace.iter().all(|tick| tick.equity > 0));
    }

    proptest! {
        #![proptest_config(ProptestConfig::with_cases(512))]
        #[test]
        fn bounded_replays_are_deterministic_and_safe(
            steps in proptest::collection::vec(-1000i32..=1000, 0..=24),
            fee in 0u32..=200, target in 0u32..=10000, cooldown in 0u32..=24
        ) {
            let strategy = Strategy {fee_bps:fee, min_trade_bps:1, cooldown_ticks:cooldown,
                rules:vec![Rule {when:Condition::Compare(Compare::Ge, Value::Price, Value::Constant(0)), target}]};
            let bounds = Envelope { path_len:24, step_cap:1000, drift_bps:10000 };
            let first = replay(&strategy, &bounds, &[], &steps);
            let second = replay(&strategy, &bounds, &[], &steps);
            prop_assert_eq!(&first, &second);
            prop_assert!(!matches!(first, Err(Error::Overflow)));
            if let Ok(result) = first {
                prop_assert!(result.trace.iter().all(|tick| tick.position <= 10000 && tick.equity >= 0 && tick.drawdown_bps <= 10000));
            }
        }

        #[test]
        fn payout_conserves_stake(stake in 1i128..=1_000_000_000_000, fee in 0u32..=10000) {
            let (reward, protocol_fee) = payout(stake, fee).unwrap();
            prop_assert_eq!(reward + protocol_fee, stake);
            prop_assert!(reward >= 0 && protocol_fee >= 0);
        }
    }
}
