/**
 * The scene is drawn in three inks, not in colours:
 *   red   = demand (heat)      green = the store and anything you can touch      blue = plain light on surfaces
 * One final step turns ink into the palette, so no other colour can ever reach the screen.
 */
import * as THREE from 'three';

export const PALETTE = { night: '#0D0A0B', ember: '#4A1F0E', sodium: '#D9661F', amber: '#FFB454', white: '#FFF3DC', mercury: '#9FE8D2', text: '#F6ECDD' } as const;

const FULL = /* glsl */ `out vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;
const lin = (hex: string) => { const c = new THREE.Color(hex); return new THREE.Vector3(c.r, c.g, c.b); };

export class Inks {
  private scene!: THREE.WebGLRenderTarget;
  private chain: THREE.WebGLRenderTarget[] = [];
  private quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
  private cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private stage = new THREE.Scene();
  private down: THREE.ShaderMaterial; private up: THREE.ShaderMaterial;
  readonly final: THREE.ShaderMaterial;
  private levels = 6;

  constructor(private renderer: THREE.WebGLRenderer, private samples: number) {
    this.stage.add(this.quad); this.quad.frustumCulled = false;
    const mat = (frag: string, uniforms: Record<string, THREE.IUniform>) => new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: FULL, fragmentShader: frag, uniforms, depthTest: false, depthWrite: false, toneMapped: false });
    this.down = mat(/* glsl */ `precision highp float; in vec2 vUv; out vec4 o; uniform sampler2D t; uniform vec2 px; uniform float first;
      vec3 s(vec2 d){ vec3 c = max(texture(t, vUv + d * px).rgb, 0.0); return first > .5 ? min(c, vec3(6.0)) : c; }
      void main(){ vec3 a = s(vec2(0.)) * .125; a += (s(vec2(-2,-2)) + s(vec2(2,-2)) + s(vec2(-2,2)) + s(vec2(2,2))) * .03125;
        a += (s(vec2(0,-2)) + s(vec2(0,2)) + s(vec2(-2,0)) + s(vec2(2,0))) * .0625; a += (s(vec2(-1,-1)) + s(vec2(1,-1)) + s(vec2(-1,1)) + s(vec2(1,1))) * .125; o = vec4(a, 1.0); }`,
      { t: { value: null }, px: { value: new THREE.Vector2() }, first: { value: 0 } });
    this.up = mat(/* glsl */ `precision highp float; in vec2 vUv; out vec4 o; uniform sampler2D t; uniform sampler2D base; uniform vec2 px; uniform float spread;
      void main(){ vec3 a = texture(t, vUv).rgb * 4.0; vec2 d = px;
        a += (texture(t, vUv + vec2(d.x,0.)).rgb + texture(t, vUv - vec2(d.x,0.)).rgb + texture(t, vUv + vec2(0.,d.y)).rgb + texture(t, vUv - vec2(0.,d.y)).rgb) * 2.0;
        a += texture(t, vUv + d).rgb + texture(t, vUv - d).rgb + texture(t, vUv + vec2(d.x,-d.y)).rgb + texture(t, vUv + vec2(-d.x,d.y)).rgb;
        o = vec4(texture(base, vUv).rgb + a / 16.0 * spread, 1.0); }`, { t: { value: null }, base: { value: null }, px: { value: new THREE.Vector2() }, spread: { value: 0.82 } });
    this.final = mat(/* glsl */ `precision highp float; in vec2 vUv; out vec4 o; uniform sampler2D t, glow; uniform float uGlow, uBlack, uSeed, uDim;
      uniform vec3 cNight, cEmber, cSodium, cAmber, cWhite, cMercury, cText;
      vec3 heat(float h){ // ember, sodium, amber, hot white, and only those
        vec3 c = cEmber * smoothstep(0.0, .16, h);
        c = mix(c, cSodium, smoothstep(.12, .5, h)); c = mix(c, cAmber, smoothstep(.45, 1.0, h)); return mix(c, cWhite, smoothstep(.95, 2.4, h)); }
      float hash(vec2 p){ vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
      vec3 toSrgb(vec3 c){ return mix(c * 12.92, 1.055 * pow(max(c, vec3(.0031308)), vec3(1.0 / 2.4)) - .055, step(.0031308, c)); }
      void main(){ vec3 ink = max(texture(t, vUv).rgb, 0.0) + texture(glow, vUv).rgb * uGlow; ink.r *= uDim;
        vec3 c = cNight + cText * (1.0 - exp(-ink.b)); c = 1.0 - (1.0 - c) * (1.0 - heat(ink.r)); c = 1.0 - (1.0 - c) * (1.0 - cMercury * (1.0 - exp(-ink.g * 1.25)));
        vec2 q = vUv - .5; c *= 1.0 - dot(q, q) * .55; c = mix(c, vec3(0.0), uBlack);
        vec3 s = toSrgb(c); float n = hash(gl_FragCoord.xy + uSeed) + hash(gl_FragCoord.yx + uSeed + 7.7) - 1.0; o = vec4(s + n * 1.6 / 255.0, 1.0); }`,
      { t: { value: null }, glow: { value: null }, uGlow: { value: 0.34 }, uBlack: { value: 0 }, uSeed: { value: 0 }, uDim: { value: 1 }, cNight: { value: lin(PALETTE.night) }, cEmber: { value: lin(PALETTE.ember) }, cSodium: { value: lin(PALETTE.sodium) }, cAmber: { value: lin(PALETTE.amber) }, cWhite: { value: lin(PALETTE.white) }, cMercury: { value: lin(PALETTE.mercury) }, cText: { value: lin(PALETTE.text) } });
    this.resize();
  }

  resize() {
    const s = this.renderer.getDrawingBufferSize(new THREE.Vector2()), o = { type: THREE.HalfFloatType, format: THREE.RGBAFormat, colorSpace: THREE.NoColorSpace, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter } as const;
    this.scene?.dispose(); this.chain.forEach((c) => c.dispose());
    this.scene = new THREE.WebGLRenderTarget(s.x, s.y, { ...o, samples: this.samples });
    this.chain = []; let w = s.x, h = s.y;
    for (let i = 0; i < this.levels; i++) { w = Math.max(2, w >> 1); h = Math.max(2, h >> 1); this.chain.push(new THREE.WebGLRenderTarget(w, h, { ...o, depthBuffer: false }), new THREE.WebGLRenderTarget(w, h, { ...o, depthBuffer: false })); }
  }
  private pass(m: THREE.ShaderMaterial, to: THREE.WebGLRenderTarget | null) { this.quad.material = m; this.renderer.setRenderTarget(to); this.renderer.render(this.stage, this.cam); }

  render(world: THREE.Scene, camera: THREE.Camera) {
    const r = this.renderer; r.setRenderTarget(this.scene); r.setClearColor(0x000000, 1); r.clear(); r.render(world, camera);
    let src = this.scene;
    for (let i = 0; i < this.levels; i++) { const to = this.chain[i * 2]!; this.down.uniforms.t!.value = src.texture; this.down.uniforms.px!.value.set(1 / src.width, 1 / src.height); this.down.uniforms.first!.value = i === 0 ? 1 : 0; this.pass(this.down, to); src = to; }
    for (let i = this.levels - 2; i >= 0; i--) { const to = this.chain[i * 2 + 1]!; this.up.uniforms.t!.value = src.texture; this.up.uniforms.base!.value = this.chain[i * 2]!.texture; this.up.uniforms.px!.value.set(1 / src.width, 1 / src.height); this.pass(this.up, to); src = to; }
    const u = this.final.uniforms; u.t!.value = this.scene.texture; u.glow!.value = src.texture; u.uSeed!.value = (u.uSeed!.value + 13.7) % 1000; this.pass(this.final, null);
  }
  dispose() { this.scene.dispose(); this.chain.forEach((c) => c.dispose()); this.down.dispose(); this.up.dispose(); this.final.dispose(); this.quad.geometry.dispose(); }
}
