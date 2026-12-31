import { distanceMeters } from './transitland.ts';
import type { LatLon } from './types.ts';

/** Within this, the same stops will do. Stops can be a short walk apart, so no more than a fix may be wrong. */
export const MOVED_METERS = 100;

/**
 * The position to use after the device says it is at `fix`: still `used`, the very same
 * object, unless it has surely moved. An inexact fix, such as when only an approximate
 * location is shared, has to be further away than it may be wrong.
 */
export function settle(used: LatLon | undefined, fix: LatLon & { accuracy?: number | null }): LatLon {
  if (used && distanceMeters(used, fix) <= Math.max(MOVED_METERS, fix.accuracy ?? 0)) return used;
  return { lat: fix.lat, lon: fix.lon };
}
