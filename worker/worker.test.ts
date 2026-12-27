import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import worker, { parseLookup, TransitCache, type Env } from './index.ts';

const realFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = realFetch; });

const STOPS = '/stops?lat=37.76912&lon=-122.43361&radius=400&served_by_route_types=3,11';
const parse = (path: string) => parseLookup(new URL(path, 'https://poppy.example'));

/** The worker with an in-memory stand-in for Cloudflare's storage. */
function setUp(allowed = true) {
  const stored = new Map<string, any>();
  const storage = {
    get: async (k: string) => stored.get(k),
    put: async (k: string, v: any) => void stored.set(k, v),
    getAlarm: async () => null,
    setAlarm: async () => {},
  };
  const env = { TRANSITLAND_API_KEY: 'secret', LIMITER: { limit: async () => ({ success: allowed }) } } as unknown as Env;
  const cache = new TransitCache({ storage } as any, env);
  env.CACHE = {
    idFromName: () => 'id',
    get: () => ({ fetch: (url: string, init: any) => cache.fetch(new Request(url, init)) }),
  } as any;
  const get = (path: string, init?: RequestInit) =>
    worker.fetch(new Request(`https://poppy.example${path}`, init as any) as any, env);
  return { get, stored };
}

test('only the lookups Poppy makes are allowed', () => {
  assert.ok(parse(STOPS));
  assert.ok(parse('/stops/2821743182/departures'));
  for (const bad of [
    '/', '/feeds', '/stops', '/stops/1/departures/x', '/stops/..%2ffeeds/departures',
    '/stops?lat=91&lon=0&radius=400&served_by_route_types=3',
    '/stops?lat=37&lon=-122&radius=90000&served_by_route_types=3',
    '/stops?lat=37&lon=-122&radius=400&served_by_route_types=3%26apikey=x',
  ]) assert.equal(parse(bad), undefined, bad);
});

test('locations are rounded and unknown parameters are dropped', () => {
  const { path } = parse(`${STOPS}&license=x`)!;
  assert.match(path, /lat=37\.769&lon=-122\.434&/);
  assert.doesNotMatch(path, /license/);
});

test('the key goes to Transitland and never to the visitor; answers are shared', async () => {
  const calls: any[] = [];
  globalThis.fetch = (async (url: any, init: any) => {
    calls.push({ url: String(url), key: init.headers.apikey });
    return Response.json({ stops: [] });
  }) as any;
  const { get } = setUp();
  const [a, b] = await Promise.all([get(STOPS), get(STOPS)]); // at the same moment
  const c = await get(STOPS); // and later
  assert.equal(calls.length, 1);
  assert.equal(calls[0].key, 'secret');
  assert.ok(calls[0].url.startsWith('https://transit.land/api/v2/rest/stops?'));
  for (const r of [a, b, c]) {
    assert.equal(r.status, 200);
    assert.equal(r.headers.get('Access-Control-Allow-Origin'), '*');
    assert.equal(await r.text(), '{"stops":[]}');
  }
});

test('expired answers are fetched again', async () => {
  let calls = 0;
  globalThis.fetch = (async () => { calls++; return Response.json({}); }) as any;
  const { get, stored } = setUp();
  await get(STOPS);
  for (const entry of stored.values()) entry.expires = 0;
  await get(STOPS);
  assert.equal(calls, 2);
});

test('failures are reported without details, and not kept', async () => {
  const { get, stored } = setUp();
  globalThis.fetch = (async () => new Response('bad key: secret', { status: 401 })) as any;
  const rejected = await get(STOPS);
  assert.equal(rejected.status, 502);
  assert.doesNotMatch(await rejected.text(), /secret/);
  globalThis.fetch = (async () => new Response('', { status: 429 })) as any;
  assert.equal((await get(STOPS)).status, 429);
  globalThis.fetch = (async () => { throw new Error('offline'); }) as any;
  assert.equal((await get(STOPS)).status, 502);
  assert.equal(stored.size, 0);
});

test('visitors over the limit are turned away', async () => {
  assert.equal((await setUp(false).get(STOPS)).status, 429);
});
