// Checks what visitors ask for, and what the server then asks Transitland.
import { isEncodedStationId } from '../core/stations.ts';
import { MODES, type LatLon, type Mode } from '../core/types.ts';
import { isSubwayStation } from './subway.ts';

const MAX_RADIUS_METERS = 25_000; // the widest search in core/stops.ts
const MAX_STOPS = 6; // the app shows up to 6, and the widget 4

export interface Nearby {
  here: LatLon;
  modes: Mode[];
  stopsEach: number;
  /** Only scheduled times will be shown, which some live feeds lack. */
  timetable: boolean;
}

export interface Lookup {
  /** Path and query to ask Transitland for. Also the cache key. */
  path: string;
  cacheSeconds: number;
}

/** For requests without `modes`. Only early versions of the widget make those, and they cannot read ferries. */
const OLD_WIDGET_MODES: Mode[] = MODES.filter((mode) => mode !== 'ferry');

/**
 * `/nearby?lat=&lon=` is the nearest stop of every mode but ferries, in one small answer.
 * `&modes=subway,bus` limits it to those, which is faster and costs fewer requests.
 * `&modes=bus&stops=3` gives several stops, which takes a single mode.
 * `&timetable=true` is for showing scheduled times. Without it, some agencies' are left out.
 */
export function parseNearby(url: URL): Nearby | undefined {
  if (url.pathname !== '/nearby') return undefined;
  const here = { lat: number(url, 'lat'), lon: number(url, 'lon') };
  const wanted = url.searchParams.get('modes')?.split(',');
  const modes = wanted ? MODES.filter((mode) => wanted.includes(mode)) : OLD_WIDGET_MODES;
  const stopsEach = Number(url.searchParams.get('stops') ?? 1);
  const valid =
    isOnEarth(here) &&
    modes.length > 0 &&
    Number.isInteger(stopsEach) &&
    stopsEach >= 1 &&
    stopsEach <= (modes.length === 1 ? MAX_STOPS : 1);
  return valid ? { here, modes, stopsEach, timetable: url.searchParams.get('timetable') === 'true' } : undefined;
}

/** Rebuilds a request of the loader's from checked values. Visitors cannot make these. */
export function parseLookup(url: URL): Lookup | undefined {
  const departures = /^\/stops\/([^/]+)\/departures$/.exec(url.pathname);
  if (departures) {
    const isKnown = isEncodedStationId(departures[1]) || isSubwayStation(decodeURIComponent(departures[1]));
    if (!/^\d{1,15}$/.test(departures[1]) && !isKnown) return undefined;
    // Not encoded, because on the way from Cloudflare to Transitland that seems to happen
    // again ("%253A"), and then no station is found. The ids need no encoding.
    const id = decodeURIComponent(departures[1]);
    return { path: `/stops/${id}/departures?next=7200&limit=200`, cacheSeconds: 45 };
  }
  if (url.pathname !== '/stops') return undefined;

  const [lat, lon, radius] = [number(url, 'lat'), number(url, 'lon'), number(url, 'radius')];
  const types = url.searchParams.get('served_by_route_types') ?? '';
  const valid =
    isOnEarth({ lat, lon }) &&
    radius > 0 &&
    radius <= MAX_RADIUS_METERS &&
    /^\d{1,4}(,\d{1,4}){0,79}$/.test(types);
  if (!valid) return undefined;

  const query = new URLSearchParams({
    // About 100 m: neighbours share an answer, and exact locations go no further.
    // The app sorts stops by its own, exact position.
    lat: lat.toFixed(3),
    lon: lon.toFixed(3),
    radius: String(Math.round(radius)),
    served_by_route_types: types,
    limit: '1000',
  });
  if (url.searchParams.get('include_routes') === 'true') query.set('include_routes', 'true');
  // Stop ids change when an agency publishes a new timetable, so not for too long.
  return { path: `/stops?${query}`, cacheSeconds: 3_600 };
}

function number(url: URL, name: string): number {
  return parseFloat(url.searchParams.get(name) ?? '');
}

function isOnEarth({ lat, lon }: LatLon): boolean {
  return Math.abs(lat) <= 90 && Math.abs(lon) <= 180;
}
