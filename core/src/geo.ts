/** Distances and the flat map both versions share. One map unit is one kilometre. */
export const MAP_CENTRE = { lat: 13.0, lng: 77.59 };
/** The piece of Bengaluru the map covers. Points outside it are refused with a reason. */
export const MAP_BOUNDS = { south: 12.72, west: 77.33, north: 13.3, east: 77.87 };

const RAD = Math.PI / 180;
export const EARTH_KM = 6371.0088;

export interface LatLng { lat: number; lng: number }

export const straightLineKm = (a: LatLng, b: LatLng): number => {
  const dLat = (b.lat - a.lat) * RAD;
  const dLng = (b.lng - a.lng) * RAD;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * RAD) * Math.cos(b.lat * RAD) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_KM * Math.asin(Math.min(1, Math.sqrt(h)));
};

const KM_PER_LAT = EARTH_KM * RAD;
const KM_PER_LNG = KM_PER_LAT * Math.cos(MAP_CENTRE.lat * RAD);

/** East is +x, south is +z, to match a Y-up 3D scene. */
export const toMap = (p: LatLng): { x: number; z: number } => ({
  x: (p.lng - MAP_CENTRE.lng) * KM_PER_LNG,
  z: -(p.lat - MAP_CENTRE.lat) * KM_PER_LAT,
});
export const fromMap = (x: number, z: number): LatLng => ({
  lat: MAP_CENTRE.lat - z / KM_PER_LAT,
  lng: MAP_CENTRE.lng + x / KM_PER_LNG,
});

export const insideMap = (p: LatLng): boolean =>
  p.lat >= MAP_BOUNDS.south && p.lat <= MAP_BOUNDS.north && p.lng >= MAP_BOUNDS.west && p.lng <= MAP_BOUNDS.east;

/** Straight line × road factor ÷ speed. */
export const travelMinutes = (km: number, roadFactor: number, speedKmh: number): number =>
  speedKmh > 0 ? ((km * roadFactor) / speedKmh) * 60 : Infinity;

/** How far away, in a straight line, a store can still deliver on time. */
export const reachKm = (promise: number, handling: number, roadFactor: number, speedKmh: number): number =>
  Math.max(0, ((promise - handling) / 60) * speedKmh / roadFactor);
