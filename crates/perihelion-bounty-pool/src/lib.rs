#![no_std]
use perihelion_core_v2::{Claim, OutcomeV2, Status};
use soroban_sdk::{contract, contractclient, contractimpl, contracttype, token, Address, Env};

const THRESHOLD: u32 = 120960;
const EXTEND: u32 = 241920;

#[contractclient(name = "CoreClient")]
pub trait Core {
    fn version(env: Env) -> u32;
    fn token(env: Env) -> Address;
    fn claim_status(env: Env, id: u64) -> Option<Claim>;
    fn outcome(env: Env, id: u64) -> Option<OutcomeV2>;
    fn settle_expiry(env: Env, id: u64);
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub enum PoolState {
    Open,
    Payable(Address),
    Paid(Address),
    Refundable,
}
#[contracttype]
#[derive(Clone, Debug)]
pub struct PoolStatus {
    pub state: PoolState,
    pub total: i128,
    pub outstanding: i128,
}
#[contracttype]
enum Key {
    Core,
    Token,
    Pool(u64),
    Contribution(u64, Address),
}

fn instance(env: &Env) {
    env.storage().instance().extend_ttl(THRESHOLD, EXTEND);
}
fn load(env: &Env, id: u64) -> PoolStatus {
    env.storage()
        .persistent()
        .get(&Key::Pool(id))
        .unwrap_or(PoolStatus {
            state: PoolState::Open,
            total: 0,
            outstanding: 0,
        })
}
fn save(env: &Env, id: u64, state: &PoolStatus) {
    let key = Key::Pool(id);
    env.storage().persistent().set(&key, state);
    env.storage()
        .persistent()
        .extend_ttl(&key, THRESHOLD, EXTEND);
    instance(env);
}
#[contract]
pub struct BountyPool;
#[contractimpl]
impl BountyPool {
    pub fn __constructor(env: Env, core: Address, token: Address) {
        let client = CoreClient::new(&env, &core);
        assert!(
            client.version() == 2 && client.token() == token,
            "incompatible core"
        );
        env.storage().instance().set(&Key::Core, &core);
        env.storage().instance().set(&Key::Token, &token);
        instance(&env);
    }
    pub fn contribute(env: Env, id: u64, contributor: Address, amount: i128) {
        contributor.require_auth();
        assert!(amount > 0);
        let core: Address = env.storage().instance().get(&Key::Core).unwrap();
        let client = CoreClient::new(&env, &core);
        let claim = client.claim_status(&id).expect("unknown claim");
        assert!(claim.status == Status::Live && env.ledger().timestamp() < claim.expires);
        assert!(client.outcome(&id) == Some(OutcomeV2::Live));
        let mut pool = load(&env, id);
        assert!(pool.state == PoolState::Open);
        let key = Key::Contribution(id, contributor.clone());
        let balance: i128 = env.storage().persistent().get(&key).unwrap_or(0);
        let balance = balance.checked_add(amount).unwrap();
        pool.total = pool.total.checked_add(amount).unwrap();
        pool.outstanding = pool.outstanding.checked_add(amount).unwrap();
        let token: Address = env.storage().instance().get(&Key::Token).unwrap();
        token::Client::new(&env, &token).transfer(
            &contributor,
            &env.current_contract_address(),
            &amount,
        );
        env.storage().persistent().set(&key, &balance);
        env.storage()
            .persistent()
            .extend_ttl(&key, THRESHOLD, EXTEND);
        save(&env, id, &pool);
    }
    pub fn finalize(env: Env, id: u64) {
        let mut pool = load(&env, id);
        if pool.state != PoolState::Open {
            return;
        }
        let core: Address = env.storage().instance().get(&Key::Core).unwrap();
        let client = CoreClient::new(&env, &core);
        let mut outcome = client.outcome(&id).expect("unknown outcome");
        if outcome == OutcomeV2::Live {
            let claim = client.claim_status(&id).expect("unknown claim");
            assert!(claim.status == Status::Live && env.ledger().timestamp() >= claim.expires);
            client.settle_expiry(&id);
            outcome = client.outcome(&id).expect("missing outcome");
            assert!(outcome == OutcomeV2::Survived);
        }
        pool.state = match outcome {
            OutcomeV2::Refuted(winner) => PoolState::Payable(winner),
            OutcomeV2::SelfRefuted | OutcomeV2::Survived => PoolState::Refundable,
            OutcomeV2::Live => panic!("claim remains live"),
        };
        save(&env, id, &pool);
    }
    pub fn claim_bounty(env: Env, id: u64) {
        let mut pool = load(&env, id);
        let winner = match pool.state {
            PoolState::Payable(ref winner) => winner.clone(),
            _ => panic!("not payable"),
        };
        let amount = pool.outstanding;
        pool.outstanding = 0;
        pool.state = PoolState::Paid(winner.clone());
        save(&env, id, &pool);
        if amount > 0 {
            let token: Address = env.storage().instance().get(&Key::Token).unwrap();
            token::Client::new(&env, &token).transfer(
                &env.current_contract_address(),
                &winner,
                &amount,
            );
        }
    }
    pub fn claim_refund(env: Env, id: u64, contributor: Address) {
        let mut pool = load(&env, id);
        assert!(pool.state == PoolState::Refundable);
        let key = Key::Contribution(id, contributor.clone());
        let amount: i128 = env.storage().persistent().get(&key).unwrap_or(0);
        assert!(amount > 0, "no refund");
        pool.outstanding = pool.outstanding.checked_sub(amount).unwrap();
        env.storage().persistent().remove(&key);
        save(&env, id, &pool);
        let token: Address = env.storage().instance().get(&Key::Token).unwrap();
        token::Client::new(&env, &token).transfer(
            &env.current_contract_address(),
            &contributor,
            &amount,
        );
    }
    pub fn pool_status(env: Env, id: u64) -> PoolStatus {
        load(&env, id)
    }
    pub fn contribution(env: Env, id: u64, contributor: Address) -> i128 {
        env.storage()
            .persistent()
            .get(&Key::Contribution(id, contributor))
            .unwrap_or(0)
    }
    pub fn keep_alive(env: Env, id: u64, contributor: Option<Address>) {
        let key = Key::Pool(id);
        assert!(env.storage().persistent().has(&key), "unknown pool");
        env.storage()
            .persistent()
            .extend_ttl(&key, THRESHOLD, EXTEND);
        if let Some(address) = contributor {
            let key = Key::Contribution(id, address);
            assert!(env.storage().persistent().has(&key), "unknown contribution");
            env.storage()
                .persistent()
                .extend_ttl(&key, THRESHOLD, EXTEND);
        }
        instance(&env);
    }
}

#[cfg(test)]
mod tests {
    extern crate std;
    use super::*;
    use perihelion_core_v2::{
        Indicator, Node, Op, Params, PerihelionCoreV2, PerihelionCoreV2Client, PriceData, Rule,
        Strategy,
    };
    use soroban_sdk::{
        contract, contractimpl,
        testutils::{Address as _, Ledger},
        vec, Bytes, Vec,
    };

