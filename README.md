# Perihelion — Calibrated Claims

> **Don't backtest. Cross-examine.**
> A staked, machine-checkable *survival claim* for financial strategies on Stellar. Anyone can refute it with a counterexample, and a Soroban contract replays the attack, judges it and pays out in one atomic transaction.

> **Why "Perihelion"?** The point where an orbit comes closest to the sun, and so is under the most stress. Every strategy here is tested at its closest approach to failure.

![Network](https://img.shields.io/badge/network-Stellar%20Testnet-blue)
![Contracts](https://img.shields.io/badge/contracts-Soroban%20(Rust)-orange)
![Status](https://img.shields.io/badge/status-in%20development-yellow)
![License](https://img.shields.io/badge/license-MIT-green)

> **Status honesty note.** This README describes the intended design and the hackathon scope. Items are marked `[ ]` (planned) or `[x]` (done). Update the checkboxes as you build. Anything in **"Assumptions to verify"** has not been confirmed on Testnet.

> **Current implementation:** The W=144 Testnet deployment has completed browser-signed claim creation, separate-account refutation and payout, and expiry settlement using Varial. The browser also ran the structured challenger, random baseline and cloud attacker on a live claim; see [docs/G4_CHECKLIST.md](docs/G4_CHECKLIST.md) and [docs/STATUS.md](docs/STATUS.md). The Cloudflare-scheduled keeper, rolling history and alert emails have been observed working. Free hosting and model providers can be unavailable; this is not a production-readiness or uptime guarantee.
>
> **Experimental V2:** A separate V2 core and bounty pool are deployed on Testnet. One V2 claim, contribution, refutation and bounty payout were verified on-chain; the contributor and challenger were the same Testnet account. Live refund and independent security review remain outstanding. Experimental pool controls use separate V2 claim IDs; website claim creation still uses the original core. See [status and transaction evidence](docs/STATUS.md) and the [Testnet plan](docs/V2_TESTNET_PLAN.md).
>
> **Testnet only. Not financial advice.** A surviving claim means "survived under a declared stress envelope", never "safe".

---

## Table of contents

1. [The problem](#1-the-problem)
2. [The solution in one minute](#2-the-solution-in-one-minute)
3. [The core innovation](#3-the-core-innovation)
4. [Worked example](#4-worked-example)
5. [How it works](#5-how-it-works)
6. [The Perihelion rule language (v0)](#6-the-perihelion-rule-language-v0)
7. [Deterministic replay semantics](#7-deterministic-replay-semantics)
8. [Claim parameters and defaults](#8-claim-parameters-and-defaults)
9. [Smart contract interface](#9-smart-contract-interface)
10. [System architecture](#10-system-architecture)
11. [AI agents](#11-ai-agents)
12. [Why Stellar](#12-why-stellar)
13. [Website pages](#13-website-pages)
14. [Security model and threat analysis](#14-security-model-and-threat-analysis)
15. [Known limitations](#15-known-limitations)
16. [Related work and novelty](#16-related-work-and-novelty)
17. [Repository structure](#17-repository-structure)
18. [Getting started](#18-getting-started)
19. [Configuration](#19-configuration)
20. [Testing strategy](#20-testing-strategy)
21. [Evaluation: do the AI agents help?](#21-evaluation-do-the-ai-agents-help)
22. [Three-minute demo script](#22-three-minute-demo-script)
23. [Scope: MVP, stretch, vision](#23-scope-mvp-stretch-vision)
24. [Roadmap](#24-roadmap)
25. [Market and business model](#25-market-and-business-model)
26. [Hackathon judging map](#26-hackathon-judging-map)
27. [Assumptions to verify](#27-assumptions-to-verify)
28. [FAQ](#28-faq)
29. [Team, license and links](#29-team-license-and-links)

---

## 1. The problem

Anyone who publishes a financial strategy on-chain, whether a vault curator, a DeFi protocol designer, a rebalancing bot author or an AI agent, makes risk claims such as "max drawdown stays under 5%". Today those claims have three problems:

- **They are unverifiable.** A claim lives in a blog post or a dashboard.
- **Backtests are gameable.** A backtest is always in-sample for whoever chose the data, so it can be tuned until it looks good.
- **There is no accountability.** If the claim is wrong, nothing happens to the author.

Existing stress-testing services (agent-based simulation firms and academic simulators) run off-chain, are paid or closed, and publish reports. Nobody can independently re-run them or profit from breaking a bad claim.

## 2. The solution in one minute

1. An author commits a strategy, a stress **envelope**, a **loss limit** and a **stake**.
2. The contract **calibrates the envelope to real recorded oracle data**, so "is this attack realistic?" is an on-chain check, not an argument.
3. Attackers (humans or AI agents) search for a **counterexample path** inside the envelope.
4. A submitted path is **replayed by the contract**. If the loss limit is broken, the attacker is paid from the stake **in the same transaction**.
5. If nobody can break the claim before it expires, the strategy earns a public **survival record**, shown with a deterministic **Claim Strength** score.

Finding a counterexample is hard. Checking one is cheap. That asymmetry is what makes an on-chain judge possible.

## 3. The core innovation

> **Reality-calibrated, staked survival claims that anyone can refute by counterexample, judged by contract replay.**

What is new in combination (see [Related work](#16-related-work-and-novelty) for honest limits on novelty):

| Element | What it does | Why it matters |
|---|---|---|
| **Oracle-calibrated envelope** | The contract measures the worst recorded tick-to-tick move `m` from its own stored oracle ticks. Attackers may use steps up to `k × m`. | Removes the "unrealistic attack" dispute. Authors cannot write a flattering envelope. |
| **Counterexample market** | Attackers are paid when a replayed path breaks the limit. | Turns every claim into a permissionless bug bounty on risk. |
| **On-chain replay judge** | The same deterministic engine runs in the contract. | No human judge and no withheld payouts. |
| **Claim Strength score** | A deterministic score rewards tight, long, stressful claims. | A claim of "loss under 99%" cannot look impressive. |
| **Forward record** | Live oracle ticks are recorded on-chain, and the strategy is paper-traded forward. | An out-of-sample record nobody can tune to the past. |
| **Composable gate** | `claim_status` can be read by other contracts and agents. | A vault or agent can refuse to route funds to a refuted or unstaked strategy. |

## 4. Worked example

*Numbers are illustrative.*

- **Strategy:** a momentum rule on XLM/USD with a 0.30% fee per trade.
- **Calibration at commit:** the largest recorded tick move in the last 288 ticks is `m = 120 bps` (1.2%).
- **Author chooses:** `k = 3` (steps up to 360 bps), `path_len = 48` ticks, `drift = ±200 bps` (a sideways market), `limit = 400 bps` max drawdown.
- **Claim:** "max drawdown stays under 4% for any path in this envelope." The Claim Strength is `3 × 48 / 4 = 36`.
- **Attack:** an agent finds an alternating whipsaw around the signal threshold. The strategy flips every tick and bleeds about 14% in fees. The contract replays it, confirms 14% > 4%, and pays the attacker.
- **Patch:** the defender adds a 6-tick cooldown between trades. Attackers search again and fail. The claim now carries a survival record.

The break is a real insight: *your strategy bleeds fees in a sideways market.*

## 5. How it works

To try the current Testnet flow, open the [website guide](https://perihelion-two.vercel.app/docs), then:

1. In the Strategy arena, choose or write a strategy and run a wallet-free simulation.
2. Connect a funded Stellar Testnet wallet, review the claim preview and network fee, and approve the claim in your wallet.
3. Open Testnet claims, load the claim ID and run a challenger or the showdown. These are simulations; submitting a valid refutation requires a separate wallet approval.
4. If the claim expires without a successful refutation, sign a settlement transaction to return the author's stake. Testnet network fees apply to signed transactions.

The separate experimental V2 pool uses different claim IDs. The current website claim creation flow targets the original core. One V2 bounty payout has been verified on Testnet; the refund path still needs live verification.

```mermaid
sequenceDiagram
    autonumber
    participant K as Tick Keeper
    participant A as Author
    participant C as PerihelionCore (Soroban)
    participant O as Reflector Oracle
    participant X as Attacker (human / agent)

    K->>C: poke()
    C->>O: lastprice(asset)
    O-->>C: price, timestamp
    C-->>C: store tick (reject stale/duplicate)
    A->>C: commit_claim(rules, k, L, drift, limit, stake)
    C-->>C: compute m from stored ticks, check envelope params
    C-->>A: claim_id, strength score
    X->>C: simulate refute(claim_id, path) [free, off-chain]
    X->>C: refute(claim_id, path) [signed transaction]
    C-->>C: check envelope, replay strategy, compute max drawdown
    alt drawdown > limit
        C-->>X: pay stake (minus protocol fee)
        C-->>C: mark claim Refuted, store path in Hall of Breaks
    else limit holds
        C-->>X: transaction reverts
    end
    K->>C: settle_expiry(claim_id) after expiry
    C-->>A: stake returned, claim marked Survived
```

**Lifecycle states:** `Live` → `Refuted` | `SelfRefuted` | `Survived`.

## 6. The Perihelion rule language (v0)

Deliberately tiny so that it is deterministic, cheap to replay inside Soroban's resource limits and easy for an LLM to emit and for a type-checker to validate. All values are integers (basis points). No floating point anywhere.

**State:** one asset, long-only, no leverage. Position is a fraction of equity in bps, from `0` to `10000`.

**Indicators** (window `n` is at most 20 ticks):

| Indicator | Meaning |
|---|---|
| `price` | Current normalized price (start of path = 10000) |
| `sma(n)` | Simple moving average over `n` ticks |
| `ret(n)` | Price change over `n` ticks, in bps |
| `high(n)` / `low(n)` | Rolling max / min price over `n` ticks |
| `position` | Current position in bps |

**Conditions:** comparisons (`<`, `>`, `<=`, `>=`) between indicators or constants, combined with `and` / `or`.

**Rules:** evaluated top to bottom, and the first match sets the target position. If none match, the position is held.

**Execution settings:** `fee_bps`, `min_trade_bps`, `cooldown_ticks`.

### Example (JSON, as emitted by the compiler agent)

```json
{
  "version": 0,
  "fee_bps": 30,
  "min_trade_bps": 500,
  "cooldown_ticks": 0,
  "rules": [
    { "when": { "gt": [ { "ind": "ret", "n": 3 }, { "const": 50 } ] },  "target": 10000 },
    { "when": { "lt": [ { "ind": "ret", "n": 3 }, { "const": -50 } ] }, "target": 0 }
  ],
  "default": "hold"
}
```

**Patched version (defender output):** same rules with `"cooldown_ticks": 6`.

### Strategy templates (MVP ships two, others are stretch)

| Template | Idea |
|---|---|
| Momentum | Enter on positive short-term return, exit on negative |
| Mean reversion | Buy below the moving average, sell above |
| Rebalancer | Hold a target allocation, trade when drift passes a band |
| Peg guard | Exit when price leaves a band around a peg |
| FX payment hedge (stretch) | Reduce exposure when a fiat-rate feed moves against a payable |

## 7. Deterministic replay semantics

> Implementation status: the shared crate is an incomplete prototype. Its integer share scale, transaction fee handling, warm-up normalization, and rounding need further validation against the full specification before they can judge claims. No on-chain/off-chain equivalence has been established.

The G2 stress cases use 24 steps, four rules, four comparisons per rule, maximum condition depth, 200 bps trading fees and a verified trade on every tick. They use a **synthetic mock recorder**. A Testnet simulation of the preceding core with the real XLM SAC estimated 19,798,919 instructions. Compiled-Wasm tests of the ABI candidate using the actual native SAC in a local Testnet-configured ledger observed at most 19,336,985 instructions and 1,437,641 bytes of memory. Both are below the agreed 50% transaction-limit thresholds. This is a stress matrix, not a proof over every input; rerun it after contract or network changes.

An earlier optimized core Wasm measured 23,225 bytes; its simulated missing-claim lookup used 578,234 instructions. An older replay-only synthetic probe gave finite-difference estimates of about 34,573 instructions per step without rules and 550,592 per added rule over 24 steps; these are not upper bounds for the current money path.

The interpreter lives in one `no_std` Rust crate (`perihelion-engine`) compiled into both the contract and the backend, so off-chain testing and on-chain judging **cannot diverge**.

**Inputs:** a strategy, a warm-up window (the last 20 real recorded ticks), and an attacker path `step_bps[0..L-1]`.

**Price path:** `price[0] = 10000` (normalized), and `price[t+1] = floor(price[t] × (10000 + step[t]) / 10000)`.

**Envelope checks (all must pass, otherwise the call reverts):**

1. `len(path) ≤ L`.
2. `|step[t]| ≤ step_cap` for every `t`, where `step_cap = k × m` and `m` is the largest absolute tick-to-tick move in the last `W` recorded ticks.
3. The final price is within `drift_bps` of the start: `|price[L] / price[0] − 1| ≤ drift_bps`.

**Per tick `t`:**

1. Mark equity: `equity = cash + units × price[t]`.
2. Evaluate rules → `target` (or hold).
3. If `|target − position| ≥ min_trade_bps` and the cooldown has elapsed, trade to `target` and charge `fee = fee_bps × traded_notional / 10000`.
4. Update the peak: `peak = max(peak, equity)`.
5. Update the drawdown: `dd = (peak − equity) × 10000 / peak`, and keep `max_dd`.

**Outcome:** `max_dd > limit_bps` means the claim is **refuted**.

**Rounding:** floor for division, checked arithmetic on `i128`, and any overflow aborts the call.

**Claim Strength (deterministic):**

```
strength = (k × path_len) / (limit_bps / 100)
```

For example, `k=3, L=48, limit=400 bps` gives `36`. It is a heuristic for comparing claims with the same fee and drift settings. It is not a safety rating.

## 8. Claim parameters and defaults

> G2 freezes the current tested caps at 24 steps, 4 rules, 4 comparisons per rule and condition depth 3. The stress matrix passes the agreed 50% resource thresholds; it is not an exhaustive proof. See [docs/STATUS.md](docs/STATUS.md).

The current core source only accepts Stellar Testnet and its native XLM SAC (`CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC`). Test-USDC staking remains a planned design, not implemented behavior.

| Parameter | Default | Bounds | Notes |
|---|---|---|---|
| `k` (stress multiple) | 3 | 1–10 | Higher means stronger attackers and a stronger claim |
| `path_len` (L) | 24 | 8–24 | Frozen for the tested Testnet prototype |
| `W` (calibration window) | 288 ticks | ≥ 144 | The contract requires enough stored ticks before accepting a claim |
| `drift_bps` | 200 | 0–2000 | Limits trending paths |
| `limit_bps` | 500 | 100–5000 | Max drawdown the author claims to survive |
| `fee_bps` | author-set | 0–200 | Included in replay |
| `stake` | min 1 Testnet XLM | ≥ 10,000,000 stroops | Locked until expiry |
| `duration` | ~7 days of ledgers | n/a | Stake cannot be withdrawn early |
| `protocol_fee_bps` | 500 | 0–1000 | Share of a refuted stake kept by the pool |

## 9. Smart contract interface

`PerihelionCore` (Soroban, Rust). Names are the intended interface and may change slightly during implementation.

| Function | Who | Purpose |
|---|---|---|
| `init(admin, oracle, asset, stake_token, config)` | Admin, once | Set oracle, asset and defaults |
| `poke()` | Anyone | Read `lastprice(asset)` from the oracle and store a tick. Rejects stale or duplicate timestamps. |
| `commit_claim(author, strategy, params, stake, duration) -> claim_id` | Author | Validate the strategy, compute `m` and the envelope, lock the stake, publish the claim and strength |
| `refute(claim_id, attacker, path)` | Anyone | Check the envelope, replay, and if `max_dd > limit` pay the attacker and mark `Refuted` |
| `commit_refutation(claim_id, commitment)` / `reveal_refutation(...)` | Anyone | *(Stretch)* Commit-reveal to stop path copying |
| `advance(claim_id, max_ticks)` | Anyone | Permissionlessly step the strategy over newly recorded ticks to build the forward record |
| `settle_expiry(claim_id)` | Anyone | After expiry, return the stake to the author and mark `Survived` |
| `claim_status(claim_id) -> Status` | Anyone / other contracts | Read state, strength, stake, expiry and forward-record summary |
| `hall_of_breaks(offset, limit)` | Anyone | Read refuted claims with their stored counterexample paths |

**Rules enforced by the contract:**

- The stake cannot be withdrawn before expiry.
- **Self-refutation** (attacker equals author) returns the stake to the author, marks the claim `SelfRefuted`, and excludes it from leaderboards and stats. It earns nothing.
- Only the first valid refutation pays out.
- Refuted claims store their path, so the Hall of Breaks is fully on-chain. Storage TTLs must be extended for these entries.
- Events: `Poked`, `ClaimCommitted`, `Refuted`, `SelfRefuted`, `Survived`.

**Forward record:** informational only in the MVP. If live prices happen to breach the limit, the claim shows a `forward_breach` flag but no automatic payout occurs.

## 10. System architecture

```
Browser (React + Vite)
  ├─ Wallet (Freighter): sign stake / refute transactions
  └─ Pages: Claims, Claim detail, Attack Room, Hall of Breaks, Forward record
        │
Backend (Node.js / TypeScript)
  ├─ API (REST + SSE for live attack traces)
  ├─ Agents
  │     ├─ Compiler agent   (plain language → rules + envelope + limit)
  │     ├─ Attacker agents  (LLM proposer · evolutionary search · random baseline)
  │     ├─ Defender agent   (stretch: patches a refuted strategy)
  │     └─ Narrator agent   (explains a break; no authority over outcomes)
  ├─ Tick keeper (scheduled poke() calls)
  └─ Indexer (RPC events → SQLite/Postgres)
        │
Stellar Testnet
  ├─ PerihelionCore contract (ticks, claims, replay, stakes, payouts)
  ├─ Reflector oracle (SEP-40) read by cross-contract call
  └─ Stake token (SAC / SEP-41)

Shared crate: perihelion-engine (no_std) used by the contract AND the backend
```

**On-chain:** price ticks, claims, stakes, replay, judgment, payouts, Hall of Breaks.
**Off-chain:** search, compilation, UI, indexing, narration.

## 11. AI agents

| Agent | Role | Tools and inputs | Decisions | Output | Failure handling |
|---|---|---|---|---|---|
| **Compiler** | Plain language → rules, envelope proposal and limit | Rule-language spec, schema validator | How to express the strategy; which `k`, `L`, `limit` to propose | Rule JSON | Invalid output is rejected by the deterministic type-checker. The human must confirm before staking. |
| **Attacker (LLM)** | Propose targeted counterexample paths | Free `simulateTransaction` of `refute`, the strategy rules, past breaks | Which path shapes to try (whipsaws near thresholds, slow bleeds, gaps) | Candidate paths | Time and call budget, then stop. A wrong guess just fails simulation. |
| **Attacker (evolutionary)** | Search path space by mutation and selection | Same replay engine | Mutation and selection | Candidate paths | Fixed generation budget |
| **Attacker (random)** | Baseline | Same replay engine | None | Random in-envelope paths | None |
| **Defender** *(stretch)* | Patch a refuted strategy | Counterexample, rules | Which rule changes to try (cooldown, band, stop) | New rule JSON | The patched strategy must be re-staked and survive again. |
| **Narrator** | Explain why a path broke a strategy | Replay trace | None; narration only | Plain-language explanation | Cannot affect payouts. Facts come from the replay trace. |

**Deterministic by design:** replay, envelope checks, drawdown, strength, payouts and stake handling. **The AI never moves funds or decides outcomes**, so hallucinations can only cause failed attempts, never wrong payouts.

**Prompt-injection note:** strategy descriptions are untrusted text. The compiler's output is validated by the type-checker and confirmed by a human before anything is staked.

## 12. Why Stellar

| Stellar capability | Role in the product |
|---|---|
| **Soroban** | Hosts the replay judge, stake escrow, calibration and payout logic |
| **SEP-40 oracles (Reflector)** | Source of live prices; the contract records its own tick history |
| **Atomic transactions** | Refutation check and payout happen together, so no front-running a payout |
| **Free simulation** (`simulateTransaction`) | Attackers iterate on the exact contract logic at no cost |
| **SEP-41 / SAC tokens** | Stakes and bounties |
| **Low fees, fast ledgers** | Frequent `poke()` calls and cheap refutation attempts |
| **Events** | Indexing the Hall of Breaks and claim history |
| **Stretch: fee sponsorship, W addresses** | Gasless attackers; per-strategy top-up addresses for backers |

**Honest dependency assessment:** the idea is *portable* in principle (other chains could implement it). Stellar's advantages are free simulation, cheap ticks, native SEP-40 oracles and atomic settlement. If Stellar is removed, the stake, judge and forward record have no trustless home, and the product reverts to an off-chain report service.

## 13. Website pages

| Page | User action | What it does |
|---|---|---|
| **Claims** | Browse live, refuted and survived claims | Filter by strength, stake, asset and age |
| **New claim** | Describe a strategy in plain language | Compiler agent drafts rules; calibration preview shows `m`, `step_cap` and strength; confirm and stake |
| **Claim detail** | Inspect a claim | Rules, envelope, stake, countdown, forward equity curve, attack log |
| **Attack Room** | Launch or watch attacker agents | Live trace of attempts, best drawdown found so far, LLM vs evolution vs random |
| **Attempt console** | Submit a path manually or from an agent | Free simulation, then a signed `refute` transaction |
| **Hall of Breaks** | Replay any verified counterexample | Animated price path against the strategy's equity, checked through a free simulation call |
| **Forward record** | Verify a strategy's live paper-trading curve | Recomputable from on-chain ticks by anyone |

**Why visitors return:** authors re-test every revision, attackers compete for stakes, and the Hall of Breaks is shareable and educational.

## 14. Security model and threat analysis

| Threat | Mitigation | Residual risk |
|---|---|---|
| Stale or manipulated oracle price | `poke()` rejects stale, duplicate or out-of-order timestamps; multiple feeds as a stretch; consider existing oracle-guard libraries | Oracle failure still corrupts the calibration data |
| Calibration gaming (author times the claim after a calm period) | Minimum window `W`; the same `k × m` rule applies to everyone; strength shows the parameters | A calm window yields a tight envelope, so the claim is weaker. That is reflected in the strength score and labeled honestly. |
| Self-refutation to farm stats | Self-refutation pays nothing and is excluded from stats | Sybil accounts that attack their own claim; the cost is the protocol fee |
| Copying a visible refutation | Atomic first-valid-wins; optional commit-reveal (stretch) | Without commit-reveal, copying is possible in the same ledger window |
| Resource exhaustion (long paths, heavy rules) | Hard caps on path length, window size and rule count | Real limits still need measuring |
| Rule-language bugs | Golden test vectors, property tests, one shared engine crate | Subtle semantic bugs remain possible |
| Spam claims | Minimum stake and a protocol fee | Dust griefing is limited by the minimum stake |
| Admin abuse | Admin can only set oracle and defaults at init and cannot touch stakes or outcomes | A compromised admin key could point at a bad oracle at init, so audit init parameters |
| LLM prompt injection via strategy text | Output validated by the type-checker and confirmed by the human | Misleading but valid strategies are still accepted |
| State expiry (archival) | Keep-alive for Hall of Breaks and active claims | Entries not extended will expire |

## 15. Known limitations

1. **"Survived" is only inside the declared envelope.** It says nothing about unmodelled markets, liquidity, slippage, MEV or tail events beyond `k × m`.
2. **Rules must be public** so attackers can attack them. Professional quant firms will not publish alpha. The target users are protocol designers, vault curators, educators and agent builders. Hiding rules would need zero-knowledge techniques and is long-term.
3. **The rule language is intentionally tiny.** It trades expressiveness for determinism and on-chain affordability.
4. **Forward testing is slow.** A meaningful record needs days of ticks. Start the tick keeper first. The demo uses strategies committed earlier in the hackathon.
5. **Soroban resource limits** cap path length and strategy complexity. Real per-tick cost must be measured.
6. **AI necessity is modest.** Evolutionary search or fuzzing may beat the LLM at path finding. We measure and report this honestly (see [Evaluation](#21-evaluation-do-the-ai-agents-help)).
7. **Single asset, long-only, no leverage** in v0.
8. **Incentives are testnet-only.** There is no real money at risk in the hackathon version.

## 16. Related work and novelty

This project does not claim to be world-first. The closest related ideas, and how this differs:

| Related approach | What it does | Difference here |
|---|---|---|
| Agent-based simulation firms (e.g. Gauntlet, Chaos Labs) | Off-chain simulations and reports for protocols | We provide an on-chain, permissionless counterexample market with a replayable judge |
| Academic adversarial multi-agent stress harnesses | Research simulators for attack discovery | Research code; no stakes, no on-chain adjudication |
| On-chain exploit bounties on other chains (e.g. invariant-triggered payouts) | Pay when a contract invariant provably breaks | Applied to *strategy risk claims* with an oracle-calibrated envelope on Stellar |
| Staked forward-scoring tournaments (e.g. Numerai-style) | Stake on predictions scored on future data | We stake on *survival claims* judged by counterexample, plus a forward record |
| Oracle-guard libraries for Soroban | Protect contracts from oracle manipulation | Complementary; protects data quality, not strategy claims |

**Type of innovation:** economic and architectural. The novelty has not been exhaustively searched on Stellar. If you find a closer project, please open an issue.

## 17. Repository structure

```
perihelion/
├─ README.md
├─ LICENSE
├─ Cargo.toml                    # workspace
├─ crates/
│  ├─ perihelion-engine/              # no_std interpreter, replay, strength (shared)
│  └─ perihelion-core/                # Soroban contract
├─ backend/
│  ├─ src/
│  │  ├─ api/                    # REST + SSE
│  │  ├─ agents/                 # compiler, attackers, defender, narrator
│  │  ├─ keeper/                 # tick keeper
│  │  └─ indexer/                # events → DB
│  └─ package.json
├─ frontend/
│  ├─ src/                       # React + Vite + Tailwind
│  └─ package.json
├─ templates/                    # strategy template JSON
├─ eval/                         # agent evaluation harness and results
├─ scripts/                      # deploy, seed, poke helpers
└─ docs/                         # design notes, diagrams
```

## 18. Getting started

> Commands are indicative. Exact flags and output paths depend on your Stellar CLI and SDK versions. Pin versions on day one.

The current partial 2D preview can be started with `npm install --prefix frontend`, `cargo build -p perihelion-engine --example validate_strategy`, `npm run dev --prefix backend`, and `npm run dev --prefix frontend`. It can read ticks and claims, run the random preview baseline, and request an engine-validated draft. It cannot stake, sign transactions, run an LLM attacker, or complete the demo flow. The backend currently uses the locally installed `.tools/stellar/stellar.exe` and binds to localhost.

### Prerequisites

- Rust (stable) plus the Soroban/WASM target required by your Stellar CLI version
- Stellar CLI
- Node.js 20+
- A Freighter wallet set to Testnet
- An LLM API key (for agents)

### 1. Clone and install

```bash
git clone <your-repo-url> perihelion
cd perihelion
npm install --prefix backend
npm install --prefix frontend
```

### 2. Create and fund a Testnet identity

```bash
stellar keys generate --global perihelion-admin --network testnet --fund
```

### 3. Build and test the engine and contract

```bash
cargo test -p perihelion-engine
cargo test -p perihelion-core
stellar contract build
```

### 4. Deploy to Testnet

```bash
stellar contract deploy \
  --wasm <path-to-built-perihelion_core.wasm> \
  --source perihelion-admin \
  --network testnet
```

Then initialize with the oracle address, asset and stake token (see [Configuration](#19-configuration)).

### 5. Start the tick keeper first

The hosted Testnet keeper is dispatched by Cloudflare every five minutes. For a local keeper, configure `PERIHELION_TICK_CONTRACT`, a funded Testnet `KEEPER_IDENTITY` and the Stellar CLI, then run `node scripts/keeper.mjs`.

Starting early matters: the calibration window needs recorded ticks, and the forward record needs time.

### 6. Run backend and frontend

```bash
npm run dev --prefix backend
npm run dev --prefix frontend
```

### Deployed addresses

| Item | Address |
|---|---|
| PerihelionCore | `CCWEW4GFUQRR5YT3X2NPPC64O4IADEJEW7Y46GMQWZXKZCPHL3J7YQRE` (Testnet, W=144) |
| Stake token | `CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC` (Testnet native XLM SAC) |
| Oracle | see below |

### Reflector Testnet feeds

The addresses below are listed in [Stellar's oracle documentation](https://developers.stellar.org/docs/data/oracles/oracle-providers#deployed-reflector-public-oracles). On 17 December 2026, a [Testnet transaction](https://stellar.expert/explorer/testnet/tx/850f43494216c058fc9a7fc33fdee7de2671c8cdfef9ba3e0a68a6b872ec5420) called the external feed through the deployed oracle probe and returned an XLM price. The hosted keeper is scheduled externally; its observed operation and limitations are documented in [STATUS.md](docs/STATUS.md).

| Feed | Address |
|---|---|
| External CEXs and DEXs | `CCYOZJCOPG34LLQQ7N24YXBM7LL62R7ONMZ3G6WZAAYPB5OYKOMJRN63` |
| Stellar Mainnet DEX data | `CAVLP5DH2GJPZMVO7IJY4CVOD5MWEFTJFVPD2YY2FQXOQHRGHK4D6HLP` |
| Fiat exchange rates | `CCSSOHTBL3LEWUCBBEB5NJFC2OKFRC74OWEIJIZLRJBGAAU4VMU5NV4W` |

## 19. Configuration

Create `.env` files from `.env.example` in `backend/` and `frontend/`.

| Variable | Used by | Meaning |
|---|---|---|
| `STELLAR_NETWORK` | backend, frontend | `testnet` |
| `RPC_URL` | backend, frontend | Soroban RPC endpoint |
| `PERIHELION_CONTRACT_ID` | all | Deployed `PerihelionCore` ID |
| `ORACLE_CONTRACT_ID` | contract init | Reflector feed address |
| `ORACLE_ASSET` | contract init | Asset symbol or address the feed quotes |
| `STAKE_TOKEN_ID` | all | SEP-41 / SAC token for stakes |
| `KEEPER_SECRET` | backend | Funded key used only for `poke()` calls (Testnet) |
| `KEEPER_INTERVAL_SEC` | backend | How often to poke (match the feed's sampling interval) |
| `LLM_API_KEY` | backend | API key for the agents |
| `LLM_MODEL` | backend | Model name |
| `DATABASE_URL` | backend | SQLite/Postgres connection |
| `OLLAMA_BASE_URL` | backend | Ollama API base URL; cloud: `https://ollama.com/api`, or local: `http://127.0.0.1:11434/api` |
| `OLLAMA_MODEL` | backend | Ollama model name available to your account or local server |
| `OLLAMA_API_KEY` | backend | Ollama Cloud key; leave blank for local inference |

For Ollama, copy `backend/.env.example` to `backend/.env`, configure the model and (for cloud) key locally, then restart the API. Ollama Cloud may charge usage credits and does not currently support structured outputs; drafts are parsed and checked by the Rust engine, and require human review. Local Ollama needs a downloaded model.

For OpenRouter, set `LLM_PROVIDER=openrouter`, `OPENROUTER_MODEL=google/gemma-4-31b-it:free`, and the server-side `OPENROUTER_API_KEY`. The compiler and attacker request JSON. The adapter allows at most one free-router retry for provider shared-pool limits, empty responses or temporary outages; each attempt counts towards the local limit, and it never falls back to a paid model. The browser offers the structured challenger and random baseline if the cloud model is unavailable. Free availability varies. See [OpenRouter's free model guidance](https://openrouter.ai/collections/free-models). Store the key only in backend secrets, never in the frontend or Git. Only the listed `LLM_PROVIDER` and `LLM_MAX_REQUESTS_PER_HOUR` settings are currently implemented; other `LLM_*` settings in the table above are planned.

Cloud requests are limited to one at a time and 10 per rolling hour per backend process by default. `LLM_MAX_REQUESTS_PER_HOUR` can set a limit from 1 to 60. This is an abuse deterrent, not a hard account spending limit: it resets on process restart and is not shared between instances. Set an account-level provider spending cap or use an account with no paid credits before exposing the service publicly. Public users share the limit.

**Never commit secrets.** Use Testnet keys only.

## 20. Testing strategy

| Layer | What is tested | How |
|---|---|---|
| **Engine** | Determinism and correctness of replay | Golden vectors: fixed strategy + path → exact equity and drawdown |
| **Engine** | Invariants | Property tests: same input gives same output; position stays in [0, 10000]; no overflow panics on bounded inputs |
| **Contract** | Calibration, envelope, stake rules | Soroban unit tests: reject path over `k × m`; reject drift violations; reject stale ticks |
| **Contract** | Money safety | Tests that stake is locked until expiry, paid once, and self-refutation pays nothing |
| **Equivalence** | Off-chain engine equals on-chain replay | Run N random strategy/path pairs through backend engine and `simulateTransaction`; outputs must match exactly |
| **Agents** | Compiler output validity | Fixture prompts; type-checker rejects malformed or out-of-bounds rules |
| **Integration** | End-to-end on Testnet | Script: poke → commit → refute → verify payout event |
| **Adversarial** | Cheating attempts | Out-of-envelope path, wrong claim ID, double-refute, tampered path length, stale oracle |
| **Resource** | Soroban budget | Measure instructions and memory per tick; record the maximum safe `path_len` |

CI: `cargo fmt`, `cargo clippy`, `cargo test`, plus frontend and backend lint and tests.

## 21. Evaluation: do the AI agents help?

The intended evaluation compares attackers under identical budgets. The current live harness is a small, unequal-budget smoke comparison: three seeded random searches, one structured search and one cloud proposal on a single live claim. It records failures rather than treating them as successes or breaches. It does not establish general attacker superiority.

| Metric | Why |
|---|---|
| Time to first valid counterexample | Speed of finding breaks |
| Success rate across a seeded set of strategies with known weaknesses (fee bleed, threshold whipsaw, slow bleed) | Coverage |
| Simulation calls used | Efficiency |
| Break quality: how far above the limit the drawdown goes | Strength of the attack |

Run `node eval/live-attackers.mjs <live-claim-id>` while the claim is unexpired. This performs read-only Testnet previews and overwrites `eval/results/live-latest.json`; it does not sign or submit transactions. Random searches have fixed seeds; cloud outputs and wall-clock measurements are not reproducible. `eval/draft-search.mjs` is a separate local-engine comparison. The current live harness records runs, calls, failed simulations, best drawdown, first-break call and timing, and success rates among completed runs. A multi-strategy, equal-budget evaluation and evolutionary attacker remain future work.

## 22. Three-minute demo script

| Time | What the audience sees |
|---|---|
| 0:00–0:30 | Author types a strategy in plain language. The page shows calibrated `m`, the chosen `k`, the envelope and the Claim Strength. Author stakes with a signed transaction. |
| 0:30–1:30 | Attackers race: LLM, evolutionary and random. A whipsaw path is found. The contract replays it and pays the attacker. The block explorer shows the transaction. An animation shows price path against equity. |
| 1:30–2:00 | The defender adds a cooldown. Attackers run for 60 seconds and fail. Status flips to **Live and unrefuted**. |
| 2:00–2:30 | **Adversarial case:** a path beyond `k × m` is rejected. A self-refutation pays nothing. |
| 2:30–3:00 | Metrics: time to first break by attacker type; Hall of Breaks; forward curves of strategies committed earlier; a demo consumer contract that refuses to allocate to a refuted claim. |

## 23. Scope: MVP, stretch, vision

**Mandatory MVP**

- [ ] `perihelion-engine` crate with rule interpreter, replay, strength
- [ ] `PerihelionCore`: `poke`, `commit_claim`, `refute`, `settle_expiry`, `claim_status`
- [ ] Oracle calibration from stored ticks
- [ ] Stake locking and atomic payout
- [ ] Self-refutation rule
- [ ] Tick keeper
- [ ] Compiler agent
- [ ] One LLM attacker and the random baseline
- [ ] Web app: claims, claim detail, attack room, Hall of Breaks
- [x] Two strategy templates
- [ ] Tests and the evaluation harness

**Stretch goals**

- [ ] Defender agent
- [ ] Evolutionary attacker
- [ ] Commit-reveal refutations
- [ ] `advance` and forward-record page polish
- [ ] FX payment-hedge template using a fiat-rate feed
- [ ] `claim_status` gate demo contract
- [ ] Fee-sponsored attacker transactions
- [ ] Per-strategy W-address top-ups for backers

**Long-term vision**

- Import real Soroban vault parameters (liquidation thresholds, caps) and let protocols post survival claims against their own risk rules
- Multi-asset and leveraged strategies
- Hidden-rule claims using zero-knowledge proofs
- Multi-oracle calibration and mainnet deployment after an independent audit

## 24. Roadmap

*Today is Dec 17, 2026; the submission window closes Dec 29.*

| Days | Milestone |
|---|---|
| **Dec 17–18** | Verify Reflector Testnet ticks, sampling and history; measure per-tick Soroban cost; finalize the rule language; **start the keeper as early as possible** |
| **Dec 19–21** | Engine crate; `PerihelionCore` with calibration, claim, stake, refute and pay; unit tests |
| **Dec 22–23** | Compiler agent; LLM attacker; random baseline; equivalence tests |
| **Dec 24–25** | Web app; Hall of Breaks; claim detail and attack room pages |
| **Dec 26–27** | Defender agent; metrics comparison; FX template or `claim_status` gate (pick one) |
| **Dec 28** | README polish, tests, demo rehearsal, recorded fallback video |
| **Dec 29** | Buffer and submission |

Only work done during the hackathon is scored. Start the repository fresh and keep commits visible.

## 25. Market and business model

**Users**

- Vault and DeFi protocol designers who want credible risk claims
- Strategy and agent builders who want a public survival record
- Security-minded attackers and AI agents hunting for stakes
- Educators and learners using the Hall of Breaks

**Why they return:** re-test after every strategy change, compete for stakes, and collect public survival records.

**Who pays and how (long-term)**

- A protocol fee on refuted stakes
- Subscriptions for continuous attack monitoring of a strategy
- Sponsored bounty pools from protocols that want their risk rules tested
- A paid composability API for contracts and agents that gate on `claim_status`

**Adoption challenges:** cold-start liquidity of stakes and attackers, public-rule requirement, and proving that "survival under a declared envelope" is useful to real allocators.

## 26. Hackathon judging map

| Criterion | Points | How this project addresses it |
|---|---|---|
| **Working product** | 30 | Real Testnet transactions end to end: poke, commit, refute, payout. Reproducible tests and a recorded demo. |
| **Innovation** | 25 | Oracle-calibrated survival claims with a counterexample market and on-chain replay judge |
| **Market fit** | 25 | Protocol designers, strategy builders and agent allocators need verifiable risk claims; `claim_status` is a composable gate |
| **Code quality** | 20 | Shared engine crate, golden vectors, property tests, equivalence tests, CI, clear structure |

**Estimated score (subjective, not a prediction):** working product 24/30, innovation 20/25, market fit 16/25, code quality 15/20, about 75/100.

## 27. Assumptions to verify

On 18 December 2026, live Testnet settings reported a per-transaction instruction limit of 400,000,000 and memory limit of 41,943,040 bytes. The section 7 G2 stress matrix passed the 50% thresholds at the frozen caps, but does not cover every possible input. Recheck network settings and rerun the matrix after contract changes.

These were **not** confirmed and must be checked on Testnet first:

1. Reflector Testnet feed sampling interval and how much history each feed keeps. We record ticks ourselves in case retention is short.
2. How many ticks of a strategy replay fit within Soroban's per-transaction resource limits, which sets the real `path_len` cap.
3. That `lastprice` returns usable, reasonably fresh data for your chosen asset on Testnet.
4. Cross-contract oracle calls from `poke()` behave as expected.
5. Stake token handling (SAC or custom SEP-41) on Testnet.
6. Storage TTL behavior for long-lived claims and Hall of Breaks entries.
7. Whether feed contract addresses listed in this README are still current.

**Fallbacks:** reduce `path_len` and rule count; use a different feed; use a mock oracle for the demo, clearly labeled.

## 28. FAQ

**Why not just backtest?** A backtest is chosen by the author, so it can be tuned. A claim here is tested by adversaries who are paid to break it, and a forward record accrues on data that did not exist at commit time.

**Why a tiny rule language?** Replay must be deterministic and cheap enough to run inside a smart contract, and the compiler agent's output must be checkable.

**Why do attackers get paid from the stake?** That makes breaking claims profitable, which keeps authors honest and pushes claim strength to reflect real robustness.

**Can authors cheat by picking a calm period?** They can, but then `m` is small, the envelope is tight and the claim's strength reflects that. Parameters are visible with every claim.

**Is the AI necessary?** The compiler is necessary for usability. For attack search, we measure whether the LLM adds value over search and random fuzzing, and we report the result either way.

**Is this financial advice?** No. It is a research and testing tool on Testnet.

**Does it work on mainnet?** Not in this version. It needs an independent audit first.

## 29. Team, license and links

- **Team:** `<names and roles>`
- **Demo video:** `<link>`
- **Live app:** `<link>`
- **Block explorer links for key transactions:** `<links>`
- **License:** MIT. See `LICENSE`.

**Acknowledgements:** Stellar and Soroban documentation, the SEP-40 oracle standard, Reflector oracle contributors, and prior work on agent-based stress testing and on-chain bounties that inspired this design.

---

*Disclaimer: This software is experimental, runs on Stellar Testnet, and is provided as is. It does not constitute financial, investment or legal advice.*
