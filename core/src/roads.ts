/** Reads the packed OpenStreetMap roads and hands out points that sit on real streets. */
export interface Road { cls: 0 | 1 | 2 | 3; pts: Float32Array }

export const readRoads = (buf: ArrayBuffer): Road[] => {
  const v = new DataView(buf);
  if (v.getUint32(0, false) !== 0x464c5244) throw new Error('roads.bin is not the file we expected');
  let o = 8; const out: Road[] = [];
  for (let c = 0; c < v.getUint16(6, true); c++) {
    const n = v.getUint32(o, true); o += 8;
    const lens = Array.from({ length: n }, (_, i) => v.getUint16(o + i * 2, true)); o += n * 2; if (o % 4) o += 4 - (o % 4);
    for (const len of lens) { const pts = new Float32Array(len * 2); for (let i = 0; i < len * 2; i++) pts[i] = v.getInt16(o + i * 2, true) * 0.002; o += len * 4; out.push({ cls: c as Road['cls'], pts }); }
  }
  return out;
};

/** Small, fast, repeatable random numbers. */
export const seeded = (seed: number) => () => { seed |= 0; seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };

/** Points every `spacing` km along every road, in one-kilometre bins. */
export class StreetPoints {
  readonly x: Float32Array; readonly z: Float32Array; readonly cls: Uint8Array;
  private bins = new Map<number, number[]>();
  constructor(roads: Road[], spacing = 0.06, seed = 7) {
    const rnd = seeded(seed), X: number[] = [], Z: number[] = [], C: number[] = [];
    for (const { cls, pts } of roads) {
      let carry = rnd() * spacing;
      for (let i = 2; i < pts.length; i += 2) {
        const ax = pts[i - 2]!, az = pts[i - 1]!, dx = pts[i]! - ax, dz = pts[i + 1]! - az, L = Math.hypot(dx, dz);
        if (L < 1e-6) continue;
        const side = 0.008 + 0.010 * (3 - cls);
        for (; carry < L; carry += spacing * (0.7 + rnd() * 0.6)) { const s = rnd() < 0.5 ? side : -side; X.push(ax + (dx * carry) / L - (dz / L) * s); Z.push(az + (dz * carry) / L + (dx / L) * s); C.push(cls); }
        carry -= L;
      }
    }
    this.x = Float32Array.from(X); this.z = Float32Array.from(Z); this.cls = Uint8Array.from(C);
    for (let i = 0; i < X.length; i++) { const k = this.key(Math.floor(X[i]!), Math.floor(Z[i]!)); const b = this.bins.get(k); if (b) b.push(i); else this.bins.set(k, [i]); }
  }
  private key(x: number, z: number) { return (x + 512) * 2048 + (z + 512); }
  within(x: number, z: number, r: number): number[] {
    const out: number[] = [], r2 = r * r;
    for (let i = Math.floor(x - r); i <= Math.floor(x + r); i++) for (let j = Math.floor(z - r); j <= Math.floor(z + r); j++) for (const p of this.bins.get(this.key(i, j)) ?? []) if ((this.x[p]! - x) ** 2 + (this.z[p]! - z) ** 2 <= r2) out.push(p);
    return out;
  }
  /** The `n` best places near a point: close in, and further out along the bigger roads. */
  near(x: number, z: number, n: number, seed: number, taken?: Set<number>): { x: number; z: number; d: number }[] {
    const rnd = seeded(seed), pull = [0.40, 0.55, 0.80, 1.12]; let r = 3.2, found: number[] = [];
    do { r *= 1.45; found = this.within(x, z, r).filter((p) => !taken?.has(p)); } while (found.length < n * 3.4 && r < 16);
    const ranked = found.map((p) => { const d = Math.hypot(this.x[p]! - x, this.z[p]! - z); return { p, d, w: d * pull[this.cls[p]!]! * (0.3 + 1.5 * rnd()) }; }).sort((a, b) => a.w - b.w).slice(0, n);
    ranked.forEach((q) => taken?.add(q.p));
    const out = ranked.map(({ p, d }) => ({ x: this.x[p]!, z: this.z[p]!, d }));
    while (out.length < n) { const a = rnd() * 6.283, d = 0.15 + 1.6 * Math.sqrt(rnd()) * (1 + n / 1500); out.push({ x: x + Math.cos(a) * d, z: z + Math.sin(a) * d, d }); } // nowhere near a mapped road
    return out;
  }
}

/** The closest bit of mapped road to a point, and which way it runs. */
export const roadNear = (roads: Road[], x: number, z: number, only?: Road['cls']): { x: number; z: number; dx: number; dz: number; d: number; cls: Road['cls'] } | null => {
  let best: ReturnType<typeof roadNear> = null, bd = Infinity;
  for (const { cls, pts } of roads) {
    if (only !== undefined && cls !== only) continue;
    for (let i = 2; i < pts.length; i += 2) {
      const ax = pts[i - 2]!, az = pts[i - 1]!, ex = pts[i]! - ax, ez = pts[i + 1]! - az, L2 = ex * ex + ez * ez; if (L2 < 1e-9) continue;
      const t = Math.max(0, Math.min(1, ((x - ax) * ex + (z - az) * ez) / L2)), px = ax + ex * t, pz = az + ez * t, d = (px - x) ** 2 + (pz - z) ** 2;
      if (d < bd) { bd = d; const L = Math.sqrt(L2); best = { x: px, z: pz, dx: ex / L, dz: ez / L, d: Math.sqrt(d), cls }; }
    }
  }
  return best;
};
