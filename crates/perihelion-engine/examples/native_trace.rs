//! Native side of the Testnet equivalence fixture. Input: window, cap, warmup CSV, path CSV.
use perihelion_engine::{replay, Compare, Condition, Envelope, Rule, Strategy, Value};
use std::env;

fn comparison(window: u8, op: Compare) -> Condition {
    Condition::Compare(op, Value::Sma(window), Value::Sma(window))
}
fn conjunction(a: Condition, b: Condition) -> Condition {
    Condition::And(Box::new(a), Box::new(b))
}
fn rule(window: u8, last: Compare, target: u32) -> Rule {
    let both = conjunction(
        comparison(window, Compare::Ge),
        comparison(window, Compare::Ge),
    );
    let three = conjunction(both, comparison(window, Compare::Ge));
    Rule {
        when: conjunction(three, comparison(window, last)),
        target,
    }
}
fn main() {
    let args: Vec<_> = env::args().collect();
    assert_eq!(args.len(), 5);
    let window: u8 = args[1].parse().unwrap();
    let cap: u32 = args[2].parse().unwrap();
    let warmup: Vec<i128> = args[3].split(',').map(|x| x.parse().unwrap()).collect();
    let path: Vec<i32> = args[4].split(',').map(|x| x.parse().unwrap()).collect();
    let strategy = Strategy {
        fee_bps: 200,
        min_trade_bps: 0,
        cooldown_ticks: 0,
        rules: vec![
            rule(window, Compare::Lt, 0),
            rule(window, Compare::Lt, 0),
            rule(window, Compare::Lt, 0),
            rule(window, Compare::Ge, 5000),
        ],
    };
    let replay = replay(
        &strategy,
        &Envelope {
            path_len: 24,
            step_cap: cap,
            drift_bps: 200,
        },
        &warmup,
        &path,
    )
    .unwrap();
    println!("{}", replay.max_drawdown_bps);
    for tick in replay.trace {
        println!(
            "{},{},{},{},{}",
            tick.price, tick.equity, tick.position, tick.fees, tick.drawdown_bps
        );
    }
}
