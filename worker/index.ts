// Holds the Transitland API key, so the website and app can ship without one.
// Gives only what Poppy shows, never Transitland's own answers, so it is no use as a
// free way into Transitland. Shares recent answers between users and limits what
// each may spend, to spare the monthly quota.

import { toRows } from '../core/departures.ts';
import { createNearbyLoader } from '../core/nearby.ts';
import { STATIONS } from '../core/stationList.ts';
import { hasEveryStation, isEncodedStationId, stationId } from '../core/stations.ts';
import { BAY_AREA_FEED } from '../core/stopNames.ts';
import { findKnownStops, type LeftOut, ROUTE_TYPES, type StopGroup } from '../core/transitland.ts';
import { MODES, type LatLon, type Mode } from '../core/types.ts';
import { busStopsNear, departuresFrom, FEED_511, readFeed, type Live } from './liveFeed.ts';
import { type BusStops, fileOf, type TimetableFile } from './timetable.ts';

export interface Env {
  TRANSITLAND_API_KEY: string;
  /** Only for tests. */
  TRANSITLAND_URL?: string;
  /** Optional: turns on liveFeed.ts. */
  API_KEY_511?: string;
  /** The files that scripts/timetables.ts makes, for liveFeed.ts. */
  TIMETABLES?: Pick<Fetcher, 'fetch'>;
  /** Only for bench.ts: where to get the same feed without that key. */
  FEED_URL?: string;
  /** Separated by spaces. */
  ALLOWED_ORIGINS: string;
  /** Requests to Transitland. See wrangler.jsonc. */
  MONTHLY_REQUESTS: number;
  DAILY_REQUESTS: number;
  VISITOR_DAILY_REQUESTS: number;
  VISITOR_HOURLY_REQUESTS: number;
  CACHE: DurableObjectNamespace;
  LIMITER: RateLimit;
}

const TRANSITLAND = 'https://transit.land/api/v2/rest';
const MAX_RADIUS_METERS = 25_000; // the widest search the app makes
const MAX_NEARBY_STOPS = 6; // the app and the extra-large widget show up to 6
const HOUR_MS = 3_600_000;
const STALE_MS = HOUR_MS / 2; // how old an answer may be when there is no newer one
// 511 allows 60 requests an hour.
const FEED_EVERY_MS = 60_000;
const FEED_USABLE_MS = 180_000;
const FILES_KEPT = 60; // about 50 KB each, in memory
/** Without visitors for this long, the feed is no longer kept up to date. */
const FEED_IDLE_MS = 24 * HOUR_MS;
const BUSY = 'Poppy is busy. Try again later.';

interface Lookup {
  /** Path and query to ask Transitland for. Also the cache key. */
  path: string;
  cacheSeconds: number;
}

interface Nearby {
  here: LatLon;
  modes: Mode[];
  stopsEach: number;
}

/**
 * `/nearby?lat=&lon=` is everything the app or widget shows, in one small answer.
 * `&modes=subway,bus` limits it to those, which is faster and costs fewer requests.
 * `&modes=bus&stops=3` gives several stops, which takes a single mode.
 */
export function parseNearby(url: URL): Nearby | undefined {
  if (url.pathname !== '/nearby') return undefined;
  const here = {
    lat: parseFloat(url.searchParams.get('lat') ?? ''),
    lon: parseFloat(url.searchParams.get('lon') ?? ''),
  };
  const wanted = url.searchParams.get('modes')?.split(',');
  const modes = wanted ? MODES.filter((mode) => wanted.includes(mode)) : MODES;
  const stopsEach = Number(url.searchParams.get('stops') ?? 1);
  const valid =
    isOnEarth(here) &&
    modes.length > 0 &&
    Number.isInteger(stopsEach) &&
    stopsEach >= 1 &&
    stopsEach <= (modes.length === 1 ? MAX_NEARBY_STOPS : 1);
  return valid ? { here, modes, stopsEach } : undefined;
}

function isOnEarth({ lat, lon }: LatLon): boolean {
  return Math.abs(lat) <= 90 && Math.abs(lon) <= 180;
}

