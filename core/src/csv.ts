/** Reads the four CSV files. Every bad row gets a plain-English reason, and nothing is applied until it's checked. */
import type { Buyer, DemandEvent, OrderLine, Part, Site } from './types';
import { insideMap } from './geo';

export type FileKind = 'demand' | 'parts' | 'orders' | 'sites';
export const COLUMNS: Record<FileKind, string[]> = {
  demand: ['event_id', 'timestamp', 'area', 'lat', 'lng', 'sku', 'event_type', 'quantity', 'customer_type', 'outcome'],
  parts: ['sku', 'name', 'category', 'price_inr', 'cost_inr', 'weight_kg', 'lead_time_days', 'stops_vehicle', 'on_hand', 'reserved', 'safety_stock'],
  orders: ['order_id', 'customer', 'area', 'created_at', 'required_minutes', 'sku', 'quantity'],
  sites: ['name', 'lat', 'lng', 'fixed_cost_inr', 'capacity_units', 'replenishment_score', 'infrastructure_score'],
};

export interface RowError { row: number; reason: string }
export type ParsedRows = { demand: DemandEvent[]; parts: Part[]; orders: OrderLine[]; sites: Site[] };
export type ParseResult =
  | { ok: false; reason: string }
  | { [K in FileKind]: { ok: true; kind: K; rows: ParsedRows[K]; errors: RowError[]; total: number; notes: string[] } }[FileKind];

export const splitCsv = (text: string): string[][] => {
  const src = text.replace(/^\uFEFF/, '');
  const firstLine = src.slice(0, src.search(/\r|\n|$/));
  const count = (c: string) => firstLine.split(c).length;
  const sep = [',', ';', '\t'].reduce((a, b) => (count(b) > count(a) ? b : a));
  const rows: string[][] = [];
  let row: string[] = [], cell = '', quoted = false;
  for (let i = 0; i < src.length; i++) {
    const ch = src[i]!;
    if (quoted) {
      if (ch === '"') { if (src[i + 1] === '"') { cell += '"'; i++; } else quoted = false; } else cell += ch;
    } else if (ch === '"' && cell === '') quoted = true;
    else if (ch === sep) { row.push(cell); cell = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && src[i + 1] === '\n') i++;
      row.push(cell); rows.push(row); row = []; cell = '';
    } else cell += ch;
  }
  if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
  return rows;
};

/** Accepts ISO dates and the day-first dates Excel writes in India. Returns wall-clock minutes. */
export const parseTime = (raw: string): number | null => {
  const s = raw.trim();
  let m = /^(\d{4})-(\d{1,2})-(\d{1,2})(?:[T ]+(\d{1,2}):(\d{2})(?::\d{2}(?:\.\d+)?)?\s*(am|pm)?\s*(Z|[+-]\d{2}:?\d{2})?)?$/i.exec(s);
  let y, mo, d;
  if (m) [y, mo, d] = [+m[1]!, +m[2]!, +m[3]!];
  else {
    m = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})(?:[T ,]+(\d{1,2}):(\d{2})(?::\d{2})?\s*(am|pm)?)?$/i.exec(s);
    if (!m) return null;
    [d, mo, y] = [+m[1]!, +m[2]!, +m[3]!];
    if (y < 100) y += 2000;
  }
  let h = m[4] ? +m[4] : 0;
  const mi = m[5] ? +m[5] : 0;
  const half = m[6]?.toLowerCase();
  if (half) { if (h < 1 || h > 12) return null; h = (h % 12) + (half === 'pm' ? 12 : 0); }
  if (mo < 1 || mo > 12 || d < 1 || h > 23 || mi > 59) return null;
  const ms = Date.UTC(y, mo - 1, d);
  if (new Date(ms).getUTCDate() !== d) return null;
  let at = ms / 60_000 + h * 60 + mi;
  const zone = m[7];
  if (zone) { // turn an absolute time into Bengaluru's wall clock
    const off = /^z$/i.test(zone) ? 0 : (zone[0] === '-' ? -1 : 1) * (+zone.slice(1, 3) * 60 + +zone.slice(-2));
    at += 330 - off;
  }
  return at;
};

export const formatTime = (at: number): string => new Date(at * 60_000).toISOString().slice(0, 16).replace('T', ' ');

const BUYERS: Record<string, Buyer> = {
  fleet: 'fleet', fleets: 'fleet', workshop: 'workshop', workshops: 'workshop', garage: 'workshop', retailer: 'retailer', retailers: 'retailer', retail: 'retailer',
};
const ASKED = new Set(['order', 'request']);
const LOOKED = new Set(['search', 'view', 'cart']);
const CONFIRMED = new Set(['confirmed', 'fulfilled', 'delivered', 'completed']);
const UNFULFILLED = new Set(['unfulfilled', 'lost', 'out_of_stock']);
const UNCHECKED = new Set(['unverified', 'none', '']);

