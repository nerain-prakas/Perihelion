import {useEffect, useRef, useState} from 'react';
import {mountHero} from './HeroScene';
import './arena.css';

const stages = [
  ['Approach', 'Every claim has a counterpart.', 'Strategies make promises. Challenger agents put them to the test.'],
  ['Clash', 'Conviction meets counterexample.', 'Attackers search for the path that breaks the limit.'],
  ['Reveal', 'Survive the challenge. Earn the proof.', 'A claim is only as strong as what failed to break it.'],
] as const;

export default function Intro() {
  const hero = useRef<HTMLElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const progress = useRef(0);
  const [stage, setStage] = useState(0);
  const [paused, setPaused] = useState(false);
  const [low, setLow] = useState(false);
  const [live, setLive] = useState(false);
  const [name, title, copy] = stages[stage];

  useEffect(() => {
    const section = hero.current!;
    // Native scroll drives a reversible timeline. https://threejsresources.com/guides/scroll-animations
    function update() {
      const bounds = section.getBoundingClientRect();
      progress.current = Math.max(0, Math.min(1, -bounds.top / Math.max(1, bounds.height - section.firstElementChild!.clientHeight)));
      setStage(Math.min(2, Math.floor(progress.current * 3)));
      section.style.setProperty('--scroll', String(progress.current));
      section.style.setProperty('--actions', String(Math.min(1, Math.max(0, (progress.current - .72) / .08))));
    }
    addEventListener('scroll', update, {passive: true});
    addEventListener('resize', update);
    update();
    return () => { removeEventListener('scroll', update); removeEventListener('resize', update); };
  }, []);

  useEffect(() => {
    const motion = matchMedia('(prefers-reduced-motion: reduce)');
    let stop: (() => void) | undefined;
    function start() {
      stop?.();
      stop = motion.matches || paused ? undefined : mountHero(canvas.current!, () => progress.current, low);
      setLive(Boolean(stop));
    }
    start();
    motion.addEventListener('change', start);
    const lost = () => { stop?.(); stop = undefined; setLive(false); };
    const surface = canvas.current!;
    surface.addEventListener('webglcontextlost', lost);
    return () => { stop?.(); motion.removeEventListener('change', start); surface.removeEventListener('webglcontextlost', lost); };
  }, [low, paused]);

  return <>
    <section ref={hero} className="arena-hero cinematic-hero" id="top" aria-label="Decorative animated introduction">
      <div className="arena-stage">
        <div className="hero-matte" aria-hidden="true"/>
        <div className="hero-stills" data-live={live} aria-hidden="true">
          {stages.map(([label], i) => <img key={label} className={stage === i ? 'active' : ''} src={`/hero-${label.toLowerCase()}.webp`} alt=""/>)}
        </div>
        <canvas ref={canvas} className="arena-canvas" hidden={!live} aria-hidden="true"/>
        <header className="arena-header">
          <span className="hero-stage-label">0{stage + 1} <span>|</span> {name}</span>
          <nav aria-label="Perihelion"><a href="/arena">Strategy arena</a><a href="/market">Market ticks</a><a href="/claims">Claims</a><a href="/hall">Hall of Breaks</a><a href="/docs">Docs</a></nav>
        </header>
        <div key={name} className="arena-copy"><p className="hero-wordmark">Perihelion</p><h1>{title}</h1><p>{copy}</p></div>
        {stage < 2 && <p className="hero-scroll-cue">Scroll to {stage ? 'reveal the ward' : 'begin the duel'} ↓</p>}
        {stage === 2 && <div className="hero-actions"><a className="arena-link" href="/arena">Enter the arena ↗</a><a className="arena-link" href="/docs">Read how it works</a></div>}
        <p className="arena-caption">Decorative animation · not a replay result</p>
        <div className="hero-controls"><button className="hero-quality" type="button" aria-pressed={paused} onClick={() => setPaused(v => !v)}>Static artwork</button>
        <button className="hero-quality" type="button" aria-pressed={low} onClick={() => setLow(v => !v)}>Low graphics</button></div>
      </div>
    </section>
  </>;
}