/** Rebuilds a request of the loader's from checked values. Visitors cannot make these. */
export function parseLookup(url: URL): Lookup | undefined {
  const departures = /^\/stops\/([^/]+)\/departures$/.exec(url.pathname);
  if (departures) {
    if (!/^\d{1,15}$/.test(departures[1]) && !isEncodedStationId(departures[1])) return undefined;
    // Not encoded, because on the way from Cloudflare to Transitland that seems to happen
    // again ("%253A"), and then no station is found. The ids need no encoding.
    const id = decodeURIComponent(departures[1]);
    return { path: `/stops/${id}/departures?next=7200&limit=200`, cacheSeconds: 45 };
  }
  if (url.pathname !== '/stops') return undefined;

  const number = (name: string) => parseFloat(url.searchParams.get(name) ?? '');
  const [lat, lon, radius] = [number('lat'), number('lon'), number('radius')];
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

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    // Browsers say which website is asking. Apps do not.
    const origin = request.headers.get('Origin');
    if (origin !== null && !env.ALLOWED_ORIGINS.split(' ').includes(origin)) {
      return reply({ error: 'Not allowed from this website' }, 403, null);
    }
    if (request.method === 'OPTIONS') return reply(null, 204, origin);
    if (request.method !== 'GET') return reply({ error: 'Method not allowed' }, 405, origin);
    const url = new URL(request.url);
    const wantsStatus = url.pathname === '/status';
    const nearby = parseNearby(url);
    if (!nearby && !wantsStatus) return reply({ error: 'Not found' }, 404, origin);

    const address = network(request.headers.get('CF-Connecting-IP') ?? 'unknown');
    const { success } = await env.LIMITER.limit({ key: address });
    if (!success) return reply({ error: 'Too many requests' }, 429, origin);

    const cache = env.CACHE.get(env.CACHE.idFromName('shared'));
    if (wantsStatus) {
      const status = await cache.fetch('https://cache/status');
      return reply(status.body, status.status, origin);
    }
    const answer = await cache.fetch('https://cache/', {
      method: 'POST',
      body: JSON.stringify({ nearby, visitor: await disguise(address, env.TRANSITLAND_API_KEY) }),
    });
    return reply(answer.body, answer.status, origin);
  },
};

/** One IPv6 customer has at least a /64 of addresses, so those count as one visitor. */
export function network(ip: string): string {
  if (!ip.includes(':')) return ip;
  const [start, end = ''] = ip.split('::');
  const left = start ? start.split(':') : [];
  const right = end ? end.split(':') : [];
  const zeros = Array(Math.max(0, 8 - left.length - right.length)).fill('0');
  return [...left, ...zeros, ...right].slice(0, 4).join(':');
}

/** Differs each day, and cannot be turned back into the address without the secret. */
async function disguise(address: string, secret: string): Promise<string> {
  const text = new TextEncoder().encode(`${secret} ${dayOf(Date.now())} ${address}`);
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', text));
  return btoa(String.fromCharCode(...hash.slice(0, 12)));
}

function dayOf(time: number): number {
  return Math.floor(time / (24 * HOUR_MS));
}

// Enough departures of each line to count down from for an hour without asking again.
const NEARBY_PER_ROW = 12;
// The large widget shows up to 4 stops of a mode, and names these while it loads them.
const WIDGET_STOPS = 4;
const OTHER_STOPS = WIDGET_STOPS - 1;

interface Question {
  nearby: Nearby;
  visitor: string;
}

interface Answer {
  status: number;
  body: string;
  fetchedAt?: number;
}

interface Saved {
  body: string;
  fetchedAt: number;
}

/** Requests made to Transitland today. */
interface Spending {
  day: number;
  total: number;
  visitors: Record<string, { today: number; hour: number; thisHour: number }>;
}

/** Requests made to Transitland this month. Says nothing about visitors. */
interface Month {
  /** Such as "2026-12", in UTC. */
  month: string;
  total: number;
}

