import type { NearbyMode } from './nearby.ts';
import { findKnownStops } from './transitland.ts';
import type { LatLon, Mode } from './types.ts';

/** How long to count down from one answer. After this it is too old to trust. */
export const USABLE_MS = 3_600_000;

/** The answer for one mode. */
export interface ModeResult {
  mode: Mode;
  stopsEach: number;
  nearby: NearbyMode[];
  updatedAt: number;
}

export interface Shown {
  /** Those that are `pending` are stops whose times are still to come. */
  nearby: (NearbyMode & { pending?: boolean })[];
  /** Of the oldest times in it. Undefined when it has none. */
  updatedAt?: number;
  /** Whether `nearby` is everything asked for, not just part of it. */
  complete: boolean;
}

/**
 * What to show for `modes` now, from `results` (newest first) that are all for `here`. Old
 * times are left out but their stops stay, and unknown stops come from the list of stations.
 */
export function whatToShow(
  results: ModeResult[],
  here: LatLon | undefined,
  modes: Mode[],
  stopsEach: number,
  now: number,
): Shown {
  const shown: Shown = { nearby: [], complete: true };
  for (const mode of modes) {
    const ofMode = results.filter((r) => r.mode === mode);
    const full = ofMode.find((r) => r.stopsEach >= stopsEach);
    const result = full ?? ofMode[0];
    if (!full) shown.complete = false;
    if (!result) {
      const stops = here ? findKnownStops(here, mode, stopsEach) ?? [] : [];
      shown.nearby.push(
        ...stops.slice(0, stopsEach).map((stop) => ({ mode, stop, departures: [], pending: true })),
      );
    } else if (now - result.updatedAt < USABLE_MS) {
      shown.nearby.push(...result.nearby.slice(0, stopsEach));
      shown.updatedAt = Math.min(shown.updatedAt ?? Infinity, result.updatedAt);
    } else {
      shown.complete = false;
      shown.nearby.push(
        ...result.nearby
          .filter((n) => n.stop)
          .slice(0, stopsEach)
          .map(({ stop }) => ({ mode, stop, departures: [], pending: true })),
      );
    }
  }
  return shown;
}
