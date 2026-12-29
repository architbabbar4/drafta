import { createContext, useContext, useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent, type PointerEvent as RPointer, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import type * as THREE from 'three';
import { dataLabel, findFlips, type AppState, type Flip, type Store } from '@first-light/core';
import type { SceneId, World } from '../world/world';

export type Pick = { kind: 'area' | 'site' | 'part' | 'order'; id: string } | null;
export type Panel = 'assumed' | 'list' | 'about' | null;
export interface Ui {
  store: Store; app: AppState; world: World | null; wires: SVGSVGElement | null; phone: boolean; still: boolean;
  scene: SceneId; go: (s: SceneId) => void; /** How far the opening has got: 0 to 4. */ beat: number; setBeat: (n: number) => void; pick: Pick; setPick: (p: Pick) => void; hover: string | null; panel: Panel; openPanel: (p: Panel, focus?: string) => void; focus: string | null;
  opened: { ref: string; el: HTMLElement } | null; open: (ref: string, el: HTMLElement) => void; close: () => void;
  hour: number | null; setHour: (h: number | null) => void; sku: string | null; setSku: (s: string | null) => void; warnings: boolean; setWarnings: (on: boolean) => void; /** The part-by-part list in How much. */ parts: boolean; setParts: (on: boolean) => void;
  tool: 'store' | 'demand' | null; setTool: (t: 'store' | 'demand' | null) => void; dropUnits: number; setDropUnits: (n: number) => void; dark: boolean; setDark: (d: boolean) => void; notice: Notice | null; setNotice: (n: Notice | null) => void; fresh: string | null; setFresh: (id: string | null) => void; readFile: (f: File) => void;
}
export interface Notice { tone: 'good' | 'bad'; title: string; lines?: string[]; action?: { label: string; run: () => void } }
export const UiContext = createContext<Ui>(null!);
export const useUi = () => useContext(UiContext);

/** Digits that roll like an old counter. The whole number is read out once to screen readers. */
export const Roll = ({ children, delay = 0 }: { children: string; delay?: number }) => (
  <span className="roll"><span className="sr">{children}</span><span aria-hidden="true">{[...children].map((c, i) => (/\d/.test(c)
    ? <span className="d" key={children.length - i}><span className="ghost">{c}</span><span className="w" style={{ transform: `translateY(-${Number(c) * 10}%)`, transitionDelay: `${delay + (children.length - i) * 28}ms` }}>{'0123456789'.split('').map((n) => <span key={n}>{n}</span>)}</span></span>
    : <span key={`c${children.length - i}`}>{c}</span>))}</span></span>
);
/** Keeps a comma or full stop on the same line as the number before it. Safari would otherwise start a line with it. */
const GLUE = '\u2060';
/** A number you can open to see where it came from. */
export const N = ({ r, children, delay }: { r: string; children: string; delay?: number }) => {
  const { open, opened, close } = useUi(), on = opened?.ref === r;
  return <><button type="button" className="n" data-n={r} aria-haspopup="dialog" aria-expanded={on} title="How we got this number" onClick={(e) => { e.stopPropagation(); if (on) close(); else open(r, e.currentTarget); }}><Roll delay={delay}>{children}</Roll></button>{GLUE}</>;
};
/** A number that is a choice, not a result. It opens the panel where you can change it. */
export const Choice = ({ id, children }: { id: string; children: ReactNode }) => { const { openPanel } = useUi(); return <><button type="button" className="n" title="What we assumed. Change it here" onClick={() => openPanel('assumed', id)}>{children}</button>{GLUE}</>; };
export const Do = ({ children, on, run, className = '', ...rest }: { children: ReactNode; on?: boolean; run: () => void; className?: string; title?: string; 'aria-label'?: string }) => <button type="button" className={`do ${className}`} aria-pressed={on} onClick={run} {...rest}>{children}</button>;

/** The arrows on a handle. They say: this slides. The one that can go no further fades. */
export const Arrows = ({ min, max }: { min?: boolean; max?: boolean }) => <><b className={`arrow l${min ? ' end' : ''}`} /><b className={`arrow r${max ? ' end' : ''}`} /></>;
/** Tells the page a slider has been used, so it can stop hinting. */
export const slid = () => dispatchEvent(new Event('slid'));

export interface FaderProps { label: string; value: number; min: number; max: number; step: number; show: (v: number) => string; set: (v: number) => void; marks?: { at: number; say: string }[]; tall?: boolean; quiet?: boolean; delay?: number }
export const Fader = ({ label, value, min, max, step, show, set, marks = [], tall, quiet }: FaderProps) => {
  const track = useRef<HTMLDivElement>(null), id = useId(), [held, setHeld] = useState(false), live = useRef(value); live.current = value;
  const put = (v: number) => { const q = Math.min(max, Math.max(min, Number((Math.round((v - min) / step) * step + min).toFixed(6)))); if (q !== live.current) { live.current = q; set(q); } };
  const from = (e: RPointer) => { const b = track.current!.getBoundingClientRect(); put(min + (max - min) * Math.min(1, Math.max(0, tall ? 1 - (e.clientY - b.top) / b.height : (e.clientX - b.left) / b.width))); };
  const key = (e: KeyboardEvent) => { const big = Math.max(step, Math.round((max - min) / 10 / step) * step), by: Record<string, number> = { ArrowRight: step, ArrowUp: step, ArrowLeft: -step, ArrowDown: -step, PageUp: big, PageDown: -big }; if (e.key in by) put(live.current + by[e.key]!); else if (e.key === 'Home') put(min); else if (e.key === 'End') put(max); else return; slid(); e.preventDefault(); e.stopPropagation(); };
  const pc = ((value - min) / (max - min)) * 100, along = (v: number) => ({ [tall ? 'bottom' : 'left']: `${((v - min) / (max - min)) * 100}%` });
  return (
    <div className={`fader${tall ? ' tall' : ''}${held ? ' held' : ''}`}>
      {!quiet && <div className="fader-name"><span id={id}>{label}</span><b><Roll>{show(value)}</Roll></b></div>}
      <div className="track" ref={track} role="slider" tabIndex={0} aria-labelledby={quiet ? undefined : id} aria-label={quiet ? label : undefined} aria-orientation={tall ? 'vertical' : 'horizontal'} aria-valuemin={min} aria-valuemax={max} aria-valuenow={value} aria-valuetext={show(value)}
        onPointerDown={(e) => { if (e.button) return; e.currentTarget.setPointerCapture(e.pointerId); setHeld(true); slid(); from(e); }} onPointerMove={(e) => { if (held) from(e); }} onPointerUp={() => setHeld(false)} onPointerCancel={() => setHeld(false)} onKeyDown={key}>
        <i className="groove" /><i className="fill" style={tall ? { height: `${pc}%` } : { width: `${pc}%` }} />{marks.filter((m) => m.at >= min && m.at <= max).map((m) => <i className="notch" key={m.at + m.say} style={along(m.at)} title={m.say} />)}<i className="knob" style={along(value)}><Arrows min={value <= min} max={value >= max} /></i>
      </div>
    </div>
  );
};

/** What would change the winner. Worked out a moment after things settle, so dragging stays smooth. */
export const useFlips = (app: AppState): Flip[] => {
  const [f, set] = useState<Flip[]>([]); useEffect(() => { const t = setTimeout(() => set(findFlips(app.model, app.data.sites)), 130); return () => clearTimeout(t); }, [app.model, app.data.sites]); return f;
};

/** Always on screen: whose data this is, whose work this is, and whose map. */
export const Foot = () => { const { app } = useUi(), l = dataLabel(app); return <footer className="foot keep"><b>{l === 'Demo data' ? 'Demo data: the demand, prices and orders are made up' : l}</b><span>A concept for ZF by Archit Babbar. Not an official ZF product.</span><span>Map © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap contributors</a></span></footer>; };

/** Words tied to a place on the map. The world moves them every frame. */
export const Tag = ({ id, at, dx = 14, dy = -12, weight = 1, wire, fixed, level, gap, className = '', children }: { id: string; at: () => THREE.Vector3 | null; dx?: number; dy?: number; weight?: number; wire?: boolean; fixed?: boolean; level?: boolean; gap?: number; className?: string; children: ReactNode }) => {
  const { world, wires } = useUi(), el = useRef<HTMLDivElement>(null), line = useRef<SVGLineElement>(null), spot = useRef(at); spot.current = at;
  useLayoutEffect(() => { if (!world || !el.current) return; world.labels.register(id, { el: el.current, at: () => spot.current(), dx, dy, weight, line: line.current, fixed, level, minGap: gap }); return () => world.labels.register(id, null); }, [world, wires, id, dx, dy, weight, fixed, level, gap, wire]);
  return <><div ref={el} className={`tag ${className}`} style={{ visibility: 'hidden' }}>{children}</div>{wire && wires && createPortal(<line ref={line} className="wire" />, wires)}</>;
};
