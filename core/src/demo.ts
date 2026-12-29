/** The demo, read through the same CSV reader an upload goes through. */
import type { Dataset } from './types';
import { parseFile, slug, type Context, type FileKind, type ParsedRows } from './csv';
import demandCsv from '../data/demand.csv?raw';
import partsCsv from '../data/parts.csv?raw';
import ordersCsv from '../data/orders.csv?raw';
import sitesCsv from '../data/sites.csv?raw';
import warnings from '../data/early-warnings.json';

export const SAMPLE_FILES: Record<FileKind, string> = { demand: demandCsv, parts: partsCsv, orders: ordersCsv, sites: sitesCsv };
/** Simulated. Never added to demand. */
export const EARLY_WARNINGS: { area: string; lat: number; lng: number; sku: string; days: number }[] = warnings;
export const STRANDED_ORDER = 'O-108';

const must = <K extends FileKind>(kind: K, ctx: Context): ParsedRows[K] => {
  const r = parseFile(SAMPLE_FILES[kind], ctx, kind);
  if (!r.ok || r.errors.length) throw new Error(`Demo ${kind}.csv is broken: ${r.ok ? `row ${r.errors[0]!.row}: ${r.errors[0]!.reason}` : r.reason}`);
  return r.rows as ParsedRows[K];
};
export const contextOf = (d: Pick<Dataset, 'demand' | 'parts' | 'sites'>): Context => ({
  areas: new Map([...d.sites.map((s) => [s.name.toLowerCase(), s.name] as const), ...d.demand.map((e) => [e.area.toLowerCase(), e.area] as const)]),
  skus: new Set(d.parts.map((p) => p.sku)),
});
let demo: Dataset | null = null;
export const demoData = (): Dataset => {
  if (demo) return demo;
  const none: Context = { areas: new Map(), skus: new Set() };
  const parts = must('parts', none), sites = must('sites', none);
  const demand = must('demand', { ...none, skus: new Set(parts.map((p) => p.sku)) });
  const orders = must('orders', contextOf({ demand, parts, sites }));
  demo = { demand, parts, orders, sites, stuckOrderIds: [STRANDED_ORDER] };
  return demo;
};
export { slug };
