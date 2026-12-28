# V2 Testnet deployment and bounty proof plan

**Status: V2 core and bounty pool deployed on Testnet; one live bounty payout verified, live refund proof outstanding.** Explicit approval is required at the moment of each deployment, transaction or Testnet XLM expenditure. This plan does not authorize any of them. The existing frozen core, its Wasm and ABI remain untouched.

## Proposed configuration

| Item | Proposed value / status |
| --- | --- |
| Network | Stellar Testnet only; verify network passphrase and RPC before any approval. |
| Recorder | Existing real recorder `CCFLMKHYV7EVT7Q5FUCOHOTQQ4W6PZP37PZURQ54HYU6KA6SRPYGTS2S`, documented in [STATUS.md](STATUS.md). Verify its identity, freshness and latest 144 observations before use. |
| Token | Testnet native XLM SAC `CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC`. |
| Treasury | User selected existing Testnet account `GAAKW3ZZDCYZJCO2GPA2S2WUYJKWRRZH4A6CPIRRFZZ7SXNUXIN7DTAB` (ending TAB). It may also be the author, so reconcile its treasury credit separately from its stake return and transaction fees. |
| V2 core | `CA6QBYMHHJSYKKNJX7JGMSYLYK6HBOUOYQEABROQDMX6DMLJPHEUABWA`. Constructor `(recorder, token, treasury, window)` with values above and `window = 144`; read-only `version()` returned 2. |
| Bounty pool | `CABIT4CYT5CIOUZL2NTXY3LHUX6G47VGUQW3GXCLALXDQL4V7IMSDU23`; read-only getters returned the V2 core and native SAC above. |
| Existing W=144 core | `CCWEW4GFUQRR5YT3X2NPPC64O4IADEJEW7Y46GMQWZXKZCPHL3J7YQRE`; reference only, not the V2 core and not to be redeployed or modified. |

Record exact built Wasm paths, hashes, sizes, CLI version, deployment source, network and new IDs before using them. Confirm the artifacts and cross-contract tests and resource matrix against the final source; consult [REVIEW_PACKET.md](REVIEW_PACKET.md) for outstanding limitations. These contracts are not independently reviewed or audited.

## Fees and prerequisites

Unsigned upload simulations on December 28, 2026 returned minimum resource fees of 37,442,900 stroops (3.74429 XLM) for the V2 core at ledger 6485213 and 14,337,275 stroops (1.4337275 XLM) for the bounty pool at ledger 6485216. Each unsigned envelope specified a 100-stroop inclusion fee. These are Testnet-only point-in-time estimates for uploading Wasm, not total deployment costs or fee caps. Instance creation, claims, contributions, other calls and future rent are not included and remain unquoted. Before asking for each transaction approval, obtain a fresh read-only simulation and present the actual envelope, inclusion and resource fees, refundable rent budget, signer and required available balance. Confirm enough Testnet XLM remains for reserves and fees. No simulation was signed or submitted.

Choose funded, distinct Testnet author, contributor and challenger addresses; the user selected their existing author account as treasury. Confirm wallet access and the bounty amount. The author needs at least 1 XLM stake for each claim, in addition to fees and reserve. The contributor needs the chosen positive bounty plus fees and reserve. Select a valid strategy, parameters and duration; confirm the recorder is fresh (latest tick no more than 900 seconds old) and has at least 144 suitable ordered observations. Inspect gaps and calibration before committing. The core accepts durations greater than zero and at most seven days. Arrange TTL maintenance and restoration before records expire; restoration and long-term availability remain unverified.

## Approval-gated sequence

