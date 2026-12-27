// Transitland (https://www.transit.land) merges static timetables and live
// predictions for most agencies, so one client covers every mode.
import { getJson } from './http.ts';
import { hasEveryStation, rawStations } from './stations.ts';
import { BAY_AREA_FEED, riderName } from './stopNames.ts';
import type { Departure, LatLon, Mode } from './types.ts';

const TRANSITLAND = 'https://transit.land/api/v2/rest';

type Params = Record<string, string>;

/**
 * Your own key, or, inside the server that has one (see worker/), a function that
 * makes the request.
 */
export type Access =
  | { apiKey: string }
  | { request: (path: string, params: Params) => Promise<any> };

function get(path: string, params: Params, access: Access): Promise<any> {
  if ('request' in access) return access.request(path, params);
  const url = new URL(TRANSITLAND + path);
  for (const [name, value] of Object.entries(params)) url.searchParams.set(name, value);
  return getJson(url, { apikey: access.apiKey });
}

// GTFS basic route types, plus the extended ones that some agencies use.
const range = (from: number, to: number) =>
  Array.from({ length: to - from + 1 }, (_, i) => from + i);
export const ROUTE_TYPES: Record<Mode, number[]> = {
  lightRail: [0, 5, ...range(900, 906)], // tram / streetcar / light rail, cable car
  subway: [1, 12, ...range(400, 405)], // metro (BART too), monorail
  train: [2, ...range(100, 117)], // rail, e.g. Caltrain and Amtrak
  bus: [3, 11, ...range(200, 209), ...range(700, 716), 800], // bus, trolleybus
};

export function modeOf(routeType: number): Mode | undefined {
  return (Object.keys(ROUTE_TYPES) as Mode[]).find((m) => ROUTE_TYPES[m].includes(routeType));
}

// Look close by first and widen only when nothing is there.
const SEARCH_RADII: Record<Mode, number[]> = {
  bus: [400, 1_600],
  lightRail: [1_600, 5_000],
  subway: [3_200, 25_000],
  train: [3_200, 25_000],
};

// Agencies often appear in several feeds. In the Bay Area only the regional
// feed has live predictions for all of them.
const PREFERRED_FEEDS = [BAY_AREA_FEED];

/** A place to board, made up of one or more stops (both sides of the street). */
export interface StopGroup {
  mode: Mode;
  name: string;
  distanceMeters: number;
  stopIds: string[];
  /** Its lines of this mode. Empty unless findStops was asked for several stops. */
  routeIds: string[];
}

/**
 * Nearest first. Searches wider until there are `wanted`, and then leaves out street
 * stops that only repeat the lines of nearer ones, e.g. the next corner.
 */
export async function findStops(
  here: LatLon,
  mode: Mode,
  access: Access,
  wanted = 1,
): Promise<StopGroup[]> {
  let groups: StopGroup[] = [];
  for (const radius of SEARCH_RADII[mode]) {
    const params: Params = {
      lat: String(here.lat),
      lon: String(here.lon),
      radius: String(radius),
      served_by_route_types: ROUTE_TYPES[mode].join(','),
      // Results are not in distance order, so a truncated page could miss the nearest.
      limit: '1000',
    };
    if (wanted > 1) params.include_routes = 'true';
    groups = toGroups((await get('/stops', params, access)).stops ?? [], here, mode, wanted);
    if (groups.length >= wanted) break;
  }
  return groups;
}

/**
 * Like findStops, but from the list of stations in the app, so at once and for free.
 * Undefined when the list cannot tell, which is always so for buses.
 */
export function findKnownStops(here: LatLon, mode: Mode, wanted = 1): StopGroup[] | undefined {
  if (mode === 'bus') return undefined;
  const near = rawStations(mode).map((raw) => {
    const [lon, lat] = raw.geometry.coordinates;
    return { raw, distance: distanceMeters(here, { lat, lon }) };
  });
  let groups: StopGroup[] = [];
  for (const radius of SEARCH_RADII[mode]) {
    groups = toGroups(near.filter((s) => s.distance <= radius).map((s) => s.raw), here, mode, wanted);
    if (groups.length >= wanted) break;
  }
  return groups.length > 0 || hasEveryStation(here) ? groups : undefined;
}

function toGroups(rawStops: any[], here: LatLon, mode: Mode, wanted: number): StopGroup[] {
  const groups = groupStops(rawStops, here, mode);
  return wanted > 1 && (mode === 'bus' || mode === 'lightRail') ? withNewLines(groups) : groups;
}

function withNewLines(groups: StopGroup[]): StopGroup[] {
  const seen = new Set<string>();
  return groups.filter(({ routeIds }) => {
    const isNew = routeIds.length === 0 || routeIds.some((id) => !seen.has(id));
    routeIds.forEach((id) => seen.add(id));
    return isNew;
  });
}

