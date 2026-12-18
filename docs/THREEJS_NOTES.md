# Three.js MCP notes

Queries made with `threejs_search_guides`, then `threejs_get_guide` (2026-12-18):

- React 19 / R3F / drei versions: [R3F](https://threejsresources.com/react-three-fiber), [drei](https://threejsresources.com/react-three-fiber/drei) describe the packages but do not give a verified exact React 19 version combination. Existing React + direct Three.js is used; R3F and drei are not installed.
- Procedural character, robe, staff: search returned a glTF measurement guide, not a procedural construction recipe. Bot geometry is our own implementation.
- Instanced meshes, particles, candles, dust: [particles](https://threejsresources.com/guides/particles) recommends Points for many particles; [performance](https://threejsresources.com/guides/performance-optimization) recommends instancing repeated meshes.
- Beam effects: [volumetric light](https://threejsresources.com/guides/god-rays-volumetric-light), verified r186, uses additive blending and disabled depth writes; landing beam geometry and timing are our own implementation, decorative only.
- Ward Fresnel and dissolve: [Fresnel](https://threejsresources.com/guides/fresnel-glass-shader), verified r186, gives a view-space rim; dissolve/shatter had no direct recipe and is not implemented in the decorative landing.
- Volumetric light, bloom and rays: the volumetric guide describes a cheap fake cone and costlier screen-space ray effects; no post-processing is used here.
- Camera dolly: [camera](https://threejsresources.com/guides/character-camera), verified r186, describes frame-rate-independent damping. The scroll-driven camera path is our own implementation.
- Draw calls, pixel ratio and disposal: [performance](https://threejsresources.com/guides/performance-optimization) and [mobile](https://threejsresources.com/guides/mobile-performance), verified r181, recommend instancing, DPR caps and disposal. No performance claim without a device measurement.
- WebGL fallback and reduced motion: [WebGPU vs WebGL](https://threejsresources.com/webgpu/vs-webgl) describes WebGPU with WebGL fallback, not a no-WebGL UI or reduced-motion pattern. The static background and reduced-motion behavior are our own implementation.

The shader and camera examples are verified against three.js r186, whereas the previously installed version was r187. Scene target: `three` 0.186.0; direct Three.js avoids introducing unverified R3F/drei compatibility. Some performance examples are verified on r181 rather than r186.

- Explosion: MCP search for exploding geometry led to [GPU particle attributes](https://threejsresources.com/guides/snow-and-aurora-shaders), r186. The triangle-displacement shader adapts the user-provided code; the MCP guide covers GPU attributes, not a triangle explosion recipe. Landing effect is decorative.

## Storyboard rebuild research

The server exposed 16 tools via tools/list: site_overview, search_guides, get_guide, list_guides, get_code_snippet, convert_glsl_to_tsl, search_tools, get_tool, list_taxonomy, search_showcase, search_blog, get_blog_post, list_courses, search_marketplace, get_product, list_facts (all prefixed threejs_). Both resource-list methods returned Method not found. Research used search_guides and get_guide.

| MCP search | Guide and proposed use |
| --- | --- |
| R3F React 19 scroll controls camera timeline exact versions | [Scroll animations](https://threejsresources.com/guides/scroll-animations) recommends normalized scroll and describes R3F useScroll. Adopt native scroll and existing Three.js. Registry peer dependencies verify fiber 9.8.2 and drei 10.7.9 accept React 19.3.x and Three.js 0.186.0. R3F and drei are research only. |
| Flowing energy ribbons tube trail geometry noise shader additive blending | [Snow and aurora shaders](https://threejsresources.com/guides/snow-and-aurora-shaders), r186, gives additive layers and animated displacement. The ribbon shape and choreography are original. |
| Selective bloom performance cost | [Post-processing](https://threejsresources.com/guides/post-processing) recommends a bright threshold before an extra scene render. Resolution drives full-screen pass cost. Verify selection visually and compare quality modes. |
| Shockwave ring lens flare burst | No matching burst recipe returned. Use original floor ring, sparks and flare layers, informed by the aurora blend pattern. |
| Orbit ring gradient shader | No matching orbit recipe returned. Use an original angular gradient shader. |
| Volumetric haze fog | [Sky, clouds and fog](https://threejsresources.com/guides/sky-and-clouds) describes inexpensive distance fog. [Volumetric light](https://threejsresources.com/guides/god-rays-volumetric-light) explains additive geometry as a cheaper substitute for screen-space shafts. |
| Parallax depth layers scrolling | Search returned depth and post-processing guides. Parallax composition is original and follows normalized scroll from the scroll guide. |
| Adaptive quality pixel ratio | [Responsive canvas](https://threejsresources.com/guides/responsive-canvas), r186, recommends container resize observation, DPR cap and resizing render targets. |
| Disposal textures geometries render targets | [Disposal](https://threejsresources.com/guides/dispose-memory), r186, recommends explicit resource disposal and pausing hidden scenes. |
| Prefers reduced motion static keyframes fallback | The reduced-motion section of the [scroll guide](https://threejsresources.com/guides/scroll-animations) advises disabling large camera motion. Static still choreography and no-WebGL recovery are original. |

Keep the current Three.js 0.186.0 pin. No dependencies changed during specification. Graphify located the Intro and Arena components. The hero currently shares its renderer with the trace-driven duel, so isolate the hero choreography in a new component while preserving the existing replay entry point.

The polished hero uses an emitter-only mask for the ribbons, clash, shockwave and reveal ring. It blurs that mask at quarter resolution per axis and composites it over the transparent canvas. The layer method keeps the armor and matte scenery crisp. Low graphics and the narrow layout skip these passes. This adapts the Three.js MCP [selective bloom guidance](https://threejsresources.com/guides/post-processing) to the existing transparent hero.
