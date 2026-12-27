import * as Location from 'expo-location';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { createNearbyLoader, type NearbyMode } from '../core/nearby.ts';
import { demoNearby } from './demo';

const API_KEY = process.env.EXPO_PUBLIC_TRANSITLAND_API_KEY ?? '';
export const DEMO = process.env.EXPO_PUBLIC_DEMO === '1';

const REFRESH_MS = 2 * 60_000;
const TICK_MS = 10_000;

const loadNearby = createNearbyLoader(API_KEY);

async function load(): Promise<NearbyMode[]> {
  if (DEMO) return demoNearby();
  if (!API_KEY) throw new Error('Add a Transitland API key to .env, then restart. See the README.');
  const { granted } = await Location.requestForegroundPermissionsAsync();
  if (!granted) throw new Error('Allow location access in Settings to see the stops near you.');
  const position =
    (await Location.getLastKnownPositionAsync({ maxAge: 60_000, requiredAccuracy: 200 })) ??
    (await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }));
  return loadNearby({ lat: position.coords.latitude, lon: position.coords.longitude });
}

export function useNearby() {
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
  }, []);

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
