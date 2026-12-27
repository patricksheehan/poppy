import AsyncStorage from '@react-native-async-storage/async-storage';
import { useCallback, useEffect, useState } from 'react';
import type { Place } from '../core/geocode.ts';

const STORAGE_KEY = 'place';

/**
 * The address to use instead of the device's location. `place` is undefined
 * until storage has been read, then null if there is none.
 */
export function usePlace() {
  const [place, setPlace] = useState<Place | null>();

  useEffect(() => {
    AsyncStorage.getItem(STORAGE_KEY)
      .then((stored) => setPlace(stored ? JSON.parse(stored) : null))
      .catch(() => setPlace(null));
  }, []);

  const savePlace = useCallback((next: Place | null) => {
    setPlace(next);
    // If storage fails, the address still works until the app closes.
    (next
      ? AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(next))
      : AsyncStorage.removeItem(STORAGE_KEY)
    ).catch(() => {});
  }, []);

  return { place, savePlace };
}
