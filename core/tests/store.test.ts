import { describe, expect, it } from 'vitest';
import { createStore, dataLabel, type Storage } from '../src/store';
import { DEFAULTS } from '../src/assumptions';

const memory = (seed: Record<string, string> = {}, limit = Infinity): Storage & { all: Record<string, string> } => {
  const all = { ...seed };
  return { all, getItem: (k) => all[k] ?? null, setItem: (k, v) => { if (v.length > limit) throw new Error('quota'); all[k] = v; }, removeItem: (k) => { delete all[k]; } };
};
const PEENYA = { lat: 13.03, lng: 77.52 };

describe('store', () => {
  it('survives a refresh', () => {
    const disk = memory(), a = createStore('t', disk);
    a.setNumber('picking', 8); a.setWeight('cost', 40); a.addSite({ lat: 13.0, lng: 77.6 }); a.addDemand({ lat: 12.9, lng: 77.6 }, 300); a.addOrder({ area: 'Peenya', sku: 'RLV-03', quantity: 1, requiredMinutes: 45 }); a.flush();
    const b = createStore('t', disk);
    expect(b.get().settings).toEqual(a.get().settings); expect(b.get().data).toEqual(a.get().data); expect(b.get().model.totals.potential).toBe(a.get().model.totals.potential); expect(dataLabel(b.get())).toBe('Demo data, with your changes');
  });
  it('undoes each step, and a slider drag is one step', () => {
    const s = createStore('t', null), before = s.get().model.totals.potential;
    for (let v = 5; v <= 50; v += 5) s.setNumber('growth', v);
    expect(s.get().past.length).toBe(1); s.addDemand(PEENYA, 200); expect(s.get().model.totals.potential).toBeCloseTo(before * 1.5 + 300, 6);
    expect(s.undo()).toBe('dropping demand'); expect(s.undo()).toBe('growth'); expect(s.get().model.totals.potential).toBe(before); expect(s.undo()).toBeNull();
  });
  it('resets to the demo in one go', () => { const disk = memory(), s = createStore('t', disk); s.setNumber('speed', 40); s.clearDemand(); s.flush(); s.reset(); expect(s.get().settings).toEqual(DEFAULTS); expect(dataLabel(s.get())).toBe('Demo data'); expect(disk.all).toEqual({}); });
  it('drops a pin worth exactly what it says, and refuses points off the map', () => {
    const s = createStore('t', null), t = s.get().model.totals.confirmed;
    expect(s.addDemand({ lat: 12.9, lng: 77.6 }, 137)).toBe('Pin 1'); expect(s.get().model.totals.confirmed - t).toBe(137); expect(s.addDemand({ lat: 12.9, lng: 77.61 }, 10)).toBe('Pin 2');
    expect(s.addDemand({ lat: 20, lng: 77 })).toBeNull(); expect(s.addSite({ lat: 20, lng: 77 })).toBeNull();
  });
  it('gives a new store and a new order a fair place', () => {
    const s = createStore('t', null), site = s.addSite({ lat: 12.99, lng: 77.6 })!; expect(s.get().model.chosen!.id).toBe(site.id); expect(s.get().model.sites.length).toBe(5);
    const id = s.addOrder({ area: 'Peenya', sku: 'CLD-07', quantity: 3, requiredMinutes: 30 }); expect(s.get().model.orders[0]!.id).toBe(id); s.removeSite(site.id); expect(s.get().model.sites.length).toBe(4);
  });
  it('scales a longer file to a month', () => { const s = createStore('t', null), rows = s.get().data.demand.map((e, i) => ({ ...e, at: e.at + (i % 2) * 43_200 })); s.replace('demand', rows); expect(s.get().settings.daysCovered).toBe(60); expect(dataLabel(s.get())).toBe('Your demand · the rest is demo data'); });
  it.each(['not json', '{"v":9}', '{"v":1,"settings":{"speed":0,"weights":{"demand":900}},"data":{"demand":"x"}}', '{"v":1,"data":{"demand":[null]}}'])('shrugs off broken saved data: %s', (junk) => { const s = createStore('t', memory({ t: junk })); expect(s.get().model.winner!.name).toBe('Peenya'); expect(s.get().settings.speed).toBe(18); });
  it('keeps working when there is no room to save, and says so', () => { const s = createStore('t', memory({}, 100)); s.setNumber('speed', 30); s.flush(); expect(s.get().saving).toBe('too-big'); expect(s.get().settings.speed).toBe(30); });
  it('brings the demo back when the map is left empty, and keeps your other changes', () => {
    const s = createStore('t', null), full = s.get().model.totals.potential; expect(s.refill()).toBe(false); s.setNumber('speed', 30); s.clearDemand(); expect(s.get().model.noAnswer).toBe('no-demand');
    expect(s.refill()).toBe(true); expect(s.get().model.totals.potential).toBe(full); expect(s.get().settings.speed).toBe(30); expect(s.get().origin.demand).toBe('demo');
  });
  it('says plain demo data again when emptying the map was the only change', () => { const s = createStore('t', null); s.clearDemand(); expect(dataLabel(s.get())).toBe('Demo data, demand emptied'); s.refill(); expect(dataLabel(s.get())).toBe('Demo data'); s.setNumber('speed', 30); s.clearDemand(); s.refill(); expect(dataLabel(s.get())).toBe('Demo data, with your changes'); });
  it('never opens on a saved city that has nothing to light', () => {
    { const d = memory(), e = createStore('t', d); e.clearDemand(); e.flush(); expect(dataLabel(createStore('t', d).get())).toBe('Demo data'); }
    const disk = memory(), a = createStore('t', disk); a.setNumber('speed', 30); a.clearDemand(); a.flush(); const b = createStore('t', disk); expect(b.get().model.noAnswer).toBeNull(); expect(b.get().model.totals.potential).toBeGreaterThan(6000); expect(b.get().settings.speed).toBe(30); expect(dataLabel(b.get())).toBe('Demo data, with your changes');
  });
  it('starts empty when the map is emptied, then lights again from a pin', () => { const s = createStore('t', null); s.clearDemand(); expect(s.get().model.noAnswer).toBe('no-demand'); s.addDemand(PEENYA, 500); expect(s.get().model.noAnswer).toBeNull(); expect(s.get().model.winner!.name).toBe('Peenya'); });
});
