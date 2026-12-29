/** One small store: data, settings, undo, saving and reset. No server, no login. */
import type { Dataset, DemandEvent, OrderLine, PartWeightKey, Settings, Site, WeightKey } from './types';
import { DEFAULTS, type NumberKey } from './assumptions';
import { compute, summariseCached, type Model } from './model';
import { PART_WEIGHT_KEYS, setWeight, WEIGHT_KEYS } from './maths';
import { insideMap, type LatLng } from './geo';
import { demoData } from './demo';
import { slug, type FileKind, type ParsedRows } from './csv';

type Origin = Record<FileKind, 'demo' | 'yours' | 'empty'>;
interface Snap { data: Dataset; settings: Settings; origin: Origin; touched: boolean; selectedSiteId: string | null }
export interface AppState extends Snap { model: Model; past: { label: string; snap: Snap }[]; saving: 'ok' | 'too-big' | 'off' }

const DEMO_ORIGIN: Origin = { demand: 'demo', parts: 'demo', orders: 'demo', sites: 'demo' };
const freshSnap = (): Snap => ({ data: demoData(), settings: { ...DEFAULTS, weights: { ...DEFAULTS.weights }, partWeights: { ...DEFAULTS.partWeights } }, origin: { ...DEMO_ORIGIN }, touched: false, selectedSiteId: null });
const snapOf = ({ data, settings, origin, touched, selectedSiteId }: Snap): Snap => ({ data, settings, origin, touched, selectedSiteId });
const VERSION = 1, MAX_UNDO = 60;

export interface Storage { getItem(k: string): string | null; setItem(k: string, v: string): void; removeItem(k: string): void }

/** Saved text could be anything. Only take numbers that are numbers, inside sane limits. */
const readSettings = (raw: unknown): Settings => {
  const out = freshSnap().settings, r = (raw ?? {}) as Record<string, unknown>;
  for (const k of Object.keys(DEFAULTS) as (keyof Settings)[]) {
    const v = r[k];
    if (typeof DEFAULTS[k] === 'number' && typeof v === 'number' && Number.isFinite(v)) (out as unknown as Record<string, unknown>)[k] = v;
    if (typeof DEFAULTS[k] === 'boolean' && typeof v === 'boolean') (out as unknown as Record<string, unknown>)[k] = v;
  }
  const whole = <K extends string>(keys: K[], v: unknown): Record<K, number> | null => {
    const o = v as Record<K, number> | undefined;
    return o && keys.every((k) => Number.isInteger(o[k]) && o[k] >= 0) && keys.reduce((s, k) => s + o[k], 0) === 100 ? (Object.fromEntries(keys.map((k) => [k, o[k]])) as Record<K, number>) : null;
  };
  out.weights = whole(WEIGHT_KEYS, r.weights) ?? out.weights; out.partWeights = whole(PART_WEIGHT_KEYS, r.partWeights) ?? out.partWeights;
  if (out.speed <= 0) out.speed = DEFAULTS.speed;
  if (out.unitsPerOrder <= 0) out.unitsPerOrder = DEFAULTS.unitsPerOrder;
  if (out.daysCovered <= 0) out.daysCovered = DEFAULTS.daysCovered;
  return out;
};

