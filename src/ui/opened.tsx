import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ASSUMPTIONS, explain } from '@first-light/core';
import { useUi } from './bits';

/** The workings behind one number, next to the number itself. */
export const Opened = () => {
  const { opened, app, close, open, openPanel, phone } = useUi(), box = useRef<HTMLDivElement>(null), [at, setAt] = useState<{ left: number; top: number } | null>(null), x = opened ? explain(opened.ref, app.model) : null;
  useLayoutEffect(() => {
    if (!opened || !box.current || phone) { setAt(null); return; } const place = () => { const b = box.current!, a = opened.el.isConnected ? opened.el.getBoundingClientRect() : null, W = innerWidth, H = innerHeight, w = b.offsetWidth, h = b.offsetHeight; if (!a) return; let left = Math.min(W - w - 20, Math.max(20, a.left - 24)), top = a.bottom + 14; if (top + h > H - 20) top = a.top - h - 14; if (top < 16) { top = Math.max(16, Math.min(H - h - 20, a.top - h / 2)); left = a.right + 24 + w < W ? a.right + 24 : Math.max(20, a.left - w - 24); } setAt({ left, top }); };
    place(); addEventListener('resize', place); return () => removeEventListener('resize', place);
  }, [opened, phone, x?.result]);
  useEffect(() => { box.current?.focus({ preventScroll: true }); }, [opened?.ref]);
  if (!opened || !x) return null; const real = (id?: string) => id && ASSUMPTIONS.some((a) => a.id === id);
  return (
    <div ref={box} className="opened" role="dialog" aria-label={x.title} tabIndex={-1} style={phone ? undefined : { left: at?.left ?? -999, top: at?.top ?? 0, visibility: at ? 'visible' : 'hidden' }} onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); const back = opened.el; close(); back.focus?.(); } }}>
      <p className="opened-title">{x.title}</p><p className="opened-result">{x.result}</p><p className="opened-formula">= {x.formula}</p>{x.working && <p className="opened-working">{x.working}</p>}
      <dl>{x.inputs.map((i) => <div key={i.label}><dt>{i.label}</dt><dd>{i.ref ? <button type="button" className="n" onClick={() => open(i.ref!, opened.el)}>{i.value}</button> : real(i.assumption) ? <button type="button" className="n" title="Change this" onClick={() => { close(); openPanel('assumed', i.assumption); }}>{i.value}</button> : i.value}</dd></div>)}</dl>
      {x.note && <p className="opened-note">{x.note}</p>}<p className="opened-foot">{x.demo ? (app.origin.demand === 'yours' ? 'Uses your data.' : 'Uses demo data.') : 'Uses our assumptions.'}<button type="button" className="do" onClick={() => { const b = opened.el; close(); b.focus?.(); }}>Close</button></p>
    </div>
  );
};
