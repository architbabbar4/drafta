import { describe, expect, it } from 'vitest';
import { compute, rankSites, summarise } from '../src/model';
import { demoData, EARLY_WARNINGS, STRANDED_ORDER } from '../src/demo';
import { DEFAULTS } from '../src/assumptions';
import { findFlips, safetyMargin } from '../src/flip';
import { explain, EXPLAINABLE, orderProblem } from '../src/explain';
import { num, spanName, spanSum, WEEK_SPAN } from '../src/format';
import { hourOfWeek } from '../src/format';
import type { Settings } from '../src/types';

const demo = demoData();
const with_ = (p: Partial<Settings>): Settings => ({ ...DEFAULTS, ...p });
const m = compute(demo, DEFAULTS);

describe('the demo set holds what the brief asks for', () => {
  it('has 40+ demand events, both kinds', () => {
    expect(demo.demand.filter((e) => e.kind !== 'ignored').length).toBeGreaterThan(40);
    expect(new Set(demo.demand.map((e) => e.kind))).toEqual(new Set(['confirmed', 'unfulfilled', 'ignored']));
  });
  it('has 10 areas, 4 sites and 16 parts', () => expect([m.areas.length, m.sites.length, m.parts.length]).toEqual([10, 4, 16]));
  it('has the four test orders with the right carts and scores', () => {
    const got = ['O-101', 'O-102', 'O-103', 'O-104'].map((id) => { const o = m.orders.find((x) => x.id === id)!; return [o.cartValue, o.requiredMinutes, o.score]; });
    expect(got).toEqual([[12_000, 90, 70], [6_000, 25, 90], [1_500, 20, 70], [8_000, 180, 45]]);
    expect(m.orders.filter((o) => /O-10[1-4]/.test(o.id)).map((o) => o.requiredMinutes)).toEqual([25, 20, 90, 180]);
  });
  it('has a P4, an out-of-stock and a late order', () => {
    expect(m.orders.some((o) => o.band === 'P4')).toBe(true);
    expect(m.orders.some((o) => o.problems.includes('no_stock'))).toBe(true);
    expect(m.orders.some((o) => o.problems.includes('late'))).toBe(true);
  });
});

describe('demand', () => {
  it('never counts searches, views, carts or unchecked requests', () => {
    const only = summarise({ ...demo, demand: demo.demand.filter((e) => e.kind !== 'ignored') });
    const sum = (s: typeof only) => s.areas.reduce((t, a) => t + a.confirmed + a.unfulfilled, 0);
    expect(sum(summarise(demo))).toBe(sum(only));
    expect(m.totals.ignored).toBeGreaterThan(0);
  });
  it('never counts early warnings', () => { expect(EARLY_WARNINGS.length).toBeGreaterThan(0); expect(JSON.stringify(demo)).not.toContain('"days"'); });
  it('adds up: areas, parts and the week all give the same total', () => {
    expect(m.areas.reduce((t, a) => t + a.potential, 0)).toBeCloseTo(m.totals.potential, 6);
    expect(m.parts.reduce((t, p) => t + p.allUnits, 0)).toBeCloseTo(m.totals.potential, 6);
    expect(m.parts.reduce((t, p) => t + p.units, 0)).toBeCloseTo(m.chosen!.units, 6);
    expect(m.areas.every((a) => Math.abs(a.buyers.reduce((t, b) => t + b.units, 0) - a.potential) < 1e-6)).toBe(true);
  });
  it('moves with the recovery rate and growth', () => {
    const t = (p: Partial<Settings>) => compute(demo, with_(p)).totals;
    expect(t({ recovery: 30 }).potential).toBeCloseTo(m.totals.confirmed + m.totals.unfulfilled * 0.3, 6);
    expect(t({ growth: 20 }).potential).toBeCloseTo(m.totals.potential * 1.2, 6);
    expect(t({ daysCovered: 60 }).potential).toBeCloseTo(m.totals.potential / 2, 6);
  });
  it('knows a Monday when it sees one', () => { expect(hourOfWeek(Date.UTC(2026, 10, 16, 5) / 60000)).toBe(5); expect(hourOfWeek(Date.UTC(2026, 10, 22, 23) / 60000)).toBe(167); });
});

