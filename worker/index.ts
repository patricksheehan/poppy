// Holds the Transitland API key, so the website and app can ship without one.
// Gives only what Poppy shows, never Transitland's own answers, so it is no use as a
// free way into Transitland. Shares recent answers between users and limits what
// each may spend, to spare the monthly quota.
import { dayOf } from './budget.ts';
import type { Question } from './cache.ts';
import { parseNearby } from './requests.ts';

export { TransitCache } from './cache.ts';

export interface Env {
  TRANSITLAND_API_KEY: string;
  /** Only for tests. */
  TRANSITLAND_URL?: string;
  /** Optional: turns on liveTimes.ts. */
  API_KEY_511?: string;
  /** The files that scripts/timetables.ts makes, for liveTimes.ts. */
  TIMETABLES?: Pick<Fetcher, 'fetch'>;
  /** Only for bench.ts: where to get the same feed without that key. */
  FEED_URL?: string;
  /** Separated by spaces. */
  ALLOWED_ORIGINS: string;
  /** Requests to Transitland. See wrangler.jsonc. */
  MONTHLY_REQUESTS: number;
  DAILY_REQUESTS: number;
  VISITOR_DAILY_REQUESTS: number;
  VISITOR_HOURLY_REQUESTS: number;
  CACHE: DurableObjectNamespace;
  LIMITER: RateLimit;
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    // Browsers say which website is asking. Apps do not.
    const origin = request.headers.get('Origin');
    const refuse = (status: number, error: string) => reply(JSON.stringify({ error }), status, origin);
    if (origin !== null && !env.ALLOWED_ORIGINS.split(' ').includes(origin)) {
      return reply(JSON.stringify({ error: 'Not allowed from this website' }), 403, null);
    }
    if (request.method === 'OPTIONS') return reply(null, 204, origin);
    if (request.method !== 'GET') return refuse(405, 'Method not allowed');
    const url = new URL(request.url);
    const nearby = parseNearby(url);
    if (!nearby && url.pathname !== '/status') return refuse(404, 'Not found');

    const address = network(request.headers.get('CF-Connecting-IP') ?? 'unknown');
    const { success } = await env.LIMITER.limit({ key: address });
    if (!success) return refuse(429, 'Too many requests');

    const cache = env.CACHE.get(env.CACHE.idFromName('shared'));
    const question: Question | undefined = nearby && {
      nearby, visitor: await disguise(address, env.TRANSITLAND_API_KEY),
    };
    const answer = await (question
      ? cache.fetch('https://cache/', { method: 'POST', body: JSON.stringify(question) })
      : cache.fetch('https://cache/status'));
    return reply(answer.body, answer.status, origin);
  },
};

/** One IPv6 customer has at least a /64 of addresses, so those count as one visitor. */
export function network(ip: string): string {
  if (!ip.includes(':')) return ip;
  const [start, end = ''] = ip.split('::');
  const left = start ? start.split(':') : [];
  const right = end ? end.split(':') : [];
  const zeros = Array(Math.max(0, 8 - left.length - right.length)).fill('0');
  return [...left, ...zeros, ...right].slice(0, 4).join(':');
}

/** Differs each day, and cannot be turned back into the address without the secret. */
async function disguise(address: string, secret: string): Promise<string> {
  const text = new TextEncoder().encode(`${secret} ${dayOf(Date.now())} ${address}`);
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', text));
  return btoa(String.fromCharCode(...hash.slice(0, 12)));
}

/** `body` is JSON. */
function reply(body: BodyInit | null, status: number, origin: string | null): Response {
  return new Response(body, {
    status,
    headers: {
      'Content-Type': 'application/json',
      Vary: 'Origin',
      ...(origin !== null && {
        'Access-Control-Allow-Origin': origin,
        'Access-Control-Allow-Methods': 'GET',
      }),
    },
  });
}
