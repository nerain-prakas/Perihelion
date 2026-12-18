import Duel from '../Duel';
import {useEffect, useState} from 'react';
import {Layout, LayoutContent, VStack, HStack} from '@astryxdesign/core/Layout';
import {Text, Heading} from '@astryxdesign/core/Text';
import {TextInput} from '@astryxdesign/core/TextInput';
import {Button} from '@astryxdesign/core/Button';
import {Section} from '@astryxdesign/core/Section';

type Tick = {price:string; timestamp:number};
type Claim = {status:string; stake:string; step_cap:number; expires:string | number; params:{limit_bps:number; path_len:number}};
type Search = {calls:number; failed_simulations:number; best:null | {path:number[]; drawdown_bps:number}; refutation_found:boolean};
async function json<T>(url:string):Promise<T> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Request failed (${response.status})`);
  return response.json() as Promise<T>;
}
export default function Page() {
  const [ticks, setTicks] = useState<Tick[]>([]);
  const [claimId, setClaimId] = useState('0');
  const [claim, setClaim] = useState<Claim | null>(null);
  const [search, setSearch] = useState<Search | null>(null);
  const [description, setDescription] = useState('');
  const [draft, setDraft] = useState<unknown>(null);
  const [error, setError] = useState('');
  useEffect(() => { json<{ticks:Tick[]}>('/api/ticks').then(value => setTicks(value.ticks)).catch(() => setError('Unable to reach the Testnet API.')); }, []);
  async function loadClaim() {
    setError(''); setClaim(null); setSearch(null);
    try { setClaim(await json<Claim>(`/api/claims/${encodeURIComponent(claimId)}`)); }
    catch { setError('Claim could not be loaded. Check the ID and API connection.'); }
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
    setError(''); setDraft(null);
    try {
      const response = await fetch('/api/compiler', {method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({description})});
      if (!response.ok) throw new Error('Compiler failed');
      const result = await response.json() as {strategy:unknown}; setDraft(result.strategy);
    } catch { setError('Draft unavailable. Check the Ollama configuration and engine validator.'); }
  }
  return <Layout content={<LayoutContent role="main"><VStack gap={8} padding={8}>
    <VStack gap={2}><Text type="label">PERIHELION · STELLAR TESTNET</Text><Heading level={1}>Cross-examine a claim.</Heading><Text type="large">Strategies make promises. Counterexamples put them to the test.</Text><Text type="supporting">Short-window demo calibration · real recorder · experimental</Text></VStack>
    <Section><VStack gap={3}><Heading level={2}>Recorded market ticks</Heading><Text type="supporting">The recorder stores a rolling on-chain history. Gaps are possible.</Text>{ticks.length ? <><Text>Observations: {ticks.length}</Text><Text>Latest raw price: {ticks[ticks.length-1].price}</Text><Text>Latest timestamp: {new Date(ticks[ticks.length-1].timestamp * 1000).toISOString()}</Text></> : <Text>No ticks loaded.</Text>}</VStack></Section>
    <Section><VStack gap={3}><Heading level={2}>Draft a strategy</Heading><Text type="supporting">Ollama Cloud requests may use paid credits. The engine checks the draft; review it before using it.</Text><TextInput label="Strategy description" value={description} onChange={setDescription}/><Button label="Generate draft" clickAction={compile} isDisabled={!description.trim()}/>{draft !== null && <Text as="p" type="code">{JSON.stringify(draft)}</Text>}</VStack></Section>
    <Section><VStack gap={3}><Heading level={2} id="attack-room">Inspect a claim</Heading><Text type="supporting">Read the current state from the frozen Testnet contract.</Text><HStack gap={2}><TextInput label="Claim ID" value={claimId} onChange={setClaimId}/><Button label="Load claim" variant="primary" clickAction={loadClaim}/></HStack>{claim && <VStack gap={1}><Text>Status: {claim.status}</Text><Text>Expires: {new Date(Number(claim.expires)*1000).toISOString()}</Text><Text>Stake: {claim.stake} stroops</Text><Text>Step cap: {claim.step_cap} bps</Text><Text>Limit: {claim.params.limit_bps} bps · {claim.params.path_len} steps</Text><Button label="Run random baseline" clickAction={searchClaim}/><Text type="supporting">Five read-only simulations with seed 42; no transaction is submitted.</Text></VStack>}{search && <VStack gap={1}><Text>Simulations: {search.calls} · failed: {search.failed_simulations}</Text><Text>{search.best ? `Best simulated drawdown: ${search.best.drawdown_bps} bps` : 'No successful simulation.'}</Text>{search.best && <Text>Path: {search.best.path.join(', ')}</Text>}<Text>{search.refutation_found ? 'Counterexample found in simulation; not submitted.' : 'No counterexample found in these simulations.'}</Text></VStack>}{claim && <Duel id={claimId} path={search?.best?.path ?? Array(claim.params.path_len).fill(0)} limit={claim.params.limit_bps} cap={claim.step_cap}/>} {error && <Text color="secondary">{error}</Text>}</VStack></Section>
    <Text type="supporting">Testnet only. Survival is limited to the declared envelope; it is not a safety guarantee.</Text>
  </VStack></LayoutContent>}/>;
}

