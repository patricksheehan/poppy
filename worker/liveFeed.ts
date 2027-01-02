// Live times for the whole Bay Area from one file, which the server keeps getting, and the
// timetables that scripts/timetables.ts makes. Together they give what Transitland would for
// a stop, so that nobody has to wait for it.
import { distanceMeters } from '../core/geo.ts';
import { stationId } from '../core/stations.ts';
import { BAY_AREA_FEED } from '../core/stopNames.ts';
import type { LatLon } from '../core/types.ts';
import type { BusStops, Place, StopTable } from './timetable.ts';

/** GTFS Realtime TripUpdates of every agency (RG). Transitland uses the same. */
export const FEED_511 = 'https://api.511.org/transit/TripUpdates?agency=RG';

const DAY_MS = 86_400_000;
const ANSWER_MS = 7_200_000; // as in parseLookup
const SOON_MS = 1_800_000;

export interface Live {
  /** By GTFS trip_id. Null when cancelled, or else times by stop_id. */
  trips: Map<string, Map<string, StopTime[]> | null>;
  /** GTFS route_ids of the trips. */
  routes: Set<string>;
  /** The same, by trip_id. */
  routeOf: Map<string, string>;
  /** When the agency made it, in Unix milliseconds. */
  madeAt: number;
}

interface StopTime {
  /** Unix milliseconds. Undefined when the stop is skipped. */
  time?: number;
}

/**
 * A stop's next two hours, in the form in which Transitland gives them. Undefined when these
 * cannot tell: after the timetable's last day, or when it has other trips than the feed,
 * because an agency has just changed it.
 */
export function departuresFrom(stopId: string, table: StopTable, days: number[], live: Live, now: number): { stops: any[] } | undefined {
  if (now + ANSWER_MS > days.at(-1)! + DAY_MS) return undefined;
  let due = 0;
  let isKnown = false;
  const fill = (id: string, { lines, services, trips, children }: StopTable): any => ({
    id: stationId(id),
    stop_id: id,
    departures: trips.flatMap(([tripId, seconds, line, service, sequence]) => {
      const [type, name, longName, color, headsign, direction, route] = lines[line];
      const trip = live.trips.get(tripId);
      if (trip !== undefined) isKnown = true; // at any time of the day
      return services[service].flatMap((day) => {
        const scheduled = days[day] + seconds * 1000;
        // One may be very late, but not by half a day.
        if (scheduled > now + ANSWER_MS || scheduled < now - DAY_MS / 2) return [];
        if (scheduled > now && scheduled < now + SOON_MS && live.routes.has(route)) due++;
        if (trip === null) return [];
        // The same trip runs every day, so it may be another day's.
        const found = trip?.get(id)?.find(({ time }) => Math.abs((time ?? now) - scheduled) < DAY_MS / 2);
        if (found && found.time === undefined) return [];
        if ((found?.time ?? scheduled) < now - 60_000) return [];
        return [{
          service_date: String(days[day]),
          stop_sequence: sequence,
          departure: {
            scheduled_utc: new Date(scheduled).toISOString(),
            estimated_utc: found && new Date(found.time!).toISOString(),
          },
          trip: {
            trip_id: tripId, trip_headsign: headsign, direction_id: direction,
            route: { route_id: route, route_type: type, route_short_name: name, route_long_name: longName, route_color: color },
          },
        }];
      });
    }),
    children: children && Object.entries(children).map(([child, t]) => fill(child, t)),
  });
  const stop = fill(stopId, table);
  return due >= 2 && !isKnown ? undefined : { stops: [stop] };
}

/** The bus stops within `radius` meters, in the form in which Transitland gives them. */
export function busStopsNear({ stops, stations }: BusStops, here: LatLon, radius: number): any[] {
  const place = (id: string, [name, lat, lon]: Place) => ({
    id: stationId(id), stop_id: id, stop_name: name, geometry: { coordinates: [lon, lat] },
  });
  return stops
    .filter(([, , lat, lon]) => distanceMeters(here, { lat, lon }) <= radius)
    .map(([id, name, lat, lon, routes, station]) => ({
      ...place(id, [name, lat, lon]),
      parent: !station ? undefined : place(station, stations[station]),
      feed_version: { feed: { onestop_id: BAY_AREA_FEED } },
      route_stops: routes.map((route) => ({ route: { id: route, mode: 'bus' } })),
    }));
}

/** Reads the protocol buffer, which takes about 15 ms. Throws if it is something else. */
export function readFeed(bytes: Uint8Array): Live {
  const live: Live = { trips: new Map(), routes: new Set(), routeOf: new Map(), madeAt: 0 };
  let hasHeader = false;
  for (const [field, value] of fields(bytes)) {
    if (field === 1) {
      hasHeader = true;
      if (typeof value !== 'number') live.madeAt = Number(first(value, 3) ?? 0) * 1000;
    }
    const update = field === 2 && typeof value !== 'number' && first(value, 3); // FeedEntity.trip_update
    if (!update || typeof update === 'number') continue;
    let tripId = '';
    let route = '';
    let cancelled = false;
    const stops = new Map<string, StopTime[]>();
    for (const [part, content] of fields(update)) {
      if (typeof content === 'number') continue;
      if (part === 1) {
        for (const [k, v] of fields(content)) {
          if (k === 1) tripId = text(v);
          if (k === 5) live.routes.add(route = text(v));
          if (k === 4) cancelled = v === 3 || v === 7; // CANCELED, DELETED
        }
      } else if (part === 2) {
        let stopId = '';
        let skipped = false;
        let arrival: number | undefined;
        let departure: number | undefined;
        for (const [k, v] of fields(content)) {
          if (k === 2 && typeof v !== 'number') arrival = first(v, 2) as number | undefined;
          if (k === 3 && typeof v !== 'number') departure = first(v, 2) as number | undefined;
          if (k === 4) stopId = text(v);
          if (k === 5) skipped = v === 1;
        }
        const seconds = departure ?? arrival;
        if (!skipped && !seconds) continue;
        const times = stops.get(stopId) ?? [];
        times.push(skipped ? {} : { time: seconds! * 1000 });
        stops.set(stopId, times);
      }
    }
    if (!tripId) continue;
    live.trips.set(tripId, cancelled ? null : stops);
    live.routeOf.set(tripId, route);
  }
  if (!hasHeader) throw new Error('Not a feed');
  return live;
}

const decoder = new TextDecoder();
const text = (value: number | Uint8Array) => (typeof value === 'number' ? '' : decoder.decode(value));

function first(bytes: Uint8Array, wanted: number): number | Uint8Array | undefined {
  for (const [field, value] of fields(bytes)) if (field === wanted) return value;
  return undefined;
}

/** Each field's number and content. Skips fixed-size ones, which are not needed here. */
function* fields(bytes: Uint8Array): Generator<[number, number | Uint8Array]> {
  let at = 0;
  const varint = () => {
    let result = 0;
    for (let scale = 1; ; scale *= 128) {
      if (at >= bytes.length) throw new Error('Not a feed');
      const byte = bytes[at++];
      result += (byte & 127) * scale;
      if (byte < 128) return result;
    }
  };
  while (at < bytes.length) {
    const key = varint();
    const field = Math.floor(key / 8);
    const type = key % 8;
    if (type === 0) yield [field, varint()];
    else if (type === 2) {
      const size = varint();
      if (at + size > bytes.length) throw new Error('Not a feed');
      yield [field, bytes.subarray(at, at += size)];
    } else if (type === 5) at += 4;
    else if (type === 1) at += 8;
    else throw new Error('Not a feed');
  }
}
