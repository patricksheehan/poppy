import { toRows } from '../core/departures.ts';
import { createNearbyLoader } from '../core/nearby.ts';
import { STATIONS } from '../core/stationList.ts';
import { stationId } from '../core/stations.ts';
import { BAY_AREA_FEED } from '../core/stopNames.ts';
import { type LeftOut, ROUTE_TYPES, TRANSITLAND } from '../core/transitland.ts';
import { Budget, dayOf, HOUR_MS, MONTH, type Spending } from './budget.ts';
import type { Env } from './index.ts';
import { FEED, FEED_EVERY_MS, FEED_USED, LiveTimes } from './liveTimes.ts';
import { parseLookup, type Lookup, type Nearby } from './requests.ts';
import { isSubwayStation, Subway, SUBWAY_FEED, subwayStopsNear } from './subway.ts';

const STALE_MS = HOUR_MS / 2; // how old an answer may be when there is no newer one
const BUSY = 'Poppy is busy. Try again later.';
const BUS_TYPES = ROUTE_TYPES.bus.join(',');
const SUBWAY_TYPES = ROUTE_TYPES.subway.join(',');
/** Enough departures of each line to count down from for an hour without asking again. */
const PER_ROW = 12;
const LEFT_OUT = 'leftOut';

/** GTFS stop_ids of the stations in core/stationList.ts, by the ids to ask for them with. */
const LISTED = new Map(
  STATIONS.flatMap(([id, , , , lines]) => [id, ...Object.values(lines).flatMap(([, platforms]) => platforms)])
    .map((id) => [stationId(id), id]),
);

export interface Question {
  nearby: Nearby;
  visitor: string;
}

interface Answer {
  status: number;
  body: string;
  fetchedAt?: number;
}

/** An answer of Transitland's. Its key is its path, which starts with a slash. */
interface Saved {
  body: string;
  fetchedAt: number;
}

/** Big stations, and the platforms that have to be asked for apart. */
interface SavedLeftOut {
  since: number;
  stations: LeftOut;
}

/**
 * The shared cache. Cloudflare's ordinary cache does nothing on workers.dev
 * addresses, so this is a Durable Object: a single instance that all requests reach.
 */
export class TransitCache {
  private storage: DurableObjectStorage;
  private env: Env;
  private budget: Budget;
  private liveTimes: LiveTimes;
  private subway = new Subway();
  private pending = new Map<string, Promise<Answer>>();
  /** Listed stations that Transitland did not have, since this instance started. */
  private gone = new Set<string>();
  private leftOut?: Promise<SavedLeftOut>;
  private cleanedAt = 0;

  constructor({ storage }: DurableObjectState, env: Env) {
    this.storage = storage;
    this.env = env;
    this.budget = new Budget(storage, env);
    this.liveTimes = new LiveTimes(storage, env);
  }

  async fetch(request: Request): Promise<Response> {
    if (new URL(request.url).pathname === '/status') {
      await this.budget.load();
      return Response.json({
        ...this.budget.status, // for .github/workflows/quota.yml
        // Whether core/stationList.ts is up to date.
        stations: STATIONS.length, gone: [...this.gone],
        feedAgeSeconds: await this.liveTimes.ageSeconds(),
      });
    }
    const { nearby, visitor } = await request.json<Question>();
    const { status, body } = await this.nearby(nearby, visitor);
    return new Response(body, { status });
  }