    #[contract]
    struct MockCore;
    #[contractimpl]
    impl MockCore {
        pub fn __constructor(env: Env, token: Address, author: Address) {
            env.storage().instance().set(&0u32, &token);
            env.storage().instance().set(&1u32, &author);
            env.storage().instance().set(&2u32, &OutcomeV2::Live);
        }
        pub fn version(_: Env) -> u32 {
            2
        }
        pub fn token(env: Env) -> Address {
            env.storage().instance().get(&0u32).unwrap()
        }
        pub fn outcome(env: Env, id: u64) -> Option<OutcomeV2> {
            if id == 0 {
                env.storage().instance().get(&2u32)
            } else {
                None
            }
        }
        pub fn set_outcome(env: Env, outcome: OutcomeV2) {
            env.storage().instance().set(&2u32, &outcome);
        }
        pub fn claim_status(env: Env, id: u64) -> Option<Claim> {
            if id != 0 {
                return None;
            }
            Some(Claim {
                author: env.storage().instance().get(&1u32).unwrap(),
                strategy: Strategy {
                    fee_bps: 0,
                    min_trade_bps: 0,
                    cooldown_ticks: 0,
                    rules: Vec::new(&env),
                },
                params: Params {
                    k: 1,
                    path_len: 8,
                    drift_bps: 0,
                    limit_bps: 100,
                },
                warmup: Vec::new(&env),
                step_cap: 0,
                stake: 0,
                expires: 100,
                status: Status::Live,
                path: Vec::new(&env),
            })
        }
        pub fn settle_expiry(env: Env, _id: u64) {
            assert!(env.ledger().timestamp() >= 100);
            env.storage().instance().set(&2u32, &OutcomeV2::Survived);
        }
    }
    fn fixture() -> (Env, Address, Address, Address, Address, Address) {
        let env = Env::default();
        env.mock_all_auths();
        env.ledger().set_timestamp(1);
        let admin = Address::generate(&env);
        let a = Address::generate(&env);
        let b = Address::generate(&env);
        let token = env
            .register_stellar_asset_contract_v2(admin.clone())
            .address();
        token::StellarAssetClient::new(&env, &token).mint(&a, &100);
        token::StellarAssetClient::new(&env, &token).mint(&b, &100);
        let core = env.register(MockCore, (&token, &admin));
        let pool = env.register(BountyPool, (&core, &token));
        (env, core, pool, token, a, b)
    }
    #[test]
    fn winner_gets_aggregated_pool_once() {
        let (env, core, pool, token, a, b) = fixture();
        let winner = Address::generate(&env);
        let client = BountyPoolClient::new(&env, &pool);
        client.contribute(&0, &a, &20);
        client.contribute(&0, &a, &10);
        client.contribute(&0, &b, &15);
        assert!(client.try_finalize(&0).is_err());
        MockCoreClient::new(&env, &core).set_outcome(&OutcomeV2::Refuted(winner.clone()));
        client.finalize(&0);
        client.finalize(&0);
        client.claim_bounty(&0);
        assert_eq!(token::Client::new(&env, &token).balance(&winner), 45);
        assert_eq!(client.pool_status(&0).outstanding, 0);
        assert!(client.try_claim_bounty(&0).is_err());
        assert!(client.try_claim_refund(&0, &a).is_err());
    }
    #[test]
    fn expiry_refunds_contributors_once() {
        let (env, _, pool, token, a, b) = fixture();
        let client = BountyPoolClient::new(&env, &pool);
        client.contribute(&0, &a, &20);
        client.contribute(&0, &b, &15);
        env.ledger().set_timestamp(100);
        assert!(client.try_contribute(&0, &a, &1).is_err());
        client.finalize(&0);
        client.claim_refund(&0, &a);
        client.claim_refund(&0, &b);
        assert_eq!(token::Client::new(&env, &token).balance(&a), 100);
        assert_eq!(token::Client::new(&env, &token).balance(&b), 100);
        assert_eq!(client.pool_status(&0).outstanding, 0);
        assert!(client.try_claim_refund(&0, &a).is_err());
        assert!(client.try_claim_bounty(&0).is_err());
        assert!(client.try_finalize(&1).is_err());
    }

