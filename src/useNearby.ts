import * as Location from 'expo-location';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { createNearbyLoader, type NearbyMode } from '../core/nearby.ts';
import { SERVER_URL } from './config';
import { demoNearby } from './demo';

const REFRESH_MS = 2 * 60_000;
const TICK_MS = 10_000;

async function locate() {
  const { granted } = await Location.requestForegroundPermissionsAsync();
  if (!granted) throw new Error('Allow location access to see the stops near you.');
  const position =
    (await Location.getLastKnownPositionAsync({ maxAge: 60_000, requiredAccuracy: 200 })) ??
    (await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }));
  return { lat: position.coords.latitude, lon: position.coords.longitude };
}

export function useNearby(apiKey: string, demo: boolean) {
  const load = useMemo((): (() => Promise<NearbyMode[]>) => {
    if (demo) return async () => demoNearby();
    const loadNearby = createNearbyLoader(SERVER_URL ? { url: SERVER_URL } : { apiKey });
    return async () => loadNearby(await locate());
  }, [apiKey, demo]);
  const [modes, setModes] = useState<NearbyMode[]>();
  const [updatedAt, setUpdatedAt] = useState<number>();
  const [error, setError] = useState<string>();
  const [loading, setLoading] = useState(false);
  const [now, setNow] = useState(Date.now);
  const busy = useRef(false);

  const refresh = useCallback(async () => {
    if (busy.current) return;
    busy.current = true;
    setLoading(true);
    try {
      setModes(await load());
      setUpdatedAt(Date.now());
      setError(undefined);
    } catch (e) {
      setError((e as Error).message); // earlier results stay on screen
    } finally {
      setNow(Date.now());
      setLoading(false);
      busy.current = false;
    }
  }, [load]);

  useEffect(() => {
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

  return { modes, updatedAt, error, loading, now, refresh };
}
