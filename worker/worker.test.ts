import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { network } from './index.ts';
import { setUp } from './local.ts';
import { parseLookup } from './requests.ts';
import type { BusStops, StopTable } from './timetable.ts';

const realFetch = globalThis.fetch;
const realNow = Date.now;
afterEach(() => { globalThis.fetch = realFetch; Date.now = realNow; });

const STOPS = '/stops?lat=37.76912&lon=-122.43361&radius=400&served_by_route_types=3,11';
const parse = (path: string) => parseLookup(new URL(path, 'https://poppy.example'));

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
  assert.doesNotMatch(path, /include_routes/);
  assert.match(parse(`${STOPS}&include_routes=true`)!.path, /&include_routes=true$/);
});

const BUS = '/nearby?lat=37.7648&lon=-122.4214&modes=bus';
const HOUR = 3_600_000;

/** One bus stop with one departure, 90 minutes from now. */
function fakeTransitland() {
  const calls: { url: URL; key: string }[] = [];
  const time = new Date(Date.now() + 1.5 * HOUR).toISOString();
  globalThis.fetch = (async (input: any, init: any) => {
    const url = new URL(String(input));
    calls.push({ url, key: init.headers.apikey });
    return Response.json(url.pathname.endsWith('/departures')
      ? { stops: [{ departures: [{ departure: { estimated_utc: time }, trip: { trip_id: 'a', trip_headsign: 'Downtown', route: { route_short_name: 'X', route_type: 3 } } }] }] }
      : { stops: [{ id: 1, stop_name: 'A & B', geometry: { coordinates: [-122.42, 37.765] } }] });
  }) as any;
  return calls;
}

const from = (ip: string) => ({ headers: { 'CF-Connecting-IP': ip } });

test('the key goes to Transitland and never to the visitor; answers are shared', async () => {
  const calls = fakeTransitland();
  const { get } = setUp();
  const [a, b] = await Promise.all([get(BUS), get(BUS)]); // at the same moment
  const c = await get(BUS); // and later
  assert.equal(calls.length, 2); // the stop, and its departures
  assert.ok(calls.every(({ url, key }) => key === 'secret' && url.href.startsWith('https://transit.land/api/v2/rest/stops')));
  for (const r of [a, b, c]) {
    assert.equal(r.status, 200);
    assert.doesNotMatch(await r.text(), /secret/);
  }
});

test('choosing one mode after seeing all of them reuses the stops', async () => {
  const calls = fakeTransitland();
  const { get } = setUp();
  await get('/nearby?lat=37.7648&lon=-122.4214');
  const before = calls.length;
  await get(`${BUS}&stops=1`);
  assert.equal(calls.length, before);
  await get(`${BUS}&stops=4`); // looks wider, because there is only one stop
  assert.ok(calls.slice(before).every(({ url }) => url.searchParams.get('radius') === '1600'));
});

test("Transitland's own answers are not given out", async () => {
  const calls = fakeTransitland();
  const { get } = setUp();
  assert.equal((await get(STOPS)).status, 404);
  assert.equal((await get('/stops/1/departures')).status, 404);
  assert.equal(calls.length, 0);
});

test('only the allowed websites may ask', async () => {
  const calls = fakeTransitland();
  const { get } = setUp();
  const bad = await get(BUS, { headers: { Origin: 'https://other.example' } });
  assert.equal(bad.status, 403);
  assert.equal(bad.headers.get('Access-Control-Allow-Origin'), null);
  assert.equal((await get(BUS, { headers: { Origin: 'null' } })).status, 403);
  assert.equal(calls.length, 0);
  const good = await get(BUS, { headers: { Origin: 'https://site.example' } });
  assert.equal(good.status, 200);
  assert.equal(good.headers.get('Access-Control-Allow-Origin'), 'https://site.example');
  assert.equal((await get(BUS)).status, 200); // the app and the widget
});

