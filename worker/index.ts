// Holds the Transitland API key, so the website and app can ship without one.
// Serves only the two lookups that Poppy makes, and shares recent answers
// between users to spare the monthly quota.

export interface Env {
  TRANSITLAND_API_KEY: string;
  /** Only for tests. */
  TRANSITLAND_URL?: string;
  CACHE: DurableObjectNamespace;
  LIMITER: RateLimit;
}

const TRANSITLAND = 'https://transit.land/api/v2/rest';
const MAX_RADIUS_METERS = 25_000; // the widest search the app makes

interface Lookup {
  /** Path and query to ask Transitland for. Also the cache key. */
  path: string;
  cacheSeconds: number;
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
    Math.abs(lat) <= 90 &&
    Math.abs(lon) <= 180 &&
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
  // Stop ids change when an agency publishes a new timetable, so not for too long.
  return { path: `/stops?${query}`, cacheSeconds: 3_600 };
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    if (request.method === 'OPTIONS') return reply(null, 204);
    if (request.method !== 'GET') return reply({ error: 'Method not allowed' }, 405);
    const lookup = parseLookup(new URL(request.url));
    if (!lookup) return reply({ error: 'Not found' }, 404);

    const visitor = request.headers.get('CF-Connecting-IP') ?? 'unknown';
    const { success } = await env.LIMITER.limit({ key: visitor });
    if (!success) return reply({ error: 'Too many requests' }, 429);

    const cache = env.CACHE.get(env.CACHE.idFromName('shared'));
    const answer = await cache.fetch('https://cache/', {
      method: 'POST',
      body: JSON.stringify(lookup),
    });
    return reply(answer.body, answer.status);
  },
};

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
    const lookup = await request.json<Lookup>();
    const saved = await this.storage.get<{ body: string; expires: number }>(lookup.path);
    if (saved && saved.expires > Date.now()) return new Response(saved.body);

    // People asking for the same thing at the same moment share one request.
    let answer = this.pending.get(lookup.path);
    if (!answer) {
      answer = this.load(lookup).finally(() => this.pending.delete(lookup.path));
      this.pending.set(lookup.path, answer);
    }
    const { status, body } = await answer;
    return new Response(body, { status });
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
