import { fetchBartDepartures } from '../core/bart.ts';
import { fetch511Departures } from '../core/fiveEleven.ts';
import { fetchTransitlandDepartures } from '../core/transitland.ts';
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
  refreshSeconds?: number;
  panel?: {
    rows?: 16 | 32 | 64;
    cols?: 32 | 64;
    chain?: 1 | 2 | 3 | 4;
    brightness?: number;
    /** rpi-led-matrix wiring name: "adafruit-hat", "adafruit-hat-pwm" or "regular". */
    wiring?: string;
    gpioSlowdown?: 0 | 1 | 2 | 3 | 4;
  };
}

// Seconds between refreshes for each stop, to stay inside the free quotas:
// 511 allows 60 requests an hour, Transitland 10,000 a month.
const SECONDS_PER_STOP = { bart: 30, '511': 65, transitland: 300 };

export type Env = Record<string, string | undefined>;

export function refreshSeconds(config: SignConfig): number {
  return config.refreshSeconds ?? SECONDS_PER_STOP[config.source] * config.stops.length;
}

export function checkConfig(config: SignConfig, env: Env): void {
  if (!(config.source in SECONDS_PER_STOP)) {
    throw new Error('"source" must be "bart", "511" or "transitland"');
  }
  if (!Array.isArray(config.stops) || config.stops.length === 0) {
    throw new Error('"stops" must list at least one stop');
  }
  if (config.source === '511' && !config.agency) throw new Error('511 needs an "agency", e.g. "SF"');
  const variable = { bart: undefined, '511': 'API_KEY_511', transitland: 'TRANSITLAND_API_KEY' }[
    config.source
  ];
  if (variable && !env[variable]) throw new Error(`Set ${variable} to your API key`);
}

export async function loadDepartures(
  config: SignConfig,
  env: Env,
): Promise<Departure[]> {
  const lists = await Promise.all(
    config.stops.map((stop) => {
      switch (config.source) {
        case 'bart':
          return fetchBartDepartures(stop);
        case '511':
          return fetch511Departures(config.agency!, stop, env.API_KEY_511!);
        case 'transitland':
          return fetchTransitlandDepartures(stop, { apiKey: env.TRANSITLAND_API_KEY! });
      }
    }),
  );
  const { routes } = config;
  return lists.flat().filter((d) => !routes || routes.includes(d.route));
}
