/** Any number can be opened. This writes the formula, the working and the inputs behind it. */
import type { Settings } from './types';
import type { AreaModel, Model, OrderModel, PartModel, SiteModel } from './model';
import { monthlyScale, perOrder } from './model';
import { PART_WEIGHT_KEYS, WEIGHT_KEYS } from './maths';
import { WEIGHT_NAME } from './flip';
import { clock, km, lakh, list, mins, num, num1, percent, rupees, spanName, spanSum, WEEK_SPAN } from './format';

export interface Line { label: string; value: string; /** Opens this assumption when pressed. */ assumption?: string; /** Opens this number when pressed. */ ref?: string }
export interface Explanation { title: string; result: string; formula: string; working?: string; inputs: Line[]; note?: string; demo: boolean }

const units = (n: number) => (Math.abs(n - Math.round(n)) < 0.05 ? num(n) : num1(n));
const PART_WEIGHT_NAME = { demand: 'how many are wanted', margin: 'margin', stops: 'stops the vehicle', lead: 'how long it takes to restock', space: 'how little space it takes' } as const;
export { PART_WEIGHT_NAME };

const recoveryLine = (s: Settings): Line => ({ label: 'Missed orders we could win back', value: percent(s.recovery / 100), assumption: 'recovery' });
const scaleLines = (s: Settings): Line[] => {
  const out: Line[] = [];
  if (s.growth) out.push({ label: 'Demand growth', value: `${s.growth > 0 ? '+' : '−'}${Math.abs(s.growth)}%`, assumption: 'growth' });
  if (s.daysCovered !== 30) out.push({ label: 'File covers', value: `${num(s.daysCovered)} days, scaled to 30`, assumption: 'daysCovered' });
  return out;
};
const handlingLines = (s: Settings): Line[] => [
  { label: 'Processing', value: mins(s.processing), assumption: 'processing' }, { label: 'Picking', value: mins(s.picking), assumption: 'picking' }, { label: 'Waiting for a rider', value: mins(s.dispatchWait), assumption: 'dispatchWait' },
];
const served = (m: Model, site: SiteModel) => site.served.map((id) => m.areas.find((a) => a.id === id)?.name ?? id);

type Maker = (m: Model, id: string) => Explanation | null;
const site = (f: (m: Model, x: SiteModel, s: Settings) => Explanation): Maker => (m, id) => { const x = m.sites.find((y) => y.id === id); return x ? f(m, x, m.settings) : null; };
const area = (f: (m: Model, x: AreaModel, s: Settings) => Explanation): Maker => (m, id) => { const x = m.areas.find((y) => y.id === id); return x ? f(m, x, m.settings) : null; };
const part = (f: (m: Model, x: PartModel, s: Settings) => Explanation): Maker => (m, id) => { const x = m.parts.find((y) => y.sku === id); return x ? f(m, x, m.settings) : null; };
const order = (f: (m: Model, x: OrderModel, s: Settings) => Explanation): Maker => (m, id) => { const x = m.orders.find((y) => y.id === id); return x ? f(m, x, m.settings) : null; };

/** Raw sums turned into a month, with growth. */
const month = (m: Model, p?: { confirmed: number; unfulfilled: number }) => { const k = monthlyScale(m.settings); return { yes: (p?.confirmed ?? 0) * k, no: (p?.unfulfilled ?? 0) * k }; };
const WHO = { fleet: 'Fleets', workshop: 'Workshops', retailer: 'Parts shops' } as const;
const buyerLines = (b: { buyer: keyof typeof WHO; units: number; share: number }[]): Line[] => b.filter((x) => x.units > 0).map((x) => ({ label: WHO[x.buyer], value: `${units(x.units)}, or ${percent(x.share)}` }));
const demandFormula = 'confirmed units + (missed units × share we could win back)';

