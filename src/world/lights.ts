/**
 * The lights are the data. Each one stands for a fixed number of parts somebody asked for, placed on a real road
 * in the area that asked. Every light remembers when it was asked for, which part, and whether it was missed.
 */
import * as THREE from 'three';
import { hourOfWeek, seeded, slug, WEEK_SPAN, type Dataset, type Model, type StreetPoints } from '@first-light/core';

const MAX_AREAS = 256, MOST_LIGHTS = 14000;
const NICE = [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000, 2000, 5000, 10000, 50000];

export interface LightView {
  /** 0 to 1, how much of the city is switched on. */ power: number;
  /** First hour the week slider covers. */ hour: number | null; sku: string | null; /** Missed orders float above the road as rings. */ lifted: boolean;
}

const VERT = /* glsl */ `precision highp float; precision highp sampler2D;
  in vec3 position; in float aOn; in float aArea; in float aMissed; in float aSeed; in float aFlash;
  uniform mat4 modelViewMatrix, projectionMatrix; uniform sampler2D uAreas; uniform float uTime, uPx, uMin, uMax, uSize, uLift, uStill, uFog, uHide, uFew; uniform vec3 uClear[8];
  out float vHeat; out float vRing; out float vOn; out float vCore; uniform float uFine;
  void main(){
    vec4 a = texelFetch(uAreas, ivec2(int(aArea + .5), 0), 0); // served, heat, focus, spare
    float up = aMissed * uLift * (1.1 + .9 * aSeed); vec4 mv = modelViewMatrix * vec4(position + vec3(0., up, 0.), 1.0); mv.xyz *= 1. - .35 * smoothstep(3., 14., -mv.z) / max(-mv.z, 1.); gl_Position = projectionMatrix * mv; // from high up, nothing tiny gets in front of a light
    float breath = .5 + .5 * sin(uTime * .85 + aArea * 2.1); float waiting = mix(.58, mix(.42, .74, breath), 1. - uStill); // a whole area breathes together
    float d = -mv.z, on = aOn * mix(waiting, 1.0, a.x) * a.z * smoothstep(.02, .10, d); if (uHide > 0.) for (int i = 0; i < 8; i++) on *= mix(1., smoothstep(uClear[i].z, uClear[i].z * 1.25, distance(position.xz, uClear[i].xy)), uHide); vOn = on; float raw = uSize * uPx / d * (1. + aFlash * 1.4) * (1. + uFew), px = clamp(raw, uMin, uMax), sigma = max(px * .118, uFine), full = max(px, sigma * 6.4 + 1.); px = mix(full, max(full, px * 1.9), aMissed * uLift); vCore = px * px / (8. * sigma * sigma);
    gl_PointSize = on < .004 ? 0. : px; if (on < .004) gl_Position = vec4(2., 2., 2., 1.);
    vHeat = (.34 + 1.05 * a.y) * (.75 + .5 * aSeed) * on * (1. + aFlash * 2.2) * min(1., .45 + .55 * raw / uMin) * exp(-d * uFog) * (1. + uFew * 1.3) * mix(.37, 1., smoothstep(1., 2.4, px * .118 / uFine)); vRing = aMissed * uLift; }`;
const FRAG = /* glsl */ `precision highp float; in float vHeat; in float vRing; in float vOn; in float vCore; out vec4 o;
  void main(){ vec2 p = gl_PointCoord * 2. - 1.; float r = dot(p, p); if (r > 1.) discard; float s = sqrt(r);
    float dot_ = exp(-r * vCore) + .05 * pow(1. - s, 2.); float ring = smoothstep(.16, .0, abs(s - .68)) * .62; o = vec4(vHeat * mix(dot_, ring, vRing), 0., 0., 1.); }`;
const POOL_VERT = /* glsl */ `precision highp float; precision highp sampler2D; in vec3 position; in float aOn; in float aArea; in float aSeed; in float aFlash; uniform sampler2D uAreas; uniform vec4 uRect; uniform float uTime, uStill, uRadius, uSide, uFew; out float vHeat;
  void main(){ vec4 a = texelFetch(uAreas, ivec2(int(aArea + .5), 0), 0); float b = .5 + .5 * sin(uTime * .85 + aArea * 2.1), w = mix(.58, mix(.42, .74, b), 1. - uStill), on = aOn * mix(w, 1.0, a.x) * a.z;
    vec2 q = (position.xz - uRect.xy) * uRect.zw; gl_Position = on < .004 ? vec4(2., 2., 2., 1.) : vec4(q * 2. - 1., 0., 1.); gl_PointSize = uRadius * 2. * uRect.z * uSide; vHeat = (.4 + .9 * a.y) * on * (1. + aFlash) * (1. + uFew * 3.); }`;
