# G4 evidence checklist

## Source and gate

The original Perihelion build brief (the user-provided `Pasted text.txt` in the earlier “Build Perihelion MVP” conversation) defines G4 as: **“the full browser flow works with at least one attacker plus the baseline.”** The items below unpack that criterion using the same brief's Phase 2 and definition-of-done requirements. Separate production-readiness concerns should not be presented as additional wording from the G4 criterion.

| Requirement | Evidence | Status |
| --- | --- | --- |
| Browser creates a real calibrated claim and signs it | [Claim 2 creation](https://stellar.expert/explorer/testnet/tx/0c318db0c3bb4ac6d98d4ec8a1a5eb69b0f5c4db49b94a0800ddc3cdac3f8f5e), 144 real ticks and Varial signing. | Verified on Testnet; Freighter specifically is not demonstrated by this transaction. |
| At least one attacker runs from the browser and produces a contract-checked result | A structured challenger was used through the website for [claim 1 and its refutation](https://stellar.expert/explorer/testnet/tx/a947b299a7c88199a457f1839be438218034f0288bcf7836f6c87074f2aa32a0). The cloud attacker also produced a live contract-checked result for claim 2, but that invocation was made through the API. | Structured browser attacker verified; cloud-attacker browser control implemented but needs a live browser test. |
| Random baseline works in the full browser flow | The UI and reproducible seeded baseline exist; earlier browser simulations and backend baseline tests are recorded. A random-baseline run on a live claim through the browser has not been recorded alongside the signed flow. | **Needs live browser verification.** |
| A separate challenger can sign a refutation and receive the payout | [Claim 1 refutation](https://stellar.expert/explorer/testnet/tx/a947b299a7c88199a457f1839be438218034f0288bcf7836f6c87074f2aa32a0) sent 0.95 Testnet XLM to the challenger and 0.05 to the treasury. | Verified through the website on Testnet. |
| Expired claim can be settled | [Claim 2 settlement](https://stellar.expert/explorer/testnet/tx/4c4ab2456e700eb15253c05e187cafb2ca505c29bf0f295fb5486827a699bdbb) returned 1 Testnet XLM to the author. | Verified through the website on Testnet. |

**Gate status: not yet independently confirmed.** The remaining direct G4 evidence is a live browser run of the random baseline alongside the attacker flow. The new cloud-attacker button should also be tested in the browser; its earlier API result is not evidence of a browser test. A new live claim requires an authorized wallet signature and Testnet stake. A no-breach result is a valid test result and must not be represented as a refutation.

## Other Phase 2 and completion items

The original brief separately calls for a keeper, indexer, REST/SSE, validated compiler, LLM attacker, reproducible evaluation harness, forward record and Freighter signing. The keeper, bounded history and monitoring have operational evidence in [STATUS.md](STATUS.md); test alert emails arrived. The cloud compiler and attacker have been exercised against the live API. The existing `eval/draft-search.mjs` evaluates local draft searches; it is not evidence that the complete requested live attacker evaluation harness and metrics exist. The full Forward Record and a fresh Freighter-specific end-to-end verification remain open. Free Render can sleep and previously returned an unexplained 502; monitoring does not guarantee uptime.