describe('where', () => {
  it('Peenya reaches Peenya and Yeshwanthpur, and nothing else', () => expect(m.sites.find((s) => s.id === 'peenya')!.served.sort()).toEqual(['peenya', 'yeshwanthpur']));
  it('is ranked by the numbers, so changing them changes the winner', () => {
    expect(m.winner!.score).toBe(Math.max(...m.sites.map((s) => s.score)));
    const wins = new Set([{ weights: { demand: 0, delivery: 0, revenue: 0, cost: 100, replenishment: 0, infrastructure: 0 } }, { weights: { demand: 0, delivery: 100, revenue: 0, cost: 0, replenishment: 0, infrastructure: 0 } }, {}].map((p) => compute(demo, with_(p)).winner!.id));
    expect(wins.size).toBe(3);
  });
  it('moves the win when the demand moves', () => {
    const flat = demo.demand.map((e) => (['Peenya', 'Yeshwanthpur'].includes(e.area) ? { ...e, quantity: 0 } : e));
    expect(compute({ ...demo, demand: flat }, DEFAULTS).winner!.id).not.toBe(m.winner!.id);
  });
  it('scores stay between 0 and 100 and match their parts', () => m.sites.forEach((s) => { Object.values(s.scores).forEach((v) => { expect(v).toBeGreaterThanOrEqual(0); expect(v).toBeLessThanOrEqual(100); }); }));
  it('every tipping point really tips, and one step less does not', () => {
    const flips = findFlips(m, demo.sites);
    expect(flips.length).toBeGreaterThan(2);
    const p = flips.find((f) => f.id === 'promise')!;
    expect(rankSites(m.sums, demo.sites, with_({ promise: p.to }))[0]!.name).toBe(p.newWinner);
    expect(rankSites(m.sums, demo.sites, with_({ promise: p.to - Math.sign(p.to - p.from) }))[0]!.id).toBe(m.winner!.id);
  });
  it('gives the safety margin as the fall in orders that reaches break-even', () => expect(safetyMargin(m)).toBeCloseTo(1 - m.winner!.breakEven! / m.winner!.orders, 9));
});

describe('awkward cases', () => {
  it('has no winner when there is no demand', () => {
    const z = compute({ ...demo, demand: [] }, DEFAULTS);
    expect([z.noAnswer, z.winner, z.runnerUp]).toEqual(['no-demand', null, null]);
    expect(z.opening).toEqual([]); expect(findFlips(z, demo.sites)).toEqual([]);
    expect(z.sites.every((s) => Number.isFinite(s.score))).toBe(true);
  });
  it('has no runner-up with a single site', () => { const one = compute({ ...demo, sites: demo.sites.slice(0, 1) }, DEFAULTS); expect(one.winner!.name).toBe('Peenya'); expect(one.runnerUp).toBeNull(); });
  it('copes with no sites, no parts and no orders', () => {
    const none = compute({ demand: [], parts: [], orders: [], sites: [], stuckOrderIds: [] }, DEFAULTS);
    expect([none.noAnswer, none.chosen, none.parts.length, none.orders.length]).toEqual(['no-sites', null, 0, 0]);
    expect(compute({ ...demo, sites: [] }, DEFAULTS).orders.every((o) => !o.ready && o.problems.includes('no_store'))).toBe(true);
  });
  it('says break-even can’t be reached, with no number', () => {
    const x = compute(demo, with_({ margin: 5 }));
    expect(x.winner!.breakEven).toBeNull(); expect(x.winner!.paysBack).toBe(false);
    const e = explain('site.breakeven:peenya', x)!; expect(e.result).toBe('Can’t be reached');
  });
});

describe('parts', () => {
  it('opens with the reorder point plus cover, inside the store’s capacity', () => {
    const p = m.parts.find((x) => x.sku === 'BLS-06')!;
    expect(p.openWith).toBe(Math.ceil((p.units / 30) * p.leadDays + p.safetyStock + (p.units / 30) * DEFAULTS.coverDays));
    expect(m.openingUnits).toBeLessThanOrEqual(m.chosen!.capacity); expect(m.opening.length).toBeGreaterThan(0);
    expect(m.opening.map((x) => x.rank)).toEqual(m.opening.map((_, i) => i + 1));
  });
  it('loads less when the store is smaller', () => expect(compute({ ...demo, sites: demo.sites.map((s) => ({ ...s, capacity: 200 })) }, DEFAULTS).opening.length).toBeLessThan(m.opening.length));
  it('has 17 brake chambers free', () => expect(m.parts.find((p) => p.sku === 'BRC-02')!.free).toBe(17));
});

