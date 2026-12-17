#![no_std]
extern crate alloc;
use alloc::{boxed::Box, vec};
use perihelion_engine::{replay, Compare, Condition, Envelope, Rule, Strategy, Value};
use soroban_sdk::{contract, contractimpl, symbol_short, Env};

fn costly(matching: bool) -> Condition {
    let comparison = || Condition::Compare(Compare::Ge, Value::Sma(20), Value::Low(20));
    let last = if matching {
        Condition::Compare(Compare::Ge, Value::Sma(20), Value::Low(20))
    } else {
        Condition::Compare(Compare::Lt, Value::Sma(20), Value::Low(20))
    };
    Condition::And(
        Box::new(Condition::And(
            Box::new(comparison()),
            Box::new(comparison()),
        )),
        Box::new(Condition::And(Box::new(comparison()), Box::new(last))),
    )
}

#[contract]
pub struct BudgetProbe;
#[contractimpl]
impl BudgetProbe {
    /// Fixed benchmark workload, not a worst-case proof or claim adjudicator.
    pub fn measure(env: Env, ticks: u32, rules: u32) -> u32 {
        assert!(ticks <= 24 && rules <= 4 && rules >= 2);
        let mut strategy = Strategy {
            fee_bps: 30,
            min_trade_bps: 1,
            cooldown_ticks: 0,
            rules: vec![],
        };
        for _ in 0..rules - 2 {
            strategy.rules.push(Rule {
                when: costly(false),
                target: 10000,
            });
        }
        strategy.rules.push(Rule {
            when: Condition::And(
                Box::new(Condition::Compare(
                    Compare::Ge,
                    Value::Sma(20),
                    Value::Low(20),
                )),
                Box::new(Condition::Compare(
                    Compare::Gt,
                    Value::Position,
                    Value::Constant(5000),
                )),
            ),
            target: 0,
        });
        strategy.rules.push(Rule {
            when: costly(true),
            target: 10000,
        });
        let envelope = Envelope {
            path_len: 24,
            step_cap: 100,
            drift_bps: 10000,
        };
        let _: Option<u32> = env.storage().persistent().get(&symbol_short!("claim"));
        let steps: alloc::vec::Vec<i32> = (0..ticks)
            .map(|i| if i % 2 == 0 { 100 } else { -100 })
            .collect();
        let result = replay(&strategy, &envelope, &vec![10000; 20], &steps)
            .unwrap()
            .max_drawdown_bps;
        env.storage()
            .persistent()
            .set(&symbol_short!("claim"), &result);
        result
    }
}
