// Holds the Transitland API key, so the website and app can ship without one.
// Serves only the lookups that Poppy makes, and shares recent answers between
// users to spare the monthly quota.

import { toRows } from '../core/departures.ts';
import { createNearbyLoader } from '../core/nearby.ts';
import { MODES, type LatLon, type Mode } from '../core/types.ts';

export interface Env {
  TRANSITLAND_API_KEY: string;
  /** Only for tests. */
  TRANSITLAND_URL?: string;
  CACHE: DurableObjectNamespace;
  LIMITER: RateLimit;
}

const TRANSITLAND = 'https://transit.land/api/v2/rest';
const MAX_RADIUS_METERS = 25_000; // the widest search the app makes
const MAX_NEARBY_STOPS = 4; // as many as fit in the widget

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
 * `/nearby?lat=&lon=` is everything the iOS widget shows, in one small answer.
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

/** Rebuilds the request from checked values, so nothing else can reach Transitland. */
export function parseLookup(url: URL): Lookup | undefined {
  const departures = /^\/stops\/(\d{1,15})\/departures$/.exec(url.pathname);
  if (departures) {
    return { path: `/stops/${departures[1]}/departures?next=7200&limit=200`, cacheSeconds: 45 };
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
    if (request.method === 'OPTIONS') return reply(null, 204);
    if (request.method !== 'GET') return reply({ error: 'Method not allowed' }, 405);
    const url = new URL(request.url);
    const nearby = parseNearby(url);
    const lookup = parseLookup(url);
    if (!nearby && !lookup) return reply({ error: 'Not found' }, 404);

    const visitor = request.headers.get('CF-Connecting-IP') ?? 'unknown';
    const { success } = await env.LIMITER.limit({ key: visitor });
    if (!success) return reply({ error: 'Too many requests' }, 429);

    const cache = env.CACHE.get(env.CACHE.idFromName('shared'));
    const answer = await cache.fetch('https://cache/', {
      method: 'POST',
      body: JSON.stringify({ nearby, lookup }),
    });
    return reply(answer.body, answer.status);
  },
};

// Enough departures of each line to count down from for an hour without asking again.
const NEARBY_PER_ROW = 12;

interface Question {
  nearby?: Nearby;
  lookup?: Lookup;
}

interface Answer {
  status: number;
  body: string;
}

/**
 * The shared cache. Cloudflare's ordinary cache does nothing on workers.dev
 * addresses, so this is a Durable Object: a single instance that all requests reach.
 */
export class TransitCache {
  private storage: DurableObjectStorage;
  private env: Env;
  private pending = new Map<string, Promise<Answer>>();

  constructor(state: DurableObjectState, env: Env) {
    this.storage = state.storage;
    this.env = env;
  }

  async fetch(request: Request): Promise<Response> {
    const { nearby, lookup } = await request.json<Question>();
    const { status, body } = nearby ? await this.nearby(nearby) : await this.answer(lookup!);
    return new Response(body, { status });
  }

  /** Runs here, not in the Worker, because Workers get little computing time on the free plan. */
  private async nearby({ here, modes: wanted, stopsEach }: Nearby): Promise<Answer> {
    const load = createNearbyLoader({
      request: async (path, params) => {
        const lookup = parseLookup(new URL(`https://cache${path}?${new URLSearchParams(params)}`));
        if (!lookup) throw new Error('Not found');
        const { status, body } = await this.answer(lookup);
        const json = JSON.parse(body);
        if (status !== 200) throw new Error(json.error);
        return json;
      },
    });
    try {
      const now = Date.now();
      const modes = (await load(here, wanted, stopsEach)).map(({ mode, stop, departures, error }) => ({
        mode,
        stop: stop && { name: stop.name, distanceMeters: Math.round(stop.distanceMeters) },
        rows: toRows(departures, now, NEARBY_PER_ROW).map((row) => ({
          route: row.route,
          destination: row.destination,
          color: row.color,
          departures: row.departures.map(({ time, realtime }) => ({ time, realtime })),
        })),
        error,
      }));
      return { status: 200, body: JSON.stringify({ modes }) };
    } catch (e) {
      return failure(502, (e as Error).message); // every mode failed
    }
  }

  private async answer(lookup: Lookup): Promise<Answer> {
    const saved = await this.storage.get<{ body: string; expires: number }>(lookup.path);
    if (saved && saved.expires > Date.now()) {
      return { status: 200, body: saved.body };
    }

    // People asking for the same thing at the same moment share one request.
    let answer = this.pending.get(lookup.path);
    if (!answer) {
      answer = this.load(lookup).finally(() => this.pending.delete(lookup.path));
      this.pending.set(lookup.path, answer);
    }
    return answer;
  }

  private async load({ path, cacheSeconds }: Lookup): Promise<Answer> {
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
    if (response.status === 429) return failure(429, 'Transitland quota reached');
    if (!response.ok) {
      console.error(`Transitland returned ${response.status}`);
      return failure(502, 'Transitland returned an error');
    }
    try {
      await this.storage.put(path, { body, expires: Date.now() + cacheSeconds * 1000 });
      if ((await this.storage.getAlarm()) === null) {
        await this.storage.setAlarm(Date.now() + 3_600_000);
      }
    } catch (e) {
      console.error('Could not cache', e); // e.g. too large; the answer is still good
    }
    return { status: 200, body };
  }

  /** Empties the cache an hour after its first entry. Nothing in it lives longer anyway. */
  async alarm(): Promise<void> {
    await this.storage.deleteAll();
  }
}

function failure(status: number, error: string): Answer {
  return { status, body: JSON.stringify({ error }) };
}

function reply(body: BodyInit | object | null, status: number): Response {
  const isJson = body !== null && Object.getPrototypeOf(body) === Object.prototype;
  return new Response(isJson ? JSON.stringify(body) : (body as BodyInit | null), {
    status,
    headers: {
      'Content-Type': 'application/json',
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET',
    },
  });
}
