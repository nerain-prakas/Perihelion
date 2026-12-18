# PerihelionCore ABI — Testnet candidate freeze

This interface is frozen for Phase 2. Tell the team before changing any public function, argument, return type or contract type. The generated TypeScript source is in [`bindings/perihelion-core`](../bindings/perihelion-core/). It was generated from the compiled Wasm with Stellar CLI 30.1.0; that CLI generator reports that it is deprecated in favor of the JavaScript SDK CLI.

The current candidate deployment is `CCFBOEFUI5AQTKJMZBY7K7WQXTKLTNBF2MPNIIJSAUOYS66PG3XGLLJ6`, using the existing real recorder `CCFLMKHYV7EVT7Q5FUCOHOTQQ4W6PZP37PZURQ54HYU6KA6SRPYGTS2S` and **short-window demo calibration W=13**. The recorder had a multi-hour keeper outage before this deployment, so the observed window contains a gap and must not be described as a continuous record. This candidate has not itself been used for the real-recorder payout; that payout used the preceding deployment documented in STATUS.md.

The constructor accepts `(recorder, token, treasury, window)`. It requires Testnet, the native XLM SAC `CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC`, and `2 <= window <= 288`. Claims require at least 1 XLM (10,000,000 stroops); calibration uses the latest `window` recorded ticks. The maximum warm-up is 20 ticks. Claims are limited to 24 path steps, four rules, four comparisons per rule and condition depth three. Duration is at most seven days.

| Function | Effect |
|---|---|
| `commit_claim(author, rules, params, stake, duration) -> u64` | Author authorizes escrow; validates and stores a claim. |
| `refute(id, attacker, path) -> u32` | Attacker authorizes; replays and atomically transfers the stake if drawdown exceeds the limit. Self-refutation returns the stake to the author. |
| `settle_expiry(id)` | Returns a live expired claim's stake to its author. |
| `claim_status(id) -> Option<Claim>` | Returns the complete stored claim or `None`. |
| `preview(id, path) -> Preview` | Read-only replay, including price, equity, position, cumulative fees and drawdown per tick. It does not decide or settle a claim. |
| `hall_of_breaks(start, limit) -> Vec<(u64, Claim)>` | Scans at most 50 claim IDs beginning at `start`, returning externally refuted claims. Advance `start` by the scanned ID range, not the number returned. |
| `keep_alive(id)` | Permissionlessly extends instance and persistent-entry TTL for a live or externally refuted claim. |

Rules use postfix `Node` lists (`Compare`, `And`, `Or`), with indicators and bounds defined by the generated TypeScript types. Paths contain signed step basis points. Errors currently trap rather than exposing stable typed error codes; callers must not infer an error reason from a generic trap.

Events: `ClaimCommitted`, `Refuted`, `SelfRefuted`, and `Survived`. The `Poked` event exists in the recorder source but **not** in the already-deployed real recorder; index that recorder's stored ticks through `ticks()` rather than expecting events. Active claim and retained refutation entries are extended when written and may be extended with `keep_alive`; continued storage availability still requires an operator to call it before expiry.

This candidate is experimental. The ABI freeze does not imply that randomized native/Testnet equivalence, security review or G4 has passed.
