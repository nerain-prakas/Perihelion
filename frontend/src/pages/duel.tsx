import Duel, {type Replay} from '../Duel';
import {describeCondition, type Draft} from '../claimStrategy';

export type DuelRun = {
  strategy: Draft;
  replay: Replay;
  path: number[];
  limit: number;
  cap: number;
  completed: number;
  attempted: number;
  warmupSource?: string;
  warmupTimestamp?: number;
  baseline?: {calls:number; failed_simulations:number; best:null | {drawdown_bps:number}};
  structured?: {calls:number; failed_simulations:number; best:null | {drawdown_bps:number}};
};

export default function DuelPage() {
  let run: DuelRun | null = null;
  try { run = JSON.parse(sessionStorage.getItem('perihelion.duel') ?? 'null'); }
  catch { /* A missing or invalid saved run returns to the arena. */ }
  if (!run?.replay?.trace?.length) return <main className="duel-page">
    <h1>Duel replay</h1><p>Run a sample or draft to enter the arena.</p><a href="/arena">Choose a strategy</a>
  </main>;
  return <main className="duel-page">
    <header className="duel-page-heading">
      <h1>Duel replay</h1><a href="/arena">Try another strategy ↗</a>
      {run.warmupTimestamp && <p>Local engine simulation · {run.warmupSource} warmup through {new Date(run.warmupTimestamp * 1000).toISOString().replace('T',' ').slice(0,16)} UTC</p>}
      <p>{run.completed} of {run.attempted} paths replayed · Peak drawdown {(run.replay.max_drawdown_bps / 100).toFixed(2)}%</p>
      {run.baseline && run.structured && <p>Seeded baseline: {run.baseline.best ? (run.baseline.best.drawdown_bps / 100).toFixed(2) + '% peak drawdown' : 'no successful replay'} ({run.baseline.calls - run.baseline.failed_simulations}/{run.baseline.calls} paths) · Structured challenger: {run.structured.best ? (run.structured.best.drawdown_bps / 100).toFixed(2) + '% peak drawdown' : 'no successful replay'} ({run.structured.calls - run.structured.failed_simulations}/{run.structured.calls} paths)</p>}
      <p>Scroll through the arena to charge the clash. Play or scrub to move through the recorded replay.</p>
    </header>
    <Duel id="" path={run.path} limit={run.limit} cap={run.cap} draftReplay={run.replay} cinematic
      ruleLabels={run.strategy.rules.map(rule => `It targets a ${rule.target / 100}% position when ${describeCondition(rule.when)}.`)}/>
  </main>;
}
