import * as THREE from 'three';

export interface BlackHoleHandle {
  mesh: THREE.Mesh;
  update: (time: number) => void;
}

/**
 * Creates a 3D Schwarzschild geodesic-raymarched black hole (Gargantua-style)
 * rendered inside a BackSide bounding sphere so it integrates cleanly into
 * any Three.js 3D scene from any camera angle.
 */
export function createBlackHole(options?: {
  boundRadius?: number;
  tiltX?: number;
  tiltZ?: number;
  bloomLayer?: boolean;
}): BlackHoleHandle {
  const boundRadius = options?.boundRadius ?? 5.2;
  const tiltX = options?.tiltX ?? 0.24;
  const tiltZ = options?.tiltZ ?? -0.14;

  const uniforms = {
    uTime: {value: 0},
    uBoundRadius: {value: boundRadius},
    uTilt: {value: new THREE.Vector2(tiltX, tiltZ)},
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
          p *= 2.05;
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

      void main() {
        vec3 ro = vLocalCam;
        vec3 rd = normalize(vLocalPos - vLocalCam);

        // Ray-sphere intersection with bounding sphere of radius uBoundRadius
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

        float dt = 0.14;
        float horizonR = 0.92;
        float diskInner = 1.48;
        float diskOuter = 4.55;

        vec3 accumCol = vec3(0.0);
        float accumAlpha = 0.0;
        bool captured = false;

        vec3 prevDiskPos = toDiskSpace(pos);

        for (int i = 0; i < 84; i++) {
          float r2 = dot(pos, pos);
          float r = sqrt(r2);

          if (r < horizonR) {
            captured = true;
            break;
          }
          if (r > uBoundRadius * 1.04) {
            break;
          }

          // Schwarzschild-like null geodesic light bending: a = -1.5 * h^2 * r / r^5
          vec3 hVec = cross(pos, rayDir);
          float h2 = dot(hVec, hVec);
          vec3 accel = -1.55 * h2 * pos / (r * r2 * r2 + 0.0001);

          // Adaptive step size: finer near the photon sphere
          float stepSize = clamp(r * 0.075, 0.045, 0.18);
          rayDir = normalize(rayDir + accel * stepSize);
          pos += rayDir * stepSize;

          vec3 diskPos = toDiskSpace(pos);

          // Check equatorial plane crossing in tilted disk space
          if (prevDiskPos.y * diskPos.y <= 0.0) {
            float tCross = abs(prevDiskPos.y) / (abs(prevDiskPos.y) + abs(diskPos.y) + 1e-5);
            vec3 hitPos = mix(prevDiskPos, diskPos, tCross);
            float dr = length(hitPos.xz);

            if (dr > diskInner && dr < diskOuter) {
              float angle = atan(hitPos.z, hitPos.x);
              // Keplerian differential shear
              float kepler = 1.45 / pow(dr, 1.15);
              float swirl = angle + uTime * kepler + 2.4 / (dr - 0.6);

              vec3 sampleCoord = vec3(dr * 1.35, cos(swirl) * 1.6, sin(swirl) * 1.6);
              float f = fbm(sampleCoord);
              float streaks = noise(vec3(dr * 5.2, cos(swirl * 2.0) * 2.2, sin(swirl * 2.0) * 2.2));
              float density = smoothstep(0.22, 0.85, f * 0.7 + streaks * 0.38);

              float innerEdge = smoothstep(diskInner, diskInner + 0.28, dr);
              float outerEdge = 1.0 - smoothstep(diskOuter - 1.35, diskOuter, dr);

              // Relativistic Doppler beaming (approaching side brighter/whiter)
              vec3 velDir = toDiskSpace(normalize(vec3(-hitPos.z, 0.0, hitPos.x)));
              float doppler = clamp(1.0 + 0.42 * dot(rayDir, velDir), 0.52, 1.55);

              float radialTemp = 1.0 - smoothstep(diskInner, diskOuter * 0.85, dr);
              vec3 hotCore = vec3(1.0, 0.96, 0.88);
              vec3 amber = vec3(1.0, 0.52, 0.14);
              vec3 deepEdge = vec3(0.55, 0.14, 0.36);

              vec3 localCol = mix(amber, hotCore, pow(radialTemp, 1.7));
              localCol = mix(deepEdge, localCol, smoothstep(0.0, 0.45, radialTemp));
              localCol *= density * innerEdge * outerEdge * doppler * 2.1;

              float localAlpha = clamp(density * innerEdge * outerEdge * 0.92, 0.0, 0.95);
              accumCol += (1.0 - accumAlpha) * localCol;
              accumAlpha += (1.0 - accumAlpha) * localAlpha;
            }
          }

          // Subtle photon-sphere rim glow near r ~ 1.25..1.45
          if (r > horizonR && r < 1.55) {
            float photon = exp(-pow((r - 1.28) * 6.5, 2.0)) * 0.045;
            accumCol += (1.0 - accumAlpha) * vec3(1.0, 0.78, 0.45) * photon;
            accumAlpha = min(1.0, accumAlpha + photon * 0.35);
          }

          prevDiskPos = diskPos;
          if (accumAlpha > 0.97) break;
        }

        if (captured) {
          // Pitch-black event horizon shadow behind any foreground disk plasma
          float finalAlpha = 1.0;
          gl_FragColor = vec4(accumCol, finalAlpha);
        } else {
          if (accumAlpha < 0.01) discard;
          gl_FragColor = vec4(accumCol, clamp(accumAlpha, 0.0, 1.0));
        }
      }
    `,
  });

  const mesh = new THREE.Mesh(new THREE.SphereGeometry(boundRadius, 32, 24), material);
  if (options?.bloomLayer) {
    mesh.layers.enable(1);
  }

  return {
    mesh,
    update(time: number) {
      uniforms.uTime.value = time;
    },
  };
}
