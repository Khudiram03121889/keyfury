import * as THREE from 'three';
import type { LightingMoodId } from './arenaSpec';

export interface SkyMoodColors {
  zenith: number;
  midSky: number;
  horizon: number;
  sunCore: number;
  sunHalo: number;
  cloudTint: number;
  fogColor: number;
  fogDensity: number;
  keyColor: number;
  keyIntensity: number;
  hemiSky: number;
  hemiGround: number;
  hemiIntensity: number;
}

export const MOOD_CONFIGS: Record<LightingMoodId, SkyMoodColors> = {
  sunset: {
    zenith: 0x2f1e5c,
    midSky: 0x6b458d,
    horizon: 0xf0935c,
    sunCore: 0xffd78c,
    sunHalo: 0xf48244,
    cloudTint: 0xffb994,
    fogColor: 0x5c4775,
    fogDensity: 0.0056,
    keyColor: 0xffb06b,
    keyIntensity: 2.55,
    hemiSky: 0x7c67ad,
    hemiGround: 0x3b2c2d,
    hemiIntensity: 0.92,
  },
  dawn: {
    zenith: 0x1e335c,
    midSky: 0x5f6b99,
    horizon: 0xf6b97a,
    sunCore: 0xfff0be,
    sunHalo: 0xf5a95f,
    cloudTint: 0xffd8aa,
    fogColor: 0x6f6c88,
    fogDensity: 0.0052,
    keyColor: 0xffd196,
    keyIntensity: 2.75,
    hemiSky: 0x90b4e0,
    hemiGround: 0x52423a,
    hemiIntensity: 1.05,
  },
  eclipse: {
    zenith: 0x100b22,
    midSky: 0x2d184a,
    horizon: 0x8c345a,
    sunCore: 0x241029,
    sunHalo: 0xff623b,
    cloudTint: 0xb85a72,
    fogColor: 0x2a183b,
    fogDensity: 0.0068,
    keyColor: 0xff7b59,
    keyIntensity: 1.75,
    hemiSky: 0x4e3785,
    hemiGround: 0x231a29,
    hemiIntensity: 0.8,
  },
};

