// Writes worker/subwayList.ts, the subway stations in and around New York that the server knows
// without asking. .github/workflows/stations.yml runs this weekly. By hand:
//   TRANSITLAND_API_KEY=... node scripts/subway.ts
import { writeFileSync } from 'node:fs';
import { askTransitland, ROUTE_TYPES } from '../core/transitland.ts';
import { SUBWAY_FEED } from '../worker/subway.ts';
import { SUBWAY_STATIONS, type SubwayStation } from '../worker/subwayList.ts';

/** Every feed with subway stations there. The Staten Island Railway, in the first, counts as a train. */
const FEEDS = [SUBWAY_FEED, 'f-dr5r-path~nj~us', 'f-newark~airtrain~nj'];
const PAGE = 500;
const access = { apiKey: process.env.TRANSITLAND_API_KEY ?? '' };

const raw: any[] = [];
for (const feed of FEEDS) {
  let after: string | undefined;
  do {
    const { stops } = await askTransitland('/stops', {
      feed_onestop_id: feed,
      served_by_route_types: [...ROUTE_TYPES.subway, 2].join(),
      include_routes: 'true',
      limit: String(PAGE),
      ...(after && { after }),
    }, access);
    raw.push(...stops);
    after = stops.length < PAGE ? undefined : String(stops.at(-1).id);
  } while (after);
}

const stations = new Map<string, SubwayStation>();
for (const stop of raw) {
  const feed = stop.feed_version.feed.onestop_id;
  const place = stop.parent ?? stop;
  const id = `${feed}:${place.stop_id}`;
  const [lon, lat]: number[] = place.geometry.coordinates.map((n: number) => Number(n.toFixed(5)));
  const station: SubwayStation = stations.get(id) ?? [id, place.stop_name, lat, lon, []];
  stations.set(id, station);
  for (const { route } of stop.route_stops) {
    if (!station[4].includes(route.route_id)) station[4].push(route.route_id);
  }
}
// The stops' answer does not have their colors.
const { routes } = await askTransitland('/routes', { feed_onestop_id: SUBWAY_FEED, limit: '100' }, access);
const lines = routes.map((r: any) => [r.route_id, [r.route_short_name, r.route_color ?? '', r.route_type]]);

const sorted = [...stations.values()].sort(([a], [b]) => (a < b ? -1 : 1));
for (const station of sorted) station[4].sort();
// A broken feed could otherwise remove them.
const count = (list: SubwayStation[], feed: string) => list.filter(([id]) => id.startsWith(`${feed}:`)).length;
for (const feed of FEEDS) {
  const [now, before] = [count(sorted, feed), count(SUBWAY_STATIONS, feed)];
  if (now < before * 0.8 && !process.argv.includes('--force')) {
    throw new Error(`${feed} has ${now} stations, and had ${before}. If that is right, run this again with --force.`);
  }
}
writeFileSync(
  new URL('../worker/subwayList.ts', import.meta.url),
  `// Made by scripts/subway.ts. Do not edit.

/** "<Transitland's feed>:<GTFS stop_id>", name, latitude, longitude, and its GTFS route_ids. */
export type SubwayStation = [id: string, name: string, lat: number, lon: number, lines: string[]];

export const SUBWAY_STATIONS: SubwayStation[] = [
${sorted.map((s) => `  ${JSON.stringify(s)},`).join('\n')}
];

/** The New York City Subway's lines, by GTFS route_id. */
export const LINES: Record<string, [name: string, color: string, type: number]> = {
${lines.sort(([a]: any, [b]: any) => (a < b ? -1 : 1)).map(([id, line]: any) => `  ${JSON.stringify(id)}: ${JSON.stringify(line)},`).join('\n')}
};
`,
);
console.log(`${sorted.length} stations, ${SUBWAY_STATIONS.length} before`);
