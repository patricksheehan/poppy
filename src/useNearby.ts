import * as Location from 'expo-location';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppState } from 'react-native';
import type { Place } from '../core/geocode.ts';
import { createNearbyLoader, type NearbyMode } from '../core/nearby.ts';
import { loadFromServer } from '../core/server.ts';
import { whatToShow, type ModeResult } from '../core/shown.ts';
import type { LatLon, Mode } from '../core/types.ts';
import { SERVER_URL } from './config';
import { demoNearby } from './demo';
import { locate, LocationError, measure } from './location';
import { readSaved, writeSaved } from './saved';

const REFRESH_MS = 2 * 60_000;
/** How often to see whether the device has moved. Only a move costs requests. */
const MOVE_CHECK_MS = 30_000;
const TICK_MS = 10_000;
const PERMISSION_CHECK_MS = 5_000;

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

/** Where answers come from. A new one makes the results of earlier ones useless. */
interface Source {
  place: Place | null;
  load: (
    here: LatLon,
    modes: Mode[],
    stopsEach: number,
    timetable: boolean,
  ) => Promise<{ nearby: NearbyMode[]; updatedAt: number }>;
}

interface Result extends ModeResult {
  source: Source;
  here: LatLon;
}

interface Run {
  key: string;
  source: Source;
}

const DEMO_HERE: LatLon = { lat: 0, lon: 0 };

/**
 * The nearest `stopsEach` stops for each of `modes`. Uses `place` when there is
 * one, and otherwise the device's location. `timetable` is for showing scheduled times.
 */
