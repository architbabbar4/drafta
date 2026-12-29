import { Fragment, useEffect, useRef, useState, type KeyboardEvent, type PointerEvent as RPointer, type ReactNode } from 'react';
import { DAYS, DEFAULTS, list, mins, num, num1, orderProblem, percent, perOrder, PART_WEIGHT_KEYS, RECOVERY, rupees, spanName, spanSum, WEEK_SPAN, WEIGHT_KEYS, type AreaModel, type Buyer, type Model, type OrderModel, type PartModel, type Settings, type SiteModel } from '@first-light/core';
import { Arrows, Do, Fader, N, slid, useFlips, useUi } from './bits';

export const BUYER: Record<Buyer, string> = { fleet: 'fleets', workshop: 'workshops', retailer: 'parts shops' };
export const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
export const low = (s: string) => (/^[A-Z][a-z]/.test(s) ? s.charAt(0).toLowerCase() + s.slice(1) : s);
export const many = (s: string) => { const q = low(s); return /(s|sh|ch|x)$/.test(q) ? `${q}es` : `${q}s`; };
export const nth = (n: number) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] ?? 'th'}`;
const WORDS = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve']; export const word = (n: number) => WORDS[n] ?? num(n);
const SPOT = ['', 'first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth', 'ninth', 'tenth']; const nth2 = (n: number) => SPOT[n] ?? nth(n);
export const nameOf = (m: Model, id: string) => m.areas.find((a) => a.id === id)?.name ?? id;
export const within = (s: Settings) => (s.promise === 60 ? 'inside an hour' : `inside ${num(s.promise)} minutes`);
export const money = (n: number) => (Math.abs(n) >= 1e5 ? `${n < 0 ? '−' : ''}₹${(Math.abs(n) / 1e5).toFixed(1).replace(/\.0$/, '')} lakh` : rupees(n));

/** How lit the city is, 0 to 1. Headlines that are on screen follow it on every frame. */
const growing = new Map<HTMLElement, (glow: number) => void>(); let glowNow = 0;
export const setGlow = (v: number) => { glowNow = v; growing.forEach((f) => f(v)); };
/** Gives a headline its width and weight for the light there is: narrow and thin in the dark, wide and open when lit. */
export const widens = (w0: number, dw: number, g0: number, dg: number) => (el: HTMLElement | null) => {
  if (!el) return; const f = (v: number) => { el.style.fontVariationSettings = `'wdth' ${(w0 + v * dw).toFixed(3)}, 'wght' ${(g0 + v * dg).toFixed(2)}`; }; f(glowNow); growing.set(el, f); return () => { growing.delete(el); };
};
/** Large, few, and on the map itself. It widens as the city lights up. */
export const Head = ({ lines, small }: { lines: string[]; small?: boolean }) => <h1 ref={widens(80, 30, 240, 120)} className={`head${small ? ' lesser' : ''}`}>{lines.map((l, i) => <Fragment key={l}><span className="line">{l}</span>{i < lines.length - 1 ? ' ' : ''}</Fragment>)}</h1>;
export const Facts = ({ rows }: { rows: ([string, ReactNode] | null | false)[] }) => <dl className="facts">{rows.filter((r): r is [string, ReactNode] => !!r).map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>;

const Nothing = ({ m }: { m: Model }) => { const { go, store } = useUi(); return <><p className="answer">{m.noAnswer === 'no-sites' ? 'There’s nowhere to choose from yet. Drop a store on the map and it joins the race.' : 'No business is asking for anything, so the city is dark and there’s nothing to choose.'}</p><p className="row"><Do run={() => store.reset()}>Start again with the demo</Do><Do run={() => go('yours')}>Go to Your data</Do></p></>; };

/* ---------- where ---------- */
const lead = (m: Model, w: SiteModel) => (m.sites.length < 2 ? ', and it’s the only site on the table' : m.sites.every((x) => x.id === w.id || x.units < w.units) ? ', more than any other site' : ', and beats sites that reach more once cost and distance count');
/** Who the buyers are, with every share open to inspection. */
const Who = ({ of, r, lower }: { of: { buyer: Buyer; share: number }[]; r: string; lower?: boolean }) => <>{of.filter((b) => b.share > 0.005).map((b, i) => <Fragment key={b.buyer}>{i ? ', ' : ''}{i || lower ? BUYER[b.buyer] : cap(BUYER[b.buyer])} <N r={r}>{percent(b.share)}</N></Fragment>)}</>;
/** The promise, drawn to length. Drag the end of picking and watch the reach change on the map. */
export const Hour = () => {
  const { app, store } = useUi(), m = app.model, s = m.settings, c = m.chosen, bar = useRef<HTMLDivElement>(null), held = useRef(false), total = Math.max(s.promise, m.handling + 1), ride = Math.max(0, s.promise - m.handling), pc = (v: number) => `${(v / total) * 100}%`;
  const drag = (e: RPointer) => { const b = bar.current!.getBoundingClientRect(); store.setNumber('picking', Math.max(0, Math.min(60, Math.round(((e.clientX - b.left) / b.width) * total - s.processing)))); };
  const missed = c ? m.areas.filter((a) => !c.reach[a.id]!.served).sort((a, b) => c.reach[a.id]!.minutes - c.reach[b.id]!.minutes)[0] : undefined, faster = ride > 0 ? (s.speed * 5) / ride : 0;
  return (
    <div className="hour">
      <p>{m.handling >= s.promise ? <><N r="handling">All of the promise</N> is gone before the bike moves.</> : Math.abs(m.handling / s.promise - 0.5) < 0.02 && s.promise === 60 ? <><N r="handling">Half the hour</N> is gone before the bike moves.</> : <><N r="handling">{num(m.handling)}</N> of the {num(s.promise)} minutes are gone before the bike moves.</>}</p>
      <div className="hour-bar" ref={bar}>
        <span style={{ width: pc(s.processing) }}><em>Process</em> {num(s.processing)}</span><span style={{ width: pc(s.picking) }}><em>Pick</em> {num(s.picking)}</span><span style={{ width: pc(s.dispatchWait) }}><em>Wait</em> {num(s.dispatchWait)}</span><span className="ride" style={{ width: pc(ride) }}><em>Ride</em> {num(ride)}</span>
        <i className="knob" role="slider" tabIndex={0} aria-label="Picking time" aria-valuemin={0} aria-valuemax={60} aria-valuenow={s.picking} aria-valuetext={mins(s.picking)} style={{ left: pc(s.processing + s.picking) }} onPointerDown={(e) => { held.current = true; slid(); e.currentTarget.setPointerCapture(e.pointerId); }} onPointerMove={(e) => held.current && drag(e)} onPointerUp={() => { held.current = false; }} onPointerCancel={() => { held.current = false; }}
          onKeyDown={(e) => { const d = ({ ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 } as Record<string, number>)[e.key]; if (d) { e.preventDefault(); e.stopPropagation(); slid(); store.setNumber('picking', Math.max(0, Math.min(60, s.picking + d))); } }}><Arrows min={s.picking <= 0} max={s.picking >= 60} /></i>
      </div><p className="hour-key">Minutes to process, pick, wait for a rider, then ride.</p>
      {c && m.reachKm > 0 && <p>So a rider gets <N r="reach">{`${num1(m.reachKm)} km`}</N>. {missed && <>{missed.name} misses out by <N r={`area.minutes:${missed.id}`}>{num(Math.max(1, c.reach[missed.id]!.minutes - s.promise))}</N> minutes.</>}{s.picking >= 5 && faster > 0 && faster < 40 && <> Pick five minutes faster and you reach as far as if every rider sped up by <N r="faster">{`${num1(faster)} km/h`}</N>.</>}</p>}
    </div>
  );
};
export const SiteFacts = ({ x }: { x: SiteModel }) => { const { app } = useUi(), m = app.model; return <Facts rows={[
  ['Score', <><N r={`site.score:${x.id}`}>{num1(x.score)}</N> out of 100</>], ['Reaches in time', x.served.length ? <><N r={`site.units:${x.id}`}>{num(x.units)}</N> parts a month, in {list(x.served.map((id) => nameOf(m, id)))}</> : 'Nobody. No area is close enough.'],
  ['Orders', <>About <N r={`site.orders:${x.id}`}>{num(x.orders)}</N> a month</>], ['Pays for itself at', x.breakEven === null ? <N r={`site.breakeven:${x.id}`}>No number of orders</N> : <><N r={`site.breakeven:${x.id}`}>{num(x.breakEven)}</N> orders{x.paysBack ? '' : ', so not yet'}</>], [x.contribution < 0 ? 'Loses' : 'Leaves', <><N r={`site.contribution:${x.id}`}>{money(Math.abs(x.contribution))}</N> a month</>]]} />; };
export const SiteWords = ({ x }: { x: SiteModel }) => {
  const { app, store, setPick } = useUi(), m = app.model, w = m.winner, r = m.runnerUp, score = <N r={`site.score:${x.id}`}>{num1(x.score)}</N>;
  return <><Head small lines={[x.name]} /><p className="answer">{!w ? 'No business is asking for parts yet, so there’s nothing to score.' : x.id !== w.id ? <>It comes {nth2(x.rank)} with {score}, and {w.name} still leads with <N r={`site.score:${w.id}`}>{num1(w.score)}</N>.</> : r ? <>It leads with {score}, and {r.name} is next with <N r={`site.score:${r.id}`}>{num1(r.score)}</N>.</> : <>It scores {score}, and it’s the only site on the table.</>}</p><SiteFacts x={x} /><Do run={() => { store.selectSite(null); setPick(null); }}>{w && x.id !== w.id ? `Back to ${w.name}` : 'Back to the whole city'}</Do></>;
};
const Where = () => {
  const { app } = useUi(), m = app.model, c = m.chosen, w = m.winner; if (m.noAnswer || !c || !w) return <><Head lines={['Which light', 'do we switch', 'on first?']} /><Nothing m={m} /></>;
  if (c.id !== w.id) return <SiteWords x={c} />;
  return <><Head lines={['Which light', 'do we switch', 'on first?']} /><p className="answer">{w.served.length ? <><b>{w.name}</b> gets <N r={`site.units:${w.id}`}>{num(w.units)}</N> parts a month to businesses {within(m.settings)}{lead(m, w)}.</> : <>No site gets a part to any business {within(m.settings)}, so <b>{w.name}</b> only leads on cost and location.</>}</p><Hour /></>;
};
/** The mixing desk. A notch marks where another site takes over. */
export const Desk = () => {
  const { app, store } = useUi(), s = m2(app.model), flips = useFlips(app), w = app.model.winner, mine = flips.filter((f) => f.id.startsWith('weight.')), moved = WEIGHT_KEYS.some((k) => s.weights[k] !== DEFAULTS.weights[k]), next = [...mine].sort((a, b) => Math.abs(a.to - a.from) - Math.abs(b.to - b.from))[0];
  const NAME = { demand: 'Demand', delivery: 'Delivery time', revenue: 'Revenue', cost: 'Monthly cost', replenishment: 'Easy restocking', infrastructure: 'The building' } as const;
  return <div className="desk"><h2>What matters most?</h2><div className="desk-faders">{WEIGHT_KEYS.map((k) => <Fader key={k} label={NAME[k]} value={s.weights[k]} min={0} max={100} step={1} show={(v) => num(v)} set={(v) => store.setWeight(k, v)} marks={mine.filter((f) => f.id === `weight.${k}`).map((f) => ({ at: f.to, say: `${f.newWinner} wins from here` }))} />)}</div><p className="aside">{w ? next ? <>Right now it’s {w.name}. {next.sentence}</> : <>It’s {w.name}, whichever way you move one of these.</> : 'They always add up to 100.'} {moved && <Do run={() => store.restore('weights')}>Put them back</Do>}</p></div>;
};
const m2 = (m: Model) => m.settings;

/* ---------- parts ---------- */
const PartWords = ({ p }: { p: PartModel }) => {
  const { app, setPick, openPanel } = useUi(), m = app.model, i = m.parts.findIndex((x) => x.sku === p.sku), next = m.parts[(i + 1) % m.parts.length]!;
  return <><Head small lines={[p.name]} /><p className="answer">{p.stopsVehicle ? 'Without one, the vehicle stops.' : 'It isn’t marked as a part that stops a vehicle.'} {p.units <= 0 ? 'No business in reach asked for one this month.' : p.stocked ? <>Open with <N r={`part.open:${p.sku}`}>{num(p.openWith)}</N>, and order more when <N r={`part.reorder:${p.sku}`}>{num(p.reorderAt)}</N> are left.</> : 'It doesn’t make the opening shelf. The store fills up first.'}</p>
    <Facts rows={[['Wanted', <><N r={`part.units:${p.sku}`}>{num(p.units)}</N> a month</>], p.units > 0 && ['Who wants it', <Who of={p.buyers} r={`part.buyers:${p.sku}`} />], ['Earns', <><N r={`part.profit:${p.sku}`}>{money(p.profit)}</N> a month</>], ['Class', <><N r={`part.class:${p.sku}`}>{p.cls}</N> {p.cls === 'A' ? 'In the first 80% of value' : p.cls === 'B' ? 'In the next 15% of value' : 'In the last 5% of value'}</>], ['Place on the shelf', <>{nth(p.rank)}, scoring <N r={`part.score:${p.sku}`}>{num(p.score)}</N></>], ['Free today', <N r={`part.free:${p.sku}`}>{num(p.free)}</N>], ['Goes by', `${p.byBike ? 'Bike' : 'Three-wheeler'}, ${num1(p.weightKg)} kg each`]]} />
    <p className="row"><Do run={() => setPick(null)}>Put it back</Do><Do run={() => setPick({ kind: 'part', id: next.sku })}>Pick up the {low(next.name)}</Do><Do run={() => openPanel('assumed', 'partWeights')}>Why this order?</Do></p></>;
};
const Parts = () => {
  const { app, pick, openPanel } = useUi(), m = app.model, p = pick?.kind === 'part' ? m.parts.find((x) => x.sku === pick.id) : null; if (p) return <PartWords p={p} />; const top = m.opening, c = m.chosen;
  return <><Head lines={['What has to be', 'on the shelf', 'at 5 am?']} />{m.noAnswer ? <Nothing m={m} /> : <><p className="answer">{top.length && c ? <><b>{cap(many(top[0]!.name))} first</b>{top.length > 1 && <>, then {list(top.slice(1, 3).map((x) => many(x.name)))}</>}: {top.length === m.parts.length ? `all ${word(top.length)} parts` : `${word(top.length)} of the ${word(m.parts.length)} parts`}, <N r={`site.opening:${c.id}`}>{num(m.openingUnits)}</N> pieces in all.</> : <>Nothing yet, because no business {c?.name} can reach has asked for a part.</>}</p><p className="aside">{c && <>{c.name} has room for <N r={`site.capacity:${c.id}`}>{num(c.capacity)}</N>. </>}The brighter the shelf, the more the part is needed. Pick one up and turn it around. <Do run={() => openPanel('assumed', 'partWeights')}>What earns a place?</Do></p></>}</>;
};

/* ---------- how much ---------- */
export const AreaWords = ({ a }: { a: AreaModel }) => {
  const { app, setPick } = useUi(), m = app.model, r = a.reach, over = r ? r.minutes - m.settings.promise : 0;
  return <><Head small lines={[a.name]} />{a.kn && <p className="kn" lang="kn">{a.kn}</p>}<p className="answer"><N r={`area.potential:${a.id}`}>{num(a.potential)}</N> parts a month. {r && m.chosen && <><N r={`area.minutes:${a.id}`}>{mins(r.minutes)}</N> from {m.chosen.name}{r.served ? ', so we’d make it in time.' : <>, which is <N r={`area.minutes:${a.id}`}>{num(Math.max(1, over))}</N> too many.</>}</>}</p>
    <Facts rows={[['Most wanted', <>{a.topParts.slice(0, 3).map((p, i) => <Fragment key={p.sku}>{i ? ', ' : ''}{p.name} <N r={`area.part:${a.id}|${p.sku}`}>{num(p.units)}</N></Fragment>)}</>], ['Who’s asking', <Who of={a.buyers} r={`area.buyers:${a.id}`} />], ['Ordered', <><N r={`area.confirmed:${a.id}`}>{num(a.confirmed)}</N> a month</>], ['Asked for, never found', <><N r={`area.missed:${a.id}`}>{num(a.unfulfilled)}</N>, and we’d win back <N r={`area.recovered:${a.id}`}>{num(a.recovered)}</N></>]]} /><Do run={() => setPick(null)}>Back to the whole city</Do></>;
};
export const Hopes = () => { const { app, store } = useUi(), r = app.model.settings.recovery; return <div className="hopes" role="group" aria-label="How many missed orders could we win back?">{RECOVERY.map((x) => <Do key={x.id} on={r === x.rate} run={() => store.setNumber('recovery', x.rate)}>{x.label}<small>{x.rate}%</small></Do>)}</div>; };
const HowMuch = () => {
  const { app, pick, sku, setSku, hour, warnings, setWarnings, parts, setParts } = useUi(), m = app.model, t = m.totals, c = m.chosen, a = pick?.kind === 'area' ? m.areas.find((x) => x.id === pick.id) : null; if (a) return <AreaWords a={a} />; const p = m.parts.find((x) => x.sku === sku);
  return <><Head lines={['How many', 'businesses wait', 'in the dark?']} />{m.noAnswer === 'no-demand' ? <Nothing m={m} /> : <><p className="answer">{p ? <><b>{cap(many(p.name))}:</b> <N r={`part.city:${p.sku}`}>{num(p.allUnits)}</N> a month across the city, <N r={`part.units:${p.sku}`}>{num(p.units)}</N> of them where {c?.name} can reach.</> : <>About <N r="total.potential">{num(t.potential)}</N> parts a month: <N r="total.confirmed">{num(t.confirmed)}</N> that were ordered, and <N r="total.recovered">{num(t.recovered)}</N> that were asked for, never found, and could be won back.</>}</p>
    {!p && c && <p className="aside">{hour !== null ? <Now h={hour} /> : <>{c.name} could reach <N r={`site.units:${c.id}`}>{num(c.units)}</N> of them, about <N r={`site.orders:${c.id}`}>{num(c.orders)}</N> orders. Every buyer is a business: <Who of={m.buyers} r="total.buyers" lower />.</>}</p>}<div className="ask"><p>How many missed ones could we win back?</p><Hopes /></div><p className="aside row"><Do on={parts} run={() => { setParts(!parts); if (parts) setSku(null); }}>{parts ? 'Hide the parts' : 'See it part by part'}</Do><Do on={warnings} run={() => setWarnings(!warnings)}>{warnings ? 'Hide the early warnings' : 'Show early warnings (simulated)'}</Do></p></>}</>;
};
const Now = ({ h }: { h: number }) => { const { app } = useUi(), w = app.model.week; return <>{spanName(h)}: <N r={`week.span:${h}`}>{num1(spanSum(w.confirmed, h) + spanSum(w.recovered, h))}</N> parts asked for.</>; };
const LAST = 168 - WEEK_SPAN, PARKED = 8;
/** A week as a strip of light, with a slider right under it. The handle is as wide as the hours it covers, and only those hours stay lit. */
export const Week = () => {
  const { app, hour, setHour, still } = useUi(), w = app.model.week, rail = useRef<HTMLDivElement>(null), [play, setPlay] = useState(false), grab = useRef<number | null>(null), top = Math.max(0.001, ...w.confirmed.map((v, i) => v + w.recovered[i]!)), at = hour ?? PARKED, live = useRef(hour); live.current = hour;
  useEffect(() => { if (!play) return; const t = setInterval(() => setHour(live.current === null || live.current >= LAST ? 0 : live.current + 1), still ? 700 : 150); return () => clearInterval(t); }, [play, still]);
  if (app.model.noAnswer === 'no-demand') return null;
  const to = (h: number) => setHour(Math.min(LAST, Math.max(0, Math.round(h)))), under = (e: RPointer) => { const b = rail.current!.getBoundingClientRect(); return ((e.clientX - b.left) / b.width) * 168; };
  const down = (e: RPointer) => { if (e.button) return; slid(); setPlay(false); const h = under(e), on = (e.target as HTMLElement).closest('.week-grip') || (h >= at && h <= at + WEEK_SPAN); grab.current = on ? h - at : WEEK_SPAN / 2; (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); if (!on || hour === null) to(h - grab.current); }, move = (e: RPointer) => { if (grab.current !== null) to(under(e) - grab.current); }, up = () => { grab.current = null; };
  const key = (e: KeyboardEvent) => { const d = ({ ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1, PageUp: 24, PageDown: -24 } as Record<string, number>)[e.key]; if (!d) return; e.preventDefault(); e.stopPropagation(); slid(); setPlay(false); to(hour === null ? at : at + d); };
  const days = DAYS.map((_, d) => hour !== null && at < (d + 1) * 24 && at + WEEK_SPAN > d * 24), pc = (h: number) => `${(h / 168) * 100}%`;
  return <div className={`week${hour === null ? '' : ' picked'}`}><div className="week-top"><span>{hour === null ? 'The whole week. Slide to pick six hours.' : spanName(hour)}</span><span className="row"><Do on={play} run={() => { slid(); setPlay(!play); if (hour === null) setHour(0); }}>{play ? 'Stop' : 'Play the week'}</Do>{hour !== null && <Do run={() => { setPlay(false); setHour(null); }}>Whole week</Do>}</span></div>
    <div className="week-graph" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>{hour !== null && <i className="week-beam" style={{ left: pc(at), width: pc(WEEK_SPAN) }} />}<svg viewBox="0 0 168 40" preserveAspectRatio="none" aria-hidden="true">{w.confirmed.map((v, i) => { const h = (v / top) * 38, r = (w.recovered[i]! / top) * 38; return <g key={i} opacity={hour === null || (i >= at && i < at + WEEK_SPAN) ? 1 : 0.2}><rect x={i + 0.16} width={0.68} y={40 - h} height={h} className="was" />{r > 0.3 && <rect x={i + 0.24} width={0.52} y={40 - h - r} height={r} className="missed" />}</g>; })}</svg></div>
    <div className="week-rail" ref={rail} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}><i className="groove" />
      <i className="week-grip" role="slider" tabIndex={0} aria-label="Six hours of the week" aria-valuemin={0} aria-valuemax={LAST} aria-valuenow={at} aria-valuetext={hour === null ? 'the whole week' : spanName(hour)} style={{ left: pc(at), width: pc(WEEK_SPAN) }} onKeyDown={key}><Arrows min={at <= 0} max={at >= LAST} /></i></div>
    <div className="week-days">{DAYS.map((d, i) => <button type="button" key={d} className={days[i] ? 'on' : ''} aria-label={`Go to ${d}`} onClick={() => { slid(); setPlay(false); to(i * 24 + (hour === null ? PARKED : at % 24)); }}>{d.slice(0, 3)}</button>)}</div></div>;
};
/** Every part in the catalogue. Choose one and only its lights stay on. */
export const Catalogue = () => { const { app, sku, setSku } = useUi(), ps = [...app.model.parts].sort((a, b) => b.allUnits - a.allUnits).slice(0, 16), top = Math.max(1, ps[0]?.allUnits ?? 1); if (!ps.length || app.model.noAnswer === 'no-demand') return null; return <div className="catalogue"><h2>What they’re asking for</h2><ul>{ps.map((p) => <li key={p.sku}><button type="button" aria-pressed={sku === p.sku} onClick={() => setSku(sku === p.sku ? null : p.sku)}><span>{p.name}</span><i style={{ transform: `scaleX(${p.allUnits / top})` }} /><b>{num(p.allUnits)}</b></button></li>)}</ul><p className="small">{sku ? <Do run={() => setSku(null)}>Light up every part</Do> : 'Choose one and only its lights stay on.'}</p></div>; };

/* ---------- who first ---------- */
export const what = (o: OrderModel) => list(o.lines.map((l) => `${num(l.quantity)} ${l.quantity === 1 ? low(l.name) : many(l.name)}`));
const OrderWords = ({ o }: { o: OrderModel }) => {
  const { app, store, setPick } = useUi(), m = app.model, on = m.settings.stuckFirst, mine = o.id.startsWith('YOURS'), i = m.orders.indexOf(o), next = m.orders[(i + 1) % m.orders.length]!;
  return <><Head small lines={[o.customer]} /><p className="answer">{cap(what(o))}, needed in {num(o.requiredMinutes)} minutes. It scores <N r={`order.score:${o.id}`}>{num(o.score)}</N>, which the rules call <b>{o.bandName}</b>. {cap(nth2(o.position))} of {word(m.orders.length)}.</p>
    {o.ready ? <p className="aside">It can leave now. <N r={`order.time:${o.id}`}>{mins(o.needMinutes)}</N> to get there.</p> : <p className="broken">{orderProblem(o, m.now).map((t) => <span key={t}>{t} </span>)}{o.problems[0] !== 'no_store' && <N r={`order.time:${o.id}`}>See the timing</N>}</p>}
    {o.stuck && <><p className="aside">{mine ? 'You said this vehicle is stuck.' : 'You’ve met. It’s the company truck from the start, still stopped on Tumkur Road and earning its owner nothing.'} {on ? 'With the switch on it goes to the front. Its score hasn’t changed.' : `The rules can’t see that. They see a ${rupees(o.cartValue)} cart and ${num(o.requiredMinutes)} minutes on the clock.`}</p><div className="switch"><button type="button" role="switch" aria-checked={on} onClick={() => store.setStuckFirst(!on)}><i /><span>Stuck vehicles go first</span></button><small>Our suggestion, not part of the case.</small></div></>}
    <p className="row"><Do run={() => setPick(null)}>Back to the line</Do><Do run={() => setPick({ kind: 'order', id: next.id })}>Look at the one behind</Do>{mine && <Do run={() => { store.removeOrder(o.id); setPick(null); }}>Take it out</Do>}</p></>;
};
const BUT: Record<OrderModel['problems'][number], string> = { late: 'it’s already late', cant_make_it: 'we can’t get there in time', no_stock: 'it isn’t in stock', no_store: 'there’s no store to send it from' };
const WhoFirst = () => {
  const { app, pick } = useUi(), m = app.model, o = pick?.kind === 'order' ? m.orders.find((x) => x.id === pick.id) : null; if (o) return <OrderWords o={o} />; const first = m.orders[0], go = m.orders.find((x) => x.ready), can = m.orders.filter((x) => x.ready).length;
  return <><Head lines={['Everyone’s in', 'a hurry.', 'Who goes first?']} />{!first ? <p className="answer">No business is in line. Add an order and it takes the front.</p> : <><p className="answer"><b>{first.customer}</b> {first.movedUp ? <>goes first because its vehicle is stuck</> : <>scores highest with <N r={`order.score:${first.id}`}>{num(first.score)}</N></>}{first.ready ? ', and it can leave now.' : <>, but {BUT[first.problems[0]!]}, {go ? <>so <b>{go.customer}</b> is the first to really leave.</> : 'and none of the others can go either.'}</>}</p><p className="aside">The score is 60% how soon, 40% how much they’re buying. Whether we can do it is checked separately. {cap(word(can))} of {word(m.orders.length)} can go right now.</p></>}</>;
};
/** Add an order the way you'd say it on the phone. */
export const Ask = () => {
  const { app, store, setPick, setFresh } = useUi(), m = app.model, [qty, setQty] = useState(1), [sku, setSku] = useState('RLV-03'), [area, setArea] = useState(''), [need, setNeed] = useState(45), [stuck, setStuck] = useState(false), sent = useRef(0), part = m.parts.find((p) => p.sku === sku) ?? m.parts[0], where = m.areas.find((a) => a.name === area) ?? m.areas[0]; if (!part || !where) return null;
  const parts = [...m.parts].sort((a, b) => a.name.localeCompare(b.name));
  return <form className="ask-form" onSubmit={(e) => { e.preventDefault(); if (Date.now() - sent.current < 700) return; sent.current = Date.now(); const id = store.addOrder({ area: where.name, sku: part.sku, quantity: qty, requiredMinutes: need, stuck }); setFresh(id); setPick({ kind: 'order', id }); }}><h2>Add your own</h2><p>I need <select aria-label="How many" value={qty} onChange={(e) => setQty(Number(e.target.value))}>{[1, 2, 3, 4, 5, 6, 8, 10, 20].map((n) => <option key={n}>{n}</option>)}</select> <select aria-label="Part" value={part.sku} onChange={(e) => setSku(e.target.value)}>{parts.map((p) => <option key={p.sku} value={p.sku}>{low(p.name)}</option>)}</select> in <select aria-label="Area" value={where.name} onChange={(e) => setArea(e.target.value)}>{[...m.areas].sort((a, b) => a.name.localeCompare(b.name)).map((a) => <option key={a.id}>{a.name}</option>)}</select> within <select aria-label="Minutes" value={need} onChange={(e) => setNeed(Number(e.target.value))}>{[20, 30, 45, 60, 90, 120, 180, 240].map((n) => <option key={n}>{n}</option>)}</select> minutes.</p><div className="row"><label className="tick"><input type="checkbox" checked={stuck} onChange={(e) => setStuck(e.target.checked)} /> The vehicle is stuck</label><button type="submit" className="do strong">Join the line</button></div></form>;
};

export const SAY = { where: Where, parts: Parts, demand: HowMuch, orders: WhoFirst };
export { PART_WEIGHT_KEYS, perOrder };
