// Runs the server on this computer, for tests and bench.ts.
import worker, { TransitCache, type Env } from './index.ts';

/** The worker with an in-memory stand-in for Cloudflare's storage, which `stored` may continue. */
export function setUp(allowed = true, limits = {}, stored = new Map<string, any>()) {
  const storage = {
    get: async (k: string) => stored.get(k),
    put: async (k: string, v: any) => void stored.set(k, v),
    delete: async (k: string) => stored.delete(k),
    list: async ({ startAfter = '', limit = Infinity }) =>
      new Map([...stored].sort(([a], [b]) => (a < b ? -1 : 1)).filter(([k]) => k > startAfter).slice(0, limit)),
    getAlarm: async () => null,
    setAlarm: async () => {},
  };
  const env = {
    TRANSITLAND_API_KEY: 'secret', ALLOWED_ORIGINS: 'https://site.example http://localhost:8081',
    MONTHLY_REQUESTS: 1000, DAILY_REQUESTS: 1000, VISITOR_DAILY_REQUESTS: 1000, VISITOR_HOURLY_REQUESTS: 1000, ...limits,
    LIMITER: { limit: async () => ({ success: allowed }) },
  } as unknown as Env;
  const cache = new TransitCache({ storage } as any, env);
  env.CACHE = {
    idFromName: () => 'id',
    get: () => ({ fetch: (url: string, init: any) => cache.fetch(new Request(url, init)) }),
  } as any;
  const get = (path: string, init?: RequestInit) =>
    worker.fetch(new Request(`https://poppy.example${path}`, init as any) as any, env);
  return { get, stored, cache };
}
