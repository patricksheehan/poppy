import type { Place } from '../core/geocode.ts';
import type { ModeResult } from '../core/shown.ts';
import type { LatLon } from '../core/types.ts';
import { read, write } from './storage';

const STORAGE_KEY = 'nearby';

/** What was on screen last, to show at once when the app is next opened. */
export interface Saved {
  /** Null when the device's own location was used. */
  place: Place | null;
  here: LatLon;
  results: ModeResult[];
}

export async function readSaved(): Promise<Saved | undefined> {
  try {
    const saved = JSON.parse((await read(STORAGE_KEY)) ?? 'null');
    return Array.isArray(saved?.results) && Number.isFinite(saved.here?.lat) ? saved : undefined;
  } catch {
    return undefined;
  }
}

export function writeSaved(saved: Saved | undefined): void {
  write(STORAGE_KEY, saved ? JSON.stringify(saved) : null);
}
