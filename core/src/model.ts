/** Turns data + settings into the four answers. Nothing here knows which site or part should win. */
import type { Buyer, Dataset, PartWeights, Part, Settings, Site, Weights } from './types';
import {
  breakEvenOrders, cartScore, classify, compareQueue, contributionPerOrder, deliveryMinutes, freeStock, locationScore, lowerIsBetter,
  monthlyContribution, partScore, potentialDemand, priorityBand, priorityScore, reorderPoint, urgencyScore, type Band, type PartClass,
} from './maths';
import { reachKm, straightLineKm, toMap, travelMinutes } from './geo';
import { hourOfWeek } from './format';
import { slug } from './csv';
import places from '../map-data/places.json';

const EPS = 1e-9;
/** Averaging a thousand equal coordinates drifts by a hair. Seven decimals is about a centimetre. */
const centimetre = (deg: number) => Math.round(deg * 1e7) / 1e7;
const BUYERS: Buyer[] = ['fleet', 'workshop', 'retailer'];
const KANNADA = new Map(places.areas.map((a) => [a.name.toLowerCase(), a.kn]));
export const BAND_NAME: Record<Band, string> = { P1: 'Urgent', P2: 'High', P3: 'Normal', P4: 'Low' };

interface Pair { confirmed: number; unfulfilled: number }
/** Raw monthly sums per area, before growth and recovery. Rebuilt only when the data changes. */
export interface AreaSum extends Pair {
  id: string; name: string; kn?: string; lat: number; lng: number; x: number; z: number;
  byPart: Map<string, Pair>; byBuyer: Record<Buyer, Pair>; byPartBuyer: Map<string, Record<Buyer, Pair>>;
  value: Pair;
}
export interface Sums { areas: AreaSum[]; week: { confirmed: number[]; unfulfilled: number[] }; ignored: number; orphaned: number; spanDays: number }

export const summarise = (data: Pick<Dataset, 'demand' | 'parts'>): Sums => {
  const price = new Map(data.parts.map((p) => [p.sku, p.price]));
  const areas = new Map<string, AreaSum & { n: number; la: number; ln: number }>();
  const week = { confirmed: new Array<number>(168).fill(0), unfulfilled: new Array<number>(168).fill(0) };
  let ignored = 0, orphaned = 0, first = Infinity, last = -Infinity;
  const pair = (): Pair => ({ confirmed: 0, unfulfilled: 0 });
  const buyers = () => ({ fleet: pair(), workshop: pair(), retailer: pair() });
  for (const e of data.demand) {
    const id = slug(e.area);
    let a = areas.get(id);
    if (!a) {
      a = { id, name: e.area, kn: KANNADA.get(e.area.toLowerCase()), lat: 0, lng: 0, x: 0, z: 0, confirmed: 0, unfulfilled: 0, byPart: new Map(), byBuyer: buyers(), byPartBuyer: new Map(), value: pair(), n: 0, la: 0, ln: 0 };
      areas.set(id, a);
    }
    a.n++; a.la += e.lat; a.ln += e.lng;
    if (e.kind === 'ignored') { ignored++; continue; }
    const p = price.get(e.sku);
    if (p === undefined) { orphaned++; continue; }
    const k = e.kind;
    a[k] += e.quantity; a.value[k] += e.quantity * p; a.byBuyer[e.buyer][k] += e.quantity;
    if (!a.byPart.has(e.sku)) { a.byPart.set(e.sku, pair()); a.byPartBuyer.set(e.sku, buyers()); }
    a.byPart.get(e.sku)![k] += e.quantity; a.byPartBuyer.get(e.sku)![e.buyer][k] += e.quantity;
    week[k][hourOfWeek(e.at)]! += e.quantity;
    first = Math.min(first, e.at); last = Math.max(last, e.at);
  }
  const spanDays = first <= last ? Math.floor(last / 1440) - Math.floor(first / 1440) + 1 : 0;
  // A typical week: divide by how many Mondays, Tuesdays and so on the file really has.
  const seen = new Array<number>(7).fill(0);
  for (let d = 0; d < spanDays; d++) seen[Math.floor(hourOfWeek((Math.floor(first / 1440) + d) * 1440) / 24)]!++;
  for (const k of ['confirmed', 'unfulfilled'] as const) week[k] = week[k].map((v, h) => v / Math.max(1, seen[Math.floor(h / 24)]!));
  const out = [...areas.values()].map(({ n, la, ln, ...a }) => { const lat = centimetre(la / n), lng = centimetre(ln / n); return { ...a, lat, lng, ...toMap({ lat, lng }) }; });
  return { areas: out, week, ignored, orphaned, spanDays };
};

