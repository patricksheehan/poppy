// The New York City Subway, from the MTA's own live feeds and a list of its stations. Transitland
// has no live times for it, because the trips in the feeds have other names than in the timetable.
// This needs no timetable: a feed has each train's line, and when it reaches each of its stops.
import { distanceMeters } from '../core/geo.ts';
import type { LatLon } from '../core/types.ts';
import { type Live, readFeed } from './liveFeed.ts';
import { LINES, SUBWAY_STATIONS } from './subwayList.ts';

export const SUBWAY_FEED = 'f-dr5r-nyctsubway';

const MTA = 'https://api-endpoint.mta.info/Dataservice/mtagtfsfeeds/nyct%2Fgtfs';
/** The end of each feed's address, and the lines it has. */
const FEEDS: [string, lines: string[]][] = [
  ['', ['1', '2', '3', '4', '5', '5X', '6', '6X', '7', '7X', 'GS']],
  ['-ace', ['A', 'C', 'E', 'H', 'FS']],
  ['-bdfm', ['B', 'D', 'F', 'FX', 'M']],
  ['-g', ['G']],
  ['-jz', ['J', 'Z']],
  ['-l', ['L']],
  ['-nqrw', ['N', 'Q', 'R', 'W']],
  ['-si', ['SI']],
];

/** The MTA updates them every 30 seconds. */
const FRESH_MS = 45_000;
/** Until this age they will do, while newer ones are on the way. */
const USABLE_MS = 180_000;
const RETRY_MS = 30_000;
const TIMEOUT_MS = 4_000;
/** The MTA sometimes goes on giving the same old file. */
const STUCK_MS = 300_000;
const ANSWER_MS = 7_200_000; // two hours, as from Transitland

/** Where the list has every subway station, those of PATH and AirTrain Newark included. */
const COMPLETE = { south: 40.48, north: 40.93, west: -74.27, east: -73.68 };

const STATIONS = new Map(SUBWAY_STATIONS.map((station) => [station[0], station]));

interface Feed {
  live?: Live;
  fetchedAt: number;
  failedAt: number;
  pending?: Promise<void>;
}

/** Gets the feeds only when someone asks, so this costs nothing while nobody does. */
export class Subway {
  private feeds = new Map<string, Feed>();

  /** In the form in which Transitland gives them. Undefined when it has to be asked. `id` is as in the list. */
  async departures(id: string): Promise<{ json: any; fetchedAt: number } | undefined> {
    const station = STATIONS.get(id);
    if (!station || !id.startsWith(`${SUBWAY_FEED}:`)) return undefined;
    const now = Date.now();
    const loaded = await Promise.all(FEEDS.map(async ([name, lines]) => ({ lines, feed: await this.load(name) })));
    // Any line may be sent this way for a while, but only its own have to be there.
    if (loaded.some(({ lines, feed }) => !feed && station[4].some((line) => lines.includes(line)))) return undefined;
    const feeds = loaded.flatMap(({ feed }) => feed ?? []);
    const departures = feeds.flatMap(({ live }) => departuresFrom(id.slice(SUBWAY_FEED.length + 1), live, now));
    return { json: { stops: [{ departures }] }, fetchedAt: Math.min(...feeds.map((f) => f.fetchedAt)) };
  }

  private async load(name: string): Promise<{ live: Live; fetchedAt: number } | undefined> {
    const feed = this.feeds.get(name) ?? { fetchedAt: -Infinity, failedAt: -Infinity };
    this.feeds.set(name, feed);
    const usable = () => (feed.live && Date.now() - feed.fetchedAt < USABLE_MS ? { live: feed.live, fetchedAt: feed.fetchedAt } : undefined);
    const now = Date.now();
    if (now - feed.fetchedAt >= FRESH_MS && now - feed.failedAt >= RETRY_MS) {
      feed.pending ??= fetchFeed(name)
        .then((live) => { Object.assign(feed, { live, fetchedAt: Date.now() }); })
        .catch((e) => {
          console.error(`Could not get the subway feed "${name}"`, e);
          feed.failedAt = Date.now();
        })
        .finally(() => { feed.pending = undefined; });
    }
    const known = usable();
    if (known || !feed.pending) return known;
    await feed.pending;
    return usable();
  }
}

async function fetchFeed(name: string): Promise<Live> {
  const response = await fetch(MTA + name, { signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!response.ok) throw new Error(`The MTA returned ${response.status}`);
  const live = readFeed(new Uint8Array(await response.arrayBuffer()));
  if (Date.now() - live.madeAt > STUCK_MS) throw new Error('The feed is old');
  // Each has a line that runs all night. So a station without trains really has none, e.g. a shuttle's.
  if (live.trips.size === 0) throw new Error('The feed is empty');
  return live;
}

/** Each stop's id is its station's, and N or S for the direction. */
function departuresFrom(station: string, live: Live, now: number): any[] {
  const found: any[] = [];
  for (const [tripId, stops] of live.trips) {
    if (!stops) continue; // cancelled
    const last = [...stops.keys()].at(-1)!;
    const line = live.routeOf.get(tripId) ?? '';
    // An express that the timetable lacks, such as 5X, is like the line it is named after.
    const [name, color, type] = LINES[line] ?? LINES[line.replace(/X$/, '')] ?? [line, '', 1];
    for (const platform of [`${station}N`, `${station}S`]) {
      if (platform === last) continue; // nobody boards where it ends
      for (const { time } of stops.get(platform) ?? []) {
        if (time === undefined || time < now || time > now + ANSWER_MS) continue;
        found.push({
          stop_sequence: platform,
          departure: { estimated_utc: new Date(time).toISOString() },
          trip: {
            trip_id: tripId,
            trip_headsign: STATIONS.get(`${SUBWAY_FEED}:${last.slice(0, -1)}`)?.[1] ?? '',
            route: { route_id: line, route_type: type, route_short_name: name, route_color: color },
          },
        });
      }
    }
  }
  return found;
}

/** Whether `id` is one that subwayStopsNear gives. */
export function isSubwayStation(id: string): boolean {
  return STATIONS.has(id);
}

/** In the form in which Transitland gives them. Undefined outside of New York. */
export function subwayStopsNear(here: LatLon, radius: number): any[] | undefined {
  const { lat, lon } = here;
  if (lat < COMPLETE.south || lat > COMPLETE.north || lon < COMPLETE.west || lon > COMPLETE.east) return undefined;
  return SUBWAY_STATIONS
    .filter(([, , lat, lon, lines]) => !lines.includes('SI') && distanceMeters(here, { lat, lon }) <= radius) // that one is a train
    .map(([id, name, lat, lon, lines]) => ({
      id, stop_name: name, geometry: { coordinates: [lon, lat] },
      feed_version: { feed: { onestop_id: id.slice(0, id.indexOf(':')) } },
      route_stops: lines.map((line) => ({ route: { id: line, mode: 'subway' } })),
    }));
}
