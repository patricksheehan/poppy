import * as Location from 'expo-location';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppState } from 'react-native';
import type { Place } from '../core/geocode.ts';
import { createNearbyLoader, type NearbyMode } from '../core/nearby.ts';
import { SERVER_URL } from './config';
import { demoNearby } from './demo';

const REFRESH_MS = 2 * 60_000;
const TICK_MS = 10_000;

class LocationError extends Error {}

async function locate() {
  const { granted } = await Location.requestForegroundPermissionsAsync();
  if (!granted) {
    throw new LocationError('Allow location access to see the stops near you, or enter an address.');
  }
  const position =
    (await Location.getLastKnownPositionAsync({ maxAge: 60_000, requiredAccuracy: 200 })) ??
    (await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }));
  return { lat: position.coords.latitude, lon: position.coords.longitude };
}

function explainLocation(e: unknown): never {
  if (e instanceof LocationError) throw e;
  throw new LocationError('Could not find your location. Try again, or enter an address.');
}

/** Uses `place` when there is one, and otherwise the device's location. */
export function useNearby(apiKey: string, demo: boolean, place: Place | null) {
  const load = useMemo((): (() => Promise<NearbyMode[]>) => {
    if (demo) return async () => demoNearby();
    const loadNearby = createNearbyLoader(SERVER_URL ? { url: SERVER_URL } : { apiKey });
    return async () => loadNearby(place ?? (await locate().catch(explainLocation)));
  }, [apiKey, demo, place]);
  const [modes, setModes] = useState<NearbyMode[]>();
  const [updatedAt, setUpdatedAt] = useState<number>();
  const [error, setError] = useState<string>();
  const [locationFailed, setLocationFailed] = useState(false);
  const [loading, setLoading] = useState(false);
  const [now, setNow] = useState(Date.now);
  const running = useRef<typeof load>(undefined);

  const refresh = useCallback(async () => {
    if (running.current === load) return;
    running.current = load; // replaces any load for an earlier place
    setLoading(true);
    try {
      const loaded = await load();
      if (running.current !== load) return;
      setModes(loaded);
      setUpdatedAt(Date.now());
      setError(undefined);
      setLocationFailed(false);
    } catch (e) {
      if (running.current !== load) return;
      setLocationFailed(e instanceof LocationError);
      setError((e as Error).message); // earlier results stay on screen
    } finally {
      if (running.current === load) {
        setNow(Date.now());
        setLoading(false);
        running.current = undefined;
      }
    }
  }, [load]);

  useEffect(() => {
    // Results for another place would be misleading.
    setModes(undefined);
    setUpdatedAt(undefined);
    setError(undefined);
    setLocationFailed(false);
    refresh();
    const whenActive = (fn: () => void) => () => {
      if (AppState.currentState === 'active') fn();
    };
    const refreshTimer = setInterval(whenActive(refresh), REFRESH_MS);
    const tickTimer = setInterval(whenActive(() => setNow(Date.now())), TICK_MS);
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') refresh();
    });
    return () => {
      clearInterval(refreshTimer);
      clearInterval(tickTimer);
      subscription.remove();
    };
  }, [refresh]);

  return { modes, updatedAt, error, locationFailed, loading, now, refresh };
}
