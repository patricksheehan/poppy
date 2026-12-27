import {
  distanceMeters,
  fetchTransitlandDepartures,
  findNearestStop,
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

/**
 * Returns a function that loads the nearest stop and its departures for each
 * mode. It remembers the stops while you stay put, to save API requests.
 */
export function createNearbyLoader(apiKey: string) {
  const known = new Map<Mode, { at: LatLon; stop: StopGroup | undefined }>();

  async function loadMode(mode: Mode, here: LatLon): Promise<NearbyMode> {
    let entry = known.get(mode);
    if (!entry || distanceMeters(entry.at, here) > REUSE_WITHIN_METERS) {
      entry = { at: here, stop: await findNearestStop(here, mode, apiKey) };
      known.set(mode, entry);
    }
    const { stop } = entry;
    if (!stop) return { mode, departures: [] };
    const lists = await Promise.all(
      stop.stopIds.map((id) => fetchTransitlandDepartures(id, apiKey)),
    );
    return { mode, stop, departures: lists.flat().filter((d) => d.mode === mode) };
  }

  /** One mode failing does not hide the others. Throws only if all of them fail. */
  return async function load(here: LatLon): Promise<NearbyMode[]> {
    const results = await Promise.all(
      MODES.map((mode) =>
        loadMode(mode, here).catch(
          (e): NearbyMode => ({ mode, departures: [], error: String(e?.message ?? e) }),
        ),
      ),
    );
    if (results.every((r) => r.error)) throw new Error(results[0].error);
    return results;
  };
}
