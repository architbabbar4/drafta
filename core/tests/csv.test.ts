import { describe, expect, it } from 'vitest';
import { COLUMNS, parseFile, parseTime, splitCsv, toCsv, type FileKind } from '../src/csv';
import { contextOf, demoData, SAMPLE_FILES } from '../src/demo';

const demo = demoData(), ctx = contextOf(demo);
const head = COLUMNS.demand.join(',');
const row = (o: Partial<Record<string, string>> = {}) => COLUMNS.demand.map((c) => ({ event_id: 'X-1', timestamp: '2026-12-01 05:20', area: 'Peenya', lat: '13.03', lng: '77.52', sku: 'RLV-03', event_type: 'order', quantity: '2', customer_type: 'fleet', outcome: 'confirmed', ...o })[c]).join(',');
const one = (o: Partial<Record<string, string>>) => { const r = parseFile(`${head}\n${row(o)}`, ctx); return r.ok ? (r.errors[0]?.reason ?? 'fine') : r.reason; };

describe('the sample files', () => {
  it.each(Object.keys(SAMPLE_FILES) as FileKind[])('%s.csv loads with no errors and is recognised', (k) => { const r = parseFile(SAMPLE_FILES[k], ctx); expect(r.ok && r.kind).toBe(k); expect(r.ok && r.errors).toEqual([]); });
  it.each(Object.keys(SAMPLE_FILES) as FileKind[])('%s.csv survives being written out and read back', (k) => { const r = parseFile(toCsv(k, demo[k] as never), ctx); expect(r.ok && r.rows).toEqual(demo[k]); });
});

describe('bad rows are named with a reason', () => {
  it.each([
    [{ quantity: 'abc' }, /quantity is “abc”.*whole number/], [{ quantity: '0' }, /more than 0/], [{ quantity: '-4' }, /more than 0/], [{ quantity: '1.5' }, /whole number/], [{ quantity: '' }, /quantity is empty/],
    [{ sku: 'NOPE' }, /isn’t in the parts list/], [{ lat: '19.07', lng: '72.87' }, /outside our map/], [{ timestamp: 'yesterday' }, /Write it like/], [{ timestamp: '2026-02-31 10:00' }, /Write it like/],
    [{ event_type: 'wish' }, /Use order, request, search/], [{ customer_type: 'alien' }, /fleet, workshop or retailer/], [{ outcome: 'maybe' }, /confirmed, unfulfilled or unverified/], [{ area: '' }, /area is empty/],
  ])('%o', (o, why) => expect(one(o as never)).toMatch(why));
  it('keeps the good rows, counts the bad, and uses the spreadsheet’s row numbers', () => {
    const r = parseFile([head, row(), row({ event_id: 'X-2', quantity: 'abc' }), '', row({ event_id: 'X-3' }), row()].join('\n'), ctx);
    if (!r.ok) throw new Error(r.reason);
    expect([r.rows.length, r.total, r.errors.map((e) => e.row)]).toEqual([2, 4, [3, 6]]); expect(r.errors[1]!.reason).toMatch(/already used/);
  });
  it.each([['', /empty/], ['PK\u0003\u0004stuff', /isn’t a CSV/], ['hello', /couldn’t tell/], [head, /no rows/], [head.replace(',lat', '').replace(',lng', ''), /missing: lat, lng/], [`${head},sku\n${row()},x`, /appears twice/]])('refuses %j', (text, why) => { const r = parseFile(text as string, ctx); expect(r.ok).toBe(false); expect(!r.ok && r.reason).toMatch(why as RegExp); });
});

describe('real-world files', () => {
  it('reads Excel’s semicolons, BOM, quotes and Windows line ends', () => {
    expect(splitCsv('\uFEFFa;b\r\n"x; ""y""";2\r\n')).toEqual([['a', 'b'], ['x; "y"', '2']]);
    const r = parseFile('\uFEFF' + [head, row({ timestamp: '01-12-2026 05:20' })].join('\r\n'), ctx); expect(r.ok && r.errors).toEqual([]);
  });
  it('reads the same moment however it’s written', () => {
    const want = Date.UTC(2026, 11, 16, 5, 20) / 60000;
    ['2026-12-16 05:20', '2026-12-16T05:20:00', '16-12-2026 05:20', '16/12/2026 5:20 am', '2026-12-15T23:50:00Z', '2026-12-16T05:20:00+05:30'].forEach((t) => expect(parseTime(t)).toBe(want));
  });
  it('reads ₹1,800 as a number', () => { const r = parseFile(`${COLUMNS.parts.join(',')}\nX-1,Valve,Air,"₹1,800",1200,1.5,4,yes,5,1,2`, ctx); expect(r.ok && r.kind === 'parts' && r.rows[0]!.price).toBe(1800); });
  it('leaves searches out and says so', () => { const r = parseFile(`${head}\n${row({ event_type: 'search', outcome: 'none' })}`, ctx); expect(r.ok && r.kind === 'demand' && r.rows[0]!.kind).toBe('ignored'); expect(r.ok && r.notes[0]).toMatch(/Looking is not ordering/); });
  it('is quick with 50,000 rows', () => { const t = performance.now(); const r = parseFile([head, ...Array.from({ length: 50_000 }, (_, i) => row({ event_id: `B-${i}` }))].join('\n'), ctx); expect(r.ok && r.rows.length).toBe(50_000); expect(performance.now() - t).toBeLessThan(3000); });
});
