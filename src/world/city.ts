/** Ground, lakes, roads and low blocks. They give off no light of their own: whatever you see is lit by the data. */
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import type { Lights } from './lights';

/** One dropped download shouldn't cost anyone the whole city, so each file gets three more tries. */
export const again = async <T,>(get: () => Promise<T>): Promise<T> => { for (const wait of [400, 1200, 3000]) { try { return await get(); } catch { await new Promise((r) => setTimeout(r, wait)); } } return get(); };
export const loader = () => new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);

/** Reads how much lamplight falls on a spot. Bright places are squeezed, the way eyes adjust, so nothing burns out up close. */
export const LIGHT_MAP = /* glsl */ `precision highp float; precision highp sampler2D;
  uniform sampler2D uFar, uNear; uniform vec4 uFarRect, uNearRect; uniform vec3 uCam; uniform float uNearAmt;
  float pool(vec2 p){ float a = texture(uFar, (p - uFarRect.xy) * uFarRect.zw).r; vec2 q = (p - uNearRect.xy) * uNearRect.zw, e = smoothstep(vec2(0.), vec2(.16), q) * smoothstep(vec2(0.), vec2(.16), 1. - q);
    return mix(a, texture(uNear, q).r, e.x * e.y * uNearAmt); }`;
const SHARED = LIGHT_MAP + /* glsl */ `uniform float uFog, uAmbient, uRise; uniform vec4 uYard[4];
  // Each yard is a rectangle of real ground given over to something you can walk up to: centre and turn, then its edges.
  float bare(vec2 p){ float k = 1.; for (int i = 0; i < 4; i += 2) { vec4 a = uYard[i], b = uYard[i + 1]; vec2 d = p - a.xy, q = vec2(d.x * a.z - d.y * a.w, d.x * a.w + d.y * a.z); vec2 e = max(vec2(b.x, b.z) - q, q - vec2(b.y, b.w)); k = min(k, smoothstep(-.012, .012, max(e.x, e.y))); } return k; }
  float haze(vec3 w){ return exp(-distance(w, uCam) * uFog); }
  float edge(vec2 p){ float r = length(p * vec2(1., .94)) / 34.; return exp(-r * r * r * r * 3.2); }`;
const PLAIN_VERT = /* glsl */ `precision highp float; in vec3 position; in vec2 uv; uniform mat4 modelMatrix, viewMatrix, projectionMatrix; uniform float uRise; out vec3 vW; out vec2 vUv;
  void main(){ vec4 w = modelMatrix * vec4(position, 1.); w.y *= uRise; vW = w.xyz; vUv = uv; gl_Position = projectionMatrix * viewMatrix * w; }`;

/** The ground, the lakes and four kinds of road all lie within a few metres of each other, and from the air the graphics card can't tell which is on top,
 *  so they used to flicker as the camera came down. Now nothing decides: they're painted in a fixed order, ground first, main roads last, and everything that stands up is drawn after. */
const PAINTED: THREE.ShaderMaterialParameters = { depthTest: false, depthWrite: false };

export class City {
  readonly group = new THREE.Group();
  readonly u: Record<string, THREE.IUniform>;
  readonly reach = { x: { value: new THREE.Vector2() }, r: { value: 0 }, front: { value: -5 }, on: { value: 0 } };
  /** x, z, radius: patches kept free of blocks, for the store and the truck. */
  readonly clear = { value: Array.from({ length: 8 }, () => new THREE.Vector3(999, 999, 0)) };

  /** Pairs: (x, z, cos, sin) then (left, right, back, front), all in km. */
  readonly yard = { value: Array.from({ length: 4 }, (_, i) => (i % 2 ? new THREE.Vector4(0, 0, 0, 0) : new THREE.Vector4(999, 999, 1, 0))) };

