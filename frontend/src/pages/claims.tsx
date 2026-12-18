import Duel from '../Duel';
import type {Draft} from '../claimStrategy';
import type {DuelRun} from './duel';
import {useEffect, useState} from 'react';
import {Layout, LayoutContent, VStack, HStack} from '@astryxdesign/core/Layout';
import {Text, Heading} from '@astryxdesign/core/Text';
import {TextInput} from '@astryxdesign/core/TextInput';
import {Button} from '@astryxdesign/core/Button';
import {Section} from '@astryxdesign/core/Section';
import {samples} from './samples';

type Tick = {price:string; timestamp:number};
type Claim = {status:string; stake:string; step_cap:number; expires:string | number; params:{limit_bps:number; path_len:number}};
type Search = {calls:number; failed_simulations:number; best:null | {path:number[]; drawdown_bps:number}; refutation_found:boolean};
async function json<T>(url:string):Promise<T> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Request failed (${response.status})`);
  return response.json() as Promise<T>;
}
export default function Page({page}:{page:'/arena' | '/market' | '/claims' | '/docs'}) {
  const [ticks, setTicks] = useState<Tick[]>([]);
  const [claimId, setClaimId] = useState('0');
  const [claim, setClaim] = useState<Claim | null>(null);
  const [search, setSearch] = useState<Search | null>(null);
  const [description, setDescription] = useState('');
  const [draft, setDraft] = useState<Draft | null>(null);
  const [challenging, setChallenging] = useState(false);
  const [compiling, setCompiling] = useState(false);
  const [loadingTicks, setLoadingTicks] = useState(page === '/market');
  const [readingClaim, setReadingClaim] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    if (page === '/market') json<{ticks:Tick[]}>('/api/ticks').then(value => setTicks(value.ticks))
      .catch(() => setError('Unable to reach the Testnet API.')).finally(() => setLoadingTicks(false));
  }, [page]);
  async function loadClaim() {
    setReadingClaim(true);
    setError(''); setClaim(null); setSearch(null);
    try { setClaim(await json<Claim>(`/api/claims/${encodeURIComponent(claimId)}`)); }
    catch { setError('Claim could not be loaded. Check the ID and API connection.'); }
    finally { setReadingClaim(false); }
  }
  async function searchClaim() {
    setError(''); setSearch(null);
    try {
      const response = await fetch(`/api/claims/${encodeURIComponent(claimId)}/search`, {method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({seed:42,calls:5})});
      if (!response.ok) throw new Error('Search failed');
      setSearch(await response.json() as Search);
    } catch { setError('Search could not run. The claim may have expired or Testnet may be unavailable.'); }
  }
  async function compile() {
    setCompiling(true);
    setError(''); setDraft(null);
    try {
      const response = await fetch('/api/compiler', {method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({description})});
      if (!response.ok) { const failure = await response.json().catch(() => ({})) as {error?:string}; throw new Error(failure.error || `Compiler failed (${response.status})`); }
      const result = await response.json() as {strategy:Draft}; setDraft(result.strategy);
    } catch (failure) { setError(failure instanceof Error ? failure.message : 'Draft unavailable. Check the Ollama configuration and engine validator.'); }
    finally { setCompiling(false); }
  }
  async function challengeDraft(strategy = draft) {
    if (!strategy || challenging || compiling) return;
    setChallenging(true);
    setError('');
    try {
      const response = await fetch('/api/draft/challenge', {method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({strategy})});
      const result = await response.json();
      if (!response.ok) throw Error(result.error || 'Draft simulation failed.');
      if (!result.search?.best || !result.replay?.trace?.length) throw Error('The challenger returned no replay.');
      const run: DuelRun = {strategy,replay:result.replay,path:result.search.best.path,limit:result.limit_bps,cap:result.step_cap,
        completed:result.search.calls - result.search.failed_simulations,attempted:result.search.calls};
      sessionStorage.setItem('perihelion.duel', JSON.stringify(run));
      location.assign('/duel');
    } catch (failure) { setError(failure instanceof Error ? failure.message : 'Draft simulation failed.'); }
    finally { setChallenging(false); }
  }
  return <Layout content={<LayoutContent role="main"><div className="draft-workspace"><VStack gap={8} padding={8}>
    <header className="workspace-heading">
      <p>PERIHELION</p>
      <Heading level={1}>{({'/arena':'Strategy arena','/market':'Market ticks','/claims':'Testnet claims','/docs':'How it works'})[page]}</Heading>
      {page === '/arena' && <Text>Write a strategy or try a sample, then challenge it against simulated price paths.</Text>}
    </header>
    {page === '/market' && <Section><VStack gap={3}><Heading level={2}>Recorded market ticks</Heading><Text type="supporting">The recorder stores a rolling on-chain history. Gaps are possible.</Text>{loadingTicks ? <div className="page-loader" data-page="/market" role="status">Reading recorded prices…</div> : ticks.length ? <><Text>Observations: {ticks.length}</Text><Text>Latest raw price: {ticks[ticks.length-1].price}</Text><Text>Latest timestamp: {new Date(ticks[ticks.length-1].timestamp * 1000).toISOString()}</Text></> : <Text>No ticks loaded.</Text>}</VStack></Section>}
    {page === '/docs' && <section className="strategy-panel">
      <h2>Reading a duel</h2>
      <p>The challenger starts with 20 recorded market ticks and tests 40 simulated price paths. The duel plays the path with the highest drawdown.</p>
      <p>Drawdown measures how far equity fell from its prior peak. The first tick above the declared limit is the breach. The rule listed there is the first rule that matched on that tick.</p>
      <a className="arena-link" href="/arena">Try a strategy</a>
    </section>}
    {page === '/arena' && <section className="strategy-panel" aria-labelledby="strategy-heading">
      <VStack gap={3}>
        <h2 id="strategy-heading">Draft a strategy</h2>
        <div className="sample-strategies" aria-label="Sample strategies">
          {samples.map(sample => <Button key={sample.name} label={`Try ${sample.name}`} isDisabled={challenging || compiling}
            clickAction={() => {setDescription(sample.description);setDraft(sample.strategy);return challengeDraft(sample.strategy);}}/>)}
        </div>
        <TextInput label="Strategy description" value={description} onChange={setDescription}/>
        <Button label="Generate draft" clickAction={compile} isDisabled={!description.trim() || challenging || compiling}/>
        {(compiling || challenging) && <div className="page-loader" data-page="/arena" role="status">{compiling ? 'Compiling strategy…' : 'Searching 40 price paths…'}</div>}
        {draft && <>
          <details className="strategy-code"><summary>Review generated rules</summary><pre>{JSON.stringify(draft,null,2)}</pre></details>
          <Button label="Challenge draft and watch" variant="primary" clickAction={() => challengeDraft()} isDisabled={challenging}/>
          <Text type="supporting">Wallet-free simulation · 20 recorded warmup ticks · 24 steps · 3% drawdown limit</Text>
        </>}
      </VStack>
    </section>}
    {page === '/claims' && <Section><VStack gap={3}><Heading level={2} id="attack-room">Inspect a claim</Heading><Text type="supporting">Read the current state from the frozen Testnet contract.</Text><HStack gap={2}><TextInput label="Claim ID" value={claimId} onChange={setClaimId}/><Button label="Load claim" variant="primary" clickAction={loadClaim}/></HStack>{readingClaim && <div className="page-loader" data-page="/claims" role="status">Looking up the claim…</div>}{claim && <VStack gap={1}><Text>Status: {claim.status}</Text><Text>Expires: {new Date(Number(claim.expires)*1000).toISOString()}</Text><Text>Stake: {claim.stake} stroops</Text><Text>Step cap: {claim.step_cap} bps</Text><Text>Limit: {claim.params.limit_bps} bps · {claim.params.path_len} steps</Text><Button label="Run challenger and watch" clickAction={searchClaim}/><Text type="supporting">Five read-only simulations with seed 42; no transaction is submitted.</Text></VStack>}{search && <VStack gap={1}><Text>Simulations: {search.calls} · failed: {search.failed_simulations}</Text><Text>{search.best ? `Best simulated drawdown: ${search.best.drawdown_bps} bps` : 'No successful simulation.'}</Text>{search.best && <Text>Path: {search.best.path.join(', ')}</Text>}<Text>{search.refutation_found ? 'Counterexample found in simulation; not submitted.' : 'No counterexample found in these simulations.'}</Text></VStack>}{claim && <Duel key={`${claimId}:${JSON.stringify(search?.best?.path ?? [])}`} id={claimId} path={search?.best?.path ?? Array(claim.params.path_len).fill(0)} limit={claim.params.limit_bps} cap={claim.step_cap} autoPlay={!!search?.best}/>}</VStack></Section>}
    {error && <Text color="secondary">{error}</Text>}
  </VStack></div></LayoutContent>}/>;
}

