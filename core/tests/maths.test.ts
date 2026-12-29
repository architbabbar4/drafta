import { describe, expect, it } from 'vitest';
import {
  breakEvenOrders, cartScore, classify, compareQueue, contributionPerOrder, deliveryMinutes, freeStock, lowerIsBetter,
  monthlyContribution, potentialDemand, priorityBand, priorityScore, reorderPoint, setWeight, urgencyScore, WEIGHT_KEYS,
} from '../src/maths';
import { reachKm, straightLineKm } from '../src/geo';

describe("the brief's required results", () => {
  it.each([
    [12_000, 90, 70], [6_000, 25, 90], [1_500, 20, 70], [8_000, 180, 45],
  ])('₹%i cart in %i min scores %i', (cart, min, score) => expect(priorityScore(cart, min)).toBe(score));

  it('queues the four test orders 25, 20, 90, 180', () => {
    const q = [[12_000, 90], [6_000, 25], [1_500, 20], [8_000, 180]].map(([cart, min], i) => ({
      id: `O-${i + 1}`, score: priorityScore(cart!, min!), createdAt: 0, deadline: min!, min: min!,
    }));
    expect(q.sort(compareQueue).map((o) => o.min)).toEqual([25, 20, 90, 180]);
  });

  it('300 confirmed + 100 unfulfilled at 50% is 350', () => expect(potentialDemand(300, 100, 0.5)).toBe(350));
  it('25 on hand, 8 reserved leaves 17 free', () => expect(freeStock(25, 8)).toBe(17));
  it('5 a day × 4 days + 10 safety reorders at 30', () => expect(reorderPoint(5, 4, 10)).toBe(30));
  it('10 + 15 + 5 + 30 min is 60 min', () => expect(deliveryMinutes(10, 15, 5, 30)).toBe(60));
  it('1,200 orders leave ₹3,00,000 and break even at 720', () => {
    expect(monthlyContribution(1_200, 3_500, 0.25, 250, 450_000)).toBe(300_000);
    expect(breakEvenOrders(450_000, 3_500, 0.25, 250)).toBe(720);
  });
});

describe('edges', () => {
  it('says break-even is out of reach when an order earns nothing', () => {
    expect(contributionPerOrder(1_000, 0.25, 250)).toBe(0);
    expect(breakEvenOrders(450_000, 1_000, 0.25, 250)).toBeNull();
    expect(breakEvenOrders(450_000, 500, 0.25, 250)).toBeNull();
  });
  it('rounds break-even up, never down', () => expect(breakEvenOrders(450_001, 3_500, 0.25, 250)).toBe(721));
  it('keeps free stock at zero when more is reserved than held', () => expect(freeStock(3, 9)).toBe(0));
  it('puts urgency boundaries on the right side', () =>
    expect([30, 31, 60, 61, 120, 121].map(urgencyScore)).toEqual([100, 80, 80, 50, 50, 25]));
  it('puts cart boundaries on the right side', () =>
    expect([10_001, 10_000, 5_001, 5_000, 2_001, 2_000].map(cartScore)).toEqual([100, 75, 75, 50, 50, 25]));
  it('puts band boundaries on the right side', () =>
    expect([85, 84.9, 65, 64.9, 40, 39.9].map(priorityBand)).toEqual(['P1', 'P2', 'P2', 'P3', 'P3', 'P4']));
  it('scores the stranded truck 58, which is P3', () => {
    expect(priorityScore(1_800, 60)).toBe(58);
    expect(priorityBand(58)).toBe('P3');
  });
  it('breaks ties by deadline, then age, then ID', () => {
    const o = (id: string, deadline: number, createdAt: number) => ({ id, score: 70, deadline, createdAt });
    const sorted = [o('O-10', 60, 5), o('O-9', 60, 5), o('O-3', 60, 1), o('O-4', 50, 9)].sort(compareQueue);
    expect(sorted.map((x) => x.id)).toEqual(['O-4', 'O-3', 'O-9', 'O-10']);
  });
  it('classes parts by the first 80%, next 15%, rest', () => {
    const c = classify([{ key: 'a', value: 50 }, { key: 'b', value: 30 }, { key: 'c', value: 10 }, { key: 'd', value: 5 }, { key: 'e', value: 5 }]);
    expect([...c].map(([k, v]) => k + v.cls)).toEqual(['aA', 'bA', 'cB', 'dB', 'eC']);
  });
  it('always has an A, even when one part is nearly everything', () =>
    expect(classify([{ key: 'x', value: 99 }, { key: 'y', value: 1 }]).get('x')!.cls).toBe('A'));
  it('scores time 100 at 45 min or less and 0 at 120 or more', () =>
    expect([30, 45, 82.5, 120, 200].map((m) => lowerIsBetter(m, 45, 120))).toEqual([100, 100, 50, 0, 0]));
  it('keeps weights at exactly 100 whatever is dragged', () => {
    let w = { demand: 25, delivery: 25, revenue: 20, cost: 15, replenishment: 10, infrastructure: 5 };
    for (let i = 0; i < 400; i++) {
      w = setWeight(w, WEIGHT_KEYS[(i * 7) % 6]!, (i * 37) % 101, WEIGHT_KEYS);
      const vals = Object.values(w);
      expect(vals.reduce((a, b) => a + b, 0)).toBe(100);
      expect(vals.every((v) => v >= 0 && Number.isInteger(v))).toBe(true);
    }
  });
});

describe('what a 60-minute promise reaches', () => {
  const peenya = { lat: 13.03, lng: 77.52 };
  const reach = reachKm(60, 30, 1.4, 18);
  it('is about 6.4 km', () => expect(reach).toBeCloseTo(6.43, 2));
  it('covers Yeshwanthpur but not JC Road or Nelamangala from Peenya', () => {
    expect(straightLineKm(peenya, { lat: 13.023, lng: 77.55 })).toBeLessThan(reach);
    expect(straightLineKm(peenya, { lat: 12.962, lng: 77.583 })).toBeGreaterThan(reach);
    expect(straightLineKm(peenya, { lat: 13.098, lng: 77.394 })).toBeGreaterThan(reach);
  });
});
