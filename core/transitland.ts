// Transitland (https://www.transit.land) merges static timetables and live
// predictions for most agencies, so one client covers every mode.
import { getJson } from './http.ts';
import { stationId } from './stations.ts';
import type { Departure, Mode } from './types.ts';

export const TRANSITLAND = 'https://transit.land/api/v2/rest';

type Params = Record<string, string>;

/**
 * Your own key, or, inside the server that has one (see worker/), a function that
 * makes the request.
 */
export type Access =
  | { apiKey: string }
  | { request: (path: string, params: Params) => Promise<any> };

export function askTransitland(path: string, params: Params, access: Access): Promise<any> {
  return 'request' in access
    ? access.request(path, params)
    : getJson(TRANSITLAND + path, params, { apikey: access.apiKey });
}

// GTFS basic route types, plus the extended ones that some agencies use.
const range = (from: number, to: number) =>
  Array.from({ length: to - from + 1 }, (_, i) => from + i);
export const ROUTE_TYPES: Record<Mode, number[]> = {
  lightRail: [0, 5, ...range(900, 906)], // tram / streetcar / light rail, cable car
  subway: [1, 12, ...range(400, 405)], // metro (BART too), monorail
  train: [2, ...range(100, 117)], // rail, e.g. Caltrain and Amtrak
  bus: [3, 11, ...range(200, 209), ...range(700, 716), 800], // bus, trolleybus
  ferry: [4, 1000, 1200],
};

export function modeOf(routeType: number): Mode | undefined {
  return (Object.keys(ROUTE_TYPES) as Mode[]).find((m) => ROUTE_TYPES[m].includes(routeType));
}

/** The Bay Area's ferry agencies without live times: Golden Gate, Treasure Island, and Angel Island from Tiburon. */
const TIMETABLE_ONLY = /^(GF|TF|AF):/;

/** For each station, the platforms that its own answer lacked. */
export type LeftOut = Map<string, string[]>;

/**
 * `stopId` is a Transitland id, Onestop ID, or "<feed onestop id>:<gtfs stop_id>".
 * Transitland gives at most 100 parts of a station, and counts every stairway and
 * escalator, so big ones such as Powell can lack platforms. Any of `platformIds` that
 * are missing cost one more request each.
 *
 * Undefined when Transitland lacks the stop or a platform, e.g. because the agency removed it.
 * Reads and updates `leftOut`, to ask for such platforms at once, not only after the station.
 */
export async function fetchDeparturesIfKnown(
  stopId: string,
  access: Access,
  platformIds: string[] = [],
  leftOut: LeftOut = new Map(),
): Promise<Departure[] | undefined> {
  const ask = async (id: string): Promise<any[]> =>
    (await askTransitland(`/stops/${encodeURIComponent(id)}/departures`, { next: '7200', limit: '200' }, access)) // two hours
      .stops ?? [];
  const apart = platformIds.filter((id) => leftOut.get(stopId)?.includes(id));
  const early = Promise.all(apart.map(ask));
  if (apart.length > 0 && apart.length === platformIds.length) {
    const answers = await early; // the station's answer would have nothing to add
    if (answers.some((s) => s.length === 0)) return undefined;
    return parseTransitlandDepartures({ stops: answers.flat() }, stopId);
  }
  const [stops, some] = await Promise.all([ask(stopId), early]);
  const given = new Set(
    stops.flatMap((s) => (s.children ?? []).flatMap((c: any) => [String(c.id), stationId(c.stop_id)])),
  );
  const missing = given.size > 0 ? platformIds.filter((id) => !given.has(id)) : [];
  const more = [...some, ...(await Promise.all(missing.filter((id) => !apart.includes(id)).map(ask)))];
  const before = leftOut.get(stopId) ?? [];
  const now = [...new Set([...before.filter((id) => !given.has(id)), ...missing])];
  if (now.length > 0) leftOut.set(stopId, now);
  else leftOut.delete(stopId);
  if ([stops, ...more].some((s) => s.length === 0)) return undefined;
  return parseTransitlandDepartures({ stops: [...stops, ...more.flat()] }, stopId);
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
        const scheduled = Date.parse(d.departure?.scheduled_utc);
        const time = live ? Date.parse(live) : scheduled;
        if (Number.isNaN(time)) continue;
        // Service date matters: one trip_id runs every day.
        const key = `${d.trip.trip_id}|${d.service_date}|${d.stop_sequence}`;
        if (found.get(key)?.realtime && !live) continue;
        found.set(key, {
          mode,
          route: mode === 'ferry' ? '' : lineName(route.route_short_name), // riders never see a ferry's code
          destination: d.stop_headsign || d.trip.trip_headsign || route.route_long_name || '',
          direction: String(d.trip.direction_id ?? ''),
          stopId,
          time,
          realtime: Boolean(live),
          ...(!live && mode === 'ferry' && TIMETABLE_ONLY.test(route.route_id) && { timetableOnly: true as const }),
          ...(live && !Number.isNaN(scheduled) && { scheduled }),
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
