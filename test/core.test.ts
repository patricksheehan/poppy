import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { describeTime } from '../core/age.ts';
import { parseBartDepartures } from '../core/bart.ts';
import { availableModes, parseChoice, stepSelected, toggleHidden, toggleSelected, toggleTimetable } from '../core/choice.ts';
import { chooseTimes, minutesUntil, toRows } from '../core/departures.ts';
import { fetch511Departures } from '../core/fiveEleven.ts';
import { findPlaces, parsePlaces } from '../core/geocode.ts';
import { createNearbyLoader } from '../core/nearby.ts';
import { settle } from '../core/moved.ts';
import { loadFromServer } from '../core/server.ts';
import { USABLE_MS, whatToShow, type ModeResult } from '../core/shown.ts';
import { STATIONS } from '../core/stationList.ts';
import { isEncodedStationId } from '../core/stations.ts';
import { findKnownStops, groupStops, placeKey } from '../core/stops.ts';
import { modeOf, parseTransitlandDepartures } from '../core/transitland.ts';
import type { Departure, Mode } from '../core/types.ts';
import { problemWith, toStations } from '../scripts/toStations.ts';

const NOW = Date.parse('2026-12-27T20:00:00Z');
const HERE = { lat: 37.7648, lon: -122.4214 };
/** Where the app has no list of stations. */
const AWAY = { lat: 40.7648, lon: -73.9914 };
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

test('route types map to the modes', () => {
  assert.deepEqual([0, 1, 2, 3, 5, 11, 401, 700, 900].map(modeOf),
    ['lightRail', 'subway', 'train', 'bus', 'lightRail', 'bus', 'subway', 'bus', 'lightRail']);
  assert.equal(modeOf(4), 'ferry');
  assert.equal(modeOf(6), undefined); // gondola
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
          rawDeparture('d', 6), // gondola
          rawDeparture('e', 3),
        ] },
      ],
    }],
  }, '90');
  assert.equal(result.length, 2);
  assert.deepEqual(result.map((d) => [minutesUntil(d.time, NOW), d.realtime]), [[12, true], [10, false]]);
  assert.equal(result[0].color, '#005B95');
  assert.deepEqual(result.map((d) => d.scheduled), [Date.parse('2026-12-27T20:10:00Z'), undefined]);
});

