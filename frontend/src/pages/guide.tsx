export default function Guide() {
  return <div className="guide" aria-label="Perihelion user guide">
    <div className="guide-intro">
      <p className="guide-kicker">A FIELD GUIDE TO PERIHELION</p>
      <h2>Put a strategy to the test.</h2>
      <p>Perihelion lets you make a testable claim about a trading strategy, then challenge it with simulated price paths. A smart contract checks successful challenges on Stellar Testnet.</p>
      <div className="guide-actions"><a className="guide-button" href="/arena">Start in the arena <span aria-hidden="true">↗</span></a><a className="guide-text-link" href="#how-to">Explore the guide <span aria-hidden="true">↓</span></a></div>
      <p className="guide-notice"><strong>Testnet only.</strong> This is an experiment, not financial advice. Testnet XLM has no real-world value.</p>
    </div>

    <nav className="guide-nav" aria-label="On this page"><span>ON THIS PAGE</span><a href="#how-to">Getting started</a><a href="#challenge">Challenge a claim</a><a href="#outcomes">Outcomes</a><a href="#v2">V2 &amp; bounties</a><a href="#terms">Key terms</a><a href="#limits">What to know</a></nav>

    <section className="guide-section" id="how-to"><div className="guide-section-head"><span>01 / GETTING STARTED</span><h2>From idea to claim</h2><p>Start with a simulation. Connect a wallet only when you are ready to make a Testnet claim.</p></div>
      <ol className="guide-steps"><li><span>01</span><div><h3>Draft a strategy</h3><p>In the Strategy arena, choose a sample or describe your own. Review the generated rules before using them.</p></div></li><li><span>02</span><div><h3>Challenge the draft</h3><p>Run a wallet-free simulation and watch the replay. Review the price path, equity and maximum drawdown to see where the strategy struggled.</p></div></li><li><span>03</span><div><h3>Preview and commit</h3><p>Connect a Stellar Testnet wallet, preview calibration and estimate the network fee. The current 144-tick flow shows a 1 Testnet XLM stake, a 1% loss limit and a one-hour claim window. Review the details in your wallet before signing.</p></div></li></ol>
      <a className="guide-inline-link" href="/arena">Open the Strategy arena <span aria-hidden="true">↗</span></a>
    </section>

    <section className="guide-section" id="challenge"><div className="guide-section-head"><span>02 / THE CHALLENGE</span><h2>Look for a counterexample.</h2><p>A claim is tested against price movements within its declared stress envelope. A challenger tries to find a path that pushes the strategy’s drawdown above its limit.</p></div>
      <div className="guide-columns"><article><h3>Inspect &amp; simulate</h3><p>Open Testnet claims, enter a claim ID and load it. Run the structured challenger, random baseline, cloud attacker or the five-lane showdown. These previews are read-only and do not submit a transaction.</p></article><article><h3>Review &amp; refute</h3><p>If a search finds a breach, review the path and replay. An eligible challenger can submit a separate wallet-signed refutation; the contract checks the path and replays the strategy before deciding the outcome.</p></article></div>
      <p className="guide-aside">The showdown is a single-claim demonstration with unequal search budgets, not a benchmark. Cloud results can be unavailable; use the random or structured search when that happens.</p>
      <a className="guide-inline-link" href="/claims">Inspect a claim <span aria-hidden="true">↗</span></a>
    </section>

    <section className="guide-section" id="outcomes"><div className="guide-section-head"><span>03 / THE OUTCOME</span><h2>What happens to the stake?</h2></div>
      <div className="guide-outcomes"><article><span>LIVE</span><h3>Open to challenge</h3><p>The stake stays locked while the claim is active. Anyone can run read-only previews.</p></article><article><span>REFUTED</span><h3>A valid breach is proven</h3><p>For an external refutation, 95% of the base stake goes to the challenger and 5% to the treasury. The confirmed claim appears in the Hall of Breaks.</p></article><article><span>SURVIVED</span><h3>The window expires</h3><p>If no refutation succeeds, an expiry settlement returns the stake to the author. Settlement requires a separate signed transaction.</p></article></div>
      <p className="guide-aside">An author can self-refute their own claim; the stake is returned rather than paid as a challenger reward. Network fees apply to signed transactions.</p>
      <a className="guide-inline-link" href="/hall">Visit the Hall of Breaks <span aria-hidden="true">↗</span></a>
    </section>

    <section className="guide-section" id="v2"><div className="guide-section-head"><span>04 / WHAT'S NEXT</span><h2>V2 and bounty boosts.</h2><p>A separate experimental V2 core is deployed on Stellar Testnet. The website's current claim and showdown flow still uses the existing core.</p></div>
      <div className="guide-columns"><article><h3>Existing claims</h3><p>Create and challenge Testnet claims using the steps above. The base stake follows the outcome and payout rules shown on this page.</p></article><article><h3>Experimental V2 pool</h3><p>The separate pool is deployed on Testnet and has experimental controls on the claims page. V2 claim IDs are separate from existing claims. The website does not yet create V2 claims.</p></article></div>
      <p className="guide-aside">One bounty payout has been verified on Testnet. Live refund testing and an independent security review remain outstanding. Use Testnet XLM only.</p>
    </section>

    <section className="guide-section" id="terms"><div className="guide-section-head"><span>05 / THE LANGUAGE</span><h2>A few useful terms.</h2></div><dl className="guide-glossary"><div><dt>Drawdown</dt><dd>How far strategy equity has fallen from an earlier peak. A breach occurs when the maximum drawdown is greater than the claim’s loss limit.</dd></div><div><dt>Basis points (bps)</dt><dd>A unit for percentages. 100 bps equals 1%; 10 bps equals 0.1%.</dd></div><div><dt>Calibration &amp; envelope</dt><dd>Recorded market ticks help set the permitted size of price moves. A valid challenge must stay within the claim’s path and drift limits.</dd></div><div><dt>Replay</dt><dd>The strategy is run against a price path to calculate its results. A preview is a simulation; a confirmed refutation is an on-chain transaction.</dd></div></dl></section>

    <section className="guide-section guide-closing" id="limits"><div><span>06 / IMPORTANT CONTEXT</span><h2>Survival has a boundary.</h2><p>A surviving claim means no valid refutation succeeded before expiry under that claim’s declared conditions. It does not prove a strategy is safe or predict future performance.</p><p>Recorded data can have gaps, and free hosting or cloud models may be unavailable. The V2 bounty pool remains experimental and its live outcomes need verification.</p></div><div><p>Ready to explore?</p><a className="guide-button" href="/arena">Try a strategy <span aria-hidden="true">↗</span></a><a className="guide-text-link" href="/market">View market ticks <span aria-hidden="true">↗</span></a></div></section>
  </div>;
}