  /** Runs here, not in the Worker, because Workers get little computing time on the free plan. */
  private async nearby({ here, modes: wanted, stopsEach, timetable }: Nearby, visitor: string): Promise<Answer> {
    let updatedAt = Date.now();
    let busy = false;
    /** Those of bus stops and of New York's subway. */
    let listsAreRight = true;
    /** GTFS stop_ids by Transitland's ids. */
    const stopIds = new Map(LISTED);
    /** Ids in subwayList.ts by Transitland's. */
    const subwayIds = new Map<string, string>();
    const { stations: leftOut } = await this.loadLeftOut();
    const leftOutBefore = JSON.stringify([...leftOut]);

    const liveDepartures = async (path: string) => {
      const stop = /^\/stops\/([^/]+)\/departures$/.exec(path)?.[1];
      if (!stop) return undefined;
      const id = decodeURIComponent(stop);
      const stopId = stopIds.get(id);
      const known = stopId ? await this.liveTimes.departures(stopId)
        : timetable ? undefined : await this.subway.departures(subwayIds.get(id) ?? id);
      if (known) updatedAt = Math.min(updatedAt, known.fetchedAt);
      return known?.json;
    };
    const listedStops = async (path: string, params: Record<string, string>) => {
      if (path !== '/stops' || !listsAreRight) return undefined;
      if (params.served_by_route_types === SUBWAY_TYPES) {
        const stations = subwayStopsNear(here, Number(params.radius));
        return stations && { stops: stations };
      }
      if (params.served_by_route_types !== BUS_TYPES) return undefined;
      const stops = await this.liveTimes.busStops(here, Number(params.radius));
      for (const { stop_id, parent } of stops ?? []) {
        for (const id of [stop_id, parent?.stop_id]) if (id) stopIds.set(stationId(id), id);
      }
      return stops && { stops };
    };
    const fromTransitland = async (path: string, params: Record<string, string>) => {
      const lookup = parseLookup(new URL(`https://cache${path}?${new URLSearchParams(params)}`));
      if (!lookup) throw new Error('Not found');
      const { status, body, fetchedAt } = await this.answer(lookup, visitor);
      const json = JSON.parse(body);
      if (status === 429) busy = true;
      if (status !== 200) throw new Error(json.error);
      if (path !== '/stops') {
        updatedAt = Math.min(updatedAt, fetchedAt ?? updatedAt);
        return json;
      }
      for (const found of json.stops ?? []) {
        const feed = found.feed_version?.feed?.onestop_id;
        for (const place of [found, found.parent]) {
          if (!place) continue;
          if (feed === BAY_AREA_FEED) stopIds.set(String(place.id), place.stop_id);
          if (feed === SUBWAY_FEED) subwayIds.set(String(place.id), `${feed}:${place.stop_id}`);
        }
      }
      return json;
    };

    const load = createNearbyLoader({
      request: async (path, params) =>
        (await liveDepartures(path)) ?? (await listedStops(path, params)) ?? fromTransitland(path, params),
    }, (id) => {
      if (LISTED.has(id) || isSubwayStation(id)) this.gone.add(id);
      if (!LISTED.has(id)) listsAreRight = false; // Transitland is asked for them next
    }, leftOut);
    try {
      const now = Date.now();
      const modes = (await load(here, wanted, stopsEach)).map(({ mode, stop, departures, error }) => ({
        mode,
        stop: stop && { name: stop.name, distanceMeters: Math.round(stop.distanceMeters) },
        rows: toRows(departures, now, PER_ROW).map((row) => ({
          route: row.route,
          destination: row.destination,
          color: row.color,
          departures: row.departures.map(({ time, realtime, scheduled, timetableOnly }) => ({ time, realtime, scheduled, timetableOnly })),
        })),
        error,
      }));
      return { status: 200, body: JSON.stringify({ modes, updatedAt }) };
    } catch (e) {
      return failure(busy ? 429 : 502, (e as Error).message); // every mode failed
    } finally {
      if (JSON.stringify([...leftOut]) !== leftOutBefore) {
        this.storage.put(LEFT_OUT, await this.loadLeftOut())
          .catch((e) => console.error('Could not save the platforms left out', e));
      }
    }
  }

