import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import type { Departure } from '../core/types.ts';
import { textColumns } from '../sign/font.ts';
import { renderDepartures, renderMessage, type Frame } from '../sign/render.ts';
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
    NOW, { ...SIZE, groupByStop: false });
  assert.ok(startsWith(f, 0, 'North'));
  assert.ok(startsWith(f, 1, '3'));
  assert.ok(startsWith(f, 2, 'Millbrae')); // one destination: name it
  assert.ok(startsWith(f, 3, '9'));
});

test('labels can be overridden', () => {
  const f = renderDepartures([dep('North', 'Antioch', 3)], NOW,
    { ...SIZE, groupByStop: false, labels: { North: 'East Bay' } });
  assert.ok(startsWith(f, 0, 'East Bay'));
});

test('empty and undrawable input still gives a frame', () => {
  assert.ok(startsWith(renderDepartures([], NOW, { ...SIZE, groupByStop: false }), 0, 'No'));
  assert.equal(renderMessage(['日本 ~ a very long line that runs off'], SIZE).pixels.length, 64 * 32);
});

test('near-black line colours are replaced', () => {
  const f = renderDepartures([dep('North', 'X', 3, { color: '#000000' })], NOW, { ...SIZE, groupByStop: false });
  assert.ok(startsWith(f, 1, '3'));
});

test('config mistakes are explained', () => {
  assert.throws(() => checkConfig({ source: '511', stops: ['1'], agency: 'SF' }, {}), /API_KEY_511/);
  assert.throws(() => checkConfig({ source: 'bart', stops: [] }, {}), /stops/);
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
