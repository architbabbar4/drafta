/** Orders, as headlights waiting at the store door. First in line is nearest the door. */
import * as THREE from 'three';
import type { Model, OrderModel } from '@first-light/core';
import type { Place } from './place';
import { dress, tarmac, type Flares } from './solid';

type Kind = 'truck' | 'bike' | 'cargo';
const LEN: Record<Kind, number> = { truck: 8.8, bike: 2.2, cargo: 3.1 }, HEADS: Record<Kind, [number, number, number][]> = { truck: [[-0.92, 1.12, -4.33], [0.92, 1.12, -4.33]], bike: [[0, 0.9, -0.6]], cargo: [[-0.44, 0.74, -1.54], [0.44, 0.74, -1.54]] }, BLINK: [number, number, number][] = [[-1.13, 1.12, -4.33], [1.13, 1.12, -4.33]], TOP: Record<Kind, number> = { truck: 3.4, bike: 2.1, cargo: 2.1 };
export const MOST_SHOWN = 14, FIRST_FLARE = 8;
interface Unit { id: string; order: OrderModel; kind: Kind; root: THREE.Object3D; own: { uShow: THREE.IUniform; uTouch: THREE.IUniform; uHush: THREE.IUniform; uShelf: THREE.IUniform }; s: number; goal: number; side: number; show: number; ring: THREE.Mesh<THREE.BufferGeometry, THREE.RawShaderMaterial>; beam: THREE.Mesh<THREE.BufferGeometry, THREE.RawShaderMaterial>; gone: boolean; wait: number }

const RING = /* glsl */ `precision highp float; in vec2 vUv; out vec4 o; uniform vec2 uBox; uniform float uOn, uDash, uGreen; void main(){ vec2 p = (vUv - .5) * uBox, h = uBox * .5 - .25; float r = .7; vec2 q = abs(p) - h + r; float d = length(max(q, 0.)) + min(max(q.x, q.y), 0.) - r; float w = fwidth(d); float line = smoothstep(.055 + w, .055, abs(d)); float along = abs(p.x) > abs(h.x) - r ? p.y : p.x; float dash = step(.0, sin(along * 6.2832 / 1.25 + .6)); float a = line * mix(1., dash, uDash) * uOn; o = vec4(0., a * uGreen, a * (1. - uGreen) * 1.1, 1.); }`;
const BEAM = /* glsl */ `precision highp float; in vec2 vUv; out vec4 o; uniform float uOn; void main(){ float y = vUv.y, x = (vUv.x - .5) * 2.; float w = mix(.16, 1., y); float a = exp(-pow(x / w, 2.) * 3.2) * pow(1. - y, 1.6) * smoothstep(0., .06, y) * smoothstep(1., .8, abs(x)); o = vec4(a * uOn * .42, 0., 0., 1.); }`;
const FLAT = /* glsl */ `precision highp float; in vec3 position; in vec2 uv; uniform mat4 modelViewMatrix, projectionMatrix; out vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`;
const flat = (frag: string, uniforms: Record<string, THREE.IUniform>) => new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: FLAT, fragmentShader: frag, uniforms, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -12, polygonOffsetUnits: -12, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor });
const SQUARE = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);

/** Where the street runs, in the store's own metres. It bends gently away from the door so every pair of headlights can be seen. */
export const curve = (s: number) => { const x = -4.2 + s, z = 10.4 - 0.0016 * s * s; return { x, z, turn: Math.atan(0.0032 * s) }; };

