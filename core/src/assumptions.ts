/** Every assumption the app makes, with its starting value and where it came from. */
import type { Settings } from './types';
import { km, lakh, mins, num, percent, rupees } from './format';

export type SourceTag = 'case' | 'ours' | 'demo' | 'news';
export const SOURCE_LABEL: Record<SourceTag, string> = {
  case: 'From the case', ours: 'Our call', demo: 'Made up for the demo', news: 'News report',
};

export const DEFAULTS: Settings = {
  promise: 60, processing: 10, picking: 15, dispatchWait: 5, roadFactor: 1.4, speed: 18,
  recovery: 50, growth: 0, orderValue: 3500, margin: 25, variableCost: 250, unitsPerOrder: 2,
  timeBest: 45, timeWorst: 120, costBest: 200_000, costWorst: 800_000, bikeMaxKg: 20, daysCovered: 30, coverDays: 7,
  weights: { demand: 25, delivery: 25, revenue: 20, cost: 15, replenishment: 10, infrastructure: 5 },
  partWeights: { demand: 40, margin: 20, stops: 20, lead: 10, space: 10 },
  pilotWeeks: 8, pilotOnTime: 90, pilotStockout: 5, stuckFirst: false,
};

export const RECOVERY = [
  { id: 'careful', label: 'Careful', rate: 30 },
  { id: 'base', label: 'Base', rate: 50 },
  { id: 'hopeful', label: 'Hopeful', rate: 70 },
] as const;

export type NumberKey = {
  [K in keyof Settings]: Settings[K] extends number ? K : never;
}[keyof Settings];

export type Group = 'Getting it there' | 'Demand' | 'Choosing the site' | 'Choosing the parts' | 'Money' | 'Orders' | 'The pilot' | 'The map and the story';
export const GROUPS: Group[] = ['Getting it there', 'Demand', 'Choosing the site', 'Choosing the parts', 'Money', 'Orders', 'The pilot', 'The map and the story'];

export interface Assumption {
  id: string;
  group: Group;
  label: string;
  source: SourceTag;
  note?: string;
  link?: { href: string; label: string };
  /** A number the person can change. */
  number?: { key: NumberKey; min: number; max: number; step: number; show: (v: number) => string };
  /** Something bigger than one number. */
  special?: 'weights' | 'partWeights' | 'siteCosts' | 'siteScores';
  /** A rule in words. */
  text?: string;
}

const n = (key: NumberKey, min: number, max: number, step: number, show: (v: number) => string) => ({ key, min, max, step, show });

