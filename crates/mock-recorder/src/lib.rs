#![no_std]
use soroban_sdk::{contract, contractimpl, contracttype, Env, Vec};

/// Synthetic prices for resource tests only; this is not an oracle.
#[contracttype]
#[derive(Clone)]
pub struct PriceData {
    pub price: i128,
    pub timestamp: u64,
}
#[contract]
pub struct MockRecorder;
#[contractimpl]
impl MockRecorder {
    pub fn ticks(env: Env) -> Vec<PriceData> {
        let now = env.ledger().timestamp();
        let mut ticks = Vec::new(&env);
        for i in 0..144_u64 {
            ticks.push_back(PriceData {
                price: if i % 2 == 0 { 10000 } else { 10100 },
                timestamp: now - 143 + i,
            });
        }
        ticks
    }
}
