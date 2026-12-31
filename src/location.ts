import * as Location from 'expo-location';
import { MOVED_METERS, settle } from '../core/moved.ts';
import type { LatLon } from '../core/types.ts';

/** A position this recent needs no checking, if it is exact enough. Nobody walks far in this time. */
const RECENT_MS = 15_000;

/** When the newest position so far was measured. */
let newestAt = 0;

export class LocationError extends Error {
  denied: boolean;

  constructor(message: string, denied = false) {
    super(message);
    this.denied = denied;
  }
}

const toFix = ({ coords }: Location.LocationObject) => ({
  lat: coords.latitude,
  lon: coords.longitude,
  accuracy: coords.accuracy,
});

const FIX_OPTIONS = {
  // Within about 100 m. It is faster than the best, and saves battery.
  accuracy: Location.Accuracy.Balanced,
  // Only for browsers, where Expo otherwise accepts a position of any age.
  maximumAge: RECENT_MS,
};

/**
 * Takes a new fix, which can take seconds. Gives `used` itself if that will still do.
 * Needs the permission that `locate` asks for.
 */
export async function measure(used: LatLon | undefined): Promise<LatLon> {
  const fix = await Location.getCurrentPositionAsync(FIX_OPTIONS);
  newestAt = Math.max(newestAt, fix.timestamp);
  return settle(used, toFix(fix));
}

/**
 * Where to look for stops. Waits for a new fix only when there is nothing to go by.
 * Otherwise `check` takes one meanwhile, and gives `here` itself if that will still do.
 * `used` is the position used last.
 */
export async function locate(
  used: LatLon | undefined,
): Promise<{ here: LatLon; check?: () => Promise<LatLon> }> {
  try {
    const { status } = await Location.requestForegroundPermissionsAsync();
    if (status !== Location.PermissionStatus.GRANTED) {
      throw new LocationError('Allow location access to see the stops near you, or enter an address.', true);
    }
    const known = await Location.getLastKnownPositionAsync().catch(() => null);
    // One from before `used` was measured would move us back.
    const last = known && (!used || known.timestamp >= newestAt) ? known : null;
    const here = last ? settle(used, toFix(last)) : used;
    if (!here) return { here: await measure(undefined) };
    const isExact = (last?.coords.accuracy ?? Infinity) <= MOVED_METERS;
    if (last && isExact && Date.now() - last.timestamp < RECENT_MS) return { here };
    return { here, check: () => measure(here) };
  } catch (e) {
    if (e instanceof LocationError) throw e;
    throw new LocationError('Could not find your location. Try again, or enter an address.');
  }
}