const POOL_FRAG = /* glsl */ `precision highp float; in float vHeat; out vec4 o; uniform float uGain; void main(){ vec2 p = gl_PointCoord * 2. - 1.; float r = dot(p, p); if (r > 1.) discard; o = vec4(vHeat * uGain * (exp(-r * 5.) - .0067), 0., 0., 1.); }`;

export class Lights {
  readonly points: THREE.Points<THREE.BufferGeometry, THREE.RawShaderMaterial>;
  /** Parts per light. Shown in the legend. */
  unitsPerLight = 1;
  lit = 0;
  /** When only a few lights are being shown (one part, one hour), each one shines a little harder so they can be found. */ private few = { value: 0 }; private fewGoal = 0;
  readonly areasTex = new THREE.DataTexture(new Float32Array(MAX_AREAS * 4), MAX_AREAS, 1, THREE.RGBAFormat, THREE.FloatType);
  private ids: string[] = []; private areaNow = new Float32Array(MAX_AREAS * 4); private areaGoal = new Float32Array(MAX_AREAS * 4);
  private n = 0; private mid = new Float32Array(0); private on = new Float32Array(0); private goal = new Float32Array(0); private wait = new Float32Array(0); private flash = new Float32Array(0); private flashGoal = new Float32Array(0);
  private grow = new Float32Array(0); private rec = new Float32Array(0); private missed = new Uint8Array(0); private hour = new Float32Array(0); private sku: string[] = []; private pos = new Float32Array(0);
  private busy = 0; private dataKey: unknown = null; private scaleKey = 0;
  private pool = new THREE.Scene(); private poolCam = new THREE.Camera(); private poolMat: THREE.RawShaderMaterial; private poolPoints: THREE.Points;
  readonly far: THREE.WebGLRenderTarget; readonly near: THREE.WebGLRenderTarget; readonly farRect = new THREE.Vector4(-33, -36, 1 / 66, 1 / 70); readonly nearRect = new THREE.Vector4(0, 0, 1, 1);

