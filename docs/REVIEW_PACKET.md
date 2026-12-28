# V2 bounty contracts: independent review packet

This packet describes the local V2 contracts for an independent human reviewer. It is not an audit or a security assessment. The existing frozen core is a separate contract and is outside this change.

## Threat model and assumptions

Consider unauthorized contributors, malformed or expired claims, repeated settlement and withdrawals, failing token transfers, misleading core outcomes, archival of persistent storage, and adversarial cross-contract behavior. The pool is initialized with a core and token, and checks the core reports version 2 and the same token. This compatibility check does not establish that the core is genuine or trustworthy. Users must independently verify the configured addresses and contract code. Correctness also depends on the core's outcomes, the token's transfer semantics, Soroban transaction rollback and authorization, the recorder's data, and network storage and resource rules.

## Intended invariants to review

- For a given pool, successful contributions increase both total and outstanding by the transferred amount; failed calls should leave balances and accounting unchanged.
- A refuted claim pays the recorded winner the entire outstanding bounty once. The core's base-stake split is separate; the pool takes no percentage and performs no division.
- A survived or self-refuted claim permits each contributor to recover its recorded amount once. The sum of payments and remaining outstanding should equal successful contributions. There should be no stranded funds; storage archival, restoration, token behavior and operational availability must be reviewed before relying on this property.
- No contribution should be accepted after expiry or an outcome, and no refund should succeed while the pool is open or payable.

## Entry points and authorization

The pool constructor checks the supplied core's version and token. `contribute` requires the contributor's authorization and a positive amount against a live, unexpired claim. `finalize` is permissionless and records the core outcome; for an expired live claim it calls core settlement. `claim_bounty` and `claim_refund` are permissionless triggers, but transfer only to the recorded winner or contributor, respectively. `pool_status` and `contribution` are reads; `keep_alive` is permissionless and extends existing records. Core `commit_claim` requires the author and `refute` requires the attacker; `settle_expiry`, reads and `keep_alive` are permissionless. Review the implementation and token authorization tree directly.

## Known limitations and review questions

- Pool and contribution records have separate persistent TTLs. `keep_alive` extends the pool and at most one specified contribution per call. A native SDK test emulates auto-restoration after one contribution expires while another remains live, then refunds both. Actual Testnet archival, restoration footprints, fees and operations remain unverified. Operators must account for restoration and ongoing storage costs. The code must not be described as proving funds cannot get stuck.
- Contributions and refunds are individually addressed; there is no contributor enumeration or batch operation. The native test exercises 100 contributors, not a protocol-wide maximum or resource bound.
- `claim_bounty` and `claim_refund` update state before the external transfer; `contribute` transfers before writing accounting. Native mock-token tests cover insufficient contributor funds and failed outbound transfers with rollback and retry. A native test rejects one token callback into `pool_status` during contribution without changing accounting or balances; other callbacks and network behavior remain unverified. Verify host call restrictions and transaction atomicity independently.
- The constructor rejects a core reporting the wrong token, but does not authenticate the core implementation. Read-only `core()` and `token()` getters expose its configuration; clients must verify the expected addresses and the core's claim independently. `pool_status` alone does not prove a claim exists. Test alternate wrong-core and malicious-contract scenarios independently.
- The pool does not divide amounts, so its full integer bounty has no split rounding. Core stake split rounding and dust require separate review and tests.
- Native tests use mocks except for one native V2 core integration. They do not establish deployed Wasm behavior, restoration, network fees, live Testnet outcomes, or production readiness.

## Commands

From the repository root: `cargo test -p perihelion-bounty-pool --lib` runs the native pool unit and native core integration tests; `cargo test --workspace` runs workspace tests. Wasm integration and resource commands and their results should be recorded separately with the actual toolchain and artifacts used. No deployment or transaction is authorized by this packet.
