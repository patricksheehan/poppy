import { useCallback, useEffect, useState } from 'react';
import type { Place } from '../core/geocode.ts';
import { read, write } from './storage';

const STORAGE_KEY = 'place';

/**
 * The address to use instead of the device's location. `place` is undefined
 * until storage has been read, then null if there is none.
 */
export function usePlace() {
  const [place, setPlace] = useState<Place | null>();

  useEffect(() => {
    read(STORAGE_KEY)
      .then((stored) => setPlace(stored ? JSON.parse(stored) : null))
      .catch(() => setPlace(null));
  }, []);

  const savePlace = useCallback((next: Place | null) => {
    setPlace(next);
    write(STORAGE_KEY, next && JSON.stringify(next));
  }, []);

  return { place, savePlace };
}
