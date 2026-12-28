#![no_std]
extern crate alloc;

use alloc::{boxed::Box, vec::Vec as RustVec};
use perihelion_engine as engine;
use soroban_sdk::{
    contract, contractclient, contractevent, contractimpl, contracttype, token, Address, Bytes,
    Env, Vec,
};

const TESTNET_NATIVE_SAC: &str = "CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC";
const MIN_STAKE: i128 = 10_000_000; // One Testnet XLM, in stroops.

#[contracttype]
#[derive(Clone)]
pub struct PriceData {
    pub price: i128,
    pub timestamp: u64,
}
#[contractclient(name = "RecorderClient")]
pub trait Recorder {
    fn ticks(env: Env) -> Vec<PriceData>;
}

#[contracttype]
#[derive(Clone)]
pub enum Indicator {
    Constant(i128),
    Price,
    Position,
    Sma(u32),
    Return(u32),
    High(u32),
    Low(u32),
}
#[contracttype]
#[derive(Clone)]
pub enum Op {
    Lt,
    Le,
    Gt,
    Ge,
}
#[contracttype]
#[derive(Clone)]
pub enum Node {
    Compare(Op, Indicator, Indicator),
    And,
    Or,
}
#[contracttype]
#[derive(Clone)]
pub struct Rule {
    pub postfix: Vec<Node>,
    pub target: u32,
}
#[contracttype]
#[derive(Clone)]
pub struct Strategy {
    pub fee_bps: u32,
    pub min_trade_bps: u32,
    pub cooldown_ticks: u32,
    pub rules: Vec<Rule>,
}
#[contracttype]
#[derive(Clone)]
pub struct Params {
    pub k: u32,
    pub path_len: u32,
    pub drift_bps: u32,
    pub limit_bps: u32,
}
#[contracttype]
#[derive(Clone, PartialEq, Eq)]
pub enum Status {
    Live,
    Refuted,
    SelfRefuted,
    Survived,
}

#[contracttype]
#[derive(Clone, PartialEq, Eq, Debug)]
pub enum OutcomeV2 {
    Live,
    Refuted(Address),
    SelfRefuted,
    Survived,
}

#[contractevent]
pub struct Refuted {
    #[topic]
    pub claim_id: u64,
    pub attacker: Address,
    pub max_drawdown_bps: u32,
}
#[contractevent]
pub struct ClaimCommitted {
    #[topic]
    pub claim_id: u64,
    pub author: Address,
    pub stake: i128,
}
#[contractevent]
pub struct SelfRefuted {
    #[topic]
    pub claim_id: u64,
    pub author: Address,
    pub max_drawdown_bps: u32,
}
#[contractevent]
pub struct Survived {
    #[topic]
    pub claim_id: u64,
    pub author: Address,
}
#[contracttype]
#[derive(Clone)]
pub struct Claim {
    pub author: Address,
    pub strategy: Strategy,
    pub params: Params,
    pub warmup: Vec<i128>,
    pub step_cap: u32,
    pub stake: i128,
    pub expires: u64,
    pub status: Status,
    pub path: Vec<i32>,
}
#[contracttype]
#[derive(Clone)]
pub struct TraceTick {
    pub price: i128,
    pub equity: i128,
    pub position: u32,
    pub fees: i128,
    pub drawdown_bps: u32,
}
#[contracttype]
#[derive(Clone)]
pub struct Preview {
    pub max_drawdown_bps: u32,
    pub trace: Vec<TraceTick>,
}
#[contracttype]
enum Key {
    Recorder,
    Token,
    Treasury,
    Window,
    Next,
    Claim(u64),
    Outcome(u64),
}

