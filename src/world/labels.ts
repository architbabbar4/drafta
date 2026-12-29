/** Words that belong to places. The engine moves them; React writes them. */
import * as THREE from 'three';

export interface LabelSpec { el: HTMLElement; at: () => THREE.Vector3 | null; /** Preferred direction from the point, in pixels. */ dx: number; dy: number; /** Bigger wins when two overlap. */ weight: number; /** Leader line drawn from the point to the words. */ line?: SVGLineElement | null; minGap?: number; /** Always goes exactly where asked. */ fixed?: boolean; /** Sits beside the point, level with it. */ level?: boolean }
interface Live extends LabelSpec { x: number; y: number; w: number; h: number; shown: number; seen: boolean }

export class Labels {
  private items = new Map<string, Live>(); private v = new THREE.Vector3(); private sized = 0;
  /** Screen rectangles that words must keep out of. */
  avoid: () => DOMRect[] = () => []; private keepOut: DOMRect[] = [];
  register(id: string, spec: LabelSpec | null) { if (!spec) { this.items.delete(id); return; } const old = this.items.get(id); this.items.set(id, { x: 0, y: 0, w: 0, h: 0, shown: 0, seen: false, ...(old?.el === spec.el ? old : {}), ...spec }); this.sized = 0; }
  /** Tags stay out of the way while the camera is flying, then come in where they belong. */ hush = false;
  update(cam: THREE.PerspectiveCamera, W: number, H: number, dt: number, still: boolean) {
    if (this.sized-- <= 0) { this.items.forEach((l) => { l.w = l.el.offsetWidth; l.h = l.el.offsetHeight; }); this.keepOut = this.avoid(); this.sized = 24; }
    const placed: { x: number; y: number; w: number; h: number }[] = this.keepOut.map((r) => ({ x: r.left - 6, y: r.top - 4, w: r.width + 12, h: r.height + 8 }));
    const list = [...this.items.values()].sort((a, b) => b.weight - a.weight), k = still ? 1 : 1 - Math.exp(-14 * dt);
    for (const l of list) {
      const p = this.hush ? null : l.at(); let ok = false, sx = 0, sy = 0, bx = 0, by = 0;
      if (p) {
        this.v.copy(p).project(cam); sx = (this.v.x * 0.5 + 0.5) * W; sy = (-this.v.y * 0.5 + 0.5) * H; ok = this.v.z < 1 && sx > -20 && sx < W + 20 && sy > 0 && sy < H;
        if (ok) { // try the preferred side, then the others
          const g = l.minGap ?? 10, tries = l.level ? [[l.dx, 0], [l.dx, 14], [l.dx, -14], [-l.dx, 0], [l.dx * 1.8, 0], [-l.dx, 16], [-l.dx, -16]] : [[l.dx, l.dy], [-l.dx, l.dy], [l.dx, -l.dy], [-l.dx, -l.dy], [l.dx * 1.9, l.dy * 1.9], [-l.dx * 1.9, l.dy * 1.9], [l.dx * 1.6, -l.dy * 2.4], [-l.dx * 1.6, -l.dy * 2.4]]; ok = false;
          for (const [dx, dy] of tries as [number, number][]) {
            bx = dx >= 0 ? sx + dx : sx + dx - l.w; by = sy + dy - (dy < 0 ? l.h : 0); if (Math.abs(dx) < 1) bx = sx - l.w / 2; if (l.fixed || l.level) by = sy + dy - l.h / 2;
            if (l.fixed) { ok = true; break; } if (bx < 6 || bx + l.w > W - 6 || by < 6 || by + l.h > H - 6) continue;
            if (!placed.some((q) => bx < q.x + q.w + g && bx + l.w + g > q.x && by < q.y + q.h + 3 && by + l.h + 3 > q.y)) { ok = true; break; }
          }
        }
      }
      if (ok) { if (!l.fixed) placed.push({ x: bx, y: by, w: l.w, h: l.h }); const snap = !l.seen || still; const q = snap || l.fixed ? 1 : k; l.x += (bx - l.x) * q; l.y += (by - l.y) * q; l.seen = true; }
      l.shown += ((ok ? 1 : 0) - l.shown) * k; if (l.shown < 0.02 && !ok) l.seen = false;
      l.el.style.transform = `translate3d(${l.x.toFixed(1)}px,${l.y.toFixed(1)}px,0)`; l.el.style.opacity = l.shown.toFixed(3); l.el.style.visibility = l.shown < 0.03 ? 'hidden' : 'visible';
      if (l.line) { const cx = Math.max(l.x, Math.min(sx, l.x + l.w)), cy = sy < l.y ? l.y : sy > l.y + l.h ? l.y + l.h : l.y + l.h / 2; l.line.setAttribute('x1', sx.toFixed(1)); l.line.setAttribute('y1', sy.toFixed(1)); l.line.setAttribute('x2', cx.toFixed(1)); l.line.setAttribute('y2', cy.toFixed(1)); l.line.style.opacity = (l.shown * 0.55).toFixed(3); }
    }
  }
}
