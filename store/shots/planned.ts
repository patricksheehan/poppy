// What the screenshots show: departures planned for a weekday, as if they were live and now.
import { toRows } from '../../core/departures.ts';
import { createNearbyLoader, type NearbyMode } from '../../core/nearby.ts';
import { askTransitland, type Access } from '../../core/transitland.ts';
import { parseNearby } from '../../worker/requests.ts';

const ZONE = 'America/Los_Angeles'; // where the screenshots are taken
const DAY_MS = 86_400_000;
const WINDOW_MS = 2.5 * 3_600_000; // as far ahead as the server looks, and time to take the screenshots
/** Enough to count down from, as in worker/cache.ts. */
const PER_ROW = 12;

/** `time` is "HH:MM:SS". Undefined when the clocks skip it. */
export function inSanFrancisco(date: string, time: string): number | undefined {
  return ['-08:00', '-07:00'].map((zone) => Date.parse(`${date}T${time}${zone}`))
    .find((at) => new Date(at).toLocaleTimeString('en-GB', { timeZone: ZONE }) === time);
}

/** The next Tuesday, not today, at the time that this computer's clock shows. */
export function plannedFor(now: Date): { date: string; time: string } {
  const time = now.toTimeString().slice(0, 8);
  const today = Date.parse(now.toLocaleDateString('en-CA', { timeZone: ZONE })); // "2027-01-02", as UTC
  const days = (2 - new Date(today).getUTCDay() + 7) % 7 || 7;
  return { date: new Date(today + days * DAY_MS).toISOString().slice(0, 10), time };
}

/** Answers `/nearby` like worker/, with what is planned for then. Undefined for other addresses. */
export function createAnswerer(access: Access, started = new Date()) {
  const { date, time } = plannedFor(started);
  const then = inSanFrancisco(date, time);
  if (then === undefined) throw new Error(`There is no ${time} on ${date}`);
  const later = started.getTime() - then; // negative, because `then` is in the future
  // GTFS counts on after midnight, such as 25:10:00.
  const end = new Date(Date.parse(`1970-01-01T${time}Z`) + WINDOW_MS).toISOString().slice(11, 19);
  const window = {
    service_date: date,
    start_time: time,
    end_time: end < time ? `${Number(end.slice(0, 2)) + 24}${end.slice(2)}` : end,
    limit: '200',
  };

  /** Every answer stays right, because it is for a fixed time. */
  const answers = new Map<string, Promise<any>>();
  const load = createNearbyLoader({
    request: (path, params) => {
      const wanted = path.endsWith('/departures') ? window : params;
      const key = `${path}?${new URLSearchParams(wanted)}`;
      let answer = answers.get(key);
      if (!answer) {
        answer = askTransitland(path, wanted, access);
        answers.set(key, answer);
        answer.catch(() => answers.delete(key)); // the app asks again
      }
      return answer;
    },
  });

  return async (url: URL, now = Date.now()) => {
    const nearby = parseNearby(url);
    if (!nearby) return undefined;
    const planned = await load(nearby.here, nearby.modes, nearby.stopsEach);
    return toAnswer(planned.map((n) => ({ ...n, departures: n.departures.map((d) => ({ ...d, time: d.time + later })) })), now);
  };
}

/** What the server in worker/ would say, with every departure live. */
export function toAnswer(nearby: NearbyMode[], now: number) {
  const modes = nearby.map(({ mode, stop, departures, error }) => ({
    mode,
    stop: stop && { name: stop.name, distanceMeters: Math.round(stop.distanceMeters) },
    rows: toRows(departures, now, PER_ROW).map((row) => ({
      route: row.route,
      destination: row.destination,
      color: row.color,
      departures: row.departures.map((d) => ({ time: d.time, realtime: true, scheduled: d.time })),
    })),
    error,
  }));
  return { modes, updatedAt: now };
}