fn indicator(v: Indicator) -> engine::Value {
    match v {
        Indicator::Constant(n) => engine::Value::Constant(n),
        Indicator::Price => engine::Value::Price,
        Indicator::Position => engine::Value::Position,
        Indicator::Sma(n) => engine::Value::Sma(u8::try_from(n).unwrap()),
        Indicator::Return(n) => engine::Value::Return(u8::try_from(n).unwrap()),
        Indicator::High(n) => engine::Value::High(u8::try_from(n).unwrap()),
        Indicator::Low(n) => engine::Value::Low(u8::try_from(n).unwrap()),
    }
}
fn strategy(s: &Strategy) -> engine::Strategy {
    let mut rules = RustVec::new();
    for rule in s.rules.iter() {
        assert!(rule.postfix.len() <= 7);
        let mut stack = RustVec::new();
        for node in rule.postfix.iter() {
            match node {
                Node::Compare(op, a, b) => stack.push(engine::Condition::Compare(
                    match op {
                        Op::Lt => engine::Compare::Lt,
                        Op::Le => engine::Compare::Le,
                        Op::Gt => engine::Compare::Gt,
                        Op::Ge => engine::Compare::Ge,
                    },
                    indicator(a),
                    indicator(b),
                )),
                Node::And | Node::Or => {
                    let b = Box::new(stack.pop().expect("invalid rule"));
                    let a = Box::new(stack.pop().expect("invalid rule"));
                    stack.push(match node {
                        Node::And => engine::Condition::And(a, b),
                        _ => engine::Condition::Or(a, b),
                    });
                }
            }
        }
        assert!(stack.len() == 1);
        rules.push(engine::Rule {
            when: stack.pop().unwrap(),
            target: rule.target,
        });
    }
    engine::Strategy {
        fee_bps: s.fee_bps,
        min_trade_bps: s.min_trade_bps,
        cooldown_ticks: s.cooldown_ticks,
        rules,
    }
}
fn envelope(c: &Claim) -> engine::Envelope {
    engine::Envelope {
        path_len: c.params.path_len,
        step_cap: c.step_cap,
        drift_bps: c.params.drift_bps,
    }
}
fn run(c: &Claim, path: &Vec<i32>) -> engine::Replay {
    let p: RustVec<i32> = path.iter().collect();
    let w: RustVec<i128> = c.warmup.iter().collect();
    engine::replay(&strategy(&c.strategy), &envelope(c), &w, &p).expect("invalid replay")
}

