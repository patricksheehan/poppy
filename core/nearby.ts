import {
  type Access,
  distanceMeters,
  fetchTransitlandDepartures,
  findStops,
  type StopGroup,
} from './transitland.ts';
import { MODES, type Departure, type LatLon, type Mode } from './types.ts';

export interface NearbyMode {
  mode: Mode;
  stop?: StopGroup;
  departures: Departure[];
  error?: string;
}

const REUSE_WITHIN_METERS = 50;
// The nearest stop may be idle, e.g. one that only night buses use.
const MAX_STOPS_TRIED = 3;

/**
 * Returns a function that loads the nearest stop and its departures for each
 * of `modes`. It remembers the stops while you stay put, to save API requests.
 */
export function createNearbyLoader(access: Access, modes: Mode[] = MODES) {
  const known = new Map<Mode, { at: LatLon; stop: StopGroup }>();

  async function loadMode(mode: Mode, here: LatLon): Promise<NearbyMode> {
    const entry = known.get(mode);
    if (entry && distanceMeters(entry.at, here) <= REUSE_WITHIN_METERS) {
      const departures = await loadStop(entry.stop);
      if (departures.length > 0) return { mode, stop: entry.stop, departures };
    }
    const stops = await findStops(here, mode, access);
    for (const stop of stops.slice(0, MAX_STOPS_TRIED)) {
      const departures = await loadStop(stop);
      if (departures.length > 0) {
        known.set(mode, { at: here, stop });
        return { mode, stop, departures };
      }
    }
    known.delete(mode);
    return { mode, stop: stops[0], departures: [] };
  }

  async function loadStop(stop: StopGroup): Promise<Departure[]> {
    const lists = await Promise.all(
      stop.stopIds.map((id) => fetchTransitlandDepartures(id, access)),
    );
    return lists.flat().filter((d) => d.mode === stop.mode);
  }

  /** One mode failing does not hide the others. Throws only if all of them fail. */
  return async function load(here: LatLon): Promise<NearbyMode[]> {
    const results = await Promise.all(
      modes.map((mode) =>
        loadMode(mode, here).catch(
          (e): NearbyMode => ({ mode, departures: [], error: String(e?.message ?? e) }),
        ),
      ),
    );
    if (results.every((r) => r.error)) throw new Error(results[0].error);
    return results;
  };
}
