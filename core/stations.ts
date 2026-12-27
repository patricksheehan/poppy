// The Bay Area's rail stations, so that finding the nearest needs no request.
import { STATIONS } from './stationList.ts';
import { BAY_AREA_FEED } from './stopNames.ts';
import type { LatLon, Mode } from './types.ts';

export type RailMode = Exclude<Mode, 'bus'>;

/** GTFS stop_id, name in the feed, latitude, longitude, and the GTFS route_ids of each mode. */
export type Station = [string, string, number, number, { [mode in RailMode]?: string[] }];

// Here the list has every rail station, so finding none means that there is none.
const COMPLETE = { south: 37.1, north: 38.1, west: -122.65, east: -121.75 };

export function hasEveryStation({ lat, lon }: LatLon): boolean {
  return lat > COMPLETE.south && lat < COMPLETE.north && lon > COMPLETE.west && lon < COMPLETE.east;
}

/** Unlike Transitland's own ids, these stay the same when an agency changes its timetable. */
const stationId = (stopId: string) => `${BAY_AREA_FEED}:${stopId}`;

const encodedIds = new Set(STATIONS.map(([id]) => encodeURIComponent(stationId(id))));

/** Whether this is the id of a station in the list, as it stands in an address. */
export function isEncodedStationId(id: string): boolean {
  return encodedIds.has(id);
}

/** Every station of `mode`, in the form in which Transitland gives stops. */
export function rawStations(mode: Mode): any[] {
  if (mode === 'bus') return [];
  return STATIONS.filter(([, , , , lines]) => lines[mode]).map(([id, name, lat, lon, lines]) => ({
    id: stationId(id),
    stop_name: name,
    geometry: { coordinates: [lon, lat] },
    feed_version: { feed: { onestop_id: BAY_AREA_FEED } },
    route_stops: lines[mode]!.map((route) => ({ route: { id: route, mode } })),
  }));
}
