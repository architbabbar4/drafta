/** A small place standing in the real city: its own ground, its own lamps, measured in metres. */
import * as THREE from 'three';
import { roadNear, type Road } from '@first-light/core';
import { Lamps } from './solid';
import type { Pose } from './rig';

/** Everything you can walk up to is drawn six times life size, so it reads next to the city's simplified blocks. */
export const SCALE = 0.006;
const V = new THREE.Vector3();

export class Place {
  readonly group = new THREE.Group(); readonly lamps: Lamps; turn = 0;
  constructor(shared: Record<string, THREE.IUniform>) { this.lamps = new Lamps(shared); this.group.scale.setScalar(SCALE); this.group.visible = false; }
  /** Stand it at a point on the map, facing the viewer, lined up with the nearest real road. */
  stand(x: number, z: number, roads: Road[]) {
    const r = roadNear(roads, x, z); let dx = 1, dz = 0; if (r && r.d < 4) { dx = r.dx; dz = r.dz; } if (dx < 0) { dx = -dx; dz = -dz; }
    this.turn = Math.atan2(-dz, dx); this.at(x, z, this.turn);
  }
  at(x: number, z: number, turn: number) { this.turn = turn; this.group.position.set(x, 0.0012, z); this.group.rotation.y = turn; this.lamps.place(this.group); }
  /** Clear a rectangle of the real map for this place. Metres in, kilometres out. */
  fence(yard: THREE.Vector4[], slot: number, left: number, right: number, back: number, front: number) { const p = this.group.position; yard[slot * 2]!.set(p.x, p.z, Math.cos(this.turn), Math.sin(this.turn)); yard[slot * 2 + 1]!.set(left * SCALE, right * SCALE, back * SCALE, front * SCALE); }
  /** Metres here to kilometres on the map. */
  world(x: number, y: number, z: number, out = new THREE.Vector3()) { return out.set(x, y, z).applyMatrix4(this.group.matrixWorld); }
  pose(x: number, y: number, z: number, dist: number, az: number, el: number, fov: number, shiftX = 0, shiftY = 0): Pose { this.world(x, y, z, V); return { x: V.x, y: V.y, z: V.z, dist: dist * SCALE, az: this.turn + az, el, fov, shiftX, shiftY }; }
}