#[cfg_attr(not(all(target_family = "wasm", feature = "types-only")), contract)]
pub struct PerihelionCoreV2;
#[cfg_attr(not(all(target_family = "wasm", feature = "types-only")), contractimpl)]
impl PerihelionCoreV2 {
    pub fn __constructor(
        env: Env,
        recorder: Address,
        token: Address,
        treasury: Address,
        window: u32,
    ) {
        let network = env.crypto().sha256(&Bytes::from_slice(
            &env,
            b"Test SDF Network ; September 2015",
        ));
        assert!(
            env.ledger().network_id().to_array() == network.to_array(),
            "Testnet only"
        );
        assert!(
            token == Address::from_str(&env, TESTNET_NATIVE_SAC),
            "unsupported stake token"
        );
        assert!((2..=288).contains(&window), "invalid calibration window");
        env.storage().instance().set(&Key::Recorder, &recorder);
        env.storage().instance().set(&Key::Token, &token);
        env.storage().instance().set(&Key::Treasury, &treasury);
        env.storage().instance().set(&Key::Window, &window);
    }
    pub fn commit_claim(
        env: Env,
        author: Address,
        rules: Strategy,
        params: Params,
        stake: i128,
        duration: u64,
    ) -> u64 {
        author.require_auth();
        assert!(
            stake >= MIN_STAKE
                && duration > 0
                && duration <= 604800
                && params.k >= 1
                && params.k <= 10
                && params.path_len >= 8
                && params.path_len <= 24
                && params.drift_bps <= 2000
                && params.limit_bps >= 100
                && params.limit_bps <= 5000
        );
        let recorder: Address = env.storage().instance().get(&Key::Recorder).unwrap();
        let ticks = RecorderClient::new(&env, &recorder).ticks();
        let window: u32 = env.storage().instance().get(&Key::Window).unwrap();
        assert!(ticks.len() >= window);
        let mut max_move = 0_i128;
        let first = ticks.len() - window;
        let mut prev = ticks.get(first).unwrap();
        assert!(prev.price > 0);
        for i in first + 1..ticks.len() {
            let tick = ticks.get(i).unwrap();
            assert!(tick.price > 0 && tick.timestamp > prev.timestamp);
            let delta = tick
                .price
                .checked_sub(prev.price)
                .unwrap()
                .checked_abs()
                .unwrap();
            max_move = max_move.max(delta.checked_mul(10000).unwrap() / prev.price);
            prev = tick;
        }
        assert!(
            env.ledger().timestamp().saturating_sub(prev.timestamp) <= 900
                && prev.timestamp <= env.ledger().timestamp()
        );
        let step_cap = u32::try_from(max_move.checked_mul(i128::from(params.k)).unwrap()).unwrap();
        assert!(step_cap < 10000);
        let mut warmup = Vec::new(&env);
        for i in ticks.len() - ticks.len().min(20)..ticks.len() {
            let p = ticks.get(i).unwrap().price;
            warmup.push_back(p.checked_mul(10000).unwrap() / prev.price);
        }
        let id: u64 = env.storage().instance().get(&Key::Next).unwrap_or(0);
        let claim = Claim {
            author: author.clone(),
            strategy: rules,
            params,
            warmup,
            step_cap,
            stake,
            expires: env.ledger().timestamp().checked_add(duration).unwrap(),
            status: Status::Live,
            path: Vec::new(&env),
        };
        run(&claim, &Vec::new(&env));
        let token: Address = env.storage().instance().get(&Key::Token).unwrap();
        token::Client::new(&env, &token).transfer(&author, &env.current_contract_address(), &stake);
        env.storage().persistent().set(&Key::Claim(id), &claim);
        env.storage()
            .persistent()
            .set(&Key::Outcome(id), &OutcomeV2::Live);
        env.storage()
            .persistent()
            .extend_ttl(&Key::Outcome(id), 120960, 241920);
        env.storage()
            .persistent()
            .extend_ttl(&Key::Claim(id), 120960, 241920);
        env.storage()
            .instance()
            .set(&Key::Next, &id.checked_add(1).unwrap());
        env.storage().instance().extend_ttl(120960, 241920);
        ClaimCommitted {
            claim_id: id,
            author,
            stake,
        }
        .publish(&env);
        id
    }
    pub fn refute(env: Env, id: u64, attacker: Address, path: Vec<i32>) -> u32 {
        attacker.require_auth();
        let key = Key::Claim(id);
        let mut claim: Claim = env.storage().persistent().get(&key).expect("unknown claim");
        assert!(
            env.storage()
                .persistent()
                .get::<_, OutcomeV2>(&Key::Outcome(id))
                == Some(OutcomeV2::Live),
            "missing or terminal outcome"
        );
        assert!(claim.status == Status::Live && env.ledger().timestamp() < claim.expires);
        let result = run(&claim, &path);
        assert!(result.max_drawdown_bps > claim.params.limit_bps);
        let token: Address = env.storage().instance().get(&Key::Token).unwrap();
        let client = token::Client::new(&env, &token);
        if attacker == claim.author {
            claim.status = Status::SelfRefuted;
            client.transfer(&env.current_contract_address(), &claim.author, &claim.stake);
        } else {
            claim.status = Status::Refuted;
            let (reward, fee) = engine::payout(claim.stake, 500).unwrap();
            let treasury: Address = env.storage().instance().get(&Key::Treasury).unwrap();
            client.transfer(&env.current_contract_address(), &attacker, &reward);
            if fee > 0 {
                client.transfer(&env.current_contract_address(), &treasury, &fee);
            }
        }
        let outcome = if attacker == claim.author {
            OutcomeV2::SelfRefuted
        } else {
            OutcomeV2::Refuted(attacker.clone())
        };
        env.storage().persistent().set(&Key::Outcome(id), &outcome);
        env.storage()
            .persistent()
            .extend_ttl(&Key::Outcome(id), 120960, 241920);
        claim.path = path;
        env.storage().persistent().set(&key, &claim);
        env.storage().persistent().extend_ttl(&key, 120960, 241920);
        if claim.status == Status::Refuted {
            Refuted {
                claim_id: id,
                attacker,
                max_drawdown_bps: result.max_drawdown_bps,
            }
            .publish(&env);
        } else {
            SelfRefuted {
                claim_id: id,
                author: claim.author,
                max_drawdown_bps: result.max_drawdown_bps,
            }
            .publish(&env);
        }
        result.max_drawdown_bps
    }
    pub fn settle_expiry(env: Env, id: u64) {
        let key = Key::Claim(id);
        let mut claim: Claim = env.storage().persistent().get(&key).expect("unknown claim");
        assert!(
            env.storage()
                .persistent()
                .get::<_, OutcomeV2>(&Key::Outcome(id))
                == Some(OutcomeV2::Live),
            "missing or terminal outcome"
        );
        assert!(claim.status == Status::Live && env.ledger().timestamp() >= claim.expires);
        let token: Address = env.storage().instance().get(&Key::Token).unwrap();
        token::Client::new(&env, &token).transfer(
            &env.current_contract_address(),
            &claim.author,
            &claim.stake,
        );
        claim.status = Status::Survived;
        env.storage()
            .persistent()
            .set(&Key::Outcome(id), &OutcomeV2::Survived);
        env.storage()
            .persistent()
            .extend_ttl(&Key::Outcome(id), 120960, 241920);
        env.storage().persistent().set(&key, &claim);
        env.storage().persistent().extend_ttl(&key, 120960, 241920);
        Survived {
            claim_id: id,
            author: claim.author,
        }
        .publish(&env);
    }
    pub fn version(_env: Env) -> u32 {
        2
    }
    pub fn token(env: Env) -> Address {
        env.storage().instance().get(&Key::Token).unwrap()
    }
    pub fn outcome(env: Env, id: u64) -> Option<OutcomeV2> {
        env.storage().persistent().get(&Key::Outcome(id))
    }
    pub fn claim_status(env: Env, id: u64) -> Option<Claim> {
        env.storage().persistent().get(&Key::Claim(id))
    }
    /// Replays without changing claim state or transferring funds.
    pub fn preview(env: Env, id: u64, path: Vec<i32>) -> Preview {
        let claim: Claim = env
            .storage()
            .persistent()
            .get(&Key::Claim(id))
            .expect("unknown claim");
        let replay = run(&claim, &path);
        let mut trace = Vec::new(&env);
        for tick in replay.trace {
            trace.push_back(TraceTick {
                price: tick.price,
                equity: tick.equity,
                position: tick.position,
                fees: tick.fees,
                drawdown_bps: tick.drawdown_bps,
            });
        }
        Preview {
            max_drawdown_bps: replay.max_drawdown_bps,
            trace,
        }
    }
    /// Scans up to `limit` claim IDs starting at `start`; callers advance by
    /// the scanned ID range, not by the number of returned refutations.
    pub fn hall_of_breaks(env: Env, start: u64, limit: u32) -> Vec<(u64, Claim)> {
        assert!(limit > 0 && limit <= 50);
        let next: u64 = env.storage().instance().get(&Key::Next).unwrap_or(0);
        let end = start.saturating_add(u64::from(limit)).min(next);
        let mut out = Vec::new(&env);
        for id in start..end {
            if let Some(claim) = env.storage().persistent().get::<_, Claim>(&Key::Claim(id)) {
                if claim.status == Status::Refuted {
                    out.push_back((id, claim));
                }
            }
        }
        out
    }
    /// Permissionless TTL extension for active claims and retained break paths.
    pub fn keep_alive(env: Env, id: u64) {
        let key = Key::Claim(id);
        let claim: Claim = env.storage().persistent().get(&key).expect("unknown claim");
        let _: OutcomeV2 = env
            .storage()
            .persistent()
            .get(&Key::Outcome(id))
            .expect("missing outcome");
        let _ = claim;
        env.storage()
            .persistent()
            .extend_ttl(&Key::Outcome(id), 120960, 241920);
        env.storage().persistent().extend_ttl(&key, 120960, 241920);
        env.storage().instance().extend_ttl(120960, 241920);
    }
}