export interface Context { areas: Map<string, string>; skus: Set<string> }

class Bad extends Error {}
const q = (v: string) => (v.trim() === '' ? 'empty' : `“${v.trim().slice(0, 40)}”`);

export const parseFile = (text: string, ctx: Context, expected?: FileKind): ParseResult => {
  if (!text.trim()) return { ok: false, reason: 'The file is empty.' };
  if (text.includes('\0') || text.startsWith('PK')) return { ok: false, reason: 'This isn’t a CSV. If it’s a spreadsheet, save it as CSV first.' };
  const table = splitCsv(text);
  const header = (table[0] ?? []).map((h) => h.trim().toLowerCase().replace(/\s+/g, '_'));
  const kinds = Object.keys(COLUMNS) as FileKind[];
  const matches = (k: FileKind) => COLUMNS[k].filter((c) => header.includes(c)).length / COLUMNS[k].length;
  const kind = expected ?? kinds.reduce((a, b) => (matches(b) > matches(a) ? b : a));
  if (matches(kind) < 0.4) {
    return { ok: false, reason: `We couldn’t tell which file this is. The first row should be column names, like ${COLUMNS.demand.slice(0, 4).join(', ')}.` };
  }
  const missing = COLUMNS[kind].filter((c) => !header.includes(c));
  if (missing.length) return { ok: false, reason: `This looks like ${kind}.csv, but ${missing.length === 1 ? 'a column is' : 'some columns are'} missing: ${missing.join(', ')}.` };
  const doubled = COLUMNS[kind].find((c) => header.indexOf(c) !== header.lastIndexOf(c));
  if (doubled) return { ok: false, reason: `The column ${doubled} appears twice. Remove one and try again.` };

  const col = Object.fromEntries(COLUMNS[kind].map((c) => [c, header.indexOf(c)])) as Record<string, number>;
  const errors: RowError[] = [], notes: string[] = [], rows: unknown[] = [], ids = new Set<string>();
  let total = 0, looked = 0, unchecked = 0;

  for (let i = 1; i < table.length; i++) {
    const cells = table[i]!;
    if (cells.every((c) => c.trim() === '')) continue;
    total++;
    const get = (c: string) => (cells[col[c]!] ?? '').trim();
    const need = (c: string) => { const v = get(c); if (!v) throw new Bad(`${c} is empty.`); return v; };
    const number = (c: string, o: { min?: number; max?: number; whole?: boolean; above?: number } = {}) => {
      const raw = get(c), v = Number(raw.replace(/[₹,\s]/g, ''));
      const wants = o.whole ? 'a whole number' : 'a number';
      if (raw === '' || !Number.isFinite(v)) throw new Bad(`${c} is ${q(raw)}. It needs ${wants}.`);
      if (o.whole && !Number.isInteger(v)) throw new Bad(`${c} is ${q(raw)}. It needs a whole number.`);
      if (o.above !== undefined && v <= o.above) throw new Bad(`${c} is ${raw}. It needs to be more than ${o.above}.`);
      if (o.min !== undefined && v < o.min) throw new Bad(`${c} is ${raw}. It can’t be below ${o.min}.`);
      if (o.max !== undefined && v > o.max) throw new Bad(`${c} is ${raw}. It can’t be above ${o.max}.`);
      return v;
    };
    const unique = (id: string, c: string) => { if (ids.has(id.toLowerCase())) throw new Bad(`${c} ${q(id)} is already used higher up.`); ids.add(id.toLowerCase()); };
    const time = (c: string) => { const v = parseTime(get(c)); if (v === null) throw new Bad(`${c} is ${q(get(c))}. Write it like 2026-12-16 05:20.`); return v; };
    const place = () => {
      const p = { lat: number('lat'), lng: number('lng') };
      if (!insideMap(p)) throw new Bad(`${p.lat}, ${p.lng} is outside our map of Bengaluru.`);
      return p;
    };
    const sku = () => { const v = need('sku'); if (!ctx.skus.has(v.toUpperCase())) throw new Bad(`sku ${q(v)} isn’t in the parts list.`); return v.toUpperCase(); };
    try {
      if (kind === 'demand') {
        const type = need('event_type').toLowerCase(), outcome = get('outcome').toLowerCase().replace(/[\s-]+/g, '_');
        if (!ASKED.has(type) && !LOOKED.has(type)) throw new Bad(`event_type is ${q(type)}. Use order, request, search, view or cart.`);
        const buyer = BUYERS[get('customer_type').toLowerCase()];
        if (!buyer) throw new Bad(`customer_type is ${q(get('customer_type'))}. Use fleet, workshop or retailer.`);
        let kindOf: DemandEvent['kind'] = 'ignored';
        if (LOOKED.has(type)) looked++;
        else if (CONFIRMED.has(outcome)) kindOf = 'confirmed';
        else if (UNFULFILLED.has(outcome)) kindOf = 'unfulfilled';
        else if (UNCHECKED.has(outcome)) unchecked++;
        else throw new Bad(`outcome is ${q(outcome)}. Use confirmed, unfulfilled or unverified.`);
        const event: DemandEvent = {
          id: need('event_id'), at: time('timestamp'), area: need('area'), ...place(), sku: sku(), type,
          quantity: number('quantity', { whole: true, above: 0 }), buyer, outcome, kind: kindOf,
        };
        unique(event.id, 'event_id'); rows.push(event);
      } else if (kind === 'parts') {
        const stops = need('stops_vehicle').toLowerCase();
        if (!/^(yes|no|true|false|1|0|y|n)$/.test(stops)) throw new Bad(`stops_vehicle is ${q(stops)}. Use yes or no.`);
        const part: Part = {
          sku: need('sku').toUpperCase(), name: need('name'), category: need('category'), price: number('price_inr', { above: 0 }), cost: number('cost_inr', { min: 0 }),
          weightKg: number('weight_kg', { above: 0 }), leadDays: number('lead_time_days', { min: 0 }), stopsVehicle: /^(yes|true|1|y)$/.test(stops),
          onHand: number('on_hand', { min: 0, whole: true }), reserved: number('reserved', { min: 0, whole: true }), safetyStock: number('safety_stock', { min: 0 }),
        };
        unique(part.sku, 'sku'); rows.push(part);
      } else if (kind === 'orders') {
        const area = ctx.areas.get(need('area').toLowerCase());
        if (!area) throw new Bad(`area ${q(get('area'))} isn’t on the map. Add it to demand.csv first.`);
        rows.push({ orderId: need('order_id'), customer: need('customer'), area, createdAt: time('created_at'), requiredMinutes: number('required_minutes', { above: 0 }), sku: sku(), quantity: number('quantity', { whole: true, above: 0 }) } satisfies OrderLine);
      } else {
        const name = need('name');
        const site: Site = {
          id: slug(name), name, ...place(), fixedCost: number('fixed_cost_inr', { min: 0 }), capacity: number('capacity_units', { min: 0 }),
          replenishment: number('replenishment_score', { min: 0, max: 100 }), infrastructure: number('infrastructure_score', { min: 0, max: 100 }),
        };
        unique(name, 'name'); rows.push(site);
      }
    } catch (e) {
      if (!(e instanceof Bad)) throw e;
      errors.push({ row: i + 1, reason: e.message });
    }
  }
  if (!total) return { ok: false, reason: 'There are column names here but no rows under them.' };
  if (kind === 'demand') {
    if (looked) notes.push(`${looked} searches, views and carts left out. Looking is not ordering.`);
    if (unchecked) notes.push(`${unchecked} unverified requests left out until somebody checks them.`);
  }
  return { ok: true, kind, rows, errors, total, notes } as ParseResult;
};

