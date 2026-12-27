import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { describeTime } from '../core/age.ts';
import { parseBartDepartures } from '../core/bart.ts';
import { availableModes, parseChoice, toggleHidden, toggleSelected } from '../core/choice.ts';
import { minutesUntil, toRows } from '../core/departures.ts';
import { fetch511Departures } from '../core/fiveEleven.ts';
import { findPlaces, parsePlaces } from '../core/geocode.ts';
import { createNearbyLoader } from '../core/nearby.ts';
import { loadFromServer } from '../core/server.ts';
import { modeOf, parseTransitlandDepartures, groupStops, placeKey } from '../core/transitland.ts';
import type { Departure, Mode } from '../core/types.ts';

const NOW = Date.parse('2026-12-27T20:00:00Z');
const HERE = { lat: 37.7648, lon: -122.4214 };
const RG = 'f-sf~bay~area~rg';
const realFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = realFetch; });

const rawStop = (id: number, name: string, lat: number, lon: number, extra = {}) => ({
  id, stop_name: name, geometry: { coordinates: [lon, lat] },
  feed_version: { feed: { onestop_id: RG } }, ...extra,
});

const rawDeparture = (trip: string, type: number, extra: any = {}) => ({
  service_date: '2026-12-27', stop_sequence: 1, schedule_relationship: 'SCHEDULED',
  departure: { scheduled_utc: '2026-12-27T20:10:00Z', estimated_utc: null },
  ...extra,
  trip: {
    trip_id: trip, trip_headsign: 'Downtown', direction_id: 0,
    route: { route_short_name: '14', route_type: type, route_color: '005B95' }, ...extra.trip,
  },
});

test('route types map to the four modes', () => {
  assert.deepEqual([0, 1, 2, 3, 5, 11, 401, 700, 900].map(modeOf),
    ['lightRail', 'subway', 'train', 'bus', 'lightRail', 'bus', 'subway', 'bus', 'lightRail']);
  assert.equal(modeOf(4), undefined); // ferry
});

test('street corners match whichever way round they are named', () => {
  assert.equal(placeKey('Mission St & 16th St'), placeKey('16th Street / Mission'));
  assert.equal(placeKey('Broadway & 14th St (12th St BART)'), placeKey('Broadway & 14th St'));
  assert.notEqual(placeKey('Mission St & 16th St'), placeKey('Mission St & 15th St'));
});

test('nearest stop is chosen by distance and includes the other side of the street', () => {
  const [group] = groupStops([
    rawStop(1, 'Mission St & 20th St', 37.7587, -122.4190),
    rawStop(2, 'Mission St & 16th St', 37.7650, -122.4197),
    rawStop(3, '16th St & Mission St', 37.7652, -122.4199),
    rawStop(4, 'Mission St & 15th St', 37.7662, -122.4199),
  ], HERE, 'bus');
  assert.deepEqual(group.stopIds.sort(), ['2', '3']);
});

test('platforms collapse into their station', () => {
  const parent = { id: 90, stop_name: '16th Street / Mission', geometry: { coordinates: [-122.4197, 37.765] } };
  const [group] = groupStops([
    rawStop(91, 'Platform 1', 37.765, -122.4197, { parent }),
    rawStop(92, 'Platform 2', 37.765, -122.4197, { parent }),
  ], HERE, 'train');
  assert.deepEqual(group.stopIds, ['90']);
  assert.equal(group.name, '16th Street / Mission');
});

test('a stop that is in two feeds is used once, from the feed with live data', () => {
  const other = { feed_version: { feed: { onestop_id: 'f-sfmta' } } };
  const [group] = groupStops([
    rawStop(1, 'Mission St & 16th St', 37.7649, -122.4205, other),
    rawStop(2, 'Mission St & 16th St', 37.7650, -122.4204),
  ], HERE, 'bus');
  assert.deepEqual(group.stopIds, ['2']);
});