test('a visitor who has spent their share gets older answers, then none; others carry on', async () => {
  const calls = fakeTransitland();
  const start = Math.floor(realNow() / HOUR) * HOUR; // the share is for each clock hour
  Date.now = () => start;
  const { get, stored } = setUp(true, { VISITOR_HOURLY_REQUESTS: 2 });
  const first = await (await get(BUS, from('1.1.1.1'))).json() as any;
  assert.equal(first.updatedAt, start);
  assert.equal((await get('/nearby?lat=10&lon=10&modes=bus', from('1.1.1.1'))).status, 429);
  assert.equal(calls.length, 2);

  Date.now = () => start + 10 * 60_000;
  const older = await get(BUS, from('1.1.1.1'));
  assert.equal(older.status, 200);
  assert.equal((await older.json() as any).updatedAt, start);
  assert.equal(calls.length, 2);

  assert.equal((await (await get(BUS, from('2.2.2.2'))).json() as any).updatedAt, start + 10 * 60_000);
  assert.equal(calls.length, 3);
  assert.doesNotMatch(JSON.stringify([...stored]), /1\.1\.1\.1/);
});

test('an older answer is dropped after half an hour', async () => {
  fakeTransitland();
  const start = Math.floor(realNow() / (24 * HOUR)) * 24 * HOUR;
  Date.now = () => start;
  const { get } = setUp(true, { DAILY_REQUESTS: 2 });
  assert.equal((await get(BUS)).status, 200);
  Date.now = () => start + 29 * 60_000;
  assert.equal((await get(BUS)).status, 200);
  Date.now = () => start + 31 * 60_000;
  assert.equal((await get(BUS)).status, 429);
  Date.now = () => start + 24 * HOUR; // a new day
  assert.equal((await get(BUS)).status, 200);
});

test('the daily total covers everyone, and survives a restart', async () => {
  const calls = fakeTransitland();
  const { get, stored } = setUp(true, { DAILY_REQUESTS: 3 });
  await get(BUS, from('1.1.1.1'));
  assert.equal(stored.get('spending').total, 2);
  const again = setUp(true, { DAILY_REQUESTS: 3 });
  again.stored.set('spending', structuredClone(stored.get('spending')));
  assert.equal((await again.get(BUS, from('2.2.2.2'))).status, 429); // one left, and it needs two
  assert.equal(calls.length, 3);
});

test('old answers and past spending are deleted', async () => {
  fakeTransitland();
  const start = Math.floor(realNow() / (24 * HOUR)) * 24 * HOUR;
  Date.now = () => start;
  const { get, stored, cache } = setUp();
  await get(BUS);
  stored.set('/from-an-earlier-version', { body: '', expires: start + HOUR });
  await cache.alarm();
  assert.equal(stored.size, 4);
  Date.now = () => start + HOUR;
  await cache.alarm();
  assert.deepEqual([...stored.keys()].sort(), ['month', 'spending']);
  Date.now = () => start + 24 * HOUR;
  await cache.alarm();
  assert.deepEqual([...stored.keys()], ['month']);
});

test('an IPv6 customer is one visitor', () => {
  assert.equal(network('1.2.3.4'), '1.2.3.4');
  assert.equal(network('2001:db8:1:2:3:4:5:6'), '2001:db8:1:2');
  assert.equal(network('2001:db8::1'), '2001:db8:0:0');
  assert.equal(network('::1'), '0:0:0:0');
});

