/** Paint for modelled things: plain metal, wood and cloth, lit by whichever lamps are near. Same three inks as the city. */
import * as THREE from 'three';
import { LIGHT_MAP } from './city';

export const LAMPS = 8;
/** name -> how pale it is, how rough, how metallic. Names come from the Blender files. */
const LOOK: Record<string, [number, number, number]> = {
  steel: [0.5, 0.3, 1], cast: [0.36, 0.5, 0.8], zinc: [0.7, 0.32, 1], rubber: [0.06, 0.75, 0], friction: [0.3, 0.9, 0], paint: [0.13, 0.32, 0.2], body: [0.42, 0.4, 0.1], dark: [0.08, 0.55, 0.1], glass: [0.03, 0.06, 0.3],
  chrome: [0.7, 0.18, 1], lamp: [0.8, 0.4, 0], cloth: [0.3, 0.95, 0], wood: [0.24, 0.85, 0], pale: [0.62, 0.55, 0], skin: [0.26, 0.7, 0], sheet: [0.3, 0.5, 0.35], floor: [0.22, 0.8, 0], board: [0.15, 0.8, 0], card: [0.3, 0.9, 0],
};

/** One set of lamps for one place. Positions are in metres in that place's own space. */
export class Lamps {
  readonly at = Array.from({ length: LAMPS }, () => new THREE.Vector4(0, -99, 0, 1));
  readonly ink = Array.from({ length: LAMPS }, () => new THREE.Vector2());
  readonly u: Record<string, THREE.IUniform>;
  constructor(shared: Record<string, THREE.IUniform>) {
    this.u = { uFar: shared.uFar!, uNear: shared.uNear!, uFarRect: shared.uFarRect!, uNearRect: shared.uNearRect!, uNearAmt: shared.uNearAmt!, uCam: shared.uCam!, uInv: { value: new THREE.Matrix4() }, uLamp: { value: this.at }, uInk: { value: this.ink }, uPlain: { value: 1 }, uCity: { value: 1 }, uCut: { value: 99 }, uBay: { value: new Float32Array(16) } };
  }
  set(i: number, x: number, y: number, z: number, reach: number, heat: number, green = 0) { this.at[i]!.set(x, y, z, reach); this.ink[i]!.set(heat, green); }
  place(o: THREE.Object3D) { o.updateMatrixWorld(true); (this.u.uInv!.value as THREE.Matrix4).copy(o.matrixWorld).invert(); }
}