  /** Falls back on an older answer when Transitland fails or too much has been spent. */
  private async answer(lookup: Lookup, visitor: string): Promise<Answer> {
    await this.budget.load();
    const saved = await this.storage.get<Saved>(lookup.path);
    const age = Date.now() - (saved?.fetchedAt ?? NaN);
    if (saved && age < lookup.cacheSeconds * 1000) return { status: 200, ...saved };
    const older: Answer | undefined = saved && age < STALE_MS ? { status: 200, ...saved } : undefined;

    // People asking for the same thing at the same moment share one request.
    let answer = this.pending.get(lookup.path);
    if (!answer) {
      if (!this.budget.spend(visitor)) return older ?? failure(429, BUSY);
      answer = this.load(lookup).finally(() => this.pending.delete(lookup.path));
      this.pending.set(lookup.path, answer);
    }
    const result = await answer;
    return result.status === 200 ? result : older ?? result;
  }

  /** Starts afresh each week, in case Transitland's answers have become complete. */
  private async loadLeftOut(): Promise<SavedLeftOut> {
    this.leftOut ??= this.storage.get<SavedLeftOut>(LEFT_OUT)
      .then((saved) => saved ?? { since: Date.now(), stations: new Map() });
    const leftOut = await this.leftOut;
    if (Date.now() - leftOut.since > 7 * 24 * HOUR_MS) {
      leftOut.since = Date.now();
      leftOut.stations.clear();
    }
    return leftOut;
  }

  private async load({ path }: Lookup): Promise<Answer> {
    const answer = await this.request(path);
    if (answer.status !== 200) return answer;
    const { body } = answer;
    const fetchedAt = Date.now();
    try {
      await this.storage.put(path, { body, fetchedAt });
      if ((await this.storage.getAlarm()) === null) {
        await this.storage.setAlarm(Date.now() + HOUR_MS);
      }
    } catch (e) {
      console.error('Could not cache', e); // e.g. too large; the answer is still good
    }
    return { status: 200, body, fetchedAt };
  }

  private async request(path: string): Promise<Answer> {
    let response: Response;
    let body: string;
    try {
      response = await fetch((this.env.TRANSITLAND_URL ?? TRANSITLAND) + path, {
        headers: { apikey: this.env.TRANSITLAND_API_KEY },
        signal: AbortSignal.timeout(12_000),
      });
      body = await response.text();
    } catch {
      return failure(502, 'Transitland did not answer');
    }
    if (response.status === 429) {
      console.error('Transitland quota reached');
      return failure(429, BUSY);
    }
    if (!response.ok) {
      console.error(`Transitland returned ${response.status}`);
      return failure(502, 'Transitland returned an error');
    }
    return { status: 200, body };
  }

  /** Gets the live feed each minute while there are visitors. Cleans hourly while anything is stored. */
  async alarm(): Promise<void> {
    const now = Date.now();
    const keepsFeed = await this.liveTimes.isWanted();
    if (keepsFeed) {
      await this.storage.setAlarm(now + FEED_EVERY_MS); // first, so that a failure does not end it
      await this.liveTimes.update().catch((e) => console.error('Could not get the live feed', e));
      if (now - this.cleanedAt < HOUR_MS) return;
    }
    this.cleanedAt = now;
    const left = await this.clean();
    if (left && !keepsFeed) await this.storage.setAlarm(Date.now() + HOUR_MS);
  }

  /** Deletes old answers, and spending of past days. Returns whether anything is left to delete later. */
  private async clean(): Promise<boolean> {
    let after: string | undefined;
    let left = false;
    while (true) {
      // A few at a time, because answers can be large.
      const batch = await this.storage.list<Saved | Spending>({ startAfter: after, limit: 20 });
      if (batch.size === 0) break;
      for (const [key, value] of batch) {
        after = key;
        if ([MONTH, LEFT_OUT, FEED, FEED_USED].includes(key)) continue; // small, and used again
        const keep = 'day' in value
          ? value.day === dayOf(Date.now())
          : Date.now() - value.fetchedAt < HOUR_MS;
        if (keep) left = true;
        else await this.storage.delete(key);
      }
    }
    return left;
  }
}

function failure(status: number, error: string): Answer {
  return { status, body: JSON.stringify({ error }) };
}