1. Obtain explicit approval for the concrete V2 core upload/deployment and fee quote; deploy only after approval. Record the transaction hash, ledger, fees, artifact hash and new ID. Verify constructor configuration and `version()`/`token()` with read-only calls.
2. Separately obtain approval for the pool upload/deployment and quote; deploy with the new core ID and SAC. Record the same evidence and verify configuration as far as exposed. Never point the pool at the frozen core.
3. Prepare and simulate a fresh V2 claim with 10,000,000 stroops stake. Show the author the exact strategy, parameters, duration, calibration, transaction and fee; obtain wallet approval before submission. Record claim ID, expiry, ledger and hash. With a second account, prepare a positive small bounty and obtain its approval before `contribute(id, contributor, amount)`. Record the amount and resulting pool status.
4. Run the five-lane showdown **read-only**, configured to read the new V2 core and claim; first verify that the current frontend/backend can target V2 without affecting the existing deployment. This integration is not established by this plan. If unavailable, stop and report it; do not imply an old-core result proves the V2 claim. A preview is a simulation, not an on-chain refutation. A valid breach is not guaranteed.
5. If a valid path exists, prepare `refute(id, challenger, path)` and obtain the separate challenger's wallet approval. Verify the core outcome is `Refuted(challenger)` and record transfer events: 9,500,000 stroops to challenger and 500,000 to treasury for a 10,000,000-stroop stake. Base payout is made during refutation; bounty payout is separate.
6. Prepare and obtain approval for pool `finalize(id)` and then `claim_bounty(id)` transactions, with separate fee quotes. Verify `Payable(challenger)` then `Paid(challenger)`, outstanding zero, and the entire contributed bounty transferred to the recorded challenger, with no pool fee. These calls are permissionless triggers but still require a transaction source and its approval.
7. For the Survived path, separately approve a fresh short-duration V2 claim and contribution. After expiry, approve `finalize(id)` (which settles a still-live expired claim), then `claim_refund(id, contributor)` for each contributor. Verify `Survived`, the author's full stake returned, each contributor's exact contribution returned once, and pool outstanding zero. Record all fees and signatures as above.

For each transaction record exact hash, ledger, source, charged fee, relevant contract events and Horizon effects where exposed. Reconcile pre/post balances and native SAC transfer events in stroops, accounting separately for transaction fees and any reserve changes; do not infer a transfer solely from net account balance. Capture RPC transaction metadata if Horizon does not expose the necessary contract events. Stop on an unexpected outcome, unavailable wallet, missing approval, stale recorder, incompatible interface or unreconciled accounting. Do not replace live evidence with simulations.

## Evidence to fill after authorized execution

Core code upload [transaction](https://stellar.expert/explorer/testnet/tx/29bad50657f592871851af5ff1d3133aee3958dd8748dc9533fbeff73f7d6d7d): ledger 6485693, fee 32,647,790 stroops; local Wasm hash `62f8bb61b7561e568fe7a7de5c7413d3e8889518291b9f0051fb79a3e8a5ec59`. The approved [instance creation](https://stellar.expert/explorer/testnet/tx/1b9d6a3635d8e846e9b6fac40dee96e2181aed2a42ecefd455b32ecdf39b2a5b) succeeded at ledger 6485765 with a fee of 56,843 stroops. The resulting core ID is `CA6QBYMHHJSYKKNJX7JGMSYLYK6HBOUOYQEABROQDMX6DMLJPHEUABWA`; a read-only `version()` call returned 2. Live refund proof remains outstanding.

The [pool code upload](https://stellar.expert/explorer/testnet/tx/9093f72a0a969b5dc3e7be4b10de32270beaed33185b620c7b4aa2889a607fd4) succeeded at ledger 6485960, with a fee of 12,549,011 stroops; the on-chain code hash is `1c67a03b0578924ff7125b350649cac3ed1b2751ca2d133756a8765247ecd6fe`. The [pool instance creation](https://stellar.expert/explorer/testnet/tx/e5046050315ffc8ab90006fc48ba183b22e01e99b6f69a54dad0ce97587c5ee9) succeeded at ledger 6486231, with a fee of 12,666,097 stroops.

Claim 0's [contribution](https://stellar.expert/explorer/testnet/tx/ca85f26dbefe2d54b257eaf16f0080485c0726c60d0e8c801e01ccc39bddac20), [refutation](https://stellar.expert/explorer/testnet/tx/ee07eda456419d714e1bb252079710428714c129d8ba7bf1092d5091eae279b5), [finalization](https://stellar.expert/explorer/testnet/tx/27b052aecf5ab2749a3f51c4eb2c33bd5a9c1f5955e413d0b9b24ae99be2bf85) and [0.1 XLM bounty payout](https://stellar.expert/explorer/testnet/tx/d79bf42380004dcaf677282deeb54b4876834440cb558befa4d964b3b129d519) succeeded on Testnet. The contributor and challenger were the same account. Pool status was `Paid` with zero outstanding; the refund path remains unverified live.
