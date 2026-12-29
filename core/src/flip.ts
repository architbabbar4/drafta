/** Finds the smallest single change that would hand the win to a different site. */
import type { Settings, WeightKey } from './types';
import { setWeight, WEIGHT_KEYS } from './maths';
import { rankSites, type Model, type Sums } from './model';
import type { Site } from './types';
import { lakh, mins, num, percent } from './format';

export const WEIGHT_NAME: Record<WeightKey, string> = { demand: 'demand', delivery: 'delivery time', revenue: 'revenue', cost: 'monthly cost', replenishment: 'easy restocking', infrastructure: 'the building' };

export interface Flip { id: string; from: number; to: number; newWinner: string; /** 1 = a believable nudge. Bigger is less likely. */ effort: number; sentence: string }

/** Walks outward from the current value and stops at the first one that changes the winner. */
const walk = (from: number, step: number, lo: number, hi: number, test: (v: number) => string | null) => {
  const tidy = (v: number) => Number(v.toFixed(6));
  for (let i = 1; from + i * step <= hi || from - i * step >= lo; i++) {
    for (const v of [tidy(from + i * step), tidy(from - i * step)]) {
      if (v < lo || v > hi) continue;
      const w = test(v);
      if (w) return { to: v, newWinner: w };
    }
  }
  return null;
};

export const findFlips = (model: Model, sites: Site[]): Flip[] => {
  const { winner, runnerUp, settings: s, sums } = model;
  if (!winner || !runnerUp) return [];
  const beaten = (list: ReturnType<typeof rankSites>) => (list[0] && list[0].id !== winner.id ? list[0].name : null);
  const using = (patch: Partial<Settings>, useSites = sites, adjust?: (id: string) => number, sum: Sums = sums) => beaten(rankSites(sum, useSites, { ...s, ...patch }, adjust));
  const out: Flip[] = [];
  const add = (id: string, from: number, unit: number, hit: ReturnType<typeof walk>, say: (to: number, who: string) => string) => {
    if (hit) out.push({ id, from, to: hit.to, newWinner: hit.newWinner, effort: Math.abs(hit.to - from) / unit, sentence: say(hit.to, hit.newWinner) });
  };
  add('promise', s.promise, 15, walk(s.promise, 1, 20, 180, (v) => using({ promise: v })), (v, w) => `If the promise ${v > s.promise ? 'stretched' : 'shrank'} to ${mins(v)}, ${w} would win.`);
  add('picking', s.picking, 5, walk(s.picking, 1, 0, 60, (v) => using({ picking: v })), (v, w) => `If picking took ${mins(v)} instead of ${num(s.picking)}, ${w} would win.`);
  add('speed', s.speed, 5, walk(s.speed, 1, 6, 60, (v) => using({ speed: v })), (v, w) => `If riders averaged ${num(v)} km/h instead of ${num(s.speed)}, ${w} would win.`);
  add('recovery', s.recovery, 20, walk(s.recovery, 5, 0, 100, (v) => using({ recovery: v })), (v, w) => `If we won back ${percent(v / 100)} of missed orders instead of ${percent(s.recovery / 100)}, ${w} would win.`);
  for (const k of WEIGHT_KEYS) {
    add(`weight.${k}`, s.weights[k], 10, walk(s.weights[k], 1, 0, 100, (v) => using({ weights: setWeight(s.weights, k, v, WEIGHT_KEYS) })),
      (v, w) => `If ${WEIGHT_NAME[k]} counted for ${num(v)} points instead of ${num(s.weights[k])}, ${w} would win.`);
  }
  const cost = (id: string, v: number) => sites.map((x) => (x.id === id ? { ...x, fixedCost: v } : x));
  add('cost.winner', winner.fixedCost, 100_000, walk(winner.fixedCost, 10_000, winner.fixedCost, 2_000_000, (v) => using({}, cost(winner.id, v))),
    (v, w) => `If ${winner.name} cost ${lakh(v)} a month instead of ${lakh(winner.fixedCost)}, ${w} would win.`);
  add('cost.runner', runnerUp.fixedCost, 100_000, walk(runnerUp.fixedCost, 10_000, 0, runnerUp.fixedCost, (v) => using({}, cost(runnerUp.id, v))),
    (v, w) => `If ${runnerUp.name} cost ${lakh(v)} a month instead of ${lakh(runnerUp.fixedCost)}, ${w} would win.`);
  const near = new Set(winner.served);
  add('demand.winner', 100, 20, walk(100, 1, 0, 100, (v) => using({}, sites, (id) => (near.has(id) ? v / 100 : 1))),
    (v, w) => `If demand around ${winner.name} were ${percent((100 - v) / 100)} lower, ${w} would win.`);
  return out.sort((a, b) => a.effort - b.effort);
};

/** How far demand could fall before the winner stops paying for itself. Null if it never pays. */
export const safetyMargin = (model: Model): number | null => {
  const w = model.winner;
  return !w || w.breakEven === null || w.orders <= 0 || w.orders < w.breakEven ? null : 1 - w.breakEven / w.orders;
};