test('ferries of agencies without live times show their timetable, and no others do', () => {
  const ferry = (trip: string, route_id: string, type = 4) =>
    rawDeparture(trip, type, { trip: { trip_headsign: '', route: { route_id, route_type: type, route_long_name: route_id } } });
  const all = parseTransitlandDepartures({ stops: [{ departures: [
    ferry('a', 'GF:SSSF'), ferry('b', 'TF:TISF'), ferry('c', 'AF:Tib-AIF'), ferry('d', 'SB:OA'), ferry('e', 'GF:130', 3),
  ] }] }, '1');
  assert.deepEqual(chooseTimes(all).map((d) => [d.destination, d.realtime]),
    [['GF:SSSF', false], ['TF:TISF', false], ['AF:Tib-AIF', false]]);
  assert.equal(chooseTimes(all, true).length, 5);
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

test('times are live only, or scheduled only', () => {
  const base = { mode: 'bus', route: '14', destination: 'X', direction: '', stopId: '1' } as const;
  const all: Departure[] = [
    { ...base, time: 12, realtime: true, scheduled: 10 },
    { ...base, time: 20, realtime: false },
    { ...base, time: 30, realtime: true }, // not in the timetable
  ];
  assert.deepEqual(chooseTimes(all).map((d) => d.time), [12, 30]);
  assert.deepEqual(chooseTimes(all, true).map((d) => [d.time, d.realtime]), [[10, false], [20, false]]);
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
    return Response.json({ stops: [rawStop(types.includes('3') ? 1 : 2, 'A & B', 40.765, -73.99)] });
  };
  const load = createNearbyLoader({ apiKey: 'key' });
  const results = await load(AWAY);
  assert.deepEqual(results.map((r) => r.mode), ['lightRail', 'subway', 'train', 'bus']); // as shown
  const [lightRail, subway, , bus] = results;
  assert.equal(bus.departures.length, 1);
  assert.match(lightRail.error!, /500/);
  assert.equal(subway.departures[0].mode, 'subway');
  assert.equal(searches, 5); // a second, wider one for trains
  await load(AWAY);
  assert.equal(searches, 8); // only the modes without stops search again
});

test('nearby: a stop without departures is shown, and no other is asked for instead', async () => {
  let asked = 0;
  globalThis.fetch = async (input) => {
    const url = new URL(String(input));
    if (url.pathname.endsWith('/departures')) {
      asked++;
      return Response.json({ stops: [{ departures: url.pathname.includes('/1/') ? [] : [rawDeparture('a', 3)] }] });
    }
    return Response.json({ stops: [rawStop(1, 'A & B', 40.7648, -73.9914), rawStop(2, 'A & C', 40.7655, -73.9914)] });
  };
  const load = createNearbyLoader({ apiKey: 'key' });
  const [nearest] = await load(AWAY, ['bus']);
  assert.equal(nearest.stop?.name, 'A & B');
  assert.equal(nearest.departures.length, 0);
  assert.equal(asked, 1);
  assert.deepEqual((await load(AWAY, ['bus'], 2)).map((n) => n.departures.length), [0, 1]);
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

test('a street stop above a station of other lines is apart from it', () => {
  const names = (lat: number, lon: number) => findKnownStops({ lat, lon }, 'lightRail', 4)!.map((g) => g.name);
  const front = names(37.7995, -122.3998); // 945 Front St, nearer to the F's stop than to the station
  assert.ok(front.includes('Embarcadero Station'));
  assert.ok(!front.includes('Market St & Main St')); // the F has a nearer stop
  assert.deepEqual(names(37.79298, -122.39663).slice(0, 2), ['Market St & Main St', 'Embarcadero Station']);
  const castro = names(37.7625, -122.4352); // the feed does not mark this one as a station
  assert.ok(castro.includes('Castro Station') && castro.includes('17th St & Castro St'));
});

test('a group with a station in it has the name of the station', () => {
  const parent = { id: 90, stop_name: 'Big Station', geometry: { coordinates: [-122.4214, 37.76487] } };
  const [group] = groupStops([
    rawStop(1, 'Street Stop', 37.7648, -122.4214),
    rawStop(91, 'Platform 1', 37.76487, -122.4214, { parent }),
  ], HERE, 'bus');
  assert.equal(group.name, 'Big Station');
  assert.deepEqual(group.stopIds, ['1', '90']);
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
  assert.deepEqual(await names(3), ['A & B', 'A & D', 'A & E']);
  assert.ok(!asked.includes('2'));
  assert.equal(searches, 2);
  assert.deepEqual(await names(1), ['A & B']);
  assert.deepEqual(await names(2), ['A & B', 'A & D']);
  assert.equal(searches, 2); // remembered

  // Asking for one loads no others.
  asked.length = 0;
  const [only] = await createNearbyLoader({ apiKey: 'key' })(HERE, ['bus'], 1);
  assert.equal(only.stop?.name, 'A & B');
  assert.deepEqual(asked, ['1']);
});

test('nearby: nearby stations are all shown, even on the same line', async () => {
  const line = { route_stops: [{ route: { id: 1, route_type: 1 } }] };
  globalThis.fetch = async (input) =>
    String(input).includes('/departures')
      ? Response.json({ stops: [{ departures: [rawDeparture('a', 1)] }] })
      : Response.json({ stops: [rawStop(1, 'A', 37.765, -122.42, line), rawStop(2, 'B', 37.775, -122.42, line)] });
  assert.equal((await createNearbyLoader({ apiKey: 'key' })(AWAY, ['subway'], 2)).length, 2);
});

test('nearby: platforms that Transitland leaves out of a big station are asked for', async () => {
  const parent = { id: 90, stop_name: 'Powell', geometry: { coordinates: [-73.9914, 40.7648] } };
  const asked: string[] = [];
  let children: any[] = [{ id: 80, departures: [rawDeparture('muni', 0)] }];
  globalThis.fetch = async (input) => {
    const id = /stops\/(\d+)\//.exec(String(input))?.[1];
    if (!id) {
      return Response.json({ stops: [
        rawStop(91, 'Powell Street', 40.7648, -73.9914, { parent }),
        rawStop(92, 'Powell Street', 40.7648, -73.9914, { parent }),
        rawStop(3, 'Montgomery', 40.7748, -73.9914),
      ] });
    }
    asked.push(id);
    return Response.json({ stops: [id === '90' ? { children } : { departures: [rawDeparture(id, 1)] }] });
  };
  const load = async () => (await createNearbyLoader({ apiKey: 'key' })(AWAY, ['subway']))[0];
  const all = await load();
  assert.equal(all.stop?.name, 'Powell Station');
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
  assert.equal((await load()).stop?.name, 'Powell Station');
  assert.deepEqual(asked, ['90']);
});

test('nearby: platforms known to be left out are asked for at once, without the station', async () => {
  const asked: string[] = [];
  let whole = false;
  globalThis.fetch = async (input) => {
    const id = decodeURIComponent(/stops\/([^/]+)\//.exec(String(input))![1]).replace(`${RG}:`, '');
    asked.push(id);
    const child = (stop_id: string, type: number) => ({ id: stop_id, stop_id, departures: [rawDeparture(stop_id, type)] });
    const muni = [child('15417', 0), child('16995', 0)];
    const bart = [child('901301', 1), child('901302', 1)];
    return Response.json({ stops: id === 'mtc:powell'
      ? [{ children: whole ? [...muni, ...bart] : muni }]
      : [bart.find((c) => c.stop_id === id) ?? { departures: [] }] }); // or a stop next to it
  };
  const leftOut = new Map<string, string[]>();
  const ask = async (...modes: Mode[]) => {
    asked.length = 0;
    const found = await createNearbyLoader({ apiKey: 'key' }, undefined, leftOut)({ lat: 37.78459, lon: -122.40737 }, modes);
    assert.ok(found.every((n) => n.stop?.name === 'Powell Station' && n.departures.length === 2));
    return asked.filter((id) => id === 'mtc:powell' || id.startsWith('9013')).sort();
  };
  assert.deepEqual(await ask('subway'), ['901301', '901302', 'mtc:powell']);
  assert.deepEqual(await ask('subway'), ['901301', '901302']);
  assert.deepEqual(await ask('lightRail'), ['mtc:powell']);
  assert.deepEqual(await ask('subway'), ['901301', '901302']); // Muni's answer did not undo it
  whole = true;
  await ask('lightRail');
  assert.equal(leftOut.size, 0); // the station's answer has everything again
  assert.deepEqual(await ask('subway'), ['mtc:powell']);
});

test('nearby: that goes for listed stations too', async () => {
  const asked: string[] = [];
  globalThis.fetch = async (input) => {
    const id = decodeURIComponent(/stops\/([^/]+)\//.exec(String(input))![1]).replace(`${RG}:`, '');
    asked.push(id);
    const children = [{ id: 80, stop_id: 'other', departures: [] }];
    return Response.json({ stops: [id === 'mtc:powell' ? { children } : { departures: [rawDeparture(id, 1)] }] });
  };
  const [powell] = await createNearbyLoader({ apiKey: 'key' })({ lat: 37.78459, lon: -122.40737 }, ['subway']);
  const [, platforms] = STATIONS.find(([id]) => id === 'mtc:powell')![4].subway!;
  assert.ok(platforms.length > 0);
  assert.equal(powell.departures.length, platforms.length);
  assert.deepEqual(asked, ['mtc:powell', ...platforms]);
  assert.ok(platforms.every((id) => isEncodedStationId(encodeURIComponent(`${RG}:${id}`))));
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

test('choice: swiping goes around all modes and each one that is not hidden', () => {
  const all = parseChoice('{"hidden":["subway"],"timetable":true}');
  const seen = [];
  let last = all;
  for (let i = 0; i < 4; i++) {
    const next = stepSelected(last, 1);
    assert.deepEqual(stepSelected(next, -1), last); // and back
    seen.push(next.selected);
    last = next;
  }
  assert.deepEqual(seen, ['lightRail', 'train', 'bus', undefined]);
  assert.deepEqual(last, all);
});

test('choice: scheduled times stay on whatever else changes', () => {
  const on = toggleTimetable(parseChoice(null));
  assert.deepEqual(on, { hidden: [], timetable: true });
  assert.deepEqual(parseChoice(JSON.stringify(on)), on);
  assert.deepEqual(toggleSelected(toggleSelected(on, 'bus'), 'bus'), on);
  assert.deepEqual(toggleHidden(toggleHidden(on, 'bus'), 'bus'), on);
  assert.deepEqual(toggleTimetable(on), { hidden: [] });
  assert.deepEqual(parseChoice('{"timetable":"yes"}'), { hidden: [] });
});

test('choice: bad or contradictory storage is ignored', () => {
  for (const bad of ['', 'x', 'null', '[]', '{"hidden":3}', '{"selected":"boat","hidden":["boat"]}',
    '{"hidden":["lightRail","subway","train","bus"]}', '{"selected":"ferry"}', '{"ferry":"yes"}']) {
    assert.deepEqual(parseChoice(bad), { hidden: [] }, bad);
  }
  assert.deepEqual(parseChoice('{"selected":"bus","hidden":["bus"]}'), { hidden: ['bus'] });
});

test('choice: ferries are off until they are switched on', () => {
  const before = parseChoice('{"hidden":["bus"]}'); // as stored before there were ferries
  assert.deepEqual(availableModes(before), ['lightRail', 'subway', 'train']);
  const on = toggleHidden(before, 'ferry');
  assert.deepEqual(on, { hidden: ['bus'], ferry: true });
  assert.deepEqual(parseChoice(JSON.stringify(on)), on);
  assert.deepEqual(availableModes(on), ['lightRail', 'subway', 'train', 'ferry']);
  assert.equal(stepSelected(on, -1).selected, 'ferry');
  assert.deepEqual(toggleHidden(toggleSelected(on, 'ferry'), 'ferry'), before); // no longer selected
  const only = parseChoice('{"hidden":["lightRail","subway","train","bus"],"ferry":true}');
  assert.deepEqual(availableModes(only), ['ferry']);
  assert.equal(toggleHidden(only, 'ferry'), only); // the last one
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

test('station list: the nearest are known without asking', () => {
  const nearest = (lat: number, lon: number, mode: Mode, wanted = 1) =>
    findKnownStops({ lat, lon }, mode, wanted)?.slice(0, wanted).map((g) => g.name);
  assert.deepEqual(nearest(37.765, -122.4197, 'subway'), ['16th Street / Mission']);
  assert.deepEqual(nearest(37.765, -122.4197, 'subway', 2), ['16th Street / Mission', '24th Street / Mission']);
  assert.deepEqual(nearest(37.7765, -122.3945, 'train'), ['Caltrain 4th & King']);
  assert.deepEqual(nearest(37.4433, -122.1651, 'train'), ['Palo Alto Station']);
  assert.deepEqual(nearest(37.7693, -122.4335, 'lightRail'), ['Duboce Ave & Noe St']); // the N
  assert.deepEqual(nearest(37.4433, -122.1651, 'lightRail'), []); // surely none
  assert.equal(nearest(37.765, -122.4197, 'bus'), undefined);
  assert.equal(findKnownStops(AWAY, 'subway'), undefined);
  // The server sends them without encoding.
  assert.ok(STATIONS.every(([id, , , , lines]) =>
    [id, ...Object.values(lines).flatMap(([, platforms]) => platforms)].every((s) => /^[\w:&.-]+$/.test(s))));
  assert.ok(STATIONS.every(([, name, lat, lon]) => name && lat > 36 && lat < 40 && lon < -120 && lon > -124));
});

test('station list: ferries of every agency at one terminal are together', () => {
  const names = (lat: number, lon: number) => findKnownStops({ lat, lon }, 'ferry')!.map((g) => [g.name, g.stopIds.length]);
  assert.deepEqual(names(37.806, -122.41)[0], ['San Francisco Ferry Terminal', 2]); // Treasure Island's gate is nearer
  assert.deepEqual(names(37.873, -122.456)[0], ['Tiburon Ferry Terminal', 2]);
  assert.deepEqual(names(37.8683, -122.435)[0], ['Angel Island', 2]);
});

test('nearby: listed stations need no search, unless one is gone', async () => {
  let gone = false;
  const asked: string[] = [];
  globalThis.fetch = async (input) => {
    const url = new URL(String(input));
    asked.push(url.pathname.replace('/api/v2/rest', ''));
    if (url.pathname.endsWith('/stops')) return Response.json({ stops: [rawStop(1, 'New Station', 37.765, -122.42)] });
    if (gone && url.pathname.includes('bay')) return Response.json({ stops: [] });
    return Response.json({ stops: [{ departures: [rawDeparture('a', 1)] }] });
  };
  const load = createNearbyLoader({ apiKey: 'key' });
  assert.equal((await load(HERE, ['subway']))[0].stop?.name, '16th Street / Mission');
  assert.equal(asked.length, 1);
  assert.ok(isEncodedStationId(asked[0].split('/')[2])); // so that the server allows it
  gone = true; // also after it was remembered
  assert.equal((await load(HERE, ['subway']))[0].stop?.name, 'New Station');
  assert.equal((await createNearbyLoader({ apiKey: 'key' })(HERE, ['subway']))[0].stop?.name, 'New Station');
});

test('station list: made from platforms, without buses that are called trains', () => {
  const route = (id: string, type: number, agency = 'CT') => ({ route: { route_id: id, route_type: type, agency: { agency_id: agency } } });
  const parent = { stop_id: 'mtc:x', stop_name: 'X', geometry: { coordinates: [-122, 37] } };
  const raw = [
    { stop_id: '2', stop_name: 'X South', parent, route_stops: [route('CT:B', 2), route('BA:Red', 1, 'BA')] },
    { stop_id: '1', stop_name: 'X North', parent, route_stops: [route('CT:A', 2), route('SM:9', 3, 'SM')] },
    { stop_id: '3', stop_name: 'Y', geometry: { coordinates: [-122, 37] }, route_stops: [route('CM:1', 2, 'CM')] },
  ];
  const expected = [['mtc:x', 'X', 37, -122, { subway: [['BA:Red'], ['2']], train: [['CT:A', 'CT:B'], ['1', '2']] }]];
  assert.deepEqual(toStations(raw), expected);
  assert.deepEqual(toStations([...raw].reverse()), expected); // so that it changes only when they do
});

test('station list: Balboa Park is where trains can be boarded', () => {
  assert.deepEqual(findKnownStops({ lat: 37.7213, lon: -122.4473 }, 'lightRail', 2)![0].routeIds, ['SF:J', 'SF:K', 'SF:M']);
  const stop = { stop_id: '15418', stop_name: 'Mezzanine', geometry: { coordinates: [-122.447, 37.722] }, route_stops: [{ route: { route_id: 'SF:M', route_type: 0 } }] };
  assert.deepEqual(toStations([stop]), []);
});

test('station list: a new one that lacks an operator is refused', () => {
  assert.equal(problemWith(STATIONS, STATIONS), undefined);
  assert.match(problemWith(STATIONS.filter(([, , , , lines]) => !lines.subway), STATIONS)!, /^BA has/);
});

test('the same position is used until the device has moved 100 meters', () => {
  const north = (meters: number, accuracy?: number) => ({ lat: HERE.lat + meters / 111_195, lon: HERE.lon, accuracy });
  assert.equal(settle(HERE, north(90)), HERE);
  assert.equal(settle(HERE, north(3_000, 5_000)), HERE); // an approximate location
  assert.deepEqual(settle(HERE, north(110, 100)), { lat: north(110).lat, lon: HERE.lon });
  // From the stop at Duboce and Noe to Church Station.
  const church = { lat: 37.76733, lon: -122.42932 };
  assert.deepEqual(settle({ lat: 37.76936, lon: -122.43356 }, { ...church, accuracy: 100 }), church);
  assert.deepEqual(settle(undefined, { ...HERE, accuracy: 9_000 }), HERE);
});

test('what to show: stations at first, then times, and never old times', () => {
  const departure = { mode: 'subway', route: '', destination: 'X', direction: '', stopId: '1', time: NOW, realtime: true } as Departure;
  const stop = findKnownStops(HERE, 'subway')![0];
  const result: ModeResult = { mode: 'subway', stopsEach: 1, updatedAt: NOW, nearby: [{ mode: 'subway', stop, departures: [departure] }] };
  const show = (results: ModeResult[], modes: Mode[], stopsEach = 1, now = NOW) => whatToShow(results, HERE, modes, stopsEach, now);

  const first = show([], ['subway', 'bus']);
  assert.deepEqual(first.nearby.map((n) => [n.stop?.name, n.pending]), [['16th Street / Mission', true]]);
  assert.deepEqual([first.complete, first.updatedAt], [false, undefined]);

  const rail = show([result], ['subway', 'bus']);
  assert.deepEqual([rail.nearby[0].departures.length, rail.complete, rail.updatedAt], [1, false, NOW]);
  assert.equal(show([result], ['subway']).complete, true);
  assert.equal(show([result], ['subway'], 4).complete, false);

  const old = show([result], ['subway'], 1, NOW + USABLE_MS);
  assert.deepEqual([old.nearby[0].stop?.name, old.nearby[0].departures.length, old.nearby[0].pending], [stop.name, 0, true]);
  assert.equal(old.updatedAt, undefined);
});
