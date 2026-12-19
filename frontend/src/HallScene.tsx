import {useEffect, useRef, useState} from 'react';
import * as THREE from 'three';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import {EffectComposer} from 'three/addons/postprocessing/EffectComposer.js';
import {RenderPass} from 'three/addons/postprocessing/RenderPass.js';
import {UnrealBloomPass} from 'three/addons/postprocessing/UnrealBloomPass.js';

export default function HallScene() {
  const canvas = useRef<HTMLCanvasElement>(null);
  const changeView = useRef<(view:string) => void>(() => {});
  const wireframe = useRef<(value:boolean) => void>(() => {});
  const [wire, setWire] = useState(false);
  const [position, setPosition] = useState('');
  useEffect(() => {
    const element = canvas.current!;
    let renderer: THREE.WebGLRenderer;
    try { renderer = new THREE.WebGLRenderer({canvas:element, alpha:true, antialias:true}); } catch { return; }
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(42, 1, .1, 100);
    camera.position.set(0, 6, 15); camera.lookAt(0, 0, 0);
    const controls = new OrbitControls(camera,element);
    controls.enableDamping = true; controls.maxPolarAngle = Math.PI * .48;
    controls.minDistance = 9; controls.maxDistance = 30;
    const composer = new EffectComposer(renderer);
    composer.addPass(new RenderPass(scene,camera));
    composer.addPass(new UnrealBloomPass(new THREE.Vector2(1,1),.6,.5,1.1));
    const destination = new THREE.Vector3(0,6,15);
    let moving = false;
    changeView.current = view => { if (view === 'top') destination.set(0,20,1); else if (view === 'side') destination.set(14,7,8); else destination.set(0,6,15); moving = true; };
    scene.add(new THREE.HemisphereLight(0xa9beff, 0x242035, 2));
    const light = new THREE.PointLight(0xffc494, 50); light.position.set(4, 6, 3); scene.add(light);
    const stone = new THREE.MeshStandardMaterial({color:0x625a6c, roughness:.86, metalness:.18});
    const gold = new THREE.MeshStandardMaterial({color:0xd3a778, roughness:.35, metalness:.7, emissive:0x4a2554});
    wireframe.current = value => { stone.wireframe = value; };
    const group = new THREE.Group(); scene.add(group);
    const platform = new THREE.Mesh(new THREE.CylinderGeometry(4, 3.5, .55, 10), stone); group.add(platform);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(2.8, .25, 8, 50, Math.PI * 1.72), stone);
    ring.position.y = 3; ring.rotation.z = -.45; group.add(ring);
    const trim = new THREE.Mesh(new THREE.TorusGeometry(2.6, .035, 6, 48, Math.PI * 1.72), gold);
    trim.position.copy(ring.position); trim.rotation.copy(ring.rotation); group.add(trim);
    for (let i=0;i<6;i++) {
      const angle = i * Math.PI / 3;
      const column = new THREE.Mesh(new THREE.BoxGeometry(.46, 1.6 + (i % 2)*.6, .46), stone);
      column.position.set(Math.cos(angle)*3, 1, Math.sin(angle)*3); group.add(column);
      const cap = new THREE.Mesh(new THREE.BoxGeometry(.6,.16,.6), gold);
      cap.position.set(column.position.x, 1.85 + (i%2)*.6, column.position.z); group.add(cap);
      const crystal = new THREE.Mesh(new THREE.OctahedronGeometry(.18),new THREE.MeshBasicMaterial({color:i%2 ? 0xb882ff : 0xffd39a}));
      crystal.position.set(cap.position.x,cap.position.y+.35,cap.position.z); group.add(crystal);
    }
    for (let i=0;i<4;i++) {
      const side=i%2 ? 1 : -1;
      const curve = new THREE.CatmullRomCurve3([new THREE.Vector3(side*3,2,0),new THREE.Vector3(side*2,2.4,1),new THREE.Vector3(0,3,0)]);
      group.add(new THREE.Mesh(new THREE.TubeGeometry(curve,36,.025,5,false),new THREE.MeshBasicMaterial({color:i<2?0xc47dff:0xffc478})));
    }
    const shard = new THREE.Mesh(new THREE.OctahedronGeometry(.6),new THREE.MeshPhysicalMaterial({color:0xa980ff,transparent:true,opacity:.7,roughness:.15}));
    shard.position.set(5,3,0); group.add(shard);
    const eclipse = new THREE.Mesh(new THREE.SphereGeometry(1,24,16),new THREE.MeshBasicMaterial({color:0x080a15}));
    eclipse.position.set(7,7,-15); scene.add(eclipse);
    const corona = new THREE.Mesh(new THREE.RingGeometry(1.05,1.8,48),new THREE.MeshBasicMaterial({color:0xffd196,transparent:true,opacity:.5,side:THREE.DoubleSide}));
    corona.position.copy(eclipse.position); corona.position.z -= .1; scene.add(corona);
    const grid = new THREE.GridHelper(80,60,0x525074,0x22283d); grid.position.y=-3; scene.add(grid);
    const starsGeometry = new THREE.BufferGeometry();
    const points = new Float32Array(600);
    for (let i=0;i<points.length;i+=3) { points[i]=(Math.random()-.5)*45; points[i+1]=(Math.random()-.2)*25; points[i+2]=-Math.random()*25-5; }
    starsGeometry.setAttribute('position', new THREE.BufferAttribute(points,3));
    const starsMaterial = new THREE.PointsMaterial({color:0xd5cbff,size:.045}); scene.add(new THREE.Points(starsGeometry, starsMaterial));
    const resize = () => { const width=element.clientWidth, height=element.clientHeight; if (!width || !height) return; renderer.setSize(width,height,false); composer.setSize(width,height); camera.aspect=width/height; camera.updateProjectionMatrix(); };
    const observer = new ResizeObserver(resize); observer.observe(element); resize();
    const reduced = matchMedia('(prefers-reduced-motion: reduce)');
    let frame = 0;
    const timer = new THREE.Timer(); timer.connect(document);
    let lastUpdate = 0;
    function render() {
      timer.update(); const delta = Math.min(timer.getDelta(),.05);
      if (moving) { camera.position.lerp(destination,reduced.matches ? 1 : delta*2); if (camera.position.distanceTo(destination)<.05) moving=false; }
      if (!reduced.matches) { group.rotation.y += delta*.035; shard.rotation.y += delta*.4; }
      controls.update(); corona.quaternion.copy(camera.quaternion); composer.render();
      if (timer.getElapsed()-lastUpdate>.25) { setPosition(camera.position.toArray().map(n=>n.toFixed(1)).join(' / ')); lastUpdate=timer.getElapsed(); }
      frame=requestAnimationFrame(render);
    }
    render();
    const change = () => { cancelAnimationFrame(frame); render(); }; reduced.addEventListener('change',change);
    return () => { cancelAnimationFrame(frame); observer.disconnect(); reduced.removeEventListener('change',change); timer.dispose(); controls.dispose(); composer.dispose(); scene.traverse(obj => { if (obj instanceof THREE.Mesh) { obj.geometry.dispose(); (Array.isArray(obj.material) ? obj.material : [obj.material]).forEach(material => material.dispose()); } }); starsGeometry.dispose(); starsMaterial.dispose(); renderer.dispose(); };
  }, []);
  return <><canvas ref={canvas} className="hall-canvas" aria-label="Interactive Hall of Breaks 3D scene"/><div className="hall-controls">
    <button onClick={() => changeView.current('side')}>Explore in 3D</button>
    <button onClick={() => changeView.current('hero')}>Hero</button><button onClick={() => changeView.current('top')}>Top</button>
    <button aria-pressed={wire} onClick={() => {wireframe.current(!wire);setWire(!wire);}}>Wireframe</button>
    <button onClick={() => canvas.current?.requestFullscreen()}>Fullscreen</button>
    <p>Camera X / Y / Z {position}</p>
  </div></>;
}
