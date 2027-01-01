import { hasEveryStation } from '../core/stations.ts';
import type { LatLon } from '../core/types.ts';
import { HOUR_MS } from './budget.ts';
import type { Env } from './index.ts';
import { busStopsNear, departuresFrom, FEED_511, readFeed, type Live } from './liveFeed.ts';
import { type BusStops, fileOf, type TimetableFile } from './timetable.ts';

/** 511 allows 60 requests an hour. */
export const FEED_EVERY_MS = 60_000;
const FEED_USABLE_MS = 180_000;
/** Without visitors for this long, the feed is no longer kept up to date. */
const FEED_IDLE_MS = 24 * HOUR_MS;
const FILES_KEPT = 60; // about 50 KB each, in memory

export const FEED = 'feed';
export const FEED_USED = 'feedUsed';

/** Keeps the live feed and the timetables, and answers from them without waiting for Transitland. */
export class LiveTimes {
  private storage: DurableObjectStorage;
  private env: Env;
  private files = new Map<string, Promise<any>>();
  private feed?: Promise<{ live: Live; fetchedAt: number } | undefined>;
  private usedAt = 0;

  constructor(storage: DurableObjectStorage, env: Env) {
    this.storage = storage;
    this.env = env;
  }

  private get isOn(): boolean {
    return Boolean((this.env.API_KEY_511 || this.env.FEED_URL) && this.env.TIMETABLES);
  }

  /** Null when there are no live times, and undefined when this is off. */
  async ageSeconds(): Promise<number | null | undefined> {
    if (!this.isOn) return undefined;
    const feed = await this.loadFeed();
    return feed ? Math.round((Date.now() - feed.fetchedAt) / 1000) : null;
  }

  /** In the form in which Transitland gives them. Undefined when it has to be asked. */
  async departures(stopId: string): Promise<{ json: any; fetchedAt: number } | undefined> {
    if (!this.isOn) return undefined;
    const now = Date.now();
    const [feed, file] = await Promise.all([
      this.loadFeed(),
      this.loadFile<TimetableFile>(`${fileOf(stopId)}`),
      this.keepUpdating(),
    ]);
    const table = file?.stops[stopId];
    if (!feed || !table || now - feed.fetchedAt > FEED_USABLE_MS) return undefined;
    const json = departuresFrom(stopId, table, file.days, feed.live, now);
    return json && { json, fetchedAt: feed.fetchedAt };
  }

  /** In the form in which Transitland gives them. Undefined when it has to be asked. */
  async busStops(here: LatLon, radius: number): Promise<any[] | undefined> {
    if (!this.isOn || !hasEveryStation(here)) return undefined;
    const all = await this.loadFile<BusStops>('bus');
    const stops = all && busStopsNear(all, here, radius);
    return stops?.length ? stops : undefined; // when there are none, there may be another agency
  }

  /** Whether there were visitors lately. */
  async isWanted(): Promise<boolean> {
    const used = this.isOn ? await this.storage.get<number>(FEED_USED) : undefined;
    return used !== undefined && Date.now() - used < FEED_IDLE_MS;
  }

  async update(): Promise<void> {
    const { FEED_URL: url, API_KEY_511: key } = this.env;
    const response = await fetch(url ?? FEED_511, {
      // In a header, so that no address contains it.
      headers: url ? {} : { Authorization: `Basic ${btoa(`${key}:`)}` },
      signal: AbortSignal.timeout(12_000),
    });
    if (!response.ok) throw new Error(`The live feed returned ${response.status}`);
    const bytes = new Uint8Array(await response.arrayBuffer());
    const fetchedAt = Date.now();
    this.feed = Promise.resolve({ live: readFeed(bytes), fetchedAt });
    await this.storage.put(FEED, { bytes, fetchedAt });
  }

  /** The last one. Stored, because Cloudflare stops this instance when nobody asks for a while. */
  private loadFeed() {
    this.feed ??= this.storage.get<{ bytes: Uint8Array; fetchedAt: number }>(FEED)
      .then((saved) => saved && { live: readFeed(saved.bytes), fetchedAt: saved.fetchedAt })
      .catch(() => undefined);
    return this.feed;
  }

  /** Notes that there are visitors, and starts getting the feed if there were none. */
  private async keepUpdating(): Promise<void> {
    const now = Date.now();
    if (now - this.usedAt < HOUR_MS) return;
    this.usedAt = now;
    await this.storage.put(FEED_USED, now);
    const next = await this.storage.getAlarm();
    if (next === null || next > now + FEED_EVERY_MS) await this.storage.setAlarm(now);
  }

  private async loadFile<T>(name: string): Promise<T | undefined> {
    let file = this.files.get(name);
    if (!file) {
      file = this.env.TIMETABLES!.fetch(`https://timetables/${name}.json`).then((response) => {
        if (!response.ok) throw new Error(`No file ${name}.json`);
        return response.json();
      });
      if (this.files.size >= FILES_KEPT) this.files.delete(this.files.keys().next().value!);
      this.files.set(name, file);
    }
    try {
      return await file;
    } catch (e) {
      console.error(e);
      this.files.delete(name);
      return undefined;
    }
  }
}