test('Transitland: live time wins, cancellations go, platforms are merged', () => {
  const result = parseTransitlandDepartures({
    stops: [{
      departures: [],
      children: [
        { departures: [rawDeparture('a', 3, { departure: { scheduled_utc: '2026-12-27T20:10:00Z', estimated_utc: '2026-12-27T20:12:00Z' } })] },
        { departures: [
          rawDeparture('a', 3), // same trip again
          rawDeparture('b', 3, { schedule_relationship: 'SKIPPED' }),
          rawDeparture('c', 3, { trip: { schedule_relationship: 'CANCELED' } }),
          rawDeparture('d', 4), // ferry
          rawDeparture('e', 3),
        ] },
      ],
    }],
  }, '90');
  assert.equal(result.length, 2);
  assert.deepEqual(result.map((d) => [minutesUntil(d.time, NOW), d.realtime]), [[12, true], [10, false]]);
  assert.equal(result[0].color, '#005B95');
});

test('BART: minutes, "Leaving" and cancelled trains', () => {
  const estimate = (minutes: string, cancelflag = '0') => ({ minutes, direction: 'North', hexcolor: '#ffff33', cancelflag });
  const result = parseBartDepartures({ root: { station: [{ abbr: '16TH', etd: [
    { destination: 'Antioch', estimate: [estimate('Leaving'), estimate('7'), estimate('9', '1')] },
  ] }] } }, NOW);
  assert.deepEqual(result.map((d) => minutesUntil(d.time, NOW)), [0, 7]);
  assert.throws(() => parseBartDepartures({ root: { message: { error: { text: 'Invalid orig' } } } }, NOW), /Invalid orig/);
});

test('BART: a station with no trains left is empty, not an error', () => {
  assert.deepEqual(parseBartDepartures({ root: { station: [{ abbr: '16TH' }] } }, NOW), []);
});

test('511: reads JSON that starts with a byte order mark', async () => {
  globalThis.fetch = async () => new Response('\uFEFF' + JSON.stringify({ ServiceDelivery: { StopMonitoringDelivery: {
    MonitoredStopVisit: [{ MonitoredVehicleJourney: {
      LineRef: '14', DirectionRef: 'IB', DestinationName: 'Ferry Plaza',
      MonitoredCall: { ExpectedArrivalTime: '2026-12-27T20:04:00Z', AimedArrivalTime: '2026-12-27T20:02:00Z' },
    } }],
  } } }));
  const [d] = await fetch511Departures('SF', '15553', 'secret');
  assert.deepEqual([d.route, d.destination, d.direction, minutesUntil(d.time, NOW), d.realtime],
    ['14', 'Ferry Plaza', 'IB', 4, true]);
});

test('errors do not leak the API key', async () => {
  globalThis.fetch = async () => new Response('', { status: 401 });
  await assert.rejects(fetch511Departures('SF', '1', 'secret'), (e: Error) =>
    /rejected the API key/.test(e.message) && !e.message.includes('secret'));
});

test('rows drop departed vehicles and keep the next three', () => {
  const at = (m: number): Departure => ({
    mode: 'bus', route: '14', destination: 'X', direction: '', stopId: '1', realtime: true, time: NOW + m * 60_000,
  });
  const [row] = toRows([at(30), at(-1), at(5), at(10), at(50)], NOW);
  assert.deepEqual(row.departures.map((d) => minutesUntil(d.time, NOW)), [5, 10, 30]);
});

test('rows are ordered by their next departure, then by name', () => {
  const at = (route: string, m: number): Departure => ({
    mode: 'bus', route, destination: 'X', direction: '', stopId: '1', realtime: true, time: NOW + m * 60_000,
  });
  const rows = toRows([at('9', -1), at('9', 12), at('14', 5), at('22', 3), at('14', 20), at('7', 5)], NOW);
  assert.deepEqual(rows.map((r) => r.route), ['22', '7', '14', '9']);
});

test('nearby: one mode failing leaves the others, and stops are remembered', async () => {
  let searches = 0;
  globalThis.fetch = async (input) => {
    const url = new URL(String(input));
    if (url.pathname.endsWith('/departures')) {
      const type = url.pathname.includes('/1/') ? 3 : 1;
      return Response.json({ stops: [{ departures: [rawDeparture('a', type)] }] });
    }
    searches++;
    const types = url.searchParams.get('served_by_route_types')!.split(',');
    if (types.includes('0')) return new Response('', { status: 500 });
    if (types.includes('2')) return Response.json({ stops: [] });
    return Response.json({ stops: [rawStop(types.includes('3') ? 1 : 2, 'A & B', 37.765, -122.42)] });
  };
  const load = createNearbyLoader({ apiKey: 'key' });
  const results = await load(HERE);
  assert.deepEqual(results.map((r) => r.mode), ['lightRail', 'subway', 'train', 'bus']); // as shown
  const [lightRail, subway, , bus] = results;
  assert.equal(bus.departures.length, 1);
  assert.match(lightRail.error!, /500/);
  assert.equal(subway.departures[0].mode, 'subway');
  assert.equal(searches, 5); // a second, wider one for trains
  await load(HERE);
  assert.equal(searches, 8); // only the modes without departures search again
});