const MAKERS: Record<string, Maker> = {
  'total.potential': (m) => ({
    title: 'Parts wanted across the city in a month', result: units(m.totals.potential), formula: demandFormula,
    working: `${units(m.totals.confirmed)} + (${units(m.totals.unfulfilled)} × ${percent(m.settings.recovery / 100)}) = ${units(m.totals.potential)}`,
    inputs: [{ label: 'Confirmed units', value: units(m.totals.confirmed) }, { label: 'Missed units, checked', value: units(m.totals.unfulfilled) }, recoveryLine(m.settings), ...scaleLines(m.settings)],
    note: m.totals.ignored ? `${num(m.totals.ignored)} searches, views, carts and unchecked requests were left out.` : undefined, demo: true,
  }),
  'total.confirmed': (m) => ({ title: 'Orders that went through', result: `${units(m.totals.confirmed)} units`, formula: 'all units on orders marked confirmed', inputs: scaleLines(m.settings), demo: true }),
  'total.recovered': (m) => ({
    title: 'Missed orders we could win back', result: `${units(m.totals.recovered)} units`, formula: 'missed units × share we could win back',
    working: `${units(m.totals.unfulfilled)} × ${percent(m.settings.recovery / 100)} = ${units(m.totals.recovered)}`, inputs: [{ label: 'Missed units, checked', value: units(m.totals.unfulfilled) }, recoveryLine(m.settings), ...scaleLines(m.settings)], demo: true,
  }),
  'total.buyers': (m) => ({ title: 'Who buys, across the city', result: m.buyers[0] && m.totals.potential > 0 ? `${WHO[m.buyers[0].buyer]}, mostly` : 'Nobody yet', formula: 'each group’s parts ÷ all parts wanted in the city', inputs: buyerLines(m.buyers), note: 'All three are businesses. This store never sells to the public.', demo: true }),
  reach: (m) => ({
    title: 'How far the store can promise', result: km(m.reachKm), formula: '(promise − time in the store) × speed ÷ road factor',
    working: `(${num(m.settings.promise)} − ${num(m.handling)}) min at ${num(m.settings.speed)} km/h ÷ ${m.settings.roadFactor} = ${km(m.reachKm)}`,
    inputs: [{ label: 'Delivery promise', value: mins(m.settings.promise), assumption: 'promise' }, ...handlingLines(m.settings), { label: 'Speed', value: `${num(m.settings.speed)} km/h`, assumption: 'speed' }, { label: 'Road factor', value: `× ${m.settings.roadFactor}`, assumption: 'roadFactor' }], demo: false,
  }),
  handling: (m) => ({
    title: 'Gone before the bike moves', result: mins(m.handling), formula: 'processing + picking + waiting for a rider',
    working: `${num(m.settings.processing)} + ${num(m.settings.picking)} + ${num(m.settings.dispatchWait)} = ${num(m.handling)} min`, inputs: handlingLines(m.settings), demo: false,
  }),
  'perOrder': (m) => ({
    title: 'What one order leaves', result: rupees(perOrder(m.settings)), formula: 'order value × margin − cost to deliver',
    working: `${rupees(m.settings.orderValue)} × ${num(m.settings.margin)}% − ${rupees(m.settings.variableCost)} = ${rupees(perOrder(m.settings))}`,
    inputs: [{ label: 'Average order', value: rupees(m.settings.orderValue), assumption: 'orderValue' }, { label: 'Margin', value: `${num(m.settings.margin)}%`, assumption: 'margin' }, { label: 'Cost to deliver one order', value: rupees(m.settings.variableCost), assumption: 'variableCost' }], demo: false,
  }),
  'area.potential': area((_, a, s) => ({
    title: `Parts wanted in ${a.name} in a month`, result: units(a.potential), formula: demandFormula, working: `${units(a.confirmed)} + (${units(a.unfulfilled)} × ${percent(s.recovery / 100)}) = ${units(a.potential)}`,
    inputs: [{ label: 'Confirmed units', value: units(a.confirmed) }, { label: 'Missed units, checked', value: units(a.unfulfilled) }, recoveryLine(s), ...scaleLines(s)], demo: true,
  })),
  'area.minutes': area((m, a, s) => {
    const r = a.reach!;
    return {
      title: `${m.chosen?.name} to ${a.name}`, result: mins(r.minutes), formula: 'processing + picking + waiting + travel', working: `${num(s.processing)} + ${num(s.picking)} + ${num(s.dispatchWait)} + ${num1(r.minutes - m.handling)} = ${num1(r.minutes)} min`,
      inputs: [...handlingLines(s), { label: 'Straight line', value: km(r.km) }, { label: 'By road', value: `${km(r.km * s.roadFactor)}`, assumption: 'roadFactor' }, { label: 'Speed', value: `${num(s.speed)} km/h`, assumption: 'speed' }],
      note: r.served ? undefined : `That’s ${num1(r.minutes - s.promise)} min past the promise.`, demo: false,
    };
  }),
  'site.score': site((_, x, s) => ({
    title: `${x.name}’s score`, result: `${num1(x.score)} out of 100`, formula: 'each score × its weight, added up', working: `${WEIGHT_KEYS.map((k) => `${num(x.scores[k])}×${s.weights[k]}`).join(' + ')}, all ÷ 100`,
    inputs: WEIGHT_KEYS.map((k) => ({ label: WEIGHT_NAME[k][0]!.toUpperCase() + WEIGHT_NAME[k].slice(1), value: `${num1(x.scores[k])} × ${s.weights[k]}% = ${num1((x.scores[k] * s.weights[k]) / 100)}`, assumption: k === 'replenishment' || k === 'infrastructure' ? 'siteScores' : 'weights' })),
    note: 'Low scores are normal. One store covers one corridor, not the whole city.', demo: true,
  })),
  'site.units': site((m, x) => ({
    title: `Parts ${x.name} can reach in time`, result: `${units(x.units)} a month`, formula: 'potential demand of every area inside the promise', working: x.served.length ? `${x.served.map((id) => units(m.areas.find((a) => a.id === id)?.potential ?? 0)).join(' + ')} = ${units(x.units)}` : 'No area is inside the promise.',
    inputs: x.served.map((id) => { const a = m.areas.find((y) => y.id === id)!; return { label: a.name, value: units(a.potential), ref: `area.potential:${id}` }; }), demo: true,
  })),
  'site.orders': site((_, x, s) => ({
    title: `Orders ${x.name} can expect in a month`, result: num(x.orders), formula: 'parts it can reach ÷ parts in one order', working: `${units(x.units)} ÷ ${s.unitsPerOrder} = ${num(x.orders)}`,
    inputs: [{ label: 'Parts it can reach', value: units(x.units), ref: `site.units:${x.id}` }, { label: 'Parts in one order', value: num(s.unitsPerOrder), assumption: 'unitsPerOrder' }], demo: true,
  })),
  'site.breakeven': site((_, x, s) => ({
    title: `Orders ${x.name} needs to pay for itself`, result: x.breakEven === null ? 'Can’t be reached' : `${num(x.breakEven)} a month`, formula: 'monthly cost ÷ (order value × margin − cost to deliver), rounded up',
    working: x.breakEven === null ? `Each order leaves ${rupees(perOrder(s))}. No number of orders covers the rent.` : `${rupees(x.fixedCost)} ÷ ${rupees(perOrder(s))} = ${num(x.breakEven)}`,
    inputs: [{ label: 'Monthly cost', value: rupees(x.fixedCost), assumption: 'siteCosts' }, { label: 'What one order leaves', value: rupees(perOrder(s)), ref: 'perOrder' }], demo: true,
  })),
  'site.contribution': site((_, x, s) => ({
    title: `What ${x.name} makes in a month`, result: rupees(x.contribution), formula: 'orders × what one order leaves − monthly cost', working: `${num(x.orders)} × ${rupees(perOrder(s))} − ${rupees(x.fixedCost)} = ${rupees(x.contribution)}`,
    inputs: [{ label: 'Orders', value: num(x.orders), ref: `site.orders:${x.id}` }, { label: 'What one order leaves', value: rupees(perOrder(s)), ref: 'perOrder' }, { label: 'Monthly cost', value: rupees(x.fixedCost), assumption: 'siteCosts' }], demo: true,
  })),
  'site.opening': site((m, x) => {
    const shelf = x.id === m.winner?.id ? m.winnerOpening : x.id === m.chosen?.id ? m.opening : [], here = x.id === m.chosen?.id, all = shelf.reduce((t, p) => t + p.openWith, 0);
    return { title: `On ${x.name}’s opening shelf`, result: `${num(all)} pieces`, formula: 'best scores first, until the next part doesn’t fit', working: shelf.length > 1 ? `${shelf.map((p) => num(p.openWith)).join(' + ')} = ${num(all)}` : undefined,
      inputs: [...shelf.map((p) => ({ label: p.name, value: num(p.openWith), ...(here ? { ref: `part.open:${p.sku}` } : {}) })), { label: 'Room in the store', value: num(x.capacity), ref: `site.capacity:${x.id}` }], demo: true };
  }),
  'site.capacity': site((_, x) => ({ title: `Room in ${x.name}`, result: `${num(x.capacity)} pieces`, formula: 'a starting number, not a sum', inputs: [{ label: 'Comes from', value: x.dropped ? 'our guess for a new store' : 'sites.csv' }], note: 'To change it, drop in your own sites.csv.', demo: true })),
  'site.cost': site((_, x) => ({ title: `What ${x.name} costs a month`, result: rupees(x.fixedCost), formula: 'a starting number, not a sum', inputs: [{ label: 'Change it', value: rupees(x.fixedCost), assumption: 'siteCosts' }], demo: true })),
  'site.safety': site((_, x) => {
    const room = x.breakEven !== null && x.orders >= x.breakEven && x.orders > 0;
    return { title: `How far ${x.name}’s orders could fall`, result: room ? percent(1 - x.breakEven! / x.orders) : 'No room at all', formula: '1 − orders to break even ÷ orders expected', working: room ? `1 − ${num(x.breakEven!)} ÷ ${num(x.orders)} = ${percent(1 - x.breakEven! / x.orders)}` : undefined,
      inputs: [{ label: 'Orders to break even', value: x.breakEven === null ? 'can’t be reached' : num(x.breakEven), ref: `site.breakeven:${x.id}` }, { label: 'Orders expected', value: num(x.orders), ref: `site.orders:${x.id}` }], demo: true };
  }),
  'site.minutes': site((m, x) => ({
    title: `Average time from ${x.name}`, result: mins(x.avgMinutes), formula: 'delivery time to every area, weighted by its demand', inputs: Object.values(x.reach).sort((a, b) => a.minutes - b.minutes).slice(0, 10).map((r) => ({ label: m.areas.find((a) => a.id === r.areaId)?.name ?? r.areaId, value: mins(r.minutes) })),
    note: 'Every area counts here, not only the ones inside the promise.', demo: true,
  })),
  'area.confirmed': area((_, a, s) => ({ title: `Ordered in ${a.name} in a month`, result: `${units(a.confirmed)} units`, formula: 'all units on orders marked confirmed', inputs: scaleLines(s), demo: true })),
  'area.missed': area((_, a, s) => ({ title: `Asked for in ${a.name} and never found`, result: `${units(a.unfulfilled)} units`, formula: 'all units on requests marked unfulfilled and checked', inputs: scaleLines(s), note: 'Searches, views and carts are never counted.', demo: true })),
  'area.recovered': area((_, a, s) => ({ title: `Missed orders we could win back in ${a.name}`, result: `${units(a.recovered)} units`, formula: 'missed units × share we could win back', working: `${units(a.unfulfilled)} × ${percent(s.recovery / 100)} = ${units(a.recovered)}`, inputs: [{ label: 'Missed units, checked', value: units(a.unfulfilled), ref: `area.missed:${a.id}` }, recoveryLine(s)], demo: true })),
  'area.buyers': area((_, a) => ({ title: `Who’s asking in ${a.name}`, result: a.buyers[0] && a.potential > 0 ? `${WHO[a.buyers[0].buyer]}, mostly` : 'Nobody', formula: 'each group’s parts ÷ all the parts wanted there', inputs: buyerLines(a.buyers), demo: true })),
  /** Written as area.part:<area>|<sku>. */
  'area.part': (m, id) => {
    const [areaId, sku] = id.split('|'), a = m.sums.areas.find((x) => x.id === areaId), p = m.parts.find((x) => x.sku === sku); if (!a || !p) return null; const { yes, no } = month(m, a.byPart.get(p.sku)), rate = m.settings.recovery / 100;
    return { title: `${p.name}: wanted in ${a.name} in a month`, result: units(yes + no * rate), formula: demandFormula, working: `${units(yes)} + (${units(no)} × ${percent(rate)}) = ${units(yes + no * rate)}`, inputs: [{ label: 'Confirmed units', value: units(yes) }, { label: 'Missed units, checked', value: units(no) }, recoveryLine(m.settings)], demo: true };
  },
  'part.city': part((m, p) => ({
    title: `${p.name}: wanted across the city in a month`, result: units(p.allUnits), formula: 'potential demand in every area, added up', inputs: m.sums.areas.map((a) => { const { yes, no } = month(m, a.byPart.get(p.sku)); return { label: a.name, n: yes + (no * m.settings.recovery) / 100, ref: `area.part:${a.id}|${p.sku}` }; }).filter((x) => x.n > 0).sort((a, b) => b.n - a.n).slice(0, 12).map(({ label, n, ref }) => ({ label, value: units(n), ref })), demo: true,
  })),
  'part.buyers': part((m, p) => ({ title: `Who wants ${p.name.toLowerCase()}`, result: p.buyers[0] && p.units > 0 ? `${WHO[p.buyers[0].buyer]}, mostly` : 'Nobody in reach', formula: `each group’s units ÷ all units ${m.chosen?.name ?? 'the store'} can reach`, inputs: buyerLines(p.buyers), demo: true })),
  /** Written as week.span:<first hour, 0 to 162>, Monday midnight first. */
  'week.span': (m, id) => {
    const h = Math.min(168 - WEEK_SPAN, Math.max(0, Math.round(Number(id)) || 0)), yes = spanSum(m.week.confirmed, h), back = spanSum(m.week.recovered, h);
    return { title: spanName(h), result: `${num1(yes + back)} parts`, formula: `parts asked for in these ${WEEK_SPAN} hours, averaged over the weeks in the file`, working: `${num1(yes)} + ${num1(back)} = ${num1(yes + back)}`, inputs: [{ label: 'Ordered', value: num1(yes) }, { label: 'Missed, and won back', value: num1(back) }, recoveryLine(m.settings)], demo: true };
  },
  faster: (m) => {
    const s = m.settings, left = Math.max(1, s.promise - m.handling), more = (s.speed * 5) / left;
    return { title: 'Five minutes faster in the store, or faster riders?', result: `${num1(more)} km/h`, formula: 'speed × 5 ÷ minutes left to ride', working: `${num(s.speed)} × 5 ÷ ${num(left)} = ${num1(more)} km/h`, inputs: [{ label: 'Speed', value: `${num(s.speed)} km/h`, assumption: 'speed' }, { label: 'Left to ride', value: mins(left), ref: 'handling' }], note: `Either one takes the reach from ${km(m.reachKm)} to ${km((((left + 5) / 60) * s.speed) / s.roadFactor)}.`, demo: false };
  },
  flip: () => ({ title: 'What would change the winner', result: 'The smallest nudge that does it', formula: 'move one number at a time until another site wins', inputs: [], note: 'Everything else stays as it is now. We try the weights, the times, the speed, each site’s cost and each area’s demand, and name whichever has to move least.', demo: true }),
  'part.units': part((m, p) => ({
    title: `${p.name}: wanted in a month`, result: units(p.units), formula: `potential demand in the areas ${m.chosen?.name ?? 'the store'} can reach`, inputs: p.areas.map((a) => ({ label: a.name, value: units(a.units) })), note: `${units(p.allUnits)} are wanted across the whole city.`, demo: true,
  })),
  'part.reorder': part((_, p) => ({
    title: `When to reorder ${p.name.toLowerCase()}`, result: `At ${num(p.reorderAt)} left`, formula: 'daily demand × days to restock + safety stock', working: `${num1(p.daily)} × ${num(p.leadDays)} + ${num(p.safetyStock)} = ${num(p.reorderAt)}`,
    inputs: [{ label: 'Wanted per day', value: num1(p.daily), ref: `part.units:${p.sku}` }, { label: 'Days to restock', value: num(p.leadDays) }, { label: 'Safety stock', value: num(p.safetyStock) }], demo: true,
  })),
  'part.open': part((_, p, s) => ({
    title: `${p.name}: how many to open with`, result: num(p.openWith), formula: 'reorder point + a few extra days of demand', working: `${num1(p.daily)} × ${num(p.leadDays)} + ${num(p.safetyStock)}, plus ${num1(p.daily)} × ${num(s.coverDays)} = ${num(p.openWith)}`,
    inputs: [{ label: 'Reorder point', value: num(p.reorderAt), ref: `part.reorder:${p.sku}` }, { label: 'Extra days', value: num(s.coverDays), assumption: 'coverDays' }], demo: true,
  })),
  'part.free': part((_, p) => ({ title: `${p.name}: free to sell today`, result: num(p.free), formula: 'on hand − reserved, never below zero', working: `${num(p.onHand)} − ${num(p.reserved)} = ${num(p.free)}`, inputs: [{ label: 'On hand', value: num(p.onHand) }, { label: 'Reserved', value: num(p.reserved) }], demo: true })),
  'part.profit': part((_, p) => ({
    title: `${p.name}: what it earns in a month`, result: rupees(p.profit), formula: 'units × (price − cost)', working: `${units(p.units)} × (${rupees(p.price)} − ${rupees(p.cost)}) = ${rupees(p.profit)}`, inputs: [{ label: 'Wanted in a month', value: units(p.units), ref: `part.units:${p.sku}` }, { label: 'Price', value: rupees(p.price) }, { label: 'Cost', value: rupees(p.cost) }], demo: true,
  })),
  'part.score': part((_, p, s) => ({
    title: `${p.name}’s place on the shelf`, result: `${num(p.score)} out of 100`, formula: 'each score × its weight, added up',
    inputs: PART_WEIGHT_KEYS.map((k) => ({ label: PART_WEIGHT_NAME[k][0]!.toUpperCase() + PART_WEIGHT_NAME[k].slice(1), value: `${num(p.scores[k])} × ${s.partWeights[k]}%`, assumption: 'partWeights' })), demo: true,
  })),
  'part.class': part((_, p) => ({ title: `Why ${p.name.toLowerCase()} is class ${p.cls}`, result: `${percent(p.share)} of value`, formula: 'A is the first 80% of value, B the next 15%, C the rest', working: `${units(p.units)} × ${rupees(p.price)} = ${lakh(p.revenue)} a month`, inputs: [{ label: 'Wanted in a month', value: units(p.units), ref: `part.units:${p.sku}` }, { label: 'Price', value: rupees(p.price) }], demo: true })),
  'order.score': order((_, o) => ({
    title: `${o.id}’s score`, result: `${num(o.score)}, which is ${o.bandName}`, formula: '60% urgency + 40% cart value', working: `${o.urgency} × 0.6 + ${o.cart} × 0.4 = ${num1(o.score)}`,
    inputs: [{ label: `Needed in ${num(o.requiredMinutes)} min`, value: `urgency ${o.urgency}` }, { label: `Cart of ${rupees(o.cartValue)}`, value: `cart score ${o.cart}` }], note: 'The score never looks at whether the order can be done. That check is separate.', demo: true,
  })),
  'order.time': order((m, o, s) => ({
    title: `Getting ${o.id} there`, result: mins(o.needMinutes), formula: 'processing + picking + waiting + travel', working: `${num(s.processing)} + ${num(s.picking)} + ${num(s.dispatchWait)} + ${num1(o.needMinutes - m.handling)} = ${num1(o.needMinutes)} min`,
    inputs: [...handlingLines(s), { label: `Travel, ${km(o.km)} in a straight line`, value: mins(o.needMinutes - m.handling), assumption: 'speed' }, { label: 'Would arrive', value: clock(o.arrivesAt) }, { label: 'Needed by', value: clock(o.deadline) }], demo: true,
  })),
};

