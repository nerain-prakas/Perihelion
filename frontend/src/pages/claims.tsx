import Duel from '../Duel';
import HallScene from '../HallScene';
import ShowdownBlackHole from '../ShowdownBlackHole';
import Guide from './guide';
import BountyV2 from '../bountyV2';
import {showdownThreat} from '../showdownThreat.mjs';
import {showdownWinner} from '../showdownWinner.mjs';
import {describeCondition, toContractStrategy, type Draft} from '../claimStrategy';
import {accountFunds, claimClient, connectWallet, friendbot, xlm} from '../claimWallet';
import type {DuelRun} from './duel';
import {useEffect, useRef, useState} from 'react';
import {Layout, LayoutContent, VStack, HStack} from '@astryxdesign/core/Layout';
import {Text, Heading} from '@astryxdesign/core/Text';
import {TextInput} from '@astryxdesign/core/TextInput';
import {Button} from '@astryxdesign/core/Button';
import {Section} from '@astryxdesign/core/Section';
import {samples} from './samples';

type Tick = {price:string; timestamp:number};
type Claim = {author:string; calibration_note?:string; path?:number[]; status:string; stake:string; step_cap:number; expires:string | number; params:{limit_bps:number; path_len:number}};
const claimParams = {k:3, path_len:24, drift_bps:200, limit_bps:300};
const stake = 10_000_000n;
const duration = 3600n;
type CommitTransaction = Awaited<ReturnType<Awaited<ReturnType<typeof claimClient>>['commit_claim']>>;
type CommitQuote = {
  draft:Draft; funds:Awaited<ReturnType<typeof accountFunds>>;
  transaction?:CommitTransaction; fee?:bigint; resource?:bigint;
  instructions?:number; readBytes?:number; writeBytes?:number;
};
type RaceEvent = {attacker:string; type:'started'|'progress'|'finished'|'error'; completed:number; total:number; failed_simulations?:number; best?:{path:number[]; drawdown_bps:number} | null; first_break_call?:number | null; time_to_first_break_ms?:number | null; error?:string};
type Search = {source:string; calls:number; failed_simulations:number; best:null | {path:number[]; drawdown_bps:number}; refutation_found:boolean};
async function json<T>(url:string):Promise<T> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Request failed (${response.status})`);
  return response.json() as Promise<T>;
}
export default function Page({page}:{page:'/arena' | '/market' | '/claims' | '/hall' | '/docs'}) {
  const [hallStart, setHallStart] = useState(0);
  const [hall, setHall] = useState<[string | number, Claim][] | null>(null);
  const [hallLoading, setHallLoading] = useState(false);
  const [ticks, setTicks] = useState<Tick[]>([]);
  const [tickReport, setTickReport] = useState<{stale:boolean; gapCount:number; contiguousTicks:number; snapshotsAvailable:number} | null>(null);
  const [claimId, setClaimId] = useState(() => new URLSearchParams(location.search).get('id') ?? '0');
  const [claim, setClaim] = useState<Claim | null>(null);
  const [search, setSearch] = useState<Search | null>(null);
  const [race, setRace] = useState<Record<string, RaceEvent>>({});
  const [racing, setRacing] = useState(false);
  const raceAbort = useRef<AbortController | null>(null);
  const observedClaim = useRef<{id:string; status:string} | null>(null);
  useEffect(() => {
    if (!claim) return;
    const previous = observedClaim.current;
    if (previous?.id === claimId && previous.status === 'Live' && claim.status === 'Refuted') window.dispatchEvent(new CustomEvent('perihelion:refute'));
    observedClaim.current = {id:claimId, status:claim.status};
  }, [claim, claimId]);
  useEffect(() => () => { raceAbort.current?.abort(); window.dispatchEvent(new CustomEvent('perihelion:threat', {detail:{threat:0}})); }, []);
  const [description, setDescription] = useState('');
  const [draft, setDraft] = useState<Draft | null>(null);
  const [challenging, setChallenging] = useState(false);
  const [compiling, setCompiling] = useState(false);
  const [loadingTicks, setLoadingTicks] = useState(page === '/market');
  const [readingClaim, setReadingClaim] = useState(false);
  const [error, setError] = useState('');
  const [wallet, setWallet] = useState('');
  const [busy, setBusy] = useState(false);
  const [commitQuote, setCommitQuote] = useState<CommitQuote>();
  const [fundingError, setFundingError] = useState(false);
  const [receipt, setReceipt] = useState<{hash:string; message:string; id?:string}>();
  const [signing, setSigning] = useState(false);
  const receiptHeading = useRef<HTMLHeadingElement>(null);
  useEffect(() => { if (receipt) receiptHeading.current?.focus(); }, [receipt]);
  const [calibration, setCalibration] = useState<{draft:Draft; cap:number; window:number; gap:boolean; latest:number}>();
  const [adversarial, setAdversarial] = useState('');
  const expired = !!claim && claim.status === 'Live' && Number(claim.expires)*1000 <= Date.now();
  const raceIds = ['random-42','random-1729','random-65537','structured','cloud'];
  const raceLabel = (id:string) => id.startsWith('random-') ? `Random seed ${id.slice(7)}` : id === 'structured' ? 'Structured challenger' : 'Cloud attacker';
  const raceComplete = raceIds.every(id => race[id]?.type === 'finished' && !race[id]?.failed_simulations);
  const raceLeader = raceIds.map(id => race[id]).filter((item): item is RaceEvent & {best:NonNullable<RaceEvent['best']>} => !!item?.best)
    .sort((a,b) => b.best.drawdown_bps - a.best.drawdown_bps)[0];
  const winner = showdownWinner(raceIds.map(id => race[id]).filter(Boolean));


  async function act(action:() => Promise<void>) {
    setBusy(true);
    setError('');
    setFundingError(false);
    try { await action(); }
    catch (cause) {
      const message = cause instanceof Error ? cause.message : 'Testnet action failed.';
      const insufficient = /insufficient.*(?:fee|funds|balance)|(?:tx|op)Insufficient(?:Balance|Funds)|tx_insufficient_balance/i.test(message);
      setFundingError(insufficient);
      setError(insufficient ? 'Your Testnet wallet has insufficient XLM for this transaction. Fund it, then refresh the estimate.' : message);
    }
    finally { setBusy(false); }
  }

  async function previewCalibration(strategy:Draft) {
    setCommitQuote(undefined);
    const [deployment, {ticks:recorded}] = await Promise.all([
      json<{window:number|null}>('/api/deployment'), json<{ticks:Tick[]}>('/api/ticks'),
    ]);
    if (!deployment.window || recorded.length < deployment.window) throw Error('Calibration window unavailable.');
    const window = recorded.slice(-deployment.window);
    let maximum = 0n;
    let gap = false;
    for (let index = 1; index < window.length; index++) {
      const previous = BigInt(window[index-1].price);
      const delta = BigInt(window[index].price) - previous;
      const move = (delta < 0n ? -delta : delta)*10000n/previous;
      if (move > maximum) maximum = move;
      gap ||= window[index].timestamp - window[index-1].timestamp > 450;
    }
    setCalibration({draft:strategy, cap:Number(maximum)*claimParams.k, window:deployment.window, gap, latest:window.at(-1)!.timestamp});
  }

  async function previewCommit(strategy:Draft) {
    setCommitQuote(undefined);
    const funds = await accountFunds(wallet);
    setCommitQuote({draft:strategy, funds});
    if (funds.missing || funds.balance <= funds.reserve + funds.liabilities + stake) return;
    const client = await claimClient(wallet);
    const params = {...claimParams, limit_bps:calibration?.window === 144 ? 100 : claimParams.limit_bps};
    const transaction = await client.commit_claim({author:wallet, rules:toContractStrategy(strategy), params, stake, duration});
    const {transactionData} = transaction.simulationData;
    if (!transaction.built) throw Error('Testnet did not return a transaction fee estimate.');
    const resources = transactionData.resources();
    setCommitQuote({
      draft:strategy, funds, transaction, fee:BigInt(transaction.built.fee),
      resource:BigInt(transactionData.resourceFee().toString()),
      instructions:resources.instructions(), readBytes:resources.diskReadBytes(), writeBytes:resources.writeBytes(),
    });
  }

  async function transact(action:'commit'|'refute'|'settle') {
    let transaction;
    if (action === 'commit') {
      if (!draft || commitQuote?.draft !== draft || !commitQuote.transaction || commitQuote.fee === undefined) throw Error('Refresh the fee estimate before signing.');
      const funds = await accountFunds(wallet);
      if (funds.missing || funds.balance < funds.reserve + funds.liabilities + stake + commitQuote.fee) {
        setCommitQuote({...commitQuote, funds});
        throw Error('Insufficient Testnet XLM for the stake, fee and account reserve.');
      }
      transaction = commitQuote.transaction;
      setCommitQuote(undefined);
    } else {
      const client = await claimClient(wallet);
      const funds = await accountFunds(wallet);
      if (funds.missing || funds.balance <= funds.reserve + funds.liabilities) throw Error('Insufficient Testnet XLM for the fee and account reserve.');
      transaction = action === 'refute'
        ? await client.refute({id:BigInt(claimId),attacker:wallet,path:search!.best!.path})
        : await client.settle_expiry({id:BigInt(claimId)});
      if (!transaction.built || funds.balance < funds.reserve + funds.liabilities + BigInt(transaction.built.fee)) throw Error('Insufficient Testnet XLM for the fee and account reserve.');
    }
    setSigning(true);
    let sent;
    try { sent = await transaction.signAndSend(); }
    finally { setSigning(false); }
    const hash = sent.sendTransactionResponse?.hash;
    if (!hash || sent.getTransactionResponse?.status !== 'SUCCESS') throw Error('Testnet did not confirm this transaction.');
    if (action === 'refute') { window.dispatchEvent(new CustomEvent('perihelion:refute')); observedClaim.current = {id:claimId, status:'Refuted'}; }
    setReceipt(action === 'commit' ? {hash, message:'Claim committed', id:String(sent.result)}
      : {hash, message:action === 'refute' ? (claim?.author === wallet ? 'Claim self-refuted · stake returned' : `Claim refuted at ${sent.result} bps · payout sent`) : 'Expired claim settled'});
    if (action !== 'commit') await loadClaim();
  }
  useEffect(() => {
    if (page === '/market') json<{ticks:Tick[]; report:{stale:boolean; gapCount:number; contiguousTicks:number; snapshotsAvailable:number}}>('/api/history').then(value => {setTicks(value.ticks); setTickReport(value.report);})
      .catch(() => setError('Unable to reach the Testnet API.')).finally(() => setLoadingTicks(false));
  }, [page]);
  useEffect(() => {
    if (page !== '/hall') return;
    let active = true;
    setHallLoading(true); setError(''); setHall(null);
    json<{claims:[string | number, Claim][]}>('/api/hall?start=' + hallStart + '&limit=20')
      .then(result => { if (active) setHall(result.claims); })
      .catch(() => { if (active) setError('The Hall could not be loaded. Check the Testnet API connection.'); })
      .finally(() => { if (active) setHallLoading(false); });
    return () => { active = false; };
  }, [page, hallStart]);
  async function loadClaim() {
    setReadingClaim(true);
    raceAbort.current?.abort(); setRace({}); window.dispatchEvent(new CustomEvent('perihelion:threat', {detail:{threat:0}}));
    setError(''); setClaim(null); setSearch(null);
    try { setClaim(await json<Claim>(`/api/claims/${encodeURIComponent(claimId)}`)); }
    catch { setError('Claim could not be loaded. Check the ID and API connection.'); }
    finally { setReadingClaim(false); }
  }
  async function runShowdown() {
    if (!claim || racing) return;
    const controller = new AbortController(); raceAbort.current = controller;
    setRacing(true); setRace({}); setError('');
    window.dispatchEvent(new CustomEvent('perihelion:threat', {detail:{threat:0}}));
    try {
      const response = await fetch(`/api/claims/${encodeURIComponent(claimId)}/showdown`, {method:'POST', headers:{'Content-Type':'application/json'}, body:'{}', signal:controller.signal});
      if (!response.ok || !response.body) throw new Error('Showdown could not start. Check that the claim is live and Testnet is available.');
      const reader = response.body.getReader(), decoder = new TextDecoder();
      let buffer = '', highest = 0;
      const terminal = new Set<string>();
      while (true) {
        const {value, done} = await reader.read();
        buffer += decoder.decode(value, {stream:!done});
        const lines = buffer.split('\n'); buffer = lines.pop() || '';
        for (const line of lines) if (line.startsWith('data: ')) {
          const event = JSON.parse(line.slice(6)) as RaceEvent;
          if (event.type === 'finished' || event.type === 'error') terminal.add(event.attacker);
          setRace(previous => ({...previous,[event.attacker]:{...previous[event.attacker],...event}}));
          if (event.best) { const next = showdownThreat(highest, event.best.drawdown_bps, claim.params.limit_bps); highest = next.highest; window.dispatchEvent(new CustomEvent('perihelion:threat', {detail:{threat:next.threat}})); }
        }
        if (done) { if (terminal.size !== 5) throw new Error('Showdown interrupted; incomplete results are unknown.'); break; }
      }
    } catch (failure) { if (!controller.signal.aborted) setError(failure instanceof Error ? failure.message : 'Showdown interrupted; incomplete results are unknown.'); }
    finally { if (raceAbort.current === controller) { raceAbort.current = null; setRacing(false); } }
  }
  async function searchClaim(mode:'structured'|'baseline'|'cloud') {
    setError(''); setSearch(null);
    try {
      const endpoint = mode === 'cloud' ? 'llm-search' : 'search';
      const response = await fetch(`/api/claims/${encodeURIComponent(claimId)}/${endpoint}`, {method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify(mode === 'cloud' ? {} : {seed:42,calls:5,mode})});
      if (!response.ok) {
        const failure = await response.json().catch(() => ({})) as {error?:string};
        throw new Error(failure.error || 'Search could not run. The claim may have expired or Testnet may be unavailable.');
      }
      if (mode === 'cloud') {
        const result = await response.json() as {path:number[]; drawdown_bps:number; refutation_found:boolean};
        setSearch({source:'Cloud attacker', calls:1, failed_simulations:0, best:{path:result.path, drawdown_bps:result.drawdown_bps}, refutation_found:result.refutation_found});
      } else {
        const result = await response.json() as Omit<Search, 'source'>;
        setSearch({...result, source:mode === 'baseline' ? 'Random baseline' : 'Structured challenger'});
      }
    } catch (failure) {
      const message = failure instanceof Error ? failure.message : 'Search could not run.';
      setError(mode === 'cloud' ? `${message} You can still run the structured challenger or random baseline.` : message);
    }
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
        completed:result.search.calls - result.search.failed_simulations,attempted:result.search.calls,
        baseline:result.baseline, structured:result.structured, warmupSource:result.warmup_source, warmupTimestamp:result.warmup_timestamp};
      sessionStorage.setItem('perihelion.duel', JSON.stringify(run));
      location.assign('/duel');
    } catch (failure) { setError(failure instanceof Error ? failure.message : 'Draft simulation failed.'); }
    finally { setChallenging(false); }
  }
  const quote = commitQuote?.draft === draft ? commitQuote : undefined;
  const required = quote ? stake + quote.funds.reserve + quote.funds.liabilities + (quote.fee ?? 0n) : 0n;
  const needsFunding = !!quote && (quote.funds.missing || quote.funds.balance < required || (quote.fee === undefined && quote.funds.balance === required));
  const workspace = <div className={page === '/arena' ? 'draft-workspace arena-workspace' : 'draft-workspace'} data-workspace={page}><VStack gap={8} padding={8}>
    <div className={page === '/arena' || page === '/claims' ? 'workspace-masthead workspace-flythrough' : 'workspace-masthead'}>
    <header className={page === '/hall' ? 'workspace-heading hall-heading' : page === '/arena' || page === '/claims' ? 'workspace-heading arena-workspace-hero' : 'workspace-heading'}>
      {page === '/hall' ? <HallScene/> : (page === '/arena' || page === '/claims') && <HallScene decorative/>}
      <div className="heading-content">
      <p>PERIHELION</p>
      <Heading level={1}>{({'/arena':'Strategy arena','/market':'Market ticks','/claims':'Testnet claims','/hall':'Hall of Breaks','/docs':'How it works'})[page]}</Heading>
      {page === '/arena' && <Text>Write a strategy or try a sample, then challenge it against simulated price paths.</Text>}
      {page === '/hall' && <Text>Explore claims challenged on Stellar Testnet.</Text>}
      {page === '/hall' && <p>3D environment · Interactive archive</p>}
      {(page === '/arena' || page === '/claims') && <a className="flythrough-skip" href={page === '/arena' ? '#strategy-heading' : '#attack-room'}>{page === '/arena' ? 'Draft a strategy' : 'Inspect a claim'} <span aria-hidden="true">↓</span></a>}
      </div>
    </header>
    </div>
    {page === '/market' && <Section><VStack gap={3}><Heading level={2}>Recorded market ticks</Heading><Text type="supporting">Saved rolling Testnet history. Gaps are possible.</Text>{loadingTicks ? <div className="page-loader" data-page="/market" role="status">Reading recorded prices…</div> : ticks.length ? <><Text>Observations: {ticks.length}</Text><Text>Latest raw price: {ticks[ticks.length-1].price}</Text><Text>Latest timestamp: {new Date(ticks[ticks.length-1].timestamp * 1000).toISOString()}</Text>{tickReport && <><Text>Data status: {tickReport.stale ? 'Stale' : 'Fresh'}</Text><Text>Recorded gaps: {tickReport.gapCount} · Ticks since latest gap: {tickReport.contiguousTicks} · Snapshots available: {tickReport.snapshotsAvailable}/2</Text></>}</> : <Text>No ticks loaded.</Text>}</VStack></Section>}
    {page === '/hall' && <section className="strategy-panel">
      <h2>Refuted claims</h2>
      <p>Each page scans 20 claim IDs on the Testnet contract.</p>
      {hallLoading ? <div className="page-loader" role="status">Loading claims…</div> : hall && (hall.length ? hall.map(([id, item]) => <article key={String(id)}>
        <h3>Claim {String(id)}</h3><p>Status: {item.status} · Drawdown limit: {(item.params.limit_bps / 100).toFixed(2)}%</p>
        {item.calibration_note && <p>{item.calibration_note}</p>}
        <a className="arena-link" href={'/claims?id=' + encodeURIComponent(String(id))}>Inspect claim</a>
      </article>) : <p>No refuted claims in this range.</p>)}
      <div className="sample-strategies"><Button label="Previous" isDisabled={hallStart === 0 || hallLoading} clickAction={() => setHallStart(Math.max(0, hallStart - 20))}/><Text>Claim IDs {hallStart}–{hallStart + 19}</Text><Button label="Next" isDisabled={hallLoading} clickAction={() => setHallStart(hallStart + 20)}/></div>
    </section>}
    {page === '/docs' && <Guide/>}
    {(page === '/arena' || page === '/claims') && <section className="workspace-wallet">
      {wallet ? <Text>Connected to Testnet · {wallet.slice(0, 3)}…{wallet.slice(-3)}</Text> :
        <Button label="Connect Stellar wallet" isDisabled={busy} clickAction={() => act(async () => setWallet(await connectWallet()))}/>}
      {signing && <p className="wallet-signing-status" role="status">Approve in your wallet and wait for Testnet confirmation.</p>}
    </section>}
    {page === '/arena' && <section className="strategy-panel" aria-labelledby="strategy-heading">
      <VStack gap={3}>
        <h2 id="strategy-heading">Draft a strategy</h2>
        <div className="sample-strategies" aria-label="Sample strategies">
          {samples.map(sample => <Button key={sample.name} label={`Use ${sample.name}`} isDisabled={challenging || compiling}
            clickAction={() => {setDescription(sample.description);setDraft(sample.strategy);setCalibration(undefined);setError('');}}/>)}
        </div>
        <TextInput label="Strategy description" value={description} isDisabled={compiling || challenging} onChange={value => {
          setDescription(value); setDraft(null); setCalibration(undefined); setError('');
        }}/>
        <Button label="Generate draft" clickAction={compile} isDisabled={!description.trim() || challenging || compiling}/>
        {(compiling || challenging) && <div className="page-loader" data-page="/arena" role="status">{compiling ? 'Compiling strategy…' : 'Searching 40 price paths…'}</div>}
        {draft && <>
          <section className="strategy-code" aria-label="Draft rules">
            {draft.rules.length ? <ol>{draft.rules.map((rule, i) => <li key={i}>Target {rule.target / 100}% when {describeCondition(rule.when)}.</li>)}</ol> : <p>Hold cash throughout the replay.</p>}
            <details><summary>View strategy JSON</summary><pre>{JSON.stringify(draft,null,2)}</pre></details>
          </section>
          <Button label="Challenge draft and watch" variant="primary" clickAction={() => challengeDraft()} isDisabled={challenging}/>
          <Button label="Preview claim calibration" isDisabled={busy || challenging} clickAction={() => act(() => previewCalibration(draft))}/>
          {calibration?.draft === draft && <div>
            <p>Read-only Testnet estimate · {calibration.window < 144 ? 'short-window demo calibration' : 'real-data calibration'} · {calibration.window} ticks · {calibration.cap} bps step cap</p>
            {calibration.gap && <p>Calibration includes a known keeper gap.</p>}
            <p>Latest tick {new Date(calibration.latest*1000).toISOString()} · 1 Testnet XLM stake · {calibration.window === 144 ? 100 : claimParams.limit_bps} bps loss limit · unlock eligible one hour after confirmation</p>
            {Date.now() - calibration.latest*1000 > 900000 && <p>The latest tick is over 15 minutes old. Refresh calibration after the recorder updates.</p>}
            <Button label="Estimate network fee" isDisabled={!wallet || busy || challenging || Date.now() - calibration.latest*1000 > 900000} clickAction={() => act(() => previewCommit(draft))}/>
            {quote && <div aria-live="polite">
              <p>Balance {xlm(quote.funds.balance)} XLM · Reserve {xlm(quote.funds.reserve)} XLM{quote.funds.liabilities > 0n && ` · Selling liabilities ${xlm(quote.funds.liabilities)} XLM`}</p>
              {quote.fee !== undefined && quote.resource !== undefined && <>
                <p>Network fee ≈ {xlm(quote.fee)} XLM + stake {xlm(stake)} XLM = total {xlm(quote.fee + stake)} XLM</p>
                <p>Inclusion {xlm(quote.fee - quote.resource)} XLM · Resource budget {xlm(quote.resource)} XLM including any rent</p>
                <p>{quote.instructions?.toLocaleString()} CPU instructions · {quote.readBytes} disk read bytes · {quote.writeBytes} write bytes</p>
              </>}
              <p>Minimum balance {quote.fee === undefined ? 'before the network fee' : 'including the network fee'} is {xlm(required)} XLM.</p>
              {needsFunding && <p>Insufficient Testnet XLM. <a href={friendbot(wallet)} target="_blank" rel="noreferrer">Fund with Friendbot</a></p>}
            </div>}
            <Button label="Sign and commit claim" isDisabled={!wallet || !quote?.transaction || needsFunding || busy || challenging || Date.now() - calibration.latest*1000 > 900000} clickAction={() => act(() => transact('commit'))}/>
          </div>}
          <Text type="supporting">Wallet-free simulation · 20 recorded warmup ticks · 24 steps · 3% drawdown limit</Text>
        </>}
      </VStack>
    </section>}
    {page === '/claims' && <section className="claim-workbench" aria-labelledby="attack-room"><VStack gap={3}><Heading level={2} id="attack-room">Inspect a claim</Heading><Text type="supporting">Read the current state from the frozen Testnet contract.</Text><HStack gap={2}><TextInput label="Claim ID" value={claimId} isDisabled={busy || readingClaim} onChange={value => {raceAbort.current?.abort(); setRace({}); window.dispatchEvent(new CustomEvent('perihelion:threat', {detail:{threat:0}})); setClaimId(value);setClaim(null);setSearch(null);setAdversarial('');}}/><Button label="Load claim" isDisabled={busy || readingClaim} variant="primary" clickAction={loadClaim}/></HStack>{readingClaim && <div className="page-loader" data-page="/claims" role="status">Looking up the claim…</div>}<ShowdownBlackHole/>{claim && <VStack gap={1}><Text>Status: {expired ? 'Expired · ready to settle' : claim.status}</Text>{claim.calibration_note && <Text>{claim.calibration_note}</Text>}<Text>Expires: {new Date(Number(claim.expires)*1000).toISOString()}</Text><Text>Stake: {claim.stake} stroops</Text><Text>Step cap: {claim.step_cap} bps</Text><Text>Limit: {claim.params.limit_bps} bps · {claim.params.path_len} steps</Text><HStack gap={2}>
      {claim.status === 'Live' && !expired && <>
        <Button label={racing ? "Showdown running…" : "Run live showdown"} clickAction={runShowdown} isDisabled={busy || racing}/>
        <Button label="Run structured challenger" clickAction={() => act(() => searchClaim('structured'))} isDisabled={busy}/>
        <Button label="Run random baseline" clickAction={() => act(() => searchClaim('baseline'))} isDisabled={busy}/>
        <Button label="Run cloud attacker" clickAction={() => act(() => searchClaim('cloud'))} isDisabled={busy}/>
      </>}
      {expired && <Button label="Settle expired claim" clickAction={() => act(() => transact('settle'))} isDisabled={!wallet || busy}/>}
      </HStack>
      {Object.keys(race).length > 0 && <section aria-label="Showdown progress" aria-live="polite">
        <h3>Live attacker showdown</h3>
        <p>Read-only contract previews · Random and structured: five paths each · Cloud: one proposal, up to two model attempts. Budgets differ; this is one claim, not a general comparison.</p>
        <aside className="claim-verdict" role="status">
          <h4>{raceComplete ? (winner.elapsed !== null ? 'Showdown winner' : raceLeader && raceLeader.best.drawdown_bps > claim.params.limit_bps ? 'Breach timing unavailable' : 'No breach in tested paths') : racing ? 'Showdown in progress' : 'Showdown incomplete'}</h4>
          {raceComplete && winner.elapsed !== null && <p>Fastest first breach: {winner.ids.map(raceLabel).join(' / ')} · {winner.elapsed} ms</p>}
          {raceLeader && <p>Highest observed drawdown: {raceIds.filter(id => race[id]?.best?.drawdown_bps === raceLeader.best.drawdown_bps).map(raceLabel).join(' / ')} · {(raceLeader.best.drawdown_bps / 100).toFixed(2)}%{raceLeader.best.drawdown_bps > claim.params.limit_bps ? ' · breach found' : ''}</p>}
          {!raceComplete && <p>Some lanes are pending or unavailable, so the final comparison is unknown.</p>}
        </aside>
        {raceIds.map(id => { const item = race[id]; return <article key={id}>
          <h4>{raceLabel(id)}</h4>
          <p>{!item ? 'Waiting to start' : `${item.type} · previews attempted ${item.completed}/${item.total}${item.failed_simulations ? ` · ${item.failed_simulations} failed` : ''}`}</p>
          <progress max={item?.total ?? (id === 'cloud' ? 1 : 5)} value={item?.completed ?? 0} aria-label={`${raceLabel(id)} previews attempted`}/>
          <p>Claim loss limit: {(claim.params.limit_bps / 100).toFixed(2)}%</p>
          {item?.best && <p>Best drawdown {(item.best.drawdown_bps / 100).toFixed(2)}% · {item.best.drawdown_bps > claim.params.limit_bps ? 'Breach found' : 'No breach in completed paths'}</p>}
          {item?.first_break_call != null && <p>First breach: preview {item.first_break_call} · {item.time_to_first_break_ms} ms</p>}
          {item?.error && <p>{item.error}</p>}
        </article>; })}
        <p>No transaction is submitted by this showdown.</p>
      </section>}
      {claim.status === 'SelfRefuted' && <p role="status">The author closed this claim and received the stake back. You can watch the stored refutation below.</p>}
      {claim.status === 'Refuted' && <aside className="claim-verdict" data-outcome="breach">
        <p className="verdict-source">Confirmed on Stellar Testnet</p>
        <h2>Claim refuted</h2>
        <p>The challenger payout was released. The replay can show the exact path recorded by the contract.</p>
      </aside>}
      {claim.status !== 'Live' && claim.status !== 'SelfRefuted' && claim.status !== 'Refuted' && <Text>This claim is closed.</Text>}
      {claim.status !== 'Live' && <a className="arena-link" href="/arena">Draft a new claim →</a>}
      {claim.status === 'Live' && !expired && <Text type="supporting">Read-only Testnet simulation · five paths per baseline or structured search · one cloud proposal</Text>}
      <Button label="Simulate an out-of-envelope step" isDisabled={!wallet || busy} clickAction={() => act(async () => {
        setAdversarial('');
        const client = await claimClient(wallet);
        const path = [claim.step_cap + 1,0,0,0,0,0,0,0];
        try { await client.preview({id:BigInt(claimId),path}); }
        catch (cause) {
          setAdversarial(`Read-only Testnet simulation failed for a ${path[0]} bps step against a ${claim.step_cap} bps cap. ${cause instanceof Error ? cause.message : ''}`);
          return;
        }
        setAdversarial('Unexpected result. The out-of-envelope simulation succeeded.');
      })}/>
      {adversarial && <Text>{adversarial}</Text>}
      </VStack>}{search && claim && <section className="claim-verdict" data-outcome={search.best ? (search.refutation_found ? 'breach' : 'within') : 'unavailable'}>
      <div role="status">
        <p className="verdict-source">{search.source} · Read-only Testnet simulation</p>
        <h2>{search.best ? (search.refutation_found ? 'Breach found' : 'No breach in tested paths') : 'No paths completed'}</h2>
        {search.best && <dl className="verdict-metrics">
          <div><dt>Peak drawdown</dt><dd>{(search.best.drawdown_bps / 100).toFixed(2)}%</dd></div>
          <div><dt>Claim limit</dt><dd>{(claim.params.limit_bps / 100).toFixed(2)}%</dd></div>
          <div><dt>Paths tested</dt><dd>{search.calls - search.failed_simulations}/{search.calls}</dd></div>
        </dl>}
      </div>
      {search.best && <details><summary>View exact price path</summary><p>{search.best.path.join(', ')} bps</p></details>}
      {search.refutation_found && search.best && <>
        <p>Submitting this path sends a Testnet transaction. A confirmed refutation pays the challenger if they use a different account from the author.</p>
        {wallet === claim?.author && <Text>Your wallet authored this claim. Submitting from it returns the stake. Connect a different Testnet account to claim the challenger payout.</Text>}
        <Button label={wallet === claim?.author ? 'Sign and return own stake' : 'Sign and submit this path'} isDisabled={!wallet || busy || expired} clickAction={() => act(() => transact('refute'))}/>
      </>}</section>}{claim && <Duel key={`${claimId}:${JSON.stringify(search?.best?.path ?? claim.path ?? [])}`} id={claimId} path={search?.best?.path ?? (claim.path?.length ? claim.path : Array(claim.params.path_len).fill(0))} limit={claim.params.limit_bps} cap={claim.step_cap} autoPlay={!!search?.best}/>}</VStack></section>}
    {page === '/claims' && <BountyV2 deployment={{core:'CA6QBYMHHJSYKKNJX7JGMSYLYK6HBOUOYQEABROQDMX6DMLJPHEUABWA',pool:'CABIT4CYT5CIOUZL2NTXY3LHUX6G47VGUQW3GXCLALXDQL4V7IMSDU23',token:'CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC'}}/>}
    {receipt && <section className="transaction-receipt" role="status">
      <p>Confirmed on Stellar Testnet</p>
      <h2 ref={receiptHeading} tabIndex={-1}>{receipt.message}{receipt.id !== undefined && ` · #${receipt.id}`}</h2>
      {receipt.id !== undefined && <p>1 Testnet XLM staked for a one-hour challenge window.</p>}
      <a className="arena-link" href={'https://stellar.expert/explorer/testnet/tx/' + receipt.hash} target="_blank" rel="noreferrer">View transaction ↗</a>
      {receipt.id !== undefined && <a className="arena-link" href={'/claims?id=' + receipt.id}>Open claim {receipt.id} →</a>}
    </section>}
    {error && <p role="alert">{error} {fundingError && wallet && <a href={friendbot(wallet)} target="_blank" rel="noreferrer">Fund with Friendbot</a>}</p>}
  </VStack></div>;
  return page === '/arena' || page === '/claims'
    ? <main>{workspace}</main>
    : <Layout content={<LayoutContent role="main">{workspace}</LayoutContent>}/>;
}

