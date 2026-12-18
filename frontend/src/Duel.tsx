import Arena from './Arena';
import {useEffect, useState} from 'react';
import {Button} from '@astryxdesign/core/Button';
import {Text} from '@astryxdesign/core/Text';
import {VStack, HStack} from '@astryxdesign/core/Layout';

type Tick = {price:string; equity:string; position:number; fees:string; drawdown_bps:number};
type Replay = {trace:Tick[]; max_drawdown_bps:number};
export default function Duel({id, path, limit, cap}:{id:string;path:number[];limit:number;cap:number}) {
  const [replay,setReplay]=useState<Replay|null>(null);
  const [error,setError]=useState('');
  const [index,setIndex]=useState(0);
  const [playing,setPlaying]=useState(false);
  useEffect(()=>{if(!playing || !replay) return; const timer=setInterval(()=>setIndex(i=>{if(i>=replay.trace.length-1){setPlaying(false);return i;}return i+1;}),800);return ()=>clearInterval(timer);},[playing,replay]);
  async function load() {
    setError(''); setReplay(null); setPlaying(false); setIndex(0);
    try { const response=await fetch(`/api/claims/${encodeURIComponent(id)}/preview`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({path})}); if(!response.ok) throw Error(); const result=await response.json() as Replay; if(!Array.isArray(result.trace)||!result.trace.length) throw Error(); setReplay(result); }
    catch {setError('Preview failed. The path may be invalid or Testnet may be unavailable.');}
  }
  const tick=replay?.trace[index];
  const step=index === 0 ? null : path[index-1];
  const breached=!!replay && replay.trace.slice(0,index+1).some(row=>row.drawdown_bps>limit);
  return <VStack gap={3}><Text type="label">TRACE-DRIVEN DUEL · READ-ONLY TESTNET SIMULATION</Text><Text>Load the baseline path into the contract preview (the best searched path, or a flat path if no search has run). Visuals reflect its returned trace; no transaction is submitted.</Text><Button label="Load duel replay" clickAction={load}/>{error && <Text>{error}</Text>}{tick && replay && <>
    <div className="duel-hud" aria-live="polite"><div><small>ROUND {index+1} / {replay.trace.length}</small><h3>{breached?'Limit crossed':'Ward holding'}</h3><p>{step === null ? 'Initial state' : `Step ${index}: ${step >= 0 ? '+' : ''}${(step/100).toFixed(2)}%`} · Drawdown {(tick.drawdown_bps/100).toFixed(2)}% / {(limit/100).toFixed(2)}% limit</p><progress max={Math.max(limit,1)} value={Math.min(tick.drawdown_bps,Math.max(limit,1))} aria-label="Drawdown toward claim limit"/></div><div className="duel-visual"><Arena duel={{step:step ?? 0,cap,drawdown:tick.drawdown_bps,limit,breached}}/></div><div><small>TRACE DATA</small><p>Equity: {tick.equity}<br/>Position: {(tick.position/100).toFixed(2)}%<br/>Cumulative fees: {tick.fees}</p></div></div>
    <HStack gap={2}><Button label={playing?'Pause':'Play'} clickAction={()=>{if(index>=replay.trace.length-1)setIndex(0);setPlaying(!playing);}}/><Button label="Previous" clickAction={()=>{setPlaying(false);setIndex(Math.max(0,index-1));}} isDisabled={index===0}/><Button label="Next" clickAction={()=>{setPlaying(false);setIndex(Math.min(replay.trace.length-1,index+1));}} isDisabled={index===replay.trace.length-1}/></HStack>
    <label className="duel-scrubber">Replay step <input type="range" min="0" max={replay.trace.length-1} value={index} onChange={e=>{setPlaying(false);setIndex(Number(e.target.value));}}/></label>
    <details><summary>Accessible trace table</summary><div className="duel-table"><table><thead><tr><th>Tick</th><th>Step (bps)</th><th>Price</th><th>Equity</th><th>Position (bps)</th><th>Fees</th><th>Drawdown (bps)</th></tr></thead><tbody>{replay.trace.map((row,i)=><tr key={i}><td>{i+1}</td><td>{i === 0 ? "Initial" : path[i-1]}</td><td>{row.price}</td><td>{row.equity}</td><td>{row.position}</td><td>{row.fees}</td><td>{row.drawdown_bps}</td></tr>)}</tbody></table></div></details>
    <Text type="supporting">Simulation only. A crossed limit is not a submitted refutation or payout. The preview trace does not identify the rule that fired.</Text>
  </>}</VStack>;
}
