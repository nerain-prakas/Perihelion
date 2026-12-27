# G4 evidence checklist

## Source and gate

The original Perihelion build brief (the user-provided `Pasted text.txt` in the earlier “Build Perihelion MVP” conversation) defines G4 as: **“the full browser flow works with at least one attacker plus the baseline.”** The items below unpack that criterion using the same brief's Phase 2 and definition-of-done requirements. Separate production-readiness concerns should not be presented as additional wording from the G4 criterion.

| Requirement | Evidence | Status |
| --- | --- | --- |
| Browser creates a real calibrated claim and signs it | [Claim 2 creation](https://stellar.expert/explorer/testnet/tx/0c318db0c3bb4ac6d98d4ec8a1a5eb69b0f5c4db49b94a0800ddc3cdac3f8f5e), 144 real ticks and Varial signing. | Verified on Testnet; Freighter specifically is not demonstrated by this transaction. |
| At least one attacker runs from the browser and produces a contract-checked result | A structured challenger was used through the website for [claim 1 and its refutation](https://stellar.expert/explorer/testnet/tx/a947b299a7c88199a457f1839be438218034f0288bcf7836f6c87074f2aa32a0), and completed 5/5 paths on claim 3. The cloud attacker previously produced a live contract-checked result for claim 2 through the API. | Structured browser attacker verified; both cloud-attacker attempts on claim 3 returned an empty model response. |
| Random baseline works in the full browser flow | On December 27, the browser ran the seeded random baseline on newly signed claim 3: 5/5 paths completed, best drawdown 53 bps against a 100 bps limit. | Verified through the website on Testnet. |
| A separate challenger can sign a refutation and receive the payout | [Claim 1 refutation](https://stellar.expert/explorer/testnet/tx/a947b299a7c88199a457f1839be438218034f0288bcf7836f6c87074f2aa32a0) sent 0.95 Testnet XLM to the challenger and 0.05 to the treasury. | Verified through the website on Testnet. |
| Expired claim can be settled | [Claim 2 settlement](https://stellar.expert/explorer/testnet/tx/4c4ab2456e700eb15253c05e187cafb2ca505c29bf0f295fb5486827a699bdbb) returned 1 Testnet XLM to the author. | Verified through the website on Testnet. |

**Gate status: the literal G4 browser criterion is met with the structured challenger as the attacker.** On newly signed [claim 3](https://stellar.expert/explorer/testnet/tx/dcdad16b968a4497754ae56dbd2a96e717a315157c63981f5d17fa93f9018402), the browser completed 5/5 structured paths (50 bps maximum drawdown) and 5/5 random paths (53 bps), both below the 100 bps limit; neither result was submitted as a refutation. The earlier website claim 1 demonstrates signed refutation and payout. Claim 3 remains live with 1 Testnet XLM locked until it expires at 13:01:30 UTC on December 27, after which it requires settlement.

**Cloud-attacker browser test failed:** the browser reported `OpenRouter returned no content` on the initial attempt and one retry. A cloud attacker had succeeded earlier through the API on claim 2, but the current browser test did not succeed, and the cause of the empty response is not established. The structured challenger is the working fallback for the literal G4 criterion; the Phase 2 LLM-attacker browser flow is still incomplete. This scoped result is not a claim that the complete project or production reliability is finished.

## Other Phase 2 and completion items

The original brief separately calls for a keeper, indexer, REST/SSE, validated compiler, LLM attacker, reproducible evaluation harness, forward record and Freighter signing. The keeper, bounded history and monitoring have operational evidence in [STATUS.md](STATUS.md); test alert emails arrived. The cloud compiler and attacker have been exercised against the live API. The existing `eval/draft-search.mjs` evaluates local draft searches; it is not evidence that the complete requested live attacker evaluation harness and metrics exist. The full Forward Record and a fresh Freighter-specific end-to-end verification remain open. Free Render can sleep and previously returned an unexplained 502; monitoring does not guarantee uptime.