test('nearby answers with every mode in order, ready to show', async () => {
  const time = new Date(Date.now() + 600_000).toISOString();
  const types: Record<string, number> = { 1: 0, 2: 1, 3: 2, 4: 3, 5: 4 };
  globalThis.fetch = (async (input: any) => {
    const url = new URL(String(input));
    const id = /stops\/(\d+)\/departures/.exec(url.pathname)?.[1];
    if (id) {
      return Response.json({ stops: [{ departures: [{
        departure: { estimated_utc: time },
        trip: { trip_id: 'a', trip_headsign: 'Downtown', route: { route_short_name: 'X', route_type: types[id] } },
      }] }] });
    }
    const wanted = url.searchParams.get('served_by_route_types')!.split(',');
    if (wanted.includes('2')) return new Response('', { status: 500 });
    const stop = Object.keys(types).find((k) => wanted.includes(String(types[k])));
    return Response.json({ stops: [{ id: stop, stop_name: 'A & B', geometry: { coordinates: [-87.63, 41.878] } }] });
  }) as any;
  const { get } = setUp();
  const response = await get('/nearby?lat=41.8781&lon=-87.6298');
  assert.equal(response.status, 200);
  const { modes } = await response.json() as any;
  assert.deepEqual(modes.map((m: any) => m.mode), ['lightRail', 'subway', 'train', 'bus']);
  assert.deepEqual(modes[1].rows, [
    { route: 'X', destination: 'Downtown', departures: [{ time: Date.parse(time), realtime: true }] },
  ]);
  assert.equal(modes[2].error, 'Transitland returned an error');

  const some = await (await get('/nearby?lat=41.8781&lon=-87.6298&modes=bus,subway')).json() as any;
  assert.deepEqual(some.modes.map((m: any) => m.mode), ['subway', 'bus']); // in the usual order
  assert.equal((await get('/nearby?lat=41.8781&lon=-87.6298&modes=boat')).status, 404);
  const ferry = await (await get('/nearby?lat=41.8781&lon=-87.6298&modes=ferry')).json() as any;
  assert.deepEqual(ferry.modes.map((m: any) => m.mode), ['ferry']); // only when asked for

  assert.equal((await get('/nearby?lat=41.8781&lon=-87.6298&modes=bus&stops=6')).status, 200);
  for (const bad of ['stops=2', 'modes=bus,subway&stops=2', 'modes=bus&stops=7', 'modes=bus&stops=0', 'modes=bus&stops=1.5']) {
    assert.equal((await get(`/nearby?lat=41.8781&lon=-87.6298&${bad}`)).status, 404, bad);
  }

  assert.equal((await get('/nearby?lat=91&lon=0')).status, 404);
  assert.equal((await get('/nearby')).status, 404);
  globalThis.fetch = (async () => new Response('', { status: 429 })) as any;
  assert.equal((await setUp().get('/nearby?lat=41.8781&lon=-87.6298')).status, 429);
});

test('built-in stations need no search, and are asked for by an id that lasts', async () => {
  const calls = fakeTransitland();
  const { get } = setUp();
  assert.equal((await get('/nearby?lat=37.7765&lon=-122.3945&modes=train')).status, 200);
  assert.ok(calls.every(({ url }) => url.pathname.endsWith('/departures')));
  assert.match(calls[0].url.href, /\/stops\/f-sf~bay~area~rg:mtc:caltrain-4th-&-king\/departures\?/);
  assert.equal(parse('/stops/f-sf~bay~area~rg%3Aa%2Fb/departures'), undefined);
  assert.equal(parse('/stops/f-another%3A1/departures'), undefined);
});

test('the status names listed stations that are gone', async () => {
  globalThis.fetch = (async () => Response.json({ stops: [] })) as any;
  const { get } = setUp();
  assert.deepEqual((await (await get('/status')).json() as any).gone, []);
  await get('/nearby?lat=37.7765&lon=-122.3945&modes=train');
  const { stations, gone } = await (await get('/status')).json() as any;
  assert.ok(stations > 500);
  assert.deepEqual(gone, ['f-sf~bay~area~rg:mtc:caltrain-4th-&-king']);
});