    #[test]
    fn invalid_contributions_leave_balances_unchanged() {
        let (env, _, pool, token, a, _) = fixture();
        let client = BountyPoolClient::new(&env, &pool);
        let asset = token::Client::new(&env, &token);
        assert!(client.try_contribute(&0, &a, &0).is_err());
        assert!(client.try_contribute(&0, &a, &-1).is_err());
        assert!(client.try_contribute(&1, &a, &10).is_err());
        assert!(client.try_contribute(&0, &a, &101).is_err());
        assert_eq!(asset.balance(&a), 100);
        assert_eq!(asset.balance(&pool), 0);
        assert_eq!(client.pool_status(&0).outstanding, 0);
    }

    #[test]
    fn contribution_requires_contributor_authorization() {
        let (env, _, pool, token, contributor, _) = fixture();
        env.set_auths(&[]);
        let client = BountyPoolClient::new(&env, &pool);
        assert!(client.try_contribute(&0, &contributor, &10).is_err());
        assert_eq!(token::Client::new(&env, &token).balance(&contributor), 100);
        assert_eq!(client.pool_status(&0).outstanding, 0);
    }

    #[test]
    fn self_refutation_returns_contribution() {
        let (env, core, pool, token, a, _) = fixture();
        let client = BountyPoolClient::new(&env, &pool);
        client.contribute(&0, &a, &35);
        MockCoreClient::new(&env, &core).set_outcome(&OutcomeV2::SelfRefuted);
        client.finalize(&0);
        assert!(client.try_claim_bounty(&0).is_err());
        client.claim_refund(&0, &a);
        assert_eq!(token::Client::new(&env, &token).balance(&a), 100);
        assert_eq!(client.pool_status(&0).outstanding, 0);
    }

