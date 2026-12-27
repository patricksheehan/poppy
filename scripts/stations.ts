// Writes core/stationList.ts, the rail stations that Poppy knows without asking.
// .github/workflows/stations.yml runs this weekly. By hand:
//   TRANSITLAND_API_KEY=... node scripts/stations.ts
import { writeFileSync } from 'node:fs';
import { getJson } from '../core/http.ts';
import { STATIONS } from '../core/stationList.ts';
import { BAY_AREA_FEED } from '../core/stopNames.ts';
import { ROUTE_TYPES } from '../core/transitland.ts';
import { problemWith, toStations } from './toStations.ts';

const PAGE = 1000;
const types = [...ROUTE_TYPES.lightRail, ...ROUTE_TYPES.subway, ...ROUTE_TYPES.train].join();

const raw: any[] = [];
while (true) {
  const url = new URL('https://transit.land/api/v2/rest/stops');
  url.searchParams.set('feed_onestop_id', BAY_AREA_FEED);
  url.searchParams.set('served_by_route_types', types);
  url.searchParams.set('include_routes', 'true');
  url.searchParams.set('limit', String(PAGE));
  if (raw.length > 0) url.searchParams.set('after', String(raw.at(-1).id));
  const { stops } = await getJson(url, { apikey: process.env.TRANSITLAND_API_KEY ?? '' });
  raw.push(...stops);
  if (stops.length < PAGE) break;
  if (raw.length >= 5 * PAGE) throw new Error('Far more stops than expected');
}

const stations = toStations(raw);
const problem = problemWith(stations, STATIONS);
if (problem && !process.argv.includes('--force')) {
  throw new Error(`${problem}. If that is right, run this again with --force.`);
}
writeFileSync(
  new URL('../core/stationList.ts', import.meta.url),
  `// Made by scripts/stations.ts. Do not edit.
import type { Station } from './stations.ts';

export const STATIONS: Station[] = [
${stations.map((s) => `  ${JSON.stringify(s)},`).join('\n')}
];
`,
);
console.log(`${stations.length} stations, ${STATIONS.length} before`);