export const slug = (s: string): string => s.toLowerCase().normalize('NFKD').replace(/[^\p{L}\p{N}]+/gu, '_').replace(/^_|_$/g, '') || 'x';

const cell = (v: unknown): string => { const s = String(v ?? ''); return /[",;\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
/** Writes rows back out in the documented column order. */
export const toCsv = <K extends FileKind>(kind: K, rows: ParsedRows[K]): string => {
  const pick: { [P in FileKind]: (r: ParsedRows[P][number]) => unknown[] } = {
    demand: (r) => [r.id, formatTime(r.at), r.area, r.lat, r.lng, r.sku, r.type, r.quantity, r.buyer, r.outcome],
    parts: (r) => [r.sku, r.name, r.category, r.price, r.cost, r.weightKg, r.leadDays, r.stopsVehicle ? 'yes' : 'no', r.onHand, r.reserved, r.safetyStock],
    orders: (r) => [r.orderId, r.customer, r.area, formatTime(r.createdAt), r.requiredMinutes, r.sku, r.quantity],
    sites: (r) => [r.name, r.lat, r.lng, r.fixedCost, r.capacity, r.replenishment, r.infrastructure],
  };
  const line = pick[kind] as (r: unknown) => unknown[];
  return [COLUMNS[kind].join(','), ...(rows as unknown[]).map((r) => line(r).map(cell).join(','))].join('\n') + '\n';
};
