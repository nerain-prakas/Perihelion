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
    pub fn core(env: Env) -> Address {
        env.storage().instance().get(&Key::Core).unwrap()
    }
    pub fn token(env: Env) -> Address {
        env.storage().instance().get(&Key::Token).unwrap()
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
    fn configured_addresses_are_readable() {
        let (env, core, pool, token, _, _) = fixture();
        let client = BountyPoolClient::new(&env, &pool);
        assert_eq!(client.core(), core);
        assert_eq!(client.token(), token);
    }

    #[test]
    fn unknown_claim_cannot_accept_funds_or_finalize() {
        let (env, _, pool, token, contributor, _) = fixture();
        let client = BountyPoolClient::new(&env, &pool);
        let asset = token::Client::new(&env, &token);
        assert!(client.try_contribute(&1, &contributor, &10).is_err());
        assert!(client.try_finalize(&1).is_err());
        assert!(client.try_claim_bounty(&1).is_err());
        assert!(client.try_claim_refund(&1, &contributor).is_err());
        assert!(client.try_keep_alive(&1, &None).is_err());
        assert_eq!(asset.balance(&contributor), 100);
        assert_eq!(asset.balance(&pool), 0);
        assert_eq!(client.contribution(&1, &contributor), 0);
        let status = client.pool_status(&1);
        assert_eq!(status.state, PoolState::Open);
        assert_eq!(status.total, 0);
        assert_eq!(status.outstanding, 0);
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

    #[test]
    #[should_panic]
    fn rejects_core_with_different_token() {
        let (env, core, _, _, _, _) = fixture();
        let other = env
            .register_stellar_asset_contract_v2(Address::generate(&env))
            .address();
        env.register(BountyPool, (&core, &other));
    }

    #[test]
    fn closed_claims_and_early_refunds_are_rejected() {
        let (env, core, pool, token, a, _) = fixture();
        let client = BountyPoolClient::new(&env, &pool);
        client.contribute(&0, &a, &7);
        assert!(client.try_claim_refund(&0, &a).is_err());
        let winner = Address::generate(&env);
        MockCoreClient::new(&env, &core).set_outcome(&OutcomeV2::Refuted(winner));
        assert!(client.try_contribute(&0, &a, &1).is_err());
        assert_eq!(client.contribution(&0, &a), 7);
        assert_eq!(token::Client::new(&env, &token).balance(&pool), 7);
    }

    #[test]
    fn keep_alive_extends_only_the_selected_contribution() {
        use soroban_sdk::testutils::storage::Persistent as _;
        let (env, _, pool, _, a, b) = fixture();
        let client = BountyPoolClient::new(&env, &pool);
        client.contribute(&0, &a, &10);
        client.contribute(&0, &b, &15);
        let initial_sequence = env.ledger().sequence();
        env.ledger().set_sequence_number(initial_sequence + 130_000);
        let ttls = || {
            env.as_contract(&pool, || {
                let storage = env.storage().persistent();
                (
                    storage.get_ttl(&Key::Pool(0)),
                    storage.get_ttl(&Key::Contribution(0, a.clone())),
                    storage.get_ttl(&Key::Contribution(0, b.clone())),
                )
            })
        };
        let before = ttls();
        assert!(before.0 < THRESHOLD && before.1 < THRESHOLD && before.2 < THRESHOLD);
        let unknown = Address::generate(&env);
        assert!(client.try_keep_alive(&0, &Some(unknown)).is_err());
        assert_eq!(ttls(), before);
        client.keep_alive(&0, &Some(a.clone()));
        let after = ttls();
        assert_eq!(after.0, EXTEND);
        assert_eq!(after.1, EXTEND);
        assert_eq!(after.2, before.2);
        assert_eq!(client.contribution(&0, &a), 10);
        assert_eq!(client.contribution(&0, &b), 15);
    }

    #[test]
    fn expired_contribution_is_restored_for_refund_in_native_host() {
        let (env, _, pool, token, a, b) = fixture();
        let client = BountyPoolClient::new(&env, &pool);
        client.contribute(&0, &a, &10);
        client.contribute(&0, &b, &15);
        env.ledger().set_timestamp(100);
        client.finalize(&0);
        let start = env.ledger().sequence();
        env.ledger().set_sequence_number(start + 130_000);
        client.keep_alive(&0, &Some(a.clone()));
        env.ledger().set_sequence_number(start + EXTEND + 1);

        // SDK 30 emulates automatic restoration of archived persistent entries.
        client.claim_refund(&0, &b);
        assert_eq!(token::Client::new(&env, &token).balance(&b), 100);
        assert_eq!(client.pool_status(&0).outstanding, 10);
        client.claim_refund(&0, &a);
        assert_eq!(token::Client::new(&env, &token).balance(&a), 100);
        assert_eq!(client.pool_status(&0).outstanding, 0);
        assert_eq!(token::Client::new(&env, &token).balance(&pool), 0);
        assert!(client.try_claim_refund(&0, &b).is_err());
    }

    #[test]
    fn many_contributors_refund_individually_without_dust() {
        let (env, _, _, _, _, _) = fixture();
        let admin = Address::generate(&env);
        // Use a separate asset with a known administrator in this scale test.
        let token2 = env
            .register_stellar_asset_contract_v2(admin.clone())
            .address();
        let core2 = env.register(MockCore, (&token2, &admin));
        let pool2 = env.register(BountyPool, (&core2, &token2));
        let client2 = BountyPoolClient::new(&env, &pool2);
        let asset2 = token::Client::new(&env, &token2);
        let mint = token::StellarAssetClient::new(&env, &token2);
        let mut contributors = std::vec::Vec::new();
        for _ in 0..100 {
            let address = Address::generate(&env);
            mint.mint(&address, &1);
            client2.contribute(&0, &address, &1);
            contributors.push(address);
        }
        assert_eq!(client2.pool_status(&0).outstanding, 100);
        env.ledger().set_timestamp(100);
        client2.finalize(&0);
        for address in contributors {
            client2.claim_refund(&0, &address);
            assert_eq!(asset2.balance(&address), 1);
        }
        assert_eq!(client2.pool_status(&0).outstanding, 0);
        assert_eq!(asset2.balance(&pool2), 0);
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
        pub fn set_fail(env: Env, fail: bool) {
            env.storage().instance().set(&0u32, &fail);
        }
        pub fn set_callback(env: Env, pool: Address) {
            env.storage().instance().set(&1u32, &pool);
        }
        pub fn clear_callback(env: Env) {
            env.storage().instance().remove(&1u32);
        }
        pub fn mint(env: Env, to: Address, amount: i128) {
            let balance: i128 = env.storage().persistent().get(&to).unwrap_or(0);
            env.storage().persistent().set(&to, &(balance + amount));
        }
        pub fn transfer(env: Env, from: Address, to: Address, amount: i128) {
            from.require_auth();
            if let Some(pool) = env.storage().instance().get::<_, Address>(&1u32) {
                BountyPoolClient::new(&env, &pool).pool_status(&0);
            }
            assert!(
                !env.storage()
                    .instance()
                    .get::<_, bool>(&0u32)
                    .unwrap_or(false),
                "transfer disabled"
            );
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
    fn token_callback_reentry_rejects_contribution_without_mutation() {
        let env = Env::default();
        env.mock_all_auths();
        env.ledger().set_timestamp(1);
        let token = env.register(IntegrationToken, ());
        let asset = IntegrationTokenClient::new(&env, &token);
        let contributor = Address::generate(&env);
        asset.mint(&contributor, &20);
        let core = env.register(MockCore, (&token, &contributor));
        let pool = env.register(BountyPool, (&core, &token));
        let client = BountyPoolClient::new(&env, &pool);
        asset.set_callback(&pool);
        assert!(client.try_contribute(&0, &contributor, &10).is_err());
        assert_eq!(asset.balance(&contributor), 20);
        assert_eq!(asset.balance(&pool), 0);
        assert_eq!(client.contribution(&0, &contributor), 0);
        assert_eq!(client.pool_status(&0).outstanding, 0);
        asset.clear_callback();
        client.contribute(&0, &contributor, &10);
        assert_eq!(asset.balance(&pool), 10);
        assert_eq!(client.contribution(&0, &contributor), 10);
    }

    #[test]
    fn failed_outbound_transfers_roll_back_and_can_be_retried() {
        let env = Env::default();
        env.mock_all_auths();
        env.ledger().set_timestamp(1);
        let token = env.register(IntegrationToken, ());
        let asset = IntegrationTokenClient::new(&env, &token);
        let author = Address::generate(&env);
        let contributor = Address::generate(&env);
        let winner = Address::generate(&env);
        asset.mint(&contributor, &60);
        let core = env.register(MockCore, (&token, &author));
        let core_client = MockCoreClient::new(&env, &core);
        let pool = env.register(BountyPool, (&core, &token));
        let client = BountyPoolClient::new(&env, &pool);
        client.contribute(&0, &contributor, &60);
        core_client.set_outcome(&OutcomeV2::Refuted(winner.clone()));
        client.finalize(&0);
        asset.set_fail(&true);
        assert!(client.try_claim_bounty(&0).is_err());
        assert_eq!(
            client.pool_status(&0).state,
            PoolState::Payable(winner.clone())
        );
        assert_eq!(client.pool_status(&0).outstanding, 60);
        assert_eq!(asset.balance(&pool), 60);
        assert_eq!(asset.balance(&winner), 0);
        asset.set_fail(&false);
        client.claim_bounty(&0);
        assert_eq!(asset.balance(&winner), 60);
        assert_eq!(client.pool_status(&0).outstanding, 0);

        let pool2 = env.register(BountyPool, (&core, &token));
        let client2 = BountyPoolClient::new(&env, &pool2);
        core_client.set_outcome(&OutcomeV2::Live);
        asset.mint(&contributor, &40);
        client2.contribute(&0, &contributor, &40);
        core_client.set_outcome(&OutcomeV2::SelfRefuted);
        client2.finalize(&0);
        asset.set_fail(&true);
        assert!(client2.try_claim_refund(&0, &contributor).is_err());
        assert_eq!(client2.contribution(&0, &contributor), 40);
        assert_eq!(client2.pool_status(&0).outstanding, 40);
        assert_eq!(asset.balance(&pool2), 40);
        asset.set_fail(&false);
        client2.claim_refund(&0, &contributor);
        assert_eq!(asset.balance(&contributor), 40);
        assert_eq!(client2.contribution(&0, &contributor), 0);
        assert_eq!(client2.pool_status(&0).outstanding, 0);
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
