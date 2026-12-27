import * as THREE from 'three';

export interface BlackHoleHandle {
  mesh: THREE.Mesh;
  update: (time: number) => void;
  setThreat: (value: number, delta: number) => void;
  flash: () => void;
}

/**
 * Creates a 3D Schwarzschild geodesic-raymarched black hole inspired by
 * dgreenheck/webgpu-black-hole (adaptive null-geodesic raybending, cyclic
 * cross-faded Keplerian FBM plasma, blackbody coloring, and Doppler beaming).
 */
export function createBlackHole(options?: {
  boundRadius?: number;
  tiltX?: number;
  tiltZ?: number;
  bloomLayer?: boolean;
}): BlackHoleHandle {
  const boundRadius = options?.boundRadius ?? 5.4;
  const tiltX = options?.tiltX ?? 0.24;
  const tiltZ = options?.tiltZ ?? -0.12;

  const uniforms = {
    uTime: {value: 0},
    uBoundRadius: {value: boundRadius},
    uTilt: {value: new THREE.Vector2(tiltX, tiltZ)},
    uThreat: {value: 0},
    uFlash: {value: 0},
  };

  const material = new THREE.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    side: THREE.BackSide,
    vertexShader: /* glsl */ `
      varying vec3 vLocalPos;
      varying vec3 vLocalCam;
      void main() {
        vLocalPos = position;
        vec4 world = modelMatrix * vec4(position, 1.0);
        vec3 center = (modelMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
        float scale = length(modelMatrix[0].xyz);
        vLocalCam = (cameraPosition - center) / max(scale, 0.0001);
        gl_Position = projectionMatrix * viewMatrix * world;
      }
    `,
    fragmentShader: /* glsl */ `
      precision highp float;

      uniform float uTime;
      uniform float uBoundRadius;
      uniform vec2 uTilt;
      uniform float uThreat;
      uniform float uFlash;

      varying vec3 vLocalPos;
      varying vec3 vLocalCam;

      float hash(vec3 p) {
        p = fract(p * 0.3183099 + vec3(0.1, 0.2, 0.3));
        p *= 17.0;
        return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
      }

      float noise(vec3 x) {
        vec3 i = floor(x);
        vec3 f = fract(x);
        f = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(
            mix(hash(i + vec3(0, 0, 0)), hash(i + vec3(1, 0, 0)), f.x),
            mix(hash(i + vec3(0, 1, 0)), hash(i + vec3(1, 1, 0)), f.x),
            f.y
          ),
          mix(
            mix(hash(i + vec3(0, 0, 1)), hash(i + vec3(1, 0, 1)), f.x),
            mix(hash(i + vec3(0, 1, 1)), hash(i + vec3(1, 1, 1)), f.x),
            f.y
          ),
          f.z
        );
      }

      float fbm(vec3 p) {
        float f = 0.0;
        float w = 0.5;
        for (int i = 0; i < 4; i++) {
          f += w * noise(p);
          p *= 2.04;
          w *= 0.5;
        }
        return f;
      }

      mat2 rot2(float a) {
        float s = sin(a), c = cos(a);
        return mat2(c, -s, s, c);
      }

      vec3 toDiskSpace(vec3 p) {
        p.yz = rot2(uTilt.x) * p.yz;
        p.xy = rot2(uTilt.y) * p.xy;
        return p;
      }

      // Blackbody-inspired radiation color ramp
      vec3 blackbody(float temp) {
        vec3 hot = vec3(1.0, 0.96, 0.90);
        vec3 mid = vec3(1.0, 0.52, 0.12);
        vec3 cool = vec3(0.48, 0.10, 0.06);
        vec3 c = mix(cool, mid, smoothstep(0.0, 0.5, temp));
        return mix(c, hot, smoothstep(0.45, 1.0, temp));
      }

      // Cyclic cross-faded Keplerian FBM to avoid infinite angular winding
      float sampleDiskDensity(float dr, float angle, float kepler) {
        float p1 = fract(uTime * 0.16);
        float p2 = fract(uTime * 0.16 + 0.5);
        float blend = abs(p1 - 0.5) * 2.0;

        float a1 = angle + p1 * kepler * 6.28318;
        float a2 = angle + p2 * kepler * 6.28318;

        float d1 = fbm(vec3(dr * 1.45, cos(a1) * 1.8, sin(a1) * 1.8));
        float d2 = fbm(vec3(dr * 1.45, cos(a2) * 1.8, sin(a2) * 1.8));
        float streaks = noise(vec3(dr * 5.8, cos(a1 * 2.0) * 2.1, sin(a1 * 2.0) * 2.1));

        return smoothstep(0.24, 0.84, mix(d1, d2, blend) * 0.72 + streaks * 0.34);
      }

      void main() {
        vec3 ro = vLocalCam;
        vec3 rd = normalize(vLocalPos - vLocalCam);

        float b = dot(ro, rd);
        float c = dot(ro, ro) - uBoundRadius * uBoundRadius;
        float disc = b * b - c;
        if (disc < 0.0) discard;

        float sqrtDisc = sqrt(disc);
        float tNear = max(0.0, -b - sqrtDisc);
        float tFar = -b + sqrtDisc;
        if (tFar <= tNear) discard;

        vec3 pos = ro + rd * (tNear + 0.01);
        vec3 rayDir = rd;

        float horizonR = 0.94;
        float diskInner = 1.46;
        float diskOuter = 4.75;

        vec3 accumCol = vec3(0.0);
        float accumAlpha = 0.0;
        bool captured = false;

        vec3 prevDiskPos = toDiskSpace(pos);

        for (int i = 0; i < 120; i++) {
          float r2 = dot(pos, pos);
          float r = sqrt(r2);

          if (r < horizonR) {
            captured = true;
            break;
          }
          if (r > uBoundRadius * 1.04) {
            break;
          }

          // Schwarzschild null-geodesic bending: a = -1.75 * h^2 * r / r^5
          vec3 hVec = cross(pos, rayDir);
          float h2 = dot(hVec, hVec);
          vec3 accel = -1.75 * h2 * pos / (r * r2 * r2 + 0.0001);

          float stepSize = clamp(r * 0.065, 0.038, 0.16);
          rayDir = normalize(rayDir + accel * stepSize);
          pos += rayDir * stepSize;

          vec3 diskPos = toDiskSpace(pos);

          if (prevDiskPos.y * diskPos.y <= 0.0) {
            float tCross = abs(prevDiskPos.y) / (abs(prevDiskPos.y) + abs(diskPos.y) + 1e-5);
            vec3 hitPos = mix(prevDiskPos, diskPos, tCross);
            float dr = length(hitPos.xz);

            if (dr > diskInner && dr < diskOuter) {
              float angle = atan(hitPos.z, hitPos.x);
              float kepler = 1.6 / pow(dr, 1.15);
              float density = sampleDiskDensity(dr, angle, kepler);

              float innerEdge = smoothstep(diskInner, diskInner + 0.25, dr);
              float outerEdge = 1.0 - smoothstep(diskOuter - 1.45, diskOuter, dr);

              // Relativistic Doppler beaming
              vec3 velDir = toDiskSpace(normalize(vec3(-hitPos.z, 0.0, hitPos.x)));
              float doppler = clamp(1.0 + 0.46 * dot(rayDir, velDir), 0.48, 1.65);

              float temp = 1.0 - smoothstep(diskInner, diskOuter * 0.85, dr);
              vec3 localCol = blackbody(temp) * density * innerEdge * outerEdge * doppler * (2.4 + uThreat * 0.8);

              float localAlpha = clamp(density * innerEdge * outerEdge * 0.94, 0.0, 0.96);
              accumCol += (1.0 - accumAlpha) * localCol;
              accumAlpha += (1.0 - accumAlpha) * localAlpha;
            }
          }

          // Sharp photon-sphere ring glow around the shadow boundary
          if (r > horizonR && r < 1.48) {
            float photon = exp(-pow((r - 1.18) * 7.5, 2.0)) * 0.065;
            accumCol += (1.0 - accumAlpha) * vec3(1.0, 0.82, 0.52) * photon;
            accumAlpha = min(1.0, accumAlpha + photon * 0.4);
          }

          prevDiskPos = diskPos;
          if (accumAlpha > 0.98) break;
        }

        if (captured) {
          // The event-horizon shadow must stay opaque black even if the ray
          // crossed luminous disk material before it was captured.
          gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0);
        } else {
          // An expanding, short-lived ring is confined to uncaptured rays so
          // the event horizon remains opaque black throughout the impact.
          float impactRadius = length(cross(ro, rd));
          float waveRadius = 1.5 + (1.0 - uFlash) * 3.3;
          float wave = exp(-pow((impactRadius - waveRadius) * 8.0, 2.0)) * uFlash;
          accumCol += vec3(1.0, 0.48, 0.16) * wave * 1.4;
          accumAlpha = max(accumAlpha, wave * 0.55);
          if (accumAlpha < 0.01) discard;
          gl_FragColor = vec4(accumCol, clamp(accumAlpha, 0.0, 1.0));
        }
      }
    `,
  });

  const mesh = new THREE.Mesh(new THREE.SphereGeometry(boundRadius, 36, 24), material);
  if (options?.bloomLayer) {
    mesh.layers.enable(1);
  }

  let flash = 0;
  let lastTime: number | undefined;
  return {
    mesh,
    update(time: number) {
      uniforms.uTime.value = time;
      const delta = lastTime === undefined ? 0 : THREE.MathUtils.clamp(time - lastTime, 0, 0.1);
      lastTime = time;
      flash = Math.max(0, flash - delta * 1.4);
      uniforms.uFlash.value = flash;
    },
    setThreat(value: number, delta: number) {
      const target = Number.isFinite(value) ? THREE.MathUtils.clamp(value, 0, 1) : 0;
      uniforms.uThreat.value = THREE.MathUtils.damp(uniforms.uThreat.value, target, 3, Math.max(0, delta));
    },
    flash() { flash = 1; },
  };
}
