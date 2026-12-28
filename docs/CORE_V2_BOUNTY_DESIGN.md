# Core V2 and bounty pool — design for review

**Status: local implementation under review.** Separate V2 core and bounty-pool crates implement part of this proposal; this document describes the intended design, not a guarantee that every item is implemented or verified. See [the review packet](REVIEW_PACKET.md) for implementation limitations and [the Testnet plan](V2_TESTNET_PLAN.md) for the unexecuted deployment sequence. The Phase 2 interface in [ABI.md](ABI.md) remains frozen. No V2 deployment or migration has been performed.

## Goal and boundary

Allow anyone to contribute XLM to a claim's separate bounty, pay the actual externally refuting attacker even when they call core directly, and otherwise return contributions to their respective contributors. The core's existing author stake and 5% refutation fee retain their current semantics; the bounty is additional, carries no fee, and is not added to the core stake. Contributors have no right to withdraw while a claim can still be refuted. The contract address plus claim ID identifies a claim; IDs from different deployments are never interchangeable.

The current core stores the path and status but not the attacker; the attacker is only in an event. A separate contract cannot use event history as contract-readable proof. Neither a caller-supplied winner nor that caller's signature proves who refuted. V2 must persist the authenticated winner as part of the atomic refutation transition.

## Proposed core V2

Prefer a **new contract address**, with an explicitly versioned ABI and new bindings, rather than an in-place upgrade. Retain the existing commit, preview, settlement, path validation, author stake payout and self-refutation behavior. Add a persistent outcome keyed by claim ID with this conceptual type:

```text
OutcomeV2 = Live | Refuted { winner: Address } | SelfRefuted | Survived
outcome(id: u64) -> Option<OutcomeV2>
```

`None` means unknown or unavailable, never survival. `Refuted` is written in the same transaction as successful replay, the existing stake transfers and claim state update, using the exact `attacker` whose authorization core verifies. An author refutation writes `SelfRefuted`, never `Refuted`. After expiry, `settle_expiry` writes `Survived`. Terminal outcomes are immutable. Atomic rollback must cover the outcome, claim, transfers and event if any operation fails. Events remain useful for indexing but do not authorize pool payouts. Existing `claim_status` may remain available with a V2 type; document and regenerate all V2 client types even if some method signatures are unchanged.

Core should expose a version identifier and an immutable token address, or otherwise make these verifiable in the V2 interface. The pool is configured for one explicitly approved V2 core address and its XLM SAC; it must not accept an arbitrary core address supplied by a caller. Core's existing `expires` and `author` remain readable in `claim_status`. Enforce the existing strict refutation boundary (`timestamp < expires`); settlement uses `timestamp >= expires`.

## Pool interface and accounting

One pool is bound at construction to one V2 core and the same XLM SAC. Suggested entry points:

```text
contribute(id, contributor, amount)
finalize(id)
claim_bounty(id)
claim_refund(id, contributor)
pool_status(id) -> pool state and totals
keep_alive(id, contributor?)
```

Names and types are subject to ABI review. `contribute` requires `contributor.require_auth()`, a positive amount and checked arithmetic; it verifies the core claim exists, is Live and is strictly before expiry. It transfers tokens from that contributor to the pool and adds the amount to both their per-claim balance and the claim total atomically. Multiple contributions aggregate per contributor. There is no iteration over contributors. Caller-provided addresses are never evidence of a winner. Contributions and refutations racing in different transactions are ordered by ledger execution: a contribution succeeds only if its own checks see a live, unexpired claim.

Anyone may call `finalize` after a terminal outcome. It reads V2 directly and snapshots exactly one immutable pool result: `Payable(winner, total)` for `Refuted`, or `Refundable` for `SelfRefuted` or `Survived`. For an expired Live claim it may call `settle_expiry` first, then re-read and require `Survived`; failure rolls back and cannot create a refund state. Unknown, missing, unavailable or still-live core data cannot be treated as a refund or a win. Finalization is idempotent, makes no transfers and freezes further contributions. There is no caller-selected recipient, manual override, indexer attestation or sweep of unclaimed funds.

