/** The one continuous world. The words tell it what matters; it decides how to move there. It never cuts. */
import * as THREE from 'three';
import { EARLY_WARNINGS, fromMap, readRoads, StreetPoints, toMap, type AppState, type LatLng, type Road } from '@first-light/core';
import cityUrl from '../../core/assets/bengaluru.glb?url';
import roadsUrl from '../../core/assets/roads.bin?url';
import partsUrl from '../../core/assets/parts.glb?url';
import vehiclesUrl from '../../core/assets/vehicles.glb?url';
import storeUrl from '../../assets/store.glb?url';
import { Inks } from './inks'; import { Rig, type Pose } from './rig'; import { Lights, type LightView } from './lights'; import { City, again, loader } from './city'; import { Beams } from './beams'; import { Labels } from './labels';
import { Flares } from './solid'; import { Shop } from './shop'; import { curve, Queue } from './queue'; import { Stopped } from './stopped'; import { warningsLayer } from './warnings'; import { SCALE } from './place';

export type SceneId = 'opening' | 'where' | 'parts' | 'demand' | 'orders' | 'call' | 'yours';
export const SCENES: SceneId[] = ['opening', 'where', 'parts', 'demand', 'orders', 'call', 'yours'];
export interface Hit { area: string | null; site: string | null; part: string | null; order: string | null; truck: boolean; at: LatLng | null; tap: boolean; x: number; y: number }
type Spot = { x: number; z: number };
/** Screens where the words go under the city instead of beside it. The stylesheet uses the same rule. */
export const TALL = '(max-aspect-ratio: 17/20), (max-width: 899px) and (min-height: 521px)', tall = (w: number, h: number) => w / h <= 0.85 || (w < 900 && h > 520);

export class World {
  readonly renderer: THREE.WebGLRenderer; readonly scene = new THREE.Scene(); readonly rig: Rig; readonly labels = new Labels(); readonly beams = new Beams(); readonly flares = new Flares(48);
  lights!: Lights; city!: City; shop!: Shop; queue!: Queue; stopped!: Stopped; private warn = warningsLayer(EARLY_WARNINGS); warnOn = false;
  private inks: Inks; private timer = new THREE.Timer(); time = 0; still = false; ready = false; indoors = false; private roads: Road[] = [];
  current: SceneId = 'opening'; act = 0; private app: AppState | null = null; private view: LightView = { power: 0, hour: null, sku: null, lifted: false }; private lifted = 0; private reachFront = 0; private reachId = ''; reachGoal = 0; private green = 0; greenGoal = 0; /** In The call the store's light grows until it's the one you see. */ private alone = 0; private flight: Pose[] = []; private pace = 1.7; private dim = 1; dimGoal = 1; private black = 1;
  /** Room the words need, as a share of the screen, so the map can step aside. */ aside = 0;
  W = 1; H = 1; private dpr = 1; private slow = 0; private frames = 0; fps = 60; held = { x: 0, y: 0.06, d: 0.036, k: 1 };
  onPick: (hit: Hit) => void = () => {}; onNudge: (dir: 1 | -1) => void = () => {}; /** Share of the city that is switched on, for the headline. */ onGlow: (v: number) => void = () => {}; private glowSent = -1; private wide: [number, number] = [0, 0];