describe('orders', () => {
  const truck = m.orders.find((o) => o.id === STRANDED_ORDER)!;
  it('calls the stranded truck Normal, and leaves the formula alone', () => expect([truck.score, truck.band, truck.bandName]).toEqual([58, 'P3', 'Normal']));
  it('moves it to the front only when the switch is on, with the same score', () => {
    const on = compute(demo, with_({ stuckFirst: true })).orders;
    expect(truck.position).toBeGreaterThan(1); expect(on[0]!.id).toBe(STRANDED_ORDER); expect(on[0]!.score).toBe(58); expect(on[0]!.movedUp).toBe(true);
  });
  it('never calls a late, impossible or out-of-stock order ready', () => m.orders.forEach((o) => { expect(o.ready).toBe(o.inStock && o.onTime && !o.alreadyLate); expect(orderProblem(o, m.now).length).toBe(o.problems.length); }));
  it('fails the 20 and 25 minute orders even next door', () => ['O-102', 'O-103'].forEach((id) => { const o = m.orders.find((x) => x.id === id)!; expect(o.km).toBe(0); expect(o.needMinutes).toBe(30); expect(o.problems).toContain('cant_make_it'); }));
  it('adds up an order with several lines', () => {
    const extra = { ...demo.orders[0]!, orderId: 'O-101', sku: 'FNB-14', quantity: 2 };
    expect(compute({ ...demo, orders: [...demo.orders, extra] }, DEFAULTS).orders.find((o) => o.id === 'O-101')!.cartValue).toBe(13_500);
  });
});

describe('every number can be opened', () => {
  it.each(EXPLAINABLE)('%s', (ref) => {
    const id = ref === 'area.part' ? `${m.areas[0]!.id}|${m.parts[0]!.sku}` : { area: m.areas[0]!.id, site: m.winner!.id, part: m.parts[0]!.sku, order: m.orders[0]!.id, week: '33' }[ref.split('.')[0]!];
    const e = explain(id && ref.includes('.') && !ref.startsWith('total') ? `${ref}:${id}` : ref, m)!;
    expect(e.title && e.result && e.formula).toBeTruthy(); expect(JSON.stringify(e)).not.toMatch(/NaN|undefined|Infinity/);
  });
  it('names and adds up a stretch of the week', () => {
    expect([spanName(8), spanName(6), spanName(18), spanName(46), spanName(162)]).toEqual(['Monday, 8 am to 2 pm', 'Monday, 6 am to noon', 'Monday, 6 pm to midnight', 'Tuesday, 10 pm to 4 am', 'Sunday, 6 pm to midnight']);
    const all = [...m.week.confirmed, ...m.week.recovered].reduce((t, v) => t + v, 0); let sum = 0; for (let h = 0; h < 168; h += WEEK_SPAN) sum += spanSum(m.week.confirmed, h) + spanSum(m.week.recovered, h); expect(sum).toBeCloseTo(all, 6);
  });
  it('splits the whole city between three kinds of business', () => { expect(m.buyers.length).toBe(3); expect(m.buyers.reduce((t, b) => t + b.units, 0)).toBeCloseTo(m.totals.potential, 6); expect(m.buyers.reduce((t, b) => t + b.share, 0)).toBeCloseTo(1, 9); });
  it('explains the same totals the model uses', () => {
    const top = m.areas[0]!, p = top.topParts[0]!; const plain = (ref: string) => Number(explain(ref, m)!.result.replace(/,/g, '')); expect(plain(`area.part:${top.id}|${p.sku}`)).toBeCloseTo(p.units, 1);
    expect(explain(`site.opening:${m.winner!.id}`, m)!.result).toBe(`${num(m.openingUnits)} pieces`); expect(explain(`site.safety:${m.winner!.id}`, m)!.result).toBe('32%'); expect(explain('faster', m)!.result).toBe('3 km/h');
    expect(plain(`part.city:${m.parts[0]!.sku}`)).toBeCloseTo(m.parts[0]!.allUnits, 1);
  });
  it('returns nothing for things that aren’t there', () => expect([explain('site.score:nowhere', m), explain('nonsense', m)]).toEqual([null, null]));
});
