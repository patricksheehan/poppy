// BART's own real-time API. One request covers every platform at a station.
import { getJson } from './http.ts';
import type { Departure } from './types.ts';

// Published by BART for anyone to use without registering.
const PUBLIC_KEY = 'MW9S-E7SL-26DU-VV8V';

/** `station` is BART's code, e.g. "16TH": https://api.bart.gov/docs/overview/abbrev.aspx */
export async function fetchBartDepartures(
  station: string,
  apiKey = PUBLIC_KEY,
): Promise<Departure[]> {
  const url = new URL('https://api.bart.gov/api/etd.aspx');
  url.searchParams.set('cmd', 'etd');
  url.searchParams.set('orig', station);
  url.searchParams.set('key', apiKey);
  url.searchParams.set('json', 'y');
  return parseBartDepartures(await getJson(url), Date.now());
}

export function parseBartDepartures(json: any, now: number): Departure[] {
  const station = json.root?.station?.[0];
  if (!station) {
    const error = json.root?.message?.error;
    throw new Error(`BART: ${error?.details ?? error?.text ?? 'unexpected response'}`);
  }
  const departures: Departure[] = [];
  for (const line of station.etd ?? []) {
    for (const e of line.estimate ?? []) {
      if (e.cancelflag === '1') continue;
      const minutes = e.minutes === 'Leaving' ? 0 : Number(e.minutes);
      if (Number.isNaN(minutes)) continue;
      departures.push({
        mode: 'subway',
        route: '',
        destination: line.destination,
        direction: e.direction,
        stopId: station.abbr,
        // Only whole minutes are given; aim mid-minute so the countdown reads the same.
        time: now + minutes * 60_000 + 30_000,
        realtime: true,
        color: e.hexcolor,
      });
    }
  }
  return departures;
}
