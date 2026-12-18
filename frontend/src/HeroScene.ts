import * as T from 'three';
import {createHeroBloom} from './HeroBloom';

// The hero owns its renderer. The contract replay keeps its existing Arena.
// https://threejsresources.com/guides/responsive-canvas
export type ReplayMotion = {step:number; cap:number; drawdown:number; limit:number; breached:boolean;atBreach:boolean;impactCue:number;finished:boolean};
export function mountHero(canvas: HTMLCanvasElement, progress: () => number, low: boolean, replay?: () => ReplayMotion) {
  let renderer: T.WebGLRenderer;
  try { renderer = new T.WebGLRenderer({canvas, alpha: true, antialias: !low}); }
  catch { return; }
  const compact = matchMedia('(max-width: 700px)').matches;
  const simple = low || compact;
  renderer.setPixelRatio(Math.min(devicePixelRatio, simple ? 1 : 1.5));
  renderer.info.autoReset=false;
  const bloom = simple ? undefined : createHeroBloom(renderer);
  const scene = new T.Scene();
  const camera = new T.PerspectiveCamera(36, 1, .1, 60);
  scene.add(new T.HemisphereLight(0xe0d8ff, 0x5a2938, 2.4));
  const key = new T.DirectionalLight(0xffe0c5, 3);
  key.position.set(-4, 5, 6);
  scene.add(key);
  const shell = new T.MeshStandardMaterial({color: 0xa6a5b4, metalness: .43, roughness: .29});
  const graphite = new T.MeshStandardMaterial({color: 0x15182e, metalness: .42, roughness: .27});
  const orb = new T.SphereGeometry(1, 24, 16);
  const loop = new T.TorusGeometry(1, .045, 8, 40);
  const palette = [0xffa054, 0x76e9ff];
  function add(group: T.Object3D, geo: T.BufferGeometry, mat: T.Material, x: number, y: number, z: number, sx: number, sy = sx, sz = sx) {
    const mesh = new T.Mesh(geo, mat);
    mesh.position.set(x,y,z);
    mesh.scale.set(sx,sy,sz);
    group.add(mesh);
    return mesh;
  }
  // Original armor, inset visor and swept side panels built from shared primitives.
  const capeGeometry = new T.PlaneGeometry(1, 1, 16, 16);
  const cloth = capeGeometry.attributes.position;
  for (let i = 0; i < cloth.count; i++) {
    const u = cloth.getX(i), v = .5 - cloth.getY(i);
    cloth.setXYZ(i, u * (.48 + .42 * v), -v, -.34 * v + .09 * Math.cos(u * Math.PI * 5) * v);
  }
  capeGeometry.computeVertexNormals();
  // Original wizard armor and draped silhouettes; shared profiles keep both costumes lightweight.
  const profile = (points: number[][]) => new T.LatheGeometry(points.map(([r,y]) => new T.Vector2(r,y)), 20);
  const hood = profile([[.34,-.32],[.35,-.12],[.32,.14],[.24,.29],[.08,.38],[.004,.40]]);
  const mantle = profile([[.45,-.12],[.39,-.02],[.19,.12]]);
  const robe = profile([[.39,-.45],[.33,-.24],[.20,.08]]);
  // Pleated, pointed robe panels with a woven border and inset diamond embroidery.
  const tabard = new T.PlaneGeometry(1,1,28,32);
  const folds = tabard.attributes.position;
  const embroidery = [];
  for(let i=0;i<folds.count;i++){
    const x=folds.getX(i), drop=.5-folds.getY(i);
    folds.setXYZ(i,x*(.70+.32*drop),-drop+.28*Math.abs(x)*drop*drop,
      .14*drop+.045*Math.cos(x*13)*drop);
    const diamond=Math.abs(x)*1.8+Math.abs(drop-.66)*3;
    const gilded=Math.abs(x)>.44 || Math.abs(diamond-.48)<.07;
    embroidery.push(...(gilded ? [1,.85,.53] : [.29,.32,.36]));
  }
  tabard.setAttribute('color',new T.Float32BufferAttribute(embroidery,3));
  tabard.computeVertexNormals();
  const gem = new T.OctahedronGeometry(1);
  const rod = new T.CylinderGeometry(1,1,1,10);
  const palms = [new T.Vector3(),new T.Vector3()];
  const bots = palette.map((color, i) => {
    const side = i === 0 ? -1 : 1;
    const bot = new T.Group();
    const glow = new T.MeshBasicMaterial({color});
    const tint = new T.MeshStandardMaterial({
      color: i ? 0x397785 : 0x886043, roughness:.29, metalness:.56,
      emissive:color, emissiveIntensity:.06,
    });
    scene.add(bot);
    const lining = new T.MeshStandardMaterial({color:i ? 0x124556 : 0x583428,roughness:.77,side:T.DoubleSide});
    add(bot,robe,lining,0,.88,0,1,1,.81);
    const brocade=new T.MeshStandardMaterial({color:i ? 0xb5ffff : 0xffcf83,vertexColors:true,side:T.DoubleSide,metalness:.27,roughness:.5});
    add(bot,tabard,brocade,0,.91,.26,.45,.66,1);
    for(const flank of [-1,1]){
      const panel=add(bot,tabard,brocade,flank*.19,.88,.11,.29,.58,1);
      panel.rotation.z=flank*.36;
      add(bot,gem,tint,flank*.31,1.35,.04,.22,.10,.22).rotation.z=flank*.24;
      add(bot,gem,shell,flank*.32,1.31,.06,.20,.075,.21);
    }
    add(bot,orb,tint,0,.90,.025,.25,.08,.23);
    add(bot,gem,glow,0,.90,.255,.054,.066,.03);
    add(bot,orb,graphite,0,1.07,0,.24,.35,.19);
    add(bot,orb,shell,0,1.17,.09,.28,.22,.16);
    add(bot,mantle,tint,0,1.34,0,1,1,.78);
    add(bot,gem,tint,0,1.16,.24,.19,.17,.05);
    add(bot,gem,glow,0,1.28,.285,.063,.087,.036);
    const head = new T.Group();
    head.position.set(0,1.64,0);
    bot.add(head);
    add(head,hood,lining,0,0,0,1,1,.89);
    add(head,orb,tint,0,-.012,.19,.26,.287,.16);
    add(head,loop,tint,0,-.018,.267,.25,.278,.22);
    add(head,orb,graphite,0,-.018,.225,.234,.253,.155);
    for(const x of [-.09,.09]){
      add(head,orb,glow,x,.005,.37,.036,.065,.021);
    }
    const legs = [-.18,.18].map(x => {
      const leg = new T.Group();
      leg.position.set(x,.71,0);
      leg.rotation.z=x*.8;
      bot.add(leg);
      add(leg,orb,shell,0,-.15,0,.115,.21,.12);
      add(leg,orb,graphite,0,-.32,.035,.108);
      add(leg,gem,tint,0,-.34,.12,.10,.13,.046);
      add(leg,orb,tint,0,-.48,0,.106,.18,.115);
      add(leg,orb,shell,0,-.64,.065,.13,.076,.195);
      return leg;
    });
    const capeMaterial = tint.clone();
    capeMaterial.side = T.DoubleSide;
    capeMaterial.roughness = .8;
    const cape = add(bot,capeGeometry,capeMaterial,0,1.34,-.18,1.38,1.22,1);
    const idleArm = new T.Group();
    idleArm.position.set(side*.32,1.29,.05);
    bot.add(idleArm);
    add(idleArm,orb,tint,0,0,0,.142);
    add(idleArm,orb,shell,side*.12,-.15,.03,.102,.21,.11).rotation.z=side*.45;
    add(idleArm,orb,tint,side*.205,-.30,.065,.10);
    const staff = new T.Group();
    staff.position.set(side*.21,-.30,.09);
    staff.rotation.z=-side*.12;
    idleArm.add(staff);
    add(staff,rod,tint,0,-.08,0,.029,1.67,.029);
    add(staff,gem,glow,0,.84,0,.089,.17,.085);
    for(const sign of [-1,1]){
      add(staff,gem,tint,sign*.08,.80,0,.034,.16,.048).rotation.z=-sign*.32;
    }
    const arm=new T.Group();
    arm.position.set(-side*.35,1.29,0);
    bot.add(arm);
    add(arm,orb,tint,0,0,0,.148);
    add(arm,orb,shell,-side*.185,0,.015,.26,.096,.108);
    const hand=add(arm,orb,glow,-side*.439,0,.015,.09);
    return {bot,head,arm,hand,idleArm,cape,legs,side};
  });

  const uniforms = {time:{value:0}, uCast:{value:0}, clash:{value:0}, reveal:{value:0}};
  // Two translucent mist bands over the backdrop. https://threejs.org/docs/pages/ShaderMaterial.html
  if (!low) {
    const mist = new T.ShaderMaterial({
      uniforms, transparent:true, depthWrite:false,
      vertexShader:'varying vec2 st; void main(){ st = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader:`varying vec2 st; uniform float time,clash;
        void main(){
          float x = st.x * 21.0 - time * .32 - sign(st.x-.5)*clash*2.0;
          float y = st.y - .43 - .09 * sin(x) - .045 * sin(x * 2.3 + time * .13);
          float band = exp(-22.0 * y * y) * (.58 + .22 * sin(x * .72));
          band *= mix(1.0,smoothstep(.025,.24,abs(st.x-.5)),clamp(clash,0.,1.));
          float edge = smoothstep(0.0,.18,st.x) * smoothstep(0.0,.18,1.0-st.x)
            * smoothstep(0.0,.22,st.y) * smoothstep(0.0,.22,1.0-st.y);
          gl_FragColor = vec4(.44,.34,.57, band * edge * .43);
        }`,
    });
    add(scene,new T.PlaneGeometry(1,1),mist,0,1.05,-4,26,2.9,1);
    add(scene,new T.PlaneGeometry(1,1),mist,0,4.15,-9,32,4.8,1);
  }
  const energy = new T.ShaderMaterial({
    uniforms, transparent:true, depthWrite:false, side:T.DoubleSide, blending:T.AdditiveBlending,
    vertexShader:`varying vec2 uvAt; void main(){uvAt=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    // Layered moving strands, based on the additive aurora technique.
    // https://threejsresources.com/guides/snow-and-aurora-shaders
    fragmentShader:`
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
        vec3 amber=vec3(1.,.46,.075), cyan=vec3(.065,.73,1.);
        vec3 color=mix(amber,cyan,smoothstep(-.12,.12,p.x));
        float inward=1.-abs(p.x);
        float lengthMask=smoothstep(-.07,.0,uCast-inward)*(1.-reveal)*smoothstep(.0,.12,uCast);
        float seed=step(0.,p.x)*79.+floor(time*5.)*11.;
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
        vec3 light=lengthMask*(color*(glow(dist,.12)*.85+forks*2.)
          +mix(color,vec3(1.),.78)*glow(dist,.026)*2.4);
        vec2 flare=p*vec2(1.,.52);
        float radius=length(flare);
        light+=vec3(1.,.91,.78)*clash*(glow(radius,.16)*1.1+glow(radius,.04)*3.1
          +glow(p.y,.012)*glow(p.x,.25)*.6+glow(p.x,.009)*glow(p.y,.15)*.45);
        float alpha=clamp(max(light.r,max(light.g,light.b)),0.,1.); if(alpha<.003) discard; gl_FragColor=vec4(light/alpha,alpha);
      }`,
  });
  const effect = add(scene,new T.PlaneGeometry(2,2),energy,0,.94,0,4.2,.65,1);
  const ward = new T.ShaderMaterial({
    uniforms, transparent:true, depthWrite:false, side:T.DoubleSide, blending:T.AdditiveBlending,
    vertexShader:energy.vertexShader,
    fragmentShader:`
      varying vec2 uvAt;
      uniform float time,reveal;
      void main(){
        vec2 p=uvAt*2.-1.;
        float angle=atan(p.y,p.x);
        float d=abs(length(p)-.79);
        vec3 color=mix(vec3(1.,.33,.07),vec3(.09,.75,1.),smoothstep(-.8,.8,cos(angle)));
        float crest=.77+.23*cos(angle*6.-time*1.2);
        float rim=(exp(-d*28.)*.28+exp(-d*155.)*.95)*crest;
        float alpha=clamp(rim*reveal,0.,1.); if(alpha<.003) discard; gl_FragColor=vec4(color,alpha);
      }`,
  });
  const orbit = add(scene,new T.PlaneGeometry(2,2),ward,0,1.95,-.25,5.4,1.16,1);
  for (const emitter of [effect, orbit]) emitter.layers.enable(1);
  const waveMaterial = new T.MeshBasicMaterial({color:0xffba6c,transparent:true,opacity:0,blending:T.AdditiveBlending,depthWrite:false});
  const wave = add(scene,loop,waveMaterial,0,.026,0,1);
  wave.rotation.x = -Math.PI/2;
  wave.layers.enable(1);

  // One draw call for staged sparks. https://threejsresources.com/guides/particles
  const particles = new Float32Array((simple ? 64 : 160)*3);
  const positions = new T.BufferAttribute(particles,3).setUsage(T.DynamicDrawUsage);
  const dustGeometry = new T.BufferGeometry().setAttribute('position',positions);
  const dustMaterial = new T.PointsMaterial({color:0xffd3ad,size:.034,transparent:true,opacity:.65,blending:T.AdditiveBlending,depthWrite:false});
  const dust = new T.Points(dustGeometry,dustMaterial);
  dust.frustumCulled=false;
  scene.add(dust);

  const resize = new ResizeObserver(() => {
    const {clientWidth:w,clientHeight:h} = canvas.parentElement!;
    renderer.setSize(w,h,false);
    camera.aspect=w/Math.max(1,h);
    camera.updateProjectionMatrix();
    bloom?.resize();
  });
  resize.observe(canvas.parentElement!);
  const smooth=T.MathUtils.smoothstep;
  let visible=true, frameCount=0;
  const intervals: number[]=[];
  let previous=0;
  let p=progress();
  let replayCast=0, breachFlash=0, wasBreached=false;
  let lastCue=0, recoil=0, stride=0;
  // https://threejsresources.com/guides/dispose-memory
  function updateLoop() {
    previous=0;
    renderer.setAnimationLoop(visible && !document.hidden ? render : null);
  }
  const observer=new IntersectionObserver(([entry]) => {visible=entry.isIntersecting;updateLoop();});
  observer.observe(canvas.parentElement!);
  document.addEventListener('visibilitychange',updateLoop);
  function render(ms:number) {
    const time=ms*.001;
    // Frame-rate independent scroll easing. https://threejs.org/docs/pages/MathUtils.html
    p=previous ? T.MathUtils.damp(p,progress(),8,Math.min(.05,(ms-previous)*.001)) : progress();
    const data=replay?.();
    const dt=previous ? Math.min(.05,(ms-previous)*.001) : .016;
    if (data?.atBreach && (!wasBreached || lastCue !== data.impactCue)) breachFlash=1.8;
    wasBreached=!!data?.atBreach;
    lastCue=data?.impactCue ?? 0;
    breachFlash=T.MathUtils.damp(breachFlash,0,3.2,dt);
    replayCast=T.MathUtils.damp(replayCast,data ? Math.min(1,Math.abs(data.step)/Math.max(1,data.cap)) : 0,9,dt);
    const scrollCharge=smooth(p,.03,.58)*(1-smooth(p,.72,1));
    const advance=data ? Math.max(data.finished ? 1 : 0,smooth(p,.77,1)) : 0;
    const cast=data ? Math.min(1.18,replayCast*.87 + scrollCharge*.7 + breachFlash*.65)*(1-advance*.85) : smooth(p,.33,.49)*(1-smooth(p,.58,.73));
    const hit=data ? Math.max(breachFlash,cast*.59) : smooth(p,.48,.52)*(1-smooth(p,.51,.65));
    const previousRecoil=recoil;
    recoil=T.MathUtils.damp(recoil,data ? (cast*.79+breachFlash*.47)*(1-advance) : hit*.86,7,dt);
    const movement=Math.min(1,Math.abs(recoil-previousRecoil)*23+.18*cast);
    stride += dt*(5+movement*12);
    const resolve=data ? (data.breached ? 0 : .25+.55*Math.min(1,data.drawdown/Math.max(1,data.limit))) : smooth(p,.66,.85);
    uniforms.time.value=time;
    uniforms.uCast.value=cast;
    uniforms.clash.value=hit;
    uniforms.reveal.value=resolve;
    orbit.rotation.z=Math.sin(time*.18)*.025;
    const width=Math.min(1,camera.aspect/1.32);
    const height=compact ? .84 : 1;

    orbit.scale.x=5.4*width;
    orbit.position.y=1.45;
    orbit.scale.y=.82;
    for(const {bot,head,arm,hand,idleArm,cape,legs,side} of bots){
      bot.position.set(side*(3.65+(data ? recoil-advance*.95 : recoil-.22*cast-.32))*width,.015+Math.sin(time*2+side)*.025,0);
      bot.scale.setScalar(Math.max(.51,width)*height*(data ? 1.35 : 1.92));
      bot.rotation.set(0,-side*(.43+cast*.18),side*(data ? recoil*.19-advance*.08 : -recoil*.17));
      head.rotation.x=-resolve*.16+Math.sin(time*1.5+side)*.025;
      arm.rotation.z=-side*(-.42+.47*cast);
      idleArm.rotation.z=side*(.12 + .18*cast + .06*Math.sin(time*2+side));
      cape.rotation.set(-.18 - .32*cast + (.08+hit*.15)*Math.sin(time*(1.8+cast*4)+side), 0, side*(.3 + recoil*.54 + .17*cast));
      legs.forEach((leg,i)=>{
        leg.rotation.x=Math.sin(stride+i*Math.PI+side)*movement*.48;
        leg.rotation.z=leg.position.x*.8+side*(recoil*.13-advance*.10);
        leg.position.y=.71+Math.max(0,Math.sin(stride+i*Math.PI+side))*movement*.065;
      });
      hand.scale.setScalar(.08+cast*.045);
      hand.getWorldPosition(palms[side < 0 ? 0 : 1]);
    }
    effect.position.addVectors(palms[0],palms[1]).multiplyScalar(.5);
    effect.scale.set(palms[0].distanceTo(palms[1])*.5,.95*height,1);
    effect.rotation.y=-Math.atan2(palms[1].z-palms[0].z,palms[1].x-palms[0].x);
    dust.position.y=effect.position.y-.96;
    wave.scale.setScalar(.2+4.5*smooth(p,.47,.7));
    waveMaterial.opacity=hit*.24;
    for(let i=0;i<positions.count;i++){
      const a=i*2.39996, v=(i%23)/23, r=.08+v*(.32+2.5*smooth(p,.48,.68));
      positions.setXYZ(i,Math.cos(a)*r+Math.sin(time*1.4+i)*.05,.96+Math.sin(a)*r*.38,Math.sin(a*1.3)*r*.4);
    }
    positions.needsUpdate=true;
    dustMaterial.opacity=hit*.84;
    // Scroll-linked dolly and damped impact. https://threejsresources.com/guides/scroll-animations
    camera.position.set(Math.sin(p*Math.PI*1.6)*.65+Math.sin(time*32)*hit*.024,3.35-.45*cast,14.8-1.25*smooth(p,0,.48)+1.05*smooth(p,.53,.87));
    camera.lookAt(0,compact ? 2.55 : 2.45,0);
    renderer.info.reset();
    if(bloom) bloom.render(scene,camera);
    else renderer.render(scene,camera);
    if(previous) intervals.push(ms-previous);
    previous=ms;

    if(++frameCount%120===0){
      const sum=intervals.reduce((a,b)=>a+b,0);
      const sorted=intervals.sort((a,b)=>a-b);
      if(sum>0){
        canvas.dataset.fps=(1000/(sorted[Math.floor(sorted.length/2)]||1)).toFixed(1);
        canvas.dataset.p95=sorted[Math.floor((sorted.length-1)*.95)]?.toFixed(1);
        canvas.dataset.calls=String(renderer.info.render.calls);
      }
      intervals.length=0;
    }
  }
  updateLoop();
  return ()=>{
    observer.disconnect();
    resize.disconnect();
    document.removeEventListener('visibilitychange',updateLoop);
    renderer.setAnimationLoop(null);
    const geometries=new Set<T.BufferGeometry>(), materials=new Set<T.Material>();
    scene.traverse(object=>{
      if(object instanceof T.Mesh || object instanceof T.Points){geometries.add(object.geometry);materials.add(object.material);}
    });
    geometries.forEach(geometry=>geometry.dispose());
    materials.forEach(material=>material.dispose());
    bloom?.dispose();
    renderer.dispose();
  };
}