export interface Reach { areaId: string; km: number; minutes: number; served: boolean }
export interface SiteModel extends Site {
  x: number; z: number; rank: number; score: number; scores: Weights; reach: Record<string, Reach>; served: string[];
  units: number; revenue: number; avgMinutes: number; orders: number; contribution: number; breakEven: number | null; paysBack: boolean;
}

export const monthlyScale = (s: Settings): number => (30 / s.daysCovered) * (1 + s.growth / 100);
export const handling = (s: Settings): number => s.processing + s.picking + s.dispatchWait;

/** Scores every site. Cheap enough to run a thousand times while looking for tipping points. */
export const rankSites = (sums: Sums, sites: Site[], s: Settings, adjust?: (areaId: string) => number): SiteModel[] => {
  const scale = monthlyScale(s), rate = s.recovery / 100;
  const areas = sums.areas.map((a) => {
    const f = scale * (adjust ? adjust(a.id) : 1);
    return { a, units: potentialDemand(a.confirmed, a.unfulfilled, rate) * f, revenue: potentialDemand(a.value.confirmed, a.value.unfulfilled, rate) * f };
  });
  const totalUnits = areas.reduce((t, a) => t + a.units, 0), totalRevenue = areas.reduce((t, a) => t + a.revenue, 0);
  const out = sites.map((site): SiteModel => {
    const reach: Record<string, Reach> = {}, served: string[] = [];
    let units = 0, revenue = 0, weighted = 0;
    for (const { a, units: u, revenue: r } of areas) {
      const km = straightLineKm(site, a);
      const minutes = deliveryMinutes(s.processing, s.picking, s.dispatchWait, travelMinutes(km, s.roadFactor, s.speed));
      const ok = minutes <= s.promise + EPS;
      reach[a.id] = { areaId: a.id, km, minutes, served: ok };
      weighted += minutes * u;
      if (ok) { served.push(a.id); units += u; revenue += r; }
    }
    const avgMinutes = totalUnits > 0 ? weighted / totalUnits : NaN;
    const scores: Weights = {
      demand: totalUnits > 0 ? (units / totalUnits) * 100 : 0,
      delivery: totalUnits > 0 ? lowerIsBetter(avgMinutes, s.timeBest, s.timeWorst) : 0,
      revenue: totalRevenue > 0 ? (revenue / totalRevenue) * 100 : 0,
      cost: lowerIsBetter(site.fixedCost, s.costBest, s.costWorst),
      replenishment: site.replenishment, infrastructure: site.infrastructure,
    };
    const orders = Math.round(units / s.unitsPerOrder), margin = s.margin / 100;
    const breakEven = breakEvenOrders(site.fixedCost, s.orderValue, margin, s.variableCost);
    return {
      ...site, ...toMap(site), rank: 0, scores, score: locationScore(scores, s.weights), reach, served, units, revenue, avgMinutes, orders,
      contribution: monthlyContribution(orders, s.orderValue, margin, s.variableCost, site.fixedCost), breakEven, paysBack: breakEven !== null && orders >= breakEven,
    };
  });
  out.sort((a, b) => b.score - a.score || b.units - a.units || a.fixedCost - b.fixedCost || a.name.localeCompare(b.name));
  out.forEach((site, i) => { site.rank = i + 1; });
  return out;
};