  constructor(lights: Lights) { lights.points.material.uniforms.uClear = this.clear;
    this.u = { uFar: { value: lights.far.texture }, uNear: { value: lights.near.texture }, uFarRect: { value: lights.farRect }, uNearRect: { value: lights.nearRect }, uCam: { value: new THREE.Vector3() }, uFog: { value: 0.0045 }, uAmbient: { value: 1 }, uNearAmt: { value: 1 }, uClear: this.clear, uYard: this.yard, uRise: { value: 1 } };
  }
  private mat(frag: string, extra: Record<string, THREE.IUniform> = {}, vert = PLAIN_VERT, o: THREE.ShaderMaterialParameters = {}) {
    return new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: vert, fragmentShader: SHARED + frag, uniforms: { ...this.u, ...extra }, ...o });
  }
  async load(url: string) {
    const gltf = await again(() => loader().loadAsync(url)), root = gltf.scene; root.updateMatrixWorld(true);
    const R = { uSite: this.reach.x, uR: this.reach.r, uFront: this.reach.front, uOn: this.reach.on };
    const ground = this.mat(/* glsl */ `in vec3 vW; out vec4 o; void main(){ float h = haze(vW), L = pool(vW.xz) * mix(.22, 1., uRise); o = vec4(L * .3 * h, 0., (.0009 * uAmbient + L * .004) * h * edge(vW.xz), 1.); }`);
    const water = this.mat(/* glsl */ `in vec3 vW; out vec4 o; void main(){ vec3 v = normalize(uCam - vW); float f = pow(1. - max(v.y, 0.), 4.), h = haze(vW); vec2 d = normalize(vW.xz - uCam.xz + 1e-4); float L = pool(vW.xz + d * .5) + pool(vW.xz + d * 1.1) * .7;
      o = vec4(L * (.03 + .3 * f) * h, 0., (.0085 + .035 * f) * uAmbient * h * edge(vW.xz), 1.); }`, {}, PLAIN_VERT, PAINTED);
    const road = (rank: number) => this.mat(/* glsl */ `in vec3 vW; in vec2 vUv; out vec4 o; uniform vec2 uSite; uniform float uR, uFront, uOn, uRank;
      void main(){ float free = bare(vW.xz); if (free < .01) discard; float h = haze(vW), L = pool(vW.xz), d = distance(vW.xz, uSite), mid = 1. - abs(vUv.x - .5) * 2.; float big = 1. - uRank / 4.;
        float inside = (1. - smoothstep(uR - .22, uR + .02, d)) * step(d, uFront); float g = inside * uOn * (.12 + .5 * big * big) * (.5 + .5 * (1. - d / max(uR, .1))) + exp(-pow((d - uFront) / .3, 2.)) * uOn * step(d, uR + .05) * (.25 + .8 * big);
        float seen = 1. - smoothstep(.75, 2.3, fwidth(vUv.x)); /* how much of a pixel the road fills */ o = vec4(mix(L * .3 * mix(.22, 1., uRise), L * (.7 + .6 * mid * seen) * mix(.42, 1., uRise), seen) * h * (1. - .35 * inside * uOn), g * (.55 + .45 * mix(.5, mid, seen)) * h * mix(.6, 1., seen), (.0035 + .017 * big * big) * mix(.5, 1., seen) * uAmbient * h * edge(vW.xz) + L * .01 * seen, 1.); o.rgb *= free; }`,
      { ...R, uRank: { value: rank } }, PLAIN_VERT, { ...PAINTED, side: THREE.DoubleSide });
    const block = this.mat(/* glsl */ `in vec3 vW, vN; in vec3 vC; out vec4 o; void main(){ float h = haze(vW), top = step(.5, vN.y); float L = pool(vW.xz + vN.xz * .06); float up = vC.g;
        float wall = L * (.85 * pow(1. - up * .82, 2.)) * vC.r; float roof = pool(vW.xz) * .07; float sky = (.35 + .65 * max(dot(vN, normalize(vec3(-.5, .75, -.35))), 0.)) * vC.r;
        float off = smoothstep(9., 30., distance(vW, uCam)); o = vec4(mix(mix(wall, roof, top), L * .3, off) * h, 0., sky * mix(.0125, .0060, off) * uAmbient * h * edge(vW.xz), 1.); }`  , {},
      /* glsl */ `precision highp float; in vec3 position, normal; in vec4 color; in mat4 instanceMatrix; uniform mat4 modelMatrix, viewMatrix, projectionMatrix; uniform vec3 uClear[8]; out vec3 vW, vN, vC;
      void main(){ mat4 m = modelMatrix * instanceMatrix; vec4 w = m * vec4(position, 1.); vW = w.xyz; vN = normalize(mat3(m) * normal / vec3(dot(m[0].xyz, m[0].xyz), dot(m[1].xyz, m[1].xyz), dot(m[2].xyz, m[2].xyz))); vC = color.rgb; gl_Position = projectionMatrix * viewMatrix * w;
        vec2 c = m[3].xz; for (int i = 0; i < 8; i++) if (distance(c, uClear[i].xy) < uClear[i].z) gl_Position = vec4(2., 2., 2., 1.); }`);
    const rank: Record<string, number> = { roads_highway: 0, roads_primary: 1, roads_secondary: 2, roads_tertiary: 3 };
    root.traverse((o) => {
      const m = o as THREE.Mesh; if (!m.isMesh) return; const name = o.name || o.parent?.name || '';
      const key = Object.keys(rank).find((k) => name.startsWith(k));
      if (key) { m.material = road(rank[key]!); m.renderOrder = -3 - rank[key]! * 0.1; } else if (name.startsWith('lakes')) { m.material = water; m.renderOrder = -4; } else if (name.startsWith('ground')) { m.material = ground; m.renderOrder = -5; } else m.material = block;
      m.frustumCulled = false;
    });
    // The horizon: a breath of plain light, and whatever the lit city throws into the haze.
    const sky = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 16), this.mat(/* glsl */ `in vec3 vW; out vec4 o; uniform float uCityGlow; void main(){ vec3 d = normalize(vW - uCam); float e = max(d.y, 0.); o = vec4(uCityGlow * .05 * exp(-e * 9.), 0., .0065 * exp(-e * 6.) * uAmbient + .0006, 1.); }`, { uCityGlow: this.cityGlow }, /* glsl */ `precision highp float; in vec3 position; uniform mat4 modelMatrix, viewMatrix, projectionMatrix; out vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position, 1.); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`, { side: THREE.BackSide, depthWrite: false }));
    sky.name = 'sky'; sky.renderOrder = -10; sky.frustumCulled = false; this.sky = sky; this.group.add(root, sky); return gltf;
  }
  readonly cityGlow = { value: 0 }; private sky: THREE.Mesh | null = null;
  update(cam: THREE.PerspectiveCamera) { this.u.uCam!.value.copy(cam.position); if (this.sky) { this.sky.position.copy(cam.position); this.sky.scale.setScalar(cam.far * 0.9); } }
}
