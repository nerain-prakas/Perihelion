import {StrictMode} from 'react';
import {createRoot} from 'react-dom/client';
import {Theme} from '@astryxdesign/core/theme';
import '@astryxdesign/core/reset.css';
import '@astryxdesign/core/astryx.css';
import '@astryxdesign/theme-neutral/theme.css';
import './perihelion.css';
import {perihelionTheme} from './theme';
import Page from './pages/claims';
import Intro from './Intro';
createRoot(document.getElementById('root')!).render(<StrictMode><Theme theme={perihelionTheme} mode="dark"><Intro /><section id="workspace"><Page /></section></Theme></StrictMode>);