export interface AreaModel {
  id: string; name: string; kn?: string; lat: number; lng: number; x: number; z: number;
  confirmed: number; unfulfilled: number; recovered: number; potential: number; revenue: number; share: number;
  topParts: { sku: string; name: string; units: number }[]; buyers: { buyer: Buyer; units: number; share: number }[];
  /** From the chosen store. */
  reach: Reach | null;
}
export interface PartModel extends Part {
  units: number; allUnits: number; daily: number; revenue: number; profit: number; marginPct: number; cls: PartClass; share: number;
  scores: PartWeights; score: number; rank: number; reorderAt: number; openWith: number; free: number; stocked: boolean; byBike: boolean;
  buyers: { buyer: Buyer; units: number; share: number }[]; areas: { id: string; name: string; units: number }[];
}
export interface OrderModel {
  id: string; customer: string; area: string; areaId: string; createdAt: number; deadline: number; requiredMinutes: number;
  lines: { sku: string; name: string; quantity: number; price: number; free: number }[];
  cartValue: number; urgency: number; cart: number; score: number; band: Band; bandName: string; position: number;
  weightKg: number; byBike: boolean; km: number; needMinutes: number; arrivesAt: number;
  inStock: boolean; onTime: boolean; alreadyLate: boolean; ready: boolean; problems: ('late' | 'cant_make_it' | 'no_stock' | 'no_store')[]; stuck: boolean; movedUp: boolean;
}
export interface Model {
  settings: Settings; sums: Sums; areas: AreaModel[]; sites: SiteModel[]; winner: SiteModel | null; runnerUp: SiteModel | null; chosen: SiteModel | null;
  noAnswer: 'no-sites' | 'no-demand' | null; parts: PartModel[]; opening: PartModel[]; openingUnits: number; winnerParts: PartModel[]; winnerOpening: PartModel[];
  orders: OrderModel[]; now: number; /** Who buys, across the whole city. Every buyer is a business. */ buyers: AreaModel['buyers'];
  totals: { confirmed: number; unfulfilled: number; recovered: number; potential: number; revenue: number; ignored: number };
  handling: number; reachKm: number; week: { confirmed: number[]; recovered: number[] };
}

const partsFor = (sums: Sums, parts: Part[], site: SiteModel | null, s: Settings): PartModel[] => {
  const scale = monthlyScale(s), rate = s.recovery / 100, value = (p?: Pair) => (p ? potentialDemand(p.confirmed, p.unfulfilled, rate) * scale : 0);
  const served = new Set(site?.served ?? []);
  const inReach = sums.areas.filter((a) => served.has(a.id));
  const rows = parts.map((p) => {
    const units = inReach.reduce((t, a) => t + value(a.byPart.get(p.sku)), 0);
    const buyers = BUYERS.map((buyer) => ({ buyer, units: inReach.reduce((t, a) => t + value(a.byPartBuyer.get(p.sku)?.[buyer]), 0), share: 0 }));
    buyers.forEach((b) => { b.share = units > 0 ? b.units / units : 0; });
    return { p, units, buyers: buyers.sort((a, b) => b.units - a.units), allUnits: sums.areas.reduce((t, a) => t + value(a.byPart.get(p.sku)), 0),
      areas: inReach.map((a) => ({ id: a.id, name: a.name, units: value(a.byPart.get(p.sku)) })).filter((a) => a.units > 0).sort((a, b) => b.units - a.units) };
  });
  const top = (f: (r: (typeof rows)[number]) => number) => Math.max(0, ...rows.map(f));
  const marginOf = (p: Part) => (p.price > 0 ? Math.max(0, (p.price - p.cost) / p.price) : 0);
  const maxUnits = top((r) => r.units), maxMargin = top((r) => marginOf(r.p)), maxLead = top((r) => r.p.leadDays), maxKg = top((r) => r.p.weightKg);
  const classes = classify(rows.map((r) => ({ key: r.p.sku, value: r.units * r.p.price })));
  const share = (v: number, max: number) => (max > 0 ? (v / max) * 100 : 0);
  const out = rows.map(({ p, units, allUnits, buyers, areas }): PartModel => {
    const scores: PartWeights = { demand: share(units, maxUnits), margin: share(marginOf(p), maxMargin), stops: p.stopsVehicle ? 100 : 0, lead: share(p.leadDays, maxLead), space: 100 - share(p.weightKg, maxKg) };
    const daily = units / 30, reorderAt = reorderPoint(daily, p.leadDays, p.safetyStock);
    return {
      ...p, units, allUnits, daily, revenue: units * p.price, profit: units * (p.price - p.cost), marginPct: (p.price - p.cost) / p.price, cls: classes.get(p.sku)!.cls, share: classes.get(p.sku)!.share,
      scores, score: partScore(scores, s.partWeights), rank: 0, reorderAt: Math.ceil(reorderAt - EPS), openWith: units > 0 ? Math.ceil(reorderAt + daily * s.coverDays - EPS) : 0, free: freeStock(p.onHand, p.reserved),
      stocked: false, byBike: p.weightKg <= s.bikeMaxKg, buyers, areas,
    };
  }).sort((a, b) => b.score - a.score || b.revenue - a.revenue || a.sku.localeCompare(b.sku));
  let room = site?.capacity ?? 0, open = true;
  out.forEach((p, i) => { // load in rank order until the next part doesn't fit
    p.rank = i + 1;
    if (p.units <= 0) return;
    if (open && p.openWith <= room) { p.stocked = true; room -= p.openWith; } else open = false;
  });
  return out;
};