export function createSunsetSkyMaterial(mood: LightingMoodId = 'sunset'): THREE.ShaderMaterial {
  const cfg = MOOD_CONFIGS[mood];
  // Sun sits behind and slightly right of the main temple spire (matching View A & View D)
  const sunDir = new THREE.Vector3(0.11, 0.25, -0.96).normalize();

  return new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      uTime: { value: 0 },
      uSunDir: { value: sunDir },
      uZenith: { value: new THREE.Color(cfg.zenith) },
      uMidSky: { value: new THREE.Color(cfg.midSky) },
      uHorizon: { value: new THREE.Color(cfg.horizon) },
      uSunCore: { value: new THREE.Color(cfg.sunCore) },
      uSunHalo: { value: new THREE.Color(cfg.sunHalo) },
      uCloudTint: { value: new THREE.Color(cfg.cloudTint) },
      uIsEclipse: { value: mood === 'eclipse' ? 1.0 : 0.0 },
    },
    vertexShader: /* glsl */ `
      varying vec3 vWorldDir;
      void main() {
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        vWorldDir = normalize(worldPos.xyz);
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uSunDir;
      uniform vec3 uZenith;
      uniform vec3 uMidSky;
      uniform vec3 uHorizon;
      uniform vec3 uSunCore;
      uniform vec3 uSunHalo;
      uniform vec3 uCloudTint;
      uniform float uIsEclipse;
      varying vec3 vWorldDir;

      float hash21(vec2 p) {
        p = fract(p * vec2(123.34, 456.21));
        p += dot(p, p + 45.32);
        return fract(p.x * p.y);
      }

      float noise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        float a = hash21(i);
        float b = hash21(i + vec2(1.0, 0.0));
        float c = hash21(i + vec2(0.0, 1.0));
        float d = hash21(i + vec2(1.0, 1.0));
        return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
      }

      float fbm(vec2 p) {
        float val = 0.0;
        float amp = 0.5;
        for (int i = 0; i < 4; i++) {
          val += amp * noise(p);
          p = p * 2.04 + vec2(13.1, 7.7);
          amp *= 0.5;
        }
        return val;
      }

      void main() {
        vec3 dir = normalize(vWorldDir);
        float h = clamp(dir.y, -0.25, 1.0);

        // Rich purple-violet zenith -> lavender-magenta mid-sky -> warm sunset apricot horizon
        float lowerT = smoothstep(-0.02, 0.24, h);
        float upperT = smoothstep(0.14, 0.58, h);
        vec3 col = mix(uHorizon, uMidSky, lowerT);
        col = mix(col, uZenith, upperT);

        // Subtle warm sunset glow band near the sun
        float sunDot = max(dot(dir, normalize(uSunDir)), 0.0);
        col += uSunHalo * pow(sunDot, 4.0) * 0.28;
        col += uSunHalo * pow(sunDot, 16.0) * 0.45;

        // Huge dramatic low sunset sun disc (matching View A)
        float sunDisc = smoothstep(0.9920, 0.9940, sunDot);
        float sunCorona = smoothstep(0.978, 0.994, sunDot) * 0.48;
        if (uIsEclipse > 0.5) {
          float ring = smoothstep(0.9905, 0.9935, sunDot) - smoothstep(0.9936, 0.9952, sunDot);
          col += uSunHalo * ring * 2.2;
          col = mix(col, uSunCore, smoothstep(0.9938, 0.9950, sunDot));
        } else {
          col += uSunHalo * sunCorona;
          col = mix(col, uSunCore, sunDisc);
        }

        // Layered drifting twilight clouds lit warm orange on underside
        if (dir.y > -0.02) {
          vec2 cloudUv = dir.xz / (dir.y + 0.24) * 1.15;
          cloudUv.x += uTime * 0.008;
          cloudUv.y -= uTime * 0.003;
          float n1 = fbm(cloudUv * 1.8);
          float n2 = fbm(cloudUv * 3.4 - vec2(uTime * 0.012, 0.0));
          float cloudMask = smoothstep(0.45, 0.78, n1 * 0.7 + n2 * 0.35);
          cloudMask *= smoothstep(-0.02, 0.14, dir.y) * smoothstep(0.88, 0.26, dir.y);

          float sunLit = pow(sunDot, 2.2) * 0.75 + 0.25;
          vec3 cloudShadow = mix(uZenith * 0.78, uMidSky * 0.95, 0.5);
          vec3 cloudBright = mix(uCloudTint, uSunCore, 0.35 * sunLit);
          vec3 cloudColor = mix(cloudShadow, cloudBright, clamp(n2 * 1.15 * sunLit, 0.0, 1.0));
          col = mix(col, cloudColor, cloudMask * 0.72);
        }

        // Below horizon atmospheric chasm mist fade
        float underMask = smoothstep(0.02, -0.18, dir.y);
        col = mix(col, uMidSky * 0.48, underMask);

        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
}

export function createWaterfallMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: {
      uTime: { value: 0 },
      uWaterDeep: { value: new THREE.Color(0x5288b5) },
      uWaterFoam: { value: new THREE.Color(0xdaf4ff) },
      uSunsetTint: { value: new THREE.Color(0xffc99c) },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uWaterDeep;
      uniform vec3 uWaterFoam;
      uniform vec3 uSunsetTint;
      varying vec2 vUv;

      float hash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
      }

      float noise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
          mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
          u.y
        );
      }

      void main() {
        vec2 flowUv1 = vec2(vUv.x * 7.5, vUv.y * 3.8 + uTime * 1.65);
        vec2 flowUv2 = vec2(vUv.x * 14.0, vUv.y * 7.0 + uTime * 2.55);

        float streaks = noise(flowUv1) * 0.6 + noise(flowUv2) * 0.4;
        float foam = smoothstep(0.38, 0.82, streaks);

        // Top crest & bottom plunge foam boost
        float crest = smoothstep(0.84, 1.0, vUv.y);
        float plunge = smoothstep(0.24, 0.0, vUv.y);
        float edgeFade = smoothstep(0.0, 0.14, vUv.x) * smoothstep(1.0, 0.86, vUv.x);

        vec3 col = mix(uWaterDeep, uWaterFoam, clamp(foam + crest * 0.55 + plunge * 0.7, 0.0, 1.0));
        col = mix(col, uSunsetTint, 0.16);

        float alpha = edgeFade * (0.68 + foam * 0.28) * smoothstep(0.0, 0.08, vUv.y);
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });
}

export function createFlameMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    uniforms: {
      uTime: { value: 0 },
      uSeed: { value: 0 },
    },
    vertexShader: /* glsl */ `
      uniform float uTime;
      uniform float uSeed;
      varying vec2 vUv;
      void main() {
        vUv = uv;
        vec3 pos = position;
        float sway = sin(uTime * 7.5 + uv.y * 5.0 + uSeed) * 0.09 * uv.y;
        pos.x += sway;
        pos.z += cos(uTime * 6.2 + uv.y * 4.2 + uSeed) * 0.07 * uv.y;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uSeed;
      varying vec2 vUv;

      void main() {
        float x = (vUv.x - 0.5) * 2.0;
        float y = vUv.y;

        float flicker = sin(uTime * 11.0 + y * 9.0 + uSeed) * 0.14
                      + sin(uTime * 17.0 - y * 13.0 + uSeed * 1.7) * 0.08;
        float taper = mix(0.95, 0.08, pow(y, 0.85));
        float shape = 1.0 - smoothstep(taper * 0.35, taper, abs(x + flicker * y));
        shape *= smoothstep(0.0, 0.15, y) * smoothstep(1.0, 0.25, y);

        vec3 core = vec3(1.0, 0.94, 0.65);
        vec3 mid = vec3(1.0, 0.52, 0.12);
        vec3 outer = vec3(0.85, 0.18, 0.04);

        vec3 col = mix(outer, mid, smoothstep(0.1, 0.55, shape));
        col = mix(col, core, smoothstep(0.55, 0.92, shape) * (1.0 - y * 0.65));

        gl_FragColor = vec4(col, shape * 0.95);
      }
    `,
  });
}
