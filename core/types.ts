export type Mode = 'bus' | 'lightRail' | 'train';

export const MODES: Mode[] = ['bus', 'lightRail', 'train'];

export interface Departure {
  mode: Mode;
  /** Short line name, e.g. "14" or "N". Empty when the agency has none. */
  route: string;
  destination: string;
  /** Provider's direction identifier, e.g. "North", "IB" or "0". */
  direction: string;
  /** The stop this was requested for. */
  stopId: string;
  /** Unix time in milliseconds. */
  time: number;
  /** False when this is only a timetable entry, with no live prediction. */
  realtime: boolean;
  /** "#rrggbb" */
  color?: string;
}

export interface LatLon {
  lat: number;
  lon: number;
}
