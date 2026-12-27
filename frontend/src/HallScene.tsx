import {useEffect, useRef, useState} from 'react';
import * as THREE from 'three';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import {EffectComposer} from 'three/addons/postprocessing/EffectComposer.js';
import {RenderPass} from 'three/addons/postprocessing/RenderPass.js';
import {UnrealBloomPass} from 'three/addons/postprocessing/UnrealBloomPass.js';
import {createBlackHole} from './BlackHoleMesh';

import {loadSlateMaps} from './slateMaps';

function createGlowTexture(innerColor: string, midColor: string): THREE.CanvasTexture {
  const size = 128;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  const grad = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  grad.addColorStop(0, innerColor);
  grad.addColorStop(0.35, midColor);
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

const NOISE_GLSL = /* glsl */ `
  float hash(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
  }
  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    float a = hash(i);
    float b = hash(i + vec2(1.0, 0.0));
    float c = hash(i + vec2(0.0, 1.0));
    float d = hash(i + vec2(1.0, 1.0));
    return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
  }
  float fbm(vec2 p) {
    float v = 0.0;
    float a = 0.5;
    for (int i = 0; i < 5; i++) {
      v += a * noise(p);
      p *= 2.03;
      a *= 0.5;
    }
    return v;
  }
`;

export default function HallScene({decorative = false}:{decorative?:boolean}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const changeView = useRef<(view: string) => void>(() => {});
  const wireframe = useRef<(value: boolean) => void>(() => {});
  const [wire, setWire] = useState(false);
  const [position, setPosition] = useState('');

  useEffect(() => {
    const element = canvas.current!;
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({canvas: element, alpha: true, antialias: true});
    } catch {
      return;
    }
    renderer.setPixelRatio(Math.min(devicePixelRatio, decorative ? 1.5 : 2));
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.18;

    const scene = new THREE.Scene();
    scene.fog = new THREE.FogExp2(0x0a0e1c, 0.016);

    const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 140);
    camera.position.set(1.5, 5.8, 15.5);
    camera.lookAt(0, 1.4, 0);

    const controls = new OrbitControls(camera, element);
    controls.enabled = !decorative;
    controls.enableDamping = true;
    controls.dampingFactor = 0.06;
    controls.target.set(0, 1.4, 0);
    controls.maxPolarAngle = Math.PI * 0.48;
    controls.minDistance = 8;
    controls.maxDistance = 32;

    const composer = new EffectComposer(renderer);
    composer.addPass(new RenderPass(scene, camera));
    const bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.62, 0.55, 0.72);
    composer.addPass(bloom);

    const destination = new THREE.Vector3(1.5, 5.8, 15.5);
    let moving = false;
    changeView.current = (view) => {
      if (view === 'top') destination.set(0, 21, 1.5);
      else if (view === 'side') destination.set(14.5, 6.5, 8.5);
      else destination.set(1.5, 5.8, 15.5);
      moving = true;
    };

    // Balanced 3-point + rim lighting so the stone ruins are crisp and well-lit
    scene.add(new THREE.AmbientLight(0x4a4668, 1.1));
    scene.add(new THREE.HemisphereLight(0xc2d4ff, 0x32284a, 2.0));

    const frontKeyLight = new THREE.DirectionalLight(0xd2e2ff, 2.2);
    frontKeyLight.position.set(-9, 12, 16);
    scene.add(frontKeyLight);

    const eclipseRimLight = new THREE.DirectionalLight(0xffcb8c, 3.0);
    eclipseRimLight.position.set(12, 10, -14);
    scene.add(eclipseRimLight);

    const coreVioletLight = new THREE.PointLight(0xb27aff, 42, 26);
    coreVioletLight.position.set(-1.5, 3.4, 2.0);
    scene.add(coreVioletLight);

    const coreAmberLight = new THREE.PointLight(0xffbe73, 36, 24);
    coreAmberLight.position.set(2.5, 3.1, 1.5);
    scene.add(coreAmberLight);

    // Materials with procedural stone texture & subtle emissive lift
    const slate = loadSlateMaps(1.5);
    const stone = new THREE.MeshStandardMaterial({
      color: 0xe5d5ce,
      ...slate,
      bumpScale: 0.06,
      roughness: 0.8,
      metalness: 0.12,
      emissive: 0x1a1628,
      flatShading: true,
    });
    const darkStone = new THREE.MeshStandardMaterial({
      color: 0xa39dad,
      ...slate,
      bumpScale: 0.05,
      roughness: 0.86,
      metalness: 0.14,
      emissive: 0x130f20,
      flatShading: true,
    });
    const gold = new THREE.MeshStandardMaterial({
      color: 0xe3b87e,
      roughness: 0.3,
      metalness: 0.82,
      emissive: 0x3b220b,
    });
    wireframe.current = (value) => {
      stone.wireframe = value;
      darkStone.wireframe = value;
    };

    const group = new THREE.Group();
    scene.add(group);
    const runway = decorative ? element.closest<HTMLElement>('.workspace-flythrough') : null;
    const cameraRail = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-5.5, 3.4, 17.5),
      new THREE.Vector3(-2, 4.8, 13),
      new THREE.Vector3(4.5, 7.2, 10),
      new THREE.Vector3(7.2, 10.2, 8),
    ]);
    const railPosition = new THREE.Vector3();
    const railTarget = new THREE.Vector3();
    let scroll = 0;
    let visible = true;
    const visibility = new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; });
    visibility.observe(element);
    if (runway) {
      // Foreground ruins pass the camera faster than the sanctuary and distant eclipse.
      for (const [x, y, z, tilt] of [[-4.8, 1.2, 11.2, .14], [2.8, 1.5, 12, -.2], [-6.1, 1.2, 6.3, -.12], [6.2, 1.6, 4, .2]]) {
        const gate = new THREE.Group();
        gate.position.set(x, y, z);
        gate.rotation.z = tilt;
        const pillar = new THREE.Mesh(new THREE.CylinderGeometry(.52, .81, 5.3, 5), darkStone);
        const capital = new THREE.Mesh(new THREE.CylinderGeometry(.76, .57, .26, 5), stone);
        capital.position.y = 2.68;
        const inlay = new THREE.Mesh(new THREE.BoxGeometry(.045, 3.7, .045), gold);
        inlay.position.set(.14, .15, .55);
        gate.add(pillar, capital, inlay);
        scene.add(gate);
      }
    }

    // Main fractured floating island + stepped inner dais + underside rock spire
    const mainPlatform = new THREE.Mesh(new THREE.CylinderGeometry(4.4, 3.7, 0.72, 11), stone);
    mainPlatform.position.y = -0.15;
    group.add(mainPlatform);

    const innerDais = new THREE.Mesh(new THREE.CylinderGeometry(2.7, 2.9, 0.3, 12), darkStone);
    innerDais.position.y = 0.28;
    group.add(innerDais);

    const daisTrim = new THREE.Mesh(new THREE.TorusGeometry(2.72, 0.035, 6, 48), gold);
    daisTrim.rotation.x = Math.PI / 2;
    daisTrim.position.y = 0.43;
    group.add(daisTrim);

    const underRock = new THREE.Mesh(new THREE.ConeGeometry(3.6, 2.8, 9), darkStone);
    underRock.position.y = -1.85;
    underRock.rotation.x = Math.PI;
    group.add(underRock);

    // Outer hovering broken stone arc segments
    const outerArcAngles = [0.2, 1.35, 2.6, 3.9, 5.1];
    outerArcAngles.forEach((ang, idx) => {
      const seg = new THREE.Mesh(
        new THREE.TorusGeometry(5.6, 0.28, 6, 12, Math.PI * 0.24),
        idx % 2 === 0 ? stone : darkStone,
      );
      seg.rotation.x = Math.PI / 2;
      seg.rotation.z = ang;
      seg.position.y = -0.2 + (idx % 2 === 0 ? 0.18 : -0.15);
      group.add(seg);
    });

    // Segmented fractured stone arch (ring)
    const archCenterY = 3.15;
    const archSegments = [
      {start: -0.25, len: 0.95, r: 2.9},
      {start: 0.92, len: 1.05, r: 2.93},
      {start: 2.25, len: 0.85, r: 2.87},
      {start: 3.38, len: 0.95, r: 2.9},
      {start: 4.55, len: 0.72, r: 2.89},
    ];
    archSegments.forEach((seg) => {
      const arc = new THREE.Mesh(new THREE.TorusGeometry(seg.r, 0.32, 7, 18, seg.len), stone);
      arc.position.y = archCenterY;
      arc.rotation.z = seg.start;
      group.add(arc);

      const trim = new THREE.Mesh(new THREE.TorusGeometry(seg.r - 0.26, 0.045, 6, 18, seg.len), gold);
      trim.position.y = archCenterY;
      trim.rotation.z = seg.start;
      group.add(trim);
    });

    // 6 Tiered Stone Pillars with glowing crystals
    const pillarPositions: THREE.Vector3[] = [];
    for (let i = 0; i < 6; i++) {
      const angle = (i * Math.PI) / 3 + 0.25;
      const radius = 3.15 + (i % 2 === 0 ? 0.15 : -0.15);
      const height = 1.7 + (i % 3) * 0.45;
      const px = Math.cos(angle) * radius;
      const pz = Math.sin(angle) * radius;

      const pedestal = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.34, 0.8), darkStone);
      pedestal.position.set(px, 0.34, pz);
      group.add(pedestal);

      const column = new THREE.Mesh(new THREE.BoxGeometry(0.5, height, 0.5), stone);
      column.position.set(px, 0.48 + height / 2, pz);
      group.add(column);

      const cap = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.18, 0.68), gold);
      cap.position.set(px, 0.48 + height + 0.09, pz);
      group.add(cap);

      const isViolet = i % 2 === 0;
      const nodeColor = isViolet ? 0xc892ff : 0xffd594;
      const crystal = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.2),
        new THREE.MeshBasicMaterial({color: nodeColor}),
      );
      crystal.position.set(px, cap.position.y + 0.38, pz);
      group.add(crystal);

      pillarPositions.push(crystal.position.clone());
    }

    // Glowing energy arcs between pillars and the central ring
    pillarPositions.forEach((pos, idx) => {
      const isViolet = idx % 2 === 0;
      const target = new THREE.Vector3(
        Math.cos(idx * 1.1) * 0.6,
        archCenterY + (isViolet ? 0.25 : -0.25),
        Math.sin(idx * 1.1) * 0.4,
      );
      const mid = pos.clone().lerp(target, 0.5);
      mid.y += 0.48;
      const curve = new THREE.CatmullRomCurve3([pos, mid, target]);
      const tube = new THREE.Mesh(
        new THREE.TubeGeometry(curve, 32, 0.03, 6, false),
        new THREE.MeshBasicMaterial({color: isViolet ? 0xc47dff : 0xffc478}),
      );
      group.add(tube);
    });

    // Floating rock debris chunks
    const debris: {mesh: THREE.Mesh; baseY: number; speed: number; phase: number}[] = [];
    for (let i = 0; i < 14; i++) {
      const ang = (i / 14) * Math.PI * 2;
      const rad = 3.9 + (i % 3) * 1.3;
      const size = 0.16 + (i % 4) * 0.1;
      const chunk = new THREE.Mesh(
        new THREE.DodecahedronGeometry(size, 0),
        i % 2 === 0 ? stone : darkStone,
      );
      const baseY = -0.8 + (i % 5) * 1.1;
      chunk.position.set(Math.cos(ang) * rad, baseY, Math.sin(ang) * rad);
      chunk.rotation.set(i * 0.7, i * 1.1, i * 0.4);
      group.add(chunk);
      debris.push({mesh: chunk, baseY, speed: 0.6 + (i % 3) * 0.35, phase: i * 0.9});
    }

    // Floating amethyst crystal shard on the right
    const shard = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.64, 0),
      new THREE.MeshPhysicalMaterial({
        color: 0xb18cff,
        emissive: 0x4b2294,
        transparent: true,
        opacity: 0.88,
        roughness: 0.12,
        metalness: 0.1,
      }),
    );
    shard.scale.set(0.75, 1.35, 0.75);
    shard.position.set(5.4, 2.9, 0.6);
    group.add(shard);

    // Orbiting nebula/dust particle stream
    const glowTex = createGlowTexture('rgba(255,255,255,1)', 'rgba(180,150,255,0.45)');
    const particleCount = 420;
    const pPositions = new Float32Array(particleCount * 3);
    for (let i = 0; i < particleCount; i++) {
      const t = (i / particleCount) * Math.PI * 6;
      const r = 2.2 + (i / particleCount) * 4.4 + (Math.random() - 0.5) * 0.6;
      pPositions[i * 3] = Math.cos(t) * r;
      pPositions[i * 3 + 1] = 0.4 + Math.sin(t * 0.7) * 1.6 + (Math.random() - 0.5) * 0.5;
      pPositions[i * 3 + 2] = Math.sin(t) * r;
    }
    const particleGeo = new THREE.BufferGeometry();
    particleGeo.setAttribute('position', new THREE.BufferAttribute(pPositions, 3));
    const particleMat = new THREE.PointsMaterial({
      color: 0xd8c6ff,
      size: 0.15,
      map: glowTex,
      transparent: true,
      opacity: 0.82,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const particleStream = new THREE.Points(particleGeo, particleMat);
    group.add(particleStream);

    // === Schwarzschild Geodesic-Raymarched Black Hole (Gargantua-style) ===
    const blackHole = createBlackHole({boundRadius: 5.4, tiltX: 0.26, tiltZ: -0.14});
    blackHole.mesh.position.set(8.2, 6.4, -15.0);
    blackHole.mesh.scale.setScalar(1.15);
    scene.add(blackHole.mesh);
    blackHole.mesh.visible = !decorative;
    const skyline = decorative ? new THREE.TextureLoader().load('/astral-archive.webp', () => resize()) : null;
    if (skyline) {
      skyline.colorSpace = THREE.SRGBColorSpace;
      scene.background = skyline;
    }

    // Subtle perspective grid
    const grid = new THREE.GridHelper(90, 54, 0x353c6b, 0x1a1f3d);
    grid.position.y = -3.2;
    const gridMat = grid.material as THREE.Material;
    gridMat.transparent = true;
    gridMat.opacity = decorative ? 0.07 : 0.35;
    scene.add(grid);

    // Deep-space starfield
    const starsGeometry = new THREE.BufferGeometry();
    const starPoints = new Float32Array(1000 * 3);
    for (let i = 0; i < starPoints.length; i += 3) {
      starPoints[i] = (Math.random() - 0.5) * 70;
      starPoints[i + 1] = (Math.random() - 0.15) * 36;
      starPoints[i + 2] = -Math.random() * 38 - 6;
    }
    starsGeometry.setAttribute('position', new THREE.BufferAttribute(starPoints, 3));
    const starsMaterial = new THREE.PointsMaterial({
      color: 0xd9d2ff,
      size: 0.065,
      transparent: true,
      opacity: 0.88,
    });
    scene.add(new THREE.Points(starsGeometry, starsMaterial));

    const resize = () => {
      const width = element.clientWidth;
      const height = element.clientHeight;
      if (!width || !height) return;
      renderer.setSize(width, height, false);
      composer.setSize(width, height);
      camera.aspect = width / height;
      if (skyline?.image?.width) {
        const crop = camera.aspect / (skyline.image.width / skyline.image.height);
        skyline.repeat.set(Math.min(crop, 1), Math.min(1 / crop, 1));
        skyline.offset.set((1 - skyline.repeat.x) / 2, (1 - skyline.repeat.y) / 2);
      }
      camera.updateProjectionMatrix();
    };
    const observer = new ResizeObserver(resize);
    observer.observe(element);
    resize();

    const reduced = matchMedia('(prefers-reduced-motion: reduce)');
    let threat = 0;
    const onThreat = (event: Event) => {
      const value = (event as CustomEvent<{threat: number}>).detail?.threat;
      threat = typeof value === 'number' && Number.isFinite(value) ? THREE.MathUtils.clamp(value, 0, 1) : 0;
    };
    const onRefute = () => {
      if (!reduced.matches) blackHole.flash();
    };
    window.addEventListener('perihelion:threat', onThreat);
    window.addEventListener('perihelion:refute', onRefute);
    let frame = 0;
    const timer = new THREE.Timer();
    timer.connect(document);
    let lastUpdate = 0;

    function render() {
      frame = requestAnimationFrame(render);
      timer.update();
      if (!visible) return;
      const delta = Math.min(timer.getDelta(), 0.05);
      const elapsed = timer.getElapsed();

      if (moving) {
        camera.position.lerp(destination, reduced.matches ? 1 : delta * 2.4);
        if (camera.position.distanceTo(destination) < 0.05) moving = false;
      }

      if (!reduced.matches) {
        group.rotation.y += delta * 0.035;
        particleStream.rotation.y -= delta * 0.08;
        shard.rotation.y += delta * 0.45;
        shard.position.y = 2.9 + Math.sin(elapsed * 1.4) * 0.16;
        debris.forEach((d) => {
          d.mesh.position.y = d.baseY + Math.sin(elapsed * d.speed + d.phase) * 0.14;
          d.mesh.rotation.y += delta * 0.2;
        });
        blackHole.update(elapsed);
        blackHole.setThreat(threat, delta);
      }

      if (runway) {
        const bounds = runway.getBoundingClientRect();
        const stageHeight = element.clientHeight;
        const progress = THREE.MathUtils.clamp(-bounds.top / Math.max(1, bounds.height - stageHeight), 0, 1);
        scroll = reduced.matches ? 0 : THREE.MathUtils.damp(scroll, progress, 9, delta);
        cameraRail.getPoint(scroll, railPosition);
        if (camera.aspect < 1.25) railPosition.multiplyScalar(1.18);
        camera.position.copy(railPosition);
        railTarget.set(THREE.MathUtils.lerp(-1.35, 1.15, scroll), THREE.MathUtils.lerp(2.55, 1.1, scroll), 0);
        camera.lookAt(railTarget);
        runway.style.setProperty('--flythrough-progress', scroll.toFixed(3));
      } else {
        controls.update();
      }
      composer.render();

      if (elapsed - lastUpdate > 0.25) {
        if (!decorative) setPosition(camera.position.toArray().map((n) => n.toFixed(1)).join(' / '));
        lastUpdate = elapsed;
      }
    }
    render();

    const change = () => {
      cancelAnimationFrame(frame);
      render();
    };
    reduced.addEventListener('change', change);

    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      visibility.disconnect();
      reduced.removeEventListener('change', change);
      window.removeEventListener('perihelion:threat', onThreat);
      window.removeEventListener('perihelion:refute', onRefute);
      timer.dispose();
      controls.dispose();
      bloom.dispose();
      composer.dispose();
      scene.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          obj.geometry.dispose();
          (Array.isArray(obj.material) ? obj.material : [obj.material]).forEach((m) => m.dispose());
        }
      });
      particleGeo.dispose();
      particleMat.dispose();
      glowTex.dispose();
      skyline?.dispose();
      slate.map.dispose();
      slate.bumpMap.dispose();
      starsGeometry.dispose();
      starsMaterial.dispose();
      renderer.dispose();
    };
  }, [decorative]);

  return (
    <>
      <canvas ref={canvas} className="hall-canvas" aria-hidden={decorative} aria-label={decorative ? undefined : 'Interactive Hall of Breaks 3D scene'} />
      {!decorative && <div className="hall-controls">
        <button onClick={() => changeView.current('side')}>Explore in 3D</button>
        <button onClick={() => changeView.current('hero')}>Hero</button>
        <button onClick={() => changeView.current('top')}>Top</button>
        <button
          aria-pressed={wire}
          onClick={() => {
            wireframe.current(!wire);
            setWire(!wire);
          }}
        >
          Wireframe
        </button>
        <button onClick={() => canvas.current?.requestFullscreen()}>Fullscreen</button>
        <p>Camera X / Y / Z {position}</p>
      </div>}
    </>
  );
}
