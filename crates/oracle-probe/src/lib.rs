#![no_std]

use soroban_sdk::{
    contract, contractclient, contractevent, contractimpl, contracttype, Address, Env, Symbol, Vec,
};

#[contractevent]
pub struct Poked {
    pub price: i128,
    pub timestamp: u64,
}

#[contracttype]
#[derive(Clone)]
pub enum Asset {
    Stellar(Address),
    Other(Symbol),
}

#[contracttype]
#[derive(Clone)]
pub struct PriceData {
    pub price: i128,
    pub timestamp: u64,
}

#[contractclient(name = "OracleClient")]
pub trait Oracle {
    fn lastprice(env: Env, asset: Asset) -> Option<PriceData>;
}

#[contract]
pub struct OracleProbe;

#[contracttype]
enum Key {
    Oracle,
    Asset,
    Ticks,
}

#[contractimpl]
impl OracleProbe {
    pub fn __constructor(env: Env, oracle: Address, asset: Asset) {
        env.storage().instance().set(&Key::Oracle, &oracle);
        env.storage().instance().set(&Key::Asset, &asset);
    }

    pub fn lastprice(env: Env, oracle: Address, asset: Asset) -> Option<PriceData> {
        OracleClient::new(&env, &oracle).lastprice(&asset)
    }

    /// Records the latest fresh oracle observation once, retaining 288 ticks.
    pub fn poke(env: Env) -> PriceData {
        let oracle: Address = env.storage().instance().get(&Key::Oracle).unwrap();
        let asset: Asset = env.storage().instance().get(&Key::Asset).unwrap();
        let tick = OracleClient::new(&env, &oracle)
            .lastprice(&asset)
            .expect("no oracle price");
        let now = env.ledger().timestamp();
        assert!(
            tick.price > 0 && tick.timestamp <= now && now - tick.timestamp <= 900,
            "stale oracle price"
        );
        let mut ticks: Vec<PriceData> = env
            .storage()
            .instance()
            .get(&Key::Ticks)
            .unwrap_or(Vec::new(&env));
        if let Some(last) = ticks.last() {
            assert!(
                tick.timestamp > last.timestamp,
                "duplicate or out-of-order tick"
            );
        }
        if ticks.len() == 288 {
            ticks.remove(0);
        }
        ticks.push_back(tick.clone());
        env.storage().instance().set(&Key::Ticks, &ticks);
        env.storage().instance().extend_ttl(17280, 120960);
        Poked {
            price: tick.price,
            timestamp: tick.timestamp,
        }
        .publish(&env);
        tick
    }

    pub fn ticks(env: Env) -> Vec<PriceData> {
        env.storage()
            .instance()
            .get(&Key::Ticks)
            .unwrap_or(Vec::new(&env))
    }
}
