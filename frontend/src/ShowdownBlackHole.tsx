import {useEffect, useRef} from 'react';
import * as THREE from 'three';
import {createBlackHole} from './BlackHoleMesh';

/** A compact, decorative view kept beside the live showdown controls. */
export default function ShowdownBlackHole() {
  const canvas = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const element = canvas.current!;
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({canvas: element, alpha: true, antialias: false});
    } catch {
      return;
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1));
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.18;
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 100);
    camera.position.set(0, 2, 17);
    camera.lookAt(0, 0, 0);
    const hole = createBlackHole();
    scene.add(hole.mesh);
    const reduced = matchMedia('(prefers-reduced-motion: reduce)');
    let threat = 0;
    let visible = true;
    let previous = 0;
    let frame = 0;

    const render = (now: number) => {
      frame = 0;
      if (!visible || document.hidden) { previous = 0; return; }
      const delta = previous ? Math.min((now - previous) / 1000, 0.05) : 0;
      previous = now;
      if (!reduced.matches) {
        hole.update(now / 1000);
        hole.setThreat(threat, delta);
      }
      renderer.render(scene, camera);
      if (!reduced.matches) frame = requestAnimationFrame(render);
    };
    const schedule = () => {
      if (!frame && visible && !document.hidden) frame = requestAnimationFrame(render);
    };
    const resize = new ResizeObserver(() => {
      const width = element.clientWidth;
      const height = element.clientHeight;
      if (!width || !height) return;
      renderer.setSize(width, height, false);
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
      schedule();
    });
    resize.observe(element);
    const observer = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      if (!visible) { cancelAnimationFrame(frame); frame = 0; previous = 0; }
      else schedule();
    });
    observer.observe(element);
    const onThreat = (event: Event) => {
      const value = (event as CustomEvent<{threat: number}>).detail?.threat;
      threat = typeof value === 'number' && Number.isFinite(value) ? THREE.MathUtils.clamp(value, 0, 1) : 0;
      schedule();
    };
    const onRefute = () => { if (!reduced.matches) { hole.flash(); schedule(); } };
    const onMotion = () => { previous = 0; schedule(); };
    window.addEventListener('perihelion:threat', onThreat);
    window.addEventListener('perihelion:refute', onRefute);
    document.addEventListener('visibilitychange', schedule);
    reduced.addEventListener('change', onMotion);
    schedule();
    return () => {
      cancelAnimationFrame(frame);
      resize.disconnect();
      observer.disconnect();
      window.removeEventListener('perihelion:threat', onThreat);
      window.removeEventListener('perihelion:refute', onRefute);
      document.removeEventListener('visibilitychange', schedule);
      reduced.removeEventListener('change', onMotion);
      hole.mesh.geometry.dispose();
      (hole.mesh.material as THREE.Material).dispose();
      renderer.dispose();
    };
  }, []);

  return <canvas ref={canvas} aria-hidden="true" style={{display: 'block', width: '100%', height: '200px', background: 'radial-gradient(ellipse, #29192b, #100d19 70%)'}}/>;
}