test('nearby: an idle stop is skipped for the next one with departures', async () => {
  globalThis.fetch = async (input) => {
    const url = new URL(String(input));
    if (url.pathname.endsWith('/departures')) {
      return Response.json({ stops: [{ departures: url.pathname.includes('/1/') ? [] : [rawDeparture('a', 3)] }] });
    }
    return Response.json({ stops: [rawStop(1, 'A & B', 37.7648, -122.4214), rawStop(2, 'A & C', 37.7655, -122.4214)] });
  };
  const [lightRail, , , bus] = await createNearbyLoader({ apiKey: 'key' })(HERE);
  assert.equal(bus.stop?.name, 'A & C');
  assert.equal(lightRail.stop?.name, 'A & B'); // nothing anywhere: name the nearest
  assert.equal(lightRail.departures.length, 0);
});

test("BART's colour codes are not shown as line names", () => {
  const route = { route_short_name: 'Blue-N', route_type: 1 };
  const [d] = parseTransitlandDepartures({ stops: [{ departures: [rawDeparture('a', 1, { trip: { route } })] }] }, '1');
  assert.equal(d.route, '');
});

test('adjacent platforms are paired even when their names differ', () => {
  const [group] = groupStops([
    rawStop(1, 'East Portal', 37.76480, -122.4214),
    rawStop(2, 'Park Station', 37.76487, -122.4214),
    rawStop(3, 'Next Stop', 37.76600, -122.4214),
  ], HERE, 'lightRail');
  assert.deepEqual(group.stopIds, ['1', '2']);
});

test('Muni platforms use the name riders know, whichever side is nearer', () => {
  const stops = [
    rawStop(1, 'Sunset Tunnel East Portal', 37.769285, -122.433511),
    rawStop(2, 'Duboce St/Noe St/Duboce Park', 37.769357, -122.433557),
  ];
  for (const { geometry: { coordinates: [lon, lat] } } of stops) {
    const [group] = groupStops(stops, { lat, lon }, 'lightRail');
    assert.equal(group.name, 'Duboce Ave & Noe St');
    assert.equal(group.stopIds.length, 2);
  }
});

test('Muni names apply whatever the capitals, and only to the Bay Area feed', () => {
  const nameOf = (name: string, extra = {}) => groupStops([rawStop(1, name, 37.7648, -122.4214, extra)], HERE, 'lightRail')[0].name;
  assert.equal(nameOf('Wawona/46th Ave /Sf Zoo'), 'Wawona St & 46th Ave');
  assert.equal(nameOf('Metro Castro Station/Downtown'), 'Castro Station');
  assert.equal(nameOf('Coit Tower'), 'Coit Tower');
  assert.equal(nameOf('Sunset Tunnel East Portal', { feed_version: { feed: { onestop_id: 'f-other' } } }), 'Sunset Tunnel East Portal');
});

test("the server's answer has the same shape as the loader's", async () => {
  const seen: string[] = [];
  globalThis.fetch = async (input, init) => {
    seen.push(String(input));
    assert.deepEqual(init?.headers, {});
    return Response.json({ updatedAt: 5, modes: [
      { mode: 'bus', stop: { name: 'A & B', distanceMeters: 90 }, rows: [
        { route: '14', destination: 'Daly City', color: '#005B95', departures: [{ time: 1, realtime: true }, { time: 2, realtime: false }] },
      ] },
      { mode: 'train', rows: [], error: 'Oops' },
    ] });
  };
  const { nearby, updatedAt } = await loadFromServer('https://poppy.example', { lat: 37.764812, lon: -122.421412 }, ['train', 'bus'], 1);
  assert.deepEqual(seen, ['https://poppy.example/nearby?lat=37.7648&lon=-122.4214&modes=train%2Cbus&stops=1']);
  assert.equal(updatedAt, 5);
  assert.equal(nearby[0].stop?.name, 'A & B');
  assert.deepEqual(nearby[0].departures.map((d) => [d.mode, d.route, d.destination, d.color, d.time, d.realtime]), [
    ['bus', '14', 'Daly City', '#005B95', 1, true],
    ['bus', '14', 'Daly City', '#005B95', 2, false],
  ]);
  assert.deepEqual(nearby[1], { mode: 'train', stop: undefined, departures: [], error: 'Oops' });

  globalThis.fetch = async () => new Response('{}', { status: 429 });
  await assert.rejects(loadFromServer('https://poppy.example', HERE, ['bus'], 1), /busy/);
});

