import {lazy, StrictMode, Suspense} from 'react';
import {createRoot} from 'react-dom/client';
import {Theme} from '@astryxdesign/core/theme';
import '@astryxdesign/core/reset.css';
import '@astryxdesign/core/astryx.css';
import '@astryxdesign/theme-neutral/theme.css';
import './perihelion.css';
import {perihelionTheme} from './theme';
import './arena.css';
import './workspace.css';

const Workspace = lazy(() => import('./pages/claims'));
const Intro = lazy(() => import('./Intro'));
const DuelPage = lazy(() => import('./pages/duel'));
const path = location.hash === '#workspace' && location.pathname === '/' ? '/arena' : location.pathname;
const pages = {'/arena':'Strategy arena','/market':'Market ticks','/claims':'Testnet claims','/hall':'Hall of Breaks','/docs':'How it works'} as const;
const page = pages[path as keyof typeof pages];
if (page && location.pathname !== path) history.replaceState(null,'',path);

createRoot(document.getElementById('root')!).render(
  <StrictMode><Theme theme={perihelionTheme} mode="dark">
    {path !== '/' && <nav className="site-nav" aria-label="Perihelion">
      <a href="/">Perihelion</a>
      {Object.entries(pages).map(([href,label]) => <a key={href} href={href} aria-current={href===path ? 'page' : undefined}>{label}</a>)}
    </nav>}
    <Suspense fallback={<div className="page-loader" data-page={path} role="status">Opening {page ?? 'Perihelion'}…</div>}>
      {path === '/' ? <Intro/> : path === '/duel' ? <DuelPage/> : page ? <Workspace page={path as keyof typeof pages}/> :
        <main className="page-loader"><a href="/">Page not found. Return home.</a></main>}
    </Suspense>
  </Theme></StrictMode>
);

