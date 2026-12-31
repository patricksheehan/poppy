// The form of the files that scripts/timetables.ts makes.

export interface TimetableFile {
  /** When each day's timetable starts, in Unix milliseconds. */
  days: number[];
  /** By GTFS stop_id. */
  stops: Record<string, StopTable>;
}

export interface StopTable {
  lines: [type: number, name: string, longName: string, color: string, headsign: string, direction: string, route: string][];
  /** The days on which each runs, as positions in `days`. */
  services: number[][];
  /** `seconds` are after the day's start, and the next two are positions in the lists above. */
  trips: [tripId: string, seconds: number, line: number, service: number, sequence: number][];
  /** A station's platforms. */
  children?: Record<string, StopTable>;
}

/** Every place where a bus can be boarded, in bus.json. */
export interface BusStops {
  stops: BusStop[];
  /** The stations that some of them are part of. */
  stations: Record<string, Place>;
}

export type Place = [name: string, lat: number, lon: number];
export type BusStop = [stopId: string, ...Place, routes: string[], station: string | null | undefined];

/** Enough that each is small. Cloudflare takes up to 20,000. */
export const FILES = 2000;

/** Which of them has this stop. */
export function fileOf(stopId: string): number {
  let hash = 0;
  for (let i = 0; i < stopId.length; i++) hash = (hash * 31 + stopId.charCodeAt(i)) >>> 0;
  return hash % FILES;
}
