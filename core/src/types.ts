/** Shapes shared by both versions of First Light. */

export type Buyer = 'fleet' | 'workshop' | 'retailer';

/**
 * How a demand row is counted.
 * - confirmed: an order that went through
 * - unfulfilled: somebody asked, it was checked, and nobody could supply it
 * - ignored: searches, views, carts and unchecked requests. Never added to demand.
 */
export type DemandKind = 'confirmed' | 'unfulfilled' | 'ignored';

export interface DemandEvent {
  id: string;
  /** Wall-clock time in Bengaluru, minutes since 1970-01-01 00:00. */
  at: number;
  area: string;
  lat: number;
  lng: number;
  sku: string;
  type: string;
  quantity: number;
  buyer: Buyer;
  outcome: string;
  kind: DemandKind;
}

export interface Part {
  sku: string;
  name: string;
  category: string;
  price: number;
  cost: number;
  weightKg: number;
  leadDays: number;
  stopsVehicle: boolean;
  onHand: number;
  reserved: number;
  safetyStock: number;
}

export interface OrderLine {
  orderId: string;
  customer: string;
  area: string;
  /** Wall-clock minutes, same clock as DemandEvent.at */
  createdAt: number;
  requiredMinutes: number;
  sku: string;
  quantity: number;
}

export interface Site {
  id: string;
  name: string;
  lat: number;
  lng: number;
  fixedCost: number;
  capacity: number;
  replenishment: number;
  infrastructure: number;
  /** Dropped on the map by the person using the app. */
  dropped?: boolean;
}

export interface Dataset {
  demand: DemandEvent[];
  parts: Part[];
  orders: OrderLine[];
  sites: Site[];
  /** Orders somebody has marked as "the vehicle can't move". Used only by the proposed switch. */
  stuckOrderIds: string[];
}

export type WeightKey = 'demand' | 'delivery' | 'revenue' | 'cost' | 'replenishment' | 'infrastructure';
export type Weights = Record<WeightKey, number>;

export type PartWeightKey = 'demand' | 'margin' | 'stops' | 'lead' | 'space';
export type PartWeights = Record<PartWeightKey, number>;

/** Every value a person can change. Defaults live in assumptions.ts */
export interface Settings {
  promise: number;
  processing: number;
  picking: number;
  dispatchWait: number;
  roadFactor: number;
  speed: number;
  recovery: number;
  growth: number;
  orderValue: number;
  margin: number;
  variableCost: number;
  unitsPerOrder: number;
  timeBest: number;
  timeWorst: number;
  costBest: number;
  costWorst: number;
  bikeMaxKg: number;
  daysCovered: number;
  coverDays: number;
  weights: Weights;
  partWeights: PartWeights;
  pilotWeeks: number;
  pilotOnTime: number;
  pilotStockout: number;
  /** Proposed rule, off by default: a stuck vehicle goes to the front. */
  stuckFirst: boolean;
}