  constructor(private streets: StreetPoints) {
    const u = { uAreas: { value: this.areasTex }, uTime: { value: 0 }, uStill: { value: 0 }, uFew: this.few };
    const add = { transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor } as const;
    this.points = new THREE.Points(new THREE.BufferGeometry(), new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: VERT, fragmentShader: FRAG, ...add, uniforms: { ...u, uPx: { value: 1000 }, uMin: { value: 2 }, uMax: { value: 60 }, uSize: { value: 0.09 }, uLift: { value: 0 }, uFine: { value: 0.7 }, uFog: { value: 0.0045 }, uHide: { value: 0 }, uClear: { value: Array.from({ length: 8 }, () => new THREE.Vector3(999, 999, 0)) } } }));
    this.points.frustumCulled = false; this.points.renderOrder = 5;
    const rt = (w: number, h: number) => new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, format: THREE.RGBAFormat, colorSpace: THREE.NoColorSpace, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
    this.far = rt(1056, 1120); this.near = rt(640, 640);
    this.poolMat = new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: POOL_VERT, fragmentShader: POOL_FRAG, ...add, depthTest: false, uniforms: { ...u, uRect: { value: new THREE.Vector4() }, uRadius: { value: 0.4 }, uSide: { value: 1056 }, uGain: { value: 1 } } });
    this.poolPoints = new THREE.Points(this.points.geometry, this.poolMat); this.poolPoints.frustumCulled = false; this.pool.add(this.poolPoints);
    this.areasTex.magFilter = this.areasTex.minFilter = THREE.NearestFilter;
  }

  /** Lay out one light per part, for the data as it is now. Growth and recovery only switch lights on and off after this. */
  private layout(data: Dataset, model: Model) {
    const base = 30 / model.settings.daysCovered; let raw = 0; for (const e of data.demand) if (e.kind !== 'ignored') raw += e.quantity;
    this.unitsPerLight = NICE.find((v) => (raw * base) / v <= MOST_LIGHTS) ?? 50000;
    const perUnit = base / this.unitsPerLight, rnd = seeded(520);
    this.ids = model.sums.areas.slice(0, MAX_AREAS).map((a) => a.id);
    const at = new Map(this.ids.map((id, i) => [id, i])), rows: { area: number; missed: number; grow: number; rec: number; hour: number; sku: string; seed: number }[][] = this.ids.map(() => []);
    const carry = new Map<string, number>(), known = new Set(data.parts.map((p) => p.sku));
    for (const e of data.demand) {
      const area = at.get(slug(e.area)); if (area === undefined || e.kind === 'ignored' || !known.has(e.sku)) continue;
      for (const extra of [0, 1]) { // the second copy is what +100% growth would add
        const k = `${area}${e.kind}${extra}`, total = (carry.get(k) ?? 0) + e.quantity * perUnit; let n = Math.floor(total + 1e-6); carry.set(k, total - n);
        while (n-- > 0) rows[area]!.push({ area, missed: e.kind === 'unfulfilled' ? 1 : 0, grow: extra + 0.0001 + rnd() * 0.9999, rec: 0.0001 + rnd() * 0.9999, hour: hourOfWeek(e.at) + (e.at % 60) / 60, sku: e.sku, seed: rnd() });
      }
    }
    // Even ranks, so 50% really lights half of them and not roughly half.
    for (const r of rows) for (const [pick, key] of [[(x: (typeof r)[number]) => x.grow <= 1, 'grow'], [(x: (typeof r)[number]) => x.grow > 1, 'grow'], [(x: (typeof r)[number]) => !!x.missed && x.grow <= 1, 'rec'], [(x: (typeof r)[number]) => !!x.missed && x.grow > 1, 'rec']] as const) {
      const g = r.filter(pick).sort((a, b) => a[key] - b[key]); g.forEach((x, i) => { x[key] = (key === 'grow' && x.grow > 1 ? 1 : 0) + (i + 0.5) / g.length; });
    }
    const all = rows.flat(), n = all.length, taken = new Set<number>(); this.n = n;
    const pos = new Float32Array(n * 3), area = new Float32Array(n), missed = new Float32Array(n), seed = new Float32Array(n);
    this.on = new Float32Array(n); this.mid = new Float32Array(n); this.goal = new Float32Array(n); this.wait = new Float32Array(n); this.flash = new Float32Array(n); this.flashGoal = new Float32Array(n); this.grow = new Float32Array(n); this.rec = new Float32Array(n); this.missed = new Uint8Array(n); this.hour = new Float32Array(n); this.sku = new Array(n); this.pos = pos;
    let i = 0;
    model.sums.areas.slice(0, MAX_AREAS).forEach((a, ai) => {
      const list = rows[ai]!.sort((p, q) => Math.floor(p.grow) - Math.floor(q.grow) || p.seed - q.seed), spots = this.streets.near(a.x, a.z, list.length, 31 + ai * 17, taken);
      list.forEach((l, j) => { const s = spots[j]!; pos.set([s.x, 0.022, s.z], i * 3); area[i] = ai; missed[i] = l.missed; seed[i] = l.seed; this.grow[i] = l.grow; this.rec[i] = l.rec; this.missed[i] = l.missed; this.hour[i] = l.hour; this.sku[i] = l.sku; i++; });
    });
    const g = this.points.geometry; g.dispose(); const attr = (name: string, arr: Float32Array, size: number, live = false) => { const b = new THREE.BufferAttribute(arr, size); if (live) b.setUsage(THREE.DynamicDrawUsage); g.setAttribute(name, b); };
    attr('position', pos, 3); attr('aArea', area, 1); attr('aMissed', missed, 1); attr('aSeed', seed, 1); attr('aOn', this.on, 1, true); attr('aFlash', this.flash, 1, true); g.setDrawRange(0, n);
  }

  /** Work out which lights should be on. Anything that changes spreads outward from `from`. */
  show(data: Dataset, model: Model, view: LightView, from: { x: number; z: number } | null, speed = 14) {
    const old = this.dataKey, fresh = old !== data.demand || this.scaleKey !== model.settings.daysCovered;
    if (fresh) { const keep = this.snapshot(); this.layout(data, model); this.restore(keep); this.dataKey = data.demand; this.scaleKey = model.settings.daysCovered; }
    const top = Math.max(1, ...model.areas.map((a) => a.potential)), reach = model.chosen?.reach ?? {};
    this.ids.forEach((id, i) => { const a = model.areas.find((x) => x.id === id); this.areaGoal[i * 4] = reach[id]?.served ? 1 : 0; this.areaGoal[i * 4 + 1] = a ? Math.pow(a.potential / top, 0.8) : 0; this.areaGoal[i * 4 + 2] = 1; });
    const growth = 1 + model.settings.growth / 100, rate = model.settings.recovery / 100; let lit = 0;
    for (let i = 0; i < this.n; i++) {
      let g = this.grow[i]! <= growth + 1e-6 && (!this.missed[i] || this.rec[i]! <= rate + 1e-6) ? 1 : 0; lit += g; let f = 0;
      if (view.sku && this.sku[i] !== view.sku) g *= 0.05;
      if (view.hour !== null) { const inside = this.hour[i]! >= view.hour && this.hour[i]! < view.hour + WEEK_SPAN; f = inside ? g * 0.55 : 0; g *= inside ? 1 : 0.05; } // only what the slider covers
      g *= view.power;
      if (Math.abs(g - this.goal[i]!) > 1e-4) { this.goal[i] = g; this.wait[i] = from ? Math.hypot(this.pos[i * 3]! - from.x, this.pos[i * 3 + 2]! - from.z) / speed : 0; }
      this.flashGoal[i] = f;
    }
    this.lit = lit; this.busy = 6; this.fewGoal = view.sku ? 1 : view.hour !== null ? 0.35 : 0;
  }
  private snapshot() { const m = new Map<string, number>(); for (let i = 0; i < this.n; i += 1) { const k = `${this.pos[i * 3]!.toFixed(2)},${this.pos[i * 3 + 2]!.toFixed(2)}`; m.set(k, Math.max(m.get(k) ?? 0, this.on[i]!)); } return m; }
  private restore(m: Map<string, number>) { if (m.size) for (let i = 0; i < this.n; i++) this.on[i] = this.mid[i] = this.goal[i] = m.get(`${this.pos[i * 3]!.toFixed(2)},${this.pos[i * 3 + 2]!.toFixed(2)}`) ?? 0; }

  update(dt: number, time: number, still: boolean, lifted: number, px: number, dpr: number, dist: number) {
    if (this.busy > 0) {
      const k = still ? 1 : 1 - Math.exp(-7.2 * dt), kf = still ? 1 : 1 - Math.exp(-6 * dt); let moving = false;
      for (let i = 0; i < this.n; i++) {
        if (this.wait[i]! > 0 && !still) { this.wait[i]! -= dt; moving = true; continue; }
        this.mid[i]! += (this.goal[i]! - this.mid[i]!) * k; // two steps, so a light starts as gently as it settles
        const d = this.mid[i]! - this.on[i]!, f = this.flashGoal[i]! - this.flash[i]!;
        if (Math.abs(d) > 0.002 || Math.abs(this.goal[i]! - this.mid[i]!) > 0.002) { this.on[i]! += d * k; moving = true; } else this.on[i] = this.mid[i] = this.goal[i]!;
        if (Math.abs(f) > 0.002) { this.flash[i]! += f * kf; moving = true; } else this.flash[i] = this.flashGoal[i]!;
      }
      if (moving) this.busy = 6; else this.busy--;
      const g = this.points.geometry; if (this.n) { g.attributes.aOn!.needsUpdate = true; g.attributes.aFlash!.needsUpdate = true; }
    }
    const ka = still ? 1 : 1 - Math.exp(-3.2 * dt), tex = this.areasTex.image.data as Float32Array;
    for (let i = 0; i < this.ids.length * 4; i++) { this.areaNow[i]! += (this.areaGoal[i]! - this.areaNow[i]!) * ka; tex[i] = this.areaNow[i]!; } this.areasTex.needsUpdate = true;
    this.few.value += (this.fewGoal - this.few.value) * ka; const u = this.points.material.uniforms; u.uTime!.value = time; u.uStill!.value = still ? 1 : 0; u.uPx!.value = px; u.uLift!.value += (lifted - u.uLift!.value) * ka;
    u.uHide!.value = 1 - THREE.MathUtils.smoothstep(dist, 0.5, 1.6); const close = THREE.MathUtils.smoothstep(dist, 3, 26); u.uMin!.value = (2.6 + 1.2 * u.uLift!.value) * dpr; u.uMax!.value = 46 * dpr; u.uFine!.value = Math.max(0.63, 0.38 * dpr); u.uSize!.value = THREE.MathUtils.lerp(0.05, 0.11, close);
  }
  /** Draw the pools of light the lamps throw on the ground: once for the whole city, once sharp around the camera. */
  drawPools(r: THREE.WebGLRenderer, cx: number, cz: number, span: number) {
    const draw = (t: THREE.WebGLRenderTarget, rect: THREE.Vector4, radius: number, gain: number) => { const u = this.poolMat.uniforms; u.uRect!.value.copy(rect); u.uRadius!.value = radius; u.uSide!.value = t.width; u.uGain!.value = gain; r.setRenderTarget(t); r.setClearColor(0x000000, 1); r.clear(); if (this.n) r.render(this.pool, this.poolCam); };
    draw(this.far, this.farRect, 0.55, 0.075); const s = THREE.MathUtils.clamp(span, 0.9, 9), wide = THREE.MathUtils.smoothstep(s, 1.2, 8); this.nearRect.set(cx - s / 2, cz - s / 2, 1 / s, 1 / s); draw(this.near, this.nearRect, THREE.MathUtils.lerp(0.085, 0.24, wide), THREE.MathUtils.lerp(0.17, 0.36, wide)); r.setRenderTarget(null);
  }
  heatOf(id: string) { const i = this.ids.indexOf(id); return i < 0 ? 0 : this.areaNow[i * 4 + 1]!; }
}
