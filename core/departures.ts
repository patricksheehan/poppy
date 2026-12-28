import type { Departure } from './types.ts';

export function minutesUntil(time: number, now: number): number {
  return Math.max(0, Math.floor((time - now) / 60_000));
}

/** Drops departed vehicles, sorts, and keeps the first `count`. */
export function upcoming(departures: Departure[], now: number, count = Infinity): Departure[] {
  return departures
    .filter((d) => d.time >= now)
    .sort((a, b) => a.time - b.time)
    .slice(0, count);
}

/**
 * Only the live ones, or with `timetable` all of them at their scheduled times.
 * The iOS widget has the same rules, in targets/widget/Nearby.swift.
 */
export function chooseTimes(departures: Departure[], timetable = false): Departure[] {
  if (!timetable) return departures.filter((d) => d.realtime);
  return departures.flatMap(({ scheduled, ...d }) => {
    if (!d.realtime) return [d];
    return scheduled === undefined ? [] : [{ ...d, time: scheduled, realtime: false }];
  });
}

export interface Row {
  key: string;
  route: string;
  destination: string;
  color?: string;
  departures: Departure[];
}

/** One row per route + destination, each with its next few departures. Soonest first. */
export function toRows(departures: Departure[], now: number, perRow = 3): Row[] {
  const rows = new Map<string, Row>();
  for (const d of upcoming(departures, now)) {
    const key = `${d.route}|${d.destination}`;
    let row = rows.get(key);
    if (!row) {
      row = { key, route: d.route, destination: d.destination, color: d.color, departures: [] };
      rows.set(key, row);
    }
    if (row.departures.length < perRow) row.departures.push(d);
  }
  return [...rows.values()].sort((a, b) =>
    a.departures[0].time - b.departures[0].time ||
    a.key.localeCompare(b.key, undefined, { numeric: true }),
  );
}
