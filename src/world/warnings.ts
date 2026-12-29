/** Simulated early warnings. Hollow white diamonds, never amber, because they are not demand. */
import * as THREE from 'three';
import { toMap } from '@first-light/core';
export const warningsLayer = (list: { lat: number; lng: number }[]) => {
  const p = new Float32Array(list.length * 3), s = new Float32Array(list.length); list.forEach((w, i) => { const m = toMap(w); p.set([m.x, 0.03, m.z], i * 3); s[i] = (i * 0.618) % 1; }); const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('aSeed', new THREE.BufferAttribute(s, 1));
  const m = new THREE.Points(g, new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, transparent: true, depthWrite: false, depthTest: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, uniforms: { uOn: { value: 0 }, uTime: { value: 0 }, uDpr: { value: 1 } },
    vertexShader: 'precision highp float; in vec3 position; in float aSeed; uniform mat4 modelViewMatrix, projectionMatrix; uniform float uOn, uTime, uDpr; out float v; void main(){ v = clamp(uOn * 2. - aSeed, 0., 1.) * (.72 + .28 * sin(uTime * 1.6 + aSeed * 40.)); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); gl_PointSize = v < .01 ? 0. : 11. * uDpr; }',
    fragmentShader: 'precision highp float; in float v; out vec4 o; void main(){ vec2 p = abs(gl_PointCoord * 2. - 1.); float d = p.x + p.y; float a = smoothstep(.98, .86, d) * smoothstep(.56, .70, d); o = vec4(0., 0., a * v * .95, 1.); }' })); m.frustumCulled = false; m.renderOrder = 7; m.visible = false; return m;
};
