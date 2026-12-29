/** One camera. Every move can be redirected at any moment, because it only ever chases a goal. */
import * as THREE from 'three';

/** az 0 looks north. el is the angle above the ground. shift slides the picture sideways or up, as a share of the screen. */
export interface Pose { x: number; y: number; z: number; dist: number; az: number; el: number; fov: number; shiftX: number; shiftY: number }
const KEYS = ['x', 'y', 'z', 'dist', 'az', 'el', 'fov', 'shiftX', 'shiftY'] as const;
type Key = (typeof KEYS)[number];

export class Rig {
  readonly camera = new THREE.PerspectiveCamera(34, 1, 0.1, 500);
  private goal: Record<Key, number>; private mid: Record<Key, number>; now: Record<Key, number>;
  /** What the person has added by dragging and zooming. */
  user = { az: 0, el: 0, zoom: 0, x: 0, z: 0 };
  private userNow = { az: 0, el: 0, zoom: 0, x: 0, z: 0 };
  private lift = 0; pace = 1.7; private paceNow = 1.7;
  limits = { minEl: 0.12, maxEl: 1.5, minZoom: -1.6, maxZoom: 0.7, pan: 26, az: Infinity }; readonly target = { x: 0, z: 0 };
  constructor(p: Pose) { const c = this.code(p); this.goal = { ...c }; this.mid = { ...c }; this.now = { ...c }; }
  private code(p: Pose): Record<Key, number> { return { ...p, dist: Math.log(p.dist) }; }
  /** Fly to a pose. `pace` is roughly how briskly: 1 is slow, 3 is quick. */
  to(p: Pose, pace = 1.7, keepUser = false) {
    const g = this.code(p); // take the short way round
    g.az = this.mid.az + Math.atan2(Math.sin(g.az - this.mid.az), Math.cos(g.az - this.mid.az));
    this.goal = g; this.pace = pace; this.paceNow = Math.min(this.paceNow, pace);
    if (!keepUser) this.user = { az: 0, el: 0, zoom: 0, x: 0, z: 0 };
  }
  jump(p: Pose) { const c = this.code(p); this.goal = { ...c }; this.mid = { ...c }; this.now = { ...c }; this.lift = 0; this.user = { az: 0, el: 0, zoom: 0, x: 0, z: 0 }; this.userNow = { ...this.user }; }
  orbit(dx: number, dy: number) { this.user.az = THREE.MathUtils.clamp(this.user.az - dx, -this.limits.az, this.limits.az); this.user.el = THREE.MathUtils.clamp(this.user.el + dy, this.limits.minEl - this.goal.el, this.limits.maxEl - this.goal.el); }
  zoom(d: number) { this.user.zoom = THREE.MathUtils.clamp(this.user.zoom + d, this.limits.minZoom, this.limits.maxZoom); }
  pan(dx: number, dy: number) { // screen-aligned, along the ground
    const s = Math.exp(this.now.dist + this.userNow.zoom) * 0.9, a = this.now.az + this.userNow.az, c = Math.cos(a), n = Math.sin(a), L = this.limits.pan;
    this.user.x = THREE.MathUtils.clamp(this.user.x - (dx * c + dy * n) * s, -L, L); this.user.z = THREE.MathUtils.clamp(this.user.z - (-dx * n + dy * c) * s, -L, L);
  }
  /** Slide towards a point on the ground by a share of the way there. */
  towards(g: { x: number; z: number }, share: number) { const L = this.limits.pan; this.user.x = THREE.MathUtils.clamp(this.user.x + (g.x - this.goal.x - this.user.x) * share, -L, L); this.user.z = THREE.MathUtils.clamp(this.user.z + (g.z - this.goal.z - this.user.z) * share, -L, L); }
  get distance() { return Math.exp(this.now.dist + this.userNow.zoom) + this.lift; }
  /** 0 when still, 1 in full flight. */
  get travel() { return Math.min(1, (Math.abs(this.goal.dist - this.now.dist) + Math.hypot(this.goal.x - this.now.x, this.goal.z - this.now.z) / Math.exp(this.now.dist)) / 1.2); }

  /** How far from landing, turning included. Name tags wait for this to be small. */
  get landing() { return this.travel + Math.abs(this.goal.az - this.now.az) * 0.8 + Math.abs(this.goal.el - this.now.el) * 0.8; }

  update(dt: number, aspect: number, still: boolean) {
    this.paceNow += (this.pace - this.paceNow) * (1 - Math.exp(-3 * dt));
    const k = still ? 1 : 1 - Math.exp(-this.paceNow * 1.9 * dt);
    for (const i of KEYS) { this.mid[i] += (this.goal[i] - this.mid[i]) * k; this.now[i] += (this.mid[i] - this.now[i]) * k; }
    const u = still ? 1 : 1 - Math.exp(-9 * dt);
    for (const i of ['az', 'el', 'zoom', 'x', 'z'] as const) this.userNow[i] += (this.user[i] - this.userNow[i]) * u;
    const away = Math.hypot(this.goal.x - this.now.x, this.goal.z - this.now.z), low = Math.exp(this.now.dist);
    this.lift += (Math.max(0, away * 0.75 - low * 0.35) - this.lift) * k; // rise before crossing the city
    const n = this.now, d = this.distance, az = n.az + this.userNow.az, el = THREE.MathUtils.clamp(n.el + this.userNow.el, 0.02, 1.553);
    const tx = n.x + this.userNow.x, tz = n.z + this.userNow.z, cam = this.camera; this.target.x = tx; this.target.z = tz;
    cam.position.set(tx + d * Math.sin(az) * Math.cos(el), n.y + d * Math.sin(el), tz + d * Math.cos(az) * Math.cos(el));
    cam.lookAt(tx, n.y, tz); cam.fov = n.fov; cam.aspect = aspect; cam.near = Math.max(0.0008, d * 0.03); cam.far = d * 6 + 160; cam.updateProjectionMatrix();
    cam.projectionMatrix.elements[8] = -n.shiftX * 2; cam.projectionMatrix.elements[9] = -n.shiftY * 2; cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert(); cam.updateMatrixWorld();
  }
}
