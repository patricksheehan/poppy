// Times how long the server takes to answer the widget when nothing is cached, for trying
// out ways to make it faster. Runs the code in this folder and core/ on this computer.
//
//   npm run bench -- --record   asks Transitland, and keeps its answers and how long they took
//   npm run bench               replays those: the same each time, and costs no requests
//   npm run bench -- --live     asks Transitland again, to confirm an improvement
//   npm run bench -- --live --feed   the trial in liveFeed.ts: each place again, once the server
//                                    has the live feed and the stops' timetables (about 80 requests)
//
// Also: --place Powell, --mode bus, --stops 4 (as the large widget), --runs 5, and --delay 300, which replays
// with every answer taking 300 ms, to compare only how many must wait for each other.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { setTimeout as sleep } from 'node:timers/promises';
import { parseArgs } from 'node:util';
import { MODES } from '../core/types.ts';
import { setUp } from './local.ts';

/** Around San Francisco: street stops, stations under ground, and the ends of lines. */
const ALL_PLACES: [name: string, lat: number, lon: number][] = [
  ['Church & Duboce', 37.7694, -122.4292],
  ['9th & Irving', 37.7642, -122.4663],
  ['Balboa Park', 37.7213, -122.4473],
  ['Powell', 37.7844, -122.408],
  ['Castro', 37.7626, -122.4352],
  ['Embarcadero', 37.7929, -122.3969],
  ['4th & King', 37.7763, -122.3942],
  ['Taraval & 30th', 37.7423, -122.4897],
];
/** What 511 gives with a key. Transitland passes it on. */
const FEED_URL = 'https://transit.land/api/v2/rest/feeds/f-sf~bay~area~rg~rt/download_latest_rt/trip_updates.pb';
const MAX_STOPS = 6; // the server's limit

interface Recording {
  /** The clock is set back to this, or the departures would be in the past. */
  at: number;
  answers: Record<string, { body: string; ms: number }>;
}

interface Run {
  ms: number;
  requests: number;
  /** How many times it had to wait for answers before it could ask for more. */
  rounds: number;
  stops: string[];
}

const { values: options } = parseArgs({
  options: {
    record: { type: 'boolean', default: false },
    live: { type: 'boolean', default: false },
    feed: { type: 'boolean', default: false },
    mode: { type: 'string', default: 'lightRail' },
    stops: { type: 'string', default: '2' },
    runs: { type: 'string', default: '1' },
    delay: { type: 'string' },
    place: { type: 'string' },
  },
});
const PLACES = ALL_PLACES.filter(([name]) => !options.place || name.includes(options.place));
const stopsEach = wholeNumber('stops', options.stops, 1, MAX_STOPS);
const runs = wholeNumber('runs', options.runs, 1, 100);
const delay = options.delay === undefined ? undefined : wholeNumber('delay', options.delay, 0, 10_000);
if (!MODES.some((mode) => mode === options.mode)) fail(`--mode is one of ${MODES.join(', ')}.`);
if (options.record && options.live) fail('Choose --record or --live.');
if (PLACES.length === 0 || (options.place && options.record)) fail('--place is part of a name in bench.ts, and not for --record.');
if (options.feed && !options.live) fail('--feed is only for --live.');
if (delay !== undefined && (options.record || options.live)) fail('--delay is only for replaying.');

const folder = new URL('.bench/', import.meta.url);
const file = new URL(`${options.mode}-${stopsEach}.json`, folder);
const realFetch = globalThis.fetch;
const realNow = Date.now;
const asksTransitland = options.record || options.live;
const key = asksTransitland ? readKey() : 'none';
const recording = asksTransitland ? { at: realNow(), answers: {} } : readRecording();

const feedEnv = { TRANSITLAND_API_KEY: key, FEED_URL };
const stored = new Map<string, any>();
let asked = 0; // of Transitland itself
if (options.record) {
  for (const [name, lat, lon] of PLACES) {
    await time(name, lat, lon, stopsEach, record);
  }
  mkdirSync(folder, { recursive: true });
  writeFileSync(file, JSON.stringify(recording));
  console.log(`Recorded ${asked} requests to Transitland.\n`);
}

const all: number[] = [];
console.log(`${'ms'.padStart(6)} ${'requests'.padStart(9)} ${'rounds'.padStart(7)}  place`);
for (const [name, lat, lon] of PLACES) {
  const results: Run[] = [];
  if (options.feed) await prepare(name, lat, lon);
  for (let i = 0; i < runs; i++) {
    results.push(await time(name, lat, lon, stopsEach, options.live ? ask : replay));
  }
  const times = results.map((r) => r.ms);
  all.push(...times);
  const { requests, rounds, stops } = results[0];
  console.log(
    `${Math.round(median(times))}`.padStart(6), `${requests}`.padStart(9), `${rounds}`.padStart(7),
    ` ${name}: ${stops.join(', ') || 'no stops'}`,
  );
}
console.log(`\nMedian ${Math.round(median(all))} ms, slowest ${Math.round(Math.max(...all))} ms.`);
console.log('This leaves out finding the location, and the way from the phone to the server and back.');
if (options.live) console.log(`Used ${asked} requests to Transitland.`);