After `Payable`, anyone may trigger `claim_bounty`, but the sole recipient is the persisted winner. Transfer the entire frozen pool total once; mark it paid before the external token transfer, relying on transaction rollback on failure. After `Refundable`, anyone may trigger `claim_refund(id, contributor)` and the recipient is always that recorded contributor; zero their balance before transferring their exact contribution. A contributor need not sign to receive their own refund. Repeated calls must not pay twice. Refunds and payout are mutually exclusive, use checked arithmetic, and preserve the invariant that outstanding liabilities never exceed the pool's token balance. Unsolicited token transfers are not counted as contributions; handling surplus is an open governance question, not an implicit administrative withdrawal right.

## Storage, migration and availability

V2 creates new claim and outcome records from genesis at its new address. Existing V1 claims and escrow stay in V1 and resolve under its existing rules; V2 never infers historical winners from events or copies an unverified winner. No automatic transfer, replay, or conversion of old stakes is proposed. Users may create a new V2 claim using a new authorized stake; it is a new claim with fresh calibration and expiry. The UI must identify contract version and address and keep V1 settlement available. The V2 pool accepts only V2 claims.

The outcome and pool liabilities must remain accessible until all corresponding obligations are paid. Use persistent storage and permissionless TTL extension for the V2 instance, claim/outcome, pool instance, pool claim record and each outstanding contributor record. Provide operational monitoring and restoration procedures for archived persistent entries, including transaction footprints and payer costs; verify actual network TTL and restoration behavior on the target network before implementation. A `None` response, failed read, archived or inaccessible entry is not proof of any outcome. Funds may remain locked until required entries are restored; do not silently refund or redirect them. A keeper is an availability aid, not a trusted payout authority. Specify who funds maintenance and how dormant liabilities remain recoverable before launch.

## Risks and review decisions

- A core winner record is only as trustworthy as the deployed V2 code and its configuration. Review the deployed Wasm hash, address, network, token and any upgrade authority; prefer immutable deployments or explicitly governed upgrades with user-visible terms.
- An author can self-refute or use another address; the latter is an external refutation under current identity semantics and receives the bounty. This is an economic property, not something address checks can prevent.
- A public winning path can be copied and submitted first. The first successful authorized refutation receives both the core reward and the bounty. Commit-reveal or solver identity protection is outside this proposal and requires separate design.
- Permissionless contributions can create many storage records and ongoing TTL costs. Bound and price storage through network fees, evaluate a minimum contribution and operational limits, and do not impose a cap that silently strands funds. Decide exact limits before implementation.
- Contract-to-contract authorization, token transfer behavior, invocation rollback, reentrancy assumptions, archived storage restoration and resource limits must be validated against the target Soroban environment. Do not assume a contract can inspect transaction history or prove event contents.
- Core expiry settlement may fail while its storage or token is unavailable; refunds remain pending until successful settlement and readable outcome. There is no timeout-based escape hatch in this proposal because it could refund a valid winner's bounty.

## Verification and deployment gates

1. Unit and integration tests: correct winner persistence for direct and mediated refutes; author self-refutation; survival at exact expiry boundary; invalid paths and unauthorized attackers; immutable terminal outcomes; atomic rollback when transfers or storage operations fail.
2. Pool tests: multiple and repeated contributions, token and caller authorization, pre-expiry race ordering, arbitrary caller finalization, payout only to persisted winner, exact contributor refunds, duplicate/reentrant attempts, no cross-claim or cross-core leakage, zero/overflow amounts, token failure rollback, and conservation of liabilities. Test unknown, missing and restored core and pool storage, including TTL maintenance and inability to turn unavailable state into a refund.
3. Build V2 Wasm and generated bindings; run cross-contract Wasm integration tests and budget tests at realistic maximum contributor and claim sizes. Independently review the state machine, authentication, storage lifecycle and deployed bytecode. Confirm UI behavior and V1/V2 separation.
4. After design and implementation approval, deploy isolated Testnet instances with recorded configuration and Wasm hashes; exercise contribution, direct external refutation and bounty payout, self-refutation refunds, expiry settlement refunds, and restoration/maintenance. Record transaction evidence and monitor unresolved liabilities. Do not claim success from simulations alone.
5. Review Testnet results, outstanding risks, keeper funding and rollback/incident procedures before any further deployment. Deployment, frontend cutover, and any mainnet use each require explicit authorization. V1 remains independently settleable throughout; no upgrade or migration of V1 funds is implied.