#[cfg(test)]
mod tests {
    extern crate std;
    use super::*;
    use soroban_sdk::{
        contract, contractimpl,
        testutils::{Address as _, Ledger},
        vec, TryFromVal,
    };

    // Build funded accounts in a local ledger snapshot, then deploy the actual
    // built-in native-asset SAC. No network balances or private keys are used.
    fn real_sac_fixture() -> (Env, Address, Address, Address, Address) {
        use soroban_sdk::xdr::{
            AccountEntry, AccountEntryExt, AccountId, LedgerEntry, LedgerEntryData, LedgerEntryExt,
            LedgerKey, LedgerKeyAccount, ScAddress, SequenceNumber, Thresholds,
        };
        use std::rc::Rc;
        let initial = Env::default();
        let network = initial.crypto().sha256(&Bytes::from_slice(
            &initial,
            b"Test SDF Network ; September 2015",
        ));
        initial.ledger().set_network_id(network.to_array());
        initial.ledger().set_timestamp(1143);
        let addresses = [
            Address::from_str(
                &initial,
                "GATPIBNTQA6TXTYBITC34LA75KUJN6MZSDR4AWUTYFBRTWC5JP2XXUQA",
            ),
            Address::from_str(
                &initial,
                "GA46KC7MUFTG7CK2LULHG62ECUOI3TEKOKR6YFUXFXI4EGQBWMVZCYMZ",
            ),
            Address::from_str(
                &initial,
                "GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF",
            ),
        ];
        let sc: std::vec::Vec<ScAddress> = addresses.iter().map(ScAddress::from).collect();
        let entries: std::vec::Vec<_> = addresses
            .iter()
            .map(|address| {
                let id = AccountId::try_from(address).unwrap();
                let key = LedgerKey::Account(LedgerKeyAccount {
                    account_id: id.clone(),
                });
                let entry = LedgerEntry {
                    last_modified_ledger_seq: 0,
                    data: LedgerEntryData::Account(AccountEntry {
                        account_id: id,
                        balance: 1_000_000_000,
                        seq_num: SequenceNumber(0),
                        num_sub_entries: 0,
                        inflation_dest: None,
                        flags: 0,
                        home_domain: Default::default(),
                        thresholds: Thresholds([1; 4]),
                        signers: Default::default(),
                        ext: AccountEntryExt::V0,
                    }),
                    ext: LedgerEntryExt::V0,
                };
                (Rc::new(key), Some((Rc::new(entry), None)))
            })
            .collect();
        let mut snapshot = initial.to_snapshot();
        snapshot.ledger.update_entries(entries.iter());
        let env = Env::from_snapshot(snapshot);
        env.mock_all_auths();
        let author = Address::try_from_val(&env, &sc[0]).unwrap();
        let attacker = Address::try_from_val(&env, &sc[1]).unwrap();
        let treasury = Address::try_from_val(&env, &sc[2]).unwrap();
        let token = env
            .deployer()
            .with_stellar_asset(Bytes::from_slice(&env, &[0, 0, 0, 0]))
            .deploy();
        assert!(token == Address::from_str(&env, TESTNET_NATIVE_SAC));
        (env, author, attacker, treasury, token)
    }

