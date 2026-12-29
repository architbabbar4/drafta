/** The store: a shed whose roof lifts, sixteen lit bays, and one part you can hold. */
import * as THREE from 'three';
import type { Model, PartModel } from '@first-light/core';
import { Place, SCALE } from './place';
import { dress, solid, type Flares } from './solid';

const BAYS = 16, BW = 1.15, BH = 1.05, ease = (t: number) => t * t * (3 - 2 * t), near = (k: number, dt: number, still: boolean) => (still ? 1 : 1 - Math.exp(-k * dt));
interface Item { sku: string; model: PartModel; root: THREE.Object3D; u: { shelf: THREE.IUniform; touch: THREE.IUniform; show: THREE.IUniform; hush: THREE.IUniform }; at: THREE.Vector3; goal: THREE.Vector3; size: number; k: number }

export class Shop {
  readonly place: Place; private parts = new Map<string, THREE.Object3D>(); private roof!: THREE.Object3D; private shutter!: THREE.Object3D; private strip!: THREE.Mesh<THREE.BufferGeometry, THREE.RawShaderMaterial>;
  readonly items = new Map<string, Item>(); shelf: (PartModel | null)[] = []; private bay = new Float32Array(BAYS); private bayGoal = new Float32Array(BAYS);
  /** 0 closed, 1 open. */ open = 0; openGoal = 0; door = 0; doorGoal = 0; lamp = 0; lampGoal = 1; lit = 0; litGoal = 0;
  held: string | null = null; hover: string | null = null; spin = { x: 0.25, y: 0.4, vx: 0, vy: 0 }; private hand = new THREE.Vector3(); private lampAt = new THREE.Vector3();