/** Has the server get what it would have by the second visit. */
async function prepare(name: string, lat: number, lon: number): Promise<void> {
  let waiting = 0;
  globalThis.fetch = (input) => {
    waiting++;
    return ask('', String(input)).finally(() => waiting--);
  };
  const { get, cache } = setUp(true, feedEnv, stored);
  await get(`/nearby?lat=${lat}&lon=${lon}&modes=${options.mode}&stops=${stopsEach}`);
  await cache.alarm();
  while (waiting > 0) await sleep(50); // the timetables, which big stations take longer for
  await sleep(200);
  globalThis.fetch = realFetch;
  for (const key of stored.keys()) if (key.startsWith('/')) stored.delete(key); // the usual answers
}

/** One answer from a server that has nothing cached, or with --feed only what that keeps. Any failure ends the program. */
async function time(
  name: string,
  lat: number,
  lon: number,
  stops: number,
  answer: (path: string, url: string) => Promise<Response>,
): Promise<Run> {
  const { get } = options.feed ? setUp(true, feedEnv, stored) : setUp(true, { TRANSITLAND_API_KEY: key });
  let requests = 0;
  let rounds = 0;
  let waiting = 0;
  let problem: string | undefined;
  globalThis.fetch = async (input) => {
    const url = String(input);
    requests++;
    if (waiting++ === 0) rounds++;
    try {
      const { pathname, search } = new URL(url);
      return await answer(pathname + search, url);
    } catch (e) {
      problem ??= (e as Error).message; // the server would only say that there was no answer
      throw e;
    } finally {
      waiting--;
    }
  };
  const start = performance.now();
  if (!asksTransitland || options.record) Date.now = () => recording.at + performance.now() - start;
  try {
    const response = await get(`/nearby?lat=${lat}&lon=${lon}&modes=${options.mode}&stops=${stops}`);
    const json: any = await response.json();
    const ms = performance.now() - start;
    problem ??= json.error ?? json.modes.find((m: any) => m.error)?.error;
    if (problem) fail(`${name}: ${problem}`);
    return { ms, requests, rounds, stops: json.modes.flatMap((m: any) => (m.stop ? [m.stop.name + (m.rows.length > 0 ? '' : ' (no times)')] : [])) };
  } finally {
    globalThis.fetch = realFetch;
    Date.now = realNow;
  }
}

async function ask(_path: string, url: string): Promise<Response> {
  asked++;
  const response = await realFetch(url, { headers: { apikey: key }, signal: AbortSignal.timeout(12_000) });
  if (!response.ok) throw new Error(`Transitland returned ${response.status}`);
  return response;
}

async function record(path: string, url: string): Promise<Response> {
  const known = recording.answers[path];
  if (known) return new Response(known.body);
  const start = performance.now();
  const body = await (await ask(path, url)).text();
  recording.answers[path] = { body, ms: performance.now() - start };
  return new Response(body);
}

async function replay(path: string): Promise<Response> {
  const known = recording.answers[path];
  if (!known) throw new Error(`the recording lacks ${path}. Run this again with --record.`);
  await sleep(delay ?? known.ms);
  return new Response(known.body);
}

function readRecording(): Recording {
  try {
    return JSON.parse(readFileSync(file, 'utf8'));
  } catch {
    return fail('Nothing is recorded for this mode and number of stops. Run this once with --record.');
  }
}

function readKey(): string {
  try {
    process.loadEnvFile(new URL('../.env', import.meta.url));
  } catch {} // it may be set without the file
  return process.env.TRANSITLAND_API_KEY || fail('Put TRANSITLAND_API_KEY in .env. See .env.example.');
}

function wholeNumber(name: string, text: string, min: number, max: number): number {
  const number = Number(text);
  return Number.isInteger(number) && number >= min && number <= max
    ? number
    : fail(`--${name} is a whole number from ${min} to ${max}.`);
}

function median(numbers: number[]): number {
  const sorted = numbers.toSorted((a, b) => a - b);
  const middle = sorted.length >> 1;
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

function fail(message: string): never {
  console.error(message);
  process.exit(1);
  throw new Error(message); // never reached, but Cloudflare's types do not know that
}
