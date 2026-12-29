/**
 * The case document's formulas, and nothing else.
 * Pure functions: no state, no rounding unless the rule says so.
 */
import type { PartWeightKey, PartWeights, WeightKey, Weights } from './types';

/** Confirmed units + (verified unfulfilled units × recovery rate). Rate is 0 to 1. */
export const potentialDemand = (confirmed: number, unfulfilled: number, recoveryRate: number): number =>
  confirmed + unfulfilled * recoveryRate;

/** On hand − reserved, never below zero. */
export const freeStock = (onHand: number, reserved: number): number => Math.max(0, onHand - reserved);

/** Daily demand × lead time in days + safety stock. */
export const reorderPoint = (dailyDemand: number, leadDays: number, safetyStock: number): number =>
  dailyDemand * leadDays + safetyStock;

/** Processing + picking + dispatch wait + travel, in minutes. */
export const deliveryMinutes = (processing: number, picking: number, dispatchWait: number, travel: number): number =>
  processing + picking + dispatchWait + travel;

export const urgencyScore = (requiredMinutes: number): number =>
  requiredMinutes <= 30 ? 100 : requiredMinutes <= 60 ? 80 : requiredMinutes <= 120 ? 50 : 25;

export const cartScore = (cartValue: number): number =>
  cartValue > 10_000 ? 100 : cartValue > 5_000 ? 75 : cartValue > 2_000 ? 50 : 25;

/** 60% urgency + 40% cart value. Worked in whole hundredths so 70 is exactly 70. */
export const priorityScore = (cartValue: number, requiredMinutes: number): number =>
  (60 * urgencyScore(requiredMinutes) + 40 * cartScore(cartValue)) / 100;

export type Band = 'P1' | 'P2' | 'P3' | 'P4';
export const priorityBand = (score: number): Band => (score >= 85 ? 'P1' : score >= 65 ? 'P2' : score >= 40 ? 'P3' : 'P4');

export interface Queued {
  id: string;
  score: number;
  createdAt: number;
  deadline: number;
}
/** Highest score first. Ties: earliest deadline, then earliest order, then order ID. */
export const compareQueue = (a: Queued, b: Queued): number =>
  b.score - a.score || a.deadline - b.deadline || a.createdAt - b.createdAt || a.id.localeCompare(b.id, 'en', { numeric: true });

/** What one order leaves after its own costs. Margin is 0 to 1. */
export const contributionPerOrder = (orderValue: number, margin: number, variableCost: number): number =>
  orderValue * margin - variableCost;

/** Fixed cost ÷ contribution per order, rounded up. `null` when an order earns nothing, so it can't be reached. */
export const breakEvenOrders = (fixedCost: number, orderValue: number, margin: number, variableCost: number): number | null => {
  const each = contributionPerOrder(orderValue, margin, variableCost);
  if (!(each > 0)) return null;
  // Guard against 720.0000000001 becoming 721.
  return Math.ceil(Number((fixedCost / each).toFixed(6)));
};

export const monthlyContribution = (
  orders: number, orderValue: number, margin: number, variableCost: number, fixedCost: number,
): number => orders * contributionPerOrder(orderValue, margin, variableCost) - fixedCost;

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));

/** 100 at `best` or lower, 0 at `worst` or higher, a straight line between. */
export const lowerIsBetter = (value: number, best: number, worst: number): number =>
  worst <= best ? (value <= best ? 100 : 0) : clamp(((worst - value) / (worst - best)) * 100, 0, 100);

export const WEIGHT_KEYS: WeightKey[] = ['demand', 'delivery', 'revenue', 'cost', 'replenishment', 'infrastructure'];
export const PART_WEIGHT_KEYS: PartWeightKey[] = ['demand', 'margin', 'stops', 'lead', 'space'];

export const weightedScore = <K extends string>(scores: Record<K, number>, weights: Record<K, number>, keys: K[]): number =>
  keys.reduce((sum, k) => sum + scores[k] * weights[k], 0) / 100;

export const locationScore = (scores: Weights, weights: Weights): number => weightedScore(scores, weights, WEIGHT_KEYS);
export const partScore = (scores: PartWeights, weights: PartWeights): number => weightedScore(scores, weights, PART_WEIGHT_KEYS);

export type PartClass = 'A' | 'B' | 'C';
/**
 * A = first 80% of value, B = next 15%, C = the rest.
 * The part that crosses a line belongs to the class it started in, so there is always at least one A.
 */
export const classify = <T extends { value: number; key: string }>(items: T[]): Map<string, { cls: PartClass; shareBefore: number; share: number }> => {
  const total = items.reduce((s, i) => s + i.value, 0);
  const out = new Map<string, { cls: PartClass; shareBefore: number; share: number }>();
  let before = 0;
  for (const item of [...items].sort((a, b) => b.value - a.value || a.key.localeCompare(b.key))) {
    const shareBefore = total > 0 ? Number((before / total).toFixed(9)) : 1;
    const cls: PartClass = total <= 0 || item.value <= 0 ? 'C' : shareBefore < 0.8 ? 'A' : shareBefore < 0.95 ? 'B' : 'C';
    out.set(item.key, { cls, shareBefore, share: total > 0 ? item.value / total : 0 });
    before += item.value;
  }
  return out;
};

/**
 * Set one weight and let the others share what is left in the proportions they already had.
 * Whole numbers in, whole numbers out, always exactly 100.
 */
export const setWeight = <K extends string>(weights: Record<K, number>, key: K, value: number, keys: K[]): Record<K, number> => {
  const next = { ...weights };
  const v = clamp(Math.round(value), 0, 100);
  const others = keys.filter((k) => k !== key);
  const room = 100 - v;
  const sum = others.reduce((s, k) => s + weights[k], 0);
  const raw = others.map((k) => (sum > 0 ? (weights[k] / sum) * room : room / others.length));
  const floors = raw.map(Math.floor);
  let left = room - floors.reduce((a, b) => a + b, 0);
  const order = raw.map((r, i) => ({ i, frac: r - floors[i]! })).sort((a, b) => b.frac - a.frac || a.i - b.i);
  for (const { i } of order) { if (left <= 0) break; floors[i]!++; left--; }
  next[key] = v;
  others.forEach((k, i) => { next[k] = floors[i]!; });
  return next;
};