    #[contract]
    struct IntegrationRecorder;
    #[contractimpl]
    impl IntegrationRecorder {
        pub fn ticks(env: Env) -> Vec<PriceData> {
            let mut ticks = Vec::new(&env);
            for i in 0..144 {
                ticks.push_back(PriceData {
                    price: if i % 2 == 0 { 10000 } else { 10100 },
                    timestamp: 1000 + i,
                });
            }
            ticks
        }
    }

    #[contract]
    struct IntegrationToken;
    #[contractimpl]
    impl IntegrationToken {
        pub fn mint(env: Env, to: Address, amount: i128) {
            let balance: i128 = env.storage().persistent().get(&to).unwrap_or(0);
            env.storage().persistent().set(&to, &(balance + amount));
        }
        pub fn transfer(env: Env, from: Address, to: Address, amount: i128) {
            from.require_auth();
            let from_balance: i128 = env.storage().persistent().get(&from).unwrap_or(0);
            let to_balance: i128 = env.storage().persistent().get(&to).unwrap_or(0);
            assert!(amount >= 0 && from_balance >= amount);
            env.storage()
                .persistent()
                .set(&from, &(from_balance - amount));
            env.storage().persistent().set(&to, &(to_balance + amount));
        }
        pub fn balance(env: Env, id: Address) -> i128 {
            env.storage().persistent().get(&id).unwrap_or(0)
        }
    }

    #[test]
    fn real_core_direct_refutation_pays_recorded_winner() {
        use soroban_sdk::testutils::Address as _;
        let env = Env::default();
        env.mock_all_auths();
        env.ledger().set_timestamp(1143);
        let network = env.crypto().sha256(&Bytes::from_slice(
            &env,
            b"Test SDF Network ; September 2015",
        ));
        env.ledger().set_network_id(network.to_array());
        let token = Address::from_string(&soroban_sdk::String::from_str(
            &env,
            "CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC",
        ));
        env.register_at(&token, IntegrationToken, ());
        let author = Address::generate(&env);
        let contributor = Address::generate(&env);
        let winner = Address::generate(&env);
        let treasury = Address::generate(&env);
        let asset = IntegrationTokenClient::new(&env, &token);
        asset.mint(&author, &10_000_000);
        asset.mint(&contributor, &50);
        let recorder = env.register(IntegrationRecorder, ());
        let core = env.register(PerihelionCoreV2, (&recorder, &token, &treasury, 144_u32));
        let core_client = PerihelionCoreV2Client::new(&env, &core);
        let strategy = Strategy {
            fee_bps: 0,
            min_trade_bps: 0,
            cooldown_ticks: 0,
            rules: vec![
                &env,
                Rule {
                    postfix: vec![
                        &env,
                        Node::Compare(Op::Ge, Indicator::Price, Indicator::Constant(0)),
                    ],
                    target: 10000,
                },
            ],
        };
        let params = Params {
            k: 3,
            path_len: 24,
            drift_bps: 200,
            limit_bps: 100,
        };
        let id = core_client.commit_claim(&author, &strategy, &params, &10_000_000, &3600);
        let pool = env.register(BountyPool, (&core, &token));
        let client = BountyPoolClient::new(&env, &pool);
        client.contribute(&id, &contributor, &50);
        let cap = core_client.claim_status(&id).unwrap().step_cap;
        let path = vec![&env, -(cap as i32), cap as i32, 0, 0, 0, 0, 0, 0];
        core_client.refute(&id, &winner, &path);
        assert_eq!(
            core_client.outcome(&id),
            Some(OutcomeV2::Refuted(winner.clone()))
        );
        client.finalize(&id);
        client.claim_bounty(&id);
        assert_eq!(asset.balance(&winner), 9_500_050);
        assert_eq!(asset.balance(&treasury), 500_000);
        assert_eq!(asset.balance(&pool), 0);
        assert!(client.try_claim_bounty(&id).is_err());
    }
}
