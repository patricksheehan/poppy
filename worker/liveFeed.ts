// A trial: live times for the whole Bay Area from one file, which the server keeps getting,
// so that nobody has to wait for them. The timetable of each stop comes from Transitland,
// about once a day. Together they make the answer that Transitland gives for a stop.
import { BAY_AREA_FEED } from '../core/stopNames.ts';

/** GTFS Realtime TripUpdates of every agency (RG). Transitland uses the same. */
export const FEED_511 = 'https://api.511.org/transit/TripUpdates?agency=RG';

const DAY_MS = 86_400_000;
const ANSWER_MS = 7_200_000; // as in parseLookup

/** Trips by GTFS trip_id. Null when cancelled, or else times by stop_id. */
export type Live = Map<string, Map<string, StopTime[]> | null>;

interface StopTime {
  /** Unix milliseconds. Undefined when the stop is skipped. */
  time?: number;
}

/** Transitland's answer for the next 27 hours, with only what core/transitland.ts reads. */
export interface Timetable {
  /** Undefined for a stop that is not in the feed, e.g. in another region. */
  stops?: any[];
  /** When it runs out. */
  until: number;
  fetchedAt: number;
}

export const TIMETABLE_SECONDS = 27 * 3600;

export function toTimetable(json: any, now: number): Timetable {
  const trim = (stop: any): any => ({
    id: stop.id,
    stop_id: stop.stop_id,
    departures: (stop.departures ?? []).map((d: any) => ({
      service_date: d.service_date,
      stop_sequence: d.stop_sequence,
      stop_headsign: d.stop_headsign ?? undefined,
      departure: { scheduled_utc: d.departure?.scheduled_utc },
      trip: {
        trip_id: d.trip.trip_id,
        trip_headsign: d.trip.trip_headsign,
        direction_id: d.trip.direction_id,
        route: {
          route_type: d.trip.route.route_type,
          route_short_name: d.trip.route.route_short_name,
          route_long_name: d.trip.route.route_long_name,
          route_color: d.trip.route.route_color,
        },
      },
    })),
    children: stop.children?.map(trim),
  });
  const stops = json.stops ?? [];
  const isInFeed = stops.length > 0 && stops.every((s: any) => s.feed_version?.feed?.onestop_id === BAY_AREA_FEED);
  return { stops: isInFeed ? stops.map(trim) : undefined, fetchedAt: now, until: now + TIMETABLE_SECONDS * 1000 - ANSWER_MS };
}

/** The timetable's next two hours with live times, in the form in which Transitland gives them. */
export function withLiveTimes(stops: any[], live: Live, now: number): { stops: any[] } {
  const fill = (stop: any): any => ({
    ...stop,
    departures: stop.departures.flatMap((d: any) => {
      const scheduled = Date.parse(d.departure.scheduled_utc);
      if (scheduled > now + ANSWER_MS) return [];
      const trip = live.get(d.trip.trip_id);
      if (trip === null && Math.abs(scheduled - now) < DAY_MS / 2) return [];
      // The same trip runs every day, so it may be another day's.
      const found = trip?.get(stop.stop_id)?.find(({ time }) => Math.abs((time ?? now) - scheduled) < DAY_MS / 2);
      if (found && found.time === undefined) return [];
      if ((found?.time ?? scheduled) < now - 60_000) return [];
      return [found ? { ...d, departure: { ...d.departure, estimated_utc: new Date(found.time!).toISOString() } } : d];
    }),
    children: stop.children?.map(fill),
  });
  return { stops: stops.map(fill) };
}

/** Reads the protocol buffer, which takes about 15 ms. Throws if it is something else. */
export function readFeed(bytes: Uint8Array): Live {
  const live: Live = new Map();
  let hasHeader = false;
  for (const [field, value] of fields(bytes)) {
    if (field === 1) hasHeader = true;
    const update = field === 2 && typeof value !== 'number' && first(value, 3); // FeedEntity.trip_update
    if (!update || typeof update === 'number') continue;
    let tripId = '';
    let cancelled = false;
    const stops = new Map<string, StopTime[]>();
    for (const [part, content] of fields(update)) {
      if (typeof content === 'number') continue;
      if (part === 1) {
        for (const [k, v] of fields(content)) {
          if (k === 1) tripId = text(v);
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
    if (tripId) live.set(tripId, cancelled ? null : stops);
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