export const explain = (ref: string, m: Model): Explanation | null => {
  const cut = ref.indexOf(':');
  const make = MAKERS[cut < 0 ? ref : ref.slice(0, cut)];
  return make ? make(m, cut < 0 ? '' : ref.slice(cut + 1)) : null;
};
export const EXPLAINABLE = Object.keys(MAKERS);

/** Plain sentences for an order that can't simply go. Always words, never colour alone. */
export const orderProblem = (o: OrderModel, now: number): string[] => o.problems.map((p) => {
  if (p === 'late') return `Already late. It was due at ${clock(o.deadline)}.`;
  if (p === 'cant_make_it') return now === o.createdAt || o.needMinutes > o.requiredMinutes
    ? `Can’t make it. We need ${mins(o.needMinutes)}, they gave us ${num(o.requiredMinutes)}.` : `Can’t make it. It would arrive at ${clock(o.arrivesAt)}, due ${clock(o.deadline)}.`;
  if (p === 'no_stock') return `Not in stock. ${list(o.lines.filter((l) => l.free < l.quantity).map((l) => `${num(l.quantity)} wanted, ${l.free === 0 ? 'none' : num(l.free)} free`))}.`;
  return 'No store to send it from yet.';
});
export { served as servedNames };
export const scaleNote = (s: Settings): boolean => monthlyScale(s) !== 1;
