# Project status

Phase 0 is incomplete. The repository contains a partial core contract and replay engine, not a working end-to-end application.

- Astryx 0.7.28 packages and CLI are installed in `frontend/`; the CLI generated its agent instructions. No frontend has been built.
- Stellar's documentation MCP and the three.js resources MCP were queried directly over HTTP. Stellar CLI 30.1.0 is installed locally under ignored `.tools/`; Testnet reported protocol 30. The three.js MCP offers versioned guides and examples for the later arena phase.
- Graphify generated a partial code-only graph; README and other documentation are not semantically indexed.
- G1 (oracle): the tick recorder `CCFLMKHYV7EVT7Q5FUCOHOTQQ4W6PZP37PZURQ54HYU6KA6SRPYGTS2S` contains two successive XLM observations at timestamps `1797532200` and `1797532500`; the local keeper recorded both. A duplicate poke simulation failed; stale-price rejection and restart persistence have not been independently tested. The recorder is separate and is not yet integrated into PerihelionCore.
- G2 (budget): not passed. The replay prototype limits paths to 24 steps, strategies to 4 rules, and rules to 4 comparisons at depth 3. A compiled core Wasm test with a mocked 144-tick recorder and Stellar asset contract measured **11,193,378 instructions and 1,411,945 bytes of memory** for one 24-step, four-rule refutation with two token payouts and claim storage. This is a specific workload, not proof of the worst valid strategy or network resource use. Measure remaining rule shapes, high trading frequency, full events and Testnet overhead before claiming safe limits.
- G3: not passed. The partial core implements local stake escrow, refutation, self-refutation and expiry, with tests using a mock recorder and test token. There is no Testnet core deployment or verified money-path transaction. The live recorder had six observations when last checked, below the required 144. Events, Hall of Breaks indexing, a minimum stake policy, full TTL management and a production-ready replay interface remain unfinished. Do not use this contract to stake funds.
- G4–G5: not started. Agents, UI and arena are not implemented.
- Mock data: the core unit and Wasm tests use a clearly labeled mock recorder and test token. Only the oracle probe and real tick recorder have been deployed.
- The engine prototype has six tests, including a bounded deterministic path sweep and validation of unreachable rule branches. One local compiled-Wasm refutation was compared against the native engine for the same input. Broader property testing, complete semantic validation, and Testnet simulation equivalence remain unfinished.

Next: finish core functionality and replay validation, benchmark worst-case rules with complete contract overhead, and settle G2 before proceeding. Accumulate 144 real ticks or use the explicitly labeled mock-oracle fallback for a demo.
