export type Mode = 'lightRail' | 'subway' | 'train' | 'bus' | 'ferry';

/** In the order they are shown. */
export const MODES: Mode[] = ['lightRail', 'subway', 'train', 'bus', 'ferry'];

/** Those that show until someone chooses otherwise. Ferries have to be switched on. */
export const USUAL_MODES: Mode[] = MODES.filter((mode) => mode !== 'ferry');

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
  /** Its agency never has live times, so this shows even where only live times do. */
  timetableOnly?: true;
  /** For a live one, when the timetable has it, if known. */
  scheduled?: number;
  /** "#rrggbb" */
  color?: string;
}

export interface LatLon {
  lat: number;
  lon: number;
}
