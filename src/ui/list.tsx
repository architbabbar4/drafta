import { useEffect, useRef } from 'react';
import { list, mins, num, num1, orderProblem, percent } from '@first-light/core';
import { Letter } from './call';
import { Do, Foot, N, useUi } from './bits';
import { BUYER, cap, low, money, nameOf, what } from './say';

/** The same answers without the city, for small screens, old machines and screen readers. */
export const PlainList = ({ why }: { why?: string }) => {
  const { app, openPanel, world } = useUi(), m = app.model, box = useRef<HTMLDivElement>(null); useEffect(() => { box.current?.focus({ preventScroll: true }); }, []); const c = m.chosen;
  return (
    <div className="plain" role="dialog" aria-label="Plain list" tabIndex={-1} ref={box}><div className="plain-in">
      <header><h1>The same answers, as a list</h1>{why && <p>{why}</p>}<p className="row">{world && !why && <Do run={() => openPanel(null)}>Back to the city</Do>}<Do run={() => openPanel('assumed')}>What we assumed</Do></p></header>
      <section><h2>Where should it go?</h2>{m.sites.length ? <ol>{m.sites.map((x) => <li key={x.id}><h3>{x.name} <N r={`site.score:${x.id}`}>{num1(x.score)}</N></h3><p>{x.served.length ? <>Reaches <N r={`site.units:${x.id}`}>{num(x.units)}</N> parts a month in time, in {list(x.served.map((id) => nameOf(m, id)))}. About <N r={`site.orders:${x.id}`}>{num(x.orders)}</N> orders.</> : 'Reaches no business in time.'} {x.breakEven === null ? 'It can’t break even.' : <>Breaks even at <N r={`site.breakeven:${x.id}`}>{num(x.breakEven)}</N> orders and {x.contribution < 0 ? 'loses' : 'leaves'} <N r={`site.contribution:${x.id}`}>{money(Math.abs(x.contribution))}</N> a month.</>}</p></li>)}</ol> : <p>No sites yet.</p>}</section>
      <section><h2>Which parts should it stock?</h2><p>{c ? `Ranked for the ${c.name} store.` : ''}</p><ol>{m.parts.map((p) => <li key={p.sku}><h3>{p.name} <N r={`part.score:${p.sku}`}>{num(p.score)}</N></h3><p>Class <N r={`part.class:${p.sku}`}>{p.cls}</N>. <N r={`part.units:${p.sku}`}>{num(p.units)}</N> wanted a month, earning <N r={`part.profit:${p.sku}`}>{money(p.profit)}</N>. {p.stopsVehicle ? 'Stops the vehicle. ' : ''}{p.stocked ? <>Open with <N r={`part.open:${p.sku}`}>{num(p.openWith)}</N>, reorder at <N r={`part.reorder:${p.sku}`}>{num(p.reorderAt)}</N>.</> : 'Not on the opening shelf.'}</p></li>)}</ol></section>
      <section><h2>How much demand is there?</h2><p><N r="total.potential">{num(m.totals.potential)}</N> parts a month. <N r="total.confirmed">{num(m.totals.confirmed)}</N> ordered, and <N r="total.recovered">{num(m.totals.recovered)}</N> missed ones we’d win back. Every buyer is a business: a fleet, a workshop or a parts shop.</p><ol>{m.areas.map((a) => <li key={a.id}><h3>{a.name} <N r={`area.potential:${a.id}`}>{num(a.potential)}</N></h3><p>{a.reach && c && <><N r={`area.minutes:${a.id}`}>{mins(a.reach.minutes)}</N> from {c.name}, {a.reach.served ? 'in time' : 'too far'}. </>}Most wanted: {list(a.topParts.slice(0, 3).map((p) => low(p.name)))}. {cap(a.buyers.filter((b) => b.share > 0.005).map((b) => `${BUYER[b.buyer]} ${percent(b.share)}`).join(', '))}.</p></li>)}</ol></section>
      <section><h2>Which orders go first?</h2><ol>{m.orders.map((o) => <li key={o.id}><h3>{o.customer} <N r={`order.score:${o.id}`}>{num(o.score)}</N> <small>{o.bandName}</small></h3><p>{cap(what(o))}, needed in {num(o.requiredMinutes)} minutes. {o.ready ? 'Can leave now.' : orderProblem(o, m.now).join(' ')}{o.stuck ? ' The vehicle is stuck.' : ''}</p></li>)}</ol></section>
      <section><h2>The call</h2><Letter plain /></section>
    </div><Foot /></div>
  );
};
