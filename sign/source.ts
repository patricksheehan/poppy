import { fetchBartDepartures } from '../core/bart.ts';
import { fetch511Departures } from '../core/fiveEleven.ts';
import { fetchDeparturesIfKnown } from '../core/transitland.ts';
import type { Departure } from '../core/types.ts';

export interface SignConfig {
  source: 'bart' | '511' | 'transitland';
  /** One station, or one stop for each direction. */
  stops: string[];
  /** 511 only: operator code, e.g. "SF" for Muni. */
  agency?: string;
  /** Show only these routes, e.g. ["14"]. */
  routes?: string[];
  labels?: Record<string, string>;
  /** "#rrggbb" for each direction or stop, keyed like the labels. */
  colors?: Record<string, string>;
  /** Shows poppytransit.app for 5 seconds each minute. */
  showAddress?: boolean;
  refreshSeconds?: number;
  panel?: {
    rows?: 16 | 32 | 64;
    cols?: 32 | 64;
    chain?: 1 | 2 | 3 | 4;
    /** Two rows of panels: the chain runs along the top, then back along the bottom. */
    stacked?: boolean;
    /** Percent. */
    brightness?: number;
    /** Percent, from 21:00 to 7:00. */
    nightBrightness?: number;
    /** rpi-led-matrix wiring name: "adafruit-hat", "adafruit-hat-pwm" or "regular". */
    wiring?: string;
    gpioSlowdown?: 0 | 1 | 2 | 3 | 4;
  };
}

export type Env = Record<string, string | undefined>;

interface Source {
  /** Between refreshes for each stop, to stay inside the free quota. */
  secondsPerStop: number;
  /** The environment variable with the API key, if it needs one. */
  keyName?: string;
  fetch: (stop: string, apiKey: string, config: SignConfig) => Promise<Departure[]>;
}

const SOURCES: Record<SignConfig['source'], Source> = {
  bart: { secondsPerStop: 30, fetch: fetchBartDepartures },
  '511': { // 60 requests an hour
    secondsPerStop: 65,
    keyName: 'API_KEY_511',
    fetch: (stop, apiKey, { agency }) => fetch511Departures(agency!, stop, apiKey),
  },
  transitland: { // 10,000 requests a month
    secondsPerStop: 300,
    keyName: 'TRANSITLAND_API_KEY',
    fetch: async (stop, apiKey) => (await fetchDeparturesIfKnown(stop, { apiKey })) ?? [],
  },
};

export function refreshSeconds(config: SignConfig): number {
  return config.refreshSeconds ?? SOURCES[config.source].secondsPerStop * config.stops.length;
}

export function checkConfig(config: SignConfig, env: Env): void {
  if (!(config.source in SOURCES)) {
    throw new Error('"source" must be "bart", "511" or "transitland"');
  }
  if (!Array.isArray(config.stops) || config.stops.length === 0) {
    throw new Error('"stops" must list at least one stop');
  }
  if (config.source === '511' && !config.agency) throw new Error('511 needs an "agency", e.g. "SF"');
  if (config.panel?.stacked && (config.panel.chain ?? 1) % 2) {
    throw new Error('"stacked" needs an even "chain", which counts all the panels');
  }
  const { keyName } = SOURCES[config.source];
  if (keyName && !env[keyName]) throw new Error(`Set ${keyName} to your API key`);
}

export async function loadDepartures(config: SignConfig, env: Env): Promise<Departure[]> {
  const { stops, routes } = config;
  const { keyName, fetch } = SOURCES[config.source];
  const apiKey = (keyName && env[keyName]) ?? '';
  const lists = await Promise.all(stops.map((stop) => fetch(stop, apiKey, config)));
  return lists.flat().filter((d) => !routes || routes.includes(d.route));
}