export const ASSUMPTIONS: Assumption[] = [
  { id: 'promise', group: 'Getting it there', label: 'Delivery promise', source: 'case', number: n('promise', 20, 180, 5, mins) },
  { id: 'processing', group: 'Getting it there', label: 'Processing the order', source: 'case', number: n('processing', 0, 60, 1, mins) },
  { id: 'picking', group: 'Getting it there', label: 'Picking it off the shelf', source: 'case', number: n('picking', 0, 60, 1, mins) },
  { id: 'dispatchWait', group: 'Getting it there', label: 'Waiting for a rider', source: 'case', number: n('dispatchWait', 0, 60, 1, mins) },
  { id: 'roadFactor', group: 'Getting it there', label: 'Road distance', source: 'ours', note: 'Roads bend. We take the straight line and multiply.', number: n('roadFactor', 1, 2.5, 0.05, (v) => `straight line × ${v.toFixed(2).replace(/0$/, '')}`) },
  { id: 'speed', group: 'Getting it there', label: 'Average delivery speed', source: 'ours', number: n('speed', 6, 60, 1, (v) => `${num(v)} km/h`) },
  { id: 'centre', group: 'Getting it there', label: 'Where we measure to', source: 'ours', text: 'The middle of each area. Someone at the edge waits a little more or less.' },

  { id: 'recovery', group: 'Demand', label: 'Missed orders we could win back', source: 'case', note: 'The case gives 30%, 50% and 70%.', number: n('recovery', 0, 100, 5, (v) => percent(v / 100)) },
  { id: 'growth', group: 'Demand', label: 'Demand growth', source: 'ours', number: n('growth', -50, 100, 5, (v) => `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v)}%`) },
  { id: 'daysCovered', group: 'Demand', label: 'Days a demand file covers', source: 'ours', note: 'Everything is scaled to a 30-day month. A longer file is scaled down by itself.', number: n('daysCovered', 7, 366, 1, (v) => `${num(v)} days`) },
  { id: 'searches', group: 'Demand', label: 'Searches, views and carts', source: 'case', text: 'Never added to demand. Looking is not ordering.' },
  { id: 'buyers', group: 'Demand', label: 'Who buys', source: 'case', text: 'Only businesses: truck and bus fleets, the workshops that repair them, and parts shops. Nobody buys for a private car.' },
  { id: 'demoDemand', group: 'Demand', label: 'Demand in each area', source: 'demo', text: 'Invented, so the map has something to show. Swap in a real file under Your data.' },

  { id: 'weights', group: 'Choosing the site', label: 'What matters in a site', source: 'case', special: 'weights', note: 'Always adds up to 100.' },
  { id: 'demandScore', group: 'Choosing the site', label: 'Demand score', source: 'ours', text: 'The share of all potential units a site can reach inside the promise.' },
  { id: 'revenueScore', group: 'Choosing the site', label: 'Revenue score', source: 'ours', text: 'The share of all potential revenue a site can reach inside the promise.' },
  { id: 'timeBest', group: 'Choosing the site', label: 'Delivery time that scores 100', source: 'ours', note: 'We score the average time to every area, weighted by demand.', number: n('timeBest', 10, 120, 5, (v) => `${num(v)} min or less`) },
  { id: 'timeWorst', group: 'Choosing the site', label: 'Delivery time that scores 0', source: 'ours', number: n('timeWorst', 50, 300, 5, (v) => `${num(v)} min or more`) },
  { id: 'costBest', group: 'Choosing the site', label: 'Monthly cost that scores 100', source: 'ours', number: n('costBest', 50_000, 500_000, 10_000, (v) => `${lakh(v)} or less`) },
  { id: 'costWorst', group: 'Choosing the site', label: 'Monthly cost that scores 0', source: 'ours', number: n('costWorst', 510_000, 2_000_000, 10_000, (v) => `${lakh(v)} or more`) },
  { id: 'siteScores', group: 'Choosing the site', label: 'Restocking and building scores', source: 'ours', special: 'siteScores', note: 'Entered by hand, 0 to 100. A visit should replace them.' },

  { id: 'partWeights', group: 'Choosing the parts', label: 'What earns a place on the shelf', source: 'ours', special: 'partWeights', note: 'Always adds up to 100.' },
  { id: 'classes', group: 'Choosing the parts', label: 'A, B and C parts', source: 'case', text: 'A is the first 80% of value, B the next 15%, C the rest. A part that crosses a line stays in the class it started in.' },
  { id: 'coverDays', group: 'Choosing the parts', label: 'Extra days on the opening shelf', source: 'ours', note: 'We open with the reorder point plus this many days of demand.', number: n('coverDays', 0, 30, 1, (v) => `${num(v)} days`) },
  { id: 'space', group: 'Choosing the parts', label: 'Space a part takes', source: 'ours', text: 'We use weight as a stand-in. Lighter parts score higher.' },
  { id: 'demoParts', group: 'Choosing the parts', label: 'Prices, costs, weights and stock', source: 'demo', text: 'Invented. We never say which vehicle a part fits, because the data doesn’t.' },

  { id: 'orderValue', group: 'Money', label: 'Average order', source: 'case', number: n('orderValue', 500, 15_000, 100, rupees) },
  { id: 'margin', group: 'Money', label: 'Margin', source: 'case', number: n('margin', 1, 70, 1, (v) => percent(v / 100)) },
  { id: 'variableCost', group: 'Money', label: 'Cost to deliver one order', source: 'case', number: n('variableCost', 0, 1_500, 10, rupees) },
  { id: 'unitsPerOrder', group: 'Money', label: 'Parts in one order', source: 'ours', note: 'Monthly orders = parts a site can reach ÷ this.', number: n('unitsPerOrder', 1, 20, 1, (v) => num(v)) },
  { id: 'siteCosts', group: 'Money', label: 'Monthly cost of each site', source: 'case', special: 'siteCosts', note: 'Starts near the case’s ₹4,50,000. We varied it by area.' },

  { id: 'priority', group: 'Orders', label: 'Who goes first', source: 'case', text: '60% urgency, 40% cart value. Ties go to the earliest deadline, then the earliest order, then the order ID.' },
  { id: 'now', group: 'Orders', label: 'What time it is', source: 'ours', text: 'The clock stands still at the newest order in the list. Nothing changes by itself.' },
  { id: 'bikeMaxKg', group: 'Orders', label: 'Goes by bike', source: 'ours', note: 'Anything heavier goes by three-wheeler.', number: n('bikeMaxKg', 1, 60, 1, (v) => `up to ${num(v)} kg`) },
  { id: 'stock', group: 'Orders', label: 'Stock check', source: 'ours', text: 'Each order is checked against free stock on its own. Reservations are left out on purpose.' },
  { id: 'stuck', group: 'Orders', label: '“Vehicle stuck” switch', source: 'ours', text: 'A suggestion, not part of the case. Off to begin with. It moves a stuck vehicle to the front and leaves every score alone.' },

  { id: 'pilotWeeks', group: 'The pilot', label: 'Length of the pilot', source: 'ours', number: n('pilotWeeks', 2, 26, 1, (v) => `${num(v)} weeks`) },
  { id: 'pilotOnTime', group: 'The pilot', label: 'Delivered inside the promise', source: 'ours', number: n('pilotOnTime', 50, 100, 1, (v) => percent(v / 100)) },
  { id: 'pilotStockout', group: 'The pilot', label: 'Orders lost to empty shelves', source: 'ours', number: n('pilotStockout', 0, 40, 1, (v) => `under ${percent(v / 100)}`) },

  { id: 'mapReal', group: 'The map and the story', label: 'Roads, lakes and names', source: 'news', text: 'Real, from OpenStreetMap. Kannada names are OpenStreetMap’s own.', link: { href: 'https://www.openstreetmap.org/copyright', label: 'OpenStreetMap' } },
  { id: 'mapBuildings', group: 'The map and the story', label: 'Buildings', source: 'ours', text: 'Illustrative. They follow real roads but they are not real buildings.' },
  { id: 'areaPoints', group: 'The map and the story', label: 'Where each area sits', source: 'ours', text: `One point per area, each within ${km(1)} of OpenStreetMap’s own.` },
  { id: 'flyover', group: 'The map and the story', label: 'Truck hours at the Peenya flyover', source: 'news', text: 'Closed to heavy and medium goods vehicles 7–11 am and 4–10 pm.', link: { href: 'https://www.oneindia.com/bengaluru/bengaluru-traffic-rules-two-wheelers-autos-and-goods-vehicles-not-allowed-on-5-flyovers-8191505.html', label: 'Oneindia, Aug 2026' } },
  { id: 'warnings', group: 'The map and the story', label: 'Early warnings from vehicles', source: 'demo', text: 'Simulated. Shown only when you switch them on, and never added to demand.' },
];
