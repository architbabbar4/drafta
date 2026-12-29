import { useRef } from 'react';
import { SCENES, type SceneId } from '../world/world';
import { useUi } from './bits';

export const STATION: Record<SceneId, string> = { opening: '5:20 am', where: 'Where', parts: 'Which parts', demand: 'How much', orders: 'Who first', call: 'The call', yours: 'Your data' };
const TICKS = 96;
/** An old tuning dial. The needle is where you are. On a phone the needle stays put and the stations slide. */
export const Dial = () => {
  const { scene, go, phone } = useUi(), bar = useRef<HTMLDivElement>(null), at = SCENES.indexOf(scene), drag = useRef(false), start = useRef(0);
  const pos = (i: number) => (i + 0.5) / SCENES.length, tune = (x: number) => { const b = bar.current!.getBoundingClientRect(), i = Math.min(SCENES.length - 1, Math.max(0, Math.floor(((x - b.left) / b.width) * SCENES.length))); if (SCENES[i] !== scene) go(SCENES[i]!); };
  return (
    <nav className="dial" aria-label="Scenes">
      <div className="dial-strip" ref={bar} style={phone ? { transform: `translateX(${(0.5 - pos(at)) * 100}%)` } : undefined}
        onPointerDown={(e) => { if (phone || e.button) return; drag.current = true; start.current = e.clientX; }} onPointerMove={(e) => { if (drag.current && Math.abs(e.clientX - start.current) > 6) { if (!e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.setPointerCapture(e.pointerId); tune(e.clientX); } }} onPointerUp={() => { drag.current = false; }} onPointerCancel={() => { drag.current = false; }}>
        <svg className="dial-ticks" viewBox={`0 0 ${TICKS} 10`} preserveAspectRatio="none" aria-hidden="true">{Array.from({ length: TICKS }, (_, i) => <line key={i} x1={i + 0.5} x2={i + 0.5} y1={i % 4 === 0 ? 2 : 5.5} y2={10} />)}</svg>
        <ol>{SCENES.map((s, i) => <li key={s}><button type="button" aria-current={s === scene ? 'step' : undefined} onClick={() => go(s)}><span className="sr">{i + 1}. </span>{STATION[s]}</button></li>)}</ol>
        {!phone && <i className="needle" style={{ left: `${pos(at) * 100}%` }} />}
      </div>
      {phone && <i className="needle fixed" />}
    </nav>
  );
};
