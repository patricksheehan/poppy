import * as Location from 'expo-location';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppState } from 'react-native';
import type { Place } from '../core/geocode.ts';
import { createNearbyLoader, type NearbyMode } from '../core/nearby.ts';
import { SERVER_URL } from './config';
import { demoNearby } from './demo';

const REFRESH_MS = 2 * 60_000;
const TICK_MS = 10_000;
const PERMISSION_CHECK_MS = 5_000;

class LocationError extends Error {}

async function locate() {
  const { status } = await Location.requestForegroundPermissionsAsync();
  if (status !== Location.PermissionStatus.GRANTED) {
    throw new LocationError('Allow location access to see the stops near you, or enter an address.');
  }
  const position =
    (await Location.getLastKnownPositionAsync({ maxAge: 60_000, requiredAccuracy: 200 })) ??
    (await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }));
  return { lat: position.coords.latitude, lon: position.coords.longitude };
}

/** Calls `fn` when the browser's location permission becomes granted. Phones have no such event. */
function onLocationAllowed(fn: () => void): () => void {
  const controller = new AbortController();
  globalThis.navigator?.permissions
    ?.query({ name: 'geolocation' })
    .then((permission) => {
      if (controller.signal.aborted) return;
      const listener = () => {
        if (permission.state === 'granted') fn();
      };
      permission.addEventListener('change', listener);
      controller.signal.addEventListener('abort', () =>
        permission.removeEventListener('change', listener),
      );
    })
    .catch(() => {});
  return () => controller.abort();
}

function explainLocation(e: unknown): never {
  if (e instanceof LocationError) throw e;
  throw new LocationError('Could not find your location. Try again, or enter an address.');
}

/** Uses `place` when there is one, and otherwise the device's location. */
export function useNearby(apiKey: string, demo: boolean, place: Place | null) {
  const load = useMemo((): ((isCurrent: () => boolean) => Promise<NearbyMode[] | undefined>) => {
    if (demo) return async () => demoNearby();
    const loadNearby = createNearbyLoader(SERVER_URL ? { url: SERVER_URL } : { apiKey });
    return async (isCurrent) => {
      const here = place ?? (await locate().catch(explainLocation));
      return isCurrent() ? loadNearby(here) : undefined; // spare the requests if replaced
    };
  }, [apiKey, demo, place]);
  const [modes, setModes] = useState<NearbyMode[]>();
  const [updatedAt, setUpdatedAt] = useState<number>();
  const [error, setError] = useState<string>();
  const [locationFailed, setLocationFailed] = useState(false);
  const [loading, setLoading] = useState(false);
  const [now, setNow] = useState(Date.now);
  const running = useRef<{ load: typeof load }>(undefined);

  /** Does nothing while already loading, unless `restart` is set. */
  const start = useCallback(async (restart: boolean) => {
    if (running.current?.load === load && !restart) return;
    const run = { load };
    running.current = run; // replaces any load for an earlier place
    const isCurrent = () => running.current === run;
    setLoading(true);
    try {
      const loaded = await load(isCurrent);
      if (!isCurrent()) return;
      setModes(loaded);
      setUpdatedAt(Date.now());
      setError(undefined);
      setLocationFailed(false);
    } catch (e) {
      if (!isCurrent()) return;
      setLocationFailed(e instanceof LocationError);
      setError((e as Error).message); // earlier results stay on screen
    } finally {
      if (isCurrent()) {
        setNow(Date.now());
        setLoading(false);
        running.current = undefined;
      }
    }
  }, [load]);
  const refresh = useCallback(() => start(false), [start]);

  useEffect(() => {
    if (demo || place) return;
    // Restart, because a request from before the permission may never finish.
    return onLocationAllowed(() => start(true));
  }, [demo, place, start]);

  useEffect(() => {
    if (!locationFailed) return;
    // Some browsers do not report the change, so also look. This never prompts.
    const timer = setInterval(async () => {
      const permission = await Location.getForegroundPermissionsAsync().catch(() => undefined);
      if (permission?.granted) refresh();
    }, PERMISSION_CHECK_MS);
    return () => clearInterval(timer);
  }, [locationFailed, refresh]);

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
