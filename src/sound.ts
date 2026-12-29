/** Silent until asked. A little night air, and a relay click when lights change. All made here, no recordings. */
let ctx: AudioContext | null = null, out: GainNode | null = null, on = false;
const noise = (c: AudioContext, seconds: number) => { const b = c.createBuffer(1, c.sampleRate * seconds, c.sampleRate), d = b.getChannelData(0); let l = 0; for (let i = 0; i < d.length; i++) { l = l * 0.985 + (Math.random() * 2 - 1) * 0.015; d[i] = l * 9; } return b; };
export const setSound = (want: boolean) => {
  on = want; if (!want) { out?.gain.setTargetAtTime(0, ctx!.currentTime, 0.2); return; }
  if (!ctx) {
    ctx = new AudioContext(); out = ctx.createGain(); out.gain.value = 0; out.connect(ctx.destination);
    const air = ctx.createBufferSource(), low = ctx.createBiquadFilter(), g = ctx.createGain(); air.buffer = noise(ctx, 6); air.loop = true; low.type = 'lowpass'; low.frequency.value = 340; g.gain.value = 0.20; air.connect(low).connect(g).connect(out); air.start();
    for (const [f, v] of [[100, 0.012], [200, 0.005]] as const) { const o = ctx.createOscillator(), k = ctx.createGain(); o.frequency.value = f; k.gain.value = v; o.connect(k).connect(out); o.start(); } // mains hum of old lamps
    const cricket = () => { if (ctx && on) { const t = ctx.currentTime + 0.05; for (let i = 0; i < 3; i++) { const o = ctx.createOscillator(), k = ctx.createGain(), p = ctx.createStereoPanner(); o.frequency.value = 4100 + Math.random() * 260; p.pan.value = Math.random() * 1.6 - 0.8; k.gain.setValueAtTime(0, t + i * 0.07); k.gain.linearRampToValueAtTime(0.006, t + i * 0.07 + 0.012); k.gain.linearRampToValueAtTime(0, t + i * 0.07 + 0.045); o.connect(k).connect(p).connect(out!); o.start(t + i * 0.07); o.stop(t + i * 0.07 + 0.06); } } setTimeout(cricket, 1800 + Math.random() * 4200); }; cricket();
  }
  void ctx.resume(); out!.gain.setTargetAtTime(0.8, ctx.currentTime, 0.5);
};
export const click = (weight = 1) => { if (!ctx || !on) return; const t = ctx.currentTime, s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain(); s.buffer = noise(ctx, 0.05); f.type = 'bandpass'; f.frequency.value = 1500; f.Q.value = 1.4; g.gain.setValueAtTime(0.5 * weight, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.045); s.connect(f).connect(g).connect(out!); s.start(t); const o = ctx.createOscillator(), k = ctx.createGain(); o.frequency.setValueAtTime(130, t); o.frequency.exponentialRampToValueAtTime(62, t + 0.07); k.gain.setValueAtTime(0.16 * weight, t); k.gain.exponentialRampToValueAtTime(0.001, t + 0.11); o.connect(k).connect(out!); o.start(t); o.stop(t + 0.12); };