/** Big stations, and the platforms that have to be asked for apart. */
interface SavedLeftOut {
  since: number;
  stations: LeftOut;
}

/**
 * The shared cache. Cloudflare's ordinary cache does nothing on workers.dev
 * addresses, so this is a Durable Object: a single instance that all requests reach.
 */
export class TransitCache {
  private storage: DurableObjectStorage;
  private env: Env;
  private pending = new Map<string, Promise<Answer>>();
  private files = new Map<string, Promise<any>>();
  private spending?: Promise<Spending | undefined>;
  private month?: Promise<Month>;
  /** Listed stations that Transitland did not have, since this instance started. */
  private gone = new Set<string>();
  private leftOut?: Promise<SavedLeftOut>;
  private feed?: Promise<{ live: Live; fetchedAt: number } | undefined>;
  private feedUsed = 0;
  private cleanedAt = 0;

  constructor(state: DurableObjectState, env: Env) {
    this.storage = state.storage;
    this.env = env;
  }

  async fetch(request: Request): Promise<Response> {
    if (new URL(request.url).pathname === '/status') {
      // For .github/workflows/quota.yml, which reports when the limit is reached.
      const { month, total } = await this.loadMonth();
      const limit = this.env.MONTHLY_REQUESTS;
      const feed = this.usesFeed ? await this.loadFeed() : undefined;
      return Response.json({
        month, limit, limitReached: total >= limit,
        // Whether core/stationList.ts is up to date.
        stations: STATIONS.length, gone: [...this.gone],
        // Of the live times in liveFeed.ts. Null when there are none, and left out when that is off.
        feedAgeSeconds: this.usesFeed ? (feed ? Math.round((Date.now() - feed.fetchedAt) / 1000) : null) : undefined,
      });
    }
    const { nearby, visitor } = await request.json<Question>();
    const { status, body } = await this.nearby(nearby, visitor);
    return new Response(body, { status });
  }

  /** Runs here, not in the Worker, because Workers get little computing time on the free plan. */
  private async nearby({ here, modes: wanted, stopsEach }: Nearby, visitor: string): Promise<Answer> {
    let updatedAt = Date.now();
    let busy = false;
    const { stations: leftOut } = await this.loadLeftOut();
    /** GTFS stop_ids by Transitland's ids. */
    const stopIds = new Map(LISTED);
    let busStopsAreRight = true;
    const leftOutBefore = JSON.stringify([...leftOut]);
    const load = createNearbyLoader({
      request: async (path, params) => {
        const stop = /^\/stops\/([^/]+)\/departures$/.exec(path)?.[1];
        const stopId = stop && stopIds.get(decodeURIComponent(stop));
        const known = stopId && this.usesFeed ? await this.fromFeed(stopId) : undefined;
        if (known) {
          updatedAt = Math.min(updatedAt, known.fetchedAt);
          return known.json;
        }
        if (path === '/stops' && params.served_by_route_types === BUS_TYPES && busStopsAreRight && this.usesFeed && hasEveryStation(here)) {
          const all = await this.loadFile<BusStops>('bus');
          const stops = all && busStopsNear(all, here, Number(params.radius));
          if (stops?.length) { // or else there may be another agency
            for (const { stop_id, parent } of stops) {
              for (const id of [stop_id, parent?.stop_id]) if (id) stopIds.set(stationId(id), id);
            }
            return { stops };
          }
        }
        const lookup = parseLookup(new URL(`https://cache${path}?${new URLSearchParams(params)}`));
        if (!lookup) throw new Error('Not found');
        const { status, body, fetchedAt } = await this.answer(lookup, visitor);
        const json = JSON.parse(body);
        if (status === 429) busy = true;
        if (status !== 200) throw new Error(json.error);
        for (const found of path === '/stops' ? json.stops ?? [] : []) {
          if (found.feed_version?.feed?.onestop_id !== BAY_AREA_FEED) continue;
          for (const place of [found, found.parent]) if (place) stopIds.set(String(place.id), place.stop_id);
        }
        if (path !== '/stops') updatedAt = Math.min(updatedAt, fetchedAt ?? updatedAt);
        return json;
      },
    }, (id) => {
      if (LISTED.has(id)) this.gone.add(id);
      else busStopsAreRight = false; // Transitland is asked for them next
    }, leftOut);
    try {
      const now = Date.now();
      const modes = (await load(here, wanted, stopsEach)).map(({ mode, stop, departures, others, error }) => ({
        mode,
        stop: stop && nameAndDistance(stop),
        others: others?.slice(0, OTHER_STOPS).map(nameAndDistance),
        rows: toRows(departures, now, NEARBY_PER_ROW).map((row) => ({
          route: row.route,
          destination: row.destination,
          color: row.color,
          departures: row.departures.map(({ time, realtime, scheduled }) => ({ time, realtime, scheduled })),
        })),
        error,
      }));
      return { status: 200, body: JSON.stringify({ modes, updatedAt, nearest: nearestStops(here, wanted) }) };
    } catch (e) {
      return failure(busy ? 429 : 502, (e as Error).message); // every mode failed
    } finally {
      if (JSON.stringify([...leftOut]) !== leftOutBefore) {
        this.storage.put(LEFT_OUT, await this.loadLeftOut())
          .catch((e) => console.error('Could not save the platforms left out', e));
      }
    }
  }

