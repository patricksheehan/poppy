import AsyncStorage from '@react-native-async-storage/async-storage';
import type { Place } from '../core/geocode.ts';
import type { ModeResult } from '../core/shown.ts';
import type { LatLon } from '../core/types.ts';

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
    const saved = JSON.parse((await AsyncStorage.getItem(STORAGE_KEY)) ?? 'null');
    return Array.isArray(saved?.results) && Number.isFinite(saved.here?.lat) ? saved : undefined;
  } catch {
    return undefined;
  }
}

/** If this fails, the app only starts slower next time. */
export function writeSaved(saved: Saved | undefined): void {
  (saved
    ? AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(saved))
    : AsyncStorage.removeItem(STORAGE_KEY)
  ).catch(() => {});
}
