/** One thin green beam per candidate site. Its height is the site's score, so changing a weight re-orders them live. */
import * as THREE from 'three';
import type { Model, SiteModel } from '@first-light/core';

export const beamHeight = (score: number) => 0.6 + score * 0.27;
interface Beam { site: SiteModel; mesh: THREE.Mesh<THREE.BufferGeometry, THREE.RawShaderMaterial>; h: number; on: number; lead: number; gone: boolean }
const GEO = new THREE.PlaneGeometry(1, 1, 1, 24).translate(0, 0.5, 0);

export class Beams {
  readonly group = new THREE.Group(); readonly all = new Map<string, Beam>(); visible = 0;
  private make(site: SiteModel): Beam {
    const mat = new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, side: THREE.DoubleSide,
      uniforms: { uBase: { value: new THREE.Vector3() }, uH: { value: 0 }, uW: { value: 0.055 }, uOn: { value: 0 }, uLead: { value: 0 } },
      vertexShader: /* glsl */ `precision highp float; in vec3 position; uniform mat4 viewMatrix, projectionMatrix; uniform vec3 uBase; uniform float uH, uW; out vec2 vP; void main(){ vec4 v = viewMatrix * vec4(uBase + vec3(0., position.y * uH, 0.), 1.); v.x += position.x * uW * -v.z; vP = vec2(position.x * 2., position.y); gl_Position = projectionMatrix * v; }`,
      fragmentShader: /* glsl */ `precision highp float; in vec2 vP; out vec4 o; uniform float uOn, uLead; void main(){ float a = abs(vP.x), y = vP.y, tip = 1. - y;
        float core = exp(-a * a * mix(5200., 2600., uLead)) * (.35 + .65 * y), halo = exp(-a * a * 60.) * .06 * uLead * (.3 + .7 * y); float fade = smoothstep(0., .02, y) * smoothstep(0., .045, tip); float bead = exp(-(a * a * 1400. + pow(tip * 34. - 1.6, 2.))) * 1.1;
        o = vec4(0., ((core + halo) * fade * mix(.55, 1.25, uLead) + bead * mix(.6, 1.4, uLead)) * uOn, 0., 1.); }` });
    const mesh = new THREE.Mesh(GEO, mat); mesh.frustumCulled = false; mesh.renderOrder = 8; this.group.add(mesh); return { site, mesh, h: 0, on: 0, lead: 0, gone: false };
  }
  set(model: Model) {
    const ids = new Set(model.sites.map((s) => s.id)); this.all.forEach((b, id) => { b.gone = !ids.has(id); });
    for (const s of model.sites) { const b = this.all.get(s.id) ?? this.make(s); b.site = s; b.gone = false; this.all.set(s.id, b); }
    this.leadId = model.chosen?.id ?? null;
  }
  private leadId: string | null = null;
  update(dt: number, still: boolean) {
    const k = still ? 1 : 1 - Math.exp(-5 * dt);
    this.all.forEach((b, id) => {
      const show = b.gone ? 0 : this.visible; b.h += ((b.gone ? 0 : beamHeight(b.site.score)) - b.h) * k; b.on += (show - b.on) * k; b.lead += ((id === this.leadId ? 1 : 0) - b.lead) * k;
      const u = b.mesh.material.uniforms; u.uBase!.value.set(b.site.x, 0.02, b.site.z); u.uH!.value = b.h * Math.min(1, b.on * 1.2); u.uOn!.value = b.on; u.uLead!.value = b.lead; b.mesh.visible = b.on > 0.004;
      if (b.gone && b.on < 0.01) { this.group.remove(b.mesh); b.mesh.material.dispose(); this.all.delete(id); }
    });
  }
  top(id: string) { const b = this.all.get(id); return b ? new THREE.Vector3(b.site.x, 0.02 + b.h * Math.min(1, b.on * 1.2), b.site.z) : null; }
}
