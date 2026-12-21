import {useEffect, useRef, useState} from 'react';
import {mountHero, type ReplayMotion} from './HeroScene';

export default function Arena({duel,cinematic = false}:{duel:ReplayMotion;cinematic?:boolean}) {
  const current = useRef(duel);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [live, setLive] = useState(false);
  current.current = duel;
  useEffect(() => {
    const motion = matchMedia('(prefers-reduced-motion: reduce)');
    const runway = canvas.current!.closest('.duel-runway');
    let scroll = 0;
    function readScroll() {
      if (!runway) return;
      const bounds = runway.getBoundingClientRect();
      const distance = bounds.height - (runway.firstElementChild?.clientHeight ?? bounds.height);
      scroll = Math.max(0, Math.min(1, (64 - bounds.top) / Math.max(1, distance)));
    }
    let stop: (() => void) | undefined;
    function update() {
      stop?.();
      stop = motion.matches ? undefined : mountHero(canvas.current!, () => cinematic ? scroll : .48, false, () => current.current);
      setLive(Boolean(stop));
    }
    update();
    readScroll();
    if (cinematic) {
      addEventListener('scroll',readScroll,{passive:true});
      addEventListener('resize',readScroll);
    }
    motion.addEventListener('change', update);
    return () => {
      stop?.();
      motion.removeEventListener('change', update);
      removeEventListener('scroll',readScroll);
      removeEventListener('resize',readScroll);
    };
  }, [cinematic]);
  return <canvas ref={canvas} className="duel-canvas" style={{visibility:live ? 'visible' : 'hidden'}} aria-hidden="true"/>;
}
