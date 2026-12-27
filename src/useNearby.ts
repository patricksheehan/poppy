import * as Location from 'expo-location';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppState } from 'react-native';
import type { Place } from '../core/geocode.ts';
import { createNearbyLoader, type NearbyMode } from '../core/nearby.ts';
import { loadFromServer } from '../core/server.ts';
import type { Mode } from '../core/types.ts';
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

type Source = (
  modes: Mode[],
  stopsEach: number,
  isCurrent: () => boolean,
) => Promise<{ nearby: NearbyMode[]; updatedAt: number } | undefined>;

interface Loaded {
  source: Source;
  modes: Mode[];
  stopsEach: number;
  nearby: NearbyMode[];
  updatedAt: number;
}

/** What can be shown of `loaded` when only `modes` are wanted. Undefined if it lacks one. */
function narrow(loaded: Loaded, modes: Mode[], stopsEach: number): Loaded | undefined {
  if (!modes.every((m) => loaded.modes.includes(m))) return undefined;
  const nearby = modes.flatMap((m) => loaded.nearby.filter((n) => n.mode === m).slice(0, stopsEach));
  return { ...loaded, nearby };
}

/**
 * The nearest `stopsEach` stops for each of `modes`. Uses `place` when there is
 * one, and otherwise the device's location.
 */
export function useNearby(
  apiKey: string,
  demo: boolean,
  place: Place | null,
  modes: Mode[],
  stopsEach: number,
) {
  const source = useMemo((): Source => {
    if (demo) return async (wanted, count) => ({ nearby: demoNearby(wanted, count), updatedAt: Date.now() });
    const loadNearby = createNearbyLoader({ apiKey });
    return async (wanted, count, isCurrent) => {
      const here = place ?? (await locate().catch(explainLocation));
      if (!isCurrent()) return undefined; // spare the requests if replaced
      if (SERVER_URL) return loadFromServer(SERVER_URL, here, wanted, count);
      return { nearby: await loadNearby(here, wanted, count), updatedAt: Date.now() };
    };
  }, [apiKey, demo, place]);
  const wantedKey = `${modes.join()} ${stopsEach}`;
  const load = useCallback(
    async (isCurrent: () => boolean): Promise<Loaded | undefined> => {
      const answer = await source(modes, stopsEach, isCurrent);
      return answer && { source, modes, stopsEach, ...answer };
    },
    [source, wantedKey], // `modes` may be a new array with the same modes
  );
  /** Newest first, so that going back to other modes shows something at once. */
  const [results, setResults] = useState<Loaded[]>([]);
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
      if (loaded) {
        const isSame = (l: Loaded) => `${l.modes.join()} ${l.stopsEach}` === wantedKey;
        // Results for another place would be misleading.
        setResults((old) => [loaded, ...old.filter((l) => l.source === source && !isSame(l))]);
      }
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
  }, [load, source, wantedKey]);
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
    setError(undefined);
    setLocationFailed(false);
  }, [source]);

  useEffect(() => {
    refresh();
    const whenActive = (fn: () => void) => () => {
      if (AppState.currentState === 'active') fn();
    };
    const refreshTimer = setInterval(whenActive(refresh), REFRESH_MS);
    const tickTimer = setInterval(whenActive(() => setNow(Date.now())), TICK_MS);
    const subscription = AppState.addEventListener('change', (state) => {
      if (state !== 'active') return;
      setNow(Date.now()); // it stood still in the background
      refresh();
    });
    return () => {
      clearInterval(refreshTimer);
      clearInterval(tickTimer);
      subscription.remove();
    };
  }, [refresh]);

  const usable = results.filter((l) => l.source === source);
  const exact = usable.find((l) => `${l.modes.join()} ${l.stopsEach}` === wantedKey);
  // Until these have loaded, show what earlier results have of them.
  const shown =
    exact ?? usable.map((l) => narrow(l, modes, stopsEach)).find((l) => l !== undefined);

  return {
    nearby: shown?.nearby,
    updatedAt: shown?.updatedAt,
    /** Whether `nearby` is everything asked for, not just part of it. */
    complete: exact !== undefined,
    error,
    locationFailed,
    loading,
    now,
    refresh,
  };
}