test('addresses: labels are readable and duplicates are dropped', () => {
  const feature = (properties: any, coordinates: any = [-122.4197, 37.765]) => ({ geometry: { coordinates }, properties });
  const address = { housenumber: '2000', street: 'Mission Street', city: 'San Francisco', state: 'California', country: 'United States' };
  assert.deepEqual(parsePlaces({ features: [
    feature(address), feature(address),
    feature({ name: 'Berlin', city: 'Berlin', country: 'Germany' }, [13.4, 52.5]),
    feature({ name: 'Broken' }, []),
  ] }), [
    { lat: 37.765, lon: -122.4197, label: '2000 Mission Street, San Francisco, California, United States' },
    { lat: 52.5, lon: 13.4, label: 'Berlin, Germany' },
  ]);
  assert.deepEqual(parsePlaces({ features: [] }), []);
});

test('addresses: a failed search does not blame an API key', async () => {
  globalThis.fetch = async () => new Response('', { status: 403 });
  await assert.rejects(findPlaces('x'), /Address search is not working/);
});

test('nearby: several stops of one mode skip corners with the same lines, and look wider', async () => {
  const lines = (...ids: number[]) => ({ route_stops: ids.map((id) => ({ route: { id, route_type: 3 } })) });
  const near = [
    rawStop(1, 'A & B', 37.7648, -122.4214, lines(14, 49)),
    rawStop(2, 'A & C', 37.7668, -122.4214, lines(14)), // nothing new
    rawStop(3, 'A & D', 37.7688, -122.4214, lines(90)), // idle
  ];
  const far = [rawStop(4, 'A & E', 37.7708, -122.4214, lines(22)), rawStop(5, 'A & F', 37.7728, -122.4214, lines(33))];
  let searches = 0;
  const asked: string[] = [];
  globalThis.fetch = async (input) => {
    const url = new URL(String(input));
    const id = /stops\/(\d+)\//.exec(url.pathname)?.[1];
    if (id) {
      asked.push(id);
      return Response.json({ stops: [{ departures: id === '3' ? [] : [rawDeparture('a', 3)] }] });
    }
    searches++;
    assert.equal(url.searchParams.get('include_routes'), 'true');
    return Response.json({ stops: url.searchParams.get('radius') === '800' ? near : [...near, ...far] });
  };
  const load = createNearbyLoader({ apiKey: 'key' });
  const names = async (stops: number) => (await load(HERE, ['bus'], stops)).map((n) => n.stop?.name);
  assert.deepEqual(await names(3), ['A & B', 'A & E', 'A & F']);
  assert.ok(!asked.includes('2'));
  assert.equal(searches, 2);
  assert.deepEqual(await names(1), ['A & B']);
  assert.deepEqual(await names(2), ['A & B', 'A & E']);
  assert.equal(searches, 2); // remembered

  // Asking for one names the others without loading them.
  asked.length = 0;
  const [only] = await createNearbyLoader({ apiKey: 'key' })(HERE, ['bus'], 1);
  assert.equal(only.stop?.name, 'A & B');
  assert.deepEqual(only.others!.map((s) => s.name), ['A & D']); // not A & C, which adds nothing
  assert.deepEqual(asked, ['1']);
});

test('nearby: nearby stations are all shown, even on the same line', async () => {
  const line = { route_stops: [{ route: { id: 1, route_type: 1 } }] };
  globalThis.fetch = async (input) =>
    String(input).includes('/departures')
      ? Response.json({ stops: [{ departures: [rawDeparture('a', 1)] }] })
      : Response.json({ stops: [rawStop(1, 'A', 37.765, -122.42, line), rawStop(2, 'B', 37.775, -122.42, line)] });
  assert.equal((await createNearbyLoader({ apiKey: 'key' })(HERE, ['subway'], 2)).length, 2);
});

