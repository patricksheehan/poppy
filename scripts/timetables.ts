// Writes the timetable of every stop in the Bay Area, for the server to answer from without
// asking anyone. From 511's GTFS file, unzipped. .github/workflows/server.yml runs this daily.
//   node scripts/timetables.ts <folder with stop_times.txt etc.> worker/timetables
import { createReadStream, mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { BAY_AREA_FEED, riderName } from '../core/stopNames.ts';
import { modeOf } from '../core/transitland.ts';
import { type BusStops, fileOf, FILES, type Place, type StopTable, type TimetableFile } from '../worker/timetable.ts';

const DAYS = 10; // so that a few failures to update this do not matter
const [from, to] = process.argv.slice(2);
if (!from || !to) throw new Error('Name the two folders. See the top of this file.');

/** Each row by its column names. Fields may be quoted, but never contain a line break here. */
async function* rows(name: string): AsyncGenerator<(column: string) => string> {
  const lines = createInterface({ input: createReadStream(join(from, name), 'utf8'), crlfDelay: Infinity });
  let columns: Map<string, number> | undefined;
  for await (const line of lines) {
    if (!line) continue;
    const cells = line.includes('"')
      ? [...line.matchAll(/(?:^|,)(?:"((?:[^"]|"")*)"|([^,]*))/g)].map((m) => m[1]?.replaceAll('""', '"') ?? m[2])
      : line.split(',');
    if (!columns) {
      columns = new Map(cells.map((c, i) => [c.replace(/^\uFEFF/, '').trim(), i]));
      continue;
    }
    const index = columns;
    yield (column) => cells[index.get(column) ?? -1] ?? '';
  }
}

/** Yesterday first, whose last trips run after midnight. */
const dates = Array.from({ length: DAYS + 1 }, (_, i) => {
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Los_Angeles' }).format(new Date());
  return new Date(Date.parse(`${today}T12:00:00Z`) + (i - 1) * 86_400_000).toISOString().slice(0, 10);
});

/** GTFS counts times from 12 hours before noon, which is midnight unless the clocks change. */
function startOf(date: string): number {
  const noon = Date.parse(`${date}T12:00:00Z`);
  const hour = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Los_Angeles', hour: 'numeric', hourCycle: 'h23' });
  return noon + (12 - Number(hour.format(noon))) * 3_600_000 - 12 * 3_600_000;
}

const daysOf = new Map<string, Set<number>>();
const WEEK = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
const compact = dates.map((d) => d.replaceAll('-', ''));
for await (const get of rows('calendar.txt')) {
  const days = compact.flatMap((date, i) =>
    get(WEEK[new Date(dates[i]).getUTCDay()]) === '1' && get('start_date') <= date && date <= get('end_date') ? [i] : []);
  daysOf.set(get('service_id'), new Set(days));
}
for await (const get of rows('calendar_dates.txt')) {
  const day = compact.indexOf(get('date'));
  if (day < 0) continue;
  const days = daysOf.get(get('service_id')) ?? new Set();
  daysOf.set(get('service_id'), days);
  if (get('exception_type') === '1') days.add(day);
  else days.delete(day);
}

const routes = new Map<string, [type: number, name: string, longName: string, color: string]>();
for await (const get of rows('routes.txt')) {
  routes.set(get('route_id'), [Number(get('route_type')), get('route_short_name'), get('route_long_name'), get('route_color').trim()]);
}
const trips = new Map<string, { route: string; service: string; headsign: string; direction: string }>();
for await (const get of rows('trips.txt')) {
  if (!daysOf.get(get('service_id'))?.size) continue;
  trips.set(get('trip_id'), {
    route: get('route_id'), service: get('service_id'), headsign: get('trip_headsign'), direction: get('direction_id'),
  });
}

const tables = new Map<string, { table: StopTable; lines: Map<string, number>; services: Map<string, number> }>();
const parents = new Map<string, string>();
const places = new Map<string, Place>();
for await (const get of rows('stops.txt')) {
  if (!['', '0', '1'].includes(get('location_type'))) continue; // entrances and such
  tables.set(get('stop_id'), { table: { lines: [], services: [], trips: [] }, lines: new Map(), services: new Map() });
  places.set(get('stop_id'), [get('stop_name'), Number(Number(get('stop_lat')).toFixed(5)), Number(Number(get('stop_lon')).toFixed(5))]);
  if (get('parent_station')) parents.set(get('stop_id'), get('parent_station'));
}

interface Call { stop: string; seconds: number; sequence: number; headsign: string; boards: boolean }
const toSeconds = (time: string) => {
  const [h, m, s] = time.split(':').map(Number);
  return time ? h * 3600 + m * 60 + s : NaN;
};
let departures = 0;

/** All of one trip's stops. */
function add(id: string, calls: Call[]): void {
  const trip = trips.get(id);
  const route = trip && routes.get(trip.route);
  if (!route) return;
  calls.sort((a, b) => a.sequence - b.sequence);
  calls.forEach((call, i) => {
    if (!Number.isNaN(call.seconds)) return;
    // A few small agencies only time some stops. Spread the others evenly between those.
    const before = calls[i - 1]; // filled in already
    const next = calls.findIndex((c, k) => k > i && !Number.isNaN(c.seconds));
    if (before && next > 0) call.seconds = Math.round(before.seconds + (calls[next].seconds - before.seconds) / (next - i + 1));
  });
  // The feed seldom says where a ferry goes. On a round trip its route's name has to do.
  const placeOf = (stop: string) => parents.get(stop) ?? stop;
  const last = placeOf(calls.at(-1)!.stop);
  const end = modeOf(route[0]) === 'ferry' ? riderName(places.get(last)?.[0] ?? '', BAY_AREA_FEED) : '';
  for (const call of calls.slice(0, -1)) { // nobody boards at the last
    const stop = tables.get(call.stop);
    if (!stop || !call.boards || Number.isNaN(call.seconds)) continue;
    const index = <T>(known: Map<string, number>, list: T[], key: string, make: () => T) => {
      let at = known.get(key);
      if (at === undefined) known.set(key, at = list.push(make()) - 1);
      return at;
    };
    const headsign = call.headsign || trip.headsign || (placeOf(call.stop) === last ? '' : end);
    const line = index(stop.lines, stop.table.lines, `${trip.route}|${headsign}|${trip.direction}`, () => [...route, headsign, trip.direction, trip.route]);
    const service = index(stop.services, stop.table.services, trip.service, () => [...daysOf.get(trip.service)!].sort((a, b) => a - b));
    stop.table.trips.push([id, call.seconds, line, service, call.sequence]);
    departures++;
  }
}

let current = '';
let calls: Call[] = [];
for await (const get of rows('stop_times.txt')) { // each trip's rows are together
  const id = get('trip_id');
  if (id !== current) {
    if (calls.length > 0) add(current, calls);
    calls = [];
    current = id;
  }
  if (!trips.has(id)) continue;
  calls.push({
    stop: get('stop_id'), seconds: toSeconds(get('departure_time') || get('arrival_time')),
    sequence: Number(get('stop_sequence')), headsign: get('stop_headsign'), boards: get('pickup_type') !== '1',
  });
}
if (calls.length > 0) add(current, calls);

const files = Array.from({ length: FILES }, (): TimetableFile => ({ days: dates.map(startOf), stops: {} }));
for (const [id, { table }] of tables) files[fileOf(id)].stops[id] = table;
for (const [id, parent] of parents) {
  const station = files[fileOf(parent)].stops[parent];
  const own = tables.get(id);
  if (station && own) (station.children ??= {})[id] = own.table;
}
const bus: BusStops = { stops: [], stations: {} };
for (const [id, { table }] of tables) {
  const lines = new Set(table.lines.filter(([type]) => modeOf(type) === 'bus').map((line) => line[6]));
  if (lines.size === 0) continue;
  const station = parents.get(id);
  if (station) bus.stations[station] = places.get(station)!;
  bus.stops.push([id, ...places.get(id)!, [...lines], station]);
}
// A broken file could otherwise replace a good one, and the server would show no departures.
for (const agency of ['SF:', 'BA:', 'AC:', 'CT:']) { // Muni, BART, AC Transit, Caltrain
  if (![...trips.keys()].some((id) => id.startsWith(agency))) throw new Error(`No trips of ${agency}`);
}
if (departures < 500_000) throw new Error(`Only ${departures} departures`);

mkdirSync(to, { recursive: true });
for (const name of readdirSync(to)) if (name.endsWith('.json')) rmSync(join(to, name));
let size = 0;
files.forEach((file, i) => {
  const text = JSON.stringify(file);
  size += text.length;
  writeFileSync(join(to, `${i}.json`), text);
});
writeFileSync(join(to, 'bus.json'), JSON.stringify(bus));
console.log(`${tables.size} stops, ${bus.stops.length} of them for buses, ${departures} departures, ${Math.round(size / 1e6)} MB in ${FILES} files, from ${dates[0]} to ${dates.at(-1)}`);
