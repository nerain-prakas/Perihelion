import {loadSlateMaps} from './slateMaps';
import * as T from 'three';
import {createHeroBloom} from './HeroBloom';
import {createBlackHole} from './BlackHoleMesh';

// The hero owns its renderer. The contract replay keeps its existing Arena.
// https://threejsresources.com/guides/responsive-canvas
export type ReplayMotion = {
  step: number;
  cap: number;
  drawdown: number;
  limit: number;
  breached: boolean;
  atBreach: boolean;
  impactCue: number;
  finished: boolean;
};

function createCosmicEnvTexture(): T.CanvasTexture {
  const w = 512, h = 256;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  const bg = ctx.createLinearGradient(0, 0, 0, h);
  bg.addColorStop(0, '#070917');
  bg.addColorStop(0.42, '#1d1538');
  bg.addColorStop(0.55, '#2b1c47');
  bg.addColorStop(1, '#050711');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  // Warm eclipse reflection lobe + cool cyan nebula lobe for rich metallic IBL
  const warm = ctx.createRadialGradient(w * 0.5, h * 0.36, 4, w * 0.5, h * 0.36, 110);
  warm.addColorStop(0, 'rgba(255, 215, 160, 0.95)');
  warm.addColorStop(0.35, 'rgba(255, 130, 75, 0.45)');
  warm.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = warm;
  ctx.fillRect(0, 0, w, h);

  const cool = ctx.createRadialGradient(w * 0.78, h * 0.48, 8, w * 0.78, h * 0.48, 130);
  cool.addColorStop(0, 'rgba(95, 225, 255, 0.65)');
  cool.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = cool;
  ctx.fillRect(0, 0, w, h);

  const tex = new T.CanvasTexture(c);
  tex.mapping = T.EquirectangularReflectionMapping;
  tex.colorSpace = T.SRGBColorSpace;
  return tex;
}

function createFabricTexture(): T.CanvasTexture {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#b4b4b4';
  ctx.fillRect(0, 0, size, size);
  for (let y = 0; y < size; y += 3) {
    ctx.fillStyle = y % 6 === 0 ? 'rgba(255,255,255,0.12)' : 'rgba(40,40,40,0.16)';
    ctx.fillRect(0, y, size, 1.5);
  }
  for (let x = 0; x < size; x += 4) {
    ctx.fillStyle = x % 8 === 0 ? 'rgba(255,255,255,0.08)' : 'rgba(30,30,30,0.1)';
    ctx.fillRect(x, 0, 1.5, size);
  }
  const tex = new T.CanvasTexture(c);
  tex.wrapS = T.RepeatWrapping;
  tex.wrapT = T.RepeatWrapping;
  tex.repeat.set(4, 4);
  return tex;
}

function createArmorTexture(): T.CanvasTexture {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#7a7a7a';
  ctx.fillRect(0, 0, size, size);
  ctx.strokeStyle = 'rgba(235, 235, 235, 0.25)';
  ctx.lineWidth = 1;
  for (let i = 0; i < size; i += 32) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i + 16, 16);
    ctx.lineTo(i, 32);
    ctx.stroke();
  }
  for (let i = 0; i < 600; i++) {
    ctx.fillStyle = Math.random() > 0.5 ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.12)';
    ctx.fillRect(Math.random() * size, Math.random() * size, 3, 1);
  }
  const tex = new T.CanvasTexture(c);
  tex.wrapS = T.RepeatWrapping;
  tex.wrapT = T.RepeatWrapping;
  tex.repeat.set(2, 2);
  return tex;
}

function createGlowSpriteTexture(): T.CanvasTexture {
  const size = 64;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.35, 'rgba(255,220,175,0.55)');
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = new T.CanvasTexture(c);
  tex.colorSpace = T.SRGBColorSpace;
  return tex;
}

