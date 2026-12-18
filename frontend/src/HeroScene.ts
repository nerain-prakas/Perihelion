import * as T from 'three';
import {createHeroBloom} from './HeroBloom';

// The hero owns its renderer. The contract replay keeps its existing Arena.
// https://threejsresources.com/guides/responsive-canvas
export function mountHero(canvas: HTMLCanvasElement, progress: () => number, low: boolean) {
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
  const jet = new T.ConeGeometry(1, 2, 12);
  const bots = palette.map((color, i) => {
    const side = i === 0 ? -1 : 1;
    const bot = new T.Group();
    const glow = new T.MeshBasicMaterial({color});
    const tint = new T.MeshStandardMaterial({
      color: i ? 0x397785 : 0x886043, roughness:.29, metalness:.56,
      emissive:color, emissiveIntensity:.06,
    });
    scene.add(bot);
    add(bot,orb,graphite,0,.61,0,.37,.43,.31);
    add(bot,orb,shell,0,.67,.14,.34,.37,.24).rotation.x=-.2;
    add(bot,loop,glow,0,.72,.375,.073);
    const head = new T.Group();
    head.position.set(0,1.27,0);
    bot.add(head);
    add(head,orb,shell,0,0,0,.58,.48,.51).rotation.z=side*.10;
    add(head,orb,tint,0,-.02,.32,.51,.345,.239);
    add(head,orb,graphite,0,-.015,.40,.45,.305,.19);
    // Ring optics sit on the visor surface and remain visible in profile.
    for(const x of [-.157,.157]){
      const eye=add(head,loop,glow,x,.016,.587,.073,.116,.073);
      eye.rotation.y=x*1.5;
    }
    const ear=add(head,loop,glow,side*.569,-.035,-.015,.142);
    ear.rotation.y=Math.PI/2;
    for(const x of [-.235,.235]){
      add(bot,orb,graphite,x,.265,0,.14,.24,.17).rotation.z=x*.6;
      add(bot,orb,tint,x,.19,.13,.163,.13,.16);
      add(bot,orb,shell,x,.085,.18,.183,.084,.27);
    }
    const wing=add(bot,jet,tint,side*.52,.59,-.22,.22,.49,.11);
    wing.rotation.z=side*1.12;
    const arm=new T.Group();
    arm.position.set(-side*.28,.77,0);
    bot.add(arm);
    add(arm,orb,tint,0,0,0,.148);
    add(arm,orb,shell,-side*.185,0,.015,.26,.096,.108);
    const hand=add(arm,orb,glow,-side*.439,0,.015,.09);
    return {bot,head,arm,hand,side};
  });

  const uniforms = {time:{value:0}, uCast:{value:0}, clash:{value:0}, reveal:{value:0}};
  const energy = new T.ShaderMaterial({
    uniforms, transparent:true, depthWrite:false, side:T.DoubleSide, blending:T.AdditiveBlending,
    vertexShader:`varying vec2 uvAt; void main(){uvAt=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    // Layered moving strands, based on the additive aurora technique.
    // https://threejsresources.com/guides/snow-and-aurora-shaders
    fragmentShader:`
      varying vec2 uvAt;
      uniform float time,uCast,clash,reveal;
      float glow(float d,float w){return exp(-abs(d)/w);}
      void main(){
        vec2 p=uvAt*2.-1.;
        vec3 amber=vec3(1.,.29,.06), cyan=vec3(.06,.65,1.);
        vec3 color=mix(amber,cyan,smoothstep(-.12,.12,p.x));
        float inward=1.-abs(p.x);
        float wing=smoothstep(.50,.75,abs(p.x))*(1.-smoothstep(.84,1.,abs(p.x)));
        float lengthMask=smoothstep(0.,.07,inward)*smoothstep(-.1,.03,uCast-inward)*(1.-reveal);
        float trails=0.;
        for(int j=0;j<4;j++){
          float f=float(j);
          float wave=sin(inward*12.+time*2.+f*1.7)*.20+sin(inward*23.-time+f)*.09;
          trails+=glow(p.y-wave*(.35+.65*abs(p.x)),.011+f*.005)*(.50-f*.06);
        }
        vec3 light=color*trails*(lengthMask*1.1+wing*.55);
        vec2 flare=p*vec2(1.,.52);
        float radius=length(flare);
        light+=vec3(1.,.66,.30)*clash*(glow(radius,.13)*.85+glow(radius,.028)*2.4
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
  // https://threejsresources.com/guides/dispose-memory
  function updateLoop() {
    previous=0;
    renderer.setAnimationLoop(visible && !document.hidden ? render : null);
  }
  const observer=new IntersectionObserver(([entry]) => {visible=entry.isIntersecting;updateLoop();});
  observer.observe(canvas.parentElement!);
  document.addEventListener('visibilitychange',updateLoop);
  function render(ms:number) {
    const p=progress(), time=ms*.001;
    const cast=smooth(p,.33,.49)*(1-smooth(p,.58,.73));
    const hit=smooth(p,.44,.5)*(1-smooth(p,.51,.65));
    const resolve=smooth(p,.66,.85);
    uniforms.time.value=time;
    uniforms.uCast.value=cast;
    uniforms.clash.value=hit;
    uniforms.reveal.value=resolve;
    orbit.rotation.z=Math.sin(time*.18)*.09;
    const width=Math.min(1,camera.aspect/1.32);
    const height=compact ? .84 : 1;
    effect.scale.set(4.2*width,.72*height,1);
    effect.position.y=.79*height;
    orbit.scale.x=5.4*width;
    for(const {bot,head,arm,hand,side} of bots){
      bot.position.set(side*(3.65-.42*cast)*width,.015+Math.sin(time*2+side)*.025,0);
      bot.scale.setScalar(Math.max(.51,width)*height);
      bot.rotation.set(0,-side*(.60+cast*.30),side*cast*.12);
      head.rotation.x=-resolve*.16+Math.sin(time*1.5+side)*.025;
      arm.rotation.z=-side*(-.51+.65*cast);
      hand.scale.setScalar(.09+cast*.065);
    }
    wave.scale.setScalar(.2+4.5*smooth(p,.47,.7));
    waveMaterial.opacity=hit*.24;
    for(let i=0;i<positions.count;i++){
      const a=i*2.39996, v=(i%23)/23, r=.08+v*(.32+2.5*smooth(p,.48,.68));
      positions.setXYZ(i,Math.cos(a)*r+Math.sin(time*1.4+i)*.05,.96+Math.sin(a)*r*.38,Math.sin(a*1.3)*r*.4);
    }
    positions.needsUpdate=true;
    dustMaterial.opacity=hit*.84;
    // Scroll-linked dolly and damped impact. https://threejsresources.com/guides/scroll-animations
    camera.position.set(Math.sin(p*4)*.23+Math.sin(time*32)*hit*.024,3.2,14.6-.95*smooth(p,0,.4)+.65*smooth(p,.5,.72));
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



