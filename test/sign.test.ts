import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import type { Departure } from '../core/types.ts';
import { textColumns } from '../sign/font.ts';
import { renderAddress, renderDepartures, renderMessage, type Frame } from '../sign/render.ts';
import { checkConfig, refreshSeconds } from '../sign/source.ts';

const NOW = 1_800_000_000_000;
const SIZE = { width: 64, height: 32 };
const dep = (direction: string, destination: string, minutes: number, extra = {}): Departure => ({
  mode: 'train', route: '', destination, direction, stopId: direction, realtime: true,
  time: NOW + minutes * 60_000 + 1, color: '#ff0000', ...extra,
});
/** Whether `text` is drawn on the given text line, starting at the left edge. */
const startsWith = (f: Frame, line: number, text: string) =>
  textColumns(text).slice(0, f.width).every((column, x) =>
    [0, 1, 2, 3, 4, 5, 6].every((y) =>
      Boolean((column >> y) & 1) === f.pixels[(line * 8 + y) * f.width + x] > 0));

test('each direction gets a label and its next departures', () => {
  const f = renderDepartures(
    [dep('South', 'Millbrae', 9), dep('North', 'Antioch', 3), dep('North', 'Richmond', 12)],
    NOW, { ...SIZE });
  assert.ok(startsWith(f, 0, 'North'));
  assert.ok(startsWith(f, 1, '3'));
  assert.ok(startsWith(f, 2, 'Millbrae')); // one destination: name it
  assert.ok(startsWith(f, 3, '9'));
});

test('labels can be overridden', () => {
  const f = renderDepartures([dep('North', 'Antioch', 3)], NOW,
    { ...SIZE, labels: { North: 'East Bay' } });
  assert.ok(startsWith(f, 0, 'East Bay'));
});

test('empty and undrawable input still gives a frame', () => {
  assert.ok(startsWith(renderDepartures([], NOW, { ...SIZE }), 0, 'No'));
  assert.equal(renderMessage(['日本 ~ a very long line that runs off'], SIZE).pixels.length, 64 * 32);
});

test('near-black line colours are replaced', () => {
  const f = renderDepartures([dep('North', 'X', 3, { color: '#000000' })], NOW, { ...SIZE });
  assert.ok(startsWith(f, 1, '3'));
});

const LARGE = { width: 128, height: 64 };
/** The columns that are lit in some rows, to see where things are. */
const lit = (f: Frame, top: number, bottom: number) =>
  [...Array(f.width).keys()].filter((x) =>
    [...Array(bottom - top).keys()].some((y) => f.pixels[(top + y) * f.width + x]));

test('a large sign shows three large times for each stop, in the order given', () => {
  const at = (stopId: string, minutes: number) => dep('', 'X', minutes, { stopId, color: undefined });
  const options = { ...LARGE, stops: ['2', '1'], labels: { 1: 'One', 2: 'Two' }, colors: { 1: '#00ff00', 2: '#0000ff' } };
  const f = renderDepartures([at('1', 2), ...[88, 88, 88, 88, 120].map((m) => at('2', m))], NOW, options);
  assert.deepEqual(new Set(f.pixels.slice(0, 32 * 128)), new Set([0, 0x0000ff]));
  assert.deepEqual(new Set(f.pixels.slice(32 * 128)), new Set([0, 0x00ff00]));
  const columns = lit(f, 10, 31);
  assert.equal(columns.length, 3 * 2 * 15);
  assert.deepEqual([columns[0], columns.at(-1)], [1, 125]);
});

test('a named stop keeps its place when it has no departures', () => {
  const f = renderDepartures([dep('', 'X', 5, { stopId: '2' })], NOW,
    { ...LARGE, stops: ['1', '2'], labels: { 1: 'One', 2: 'Two' } });
  assert.ok(lit(f, 0, 8).length > 0);
  assert.equal(lit(f, 9, 32).length, 0);
  assert.ok(lit(f, 42, 63).length > 0);
});

test('the address fits on small and large signs', () => {
  for (const size of [SIZE, LARGE]) {
    const columns = lit(renderAddress(size), 0, size.height);
    assert.ok(columns[0] > 0 && columns.at(-1)! < size.width - 1);
  }
});

test('config mistakes are explained', () => {
  assert.throws(() => checkConfig({ source: '511', stops: ['1'], agency: 'SF' }, {}), /API_KEY_511/);
  assert.throws(() => checkConfig({ source: 'bart', stops: [] }, {}), /stops/);
  assert.throws(() => checkConfig({ source: 'bart', stops: ['16TH'], panel: { chain: 3, stacked: true } }, {}), /even/);
  checkConfig({ source: 'bart', stops: ['16TH'] }, {});
});

test('two 511 stops stay under 60 requests an hour', () => {
  const s = refreshSeconds({ source: '511', stops: ['1', '2'], agency: 'SF' });
  assert.ok((3600 / s) * 2 < 60);
});

test('example configs are valid', () => {
  const dir = new URL('../sign/examples/', import.meta.url);
  for (const file of readdirSync(dir)) {
    checkConfig(JSON.parse(readFileSync(new URL(file, dir), 'utf8')),
      { API_KEY_511: 'x', TRANSITLAND_API_KEY: 'x' });
  }
});