export function mountHero(
  canvas: HTMLCanvasElement,
  progress: () => number,
  low: boolean,
  replay?: () => ReplayMotion,
) {
  let renderer: T.WebGLRenderer;
  try {
    renderer = new T.WebGLRenderer({canvas, alpha: true, antialias: !low});
  } catch {
    return;
  }
  const compact = matchMedia('(max-width: 700px)').matches;
  const simple = low || compact;
  renderer.setPixelRatio(Math.min(devicePixelRatio, simple ? 1 : 2));
  renderer.toneMapping = T.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;
  renderer.info.autoReset = false;

  const bloom = simple ? undefined : createHeroBloom(renderer);
  const scene = new T.Scene();
  scene.fog = new T.FogExp2(0x060814, 0.018);

  const camera = new T.PerspectiveCamera(36, 1, 0.1, 90);

  // PMREM cosmic environment lighting for metallic armor & staves
  const pmrem = new T.PMREMGenerator(renderer);
  const envSrcTex = createCosmicEnvTexture();
  const envRT = pmrem.fromEquirectangular(envSrcTex);
  scene.environment = envRT.texture;
  scene.environmentIntensity = 0.85;
  pmrem.dispose();

  scene.add(new T.HemisphereLight(0xbcd0ff, 0x261a3b, 1.65));
  const key = new T.DirectionalLight(0xffdfc2, 2.6);
  key.position.set(-5, 6, 8);
  scene.add(key);

  const rim = new T.DirectionalLight(0x74d8ff, 1.8);
  rim.position.set(6, 5, -7);
  scene.add(rim);

  const clashLight = new T.PointLight(0xffe6c2, 0, 14);
  clashLight.position.set(0, 1.35, 0.6);
  scene.add(clashLight);

  const fabricTex = createFabricTexture();
  const armorTex = createArmorTexture();
  const sparkTex = createGlowSpriteTexture();

  const shell = new T.MeshStandardMaterial({
    color: 0xb2b0c2,
    roughnessMap: armorTex,
    bumpMap: armorTex,
    bumpScale: 0.018,
    metalness: 0.68,
    roughness: 0.34,
  });
  const graphite = new T.MeshStandardMaterial({
    color: 0x181b32,
    roughnessMap: armorTex,
    metalness: 0.52,
    roughness: 0.32,
  });
  const slate = loadSlateMaps(2);
  const basalt = new T.MeshStandardMaterial({
    ...slate,
    bumpScale: 0.055,
    color: 0x9890a1,
    roughness: 0.85,
    metalness: 0.18,
    flatShading: true,
  });
  const crystalMat = new T.MeshPhysicalMaterial({
    color: 0x9f6eff,
    emissive: 0x4b1d96,
    emissiveIntensity: 0.9,
    roughness: 0.14,
    metalness: 0.1,
    transparent: true,
    opacity: 0.88,
  });

  const orb = new T.SphereGeometry(1, 24, 16);
  const loop = new T.TorusGeometry(1, 0.045, 8, 40);
  const gem = new T.OctahedronGeometry(1);
  const rod = new T.CylinderGeometry(1, 1, 1, 10);

  function add(
    group: T.Object3D,
    geo: T.BufferGeometry,
    mat: T.Material,
    x: number,
    y: number,
    z: number,
    sx: number,
    sy = sx,
    sz = sx,
  ) {
    const mesh = new T.Mesh(geo, mat);
    mesh.position.set(x, y, z);
    mesh.scale.set(sx, sy, sz);
    group.add(mesh);
    return mesh;
  }

  // === COSMIC ENVIRONMENT (Deep-space eclipse, nebula, dais, floating ruins) ===
  const uniforms = {time: {value: 0}, uCast: {value: 0}, clash: {value: 0}, reveal: {value: 0}};

  // 1. Deep-space starfield
  const starCount = simple ? 400 : 1200;
  const starPositions = new Float32Array(starCount * 3);
  for (let i = 0; i < starPositions.length; i += 3) {
    starPositions[i] = (Math.random() - 0.5) * 65;
    starPositions[i + 1] = (Math.random() - 0.15) * 34;
    starPositions[i + 2] = -Math.random() * 36 - 6;
  }
  const starGeo = new T.BufferGeometry();
  starGeo.setAttribute('position', new T.BufferAttribute(starPositions, 3));
  const starMat = new T.PointsMaterial({
    color: 0xdce4ff,
    size: 0.075,
    map: sparkTex,
    transparent: true,
    opacity: 0.85,
    depthWrite: false,
    blending: T.AdditiveBlending,
  });
  scene.add(new T.Points(starGeo, starMat));

  // 2. Schwarzschild Geodesic-Raymarched Black Hole (Gargantua-style)
  const blackHole = createBlackHole({boundRadius: 5.4, tiltX: 0.25, tiltZ: -0.10, bloomLayer: true});
  blackHole.mesh.position.set(replay ? 0 : 12, replay ? 4.2 : 7.7, -17.5);
  blackHole.mesh.scale.setScalar(replay ? 1.45 : 0.46);
  scene.add(blackHole.mesh);

  // 3. Engraved Circular Ritual Dais beneath the bots
  const dais = add(scene, new T.CylinderGeometry(5.6, 6.2, 0.26, 36), basalt, 0, -0.16, 0, 1, 1, 0.72);
  dais.receiveShadow = true;

  const runeMat = new T.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    side: T.DoubleSide,
    blending: T.AdditiveBlending,
    vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `
      varying vec2 vUv;
      uniform float time, uCast, clash, reveal;
      void main() {
        vec2 p = (vUv - 0.5) * 2.0;
        float r = length(p);
        float a = atan(p.y, p.x);
        float outerRing = exp(-abs(r - 0.86) * 55.0);
        float innerRing = exp(-abs(r - 0.62) * 65.0);
        float ticks = smoothstep(0.75, 0.98, cos(a * 24.0 + time * 0.25)) * exp(-abs(r - 0.74) * 26.0);
        float pulse = 0.55 + 0.45 * uCast + 0.55 * clash + 0.35 * reveal;
        vec3 col = mix(vec3(1.0, 0.68, 0.26), vec3(0.24, 0.86, 1.0), smoothstep(-0.6, 0.6, p.x));
        float alpha = clamp((outerRing + innerRing * 0.8 + ticks * 0.9) * pulse * 0.75, 0.0, 1.0);
        if (alpha < 0.005) discard;
        gl_FragColor = vec4(col * alpha, alpha);
      }
    `,
  });
  const daisRunes = add(scene, new T.PlaneGeometry(1, 1), runeMat, 0, -0.02, 0, 10.8, 7.8, 1);
  daisRunes.rotation.x = -Math.PI / 2;
  daisRunes.layers.enable(1);

  // 4. Orbiting Floating Ruins, Monoliths & Purple Crystal Shards
  const ruinsGroup = new T.Group();
  scene.add(ruinsGroup);
  const floaters: {mesh: T.Mesh; baseY: number; speed: number; phase: number}[] = [];
  // Two broken meridians frame the observatory like a monumental astrolabe.
  // Keep their entire sweep behind the casting line, even at full recoil.
  const brass = new T.MeshStandardMaterial({color: 0xc49967, metalness: .62, roughness: .42});
  for (const side of [-1, 1]) {
    const meridian = new T.Group();
    meridian.position.set(side * 10.4, 1.7, -7);
    meridian.rotation.set(.16, side * .52, side * -.28);
    ruinsGroup.add(meridian);
    for (let i = 0; i < 4; i++) {
      const start = i * .83 + (side < 0 ? -1.64 : 1.5);
      const length = .73 - i * .035;
      for (const [radius, tube, material] of [[5.1, .32, basalt], [4.82, .055, brass]] as const) {
        const arc = add(meridian, new T.TorusGeometry(radius, tube, 9, 28, length), material, 0, 0, 0, 1);
        arc.rotation.z = start;
      }
      const angle = start + length + .06;
      const shard = add(meridian, gem, crystalMat, 5.1 * Math.cos(angle), 5.1 * Math.sin(angle), 0, .12, .24, .12);
      floaters.push({mesh: shard, baseY: shard.position.y, speed: .6, phase: angle});
    }
  }

  // 5. Nebula Mist Bands
  if (!low) {
    const mist = new T.ShaderMaterial({
      uniforms,
      transparent: true,
      depthWrite: false,
      vertexShader: 'varying vec2 st; void main(){ st = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `varying vec2 st; uniform float time,clash;
        void main(){
          float x = st.x * 21.0 - time * .28 - sign(st.x-.5)*clash*2.0;
          float y = st.y - .43 - .09 * sin(x) - .045 * sin(x * 2.3 + time * .13);
          float band = exp(-22.0 * y * y) * (.58 + .22 * sin(x * .72));
          band *= mix(1.0,smoothstep(.025,.24,abs(st.x-.5)),clamp(clash,0.,1.));
          float edge = smoothstep(0.0,.18,st.x) * smoothstep(0.0,.18,1.0-st.x)
            * smoothstep(0.0,.22,st.y) * smoothstep(0.0,.22,1.0-st.y);
          gl_FragColor = vec4(.36,.26,.58, band * edge * .38);
        }`,
    });
    add(scene, new T.PlaneGeometry(1, 1), mist, 0, 1.05, -5, 28, 3.2, 1);
    add(scene, new T.PlaneGeometry(1, 1), mist, 0, 4.15, -10, 34, 5.0, 1);
  }

  // === BOT GEOMETRIES & UPGRADED PBR MATERIALS ===
  const capeGeometry = new T.PlaneGeometry(1, 1, 18, 18);
  const cloth = capeGeometry.attributes.position;
  for (let i = 0; i < cloth.count; i++) {
    const u = cloth.getX(i), v = 0.5 - cloth.getY(i);
    cloth.setXYZ(i, u * (0.48 + 0.42 * v), -v, -0.34 * v + 0.09 * Math.cos(u * Math.PI * 5) * v);
  }
  capeGeometry.computeVertexNormals();

  const profile = (points: number[][]) =>
    new T.LatheGeometry(points.map(([r, y]) => new T.Vector2(r, y)), 20);
  const hood = profile([[0.34, -0.32], [0.35, -0.12], [0.32, 0.14], [0.24, 0.29], [0.08, 0.38], [0.004, 0.40]]);
  const mantle = profile([[0.45, -0.12], [0.39, -0.02], [0.19, 0.12]]);
  const robe = profile([[0.39, -0.45], [0.33, -0.24], [0.20, 0.08]]);

  const tabard = new T.PlaneGeometry(1, 1, 28, 32);
  const folds = tabard.attributes.position;
  const embroidery: number[] = [];
  for (let i = 0; i < folds.count; i++) {
    const x = folds.getX(i), drop = 0.5 - folds.getY(i);
    folds.setXYZ(
      i,
      x * (0.70 + 0.32 * drop),
      -drop + 0.28 * Math.abs(x) * drop * drop,
      0.14 * drop + 0.045 * Math.cos(x * 13) * drop,
    );
    const diamond = Math.abs(x) * 1.8 + Math.abs(drop - 0.66) * 3;
    const gilded = Math.abs(x) > 0.44 || Math.abs(diamond - 0.48) < 0.07;
    embroidery.push(...(gilded ? [1, 0.85, 0.53] : [0.29, 0.32, 0.36]));
  }
  tabard.setAttribute('color', new T.Float32BufferAttribute(embroidery, 3));
  tabard.computeVertexNormals();

  const palette = [0xffa054, 0x4de4ff];
  const palms = [new T.Vector3(), new T.Vector3()];

  const bots = palette.map((color, i) => {
    const side = i === 0 ? -1 : 1;
    const bot = new T.Group();
    scene.add(bot);

    // Controlled HDR emissive so bloom stays crisp without blowing out faces
    const glow = new T.MeshStandardMaterial({
      color,
      emissive: color,
      emissiveIntensity: 1.85,
      roughness: 0.2,
      metalness: 0.1,
    });
    const tint = new T.MeshStandardMaterial({
      color: i ? 0x2f7585 : 0x946844,
      roughnessMap: armorTex,
      bumpMap: armorTex,
      bumpScale: 0.02,
      roughness: 0.32,
      metalness: 0.64,
      emissive: color,
      emissiveIntensity: 0.08,
    });
    const fabric = new T.MeshPhysicalMaterial({
      color: i ? 0x134457 : 0x5c3324,
      roughnessMap: fabricTex,
      bumpMap: fabricTex,
      bumpScale: 0.025,
      roughness: 0.78,
      metalness: 0.05,
      sheen: 0.75,
      sheenRoughness: 0.55,
      sheenColor: new T.Color(i ? 0x76ecff : 0xffbe7d),
      side: T.DoubleSide,
    });
    const brocade = new T.MeshStandardMaterial({
      color: i ? 0xb5ffff : 0xffcf83,
      vertexColors: true,
      roughnessMap: fabricTex,
      side: T.DoubleSide,
      metalness: 0.34,
      roughness: 0.45,
    });

    add(bot, robe, fabric, 0, 0.88, 0, 1, 1, 0.81);
    const frontTabard = add(bot, tabard, brocade, 0, 0.91, 0.26, 0.45, 0.66, 1);
    const sidePanels: T.Mesh[] = [];
    for (const flank of [-1, 1]) {
      const panel = add(bot, tabard, brocade, flank * 0.19, 0.88, 0.11, 0.29, 0.58, 1);
      panel.rotation.z = flank * 0.36;
      sidePanels.push(panel);
      add(bot, gem, tint, flank * 0.31, 1.35, 0.04, 0.22, 0.10, 0.22).rotation.z = flank * 0.24;
      add(bot, gem, shell, flank * 0.32, 1.31, 0.06, 0.20, 0.075, 0.21);
    }
    add(bot, orb, tint, 0, 0.90, 0.025, 0.25, 0.08, 0.23);
    add(bot, gem, glow, 0, 0.90, 0.255, 0.054, 0.066, 0.03).layers.enable(1);
    add(bot, orb, graphite, 0, 1.07, 0, 0.24, 0.35, 0.19);
    add(bot, orb, shell, 0, 1.17, 0.09, 0.28, 0.22, 0.16);
    add(bot, mantle, tint, 0, 1.34, 0, 1, 1, 0.78);
    add(bot, gem, tint, 0, 1.16, 0.24, 0.19, 0.17, 0.05);
    add(bot, gem, glow, 0, 1.28, 0.285, 0.063, 0.087, 0.036).layers.enable(1);

    const head = new T.Group();
    head.position.set(0, 1.64, 0);
    bot.add(head);
    add(head, hood, fabric, 0, 0, 0, 1, 1, 0.89);
    add(head, orb, tint, 0, -0.012, 0.19, 0.26, 0.287, 0.16);
    add(head, loop, tint, 0, -0.018, 0.267, 0.25, 0.278, 0.22);
    add(head, orb, graphite, 0, -0.018, 0.225, 0.234, 0.253, 0.155);
    for (const x of [-0.09, 0.09]) {
      add(head, orb, glow, x, 0.005, 0.37, 0.036, 0.065, 0.021).layers.enable(1);
    }

    const legs = [-0.18, 0.18].map((x) => {
      const leg = new T.Group();
      leg.position.set(x, 0.71, 0);
      leg.rotation.z = x * 0.8;
      bot.add(leg);
      add(leg, orb, shell, 0, -0.15, 0, 0.115, 0.21, 0.12);
      add(leg, orb, graphite, 0, -0.32, 0.035, 0.108);
      add(leg, gem, tint, 0, -0.34, 0.12, 0.10, 0.13, 0.046);
      add(leg, orb, tint, 0, -0.48, 0, 0.106, 0.18, 0.115);
      add(leg, orb, shell, 0, -0.64, 0.065, 0.13, 0.076, 0.195);
      return leg;
    });

    const cape = add(bot, capeGeometry, fabric, 0, 1.34, -0.18, 1.38, 1.22, 1);

    const idleArm = new T.Group();
    idleArm.position.set(side * 0.32, 1.29, 0.05);
    bot.add(idleArm);
    add(idleArm, orb, tint, 0, 0, 0, 0.142);
    add(idleArm, orb, shell, side * 0.12, -0.15, 0.03, 0.102, 0.21, 0.11).rotation.z = side * 0.45;
    add(idleArm, orb, tint, side * 0.205, -0.30, 0.065, 0.10);

    const staff = new T.Group();
    staff.position.set(side * 0.21, -0.30, 0.09);
    staff.rotation.z = -side * 0.12;
    idleArm.add(staff);
    add(staff, rod, tint, 0, -0.08, 0, 0.029, 1.67, 0.029);
    const staffCrystal = add(staff, gem, glow, 0, 0.84, 0, 0.089, 0.17, 0.085);
    staffCrystal.layers.enable(1);
    for (const sign of [-1, 1]) {
      add(staff, gem, tint, sign * 0.08, 0.80, 0, 0.034, 0.16, 0.048).rotation.z = -sign * 0.32;
    }

    const arm = new T.Group();
    arm.position.set(-side * 0.35, 1.29, 0);
    bot.add(arm);
    add(arm, orb, tint, 0, 0, 0, 0.148);
    add(arm, orb, shell, -side * 0.185, 0, 0.015, 0.26, 0.096, 0.108);
    const hand = add(arm, orb, glow, -side * 0.439, 0, 0.015, 0.09);
    hand.layers.enable(1);

    return {bot, head, arm, hand, idleArm, staff, staffCrystal, cape, frontTabard, sidePanels, legs, glow, side};
  });

  // === BEAM COLLISION & IMPACT VFX ===
  const energy = new T.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    side: T.DoubleSide,
    blending: T.AdditiveBlending,
    vertexShader: `varying vec2 uvAt; void main(){uvAt=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader: `
      varying vec2 uvAt;
      uniform float time,uCast,clash,reveal;
      float glow(float d,float w){return exp(-abs(d)/w);}
      float hash(float cell){return fract(sin(cell*12.9898)*43758.5453);}
      float kink(float x,float seed){
        float cell=floor(x);
        return mix(hash(cell+seed),hash(cell+1.+seed),fract(x))*2.-1.;
      }
      float channel(float x,float seed){
        return min(1.,min(x,1.-x)*12.)*(.18*kink(x*9.,seed)+.075*kink(x*26.,seed+17.));
      }
      void main(){
        vec2 p=uvAt*2.-1.;
        vec3 amber=vec3(1.,.50,.10), cyan=vec3(.12,.82,1.);
        vec3 color=mix(amber,cyan,smoothstep(-.12,.12,p.x));
        float inward=1.-abs(p.x);
        float lengthMask=smoothstep(-.07,.0,uCast-inward)*(1.-reveal)*smoothstep(.0,.12,uCast);
        float seed=step(0.,p.x)*79.+floor(time*6.)*11.;
        float center=channel(inward,seed);
        float dist=abs(p.y-center);
        float forks=0.;
        for(int j=0;j<6;j++){
          float f=float(j), root=.09+f*.145;
          float t=(inward-root)/(.16+.12*hash(seed+f));
          if(t>=0. && t<1.){
            float dir=mod(f,2.)*2.-1.;
            float branch=channel(root,seed)+dir*t*(.38+.45*root)
              +min(t*8.,1.)*.10*kink(t*5.,seed+f*13.);
            forks+=glow(p.y-branch,.016+.014*(1.-t))*(1.-t*t);
          }
        }
        vec3 light=lengthMask*(color*(glow(dist,.12)*.9+forks*2.1)
          +mix(color,vec3(1.),.82)*glow(dist,.024)*2.6);
        vec2 flare=p*vec2(1.,.52);
        float radius=length(flare);
        light+=vec3(1.,.93,.82)*clash*(glow(radius,.16)*1.2+glow(radius,.04)*3.3
          +glow(p.y,.012)*glow(p.x,.25)*.65+glow(p.x,.009)*glow(p.y,.15)*.5);
        float alpha=clamp(max(light.r,max(light.g,light.b)),0.,1.); if(alpha<.003) discard; gl_FragColor=vec4(light/alpha,alpha);
      }`,
  });
  const effect = add(scene, new T.PlaneGeometry(2, 2), energy, 0, 0.94, 0, 4.2, 0.65, 1);

  const ward = new T.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    side: T.DoubleSide,
    blending: T.AdditiveBlending,
    vertexShader: energy.vertexShader,
    fragmentShader: `
      varying vec2 uvAt;
      uniform float time,reveal;
      void main(){
        vec2 p=uvAt*2.-1.;
        float angle=atan(p.y,p.x);
        float d=abs(length(p)-.79);
        vec3 color=mix(vec3(1.,.38,.09),vec3(.12,.80,1.),smoothstep(-.8,.8,cos(angle)));
        float crest=.77+.23*cos(angle*6.-time*1.2);
        float rim=(exp(-d*28.)*.28+exp(-d*155.)*.95)*crest;
        float alpha=clamp(rim*reveal,0.,1.); if(alpha<.003) discard; gl_FragColor=vec4(color,alpha);
      }`,
  });
  const orbit = add(scene, new T.PlaneGeometry(2, 2), ward, 0, 1.95, -0.25, 5.4, 1.16, 1);
  for (const emitter of [effect, orbit]) emitter.layers.enable(1);

  const waveMaterial = new T.MeshBasicMaterial({
    color: 0xffc680,
    transparent: true,
    opacity: 0,
    blending: T.AdditiveBlending,
    depthWrite: false,
  });
  const wave = add(scene, loop, waveMaterial, 0, 0.04, 0, 1);
  wave.rotation.x = -Math.PI / 2;
  wave.layers.enable(1);

  const particles = new Float32Array((simple ? 72 : 180) * 3);
  const positions = new T.BufferAttribute(particles, 3).setUsage(T.DynamicDrawUsage);
  const dustGeometry = new T.BufferGeometry().setAttribute('position', positions);
  const dustMaterial = new T.PointsMaterial({
    color: 0xffdfb8,
    size: 0.085,
    map: sparkTex,
    transparent: true,
    opacity: 0.72,
    blending: T.AdditiveBlending,
    depthWrite: false,
  });
  const dust = new T.Points(dustGeometry, dustMaterial);
  dust.frustumCulled = false;
  dust.layers.enable(1);
  scene.add(dust);

  const resize = new ResizeObserver(() => {
    const {clientWidth: w, clientHeight: h} = canvas.parentElement!;
    renderer.setSize(w, h, false);
    camera.aspect = w / Math.max(1, h);
    camera.updateProjectionMatrix();
    bloom?.resize();
  });
  resize.observe(canvas.parentElement!);

  const smooth = T.MathUtils.smoothstep;
  const timer = new T.Timer();
  timer.connect(document);

  let visible = true;
  let frameCount = 0;
  const intervals: number[] = [];
  let previous = 0;
  let p = progress();
  let replayCast = 0, breachFlash = 0, wasBreached = false;
  let lastCue = 0, recoil = 0, stride = 0, delayedCape = 0;

  function updateLoop() {
    previous = 0;
    renderer.setAnimationLoop(visible && !document.hidden ? render : null);
  }
  const observer = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    updateLoop();
  });
  observer.observe(canvas.parentElement!);
  document.addEventListener('visibilitychange', updateLoop);

  function render(ms: number) {
    timer.update();
    const dt = Math.min(timer.getDelta(), 0.05) || 0.016;
    const time = timer.getElapsed();

    const prevP = p;
    p = previous ? T.MathUtils.damp(p, progress(), 8, dt) : progress();
    const scrollVel = Math.min(1, Math.abs(p - prevP) / Math.max(0.001, dt) * 0.4);

    const data = replay?.();
    if (data?.atBreach && (!wasBreached || lastCue !== data.impactCue)) breachFlash = 1.8;
    wasBreached = !!data?.atBreach;
    lastCue = data?.impactCue ?? 0;
    breachFlash = T.MathUtils.damp(breachFlash, 0, 3.2, dt);
    replayCast = T.MathUtils.damp(replayCast, data ? Math.min(1, Math.abs(data.step) / Math.max(1, data.cap)) : 0, 9, dt);

    const scrollCharge = smooth(p, 0.03, 0.58) * (1 - smooth(p, 0.72, 1));
    const advance = data ? Math.max(data.finished ? 1 : 0, smooth(p, 0.77, 1)) : 0;
    const cast = data
      ? Math.min(1.18, replayCast * 0.87 + scrollCharge * 0.7 + breachFlash * 0.65) * (1 - advance * 0.85)
      : smooth(p, 0.30, 0.48) * (1 - smooth(p, 0.60, 0.75));
    const hit = data ? Math.max(breachFlash, cast * 0.59) : smooth(p, 0.46, 0.52) * (1 - smooth(p, 0.54, 0.68));

    const previousRecoil = recoil;
    recoil = T.MathUtils.damp(recoil, data ? (cast * 0.79 + breachFlash * 0.47) * (1 - advance) : hit * 0.92, 6.5, dt);
    delayedCape = T.MathUtils.damp(delayedCape, recoil * 0.7 + cast * 0.35, 3.8, dt);

    const movement = Math.min(1, Math.abs(recoil - previousRecoil) * 23 + 0.18 * cast);
    stride += dt * (4.5 + movement * 11);
    const resolve = data
      ? data.breached
        ? 0
        : 0.25 + 0.55 * Math.min(1, data.drawdown / Math.max(1, data.limit))
      : smooth(p, 0.66, 0.88);
    const approach = smooth(p, 0.0, 0.28) * (1 - smooth(p, 0.35, 0.55));

    uniforms.time.value = time;
    uniforms.uCast.value = cast;
    uniforms.clash.value = hit;
    uniforms.reveal.value = resolve;

    // Sync clash point light, black hole & floating ruins
    blackHole.update(time);
    clashLight.intensity = hit * 28 + cast * 6;
    ruinsGroup.rotation.y = .09 * Math.sin(p * Math.PI) + .018 * Math.sin(time * .14);
    for (const f of floaters) {
      f.mesh.position.y = f.baseY + Math.sin(time * f.speed + f.phase) * 0.18;
      f.mesh.rotation.y += dt * 0.18;
    }

    orbit.rotation.z = Math.sin(time * 0.18) * 0.025;
    const width = Math.min(1, camera.aspect / 1.32);
    const height = compact ? 0.84 : 1;
    orbit.scale.x = 5.4 * width;
    orbit.position.y = 1.45;
    orbit.scale.y = 0.82;

    for (const {bot, head, arm, hand, idleArm, staff, staffCrystal, cape, frontTabard, sidePanels, legs, glow, side} of bots) {
      // Approach coil -> Clash lean -> Knockback compression & spring recovery
      const hipCompress = -recoil * 0.085 - approach * 0.03;
      const idleBreath = Math.sin(time * 2.1 + side) * 0.022;
      bot.position.set(
        side * (3.65 + (data ? recoil - advance * 0.95 : recoil * 1.15 - 0.24 * cast - 0.32)) * width,
        0.015 + idleBreath + hipCompress,
        0,
      );
      bot.scale.setScalar(Math.max(0.51, width) * height * (data ? 1.35 : 1.92));

      // Shoulder coil in approach, forward lean in clash, snap-back in knockback
      const leanZ = data ? recoil * 0.19 - advance * 0.08 : -recoil * 0.24 + cast * 0.09 - approach * 0.06;
      bot.rotation.set(recoil * 0.08, -side * (0.42 + cast * 0.22 - approach * 0.14), side * leanZ);

      // Keep end-of-scroll head tracking/nod/look-at intact and blend smoothly
      head.rotation.x = -resolve * 0.16 + Math.sin(time * 1.5 + side) * 0.025 - recoil * 0.08;
      head.rotation.y = side * resolve * 0.14;

      // Casting arm extension with recoil damping + staff lift in approach
      arm.rotation.z = -side * (-0.42 + 0.52 * cast - recoil * 0.16);
      idleArm.rotation.z = side * (0.12 + 0.24 * approach + 0.16 * cast + 0.05 * Math.sin(time * 2 + side));
      staff.rotation.x = -0.18 * approach + 0.12 * cast;
      staffCrystal.scale.setScalar(0.089 * (1 + cast * 0.45 + hit * 0.3));
      glow.emissiveIntensity = 1.65 + cast * 1.1 + hit * 0.9;

      // Delayed cape billow and pleated skirt fold lag
      cape.rotation.set(
        -0.18 - 0.36 * delayedCape + (0.08 + hit * 0.18) * Math.sin(time * (1.8 + cast * 4) + side),
        0,
        side * (0.3 + delayedCape * 0.56 + 0.17 * cast),
      );
      frontTabard.rotation.x = 0.08 * delayedCape + 0.04 * Math.sin(time * 2.4 + side);
      sidePanels.forEach((panel, idx) => {
        const flank = idx === 0 ? -1 : 1;
        panel.rotation.z = flank * (0.36 + delayedCape * 0.18);
      });

      legs.forEach((leg, i) => {
        leg.rotation.x = Math.sin(stride + i * Math.PI + side) * movement * 0.48 + (i === 0 ? -0.15 : 0.12) * approach;
        leg.rotation.z = leg.position.x * 0.8 + side * (recoil * 0.16 - advance * 0.10);
        leg.position.y = 0.71 + Math.max(0, Math.sin(stride + i * Math.PI + side)) * movement * 0.065;
      });
      hand.scale.setScalar(0.08 + cast * 0.05);
      hand.getWorldPosition(palms[side < 0 ? 0 : 1]);
    }

    effect.position.addVectors(palms[0], palms[1]).multiplyScalar(0.5);
    effect.scale.set(palms[0].distanceTo(palms[1]) * 0.5, 0.98 * height, 1);
    effect.rotation.y = -Math.atan2(palms[1].z - palms[0].z, palms[1].x - palms[0].x);

    dust.position.y = effect.position.y - 0.96;
    wave.scale.setScalar(0.2 + 4.8 * smooth(p, 0.46, 0.7));
    waveMaterial.opacity = hit * 0.28;

    for (let i = 0; i < positions.count; i++) {
      const a = i * 2.39996 + time * 0.8, v = (i % 23) / 23, r = 0.08 + v * (0.34 + 2.6 * smooth(p, 0.46, 0.68));
      positions.setXYZ(i, Math.cos(a) * r + Math.sin(time * 1.4 + i) * 0.05, 0.96 + Math.sin(a) * r * 0.38, Math.sin(a * 1.3) * r * 0.4);
    }
    positions.needsUpdate = true;
    dustMaterial.opacity = hit * 0.88;

    // Scroll-linked dolly + radial camera micro-shake damped by scroll velocity & impact
    const shake = (hit * 0.028 + scrollVel * 0.012 * hit) * Math.sin(time * 34);
    camera.position.set(
      Math.sin(p * Math.PI * 1.6) * 0.65 + shake,
      3.35 - 0.45 * cast + shake * 0.5,
      14.8 - 1.25 * smooth(p, 0, 0.48) + 1.05 * smooth(p, 0.53, 0.87),
    );
    camera.lookAt(0, compact ? 2.55 : 2.45, 0);

    renderer.info.reset();
    if (bloom) bloom.render(scene, camera);
    else renderer.render(scene, camera);

    if (previous) intervals.push(ms - previous);
    previous = ms;

    if (++frameCount % 120 === 0) {
      const sum = intervals.reduce((a, b) => a + b, 0);
      const sorted = intervals.sort((a, b) => a - b);
      if (sum > 0) {
        canvas.dataset.fps = (1000 / (sorted[Math.floor(sorted.length / 2)] || 1)).toFixed(1);
        canvas.dataset.p95 = sorted[Math.floor((sorted.length - 1) * 0.95)]?.toFixed(1);
        canvas.dataset.calls = String(renderer.info.render.calls);
      }
      intervals.length = 0;
    }
  }

  updateLoop();
  return () => {
    observer.disconnect();
    resize.disconnect();
    document.removeEventListener('visibilitychange', updateLoop);
    renderer.setAnimationLoop(null);
    timer.dispose();
    const geometries = new Set<T.BufferGeometry>();
    const materials = new Set<T.Material>();
    scene.traverse((object) => {
      if (object instanceof T.Mesh || object instanceof T.Points) {
        geometries.add(object.geometry);
        if (Array.isArray(object.material)) object.material.forEach((m) => materials.add(m));
        else materials.add(object.material);
      }
    });
    geometries.forEach((g) => g.dispose());
    materials.forEach((m) => m.dispose());
    envRT.dispose();
    envSrcTex.dispose();
    slate.map.dispose();
    slate.bumpMap.dispose();
    fabricTex.dispose();
    armorTex.dispose();
    sparkTex.dispose();
    bloom?.dispose();
    renderer.dispose();
  };
}