    #[contract]
    struct MockRecorder;
    #[contractimpl]
    impl MockRecorder {
        pub fn ticks(env: Env) -> Vec<PriceData> {
            let mut out = Vec::new(&env);
            for i in 0..144 {
                out.push_back(PriceData {
                    price: if i % 2 == 0 { 10000 } else { 10100 },
                    timestamp: 1000 + i,
                });
            }
            out
        }
    }
    // Test double only: production uses the Testnet native XLM SAC.
    #[contract]
    struct MockToken;
    #[contractimpl]
    impl MockToken {
        pub fn mint(env: Env, to: Address, amount: i128) {
            let balance: i128 = env.storage().persistent().get(&to).unwrap_or(0);
            env.storage().persistent().set(&to, &(balance + amount));
        }
        pub fn transfer(env: Env, from: Address, to: Address, amount: i128) {
            from.require_auth();
            let a: i128 = env.storage().persistent().get(&from).unwrap_or(0);
            let b: i128 = env.storage().persistent().get(&to).unwrap_or(0);
            assert!(amount >= 0 && a >= amount);
            env.storage().persistent().set(&from, &(a - amount));
            env.storage().persistent().set(&to, &(b + amount));
        }
        pub fn balance(env: Env, id: Address) -> i128 {
            env.storage().persistent().get(&id).unwrap_or(0)
        }
    }
    fn exercise(
        wasm: bool,
        self_refute: bool,
        expiry: bool,
        stress_window: u32,
        kind: u32,
        real_sac: bool,
    ) {
        let (env, author, attacker, treasury, token) = if real_sac {
            real_sac_fixture()
        } else {
            let env = Env::default();
            env.mock_all_auths();
            env.ledger().set_timestamp(1143);
            let network = env.crypto().sha256(&Bytes::from_slice(
                &env,
                b"Test SDF Network ; September 2015",
            ));
            env.ledger().set_network_id(network.to_array());
            let author = Address::generate(&env);
            let attacker = Address::generate(&env);
            let treasury = Address::generate(&env);
            let token = Address::from_str(&env, TESTNET_NATIVE_SAC);
            env.register_at(&token, MockToken, ());
            MockTokenClient::new(&env, &token).mint(&author, &MIN_STAKE);
            (env, author, attacker, treasury, token)
        };
        let recorder = env.register(MockRecorder, ());
        let core = if wasm {
            let bytes = std::fs::read(concat!(
                env!("CARGO_MANIFEST_DIR"),
                "/../../target/wasm32v1-none/release/perihelion_core_v2.wasm"
            ))
            .expect("build core Wasm first");
            env.register(bytes.as_slice(), (&recorder, &token, &treasury, 144_u32))
        } else {
            env.register(PerihelionCoreV2, (&recorder, &token, &treasury, 144_u32))
        };
        let client = PerihelionCoreV2Client::new(&env, &core);
        let mut rule_set = Vec::new(&env);
        let metric = |n| match kind {
            1 => Indicator::High(n),
            2 => Indicator::Low(n),
            _ => Indicator::Sma(n),
        };
        for _ in 0..3 {
            let n = if stress_window > 0 { stress_window } else { 20 };
            let cmp = || {
                Node::Compare(
                    Op::Ge,
                    metric(n),
                    if stress_window > 0 {
                        metric(n)
                    } else {
                        Indicator::Low(n)
                    },
                )
            };
            rule_set.push_back(Rule {
                postfix: vec![
                    &env,
                    cmp(),
                    cmp(),
                    Node::And,
                    cmp(),
                    Node::And,
                    Node::Compare(
                        Op::Lt,
                        metric(n),
                        if stress_window > 0 {
                            metric(n)
                        } else {
                            Indicator::Low(n)
                        },
                    ),
                    Node::And,
                ],
                target: 0,
            });
        }
        if stress_window > 0 {
            let n = stress_window;
            let cmp = || Node::Compare(Op::Ge, metric(n), metric(n));
            rule_set.push_back(Rule {
                postfix: vec![
                    &env,
                    cmp(),
                    cmp(),
                    Node::And,
                    cmp(),
                    Node::And,
                    cmp(),
                    Node::And,
                ],
                target: 5000,
            });
        } else {
            rule_set.push_back(Rule {
                postfix: vec![
                    &env,
                    Node::Compare(Op::Ge, Indicator::Price, Indicator::Constant(0)),
                ],
                target: 10000,
            });
        }
        let rules = Strategy {
            fee_bps: if stress_window > 0 { 200 } else { 0 },
            min_trade_bps: 0,
            cooldown_ticks: 0,
            rules: rule_set,
        };
        let params = Params {
            k: 3,
            path_len: 24,
            drift_bps: 200,
            limit_bps: 100,
        };
        env.ledger().set_timestamp(3000);
        assert!(client
            .try_commit_claim(&author, &rules, &params, &MIN_STAKE, &3600)
            .is_err());
        env.ledger().set_timestamp(1143);
        assert!(client
            .try_commit_claim(&author, &rules, &params, &(MIN_STAKE - 1), &3600)
            .is_err());
        let id = client.commit_claim(&author, &rules, &params, &MIN_STAKE, &3600);
        assert_eq!(client.outcome(&id), Some(OutcomeV2::Live));
        let base = if real_sac { 1_000_000_000 } else { MIN_STAKE };
        assert_eq!(
            token::Client::new(&env, &token).balance(&author),
            base - MIN_STAKE
        );
        if wasm && stress_window > 0 {
            let claim = client.claim_status(&id).unwrap();
            let mut seed = 0x12_34_56_78_u32;
            for _ in 0..30 {
                let mut path = Vec::new(&env);
                for _ in 0..12 {
                    seed = seed.wrapping_mul(1664525).wrapping_add(1013904223);
                    let step = (seed % 250 + 1) as i32;
                    path.push_back(-step);
                    path.push_back(step);
                }
                let native = run(&claim, &path);
                let wasm = client.preview(&id, &path);
                assert_eq!(wasm.max_drawdown_bps, native.max_drawdown_bps);
                assert_eq!(wasm.trace.len() as usize, native.trace.len());
                for (onchain, expected) in wasm.trace.iter().zip(native.trace.iter()) {
                    assert_eq!(
                        (
                            onchain.price,
                            onchain.equity,
                            onchain.position,
                            onchain.fees,
                            onchain.drawdown_bps
                        ),
                        (
                            expected.price,
                            expected.equity,
                            expected.position,
                            expected.fees,
                            expected.drawdown_bps
                        )
                    );
                }
            }
            std::println!("local native/Wasm equivalence: 30/30 traces matched (indicator={kind}, window={stress_window})");
        }
        if expiry {
            assert!(client.try_settle_expiry(&id).is_err());
            env.ledger().set_timestamp(1143 + 3600);
            client.settle_expiry(&id);
            assert_eq!(token::Client::new(&env, &token).balance(&author), base);
            assert!(client.claim_status(&id).unwrap().status == Status::Survived);
            assert_eq!(client.outcome(&id), Some(OutcomeV2::Survived));
            assert!(client.try_settle_expiry(&id).is_err());
            return;
        }
        let mut path = Vec::new(&env);
        for _ in 0..12 {
            path.push_back(if stress_window > 0 { -250 } else { -200 });
            path.push_back(if stress_window > 0 { 250 } else { 200 });
        }
        assert!(client
            .try_refute(&id, &attacker, &vec![&env, -301])
            .is_err());
        assert!(client
            .try_refute(&id, &attacker, &vec![&env, -200, -200])
            .is_err());
        let mut too_long = Vec::new(&env);
        for _ in 0..25 {
            too_long.push_back(0);
        }
        assert!(client.try_refute(&id, &attacker, &too_long).is_err());
        let replay = run(&client.claim_status(&id).unwrap(), &path);
        if stress_window > 0 {
            assert!(replay
                .trace
                .windows(2)
                .all(|pair| pair[1].fees > pair[0].fees));
        }
        let expected = replay.max_drawdown_bps;
        let winner = if self_refute { &author } else { &attacker };
        assert_eq!(client.refute(&id, winner, &path), expected);
        if wasm {
            std::println!(
                "window={stress_window} kind={kind} refute resources: {:#?}",
                env.cost_estimate().resources()
            );
        }
        assert_eq!(
            token::Client::new(&env, &token).balance(&attacker),
            if real_sac {
                base + if self_refute { 0 } else { 9_500_000 }
            } else if self_refute {
                0
            } else {
                9_500_000
            }
        );
        assert_eq!(
            token::Client::new(&env, &token).balance(&treasury),
            if real_sac {
                base + if self_refute { 0 } else { 500_000 }
            } else if self_refute {
                0
            } else {
                500_000
            }
        );
        assert_eq!(
            token::Client::new(&env, &token).balance(&author),
            if self_refute { base } else { base - MIN_STAKE }
        );
        assert!(client.try_refute(&id, &attacker, &path).is_err());
        assert!(
            client.claim_status(&id).unwrap().status
                == if self_refute {
                    Status::SelfRefuted
                } else {
                    Status::Refuted
                }
        );
        assert_eq!(
            client.outcome(&id),
            Some(if self_refute {
                OutcomeV2::SelfRefuted
            } else {
                OutcomeV2::Refuted(attacker.clone())
            })
        );
        let breaks = client.hall_of_breaks(&0, &50);
        assert_eq!(breaks.len(), if self_refute { 0 } else { 1 });
        if !self_refute {
            client.keep_alive(&id);
        }
    }
    #[test]
    fn stake_refutation_and_double_refutation() {
        exercise(false, false, false, 0, 0, false);
    }
    #[test]
    fn self_refutation_returns_stake() {
        exercise(false, true, false, 0, 0, false);
    }
    #[test]
    fn expiry_returns_stake_once() {
        exercise(false, false, true, 0, 0, false);
    }
    #[test]
    #[ignore = "build core Wasm first: stellar contract build --package perihelion-core-v2"]
    fn wasm_money_path_resources() {
        for kind in 0..3 {
            for window in [1, 20] {
                exercise(true, false, false, window, kind, true);
            }
        }
    }
    #[test]
    fn constructor_rejects_wrong_network_and_token() {
        let env = Env::default();
        let recorder = Address::generate(&env);
        let treasury = Address::generate(&env);
        let token = Address::from_str(&env, TESTNET_NATIVE_SAC);
        let failed = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| {
            env.register(PerihelionCoreV2, (&recorder, &token, &treasury, 144_u32))
        }));
        assert!(failed.is_err());
        let network = env.crypto().sha256(&Bytes::from_slice(
            &env,
            b"Test SDF Network ; September 2015",
        ));
        env.ledger().set_network_id(network.to_array());
        let wrong_token = Address::generate(&env);
        let failed = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| {
            env.register(
                PerihelionCoreV2,
                (&recorder, &wrong_token, &treasury, 144_u32),
            )
        }));
        assert!(failed.is_err());
    }
}