  constructor(shared: Record<string, THREE.IUniform>, readonly flares: Flares) { this.place = new Place(shared); }
  build(store: THREE.Object3D, parts: THREE.Object3D) {
    const g = this.place.group, L = this.place.lamps; dress(store, L, {}, (n) => ({ cuttable: /wall|lamp|shutter|thing/.test(n), rack: /rack/.test(n) })); g.add(store);
    const hinge = (n: string) => { const o = store.getObjectByName(n)!, h = new THREE.Group(); o.parent!.add(h); h.add(o); return h; }; this.roof = hinge('store_roof'); this.shutter = hinge('store_shutter'); store.getObjectByName('store_lamp')!.visible = false;
    parts.traverse((o) => { if (o.name.startsWith('part_')) this.parts.set(o.name.slice(5), o); });
    // Sixteen lamp strips, one along the top front edge of each bay.
    const one = new THREE.BoxGeometry(BW - 0.12, 0.022, 0.05), n = one.attributes.position!.count, pos = new Float32Array(n * 3 * BAYS), bay = new Float32Array(n * BAYS), idx: number[] = [];
    for (let b = 0; b < BAYS; b++) { const c = this.bayAt(b); for (let i = 0; i < n; i++) { pos[(b * n + i) * 3] = one.attributes.position!.getX(i) + c.x; pos[(b * n + i) * 3 + 1] = one.attributes.position!.getY(i) + c.y + BH - 0.185; pos[(b * n + i) * 3 + 2] = one.attributes.position!.getZ(i) - 2.60; bay[b * n + i] = b; } for (let i = 0; i < one.index!.count; i++) idx.push(one.index!.getX(i) + b * n); }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('aBay', new THREE.BufferAttribute(bay, 1)); geo.setIndex(idx);
    this.strip = new THREE.Mesh(geo, new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, uniforms: { uBay: L.u.uBay! }, vertexShader: 'precision highp float; in vec3 position; in float aBay; uniform mat4 modelViewMatrix, projectionMatrix; uniform float uBay[16]; out float v; void main(){ v = uBay[int(aBay + .5)]; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }', fragmentShader: 'precision highp float; in float v; out vec4 o; void main(){ o = vec4(v * v * 1.9 + v * .75 + .012, 0., .01, 1.); }' }));
    this.strip.frustumCulled = false; this.strip.renderOrder = 6; g.add(this.strip);
    const rail = new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: 'precision highp float; in vec3 position; uniform mat4 modelViewMatrix, projectionMatrix; void main(){ gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }', fragmentShader: 'precision highp float; out vec4 o; void main(){ o = vec4(.004, 0., .010, 1.); }' });
    for (let r = 0; r < 4; r++) { const m = new THREE.Mesh(new THREE.BoxGeometry(BW * 4 + 0.06, 0.125, 0.02), rail); m.position.set(0, 0.18 + BH * r - 0.052, -2.545); g.add(m); }
  }
  /** Middle of a bay's floor. Bay 0 is top left. */
  bayAt(i: number, out = new THREE.Vector3()) { return out.set(-2.3 + BW * ((i % 4) + 0.5), 0.18 + BH * (3 - Math.floor(i / 4)), -2.92); }
  private box: THREE.BufferGeometry | null = null;
  private make(p: PartModel): Item {
    const own = { uShelf: { value: 0 }, uTouch: { value: 0 }, uShow: { value: 0 }, uHush: { value: 0 } }, src = this.parts.get(p.sku.toLowerCase().replace(/[^a-z0-9]+/g, '_')), root = new THREE.Group();
    if (src) { const c = src.clone(true); c.position.set(0, 0, 0); dress(c, this.place.lamps, own); root.add(c); }
    else { this.box ??= (() => { const b = new THREE.BoxGeometry(0.78, 0.56, 0.6).translate(0, 0.28, 0); b.setAttribute('color', new THREE.BufferAttribute(new Float32Array(b.attributes.position!.count * 4).fill(1), 4)); return b; })(); root.add(new THREE.Mesh(this.box, solid('card', this.place.lamps, own))); }
    const b = new THREE.Box3().setFromObject(root), h = b.max.y - b.min.y, w = Math.max(b.max.x - b.min.x, b.max.z - b.min.z), size = Math.min(0.74 / w, 0.70 / h);
    root.children[0]!.position.set(-(b.min.x + b.max.x) / 2, -(b.min.y + b.max.y) / 2, -(b.min.z + b.max.z) / 2); this.place.group.add(root); const at = new THREE.Vector3(0, 6, -2.9);
    return { sku: p.sku, model: p, root, u: { shelf: own.uShelf, touch: own.uTouch, show: own.uShow, hush: own.uHush }, at, goal: at.clone(), size, k: h * size };
  }
  /** Parts take the bays in order of need. Brightness is need, and nothing else. */
  show(m: Model) {
    const live = new Set(m.parts.map((p) => p.sku)); this.items.forEach((it, sku) => { if (!live.has(sku)) { this.place.group.remove(it.root); this.items.delete(sku); } });
    this.shelf = Array.from({ length: BAYS }, (_, i) => m.parts[i] ?? null); const top = Math.max(1, ...m.parts.map((p) => p.score)), low = Math.min(top - 1, ...m.parts.map((p) => p.score));
    this.shelf.forEach((p, i) => {
      this.bayGoal[i] = p && p.units > 0 ? 0.05 + 0.95 * Math.pow((p.score - low) / (top - low), 2.3) : p ? 0.02 : 0; if (!p) return; let it = this.items.get(p.sku); const c = this.bayAt(i);
      if (!it) { it = this.make(p); it.at.copy(c).setY(c.y + it.k / 2); this.items.set(p.sku, it); } it.model = p; it.goal.copy(c).setY(c.y + it.k / 2 + 0.005);
    });
    this.items.forEach((it) => { if (m.parts.findIndex((p) => p.sku === it.sku) >= BAYS) it.goal.set(0, -9, 0); });
  }
  stand(x: number, z: number, roads: Parameters<Place['stand']>[2]) { this.place.stand(x, z, roads); }

  update(dt: number, still: boolean, cam: THREE.PerspectiveCamera, dist: number, holdAt: { x: number; y: number; d: number; k: number }) {
    const g = this.place.group; g.visible = dist < 5; const L = this.place.lamps, k = near(3.2, dt, still);
    this.lamp += (this.lampGoal - this.lamp) * near(4, dt, still); if (!g.visible) { this.open = this.openGoal; this.door = this.doorGoal; }
    // The lift: a slow start, then away. Never past its goal, so it can turn back at any moment.
    const speed = still ? 9 : 0.62; this.open += Math.max(-speed * dt * 1.6, Math.min(speed * dt, this.openGoal - this.open)); this.door += (this.doorGoal - this.door) * k; this.lit += (this.litGoal - this.lit) * near(2.4, dt, still);
    if (!g.visible) return;
    const e = ease(Math.min(1, this.open * 1.1)), u = L.u; this.roof.position.set(0, e * 9.5, -e * 3.2); this.roof.rotation.set(-e * 0.42, 0, e * 0.06); this.roof.visible = this.open < 0.985; u.uCut!.value = THREE.MathUtils.lerp(9, 1.9, ease(Math.max(0, Math.min(1, (this.open - 0.38) / 0.55))));
    this.shutter.scale.y = 1 - this.door * 0.93; this.shutter.position.y = this.door * 3.35 * 0.93;
    let sum = 0; const bay = u.uBay!.value as Float32Array, busy = this.held ? 0.28 : 1; for (let i = 0; i < BAYS; i++) { this.bay[i]! += (this.bayGoal[i]! - this.bay[i]!) * near(5, dt, still); const wake = THREE.MathUtils.clamp(this.lit * 2.1 - i / BAYS, 0, 1); bay[i] = this.bay[i]! * wake * busy; sum += bay[i]!; }
    L.set(0, 0, 2.4, -1.7, 7.5, 0.13 * sum); L.set(1, 0, 4.75, 4.5, 11, 0, 1.15 * this.lamp * (1 - e * 0.55)); L.set(2, 0, 3.0, 3.6, 8, 0.05 * sum * this.door);
    // Hold a part in front of the camera, wherever the camera is.
    this.spin.y += this.spin.vy * dt; this.spin.x += this.spin.vx * dt; const drag = Math.exp(-2.6 * dt); this.spin.vx *= drag; this.spin.vy = this.held && !still ? this.spin.vy * drag + 0.32 * (1 - drag) : this.spin.vy * drag; this.spin.x = THREE.MathUtils.clamp(this.spin.x, -1.2, 1.2);
    const h = Math.tan((cam.fov * Math.PI) / 360) * holdAt.d; this.hand.set(holdAt.x * h * cam.aspect, holdAt.y * h, -holdAt.d).applyMatrix4(cam.matrixWorld); g.worldToLocal(this.hand);
    this.items.forEach((it) => {
      const held = it.sku === this.held, i = this.shelf.findIndex((p) => p?.sku === it.sku), goal = held ? this.hand : it.goal, m = near(held ? 6.5 : 5, dt, still); it.at.lerp(goal, m); it.root.position.copy(it.at);
      const s = it.root.scale.x + (it.size * (held ? 2.05 * holdAt.k * (holdAt.d / SCALE / 6) : 1) - it.root.scale.x) * m; it.root.scale.setScalar(s); it.root.rotation.y += ((held ? this.spin.y - this.place.turn * 0 : -0.35) - it.root.rotation.y) * (held ? near(14, dt, still) : m); it.root.rotation.x += ((held ? this.spin.x : 0) - it.root.rotation.x) * (held ? near(14, dt, still) : m);
      const b = i >= 0 ? bay[i]! : 0; it.u.shelf.value += ((held ? 1.05 : b * 1.25) - it.u.shelf.value) * m; it.u.touch.value += ((held ? 0.10 : this.hover === it.sku ? 0.55 : 0) - it.u.touch.value) * near(12, dt, still); it.u.show.value = 1; it.u.hush.value += ((this.held && !held ? 0.55 : 0) - it.u.hush.value) * m; it.root.visible = it.goal.y > -5;
    });
    this.place.world(0, 4.93, 4.52, this.lampAt);
  }
  get lampPoint() { return this.lampAt; }
  /** Which part is under a ray, in this place's own metres. */
  pick(o: THREE.Vector3, d: THREE.Vector3): string | null {
    const a = this.place.group.worldToLocal(o.clone()), b = this.place.group.worldToLocal(o.clone().add(d.clone().multiplyScalar(0.01))).sub(a); const t = (-2.6 - a.z) / b.z; if (!(t > 0)) return null; const x = a.x + b.x * t, y = a.y + b.y * t, c = Math.floor((x + 2.3) / BW), r = 3 - Math.floor((y - 0.18) / BH); return c < 0 || c > 3 || r < 0 || r > 3 ? null : this.shelf[r * 4 + c]?.sku ?? null;
  }
}
