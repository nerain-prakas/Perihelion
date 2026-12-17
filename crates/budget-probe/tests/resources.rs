use soroban_sdk::{Env, IntoVal, Symbol};

#[test]
#[ignore = "build Wasm first: stellar contract build"]
fn wasm_resource_measurement() {
    let env = Env::default();
    let wasm = std::fs::read(concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/../../target/wasm32v1-none/release/budget_probe.wasm"
    ))
    .expect("build benchmark Wasm first");
    let id = env.register(wasm.as_slice(), ());
    let _: u32 = env.invoke_contract(
        &id,
        &Symbol::new(&env, "measure"),
        (24_u32, 4_u32).into_val(&env),
    );
    println!(
        "wasm invocation resources: {:#?}",
        env.cost_estimate().resources()
    );
}
