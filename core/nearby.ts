import {
  type Access,
  distanceMeters,
  fetchDeparturesIfKnown,
  findKnownStops,
  findStops,
  type LeftOut,
  type StopGroup,
  withNewLines,
} from './transitland.ts';
import { MODES, type Departure, type LatLon, type Mode } from './types.ts';

/** One stop. A mode can have several. */
export interface NearbyMode {
  mode: Mode;
  stop?: StopGroup;
  departures: Departure[];
  /** On a mode's last stop: the ones after it, whose departures were not loaded. */
  others?: StopGroup[];
  error?: string;
}

const REUSE_WITHIN_METERS = 50;

/** A station in the app's list that no longer exists. */
class GoneError extends Error {}

/**
 * Returns a function that loads the nearest stops and their departures. It
 * remembers the stops while you stay put, to save API requests. `onGone` hears of
 * stations in the app's list that Transitland no longer has. `leftOut` can be kept for
 * the next loader, to save it time.
 */
export function createNearbyLoader(
  access: Access,
  onGone?: (stationId: string) => void,
  leftOut: LeftOut = new Map(),
) {
  const known = new Map<Mode, { at: LatLon; wanted: number; stops: StopGroup[] }>();

  /** The nearest `wanted` stops, even those without departures. */
  async function loadMode(mode: Mode, here: LatLon, wanted: number): Promise<NearbyMode[]> {
    const entry = known.get(mode);
    try {
      if (entry && entry.wanted >= wanted && distanceMeters(entry.at, here) <= REUSE_WITHIN_METERS) {
        return await loadStops(entry.stops.slice(0, wanted));
      }
      const stops = findKnownStops(here, mode, wanted) ?? (await findStops(here, mode, access, wanted));
      return await loadFirst(mode, here, wanted, stops);
    } catch (e) {
      // The list, or the server's own of bus stops, is out of date here. Ask for the stops instead.
      if (!(e instanceof GoneError)) throw e;
    }
    return loadFirst(mode, here, wanted, await findStops(here, mode, access, wanted));
  }

  /** Loads the first `wanted` of `stops`, all at once. */
  async function loadFirst(
    mode: Mode,
    here: LatLon,
    wanted: number,
    stops: StopGroup[],
  ): Promise<NearbyMode[]> {
    if (stops.length === 0) return [{ mode, departures: [] }];
    const used = stops.slice(0, wanted);
    const loaded = await loadStops(used);
    known.set(mode, { at: here, wanted, stops: used });
    loaded.at(-1)!.others = withNewLines(stops).slice(wanted);
    return loaded;
  }

  function loadStops(stops: StopGroup[]): Promise<NearbyMode[]> {
    return Promise.all(
      stops.map(async (stop) => ({ mode: stop.mode, stop, departures: await loadStop(stop) })),
    );
  }

  async function loadStop(stop: StopGroup): Promise<Departure[]> {
    const lists = await Promise.all(
      stop.stopIds.map(async (id) => {
        const departures = await fetchDeparturesIfKnown(id, access, stop.platformIds?.[id], leftOut);
        if (!departures && !/^\d+$/.test(id)) {
          onGone?.(id);
          throw new GoneError(`${stop.name} is gone`);
        }
        return departures ?? [];
      }),
    );
    return lists.flat().filter((d) => d.mode === stop.mode);
  }

  /**
   * Loads up to `stopsEach` stops for each of `modes`. One mode failing does not
   * hide the others. Throws only if all of them fail.
   */
  return async function load(
    here: LatLon,
    modes: Mode[] = MODES,
    stopsEach = 1,
  ): Promise<NearbyMode[]> {
    const results = await Promise.all(
      modes.map((mode) =>
        loadMode(mode, here, stopsEach).catch(
          (e): NearbyMode[] => [{ mode, departures: [], error: String(e?.message ?? e) }],
        ),
      ),
    );
    const all = results.flat();
    if (all.every((r) => r.error)) throw new Error(all[0].error);
    return all;
  };
}
