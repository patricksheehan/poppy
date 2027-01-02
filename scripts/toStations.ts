import type { ListedMode, Station } from '../core/stations.ts';
import { modeOf } from '../core/transitland.ts';

// The feed calls Commute.org's shuttle buses trains.
const NOT_RAIL_AGENCIES = ['CM'];

/**
 * Muni stops that the feed has on a line but where hardly anything departs, so that they
 * would stand in for the next real one.
 */
const NOT_FOR_BOARDING = [
  '13318', // 17th St & Noe St, F
  '15418', // Balboa Park BART/Mezzanine Level, where trains end. San Jose & Geneva is beside it.
  '16269', // San Jose Ave & Niagara Ave, M
  '17869', // 47th Ave & Cutler Ave, L
];

/** Transitland's stops as stations, in an order that does not depend on theirs. */
export function toStations(rawStops: any[]): Station[] {
  const found = new Map<string, { name: string; lat: number; lon: number; lines: Map<ListedMode, { routes: Set<string>; platforms: Set<string> }> }>();
  for (const raw of rawStops) {
    const place = raw.parent ?? raw; // a station gives the departures of all its platforms
    const coordinates = place.geometry?.coordinates ?? raw.geometry?.coordinates;
    if (!place.stop_id || !coordinates || NOT_FOR_BOARDING.includes(place.stop_id)) continue;
    for (const { route } of raw.route_stops ?? []) {
      const mode = modeOf(route.route_type);
      if (!mode || mode === 'bus' || NOT_RAIL_AGENCIES.includes(route.agency?.agency_id)) continue;
      let station = found.get(place.stop_id);
      if (!station) {
        const [lon, lat] = coordinates;
        station = { name: place.stop_name ?? raw.stop_name ?? '', lat, lon, lines: new Map() };
        found.set(place.stop_id, station);
      }
      const line = station.lines.get(mode) ?? { routes: new Set(), platforms: new Set() };
      station.lines.set(mode, line);
      line.routes.add(route.route_id);
      if (raw.parent) line.platforms.add(raw.stop_id);
    }
  }
  return [...found]
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .map(([id, { name, lat, lon, lines }]) => [
      id, name, lat, lon,
      Object.fromEntries(
        [...lines]
          .sort(([a], [b]) => (a < b ? -1 : 1))
          .map(([mode, { routes, platforms }]) => [mode, [[...routes].sort(), [...platforms].sort()]]),
      ),
    ]);
}

/** Why `next` should not replace `old`: a broken feed could otherwise remove an operator. */
export function problemWith(next: Station[], old: Station[]): string | undefined {
  for (const agency of ['BA', 'SF', 'CT', 'SC', 'SB', 'GF']) { // BART, Muni, Caltrain, VTA, and the two big ferry agencies
    const count = (list: Station[]) =>
      list.filter(([, , , , lines]) => Object.values(lines).some(([routes]) => routes.some((id) => id.startsWith(`${agency}:`)))).length;
    const [now, before] = [count(next), count(old)];
    if (now === 0 || now < before * 0.8) return `${agency} has ${now} stations, and had ${before}`;
  }
  return undefined;
}
