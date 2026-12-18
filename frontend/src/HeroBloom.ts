import * as T from 'three';
import {FullScreenQuad} from 'three/addons/postprocessing/Pass.js';

// Selective layer render and separable blur. Quarter resolution keeps the
// two blur passes cheap. https://threejsresources.com/guides/post-processing
export function createHeroBloom(renderer: T.WebGLRenderer) {
  const mask = new T.WebGLRenderTarget(1, 1, {depthBuffer:false});
  const horizontal = new T.WebGLRenderTarget(1, 1, {depthBuffer:false});
  const blur = new T.ShaderMaterial({
    uniforms: {source:{value:mask.texture}, stride:{value:new T.Vector2()}, composite:{value:false}},
    vertexShader: `varying vec2 coords; void main(){coords=uv;gl_Position=vec4(position.xy,0.,1.);}`,
    fragmentShader: `
      varying vec2 coords;
      uniform sampler2D source;
      uniform vec2 stride;
      uniform bool composite;
      void main(){
        vec3 glow=texture2D(source,coords).rgb*.227027;
        glow+=(texture2D(source,coords+stride*1.384615).rgb+texture2D(source,coords-stride*1.384615).rgb)*.316216;
        glow+=(texture2D(source,coords+stride*3.230769).rgb+texture2D(source,coords-stride*3.230769).rgb)*.070270;
        float alpha=clamp(max(glow.r,max(glow.g,glow.b))*.68,0.,1.);
        if(composite && alpha < .004) discard;
        gl_FragColor=composite ? vec4(glow*.85/alpha,alpha) : vec4(glow,1.);
      }`,
    depthTest:false, depthWrite:false, transparent:true,
  });
  const quad = new FullScreenQuad(blur);
  const size = new T.Vector2();
  return {
    resize() {
      renderer.getDrawingBufferSize(size);
      const width = Math.max(1, Math.ceil(size.x / 4));
      const height = Math.max(1, Math.ceil(size.y / 4));
      mask.setSize(width,height);
      horizontal.setSize(width,height);
    },
    render(scene: T.Scene, camera: T.Camera) {
      camera.layers.set(1);
      renderer.setRenderTarget(mask);
      renderer.render(scene,camera);
      camera.layers.set(0);

      blur.blending=T.NoBlending;
      blur.uniforms.composite.value=false;
      blur.uniforms.source.value=mask.texture;
      blur.uniforms.stride.value.set(1.6/mask.width,0);
      renderer.setRenderTarget(horizontal);
      quad.render(renderer);

      renderer.setRenderTarget(null);
      renderer.render(scene,camera);
      renderer.autoClear=false;
      blur.blending=T.AdditiveBlending;
      blur.uniforms.composite.value=true;
      blur.uniforms.source.value=horizontal.texture;
      blur.uniforms.stride.value.set(0,1.6/mask.height);
      quad.render(renderer);
      renderer.autoClear=true;
    },
    dispose() {
      mask.dispose();
      horizontal.dispose();
      blur.dispose();
      quad.dispose();
    },
  };
}