  /** From the live feed and the timetable, so without waiting for Transitland. */
  private async fromFeed(stopId: string): Promise<{ json: any; fetchedAt: number } | undefined> {
    const now = Date.now();
    const [feed, file] = await Promise.all([this.loadFeed(), this.loadFile<TimetableFile>(`${fileOf(stopId)}`), this.keepFeed()]);
    const table = file?.stops[stopId];
    if (!feed || !table || now - feed.fetchedAt > FEED_USABLE_MS) return undefined;
    const json = departuresFrom(stopId, table, file.days, feed.live, now);
    return json && { json, fetchedAt: feed.fetchedAt };
  }

  private async loadFile<T>(name: string): Promise<T | undefined> {
    let file = this.files.get(name);
    if (!file) {
      file = this.env.TIMETABLES!.fetch(`https://timetables/${name}.json`).then((response) => {
        if (!response.ok) throw new Error(`No file ${name}.json`);
        return response.json();
      });
      if (this.files.size >= FILES_KEPT) this.files.delete(this.files.keys().next().value!);
      this.files.set(name, file);
    }
    try {
      return await file;
    } catch (e) {
      console.error(e);
      this.files.delete(name);
      return undefined;
    }
  }

  private get usesFeed(): boolean {
    return Boolean((this.env.API_KEY_511 || this.env.FEED_URL) && this.env.TIMETABLES);
  }

  /** The last one. Stored, because Cloudflare stops this instance when nobody asks for a while. */
  private loadFeed() {
    this.feed ??= this.storage.get<{ bytes: Uint8Array; fetchedAt: number }>(FEED)
      .then((saved) => saved && { live: readFeed(saved.bytes), fetchedAt: saved.fetchedAt })
      .catch(() => undefined);
    return this.feed;
  }

  /** Notes that there are visitors, and starts getting the feed if there were none. */
  private async keepFeed(): Promise<void> {
    const now = Date.now();
    if (now - this.feedUsed < HOUR_MS) return;
    this.feedUsed = now;
    await this.storage.put(FEED_USED, now);
    const next = await this.storage.getAlarm();
    if (next === null || next > now + FEED_EVERY_MS) await this.storage.setAlarm(now);
  }

  private async updateFeed(): Promise<void> {
    const { FEED_URL: url, API_KEY_511: key } = this.env;
    const response = await fetch(url ?? FEED_511, {
      // In a header, so that no address contains it.
      headers: url ? {} : { Authorization: `Basic ${btoa(`${key}:`)}` },
      signal: AbortSignal.timeout(12_000),
    });
    if (!response.ok) throw new Error(`The live feed returned ${response.status}`);
    const bytes = new Uint8Array(await response.arrayBuffer());
    const fetchedAt = Date.now();
    this.feed = Promise.resolve({ live: readFeed(bytes), fetchedAt });
    await this.storage.put(FEED, { bytes, fetchedAt });
  }