export const createStore = (key: string, storage: Storage | null) => {
  /** Is this exactly the demo, with nothing left changed? */
  const pristine = (s: Pick<Snap, 'data' | 'settings'>) => JSON.stringify([s.data, s.settings]) === JSON.stringify([demoData(), DEFAULTS]);
  const load = (): Snap => {
    try {
      const saved = JSON.parse(storage?.getItem(key) ?? 'null');
      if (saved?.v !== VERSION) return freshSnap();
      const base = freshSnap(), d = saved.data ?? {};
      const arr = <T,>(v: unknown, fallback: T[]): T[] => (Array.isArray(v) ? (v as T[]) : fallback);
      const snap: Snap = {
        data: { demand: arr(d.demand, base.data.demand), parts: arr(d.parts, base.data.parts), orders: arr(d.orders, base.data.orders), sites: arr(d.sites, base.data.sites), stuckOrderIds: arr(d.stuckOrderIds, base.data.stuckOrderIds) },
        settings: readSettings(saved.settings), origin: { ...DEMO_ORIGIN, ...saved.origin }, touched: !!saved.touched, selectedSiteId: typeof saved.selectedSiteId === 'string' ? saved.selectedSiteId : null,
      };
      if (!snap.data.demand.length) { snap.data.demand = base.data.demand; snap.origin.demand = 'demo'; snap.settings.daysCovered = DEFAULTS.daysCovered; snap.touched = !pristine(snap); } // nobody should come back to a city that can't light up
      compute(snap.data, snap.settings, snap.selectedSiteId); // refuse anything that doesn't compute
      return snap;
    } catch { return freshSnap(); }
  };
  const first = load();
  let state: AppState = { ...first, model: compute(first.data, first.settings, first.selectedSiteId), past: [], saving: storage ? 'ok' : 'off' };
  const listeners = new Set<() => void>();
  let timer: ReturnType<typeof setTimeout> | undefined, lastLabel = '', lastAt = 0;

  const save = () => {
    if (!storage) return;
    const demo = demoData(), { data } = state;
    const only = Object.fromEntries((Object.keys(data) as (keyof Dataset)[]).filter((k) => data[k] !== demo[k]).map((k) => [k, data[k]]));
    let saving: AppState['saving'] = 'ok';
    try { storage.setItem(key, JSON.stringify({ v: VERSION, settings: state.settings, origin: state.origin, touched: state.touched, selectedSiteId: state.selectedSiteId, data: only })); } catch { saving = 'too-big'; }
    if (saving !== state.saving) { state = { ...state, saving }; listeners.forEach((l) => l()); }
  };
  const set = (next: Snap, past = state.past) => {
    state = { ...state, ...next, past, model: compute(next.data, next.settings, next.selectedSiteId) };
    listeners.forEach((l) => l());
    clearTimeout(timer); timer = setTimeout(save, 150);
  };
  /** Change something. Quick repeats of the same thing (dragging a slider) become one undo step. */
  const change = (label: string, patch: Partial<Snap>, touched = true) => {
    const at = Date.now(), again = label === lastLabel && at - lastAt < 900 && state.past.length > 0;
    lastLabel = label; lastAt = at;
    set({ ...snapOf(state), ...patch, touched: touched || state.touched }, again ? state.past : [...state.past, { label, snap: snapOf(state) }].slice(-MAX_UNDO));
  };
  const settings = (patch: Partial<Settings>, label: string) => change(label, { settings: { ...state.settings, ...patch } });
  const data = (patch: Partial<Dataset>, label: string, origin?: Partial<Origin>) => change(label, { data: { ...state.data, ...patch }, origin: { ...state.origin, ...origin } });
  const freeName = (base: string, taken: string[]) => { const has = new Set(taken.map((t) => t.toLowerCase())); let i = 1; while (has.has(`${base} ${i}`.toLowerCase())) i++; return `${base} ${i}`; };

  return {
    get: () => state,
    subscribe: (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; },
    flush: () => { clearTimeout(timer); save(); },
    setNumber: (k: NumberKey, v: number) => { if (Number.isFinite(v) && v !== state.settings[k]) settings({ [k]: v }, k); },
    setWeight: (k: WeightKey, v: number) => settings({ weights: setWeight(state.settings.weights, k, v, WEIGHT_KEYS) }, `weight ${k}`),
    setPartWeight: (k: PartWeightKey, v: number) => settings({ partWeights: setWeight(state.settings.partWeights, k, v, PART_WEIGHT_KEYS) }, `part weight ${k}`),
    /** Put one setting back to where it started. */
    restore: (k: keyof Settings) => { if (JSON.stringify(state.settings[k]) !== JSON.stringify(DEFAULTS[k])) settings({ [k]: DEFAULTS[k] }, `${k} back to the start`); },
    setStuckFirst: (on: boolean) => settings({ stuckFirst: on }, 'vehicle stuck switch'),
    setSite: (id: string, patch: Partial<Pick<Site, 'fixedCost' | 'capacity' | 'replenishment' | 'infrastructure'>>) => data({ sites: state.data.sites.map((s) => (s.id === id ? { ...s, ...patch } : s)) }, `site ${id}`),
    selectSite: (id: string | null) => { if (id !== state.selectedSiteId) set({ ...snapOf(state), selectedSiteId: id }); },
    addSite: (at: LatLng): Site | null => {
      if (!insideMap(at)) return null;
      const name = freeName('New store', state.data.sites.map((s) => s.name));
      const site: Site = { id: slug(name), name, lat: at.lat, lng: at.lng, fixedCost: 450_000, capacity: 800, replenishment: 60, infrastructure: 60, dropped: true };
      change('dropping a store', { data: { ...state.data, sites: [...state.data.sites, site] }, selectedSiteId: site.id });
      lastLabel = ''; return site;
    },
    removeSite: (id: string) => change('removing a store', { data: { ...state.data, sites: state.data.sites.filter((s) => s.id !== id) }, selectedSiteId: state.selectedSiteId === id ? null : state.selectedSiteId }),
    /** A pin worth `units` confirmed parts, split across parts the way the rest of the data is. */
    addDemand: (at: LatLng, units = 200): string | null => {
      if (!insideMap(at) || units < 1 || !state.data.parts.length) return null;
      const name = freeName('Pin', state.data.demand.map((e) => e.area)), totals = new Map<string, number>();
      for (const a of summariseCached(state.data).areas) for (const [sku, p] of a.byPart) totals.set(sku, (totals.get(sku) ?? 0) + p.confirmed);
      const mix = totals.size ? [...totals] : state.data.parts.map((p) => [p.sku, 1] as [string, number]);
      mix.sort((a, b) => b[1] - a[1]);
      const sum = mix.reduce((t, [, v]) => t + v, 0) || 1, times = state.data.demand.length ? state.data.demand : demoData().demand;
      const rows: DemandEvent[] = []; let left = Math.round(units);
      mix.forEach(([sku, v], i) => {
        const quantity = i === mix.length - 1 ? left : Math.min(left, Math.round((v / sum) * units)); left -= quantity;
        for (let q = quantity, n = 0; q > 0; n++) { const take = Math.min(q, 8); q -= take; rows.push({ id: `${slug(name)}-${sku}-${n}`, at: times[(rows.length * 53 + 17) % times.length]!.at, area: name, lat: at.lat, lng: at.lng, sku, type: 'order', quantity: take, buyer: 'fleet', outcome: 'confirmed', kind: 'confirmed' }); }
      });
      data({ demand: [...state.data.demand, ...rows] }, 'dropping demand'); lastLabel = ''; return name;
    },
    removeArea: (name: string) => data({ demand: state.data.demand.filter((e) => e.area !== name) }, 'removing demand'),
    addOrder: (o: { area: string; sku: string; quantity: number; requiredMinutes: number; stuck?: boolean }): string => {
      const used = new Set(state.data.orders.map((x) => x.orderId)); let i = 1; while (used.has(`YOURS-${i}`)) i++;
      const line: OrderLine = { orderId: `YOURS-${i}`, customer: 'Your order', area: o.area, createdAt: state.model.now, requiredMinutes: o.requiredMinutes, sku: o.sku, quantity: o.quantity };
      data({ orders: [...state.data.orders, line], ...(o.stuck ? { stuckOrderIds: [...state.data.stuckOrderIds, line.orderId] } : {}) }, 'adding an order'); lastLabel = ''; return line.orderId;
    },
    removeOrder: (id: string) => data({ orders: state.data.orders.filter((o) => o.orderId !== id) }, 'removing an order'),
    /** Swap one file in. Only called with rows that passed every check. */
    replace: <K extends FileKind>(kind: K, rows: ParsedRows[K]) => {
      const patch: Partial<Dataset> = { [kind]: rows };
      if (kind === 'orders') patch.stuckOrderIds = [];
      const next = { ...state.data, ...patch };
      let set2 = state.settings;
      if (kind === 'demand') { const span = summariseCached(next).spanDays; set2 = { ...set2, daysCovered: span > 31 ? span : 30 }; }
      change(`loading ${kind}.csv`, { data: next, settings: set2, origin: { ...state.origin, [kind]: 'yours' }, selectedSiteId: kind === 'sites' ? null : state.selectedSiteId }); lastLabel = '';
    },
    clearDemand: () => { data({ demand: [] }, 'emptying the map', { demand: 'empty' }); lastLabel = ''; },
    /** An empty map is only a place to start building. If it's still empty when you leave, the demo demand comes back. Everything else you changed stays. */
    refill: (): boolean => { if (state.data.demand.length) return false; const next = { data: { ...state.data, demand: demoData().demand }, settings: { ...state.settings, daysCovered: DEFAULTS.daysCovered } }; set({ ...snapOf(state), ...next, origin: { ...state.origin, demand: 'demo' }, touched: !pristine(next) }, [...state.past, { label: 'bringing the demo back', snap: snapOf(state) }].slice(-MAX_UNDO)); lastLabel = ''; return true; },
    undo: (): string | null => { const last = state.past.at(-1); if (!last) return null; lastLabel = ''; set(last.snap, state.past.slice(0, -1)); return last.label; },
    reset: () => { lastLabel = ''; set(freshSnap(), []); clearTimeout(timer); try { storage?.removeItem(key); } catch { /* nothing to remove */ } },
  };
};
export type Store = ReturnType<typeof createStore>;

/** Always on screen, always true. */
export const dataLabel = (s: Pick<AppState, 'origin' | 'touched'>): string => {
  const kinds = Object.keys(s.origin) as FileKind[], yours = kinds.filter((k) => s.origin[k] === 'yours');
  if (yours.length === kinds.length) return 'Your data';
  if (yours.length) return `Your ${yours.join(', ')} · the rest is demo data`;
  if (s.origin.demand === 'empty') return 'Demo data, demand emptied';
  return s.touched ? 'Demo data, with your changes' : 'Demo data';
};
export const browserStorage = (): Storage | null => { try { const s = window.localStorage; s.setItem('__first_light', '1'); s.removeItem('__first_light'); return s; } catch { return null; } };
