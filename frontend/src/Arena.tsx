import {useEffect, useRef} from 'react';
import * as THREE from 'three';

// Decorative landing scene only: no claim or replay outcome is represented.
// Hall and instancing: https://threejsresources.com/guides/performance-optimization
export default function Arena({duel}:{duel?:{step:number;cap:number;drawdown:number;limit:number;breached:boolean}}) {
  const duelRef=useRef(duel); duelRef.current=duel;
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const element = canvas.current;
    if (!element) return;
    let renderer: THREE.WebGLRenderer;
    try { renderer = new THREE.WebGLRenderer({canvas:element, alpha:true, antialias:true}); } catch { return; }
    renderer.setPixelRatio(Math.min(devicePixelRatio, matchMedia('(pointer: coarse)').matches ? 1.5 : 2));
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(38, 1, .1, 100);
    camera.position.set(0, 3.4, 15); camera.lookAt(0, 2.5, 0);
    scene.add(new THREE.HemisphereLight(0xbac9ff, 0x251320, 2));
    const light = new THREE.DirectionalLight(0xffc8a1, 2); light.position.set(-4, 7, 6); scene.add(light);
    // Decorative observatory: original procedural geometry, guided by MCP instancing advice.
    const stone = new THREE.MeshStandardMaterial({color:0x282335, roughness:.95});
    const gold = new THREE.MeshBasicMaterial({color:0xd89b77, transparent:true, opacity:.55});
    const columnGeometry = new THREE.BoxGeometry(.55, 7, .8);
    const columns = new THREE.InstancedMesh(columnGeometry, stone, 8);
    const matrix = new THREE.Matrix4();
    for (let i=0;i<8;i++) { const side=i<4 ? -1:1; const n=i%4; matrix.makeRotationZ(side*(.10+n*.04)); matrix.setPosition(side*(5.4+n*.85), 2.4+n*.15, -4-n*1.6); columns.setMatrixAt(i,matrix); }
    columns.instanceMatrix.needsUpdate=true; scene.add(columns); columns.visible=false;
    // Distant silhouettes are decorative procedural geometry.
    for (let layer=0; layer<2; layer++) {
      const peaks:number[]=[];
      for(let i=0;i<22;i++){const x=-18+i*1.8, y=1.3+Math.abs(Math.sin(i*2.3+layer))*2.5; peaks.push(x,-2,-9-layer*3,x+1.8,-2,-9-layer*3,x+.9,y,-9-layer*3);}
      const landscape=new THREE.BufferGeometry(); landscape.setAttribute('position',new THREE.Float32BufferAttribute(peaks,3)); landscape.computeVertexNormals();
      const silhouette=new THREE.Mesh(landscape,new THREE.MeshBasicMaterial({color:layer ? 0x29233c : 0x171a2d,side:THREE.DoubleSide})); silhouette.visible=false; scene.add(silhouette);
    }
    const moon = new THREE.Mesh(new THREE.SphereGeometry(4.1,48,32),new THREE.MeshBasicMaterial({color:0x1a1b31})); moon.position.set(0,6,-20); scene.add(moon); moon.visible=false;
    const halo = new THREE.Mesh(new THREE.TorusGeometry(4.16,.025,8,96),gold); halo.position.copy(moon.position); scene.add(halo); halo.visible=false;
    const starsGeometry = new THREE.BufferGeometry(); const starsPositions = new Float32Array(900);
    for(let i=0;i<starsPositions.length;i+=3){ starsPositions[i]=(Math.random()-.5)*40; starsPositions[i+1]=Math.random()*16; starsPositions[i+2]=-12-Math.random()*12; }
    starsGeometry.setAttribute('position',new THREE.BufferAttribute(starsPositions,3));
    const stars = new THREE.Points(starsGeometry,new THREE.PointsMaterial({color:0xd1c7e8,size:.035,transparent:true,opacity:.7})); scene.add(stars);
    const metal = new THREE.MeshStandardMaterial({color:0xc9d5df, metalness:.65, roughness:.3});
    const dark = new THREE.MeshStandardMaterial({color:0x161826, metalness:.45, roughness:.4});
    const stage = new THREE.Mesh(new THREE.CylinderGeometry(5.7, 6, .35, 48), new THREE.MeshStandardMaterial({color:0x292334, roughness:.85}));
    stage.position.y = -.28; scene.add(stage); stage.visible=false;
    const ring = new THREE.Mesh(new THREE.TorusGeometry(4.4, .025, 8, 80), new THREE.MeshBasicMaterial({color:0xb58184})); ring.rotation.x = Math.PI/2; ring.position.y = -.08; scene.add(ring); ring.visible=false;
    for(const radius of [1.4,2.2,3.0,3.8,5.1]) { const line=new THREE.Mesh(new THREE.TorusGeometry(radius,.018,6,96),gold); line.rotation.x=Math.PI/2; line.position.y=-.06; line.visible=false; scene.add(line); }
    const tiles=new THREE.InstancedMesh(new THREE.BoxGeometry(.7,.025,.7),new THREE.MeshStandardMaterial({color:0x514053,metalness:.45,roughness:.45}),160);
    for(let i=0;i<160;i++){const a=i*2.399, r=Math.sqrt(i/160)*5.25;matrix.makeRotationY(a);matrix.setPosition(Math.cos(a)*r,-.075,Math.sin(a)*r);tiles.setMatrixAt(i,matrix);} tiles.instanceMatrix.needsUpdate=true;scene.add(tiles);tiles.visible=false;
    const makeBot = (side:number, color:number) => {
      const bot = new THREE.Group(); bot.position.x = side*3.2; scene.add(bot);
      const glow = new THREE.MeshBasicMaterial({color});
      const part = (geometry:THREE.BufferGeometry, material:THREE.Material, x:number,y:number,z:number) => { const m = new THREE.Mesh(geometry,material); m.position.set(x,y,z); bot.add(m); return m; };
      part(new THREE.SphereGeometry(.65,24,16), metal,0,2.2,0);
      const face = part(new THREE.SphereGeometry(.53,24,16),dark,0,2.2,.51); face.scale.set(1,.72,.52);
      for (const x of [-.2,.2]) { const eye=part(new THREE.SphereGeometry(.075,12,8),glow,x,2.2,.79); eye.scale.y=1.5; }
      const body=part(new THREE.CapsuleGeometry(.36,.55,4,12),metal,0,1.15,0); body.rotation.z=side*.08;
      part(new THREE.SphereGeometry(.12,12,8),glow,0,1.25,.34);
      for (const x of [-.24,.24]) { part(new THREE.CapsuleGeometry(.12,.35,4,10),dark,x,.48,0); part(new THREE.SphereGeometry(.2,12,8),metal,x,.17,.12).scale.set(1,.6,1.5); }
      const arm=part(new THREE.CapsuleGeometry(.12,.65,4,10),metal,-side*.55,1.45,0); arm.rotation.z=side*1.05;
      part(new THREE.SphereGeometry(.19,12,8),glow,-side*.94,1.65,0);
      const ear=part(new THREE.TorusGeometry(.19,.035,8,24),glow,side*.61,2.22,.05); ear.rotation.y=Math.PI/2;
      const cape=part(new THREE.ConeGeometry(.53,1.05,4),dark,side*.15,1.1,-.28); cape.rotation.z=side*.3;
      return bot;
    };
    const bots=[makeBot(-1,0xff9c63),makeBot(1,0x76dbff)];
    // Spell system: additive, depth-write-off light per https://threejsresources.com/guides/god-rays-volumetric-light (r186).
    const beams=[0xff9c63,0x76dbff].map((color,i) => { const m=new THREE.Mesh(new THREE.CylinderGeometry(.035,.075,2.3,12,1,true),new THREE.MeshBasicMaterial({color,transparent:true,opacity:.8,blending:THREE.AdditiveBlending,depthWrite:false})); m.rotation.z=Math.PI/2; m.position.set(i ? 1.15 : -1.15,1.65,0); m.scale.y=.001; scene.add(m); return m; });
    const spark=new THREE.Mesh(new THREE.IcosahedronGeometry(.22,2),new THREE.MeshBasicMaterial({color:0xffe5bb,transparent:true,opacity:.9,blending:THREE.AdditiveBlending,depthWrite:false})); spark.position.set(0,1.65,0); spark.scale.setScalar(.001); scene.add(spark);
    // Decorative collision shards: user-provided triangle displacement; GPU attribute pattern
    // https://threejsresources.com/guides/snow-and-aurora-shaders (r186).
    const shardBase=new THREE.IcosahedronGeometry(.4,2);
    const shardGeometry=shardBase.index ? shardBase.toNonIndexed() : shardBase;
    if(shardGeometry !== shardBase) shardBase.dispose();
    shardGeometry.computeVertexNormals();
    const normals=shardGeometry.getAttribute('normal'), directions=new Float32Array(normals.count*3);
    for(let i=0;i<normals.count;i+=3){const speed=.5+Math.random()*1.2;for(let j=0;j<3;j++){const k=(i+j)*3; directions[k]=(normals.getX(i)+normals.getX(i+1)+normals.getX(i+2))/3*speed;directions[k+1]=(normals.getY(i)+normals.getY(i+1)+normals.getY(i+2))/3*speed;directions[k+2]=(normals.getZ(i)+normals.getZ(i+1)+normals.getZ(i+2))/3*speed;}}
    shardGeometry.setAttribute('aDirection',new THREE.BufferAttribute(directions,3));
    const shardMaterial=new THREE.ShaderMaterial({uniforms:{uProgress:{value:0},uOpacity:{value:0}},vertexShader:`attribute vec3 aDirection; uniform float uProgress; varying vec3 vNormal; void main(){vNormal=normalize(normalMatrix*normal);gl_Position=projectionMatrix*modelViewMatrix*vec4(position+aDirection*uProgress,1.);}`,fragmentShader:`uniform float uOpacity; varying vec3 vNormal; void main(){float l=dot(normalize(vNormal),normalize(vec3(.5,1.,.8)))*.5+.5;gl_FragColor=vec4(vec3(1.,.55,.26)*l,uOpacity);}`,transparent:true,depthWrite:false,side:THREE.DoubleSide});
    const shards=new THREE.Mesh(shardGeometry,shardMaterial);shards.position.set(0,1.65,.1);shards.frustumCulled=false;scene.add(shards);
    // Curved energy threads are decorative, based on the additive blending guide.
    const threads:THREE.Mesh[]=[];
    for(let side of [-1,1]) for(let j=0;j<3;j++){const curve=new THREE.CatmullRomCurve3([new THREE.Vector3(side*2.3,1.65,0),new THREE.Vector3(side*1.6,1.65+(j-1)*.25,.1),new THREE.Vector3(side*.8,1.65-(j-1)*.3,.1),new THREE.Vector3(0,1.65,0)]);const material=new THREE.MeshBasicMaterial({color:side<0?0xffa568:0x78ddff,transparent:true,opacity:.72,blending:THREE.AdditiveBlending,depthWrite:false});const line=new THREE.Mesh(new THREE.TubeGeometry(curve,32,.012,5,false),material);line.scale.setScalar(.001);scene.add(line);threads.push(line);}
    // Decorative crossing arcs, not replay outcomes; additive blend from MCP volumetric guide.
    const arcs=[0xff9c63,0x76dbff].map((color,i)=>{const m=new THREE.Mesh(new THREE.TorusGeometry(3.5,.035,8,100,Math.PI*1.55),new THREE.MeshBasicMaterial({color,transparent:true,opacity:.8,blending:THREE.AdditiveBlending,depthWrite:false}));m.position.set(0,2,0);m.rotation.x=.5;m.rotation.z=i*Math.PI;m.scale.setScalar(.001);scene.add(m);return m;});
    // Camera rig: scroll dolly, based on https://threejsresources.com/guides/character-camera (r186).
    const resize=()=>{const w=element.clientWidth,h=element.clientHeight; if (!w || !h) return; renderer.setSize(w,h,false); camera.aspect=w/h; camera.updateProjectionMatrix();};
    window.addEventListener('resize',resize); resize();
    const motion=matchMedia('(prefers-reduced-motion: reduce)'); let frame=0;
    const render=(time:number)=>{const hero=element.closest('.arena-hero'); const rect=hero?.getBoundingClientRect(); const p=rect ? THREE.MathUtils.clamp(-rect.top / Math.max(1,rect.height-innerHeight),0,1) : 0; const data=duelRef.current; const clash=data ? Math.min(1,Math.abs(data.step)/Math.max(1,data.cap)) : motion.matches ? 0 : THREE.MathUtils.smoothstep(p,.08,.65); bots.forEach((bot,i)=>{bot.position.y=motion.matches ? 0 : Math.sin(time*.0015+i)*.07; bot.rotation.z=(i ? -1 : 1)*clash*.08;}); beams.forEach((b,i)=>{b.scale.y=Math.max(.001,clash);b.visible=!data || (data.step!==0 && (data.step<0 ? i===0 : i===1));}); spark.scale.setScalar(Math.max(.001,clash*(1+.15*Math.sin(time*.005)))); const burst=data ? (data.breached ? .8 : 0) : motion.matches ? 0 : THREE.MathUtils.smoothstep(p,.34,.62)*(1-THREE.MathUtils.smoothstep(p,.72,.94)); shardMaterial.uniforms.uProgress.value=burst*1.3; shardMaterial.uniforms.uOpacity.value=burst*.85; threads.forEach((line,i)=>{line.visible=!data || (data.step!==0 && (data.step<0 ? i<3 : i>=3)); line.scale.setScalar(Math.max(.001,clash)); line.rotation.x=motion.matches?0:Math.sin(time*.001+i)*.10;}); const reveal=data ? Math.max(.12,1-Math.min(1,data.drawdown/Math.max(1,data.limit))*.8) : motion.matches ? 0 : THREE.MathUtils.smoothstep(p,.62,.96); arcs.forEach((a,i)=>{a.scale.setScalar(Math.max(.001,reveal));a.rotation.z=(i ? Math.PI : 0)+(motion.matches ? 0 : time*.00015);}); camera.position.z=15-clash*.9+reveal*.8; renderer.render(scene,camera); frame=requestAnimationFrame(render);};
    frame=requestAnimationFrame(render);
    return ()=>{cancelAnimationFrame(frame);window.removeEventListener('resize',resize);scene.traverse(o=>{if(o instanceof THREE.Mesh){o.geometry.dispose();const materials=Array.isArray(o.material)?o.material:[o.material];materials.forEach(m=>m.dispose());}});starsGeometry.dispose(); (stars.material as THREE.Material).dispose(); renderer.dispose();};
  }, []);
  return <canvas ref={canvas} className={duel ? "duel-canvas" : "arena-canvas"} aria-hidden="true"/>;
}