export const DEFAULT_NOW = Date.UTC(2026, 11, 16) / 60_000 + 320; // 5:20 am

const queueFor = (data: Dataset, sums: Sums, store: SiteModel | null, s: Settings): { orders: OrderModel[]; now: number } => {
  const now = data.orders.length ? Math.max(...data.orders.map((o) => o.createdAt)) : DEFAULT_NOW;
  const parts = new Map(data.parts.map((p) => [p.sku, p])), areaBy = new Map(sums.areas.map((a) => [slug(a.name), a]));
  const siteBy = new Map(data.sites.map((x) => [x.id, x])), stuck = new Set(data.stuckOrderIds);
  const groups = new Map<string, typeof data.orders>();
  for (const l of data.orders) { const g = groups.get(l.orderId); if (g) g.push(l); else groups.set(l.orderId, [l]); }
  const orders = [...groups.entries()].map(([id, lines]): OrderModel => {
    const head = lines[0]!, createdAt = Math.min(...lines.map((l) => l.createdAt)), requiredMinutes = Math.min(...lines.map((l) => l.requiredMinutes));
    const areaId = slug(head.area), where = areaBy.get(areaId) ?? siteBy.get(areaId);
    const wanted = new Map<string, number>();
    lines.forEach((l) => wanted.set(l.sku, (wanted.get(l.sku) ?? 0) + l.quantity));
    const detail = [...wanted].map(([sku, quantity]) => { const p = parts.get(sku); return { sku, name: p?.name ?? sku, quantity, price: p?.price ?? 0, free: p ? freeStock(p.onHand, p.reserved) : 0 }; });
    const cartValue = detail.reduce((t, l) => t + l.price * l.quantity, 0), weightKg = detail.reduce((t, l) => t + (parts.get(l.sku)?.weightKg ?? 0) * l.quantity, 0);
    const km = store && where ? straightLineKm(store, where) : Infinity;
    const needMinutes = deliveryMinutes(s.processing, s.picking, s.dispatchWait, travelMinutes(km, s.roadFactor, s.speed));
    const deadline = createdAt + requiredMinutes, arrivesAt = now + needMinutes, score = priorityScore(cartValue, requiredMinutes), band = priorityBand(score);
    const inStock = detail.every((l) => l.free >= l.quantity), alreadyLate = deadline < now - EPS, onTime = arrivesAt <= deadline + EPS;
    const problems: OrderModel['problems'] = [];
    if (!store) problems.push('no_store'); else if (alreadyLate) problems.push('late'); else if (!onTime) problems.push('cant_make_it');
    if (!inStock) problems.push('no_stock');
    return { id, customer: head.customer, area: head.area, areaId, createdAt, deadline, requiredMinutes, lines: detail, cartValue, urgency: urgencyScore(requiredMinutes), cart: cartScore(cartValue), score, band, bandName: BAND_NAME[band],
      position: 0, weightKg, byBike: weightKg <= s.bikeMaxKg, km, needMinutes, arrivesAt, inStock, onTime, alreadyLate, ready: problems.length === 0, problems, stuck: stuck.has(id), movedUp: false };
  }).sort(compareQueue);
  if (s.stuckFirst) { // the proposed switch: position changes, scores don't
    const before = new Map(orders.map((o, i) => [o.id, i]));
    orders.sort((a, b) => Number(b.stuck) - Number(a.stuck) || before.get(a.id)! - before.get(b.id)!);
    orders.forEach((o, i) => { o.movedUp = o.stuck && i < before.get(o.id)!; });
  }
  orders.forEach((o, i) => { o.position = i + 1; });
  return { orders, now };
};