export interface SolidOptions { cuttable?: boolean; rack?: boolean }
export const solid = (name: string, lamps: Lamps, own: Record<string, THREE.IUniform> = {}, o: SolidOptions = {}) => {
  const [albedo, rough, metal] = LOOK[name] ?? [0.3, 0.6, 0];
  return new THREE.RawShaderMaterial({
    // Things that touch share a plane: tape on cardboard, cardboard on a table. When the front wall slides away you can see where they meet, so the order is settled here.
    polygonOffset: name === 'pale' || name === 'board', polygonOffsetFactor: name === 'board' ? 1 : -1, polygonOffsetUnits: name === 'board' ? 12 : -12,
    glslVersion: THREE.GLSL3, side: THREE.DoubleSide, defines: { ...(o.cuttable ? { CUT: 1 } : {}), ...(o.rack ? { RACK: 1 } : {}) },
    uniforms: { ...lamps.u, uAlbedo: { value: albedo }, uRough: { value: rough }, uMetal: { value: metal }, uShelf: { value: 0 }, uTouch: { value: 0 }, uShow: { value: 1 }, uHush: { value: 0 }, ...own },
    vertexShader: /* glsl */ `precision highp float; in vec3 position, normal; in vec4 color; uniform mat4 modelMatrix, modelViewMatrix, projectionMatrix, uInv; uniform mat3 normalMatrix; out vec3 vW, vM, vN; out float vAO;
      void main(){ vec4 w = modelMatrix * vec4(position, 1.); vW = w.xyz; vM = (uInv * w).xyz; mat4 k = uInv * modelMatrix; vN = mat3(k) * normal; vAO = color.r; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`,
    fragmentShader: /* glsl */ `${LIGHT_MAP} in vec3 vW, vM, vN; in float vAO; out vec4 o; uniform vec4 uLamp[${LAMPS}]; uniform vec2 uInk[${LAMPS}]; uniform mat4 uInv; uniform float uAlbedo, uRough, uMetal, uShelf, uTouch, uShow, uHush, uPlain, uCity, uCut; uniform float uBay[16];
      float dither(vec2 p){ return fract(52.9829189 * fract(dot(floor(p), vec2(.06711056, .00583715)))); }
      void main(){
        if (dither(gl_FragCoord.xy) > uShow) discard;
        #ifdef CUT
          if (vM.z > uCut + .05 * sin(vM.x * 3.1)) discard;
        #endif
        vec3 N = normalize(vN), C = (uInv * vec4(uCam, 1.)).xyz, V = normalize(C - vM); if (dot(N, V) < 0.) N = -N;
        float ao = vAO * vAO, nv = max(dot(N, V), 0.), fr = pow(1. - nv, 5.), F = mix(.045, uAlbedo, uMetal); F += (1. - F) * fr * (1. - uRough) * .7; vec3 R = reflect(-V, N);
        float body = uAlbedo * (1. - uMetal * .72);
        float sky = body * (.30 + .70 * max(N.y, 0.) + .55 * max(dot(N, normalize(vec3(-.55, .5, -.65))), 0.)); float shine = F * (smoothstep(-.05, .95, R.y) * .55 + exp(-pow((R.y - .30) / mix(.05, .5, uRough), 2.)) * .8 * (1. - uRough));
        float plain = (sky * .055 + shine * .10) * ao * uPlain, heat = 0., green = 0.;
        for (int i = 0; i < ${LAMPS}; i++) { vec3 d = uLamp[i].xyz - vM; float r = length(d), q = r / uLamp[i].w; if (q > 1.) continue; vec3 l = d / max(r, .001); float fall = pow(1. - q * q, 2.) / (1. + 6. * q * q); vec3 h = normalize(l + V);
          float s = fall * (body * max(dot(N, l) * .85 + .15, 0.) + F * pow(max(dot(N, h), 0.), mix(180., 7., uRough)) * mix(3.2, .35, uRough)) * mix(1., ao, .75); heat += s * uInk[i].x; green += s * uInk[i].y; }
        // A lamp strip runs along the top front edge of every bay.
        vec3 key = normalize(vec3(.12, .92, .52)); float kd = max(dot(N, key) * .8 + .2, 0.), ks = pow(max(dot(N, normalize(key + V)), 0.), mix(120., 6., uRough)) * mix(2.4, .3, uRough) + exp(-pow((R.y - .82) / mix(.08, .4, uRough), 2.)) * (1. - uRough) * 1.3 + fr * .35 * (1. - uRough);
        heat += uShelf * (body * kd * 1.5 + F * ks) * mix(1., ao, .8);
        #ifdef RACK
          vec2 g = vec2((vM.x + 2.3) / 1.15, (vM.y - .18) / 1.05); vec2 c = floor(g), f = g - c;
          if (c.x > -.5 && c.x < 3.5 && c.y > -.5 && c.y < 3.5 && vM.z < -2.5) { float b = uBay[int((3. - c.y) * 4. + c.x)]; float top = 1. - f.y; heat += b * uAlbedo * 3.4 * (exp(-top * 2.1) * .8 + .22) * (.55 + .45 * smoothstep(.0, .22, f.x) * smoothstep(1., .78, f.x)) * mix(1., ao, .7) * (N.y > .5 ? 1.5 : 1.); }
        #endif
        float L = pool(vW.xz) * uCity; heat += L * body * ao * (.22 + .35 * max(-N.y, 0.) + .25 * (1. - abs(N.y))) * exp(-max(vM.y, 0.) * .22);
        green += uTouch * (.10 + 1.1 * pow(1. - nv, 2.2)); float k = 1. - uHush; o = vec4(min(heat, 1.9) * k, min(green, 1.6), min(plain, .55) * k, 1.);
      }`,
  });
};

/** Lamps you can see: a few dozen soft points that never get smaller than a couple of pixels. */
export class Flares {
  readonly points: THREE.Points<THREE.BufferGeometry, THREE.RawShaderMaterial>; private p: Float32Array; private v: Float32Array;
  constructor(readonly max: number) {
    this.p = new Float32Array(max * 3); this.v = new Float32Array(max * 4); const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(this.p, 3).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('aV', new THREE.BufferAttribute(this.v, 4).setUsage(THREE.DynamicDrawUsage));
    this.points = new THREE.Points(g, new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, uniforms: { uPx: { value: 1000 }, uMin: { value: 3 } },
      vertexShader: /* glsl */ `precision highp float; in vec3 position; in vec4 aV; uniform mat4 modelViewMatrix, projectionMatrix; uniform float uPx, uMin; out vec2 vI; void main(){ vec4 m = modelViewMatrix * vec4(position, 1.); float d = max(-m.z, 1e-5), raw = aV.z * uPx / d; vI = aV.xy * min(1., .35 + .65 * raw / uMin); gl_PointSize = aV.x + aV.y < .003 ? 0. : clamp(raw, uMin, 420.); m.xyz *= 1. - min(aV.w / d, .2); gl_Position = aV.x + aV.y < .003 ? vec4(2., 2., 2., 1.) : projectionMatrix * m; }`,
      fragmentShader: /* glsl */ `precision highp float; in vec2 vI; out vec4 o; void main(){ vec2 p = gl_PointCoord * 2. - 1.; float r = dot(p, p); if (r > 1.) discard; float s = sqrt(r), g = exp(-r * 60.) * 3.4 + exp(-r * 14.) * .20 + pow(1. - s, 3.) * .05; o = vec4(vI * g, 0., 1.); }` }));
    this.points.frustumCulled = false; this.points.renderOrder = 9;
  }
  /** `pull` nudges the light towards the eye so its own housing doesn't hide it. */
  set(i: number, p: THREE.Vector3, heat: number, green: number, size: number, pull = 0) { this.p[i * 3] = p.x; this.p[i * 3 + 1] = p.y; this.p[i * 3 + 2] = p.z; this.v[i * 4] = heat; this.v[i * 4 + 1] = green; this.v[i * 4 + 2] = size; this.v[i * 4 + 3] = pull; }
  update(px: number, dpr: number) { const g = this.points.geometry; g.attributes.position!.needsUpdate = true; g.attributes.aV!.needsUpdate = true; this.points.material.uniforms.uPx!.value = px; this.points.material.uniforms.uMin!.value = 4 * dpr; }
}