export class Queue {
  readonly group = new THREE.Group(); readonly units = new Map<string, Unit>(); on = 0; goal = 0; hover: string | null = null; chosen: string | null = null; private src: Record<Kind, THREE.Object3D> | null = null; private road: THREE.Mesh<THREE.BufferGeometry, THREE.RawShaderMaterial>; private v = new THREE.Vector3(); first = true;
  constructor(readonly place: Place, readonly flares: Flares) { this.road = tarmac(150, 8.6, place.lamps); this.road.position.set(38, -0.10, 9.6); place.group.add(this.group); this.group.add(this.road); }
  build(vehicles: THREE.Object3D) { const pick = (n: string) => { const g = new THREE.Group(); vehicles.children.filter((c) => c.name === n || (n !== 'truck' && c.name.startsWith(n + '_')) || (n === 'truck' && /^truck_/.test(c.name))).forEach((c) => { const k = c.clone(true); g.add(k); }); return g; }; this.src = { truck: pick('truck'), bike: pick('bike'), cargo: pick('cargo') }; }
  private make(o: OrderModel, stuck: boolean): Unit {
    const kind: Kind = stuck ? 'truck' : o.byBike ? 'bike' : 'cargo', root = this.src![kind].clone(true), own = { uShow: { value: 0 }, uTouch: { value: 0 }, uHush: { value: 0 }, uShelf: { value: 0 } }; dress(root, this.place.lamps, own); this.group.add(root);
    const box = new THREE.Vector2(LEN[kind] + 1.5, kind === 'truck' ? 3.9 : kind === 'cargo' ? 2.9 : 2.1), ring = new THREE.Mesh(SQUARE, flat(RING, { uBox: { value: box }, uOn: { value: 0 }, uDash: { value: 0 }, uGreen: { value: 0 } })), beam = new THREE.Mesh(SQUARE, flat(BEAM, { uOn: { value: 0 } })); ring.scale.set(box.x, 1, box.y); ring.renderOrder = 5; beam.renderOrder = 5; ring.frustumCulled = beam.frustumCulled = false; this.group.add(ring, beam);
    return { id: o.id, order: o, kind, root, own, s: 0, goal: 0, side: 0, show: 0, ring, beam, gone: false, wait: 0 };
  }
  show(m: Model) {
    if (!this.src) return; const seen = new Set<string>(), list = m.orders.slice(0, MOST_SHOWN); let s = 0; const slots: { o: OrderModel; s: number }[] = [];
    for (const o of list) { const L = LEN[o.stuck ? 'truck' : o.byBike ? 'bike' : 'cargo']; s += L / 2; slots.push({ o, s }); s += L / 2 + 1.15 + s * 0.012; } // gaps grow with distance, so they look even from the door
    slots.forEach(({ o, s: at }, i) => {
      seen.add(o.id); let u = this.units.get(o.id); if (u && (u.kind === 'truck') !== o.stuck) { this.drop(u); u = undefined; }
      if (!u) { u = this.make(o, o.stuck); u.s = at; u.side = this.first ? 0 : 1; u.show = this.first ? 1 : 0; this.units.set(o.id, u); } u.order = o; u.gone = false; if (Math.abs(u.goal - at) > 0.01) { u.goal = at; u.wait = this.first ? 0 : Math.abs(i - (this.newest ?? i)) * 0.05; }
    });
    this.units.forEach((u) => { if (!seen.has(u.id)) u.gone = true; }); this.first = false;
  }
  /** Position of the newest order, so the others make room outward from it. */ newest: number | null = null;
  private drop(u: Unit) { this.group.remove(u.root, u.ring, u.beam); u.ring.material.dispose(); u.beam.material.dispose(); this.units.delete(u.id); }
  get order() { return this.units; }
  update(dt: number, time: number, still: boolean) {
    this.on += (this.goal - this.on) * (still ? 1 : 1 - Math.exp(-3.4 * dt)); this.group.visible = this.on > 0.01 && this.place.group.visible; this.road.material.uniforms.uShow!.value = this.on; let f = FIRST_FLARE, lamp = 3; const L = this.place.lamps;
    for (let i = 3; i < 8; i++) L.set(i, 0, -99, 0, 1, 0);
    if (!this.group.visible) { for (; f < this.flares.max; f++) this.flares.set(f, this.v, 0, 0, 0); return; }
    const k = still ? 1 : 1 - Math.exp(-4.2 * dt), beat = time % 1.15, flash = still ? 0.8 : beat < 0.5 ? Math.min(1, beat * 14) : Math.max(0, 1 - (beat - 0.5) * 9);
    [...this.units.values()].sort((a, b) => a.goal - b.goal).forEach((u) => {
      if (u.wait > 0) u.wait -= dt; else { u.s += (u.goal - u.s) * k; u.side += ((u.gone ? 1 : 0) - u.side) * k; } u.show += ((u.gone ? 0 : 1) - u.show) * k; if (u.gone && u.show < 0.02) { this.drop(u); return; }
      const c = curve(u.s), away = u.side * 7, z = c.z + away, turn = Math.PI / 2 - c.turn; u.root.position.set(c.x, -0.1, z); u.root.rotation.y = turn; const at = this.on * u.show, ok = u.order.ready, sel = this.chosen === u.id, hov = this.hover === u.id;
      u.own.uShow.value = Math.min(1, at * 1.4); u.own.uTouch.value += ((sel ? 0.5 : hov ? 0.32 : 0) - u.own.uTouch.value) * k; u.own.uHush.value = ok ? 0 : 0.25;
      u.ring.position.set(c.x, -0.07, z); u.ring.rotation.y = -c.turn; const r = u.ring.material.uniforms; r.uDash!.value = ok ? 0 : 1; r.uGreen!.value += ((sel ? 1 : 0) - r.uGreen!.value) * k; r.uOn!.value += ((sel ? 0.9 : ok ? 0 : 0.6) * at - r.uOn!.value) * k;
      const reach = u.kind === 'truck' ? 10 : 6.5, wide = u.kind === 'truck' ? 6 : 3.6, bright = (ok ? 1 : 0.32) * at; u.beam.scale.set(wide, 1, reach); u.beam.rotation.y = turn; const fx = Math.sin(turn + Math.PI), fz = Math.cos(turn + Math.PI); u.beam.position.set(c.x + fx * (LEN[u.kind] / 2 + reach / 2 - 0.1), -0.06, z + fz * (LEN[u.kind] / 2 + reach / 2 - 0.1)); u.beam.material.uniforms.uOn!.value = bright;
      const put = (h: [number, number, number], heat: number, size: number) => { if (f >= this.flares.max) return; this.v.set(h[0], h[1], h[2]).applyEuler(u.root.rotation).add(u.root.position); this.place.group.localToWorld(this.v); this.flares.set(f++, this.v, heat, 0, size, 0.002); };
      HEADS[u.kind].forEach((h) => put(h, 1.15 * bright, 0.0125)); if (u.order.stuck) BLINK.forEach((h) => put(h, 1.7 * flash * at, 0.013));
      if (lamp < 8) L.set(lamp++, c.x + fx * (LEN[u.kind] / 2 + 2.2), 1.3, z + fz * (LEN[u.kind] / 2 + 2.2), 7, 0.75 * bright + (u.order.stuck ? flash * at : 0));
    });
    for (; f < this.flares.max; f++) this.flares.set(f, this.v, 0, 0, 0);
  }
  /** The point a label hangs from. */
  top(id: string, out: THREE.Vector3) { const u = this.units.get(id); if (!u || u.gone || this.on < 0.3) return null; const c = curve(u.s); return this.place.world(c.x, TOP[u.kind] + 0.15, c.z + u.side * 7, out); }
  mid(id: string, out: THREE.Vector3) { const u = this.units.get(id); if (!u || u.gone || this.on < 0.3) return null; const c = curve(u.s); return this.place.world(c.x - (u.kind === 'truck' ? 2.4 : 0), TOP[u.kind] * 0.55, c.z + u.side * 7, out); }
  foot(id: string, out: THREE.Vector3) { const u = this.units.get(id); if (!u || u.gone) return null; const c = curve(u.s); return this.place.world(c.x - LEN[u.kind] / 2, 0.8, c.z + u.side * 7, out); }
}
