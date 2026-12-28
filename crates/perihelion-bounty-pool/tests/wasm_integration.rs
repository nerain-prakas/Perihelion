use perihelion_bounty_pool::BountyPoolClient;
use perihelion_core_v2::{
    Indicator, Node, Op, OutcomeV2, Params, PerihelionCoreV2Client, PriceData, Rule, Strategy,
};
use soroban_sdk::{contract, contractimpl, testutils::Ledger, vec, Address, Bytes, Env, Vec};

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
#[ignore = "build V2 core and bounty pool Wasm separately first"]
fn wasm_core_and_pool_money_paths() {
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
    let core_wasm = std::fs::read(concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/../../target/wasm32v1-none/release/perihelion_core_v2.wasm"
    ))
    .expect("build V2 core Wasm first");
    let core = env.register(
        core_wasm.as_slice(),
        (&recorder, &token, &treasury, 144_u32),
    );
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
    let pool_wasm = std::fs::read(concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/../../target/wasm32v1-none/release/perihelion_bounty_pool.wasm"
    ))
    .expect("build pool Wasm first");
    let pool = env.register(pool_wasm.as_slice(), (&core, &token));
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

    // A second claim expires without a refutation; pool finalization settles it.
    asset.mint(&author, &10_000_000);
    asset.mint(&contributor, &75);
    let survived = core_client.commit_claim(&author, &strategy, &params, &10_000_000, &3600);
    client.contribute(&survived, &contributor, &75);
    env.ledger().set_timestamp(1143 + 3600);
    client.finalize(&survived);
    assert_eq!(core_client.outcome(&survived), Some(OutcomeV2::Survived));
    client.claim_refund(&survived, &contributor);
    assert_eq!(asset.balance(&contributor), 75);
    assert_eq!(asset.balance(&pool), 0);
    assert_eq!(client.pool_status(&survived).outstanding, 0);
    assert!(client.try_claim_refund(&survived, &contributor).is_err());
}
