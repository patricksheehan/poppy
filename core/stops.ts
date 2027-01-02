// Finds the stops nearest to a place, and groups those that are really one.
import { distanceMeters } from './geo.ts';
import { hasEveryStation, rawStations } from './stations.ts';
import { BAY_AREA_FEED, riderName } from './stopNames.ts';
import { type Access, askTransitland, modeOf, ROUTE_TYPES } from './transitland.ts';
import type { LatLon, Mode } from './types.ts';

// Look close by first and widen only when nothing is there.
const SEARCH_RADII: Record<Mode, number[]> = {
  bus: [800, 1_600],
  lightRail: [1_600, 5_000],
  subway: [3_200, 25_000],
  train: [3_200, 25_000],
  ferry: [3_200, 25_000],
};

/** A place to board, made up of one or more stops (both sides of the street). */
export interface StopGroup {
  mode: Mode;
  name: string;
  distanceMeters: number;
  stopIds: string[];
  /** For those of `stopIds` that are stations: their platforms for this mode. */
  platformIds?: Record<string, string[]>;
  /** Its lines of this mode. */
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
    const { stops } = await askTransitland('/stops', {
      lat: String(here.lat),
      lon: String(here.lon),
      radius: String(radius),
      served_by_route_types: ROUTE_TYPES[mode].join(','),
      // Results are not in distance order, so a truncated page could miss the nearest.
      limit: '1000',
      // Even for one stop, so that asking for more of them later can reuse the answer.
      include_routes: 'true',
    }, access);
    groups = worthListing(stops ?? [], here, mode, wanted);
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
    const [lon, lat] = (raw.parent ?? raw).geometry.coordinates;
    return { raw, distance: distanceMeters(here, { lat, lon }) };
  });
  let groups: StopGroup[] = [];
  for (const radius of SEARCH_RADII[mode]) {
    groups = worthListing(near.filter((s) => s.distance <= radius).map((s) => s.raw), here, mode, wanted);
    if (groups.length >= wanted) break;
  }
  return groups.length > 0 || hasEveryStation(here) ? groups : undefined;
}

/** Groups the stops. If several are wanted, leaves out street stops that only repeat the lines of nearer ones. */
function worthListing(rawStops: any[], here: LatLon, mode: Mode, wanted: number): StopGroup[] {
  const groups = groupStops(rawStops, here, mode);
  if (wanted === 1 || mode === 'subway' || mode === 'train' || mode === 'ferry') return groups; // those are all stations
  const seen = new Set<string>();
  return groups.filter(({ routeIds }) => {
    const isNew = routeIds.length === 0 || routeIds.some((id) => !seen.has(id));
    routeIds.forEach((id) => seen.add(id));
    return isNew;
  });
}

const SAME_PLACE_METERS = 150; // when the names match
const SAME_TERMINAL_METERS = 250; // ferries leave from gates along the shore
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
    const known = byId.get(String(place.id));
    byId.set(String(place.id), {
      id: String(place.id),
      name: riderName(place.stop_name ?? raw.stop_name ?? '', feed),
      feed,
      at,
      distance: distanceMeters(here, at),
      platformIds: [...(known?.platformIds ?? []), ...(raw.parent ? [String(raw.id)] : [])],
      routeIds: [...(known?.routeIds ?? []), ...routeIds], // of every platform
    });
  }
  let left = [...byId.values()].sort((a, b) => a.distance - b.distance);
  // Agencies often appear in several feeds. In the Bay Area only the regional
  // one has live predictions for all of them.
  if (left.some((s) => s.feed === BAY_AREA_FEED)) left = left.filter((s) => s.feed === BAY_AREA_FEED);

  const samePlace = mode === 'ferry' ? SAME_TERMINAL_METERS : SAME_PLACE_METERS;
  const groups: StopGroup[] = [];
  while (left.length > 0) {
    // Opposite sides of a street are separate stops, usually with the same (or
    // swapped) name. Some are named differently but stand right next to each other.
    const nearest = left[0];
    const place = placeKey(nearest.name);
    const sameName = (s: Candidate) => placeKey(s.name) === place;
    // A street stop can be right above a station of other lines, e.g. the F's Market & Main
    // above Embarcadero. Feeds seldom say what is underground, but two sides of one stop
    // share a line. Not so for buses, whose lines often stop side by side.
    const isApart = (s: Candidate) =>
      mode === 'lightRail' && !sameName(s) && s.routeIds.length > 0 && nearest.routeIds.length > 0 &&
      !s.routeIds.some((id) => nearest.routeIds.includes(id));
    const members = left
      .filter(
        (s) =>
          s.feed === nearest.feed &&
          !isApart(s) &&
          distanceMeters(s.at, nearest.at) <= (sameName(s) ? samePlace : ADJACENT_METERS),
      )
      .sort((a, b) => Number(sameName(b)) - Number(sameName(a)));
    const used = members.slice(0, MAX_STOPS_PER_GROUP);
    groups.push({
      mode,
      name: (used.find((s) => s.platformIds.length > 0) ?? nearest).name, // a station's, if any
      distanceMeters: nearest.distance,
      stopIds: used.map((s) => s.id),
      platformIds: Object.fromEntries(used.map((s) => [s.id, s.platformIds])),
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
  platformIds: string[];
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