test('nearby: platforms that Transitland leaves out of a big station are asked for', async () => {
  const parent = { id: 90, stop_name: 'Powell', geometry: { coordinates: [-122.4214, 37.7648] } };
  const asked: string[] = [];
  let children: any[] = [{ id: 80, departures: [rawDeparture('muni', 0)] }];
  globalThis.fetch = async (input) => {
    const id = /stops\/(\d+)\//.exec(String(input))?.[1];
    if (!id) {
      return Response.json({ stops: [
        rawStop(91, 'Powell Street', 37.7648, -122.4214, { parent }),
        rawStop(92, 'Powell Street', 37.7648, -122.4214, { parent }),
        rawStop(3, 'Montgomery', 37.7748, -122.4214),
      ] });
    }
    asked.push(id);
    return Response.json({ stops: [id === '90' ? { children } : { departures: [rawDeparture(id, 1)] }] });
  };
  const load = async () => (await createNearbyLoader({ apiKey: 'key' })(HERE, ['subway']))[0];
  const all = await load();
  assert.equal(all.stop?.name, 'Powell');
  assert.equal(all.departures.length, 2);
  assert.deepEqual(asked, ['90', '91', '92']);

  // Only one direction is missing.
  asked.length = 0;
  children = [{ id: 91, departures: [rawDeparture('91', 1)] }];
  assert.equal((await load()).departures.length, 2);
  assert.deepEqual(asked, ['90', '92']);

  // Idle, not missing: no more requests for this station.
  asked.length = 0;
  children = [{ id: 91, departures: [] }, { id: 92, departures: [] }];
  assert.equal((await load()).stop?.name, 'Montgomery');
  assert.deepEqual(asked, ['90', '3']);
});

test('choice: selecting toggles, and one mode always stays', () => {
  const all = parseChoice(null);
  const bus = toggleSelected(all, 'bus');
  assert.deepEqual(bus, { selected: 'bus', hidden: [] });
  assert.deepEqual(toggleSelected(bus, 'bus'), all);
  assert.deepEqual(toggleHidden(bus, 'bus'), { hidden: ['bus'] }); // no longer selected
  assert.deepEqual(toggleHidden(bus, 'train'), { selected: 'bus', hidden: ['train'] });
  assert.deepEqual(availableModes(toggleHidden(all, 'train')), ['lightRail', 'subway', 'bus']);
  const last = { hidden: ['lightRail', 'subway', 'train'] as Mode[] };
  assert.equal(toggleHidden(last, 'bus'), last);
  assert.deepEqual(toggleHidden(last, 'train'), { hidden: ['lightRail', 'subway'] });
});

test('choice: bad or contradictory storage is ignored', () => {
  for (const bad of ['', 'x', 'null', '[]', '{"hidden":3}', '{"selected":"boat","hidden":["boat"]}',
    '{"hidden":["lightRail","subway","train","bus"]}']) {
    assert.deepEqual(parseChoice(bad), { hidden: [] }, bad);
  }
  assert.deepEqual(parseChoice('{"selected":"bus","hidden":["bus"]}'), { hidden: ['bus'] });
});

test('age: relative within the hour, then a time, then a date too', () => {
  const now = new Date(2026, 11, 27, 15, 0).getTime(); // local, as shown
  const at = (...date: [number, number, number, number, number]) =>
    describeTime(new Date(...date).getTime(), now, 'en-GB');
  assert.equal(describeTime(now + 5_000, now), 'just now'); // the server's clock may be ahead
  assert.equal(describeTime(now - 59_000, now), 'just now');
  assert.equal(at(2026, 11, 27, 14, 59), '1 minute ago');
  assert.equal(at(2026, 11, 27, 14, 1), '59 minutes ago');
  assert.equal(at(2026, 11, 27, 14, 0), '14:00');
  assert.match(at(2026, 11, 26, 23, 30), /^26 Dec\D+23:30$/);
  assert.match(at(2025, 11, 31, 23, 30), /^31 Dec 2025\D+23:30$/);
});