  /** Falls back on an older answer when Transitland fails or too much has been spent. */
  private async answer(lookup: Lookup, visitor: string): Promise<Answer> {
    const spending = await this.loadSpending();
    const month = await this.loadMonth();
    const saved = await this.storage.get<Saved>(lookup.path);
    const age = Date.now() - (saved?.fetchedAt ?? NaN);
    if (saved && age < lookup.cacheSeconds * 1000) return { status: 200, ...saved };

    // People asking for the same thing at the same moment share one request.
    let answer = this.pending.get(lookup.path);
    if (!answer) {
      if (!this.spend(spending, month, visitor)) {
        return saved && age < STALE_MS ? { status: 200, ...saved } : failure(429, BUSY);
      }
      answer = this.load(lookup).finally(() => this.pending.delete(lookup.path));
      this.pending.set(lookup.path, answer);
    }
    const result = await answer;
    return result.status !== 200 && saved && age < STALE_MS ? { status: 200, ...saved } : result;
  }

  /** Starts afresh each week, in case Transitland's answers have become complete. */
  private async loadLeftOut(): Promise<SavedLeftOut> {
    this.leftOut ??= this.storage.get<SavedLeftOut>(LEFT_OUT)
      .then((saved) => saved ?? { since: Date.now(), stations: new Map() });
    const leftOut = await this.leftOut;
    if (Date.now() - leftOut.since > 7 * 24 * HOUR_MS) {
      leftOut.since = Date.now();
      leftOut.stations.clear();
    }
    return leftOut;
  }

  private async loadSpending(): Promise<Spending> {
    this.spending ??= this.storage.get<Spending>(SPENDING);
    const spending = await this.spending;
    const day = dayOf(Date.now());
    if (spending?.day === day) return spending;
    const fresh: Spending = { day, total: 0, visitors: {} };
    this.spending = Promise.resolve(fresh);
    return fresh;
  }

  private async loadMonth(): Promise<Month> {
    this.month ??= this.storage.get<Month>(MONTH).then((saved) => saved ?? { month: '', total: 0 });
    const month = await this.month;
    // Changed in place, so that requests at the same moment count together.
    const now = new Date(Date.now()).toISOString().slice(0, 7);
    if (month.month !== now) Object.assign(month, { month: now, total: 0 });
    return month;
  }

  /** Counts one request to Transitland, or returns false if that would be too many. */
  private spend(spending: Spending, month: Month, visitor: string): boolean {
    const hour = Math.floor(Date.now() / HOUR_MS);
    const theirs = spending.visitors[visitor] ?? { today: 0, hour, thisHour: 0 };
    if (theirs.hour !== hour) Object.assign(theirs, { hour, thisHour: 0 });
    if (
      month.total >= this.env.MONTHLY_REQUESTS ||
      spending.total >= this.env.DAILY_REQUESTS ||
      theirs.today >= this.env.VISITOR_DAILY_REQUESTS ||
      theirs.thisHour >= this.env.VISITOR_HOURLY_REQUESTS
    ) return false;
    month.total++;
    spending.total++;
    theirs.today++;
    theirs.thisHour++;
    spending.visitors[visitor] = theirs;
    Promise.all([
      this.storage.put(MONTH, month),
      this.storage.put(SPENDING, spending),
    ]).catch((e) => console.error('Could not save spending', e));
    return true;
  }

  private async load({ path }: Lookup): Promise<Answer> {
    const answer = await this.request(path);
    if (answer.status !== 200) return answer;
    const { body } = answer;
    const fetchedAt = Date.now();
    try {
      await this.storage.put(path, { body, fetchedAt });
      if ((await this.storage.getAlarm()) === null) {
        await this.storage.setAlarm(Date.now() + HOUR_MS);
      }
    } catch (e) {
      console.error('Could not cache', e); // e.g. too large; the answer is still good
    }
    return { status: 200, body, fetchedAt };
  }

