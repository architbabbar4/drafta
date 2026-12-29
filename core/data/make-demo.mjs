/**
 * Writes the four demo CSVs. Everything here is invented except place names and coordinates.
 * Same seed, same files: `node core/data/make-demo.mjs`
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
const here = (p) => fileURLToPath(new URL(p, import.meta.url));
const places = Object.fromEntries(JSON.parse(readFileSync(here('../map-data/places.json'), 'utf8')).areas.map((a) => [a.name, a]));

let s = 520_2026;
const rnd = () => { s |= 0; s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const between = (a, b) => a + Math.floor(rnd() * (b - a + 1));
const pick = (w) => { const e = Object.entries(w), sum = e.reduce((t, [, v]) => t + v, 0); let r = rnd() * sum; for (const [k, v] of e) if ((r -= v) < 0) return k; return e[0][0]; };

// sku, name, category, price, cost, kg, lead days, stops vehicle, on hand, reserved, safety
const PARTS = [
  ['ADC-01', 'Air dryer cartridge', 'Brakes and air', 2000, 1400, 1.8, 5, 'no', 64, 9, 14],
  ['BRC-02', 'Brake chamber', 'Brakes and air', 2400, 1720, 4.2, 6, 'yes', 25, 8, 10],
  ['RLV-03', 'Relay valve', 'Brakes and air', 1800, 1190, 1.6, 7, 'yes', 14, 3, 10],
  ['WSS-04', 'Wheel speed sensor', 'Brakes and air', 950, 590, 0.2, 8, 'no', 30, 4, 8],
  ['SLA-05', 'Slack adjuster', 'Brakes and air', 1650, 1130, 3.4, 5, 'yes', 28, 6, 10],
  ['BLS-06', 'Brake lining set', 'Brakes and air', 4000, 3080, 9.5, 4, 'no', 72, 12, 20],
  ['CLD-07', 'Clutch disc', 'Clutch', 6000, 4380, 8.5, 6, 'yes', 16, 4, 6],
  ['CRB-08', 'Clutch release bearing', 'Clutch', 1450, 960, 1.4, 6, 'yes', 22, 5, 8],
  ['CLB-09', 'Clutch booster', 'Clutch', 6500, 4810, 5.6, 9, 'yes', 3, 3, 4],
  ['SHA-10', 'Shock absorber', 'Steering and ride', 2800, 2070, 6.8, 5, 'no', 26, 6, 8],
  ['TRE-11', 'Tie rod end', 'Steering and ride', 1350, 880, 2.1, 6, 'yes', 20, 2, 8],
  ['TRB-12', 'Torque rod bush', 'Steering and ride', 620, 390, 1.1, 7, 'no', 48, 10, 12],
  ['WHS-13', 'Wheel hub seal', 'Steering and ride', 380, 225, 0.3, 5, 'no', 90, 14, 20],
  ['FNB-14', 'Fan belt', 'Engine and filters', 750, 480, 0.6, 3, 'yes', 40, 6, 12],
  ['FLF-15', 'Fuel filter', 'Engine and filters', 520, 325, 0.7, 3, 'no', 85, 18, 24],
  ['OLF-16', 'Oil filter', 'Engine and filters', 450, 285, 0.9, 3, 'no', 96, 20, 24],
];
const MIX = {
  fleet: { 'ADC-01': 12, 'BRC-02': 8, 'RLV-03': 8, 'WSS-04': 5, 'SLA-05': 7, 'BLS-06': 21, 'CLD-07': 4, 'CRB-08': 4, 'CLB-09': 2, 'SHA-10': 6, 'TRE-11': 5, 'TRB-12': 7, 'WHS-13': 7, 'FNB-14': 5, 'FLF-15': 4, 'OLF-16': 4 },
  workshop: { 'ADC-01': 9, 'BRC-02': 7, 'RLV-03': 6, 'WSS-04': 3, 'SLA-05': 8, 'BLS-06': 24, 'CLD-07': 8, 'CRB-08': 8, 'CLB-09': 3, 'SHA-10': 5, 'TRE-11': 7, 'TRB-12': 6, 'WHS-13': 6, 'FNB-14': 3, 'FLF-15': 3, 'OLF-16': 3 },
  retailer: { 'ADC-01': 9, 'BRC-02': 4, 'RLV-03': 3, 'WSS-04': 3, 'SLA-05': 4, 'BLS-06': 15, 'CLD-07': 3, 'CRB-08': 4, 'CLB-09': 1, 'SHA-10': 3, 'TRE-11': 4, 'TRB-12': 7, 'WHS-13': 10, 'FNB-14': 9, 'FLF-15': 14, 'OLF-16': 14 },
};
const SIZE = { fleet: [3, 14], workshop: [1, 7], retailer: [6, 24] };
const HEAVY = { 'CLD-07': 0.4, 'CLB-09': 0.25, 'SHA-10': 0.55, 'BLS-06': 1, 'BRC-02': 0.6 };
// units in 30 days: confirmed, unfulfilled, and who asks
const AREAS = {
  Peenya: [1180, 760, { fleet: 52, workshop: 36, retailer: 12 }], Yeshwanthpur: [420, 300, { fleet: 46, workshop: 26, retailer: 28 }],
  Nelamangala: [380, 320, { fleet: 70, workshop: 24, retailer: 6 }], 'JC Road': [1020, 260, { fleet: 6, workshop: 22, retailer: 72 }],
  Whitefield: [330, 240, { fleet: 44, workshop: 40, retailer: 16 }], Hoskote: [500, 420, { fleet: 66, workshop: 26, retailer: 8 }],
  Bommasandra: [640, 420, { fleet: 42, workshop: 46, retailer: 12 }], 'Electronic City': [230, 160, { fleet: 48, workshop: 40, retailer: 12 }],
  Jigani: [360, 260, { fleet: 40, workshop: 50, retailer: 10 }], Devanahalli: [190, 180, { fleet: 68, workshop: 24, retailer: 8 }],
};
const HOURS = {
  fleet: [1, 1, 1, 2, 5, 9, 10, 8, 5, 4, 3, 3, 2, 2, 2, 3, 4, 6, 8, 7, 5, 4, 3, 2], workshop: [0, 0, 0, 0, 0, 0, 1, 3, 7, 10, 10, 8, 5, 4, 6, 7, 7, 5, 3, 2, 1, 0, 0, 0],
  retailer: [0, 0, 0, 0, 0, 0, 0, 1, 3, 7, 10, 10, 8, 6, 7, 8, 8, 6, 4, 2, 1, 0, 0, 0],
};
const DAY = { fleet: [11, 10, 10, 10, 11, 9, 6], workshop: [13, 11, 10, 10, 11, 8, 2], retailer: [12, 11, 11, 10, 10, 8, 1] }; // Monday first
const START = Date.UTC(2026, 10, 16) / 60000; // Monday 16 November 2026, 30 days
const stamp = (m) => new Date(m * 60000).toISOString().slice(0, 16).replace('T', ' ');
const when = (b) => { for (;;) { const d = between(0, 29); if (rnd() * 13 < DAY[b][d % 7]) return START + d * 1440 + Number(pick(HOURS[b])) * 60 + between(0, 59); } };

const rows = [];
for (const [area, [confirmed, unfulfilled, who]] of Object.entries(AREAS)) {
  const { lat, lng } = places[area];
  const add = (type, outcome, quantity, buyer, sku) => rows.push([when(buyer), area, lat, lng, sku, type, quantity, buyer, outcome]);
  for (const [target, outcome] of [[confirmed, 'confirmed'], [unfulfilled, 'unfulfilled']]) {
    let left = target;
    while (left > 0) {
      const buyer = pick(who), sku = pick(MIX[buyer]);
      const q = Math.min(left, Math.max(1, Math.round(between(...SIZE[buyer]) * (HEAVY[sku] ?? 1))));
      add(outcome === 'confirmed' || rnd() < 0.45 ? 'order' : 'request', outcome, q, buyer, sku); left -= q;
    }
  }
  const looks = Math.round((confirmed + unfulfilled) / 75);
  for (let i = 0; i < looks; i++) { const b = pick(who); add(pick({ search: 5, view: 4, cart: 2 }), 'none', between(1, 4), b, pick(MIX[b])); }
  for (let i = 0; i < Math.ceil(looks / 7); i++) { const b = pick(who); add('request', 'unverified', between(1, 6), b, pick(MIX[b])); }
}
rows.sort((a, b) => a[0] - b[0]);
const csv = (head, body) => [head.join(','), ...body.map((r) => r.join(','))].join('\n') + '\n';
writeFileSync(here('./demand.csv'), csv(['event_id', 'timestamp', 'area', 'lat', 'lng', 'sku', 'event_type', 'quantity', 'customer_type', 'outcome'],
  rows.map(([at, ...r], i) => [`D-${String(i + 1).padStart(4, '0')}`, stamp(at), ...r])));
writeFileSync(here('./parts.csv'), csv(['sku', 'name', 'category', 'price_inr', 'cost_inr', 'weight_kg', 'lead_time_days', 'stops_vehicle', 'on_hand', 'reserved', 'safety_stock'], PARTS));

// The four test orders (O-101 to O-104), the stranded truck, and one of each awkward case.
const D = '2026-12-16';
writeFileSync(here('./orders.csv'), csv(['order_id', 'customer', 'area', 'created_at', 'required_minutes', 'sku', 'quantity'], [
  ['O-097', 'Night fleet at Peenya', 'Peenya', `${D} 03:50`, 60, 'BRC-02', 3],
  ['O-101', 'Workshop off Tumkur Road', 'Yeshwanthpur', `${D} 05:10`, 90, 'CLD-07', 2],
  ['O-102', 'Fleet yard in Peenya', 'Peenya', `${D} 05:10`, 25, 'ADC-01', 3],
  ['O-103', 'Roadside garage in Peenya', 'Peenya', `${D} 05:10`, 20, 'FNB-14', 2],
  ['O-104', 'Parts shop in Yeshwanthpur', 'Yeshwanthpur', `${D} 05:10`, 180, 'BLS-06', 2],
  ['O-105', 'Milk run fleet', 'Yeshwanthpur', `${D} 05:12`, 60, 'CLD-07', 2],
  ['O-106', 'Clutch workshop in Peenya', 'Peenya', `${D} 05:14`, 60, 'CLB-09', 2],
  ['O-107', 'Parts shop on JC Road', 'JC Road', `${D} 05:15`, 240, 'OLF-16', 4],
  ['O-108', 'Fleet truck on Tumkur Road', 'Peenya', `${D} 05:20`, 60, 'RLV-03', 1],
]));
writeFileSync(here('./sites.csv'), csv(['name', 'lat', 'lng', 'fixed_cost_inr', 'capacity_units', 'replenishment_score', 'infrastructure_score'], [
  ['Peenya', places.Peenya.lat, places.Peenya.lng, 450000, 800, 80, 75], ['JC Road', places['JC Road'].lat, places['JC Road'].lng, 620000, 550, 55, 50],
  ['Bommasandra', places.Bommasandra.lat, places.Bommasandra.lng, 390000, 900, 70, 75], ['Hoskote', places.Hoskote.lat, places.Hoskote.lng, 310000, 1100, 65, 60],
]));

// Simulated early warnings. Kept in their own file so they can never be mistaken for demand.
const warn = [];
for (const [area, [c, u, who]] of Object.entries(AREAS)) for (let i = 0; i < Math.round(((c + u) * who.fleet) / 100 / 28); i++) {
  const a = places[area], r = 3.4 * Math.sqrt(rnd()), t = rnd() * 6.283;
  warn.push({ area, lat: +(a.lat + (r * Math.sin(t)) / 111.2).toFixed(4), lng: +(a.lng + (r * Math.cos(t)) / 108.3).toFixed(4), sku: pick(MIX.fleet), days: between(2, 12) });
}
writeFileSync(here('./early-warnings.json'), JSON.stringify(warn));
console.log(`${rows.length} demand rows, ${warn.length} simulated warnings`);