export function useNearby(
  apiKey: string,
  demo: boolean,
  place: Place | null,
  modes: Mode[],
  stopsEach: number,
  timetable: boolean,
) {
  const source = useMemo((): Source => {
    if (demo) {
      return { place: null, load: async (_, wanted, count) => ({ nearby: demoNearby(wanted, count), updatedAt: Date.now() }) };
    }
    if (SERVER_URL) return { place, load: (...wanted) => loadFromServer(SERVER_URL, ...wanted) };
    const loadNearby = createNearbyLoader({ apiKey });
    return { place, load: async (here, wanted, count) => ({ nearby: await loadNearby(here, wanted, count), updatedAt: Date.now() }) };
  }, [apiKey, demo, place]);
  // Only the server leaves out some scheduled times when they are not wanted.
  const wantedKey = `${modes.join()} ${stopsEach}${SERVER_URL && !demo && timetable ? ' timetable' : ''}`;
  /** Newest first, so that going back to other modes shows something at once. */
  const [results, setResults] = useState<Result[]>([]);
  /** The position that the stops are for. It stays the same object until the device has moved. */
  const [position, setPosition] = useState<{ source: Source; here: LatLon }>();
  const [error, setError] = useState<string>();
  const [locationFailed, setLocationFailed] = useState(false);
  const [loading, setLoading] = useState(false);
  const [now, setNow] = useState(Date.now);
  const running = useRef<Run>(undefined);
  const latestStart = useRef<(restart: boolean) => void>(undefined);
  const used = useRef<{ source: Source; here: LatLon }>(undefined);

  const moveTo = useCallback((here: LatLon) => {
    if (used.current?.source === source && used.current.here === here) return;
    used.current = { source, here };
    setPosition(used.current);
    // Results for another place would be misleading.
    setResults((old) => old.filter((r) => r.source === source && r.here === here));
  }, [source]);

  /** Loads again if `check` finds that the device is no longer at `here`. */
  const follow = useCallback((here: LatLon, check: () => Promise<LatLon>) => {
    check().then((next) => {
      const isUsed = used.current?.source === source && used.current.here === here;
      if (next === here || !isUsed || !latestStart.current) return;
      moveTo(next);
      latestStart.current(true);
    }, () => {}); // the old position has to do
  }, [source, moveTo]);

  /** Shows what was on screen when the app was last used. */
  const restored = useRef<Promise<void>>(undefined);
  const restore = useCallback(async () => {
    if (demo) return;
    const saved = await readSaved();
    if (!saved || used.current || JSON.stringify(saved.place) !== JSON.stringify(place)) return;
    const here = place ?? saved.here;
    moveTo(here);
    setResults(saved.results.map((r) => ({ ...r, source, here })));
  }, [demo, place, source, moveTo]);

  /** Does nothing while already loading the same, unless `restart` is set. */
  const start = useCallback(async (restart: boolean) => {
    const last = running.current;
    if (last?.source === source && last.key === wantedKey && !restart) return;
    const run: Run = { source, key: wantedKey };
    running.current = run; // replaces any other load
    const isCurrent = () => running.current === run;

    const loadAt = async (here: LatLon) => {
      moveTo(here);
      // Buses need more requests, so the rest do not wait for them.
      const groups: Mode[][] = [modes.filter((m) => m !== 'bus'), modes.filter((m) => m === 'bus')];
      const outcomes = await Promise.allSettled(
        groups.filter((group) => group.length > 0).map(async (group) => {
          const { nearby, updatedAt } = await source.load(here, group, stopsEach, timetable);
          if (!isCurrent() || used.current?.here !== here) return;
          const fresh = group.map((mode): Result => (
            { source, here, mode, stopsEach, updatedAt, nearby: nearby.filter((n) => n.mode === mode) }
          ));
          const isSame = (r: Result) => r.stopsEach === stopsEach && group.includes(r.mode);
          setNow(Date.now());
          setResults((old) => [...fresh, ...old.filter((r) => r.here === here && !isSame(r))]);
        }),
      );
      const failed = outcomes.find((o) => o.status === 'rejected');
      if (failed) throw failed.reason;
    };

    setLoading(true);
    try {
      await (restored.current ??= restore());
      if (!isCurrent()) return;
      if (demo || place) {
        await loadAt(place ?? DEMO_HERE);
      } else {
        const known = used.current?.source === source ? used.current.here : undefined;
        const { here, check } = await locate(known);
        if (!isCurrent()) return; // spare the requests if replaced
        // Nothing waits for this, because a new fix can take long or never come.
        if (check) follow(here, check);
        await loadAt(here);
      }
      if (!isCurrent()) return;
      setError(undefined);
      setLocationFailed(false);
    } catch (e) {
      if (!isCurrent()) return;
      if (e instanceof LocationError && e.denied) {
        // Do not go on using or keeping a location that may no longer be known.
        used.current = undefined;
        setPosition(undefined);
        setResults([]);
        writeSaved(undefined);
      }
      setLocationFailed(e instanceof LocationError);
      setError((e as Error).message); // earlier results stay on screen
    } finally {
      if (isCurrent()) {
        setNow(Date.now());
        setLoading(false);
        running.current = undefined;
      }
    }
  }, [source, wantedKey, moveTo, follow, restore]); // `modes` may be a new array with the same modes
  const refresh = useCallback(() => start(false), [start]);
  useEffect(() => {
    latestStart.current = start;
    return () => { latestStart.current = undefined; };
  }, [start]);

  useEffect(() => {
    if (demo || place) return;
    // Restart, because a request from before the permission may never finish.
    return onLocationAllowed(() => start(true));
  }, [demo, place, start]);

  useEffect(() => {
    if (demo || place || locationFailed) return;
    const timer = setInterval(() => {
      const last = used.current;
      // A load in progress checks by itself.
      if (AppState.currentState !== 'active' || running.current || last?.source !== source) return;
      follow(last.here, () => measure(last.here));
    }, MOVE_CHECK_MS);
    return () => clearInterval(timer);
  }, [demo, place, locationFailed, source, follow]);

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

  const here = position?.source === source ? position.here : undefined;
  const usable = useMemo(
    () => results.filter((r) => r.source === source && r.here === here),
    [results, source, here],
  );
  useEffect(() => {
    if (demo || !here || usable.length === 0) return;
    writeSaved({
      place,
      here: { lat: here.lat, lon: here.lon },
      results: usable.filter((r) => !r.nearby.some((n) => n.error)).map(({ mode, stopsEach, nearby, updatedAt }) => ({ mode, stopsEach, nearby, updatedAt })),
    });
  }, [demo, here, place, usable]);
  const shown = useMemo(
    () => whatToShow(usable, demo ? undefined : here, modes, stopsEach, now),
    [usable, demo, here, wantedKey, now],
  );

  return {
    nearby: shown.nearby.length > 0 || shown.complete ? shown.nearby : undefined,
    updatedAt: shown.updatedAt,
    /** Whether `nearby` is everything asked for, not just part of it. */
    complete: shown.complete,
    error,
    locationFailed,
    loading,
    now,
    refresh,
  };
}