test('platforms that a big station lacks are remembered after a restart, for a week', async () => {
  const start = realNow();
  Date.now = () => start;
  let asked: string[] = [];
  globalThis.fetch = (async (input: any) => {
    const id = String(input).match(/rg:([^/]+)\//)![1];
    asked.push(id);
    const departures = [{ departure: { estimated_utc: new Date(Date.now() + HOUR / 2).toISOString() }, trip: { trip_id: id, route: { route_type: 1 } } }];
    return Response.json({ stops: [id === 'mtc:powell' ? { children: [{ id: 1, stop_id: '15417', departures: [] }] } : { departures }] });
  }) as any;
  const POWELL = '/nearby?lat=37.7846&lon=-122.4074&modes=subway';
  const first = setUp();
  await first.get(POWELL);
  assert.deepEqual(asked, ['mtc:powell', '901301', '901302']);
  await first.cache.alarm();

  const later = async (time: number) => {
    Date.now = () => time;
    asked = [];
    const again = setUp();
    again.stored.set('leftOut', structuredClone(first.stored.get('leftOut')));
    assert.equal((await again.get(POWELL)).status, 200);
    return asked;
  };
  assert.deepEqual(await later(start + 24 * HOUR), ['901301', '901302']);
  assert.deepEqual(await later(start + 8 * 24 * HOUR), ['mtc:powell', '901301', '901302']);
});

test('expired answers are fetched again', async () => {
  const calls = fakeTransitland();
  const start = realNow();
  Date.now = () => start;
  const { get } = setUp();
  await get(BUS);
  Date.now = () => start + 46_000;
  await get(BUS);
  assert.equal(calls.length, 3); // the departures again, but not the stop
});

test('failures are reported without details, and not kept', async () => {
  const { get, stored } = setUp();
  globalThis.fetch = (async () => new Response('bad key: secret', { status: 401 })) as any;
  const rejected = await get(BUS);
  assert.equal(rejected.status, 502);
  assert.doesNotMatch(await rejected.text(), /secret/);
  globalThis.fetch = (async () => new Response('', { status: 429 })) as any;
  assert.equal((await get(BUS)).status, 429);
  globalThis.fetch = (async () => { throw new Error('offline'); }) as any;
  assert.equal((await get(BUS)).status, 502);
  assert.deepEqual([...stored.keys()].sort(), ['month', 'spending']);
});

test('when Transitland fails, an older answer will do', async () => {
  fakeTransitland();
  const start = realNow();
  Date.now = () => start;
  const { get } = setUp();
  await get(BUS);
  Date.now = () => start + 60_000;
  globalThis.fetch = (async () => new Response('', { status: 500 })) as any;
  assert.equal((await (await get(BUS)).json() as any).updatedAt, start);
});

test('visitors over the limit are turned away', async () => {
  assert.equal((await setUp(false).get(BUS)).status, 429);
});

test('the monthly limit is a hard cap that lasts until the next month', async () => {
  const calls = fakeTransitland();
  const at = (time: string) => { Date.now = () => Date.parse(time); };
  at('2026-12-10T12:00:00Z');
  const { get, stored, cache } = setUp(true, { MONTHLY_REQUESTS: 2 });
  const status = async () => (({ stations, gone, ...rest }) => rest)(await (await get('/status')).json() as any);
  assert.deepEqual(await status(), { month: '2026-12', limit: 2, limitReached: false });
  await get(BUS);
  assert.equal(calls.length, 2);
  assert.deepEqual(await status(), { month: '2026-12', limit: 2, limitReached: true });

  at('2026-12-31T23:00:00Z'); // another day, after the hourly cleaning
  await cache.alarm();
  assert.deepEqual([...stored.keys()], ['month']);
  assert.equal((await get(BUS)).status, 429);
  assert.equal(calls.length, 2);

  at('2027-01-01T00:00:00Z');
  assert.deepEqual(await status(), { month: '2027-01', limit: 2, limitReached: false });
  await get(BUS);
  assert.equal(calls.length, 4);
});

test('the monthly count survives a restart', async () => {
  const calls = fakeTransitland();
  const first = setUp(true, { MONTHLY_REQUESTS: 2 });
  await first.get(BUS);
  const second = setUp(true, { MONTHLY_REQUESTS: 2 });
  second.stored.set('month', structuredClone(first.stored.get('month')));
  assert.equal((await second.get(BUS)).status, 429);
  assert.equal(calls.length, 2);
});

/** A protocol buffer message of fields, whose values are numbers, text or messages. */
function message(...fields: [number, number | string | Buffer][]): Buffer {
  const varint = (n: number) => {
    const bytes: number[] = [];
    for (; n >= 128; n = Math.floor(n / 128)) bytes.push((n % 128) | 128);
    return Buffer.from([...bytes, n]);
  };
  return Buffer.concat(fields.flatMap(([field, value]) => {
    if (typeof value === 'number') return [varint(field * 8), varint(value)];
    const content = Buffer.from(value as string);
    return [varint(field * 8 + 2), varint(content.length), content];
  }));
}

test('live feed: once it and the timetable are there, nobody waits for Transitland', async () => {
  const now = Date.parse('2026-12-30T18:00:00Z');
  Date.now = () => now;
  const at = (minutes: number) => now + minutes * 60_000;
  const trip = (id: string, ...rest: [number, number | string | Buffer][]) =>
    message([1, id], [3, message([1, message([1, id], [5, 'SF:N'])], ...rest)]);
  const stopTime = (stop: string, minutes: number) => [2, message([3, message([2, at(minutes) / 1000])], [4, stop])] as [number, Buffer];
  const feed = message(
    [1, message([1, '2.0'], [3, now / 1000])],
    [2, trip('late', stopTime('14448', 12))],
    [2, trip('tomorrow', stopTime('14448', 5))],
    [2, message([1, 'x'], [3, message([1, message([1, 'cancelled'], [4, 3])])])],
    [2, trip('skipped', [2, message([4, '14448'], [5, 1])])],
  );
  const empty: StopTable = { lines: [], services: [], trips: [] };
  const midnight = Date.parse('2026-12-30T08:00:00Z');
  const seconds = (minutes: number) => (at(minutes) - midnight) / 1000;
  const table: StopTable = {
    lines: ['late', 'plain', 'cancelled', 'skipped', 'tomorrow', 'gone'].map((to) => [0, 'N', '', '', to, '0', 'SF:N']),
    services: [[0, 1]],
    trips: [
      ['late', seconds(-2), 0, 0, 1], ['plain', seconds(20), 1, 0, 1], ['cancelled', seconds(8), 2, 0, 1],
      ['skipped', seconds(9), 3, 0, 1], ['tomorrow', seconds(24 * 60 - 5), 4, 0, 1], ['gone', seconds(-2), 5, 0, 1],
    ],
  };
  const calls: string[] = [];
  let feedWorks = true;
  globalThis.fetch = (async (input: any, init: any) => {
    const url = new URL(String(input));
    if (url.hostname === 'api.511.org') {
      assert.equal(init.headers.Authorization, `Basic ${btoa('key511:')}`);
      return feedWorks ? new Response(new Uint8Array(feed)) : new Response('', { status: 500 });
    }
    calls.push(url.pathname + url.search);
    return Response.json({ stops: [{ departures: [] }] });
  }) as any;
  const TIMETABLES = {
    fetch: async () => Response.json({ days: [midnight, midnight + 24 * HOUR], stops: { 14448: table, 14447: empty, 14006: empty } }),
  };
  const N = '/nearby?lat=37.7694&lon=-122.4292&modes=lightRail&stops=1';
  const env = { API_KEY_511: 'key511', TIMETABLES };
  const { get, cache, stored } = setUp(true, env);
  await get(N);
  await cache.alarm();

  calls.length = 0;
  const rows = async (from = get) => ((await (await from(N)).json()) as any).modes[0].rows
    .map((r: any) => [r.destination, r.departures.map((d: any) => [(d.time - now) / 60_000, d.realtime])]);
  const expected = [['late', [[12, true]]], ['plain', [[20, false]]]];
  assert.deepEqual(await rows(), expected);
  assert.deepEqual(await rows(setUp(true, env, stored).get), expected); // after Cloudflare restarted it
  assert.deepEqual(calls, []);

  assert.equal(((await (await get('/status')).json()) as any).feedAgeSeconds, 0);

  // An agency changed its timetable, so that the trips have other names: it asks Transitland.
  table.trips = table.trips.map(([id, ...rest]) => [`${id} 2`, ...rest]);
  for (const key of stored.keys()) if (key.startsWith('/')) stored.delete(key);
  await setUp(true, env, stored).get(N);
  assert.deepEqual((calls as string[]).map((path) => path.split('?')[0]), ['/api/v2/rest/stops/f-sf~bay~area~rg:14448/departures']);
  calls.length = 0;

  // Without a recent feed, it asks Transitland as before.
  feedWorks = false;
  Date.now = () => now + 200_000;
  await cache.alarm();
  await get(N);
  assert.ok(calls.length > 0 && (calls as string[]).every((path) => path.includes('next=7200')));
});

test('bus stops come from the list too, and from Transitland when that is wrong', async () => {
  const calls: string[] = [];
  globalThis.fetch = (async (input: any) => {
    const url = new URL(String(input));
    if (url.hostname === 'api.511.org') return new Response('', { status: 500 });
    const path = decodeURIComponent(url.pathname).replace('/api/v2/rest', '');
    calls.push(path);
    if (path === '/stops') return Response.json({ stops: [{ id: 7, stop_name: 'New', geometry: { coordinates: [-122.4214, 37.7649] } }] });
    if (path.includes(':gone')) return Response.json({ stops: [] });
    return Response.json({ stops: [{ departures: [] }] });
  }) as any;
  const name = async (stopId: string) => {
    const bus: BusStops = { stops: [[stopId, 'A & B', 37.7648, -122.4214, ['SF:14'], null], ['far', 'Z', 37.9, -122.4214, ['SF:14'], null]], stations: {} };
    const TIMETABLES = { fetch: async (url: any) => (String(url).endsWith('/bus.json') ? Response.json(bus) : new Response('', { status: 404 })) };
    calls.length = 0;
    const { get } = setUp(true, { API_KEY_511: 'x', TIMETABLES });
    return ((await (await get(BUS)).json()) as any).modes[0].stop.name;
  };
  assert.equal(await name('a&b'), 'A & B');
  assert.deepEqual(calls, ['/stops/f-sf~bay~area~rg:a&b/departures']); // as there is no timetable here
  assert.equal(await name('gone'), 'New');
});

/** The MTA's feeds, each of which has the trains of `trips` whose line it has. */
function fakeSubway(trips: [line: string, stops: [id: string, minutes: number][]][], madeAt = Date.now()) {
  const calls: string[] = [];
  const state = { broken: '', madeAt };
  globalThis.fetch = (async (input: any) => {
    const url = String(input);
    calls.push(url);
    if (!url.includes('api-endpoint.mta.info')) {
      return Response.json({ stops: [{ departures: [{
        departure: { scheduled_utc: new Date(Date.now() + 60_000).toISOString() },
        trip: { trip_id: 'x', trip_headsign: 'Planned', route: { route_type: 1, route_short_name: '1' } },
      }] }] });
    }
    const name = url.split('gtfs').at(-1)!;
    if (state.broken && name === state.broken) return new Response('', { status: 500 });
    const lines: Record<string, string> = { '': '1237', '-nqrw': 'NQRW', '-ace': 'ACE' };
    const made = trips.filter(([line]) => lines[name]?.includes(line[0])).map(([line, stops], i) => [2, message([1, `${i}`], [3, message(
      [1, message([1, `${line} ${i}`], [5, line])],
      ...stops.map(([id, minutes]): [number, Buffer] => [2, message([2, message([2, Math.round(madeAt / 1000) + minutes * 60])], [4, id])]),
    )])] as [number, Buffer]);
    const elsewhere: [number, Buffer] = [2, message([1, 'x'], [3, message([1, message([1, 'elsewhere'], [5, 'G'])])])];
    return new Response(new Uint8Array(message([1, message([1, '1.0'], [3, Math.round(state.madeAt / 1000)])], elsewhere, ...made)));
  }) as any;
  return { calls, state, toTransitland: () => calls.filter((url) => url.includes('transit.land')) };
}

const TIMES_SQ = '/nearby?lat=40.7553&lon=-73.9875&modes=subway';

test('subway: live times come from the MTA, without Transitland', async () => {
  const now = Math.floor(realNow() / 1000) * 1000;
  Date.now = () => now;
  const { calls, toTransitland } = fakeSubway([
    ['1', [['127N', 4], ['101N', 40]]],
    ['1', [['127S', 6], ['142S', 30]]],
    ['7X', [['725N', 3], ['701N', 33]]],
    ['7', [['701S', 1], ['725S', 9]]], // ends here
    ['A', [['R16N', 5], ['R01N', 50]]], // sent another way
    ['N', [['R16S', 150], ['D43S', 200]]], // too far ahead
  ]);
  const { get } = setUp();
  const answer = await (await get(TIMES_SQ)).json() as any;
  assert.equal(answer.modes[0].stop.name, 'Times Sq-42 St');
  assert.deepEqual(answer.modes[0].rows.map((r: any) => [r.route, r.destination, r.color, (r.departures[0].time - now) / 60_000, r.departures[0].realtime]), [
    ['7X', 'Flushing-Main St', '#9A38A1', 3, true],
    ['1', 'Van Cortlandt Park-242 St', '#D82233', 4, true],
    ['A', 'Astoria-Ditmars Blvd', '#0062CF', 5, true],
    ['1', 'South Ferry', '#D82233', 6, true],
  ]);
  assert.equal(calls.length, 8); // each feed once, though several stations need them
  assert.deepEqual(toTransitland(), []);
});

test('subway: older times do while newer ones are on the way, but not for long', async () => {
  let now = realNow();
  Date.now = () => now;
  const { calls, state } = fakeSubway([['1', [['127N', 20], ['101N', 60]]]]);
  const { get } = setUp();
  const updatedAt = async () => ((await (await get(TIMES_SQ)).json()) as any).updatedAt;
  const start = now;
  assert.equal(await updatedAt(), start);
  now += 40_000;
  assert.equal(await updatedAt(), start);
  assert.equal(calls.length, 8);
  now = state.madeAt = start + 60_000;
  assert.equal(await updatedAt(), start);
  await new Promise((done) => setTimeout(done, 10));
  assert.equal(calls.length, 16);
  assert.equal(await updatedAt(), now);
  now = state.madeAt = start + 600_000;
  assert.equal(await updatedAt(), now); // waited
});

test('subway: Transitland gives scheduled times, and all of them when a feed fails or is stuck', async () => {
  const trips: Parameters<typeof fakeSubway>[0] = [['1', [['127N', 4], ['101N', 40]]]];
  const destinations = async (query = '', change = (_: { broken: string; madeAt: number }) => {}) => {
    const fake = fakeSubway(trips);
    change(fake.state);
    const { modes } = await (await setUp().get(TIMES_SQ + query)).json() as any;
    return { to: modes[0].rows.map((r: any) => r.destination), asked: fake.toTransitland().length > 0 };
  };
  const timetable = await destinations('&timetable=true');
  assert.deepEqual(timetable, { to: ['Planned'], asked: true });
  assert.ok((await destinations('', (s) => { s.madeAt -= HOUR; })).to.every((to: string) => to === 'Planned'));
  // The N, Q, R and W stop here, but the G does not.
  assert.ok((await destinations('', (s) => { s.broken = '-nqrw'; })).asked);
  assert.ok((await destinations('', (s) => { s.broken = '-g'; })).to.includes('Van Cortlandt Park-242 St'));
});

test('subway: PATH stations are in the list, but their times are not in the feeds', async () => {
  const { toTransitland } = fakeSubway([]);
  const { get } = setUp();
  const { modes } = await (await get('/nearby?lat=40.7342&lon=-74.1644&modes=subway')).json() as any; // Newark Penn
  assert.equal(modes[0].stop.name, 'Newark');
  assert.ok(toTransitland().length > 0);
  for (const url of toTransitland()) assert.match(url, /\/stops\/f-dr5r-path~nj~us:\d+\/departures\?/);
});