  private async request(path: string): Promise<Answer> {
    let response: Response;
    let body: string;
    try {
      response = await fetch((this.env.TRANSITLAND_URL ?? TRANSITLAND) + path, {
        headers: { apikey: this.env.TRANSITLAND_API_KEY },
        signal: AbortSignal.timeout(12_000),
      });
      body = await response.text();
    } catch {
      return failure(502, 'Transitland did not answer');
    }
    if (response.status === 429) {
      console.error('Transitland quota reached');
      return failure(429, BUSY);
    }
    if (!response.ok) {
      console.error(`Transitland returned ${response.status}`);
      return failure(502, 'Transitland returned an error');
    }
    return { status: 200, body };
  }

  /** Runs hourly while anything is stored. Deletes old answers, and spending of past days. */
  async alarm(): Promise<void> {
    const now = Date.now();
    const used = this.usesFeed ? await this.storage.get<number>(FEED_USED) : undefined;
    const keepsFeed = used !== undefined && now - used < FEED_IDLE_MS;
    if (keepsFeed) {
      await this.storage.setAlarm(now + FEED_EVERY_MS); // first, so that a failure does not end it
      await this.updateFeed().catch((e) => console.error('Could not get the live feed', e));
      if (now - this.cleanedAt < HOUR_MS) return;
    }
    this.cleanedAt = now;
    const left = await this.clean();
    if (left && !keepsFeed) await this.storage.setAlarm(Date.now() + HOUR_MS);
  }

  /** Returns whether anything is left to delete later. */
  private async clean(): Promise<boolean> {
    let after: string | undefined;
    let left = false;
    while (true) {
      // A few at a time, because answers can be large.
      const batch = await this.storage.list<Saved | Spending>({ startAfter: after, limit: 20 });
      if (batch.size === 0) break;
      for (const [key, value] of batch) {
        after = key;
        if ([MONTH, LEFT_OUT, FEED, FEED_USED].includes(key)) continue; // small, and used again
        const keep = 'day' in value
          ? value.day === dayOf(Date.now())
          : Date.now() - value.fetchedAt < HOUR_MS;
        if (keep) left = true;
        else await this.storage.delete(key);
      }
    }
    return left;
  }
}

const STATION_IDS = STATIONS.flatMap(([id, , , , lines]) => [id, ...Object.values(lines).flatMap(([, platforms]) => platforms)])
  .map((id): [string, string] => [stationId(id), id]);
const LISTED = new Map(STATION_IDS);
const BUS_TYPES = ROUTE_TYPES.bus.join(',');
const MONTH = 'month';
const LEFT_OUT = 'leftOut';
const FEED = 'feed';
const FEED_USED = 'feedUsed';
const SPENDING = 'spending'; // cached answers have keys that start with a slash

/**
 * The stops of the modes that were not asked for, so that the widget can name them at once when
 * its mode changes. Costs no requests, and so leaves out buses, whose stops are not listed.
 */
function nearestStops(here: LatLon, wanted: Mode[]) {
  return Object.fromEntries(MODES.filter((mode) => !wanted.includes(mode)).flatMap((mode) => {
    const stops = findKnownStops(here, mode, WIDGET_STOPS) ?? [];
    return stops.length > 0 ? [[mode, stops.slice(0, WIDGET_STOPS).map(nameAndDistance)]] : [];
  }));
}

function nameAndDistance({ name, distanceMeters }: StopGroup) {
  return { name, distanceMeters: Math.round(distanceMeters) };
}

function failure(status: number, error: string): Answer {
  return { status, body: JSON.stringify({ error }) };
}

function reply(body: BodyInit | object | null, status: number, origin: string | null): Response {
  const isJson = body !== null && Object.getPrototypeOf(body) === Object.prototype;
  return new Response(isJson ? JSON.stringify(body) : (body as BodyInit | null), {
    status,
    headers: {
      'Content-Type': 'application/json',
      Vary: 'Origin',
      ...(origin !== null && {
        'Access-Control-Allow-Origin': origin,
        'Access-Control-Allow-Methods': 'GET',
      }),
    },
  });
}