  constructor(readonly canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, powerPreference: 'high-performance', stencil: false }); this.renderer.outputColorSpace = THREE.LinearSRGBColorSpace; this.renderer.autoClear = false;
    this.rig = new Rig({ x: 0, y: 0, z: 0, dist: 80, az: 0, el: 0.7, fov: 34, shiftX: 0, shiftY: 0 }); this.dpr = Math.min(window.devicePixelRatio || 1, 2); this.inks = new Inks(this.renderer, 4); this.scene.add(this.beams.group, this.flares.points, this.warn); this.resize(); new ResizeObserver(() => this.resize()).observe(canvas.parentElement ?? canvas); this.listen();
  }
  /** First the truck and the dark, so the story can start. Then the city. Then the store and its parts. */
  async load(onStory: () => void, onCity: () => void) {
    const gltf = loader(), roadsFile = again(() => fetch(roadsUrl).then((r) => { if (!r.ok) throw new Error(`roads ${r.status}`); return r.arrayBuffer(); })), vehiclesFile = again(() => gltf.loadAsync(vehiclesUrl)), inside = Promise.all([again(() => gltf.loadAsync(storeUrl)), again(() => gltf.loadAsync(partsUrl))]); vehiclesFile.catch(() => {}); inside.catch(() => {}); // the first failure is the one we report
    this.roads = readRoads(await roadsFile); this.lights = new Lights(new StreetPoints(this.roads)); this.city = new City(this.lights); this.scene.add(this.city.group, this.lights.points); const u = this.city.u;
    const vehicles = (await vehiclesFile).scene; vehicles.updateMatrixWorld(true); this.stopped = new Stopped(u, this.flares); this.stopped.build(vehicles, this.roads, toMap({ lat: 13.0445, lng: 77.4985 })); this.shop = new Shop(u, this.flares); this.queue = new Queue(this.shop.place, this.flares); this.queue.build(vehicles); this.scene.add(this.stopped.place.group, this.shop.place.group);
    this.ready = true; if (this.app) { this.beams.set(this.app.model); this.setApp(this.app, null); } this.go(this.current, 1.7, true); this.renderer.setAnimationLoop(() => this.frame()); onStory();
    await this.city.load(cityUrl); onCity(); const [store, parts] = await inside; this.shop.build(store.scene, parts.scene); this.indoors = true; if (this.app) this.shop.show(this.app.model); await this.warm();
  }
  /** Get the store and the queue ready in the background, so the first visit doesn't stutter. */
  private async warm() {
    const cam = this.rig.camera.clone(); await this.renderer.compileAsync(this.scene, cam); const g = this.shop.place.group, q = this.queue.group, was = [g.visible, q.visible], c = g.position, t = new THREE.WebGLRenderTarget(8, 8);
    cam.position.set(c.x, 0.9, c.z + 0.5); cam.near = 0.001; cam.far = 50; cam.fov = 80; cam.lookAt(c.x, 0, c.z); cam.updateProjectionMatrix(); cam.updateMatrixWorld(); g.visible = q.visible = true; this.renderer.setRenderTarget(t); this.renderer.render(this.scene, cam); this.renderer.setRenderTarget(null); g.visible = was[0]!; q.visible = was[1]!; t.dispose();
  }
  get portrait() { return tall(this.W, this.H); }

  pose(s: SceneId): Pose {
    const a = this.W / this.H, p = this.portrait, wide = Math.min(1, Math.max(0, (a - 1.3) / 0.7)), c = this.app?.model.chosen, k = this.aside;
    const city: Pose = p ? { x: 0.5, y: 0, z: 0.5, dist: 122, az: 0, el: 0.98, fov: 34, shiftX: 0, shiftY: 0.24 } : { x: 1, y: 0, z: -0.5, dist: 83 - wide * 5, az: -0.2, el: 0.58, fov: 34, shiftX: 0.205 - k * 0.2, shiftY: 0.125 };
    const at = this.shop?.place, side = p ? 0 : 0.212 - k * 0.2, up = p ? 0.25 : 0.055;
    switch (s) {
      case 'opening': {
        const t = this.stopped; if (!t) return city; if (this.act === 0) return t.place.pose(-3.2, 2.2, -4.3, p ? 25 : 17, -Math.PI / 2 - 0.62, 0.085, 34, p ? 0 : 0.18, p ? 0.17 : -0.02);
        if (this.act === 1) return { x: t.x, y: 0, z: t.z, dist: p ? 5 : 3.2, az: -0.5, el: 1.5, fov: 34, shiftX: p ? 0 : 0.12, shiftY: p ? 0.12 : 0.02 };
        return p ? { ...city, dist: 136 } : { ...city, dist: 90, el: 0.72, az: -0.08, shiftY: 0.06 };
      }
      case 'parts': return at ? at.pose(0, 2.42, -2.7, p ? 9.35 / a : Math.max(15.4 / a, 10.4), p ? 0 : -0.10, p ? 0.10 : 0.13, 34, side, up) : city;
      case 'demand': return p ? { ...city, dist: 128, el: 1.02 } : { ...city, az: 0.1, el: 0.72, dist: 90 - wide * 5, shiftY: 0.13 };
      case 'orders': { if (!at) return city; const m = curve(14 + this.along); return p ? at.pose(m.x, 0.3, m.z, 74, -1.45, 0.9, 34, -0.13, 0.312) : at.pose(m.x, 0.3, m.z, 56 * Math.max(1, 1.45 / a), -1.3, 0.85, 34, 0.08 - k * 0.12, 0.015); }
      case 'call': { const x = c?.x ?? 0, z = c?.z ?? 0; return p ? { ...city, x: x * 0.7, z: z * 0.7, dist: 96, el: 0.9, shiftY: 0.32 } : { x: x + 2.5, y: 0, z: z + 1.5, dist: 46, az: -0.34, el: 0.52, fov: 34, shiftX: 0.22 - k * 0.1, shiftY: 0.04 }; }
      case 'yours': return p ? { ...city, dist: 122, el: 1.12, shiftY: 0.26 } : { ...city, az: 0, el: 0.9, dist: 98 - wide * 5, shiftY: 0.115, x: 0.5, z: 0 };
      default: return city;
    }
  }
  /** Go to a scene. Works from anywhere, at any moment, including halfway through another move. */
  go(s: SceneId, pace = 1.7, jump = false) {
    const from = this.current; this.current = s; this.along = 0; if (!this.ready) return; const L = this.rig.limits, inside = s === 'parts' || s === 'orders'; Object.assign(L, inside ? { minEl: 0.05, maxEl: 0.95, minZoom: -0.7, maxZoom: 0.45, pan: 0.03, az: s === 'parts' ? 0.5 : 0.6 } : { minEl: 0.2, maxEl: 1.5, minZoom: -3.7, maxZoom: 0.45, pan: 30, az: Infinity });
    this.reachGoal = s === 'where' || s === 'demand' || s === 'call' ? 1 : 0; this.greenGoal = s === 'demand' || s === 'call' || inside ? 1 : 0; this.queue.goal = s === 'orders' ? 1 : 0; this.shop.held = null; this.shop.doorGoal = s === 'orders' ? 1 : 0; this.dimGoal = s === 'call' ? 0.62 : 1; this.stopped.speckGoal = s === 'yours' ? 0.35 : 1;
    const end = this.pose(s), path: Pose[] = []; if (!this.still && !jump) { if (inside && this.rig.distance > 1.5) path.push(this.shop.place.pose(0, 1, 2, this.portrait ? 80 : 46, 0.12, 0.92, 34, end.shiftX * 0.5, end.shiftY * 0.5)); else if (inside && (from === 'parts' || from === 'orders')) path.push(this.shop.place.pose(0, 2, 5, this.portrait ? 60 : 32, -0.3, 0.8, 34, end.shiftX, end.shiftY)); }
    path.push(end); this.pace = pace; this.flight = path; if (jump) { this.rig.jump(end); this.flight = []; } else this.rig.to(this.flight.shift()!, this.still ? 9 : pace);
  }
  setAct(n: number, pace: number) { this.act = n; if (this.current === 'opening' && this.ready) { this.flight = []; this.rig.to(this.pose('opening'), this.still ? 9 : pace); } }
  /** How far down the line the camera has walked, in metres, to keep a chosen order in view. */ private along = 0;
  follow(id: string | null) { const u = id ? this.queue.units.get(id) : null, end = this.portrait ? 20 : 34, next = u ? Math.max(0, u.goal - end) : 0; if (Math.abs(next - this.along) < 0.5) return; this.along = next; if (this.current === 'orders') this.rig.to(this.pose('orders'), 2, true); }
  /** Step aside for a panel, or come back. */
  makeRoom(share: number) { if (share === this.aside) return; this.aside = share; if (this.ready) this.rig.to(this.pose(this.current), 2.4, true); }
  recentre() { this.rig.to(this.pose(this.current), 2.2); }

  setApp(app: AppState, from: Spot | null) {
    const was = this.app?.model.chosen?.id, moved = was !== app.model.chosen?.id; this.app = app; this.beams.set(app.model); if (!this.ready) return; const c = app.model.chosen; if (c && (c.id !== this.reachId || this.shop.place.group.position.x !== c.x || this.shop.place.group.position.z !== c.z)) { this.reachId = c.id; this.reachFront = 0; this.shop.stand(c.x, c.z, this.roads); this.keepClear(); if (moved && was !== undefined && (this.current === 'parts' || this.current === 'orders' || this.current === 'call')) this.rig.to(this.pose(this.current), 1.6); }
    this.lights.show(app.data, app.model, this.view, from); this.queue.show(app.model); if (this.indoors) this.shop.show(app.model);
  }
  private keepClear() { const v = this.city.clear.value, p = new THREE.Vector3(), S = this.shop.place; const put = (i: number, x: number, z: number, r: number) => { S.world(x, 0, z, p); v[i]!.set(p.x, p.z, r * SCALE); }; put(0, 0, 1, 13); [2, 13, 25, 38, 52].forEach((s, i) => { const c = curve(s); put(i + 1, c.x, c.z, 10 + i * 0.6); }); v[6]!.set(this.stopped.x, this.stopped.z, 0.12); S.fence(this.city.yard.value, 0, -9, 92, -5, 15); this.stopped.place.fence(this.city.yard.value, 1, -92, 92, -7, 7); }
  setView(v: Partial<LightView>, from: Spot | null = null, speed?: number) { this.view = { ...this.view, ...v }; if (this.app && this.ready) this.lights.show(this.app.data, this.app.model, this.view, from, speed); }
  get power() { return this.view.power; }

  resize() {
    const box = (this.canvas.parentElement ?? this.canvas).getBoundingClientRect(), w = Math.max(2, Math.round(box.width)), h = Math.max(2, Math.round(box.height)); if (w === this.W && h === this.H) return;
    this.W = w; this.H = h; this.renderer.setPixelRatio(this.dpr); this.renderer.setSize(w, h, false); this.inks.resize(); this.held = tall(w, h) ? { x: 0, y: 0.05, d: 0.085, k: 0.72 } : { x: 0, y: 0.06, d: 0.036, k: 1 }; if (this.ready) this.rig.to(this.pose(this.current), 3, true);
  }
  private frame() {
    this.timer.update(); const raw = this.timer.getDelta(), dt = Math.min(raw, 0.05), still = this.still; this.time += dt; this.watchSpeed(raw); const ease = (k: number) => (still ? 1 : 1 - Math.exp(-k * dt));
    if (this.flight.length && this.rig.travel < 0.42) this.rig.to(this.flight.shift()!, this.pace);
    this.rig.update(dt, this.W / this.H, still); const cam = this.rig.camera, d = this.rig.distance, px = (this.H * this.dpr) / (2 * Math.tan((cam.fov * Math.PI) / 360)), now = this.rig.now, ux = this.rig.target.x, uz = this.rig.target.z;
    this.lifted += ((this.view.lifted ? 1 : 0) - this.lifted) * ease(3); this.lights.update(dt, this.time, still, this.lifted, px, this.dpr, d);
    this.lights.drawPools(this.renderer, ux, uz, d * 1.6); const u = this.city.u; u.uNearAmt!.value = 1 - THREE.MathUtils.smoothstep(d, 5, 14); u.uRise!.value = THREE.MathUtils.lerp(0.02, 1, THREE.MathUtils.smoothstep(d, 1.5, 8)); this.city.update(cam);
    const glow = this.view.power * Math.min(1, this.lights.lit / 3000); this.city.cityGlow.value += (glow - this.city.cityGlow.value) * ease(1.6);
    // The headline follows on every frame, eased in as well as out, so it grows like a breath and never in steps.
    this.wide[0] += (glow - this.wide[0]) * ease(2.6); this.wide[1] += (this.wide[0] - this.wide[1]) * ease(2.6); if (Math.abs(this.wide[1] - this.glowSent) > 0.0002) { this.glowSent = this.wide[1]; this.onGlow(this.glowSent); }
    this.beams.visible = this.current === 'where' ? 1 : this.current === 'yours' ? 0.8 * this.view.power : 0; this.beams.update(dt, still); const m = this.app?.model, r = this.city.reach, c = m?.chosen; if (c) { r.x.value.set(c.x, c.z); r.r.value += (m.reachKm - r.r.value) * ease(6); }
    this.reachFront = still ? 99 : this.reachGoal > 0 ? this.reachFront + dt * 4.2 : r.on.value < 0.05 ? 0 : this.reachFront; r.front.value = this.reachFront; r.on.value += (this.reachGoal * (this.view.power > 0 || this.current === 'where' ? 1 : 0.0) - r.on.value) * ease(4);
    const toShop = Math.hypot(cam.position.x - (c?.x ?? 0), cam.position.z - (c?.z ?? 0)) + cam.position.y; if (this.indoors && c) { this.shop.openGoal = this.current === 'parts' && d < 0.75 ? 1 : 0; this.shop.litGoal = this.current === 'parts' ? (this.shop.open > 0.3 || still ? 1 : 0.1) : this.current === 'orders' ? 0.8 : 0.12; this.shop.update(dt, still, cam, toShop, this.held); }
    this.green += ((c ? this.greenGoal : 0) - this.green) * ease(4); this.alone += ((this.current === 'call' ? 1 : 0) - this.alone) * ease(1.4); const inside = this.shop?.place.group.visible && toShop < 0.9, L = this.shop.lampPoint; if (c) { if (inside && this.indoors) this.flares.set(5, L, 0, 1.5 * this.shop.lamp * (1 - this.shop.open), 0.012, 0.002); else this.flares.set(5, L.set(c.x, 0.05, c.z), 0, (2.4 + this.alone) * this.green, 0.5 + 2.1 * this.alone); } else this.flares.set(5, L, 0, 0, 0);
    this.queue.update(dt, this.time, still); this.stopped.update(dt, this.time, still, d, Math.hypot(cam.position.x - this.stopped.x, cam.position.y, cam.position.z - this.stopped.z)); u.uAmbient!.value = this.current === 'opening' && this.act === 0 ? 0.35 : THREE.MathUtils.lerp(u.uAmbient!.value, 1, ease(1.2));
    const wu = this.warn.material as THREE.RawShaderMaterial; wu.uniforms.uOn!.value += ((this.warnOn ? 1 : 0) - wu.uniforms.uOn!.value) * ease(2.2); this.warn.visible = wu.uniforms.uOn!.value > 0.01; wu.uniforms.uTime!.value = still ? 0 : this.time; wu.uniforms.uDpr!.value = this.dpr; this.flares.update(px, this.dpr);
    this.dim += (this.dimGoal - this.dim) * ease(2); this.black += (0 - this.black) * (still ? 1 : 1 - Math.exp(-1.6 * dt)); this.inks.final.uniforms.uDim!.value = this.dim; this.inks.final.uniforms.uBlack!.value = this.black; void now;
    this.inks.render(this.scene, cam); this.labels.hush = !still && (this.flight.length > 0 || this.rig.landing > (this.labels.hush ? 0.16 : 0.30)); this.labels.update(cam, this.W, this.H, dt, still);
  }
  /** On a slow machine, draw fewer pixels before dropping frames. */
  private watchSpeed(dt: number) {
    if (dt > 0.25) return; this.fps += (1 / Math.max(dt, 0.001) - this.fps) * 0.04; if (++this.frames < 90) return; this.slow = dt > 1 / 42 ? this.slow + 1 : Math.max(0, this.slow - 0.5);
    if (this.slow > 45 && this.dpr > 0.85) { this.dpr = Math.max(0.8, this.dpr * 0.8); this.slow = 0; this.frames = 0; this.renderer.setPixelRatio(this.dpr); this.renderer.setSize(this.W, this.H, false); this.inks.resize(); }
  }
  private ray(cx: number, cy: number) { const b = this.canvas.getBoundingClientRect(), v = new THREE.Vector3(((cx - b.left) / b.width) * 2 - 1, -((cy - b.top) / b.height) * 2 + 1, 0.5).unproject(this.rig.camera), o = this.rig.camera.position; return { o, d: v.sub(o).normalize() }; }
  /** Where a screen point touches the ground. */
  ground(cx: number, cy: number): Spot | null { const { o, d } = this.ray(cx, cy); if (d.y >= -1e-6) return null; const t = -o.y / d.y; return { x: o.x + d.x * t, z: o.z + d.z * t }; }
  screen(p: THREE.Vector3) { const v = p.clone().project(this.rig.camera); return { x: (v.x * 0.5 + 0.5) * this.W, y: (-v.y * 0.5 + 0.5) * this.H, front: v.z < 1 }; }
  private nearest(cx: number, cy: number): Omit<Hit, 'at' | 'tap' | 'x' | 'y'> {
    const none = { area: null, site: null, part: null, order: null, truck: false }, b = this.canvas.getBoundingClientRect(), mx = cx - b.left, my = cy - b.top, m = this.app?.model; if (!m || !this.ready || this.current === 'opening') return none;
    if (this.current === 'parts') { const { o, d } = this.ray(cx, cy); return { ...none, part: this.indoors && this.shop.open > 0.6 ? this.shop.pick(o, d) : null }; }
    if (this.current === 'orders') { let id: string | null = null, best = 74; const v = new THREE.Vector3(); this.queue.units.forEach((u) => { const t = this.queue.top(u.id, v); if (!t) return; const a = this.screen(t), f = this.screen(this.queue.foot(u.id, v)!), d = Math.min(Math.hypot(a.x - mx, a.y - my), Math.hypot(f.x - mx, f.y - my), Math.hypot((a.x + f.x) / 2 - mx, (a.y + f.y) / 2 - my)); if (d < best) { best = d; id = u.id; } }); return { ...none, order: id }; }
    let area: string | null = null, site: string | null = null, best = this.portrait ? 42 : 52, bs = 20;
    if (this.beams.visible) for (const s of m.sites) { const t = this.beams.top(s.id); if (!t) continue; const a = this.screen(new THREE.Vector3(s.x, 0, s.z)), c = this.screen(t), L = Math.hypot(c.x - a.x, c.y - a.y) || 1, k = Math.max(0, Math.min(1, ((mx - a.x) * (c.x - a.x) + (my - a.y) * (c.y - a.y)) / (L * L))), d = Math.hypot(mx - a.x - (c.x - a.x) * k, my - a.y - (c.y - a.y) * k); if (d < bs && k > 0.12) { bs = d; site = s.id; } }
    if (!site) for (const a of m.areas) { const q = this.screen(new THREE.Vector3(a.x, 0, a.z)), d = Math.hypot(q.x - mx, q.y - my); if (q.front && d < best) { best = d; area = a.id; } } return { ...none, area, site };
  }
  zoom(d: number, cx?: number, cy?: number) { const g = cx !== undefined && cy !== undefined && this.current !== 'parts' && this.current !== 'orders' ? this.ground(cx, cy) : null, before = this.rig.user.zoom; this.rig.zoom(d); if (g) this.rig.towards(g, 1 - Math.exp(this.rig.user.zoom - before)); }
  private listen() {
    const c = this.canvas, down = new Map<number, Spot2>(); let moved = 0, pinch = 0, wheel = 0, wheelAt = 0;
    c.addEventListener('pointerdown', (e) => { c.setPointerCapture(e.pointerId); down.set(e.pointerId, { x: e.clientX, y: e.clientY }); if (down.size === 1) moved = 0; pinch = 0; });
    c.addEventListener('pointermove', (e) => {
      const p = down.get(e.pointerId); if (!p) { if (e.pointerType === 'mouse') this.onPick({ ...this.nearest(e.clientX, e.clientY), at: null, tap: false, x: e.clientX, y: e.clientY }); return; }
      const dx = e.clientX - p.x, dy = e.clientY - p.y; moved += Math.abs(dx) + Math.abs(dy); down.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (down.size === 2) { const [a, b] = [...down.values()] as [Spot2, Spot2], d = Math.hypot(a.x - b.x, a.y - b.y); if (pinch) this.zoom(Math.log(pinch / d), (a.x + b.x) / 2, (a.y + b.y) / 2); pinch = d; this.rig.pan(dx / this.H / 2, dy / this.H / 2); return; }
      if (moved < 5 || this.current === 'opening') return; if (this.shop?.held) { const s = this.shop.spin; s.vy = dx * 0.42; s.vx = dy * 0.36; return; } if (e.shiftKey || e.buttons === 2) this.rig.pan(dx / this.H, dy / this.H); else this.rig.orbit((dx / this.W) * 3.2, (dy / this.H) * 1.8);
    });
    const up = (e: PointerEvent) => { const had = down.delete(e.pointerId); if (had && down.size === 0 && moved < 6 && e.type === 'pointerup') { const g = this.ready ? this.ground(e.clientX, e.clientY) : null; this.onPick({ ...this.nearest(e.clientX, e.clientY), at: g ? fromMap(g.x, g.z) : null, tap: true, x: e.clientX, y: e.clientY }); } };
    c.addEventListener('pointerup', up); c.addEventListener('pointercancel', up); c.addEventListener('contextmenu', (e) => e.preventDefault());
    const stage = c.parentElement ?? c; let scrolled = 0;
    stage.addEventListener('wheel', (e) => {
      const el = e.target as HTMLElement; if (el.closest?.('[data-hold]')) return; const step = e.deltaMode ? e.deltaY * 30 : e.deltaY, now = performance.now();
      if (e.ctrlKey || e.metaKey) { e.preventDefault(); this.zoom(step * 0.01, e.clientX, e.clientY); return; }
      for (let q: HTMLElement | null = el; q && q !== stage; q = q.parentElement) if (q.scrollHeight > q.clientHeight + 2 && /auto|scroll/.test(getComputedStyle(q).overflowY) && (step > 0 ? q.scrollTop + q.clientHeight < q.scrollHeight - 1 : q.scrollTop > 0)) { scrolled = now; wheel = 0; return; }
      e.preventDefault(); if (now - scrolled < 320) { scrolled = now; return; } // reading to the end of a page shouldn't fling you to the next scene
      const quiet = now - wheelAt; if (quiet > 260) wheel = 0; wheelAt = now; wheel += step; if (Math.abs(wheel) > 70 && (quiet > 120 || Math.abs(wheel) > 420)) { this.onNudge(wheel > 0 ? 1 : -1); wheel = -Math.sign(wheel) * 260; }
    }, { passive: false });
  }
}
type Spot2 = { x: number; y: number };
