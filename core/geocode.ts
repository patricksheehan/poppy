// Photon (https://photon.komoot.io) searches OpenStreetMap worldwide, without a key.
import { getJson } from './http.ts';
import type { LatLon } from './types.ts';

const PHOTON = 'https://photon.komoot.io/api/';

export interface Place extends LatLon {
  label: string;
}

/** Best match first. Empty when nothing matches. */
export async function findPlaces(query: string): Promise<Place[]> {
  const url = new URL(PHOTON);
  url.searchParams.set('q', query);
  url.searchParams.set('limit', '5');
  let json: any;
  try {
    json = await getJson(url);
  } catch {
    throw new Error('Address search is not working right now. Try again soon.');
  }
  return parsePlaces(json);
}

export function parsePlaces(json: any): Place[] {
  const places = new Map<string, Place>(); // one street is often several map entries
  for (const { geometry, properties: p = {} } of json?.features ?? []) {
    const [lon, lat] = geometry?.coordinates ?? [];
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;
    const street = [p.housenumber, p.street].filter(Boolean).join(' ');
    const parts = [p.name, street, p.city ?? p.county, p.state, p.country].filter(Boolean);
    const label = [...new Set(parts)].join(', ');
    if (label && !places.has(label)) places.set(label, { lat, lon, label });
  }
  return [...places.values()];
}
