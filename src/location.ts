import * as Location from 'expo-location';
import { settle } from '../core/moved.ts';
import type { LatLon } from '../core/types.ts';

/** A last known position this recent needs no checking. */
const RECENT_MS = 60_000;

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

/** Takes a new fix, which can take seconds. */
async function measure(used: LatLon | undefined): Promise<LatLon> {
  // Balanced is within about 100 m. It is faster than the best, and saves battery.
  return settle(used, toFix(await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced })));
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
    const last = await Location.getLastKnownPositionAsync().catch(() => null);
    const here = last ? settle(used, toFix(last)) : used;
    if (!here) return { here: await measure(undefined) };
    if (last && Date.now() - last.timestamp < RECENT_MS) return { here };
    return { here, check: () => measure(here) };
  } catch (e) {
    if (e instanceof LocationError) throw e;
    throw new LocationError('Could not find your location. Try again, or enter an address.');
  }
}