/** A stretch of tarmac with worn lane paint, lit by the same lamps, fading into the dark at both ends. */
export const tarmac = (length: number, width: number, lamps: Lamps) => {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(length, width).rotateX(-Math.PI / 2), new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, polygonOffset: true, polygonOffsetFactor: -8, polygonOffsetUnits: -8,
    uniforms: { ...lamps.u, uSize: { value: new THREE.Vector2(length, width) }, uShow: { value: 1 } },
    vertexShader: /* glsl */ `precision highp float; in vec3 position; uniform mat4 modelMatrix, modelViewMatrix, projectionMatrix, uInv; out vec3 vW, vM, vP; void main(){ vec4 w = modelMatrix * vec4(position, 1.); vW = w.xyz; vM = (uInv * w).xyz; vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`,
    fragmentShader: /* glsl */ `${LIGHT_MAP} in vec3 vW, vM, vP; out vec4 o; uniform vec4 uLamp[${LAMPS}]; uniform vec2 uInk[${LAMPS}]; uniform vec2 uSize; uniform mat4 uInv; uniform float uPlain, uCity, uShow;
      float h2(vec2 p){ vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); } float ns(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(h2(i), h2(i + vec2(1, 0)), f.x), mix(h2(i + vec2(0, 1)), h2(i + 1.), f.x), f.y); }
      void main(){ vec2 e = abs(vP.xz) / (uSize * .5); float a = smoothstep(1., .55, e.x) * smoothstep(1., .93, e.y) * uShow; float fw = fwidth(vP.x) + fwidth(vP.z);
        float grain = ns(vP.xz * 9.) * .5 + ns(vP.xz * 31.) * .5, patch_ = ns(vP.xz * .45 + 3.); float alb = .075 + .05 * grain * smoothstep(.6, .05, fw) + .03 * patch_;
        float dash = smoothstep(.09 + fw * .5, .06, abs(vP.z)) * smoothstep(.0, .12, sin(vP.x * 1.05) - .15), rim = smoothstep(.07 + fw * .5, .045, abs(abs(vP.z) - uSize.y * .43)); float paint = max(dash, rim * .8) * (.45 + .55 * ns(vP.xz * 5. + 9.)); alb = mix(alb, .55, paint * .8);
        vec3 C = (uInv * vec4(uCam, 1.)).xyz, V = normalize(C - vM); float plain = alb * .19 * uPlain + pow(1. - V.y, 6.) * .012 * uPlain, heat = 0., green = 0.;
        for (int i = 0; i < ${LAMPS}; i++) { vec3 d = uLamp[i].xyz - vM; float r = length(d), q = r / uLamp[i].w; if (q > 1.) continue; vec3 l = d / max(r, .001); float fall = pow(1. - q * q, 2.) / (1. + 6. * q * q); vec3 h = normalize(l + V); float s = fall * (alb * max(l.y * .8 + .2, 0.) + pow(max(h.y, 0.), 26.) * .12 * (.5 + grain * .8)); heat += s * uInk[i].x; green += s * uInk[i].y; }
        heat += pool(vW.xz) * uCity * alb * 1.6; o = vec4(vec3(heat, green, plain) * a, a); }` }));
  m.renderOrder = 4; m.frustumCulled = false; return m;
};

/** Swap every Blender material for ours. */
export const dress = (root: THREE.Object3D, lamps: Lamps, own: Record<string, THREE.IUniform> = {}, o: SolidOptions | ((name: string) => SolidOptions) = {}) => {
  const made = new Map<string, THREE.RawShaderMaterial>();
  root.traverse((x) => { const m = x as THREE.Mesh; if (!m.isMesh) return; const opt = typeof o === 'function' ? o(m.name || m.parent?.name || '') : o, src = (m.material as THREE.Material).name.replace(/\.\d+$/, ''), key = src + JSON.stringify(opt); if (!made.has(key)) made.set(key, solid(src, lamps, own, opt)); m.material = made.get(key)!; m.frustumCulled = false; m.renderOrder = 6; });
  return made;
};