let cache: { demand: unknown; parts: unknown; sums: Sums } | null = null;
export const summariseCached = (data: Dataset): Sums => {
  if (cache?.demand !== data.demand || cache.parts !== data.parts) cache = { demand: data.demand, parts: data.parts, sums: summarise(data) };
  return cache.sums;
};

export const compute = (data: Dataset, s: Settings, selectedSiteId: string | null = null): Model => {
  const sums = summariseCached(data), scale = monthlyScale(s), rate = s.recovery / 100;
  const sites = rankSites(sums, data.sites, s);
  const raw = sums.areas.reduce((t, a) => ({ confirmed: t.confirmed + a.confirmed * scale, unfulfilled: t.unfulfilled + a.unfulfilled * scale, revenue: t.revenue + potentialDemand(a.value.confirmed, a.value.unfulfilled, rate) * scale }), { confirmed: 0, unfulfilled: 0, revenue: 0 });
  const potential = potentialDemand(raw.confirmed, raw.unfulfilled, rate);
  const noAnswer = !sites.length ? 'no-sites' : potential <= 0 ? 'no-demand' : null;
  const winner = noAnswer ? null : sites[0]!, runnerUp = noAnswer ? null : (sites[1] ?? null);
  const chosen = sites.find((x) => x.id === selectedSiteId) ?? winner ?? sites[0] ?? null;
  const names = new Map(data.parts.map((p) => [p.sku, p.name]));
  const areas = sums.areas.map((a): AreaModel => {
    const units = (p: Pair) => potentialDemand(p.confirmed, p.unfulfilled, rate) * scale, total = units(a);
    return {
      id: a.id, name: a.name, kn: a.kn, lat: a.lat, lng: a.lng, x: a.x, z: a.z, confirmed: a.confirmed * scale, unfulfilled: a.unfulfilled * scale, recovered: a.unfulfilled * scale * rate,
      potential: total, revenue: units(a.value), share: potential > 0 ? total / potential : 0,
      topParts: [...a.byPart].map(([sku, p]) => ({ sku, name: names.get(sku) ?? sku, units: units(p) })).sort((x, y) => y.units - x.units).slice(0, 5),
      buyers: BUYERS.map((buyer) => ({ buyer, units: units(a.byBuyer[buyer]), share: total > 0 ? units(a.byBuyer[buyer]) / total : 0 })).sort((x, y) => y.units - x.units), reach: chosen?.reach[a.id] ?? null,
    };
  }).sort((a, b) => b.potential - a.potential || a.name.localeCompare(b.name));
  const parts = partsFor(sums, data.parts, chosen, s), winnerParts = chosen?.id === winner?.id ? parts : partsFor(sums, data.parts, winner, s);
  const opening = parts.filter((p) => p.stocked), growth = 1 + s.growth / 100;
  const buyers = BUYERS.map((buyer) => { const units = areas.reduce((t, x) => t + (x.buyers.find((b) => b.buyer === buyer)?.units ?? 0), 0); return { buyer, units, share: potential > 0 ? units / potential : 0 }; }).sort((x, y) => y.units - x.units);
  return {
    settings: s, sums, areas, buyers, sites, winner, runnerUp, chosen, noAnswer, parts, opening, openingUnits: opening.reduce((t, p) => t + p.openWith, 0), winnerParts, winnerOpening: winnerParts.filter((p) => p.stocked),
    ...queueFor(data, sums, chosen, s), totals: { ...raw, recovered: raw.unfulfilled * rate, potential, ignored: sums.ignored }, handling: handling(s), reachKm: reachKm(s.promise, handling(s), s.roadFactor, s.speed),
    week: { confirmed: sums.week.confirmed.map((v) => v * growth), recovered: sums.week.unfulfilled.map((v) => v * growth * rate) },
  };
};

/** What one order needs before the bike moves and after. Used by the "half the hour is gone" line. */
export const perOrder = (s: Settings): number => contributionPerOrder(s.orderValue, s.margin / 100, s.variableCost);
