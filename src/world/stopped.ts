/** The truck on Tumkur Road. Two hazard lights in the dark, and later one speck on the map that never stops blinking. */
import * as THREE from 'three';
import { roadNear, type Road } from '@first-light/core';
import { Place, SCALE } from './place';
import { dress, tarmac, type Flares } from './solid';

export class Stopped {
  readonly place: Place; x = 0; z = 0; private road: THREE.Mesh<THREE.BufferGeometry, THREE.RawShaderMaterial>; private v = new THREE.Vector3(); /** 0 to 1: how much the hazards show on the city map. */ speck = 0; speckGoal = 1; dawn = 0;
  constructor(shared: Record<string, THREE.IUniform>, readonly flares: Flares) { this.place = new Place(shared); this.road = tarmac(190, 13.5, this.place.lamps); this.road.position.set(0, -0.02, 0); this.place.group.add(this.road); }
  build(vehicles: THREE.Object3D, roads: Road[], from: { x: number; z: number }) {
    const near = roadNear(roads, from.x, from.z, 0) ?? { x: from.x, z: from.z, dx: 1, dz: 0 }; let { dx, dz } = near; if (dx < 0) { dx = -dx; dz = -dz; } // heading into the city
    this.x = near.x; this.z = near.z; this.place.at(near.x, near.z, Math.atan2(-dz, dx)); const g = new THREE.Group(); vehicles.children.filter((c) => /^truck/.test(c.name)).forEach((c) => g.add(c.clone(true)));
    dress(g, this.place.lamps); g.rotation.y = -Math.PI / 2; g.position.set(0, 0, -4.3); this.place.group.add(g); // keeps left, as India does
    const t = vehicles.getObjectByName('triangle')!.clone(true); dress(t, this.place.lamps); t.rotation.y = -Math.PI / 2; t.position.set(-9.6, 0, -4.1); this.place.group.add(t);
  }
  update(dt: number, time: number, still: boolean, dist: number, distHere: number) {
    const beat = time % 1.15, on = still ? 0.8 : beat < 0.5 ? Math.min(1, beat * 14) : Math.max(0, 1 - (beat - 0.5) * 9); this.speck += (this.speckGoal - this.speck) * (still ? 1 : 1 - Math.exp(-3 * dt)); this.place.group.visible = distHere < 3; const L = this.place.lamps, u = L.u;
    u.uPlain!.value = 0.10 + this.dawn * 0.65; L.set(0, -4.75, 1.0, -5.4, 7.5, 0.95 * on); L.set(1, -4.75, 1.0, -3.2, 7.5, 0.95 * on); L.set(2, 4.6, 1.1, -5.4, 6, 0.6 * on); L.set(3, 4.6, 1.1, -3.2, 6, 0.6 * on);
    const near = this.place.group.visible && dist < 0.6 ? 1 : 0; [[-4.36, 0.97, -5.36], [-4.36, 0.97, -3.24], [4.33, 1.12, -5.43], [4.33, 1.12, -3.17]].forEach((p, i) => { this.place.world(p[0]!, p[1]!, p[2]!, this.v); this.flares.set(i, this.v, 1.25 * on * near, 0, 0.0125, 0.003); });
    // From high up the blinker settles into one more steady city light.
    const high = THREE.MathUtils.smoothstep(dist, 5, 20); this.v.set(this.x, 0.03, this.z); this.flares.set(4, this.v, (1 - near) * THREE.MathUtils.lerp(0.10 + 1.7 * on, 0.9, high) * this.speck, 0, 0.06 + SCALE);
  }
}