const SAME_PLACE_METERS = 150; // when the names match
const ADJACENT_METERS = 40; // whatever the names
const MAX_STOPS_PER_GROUP = 4; // each stop costs one API request

export function groupStops(rawStops: any[], here: LatLon, mode: Mode): StopGroup[] {
  // Collapse platforms into their station, which returns all its platforms at once.
  const byId = new Map<string, Candidate>();
  for (const raw of rawStops) {
    const place = raw.parent ?? raw;
    const coords = place.geometry?.coordinates ?? raw.geometry?.coordinates;
    if (!coords) continue;
    const at = { lat: coords[1], lon: coords[0] };
    const feed = raw.feed_version?.feed?.onestop_id ?? '';
    const routeIds = (raw.route_stops ?? [])
      .filter((r: any) => (r.route?.mode ?? modeOf(r.route?.route_type)) === mode)
      .map((r: any) => String(r.route.id));
    byId.set(String(place.id), {
      id: String(place.id),
      name: riderName(place.stop_name ?? raw.stop_name ?? '', feed),
      feed,
      at,
      distance: distanceMeters(here, at),
      routeIds: [...(byId.get(String(place.id))?.routeIds ?? []), ...routeIds], // of every platform
    });
  }
  let left = [...byId.values()].sort((a, b) => a.distance - b.distance);
  if (left.some((s) => PREFERRED_FEEDS.includes(s.feed))) {
    left = left.filter((s) => PREFERRED_FEEDS.includes(s.feed));
  }

  const groups: StopGroup[] = [];
  while (left.length > 0) {
    // Opposite sides of a street are separate stops, usually with the same (or
    // swapped) name. Some are named differently but stand right next to each other.
    const nearest = left[0];
    const place = placeKey(nearest.name);
    const sameName = (s: Candidate) => placeKey(s.name) === place;
    const members = left
      .filter(
        (s) =>
          s.feed === nearest.feed &&
          distanceMeters(s.at, nearest.at) <= (sameName(s) ? SAME_PLACE_METERS : ADJACENT_METERS),
      )
      .sort((a, b) => Number(sameName(b)) - Number(sameName(a)));
    const used = members.slice(0, MAX_STOPS_PER_GROUP);
    groups.push({
      mode,
      name: nearest.name,
      distanceMeters: nearest.distance,
      stopIds: used.map((s) => s.id),
      routeIds: [...new Set(used.flatMap((s) => s.routeIds))],
    });
    left = left.filter((s) => !members.includes(s));
  }
  return groups;
}

interface Candidate {
  id: string;
  name: string;
  feed: string;
  at: LatLon;
  distance: number;
  routeIds: string[];
}

/** "Mission St & 16th St" and "16th Street / Mission" give the same key. */
export function placeKey(name: string): string {
  return name
    .toLowerCase()
    .replace(/\(.*?\)/g, '') // "Broadway & 14th St (12th St BART)"
    .split(/\s*(?:&|\/|@|\band\b)\s*/)
    .map((part) => part.replace(/\b(street|st|avenue|ave|boulevard|blvd|road|rd)\b\.?/g, '').trim())
    .sort()
    .join('|');
}

/** `stopId` is a Transitland id, Onestop ID, or "<feed onestop id>:<gtfs stop_id>". */
export async function fetchTransitlandDepartures(
  stopId: string,
  access: Access,
): Promise<Departure[]> {
  return (await fetchDeparturesIfKnown(stopId, access)) ?? [];
}

/** Undefined when Transitland has no such stop, e.g. because the agency has removed it. */
export async function fetchDeparturesIfKnown(
  stopId: string,
  access: Access,
): Promise<Departure[] | undefined> {
  const path = `/stops/${encodeURIComponent(stopId)}/departures`;
  const params = { next: '7200', limit: '200' }; // two hours
  const json = await get(path, params, access);
  return json.stops?.length === 0 ? undefined : parseTransitlandDepartures(json, stopId);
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
          route: lineName(route.route_short_name),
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

/** BART's names ("Blue-N") only repeat the colour and direction that are already shown. */
function lineName(shortName?: string): string {
  return shortName && !/^(red|orange|yellow|green|blue|gr[ae]y|beige)-[ns]$/i.test(shortName)
    ? shortName
    : '';
}

export function distanceMeters(a: LatLon, b: LatLon): number {
  const rad = Math.PI / 180;
  const h =
    Math.sin(((b.lat - a.lat) * rad) / 2) ** 2 +
    Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(((b.lon - a.lon) * rad) / 2) ** 2;
  return 2 * 6_371_000 * Math.asin(Math.sqrt(h));
}
