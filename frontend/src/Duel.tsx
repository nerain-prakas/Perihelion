import Arena from './Arena';
import {useEffect, useState} from 'react';
import {Button} from '@astryxdesign/core/Button';
import {Text} from '@astryxdesign/core/Text';
import {VStack, HStack} from '@astryxdesign/core/Layout';

type Tick = {price:string; equity:string; position:number; fees:string; drawdown_bps:number; matched_rule?:number | null};
export type Replay = {trace:Tick[]; max_drawdown_bps:number};
export default function Duel({id, path, limit, cap, autoPlay = false, draftReplay, ruleLabels = [], cinematic = false}:{id:string;path:number[];limit:number;cap:number;autoPlay?:boolean;draftReplay?:Replay;ruleLabels?:string[];cinematic?:boolean}) {
  const [replay,setReplay]=useState<Replay|null>(draftReplay ?? null);
  const [error,setError]=useState('');
  const [index,setIndex]=useState(0);
  const allowAutoplay = autoPlay && !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const [playing,setPlaying]=useState(!!draftReplay && allowAutoplay);
  useEffect(()=>{if(!playing || !replay) return; const timer=setInterval(()=>setIndex(i=>{if(i>=replay.trace.length-1){setPlaying(false);return i;}return i+1;}),800);return ()=>clearInterval(timer);},[playing,replay]);
  async function load() {
    setError(''); setReplay(null); setPlaying(false); setIndex(0);
    try { const response=await fetch(`/api/claims/${encodeURIComponent(id)}/preview`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({path})}); if(!response.ok) throw Error(); const result=await response.json() as Replay; if(!Array.isArray(result.trace)||!result.trace.length) throw Error(); setReplay(result); setPlaying(allowAutoplay); }
    catch {setError('Preview failed. The path may be invalid or Testnet may be unavailable.');}
  }
  useEffect(()=>{if(autoPlay && !draftReplay) void load();}, []);
  const tick=replay?.trace[index];
  const step=index === 0 ? null : path[index-1];
  const breachIndex = replay?.trace.findIndex(row => row.drawdown_bps > limit) ?? -1;
  const breach = replay?.trace[breachIndex];
  const beforeBreach = replay?.trace[breachIndex - 1];
  const breachStep = path[breachIndex - 1];
  const feesIncreased = breach && BigInt(breach.fees) > BigInt(beforeBreach?.fees ?? '0');
  const breached = breachIndex >= 0 && index >= breachIndex;
  const [impactCue, setImpactCue] = useState(0);
  return <VStack gap={3}><Text type="label">{draftReplay ? 'DRAFT-ONLY DUEL · LOCAL ENGINE SIMULATION' : 'TRACE-DRIVEN DUEL · READ-ONLY TESTNET SIMULATION'}</Text><Text>{draftReplay ? 'Recorded price warmup with simulated challenger paths. No wallet or stake required.' : 'Load the baseline path into the contract preview (the best searched path, or a flat path if no search has run). Visuals reflect its returned trace; no transaction is submitted.'}</Text>{!draftReplay && <Button label="Load duel replay" clickAction={load}/>} {error && <Text>{error}</Text>}{tick && replay && <>
    <div className={cinematic ? 'duel-runway' : undefined}>
    <div className={cinematic ? 'duel-sticky' : undefined}>
    <div className="duel-hud" aria-live={playing ? "off" : "polite"}><div><small>ROUND {index+1} / {replay.trace.length}</small><h3>{tick.drawdown_bps > limit ? 'Limit crossed' : breached ? 'Recovered after breach' : 'Ward holding'}</h3><p>{step === null ? 'Initial state' : `Step ${index}: ${step >= 0 ? '+' : ''}${(step/100).toFixed(2)}%`} · Drawdown {(tick.drawdown_bps/100).toFixed(2)}% / {(limit/100).toFixed(2)}% limit</p><progress max={Math.max(limit,1)} value={Math.min(tick.drawdown_bps,Math.max(limit,1))} aria-label="Drawdown toward claim limit"/></div><div className="duel-visual"><Arena cinematic={cinematic} duel={{step:step ?? 0,cap,drawdown:tick.drawdown_bps,limit,breached,atBreach:index === breachIndex,impactCue,finished:index === replay.trace.length-1}}/></div><div><small>TRACE DATA</small><p>Equity: {tick.equity}<br/>Position: {(tick.position/100).toFixed(2)}%<br/>Cumulative fees: {tick.fees}{draftReplay && <><br/>{tick.matched_rule == null ? 'No rule matched · default hold' : `Matched rule ${tick.matched_rule + 1}`}</>}</p></div></div>
    {breach && <aside className="duel-breach">
      <div>
        <strong>First breach at tick {breachIndex + 1}</strong>
        <p>{breachIndex === 0 ? 'Initial evaluation' : `Path step ${breachIndex}`} · {(breach.drawdown_bps / 100).toFixed(2)}% drawdown vs {(limit / 100).toFixed(2)}% limit</p>
        <p>Equity fell {(breach.drawdown_bps / 100).toFixed(2)}% below its previous peak, exceeding the allowed loss.
          {beforeBreach && breachStep < 0 && beforeBreach.position > 0 &&
            ` The price fell ${(Math.abs(breachStep) / 100).toFixed(2)}% while the strategy held a ${(beforeBreach.position / 100).toFixed(2)}% position.`}
          {feesIncreased && ' Trading fees also increased on this tick.'}
        </p>
        {draftReplay && <p>{breach.matched_rule == null ? 'No rule matched on this tick. The strategy held by default.' : `Rule ${breach.matched_rule + 1} matched on this tick. ${ruleLabels[breach.matched_rule] ?? ''}`}</p>}
      </div>
      <Button label="Jump to breach" clickAction={()=>{setPlaying(false);setIndex(breachIndex);setImpactCue(cue=>cue+1);}}/>
    </aside>}
    {!breach && <p className="duel-outcome">This replay stayed within the drawdown limit.</p>}
    <HStack gap={2}><Button label={playing?'Pause':'Play'} clickAction={()=>{if(!playing && index>=replay.trace.length-1)setIndex(0);setPlaying(!playing);}}/><Button label="Previous" clickAction={()=>{setPlaying(false);setIndex(Math.max(0,index-1));}} isDisabled={index===0}/><Button label="Next" clickAction={()=>{setPlaying(false);setIndex(Math.min(replay.trace.length-1,index+1));}} isDisabled={index===replay.trace.length-1}/></HStack>
    <label className="duel-scrubber">Tick {index + 1} of {replay.trace.length} <input aria-label="Replay tick" aria-valuetext={`Tick ${index + 1} of ${replay.trace.length}`} type="range" min="1" max={replay.trace.length} value={index+1} onChange={e=>{setPlaying(false);setIndex(Number(e.target.value)-1);}}/></label>
    </div>
    </div>
    <details><summary>Accessible trace table</summary><div className="duel-table"><table><thead><tr><th>Tick</th><th>Step (bps)</th><th>Price</th><th>Equity</th><th>Position (bps)</th><th>Fees</th><th>Drawdown (bps)</th>{draftReplay && <th>Matched rule</th>}</tr></thead><tbody>{replay.trace.map((row,i)=><tr key={i} aria-current={i === index ? "step" : undefined}><td>{i+1}</td><td>{i === 0 ? "Initial" : path[i-1]}</td><td>{row.price}</td><td>{row.equity}</td><td>{row.position}</td><td>{row.fees}</td><td>{row.drawdown_bps}</td>{draftReplay && <td>{row.matched_rule == null ? 'Default hold' : row.matched_rule + 1}</td>}</tr>)}</tbody></table></div></details>
    <Text type="supporting">Simulation only. A crossed limit is not a submitted refutation or payout. {draftReplay ? 'A matched rule may leave the position unchanged.' : 'The contract preview does not report rule attribution.'}</Text>
  </>}</VStack>;
}
