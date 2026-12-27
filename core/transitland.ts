// Transitland (https://www.transit.land) merges static timetables and live
// predictions for most agencies, so one client covers every mode.
import { getJson } from './http.ts';
import type { Departure, LatLon, Mode } from './types.ts';

const BASE = 'https://transit.land/api/v2/rest';

// GTFS basic route types, plus the extended ones that some agencies use.
const range = (from: number, to: number) =>
  Array.from({ length: to - from + 1 }, (_, i) => from + i);
export const ROUTE_TYPES: Record<Mode, number[]> = {
  lightRail: [0, 5, ...range(900, 906)], // tram / streetcar / light rail, cable car
  train: [1, 2, 12, ...range(100, 117), ...range(400, 405)], // metro, rail, monorail
  bus: [3, 11, ...range(200, 209), ...range(700, 716), 800], // bus, trolleybus
};

export function modeOf(routeType: number): Mode | undefined {
  return (Object.keys(ROUTE_TYPES) as Mode[]).find((m) => ROUTE_TYPES[m].includes(routeType));
}

// Look close by first and widen only when nothing is there.
const SEARCH_RADII: Record<Mode, number[]> = {
  bus: [400, 1_600, 8_000],
  lightRail: [1_600, 8_000, 40_000],
  train: [3_200, 16_000, 60_000],
};

// Agencies often appear in several feeds. In the Bay Area only the regional
// feed has live predictions for all of them.
const PREFERRED_FEEDS = ['f-sf~bay~area~rg'];

/** A place to board, made up of one or more stops (both sides of the street). */
export interface StopGroup {
  mode: Mode;
  name: string;
  distanceMeters: number;
  stopIds: string[];
}

export async function findNearestStop(
  here: LatLon,
  mode: Mode,
  apiKey: string,
): Promise<StopGroup | undefined> {
  for (const radius of SEARCH_RADII[mode]) {
    const url = new URL(`${BASE}/stops`);
    url.searchParams.set('lat', String(here.lat));
    url.searchParams.set('lon', String(here.lon));
    url.searchParams.set('radius', String(radius));
    url.searchParams.set('served_by_route_types', ROUTE_TYPES[mode].join(','));
    // Results are not in distance order, so a truncated page could miss the nearest.
    url.searchParams.set('limit', '1000');
    url.searchParams.set('apikey', apiKey);
    const group = pickStopGroup((await getJson(url)).stops ?? [], here, mode);
    if (group) return group;
  }
  return undefined;
}

const SAME_PLACE_METERS = 150;
const MAX_STOPS_PER_GROUP = 4; // each stop costs one API request

export function pickStopGroup(rawStops: any[], here: LatLon, mode: Mode): StopGroup | undefined {
  // Collapse platforms into their station, which returns all its platforms at once.
  const byId = new Map<string, Candidate>();
  for (const raw of rawStops) {
    const place = raw.parent ?? raw;
    const coords = place.geometry?.coordinates ?? raw.geometry?.coordinates;
    if (!coords) continue;
    const at = { lat: coords[1], lon: coords[0] };
    byId.set(String(place.id), {
      id: String(place.id),
      name: place.stop_name ?? raw.stop_name ?? '',
      feed: raw.feed_version?.feed?.onestop_id ?? '',
      at,
      distance: distanceMeters(here, at),
    });
  }
  const sorted = [...byId.values()].sort((a, b) => a.distance - b.distance);
  let nearest = sorted[0];
  if (!nearest) return undefined;

  const around = sorted.filter((s) => distanceMeters(s.at, nearest.at) <= SAME_PLACE_METERS);
  nearest = around.find((s) => PREFERRED_FEEDS.includes(s.feed)) ?? nearest;

  // Opposite sides of a street are separate stops with the same (or swapped) name.
  const place = placeKey(nearest.name);
  const members = around
    .filter((s) => s.feed === nearest.feed && placeKey(s.name) === place)
    .slice(0, MAX_STOPS_PER_GROUP);
  return {
    mode,
    name: nearest.name,
    distanceMeters: nearest.distance,
    stopIds: members.map((s) => s.id),
  };
}

interface Candidate {
  id: string;
  name: string;
  feed: string;
  at: LatLon;
  distance: number;
}

/** "Mission St & 16th St" and "16th Street / Mission" give the same key. */
export function placeKey(name: string): string {
  return name
    .toLowerCase()
    .split(/\s*(?:&|\/|@|\band\b)\s*/)
    .map((part) => part.replace(/\b(street|st|avenue|ave|boulevard|blvd|road|rd)\b\.?/g, '').trim())
    .sort()
    .join('|');
}

/** `stopId` is a Transitland id, Onestop ID, or "<feed onestop id>:<gtfs stop_id>". */
export async function fetchTransitlandDepartures(
  stopId: string,
  apiKey: string,
  withinSeconds = 7_200,
): Promise<Departure[]> {
  const url = new URL(`${BASE}/stops/${encodeURIComponent(stopId)}/departures`);
  url.searchParams.set('next', String(withinSeconds));
  url.searchParams.set('limit', '200');
  url.searchParams.set('apikey', apiKey);
  return parseTransitlandDepartures(await getJson(url), stopId);
}

export function parseTransitlandDepartures(json: any, stopId: string): Departure[] {
  const found = new Map<string, Departure>();
  for (const stop of json.stops ?? []) {
    for (const place of [stop, ...(stop.children ?? [])]) {
      for (const d of place.departures ?? []) {
        const route = d.trip?.route;
        const mode = modeOf(route?.route_type);
        const gone = [d.schedule_relationship, d.trip?.schedule_relationship];
        if (!mode || gone.some((s) => ['CANCELED', 'SKIPPED', 'DELETED'].includes(s))) continue;
        const live = d.departure?.estimated_utc;
        const time = Date.parse(live ?? d.departure?.scheduled_utc);
        if (Number.isNaN(time)) continue;
        // Service date matters: one trip_id runs every day.
        const key = `${d.trip.trip_id}|${d.service_date}|${d.stop_sequence}`;
        if (found.get(key)?.realtime && !live) continue;
        found.set(key, {
          mode,
          route: route.route_short_name || '',
          destination: d.stop_headsign || d.trip.trip_headsign || route.route_long_name || '',
          direction: String(d.trip.direction_id ?? ''),
          stopId,
          time,
          realtime: Boolean(live),
          color: route.route_color ? `#${String(route.route_color).replace('#', '')}` : undefined,
        });
      }
    }
  }
  return [...found.values()];
}

export function distanceMeters(a: LatLon, b: LatLon): number {
  const rad = Math.PI / 180;
  const h =
    Math.sin(((b.lat - a.lat) * rad) / 2) ** 2 +
    Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(((b.lon - a.lon) * rad) / 2) ** 2;
  return 2 * 6_371_000 * Math.asin(Math.sqrt(h));
}
