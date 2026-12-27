import { HttpError, getJson } from './http.ts';
import type { NearbyMode } from './nearby.ts';
import { type LatLon, type Mode } from './types.ts';

/** Asks the server in worker/ for the same thing that createNearbyLoader gives. */
export async function loadFromServer(
  server: string,
  here: LatLon,
  modes: Mode[],
  stopsEach: number,
): Promise<{ nearby: NearbyMode[]; updatedAt: number }> {
  const url = new URL(`${server}/nearby`);
  // Four decimals, about 10 m, is as exact as this needs to be.
  url.searchParams.set('lat', here.lat.toFixed(4));
  url.searchParams.set('lon', here.lon.toFixed(4));
  url.searchParams.set('modes', modes.join(','));
  url.searchParams.set('stops', String(stopsEach));
  let json: any;
  try {
    json = await getJson(url);
  } catch (e) {
    if (e instanceof HttpError && e.status === 429) throw new Error('Poppy is busy. Try again later.');
    throw e;
  }
  const nearby = json.modes.map(({ mode, stop, rows, error }: any): NearbyMode => ({
    mode,
    stop: stop && { mode, ...stop, stopIds: [`${stop.name} ${stop.distanceMeters}`], routeIds: [] },
    departures: rows.flatMap(({ route, destination, color, departures }: any) =>
      departures.map((d: any) => ({ mode, route, destination, color, direction: '', stopId: '', ...d })),
    ),
    error,
  }));
  return { nearby, updatedAt: json.updatedAt ?? Date.now() };
}
