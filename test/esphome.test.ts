import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { after, before, test } from 'node:test';
import type { Departure } from '../core/types.ts';
import { artHeader } from '../sign/esphome/art.ts';
import { renderAddress, renderDepartures, renderMessage, type Frame } from '../sign/render.ts';

const SIGN = fileURLToPath(new URL('../sign/esphome/', import.meta.url));
const SIZE = { width: 128, height: 64 };
const NOW = 1_800_000_030; // half a minute past, so not when the address shows
const COLORS = { a: '#35b0ff', b: '#ffa000' };

// Draws one frame: loaded and failed for both stops, then stop, seconds from now and live for each departure.
const PROGRAM = `
#include "poppy_sign.h"
#include <cstdlib>
int main(int argc, char **argv) {
  const long long now = atoll(argv[1]);
  std::vector<poppy::Stop> stops = {{"Ocean Beach", 0x35b0ff, {}}, {"Caltrain/Ballpark", 0xffa000, {}}};
  for (int i = 0; i < 2; i++) { stops[i].loaded_at = atoll(argv[2 + i * 2]); stops[i].failed = atoi(argv[3 + i * 2]); }
  for (int i = 6; i + 2 < argc; i += 3) stops[atoi(argv[i])].departures.push_back({now + atoll(argv[i + 1]), atoi(argv[i + 2]) != 0});
  static uint32_t pixels[64 * 128];
  poppy::draw_sign([](int x, int y, uint32_t c) { pixels[y * 128 + x] = c; }, stops, now, true);
  for (uint32_t p : pixels) printf("%u ", p);
  for (const char *t : {"2027-01-01T23:20:39Z", "2028-02-29T12:00:00.5-08:00", "x"}) printf("%lld ", (long long) poppy::parse_time(t));
}`;

let folder: string;
before(() => {
  folder = mkdtempSync(join(tmpdir(), 'poppy-'));
  writeFileSync(join(folder, 'main.cpp'), PROGRAM);
  execFileSync('g++', ['-std=c++20', '-Wall', '-Werror', '-I', SIGN, join(folder, 'main.cpp'), '-o', join(folder, 'sign')]);
});
after(() => rmSync(folder, { recursive: true }));

type Row = [stop: 0 | 1, seconds: number, live: boolean];
function run(rows: Row[], { now = NOW, loaded = [NOW, NOW], failed = [0, 0] } = {}) {
  const args = [now, loaded[0], failed[0], loaded[1], failed[1], ...rows.map(([s, t, live]) => [s, t, Number(live)])].flat();
  const numbers = execFileSync(join(folder, 'sign'), args.map(String), { encoding: 'utf8' }).trim().split(' ').map(Number);
  return { pixels: numbers.slice(0, 128 * 64), times: numbers.slice(128 * 64) };
}
const same = (pixels: number[], frame: Frame) => assert.deepEqual(pixels, [...frame.pixels]);

test('the ESPHome sign draws the same as the Pi', () => {
  const cases: Row[][] = [
    [[0, 300, true], [0, 1020, true], [0, 1620, true], [0, 2000, true], [1, 59, true], [1, 1200, false]],
    [[1, 0, true], [1, 5999, true], [1, 6000, true], [0, -1, true], [0, 700, false]], // the first is due now
    [[0, 900, true], [0, 60, true]], // out of order, and nothing the other way
    [],
  ];
  for (const rows of cases) {
    const departures = rows.map(([stop, seconds, realtime]): Departure => ({
      mode: 'bus', route: 'N', destination: '', direction: '', stopId: stop ? 'b' : 'a', realtime, time: (NOW + seconds) * 1000,
    }));
    same(run(rows).pixels, renderDepartures(departures, NOW * 1000, {
      ...SIZE, stops: ['a', 'b'], labels: { a: 'Ocean Beach', b: 'Caltrain/Ballpark' }, colors: COLORS,
    }));
  }
});

test('the ESPHome sign shows the address, and says when it has no times', () => {
  const rows: Row[] = [[0, 300, true]];
  same(run(rows, { now: NOW - 30 }).pixels, renderAddress(SIZE));
  same(run(rows, { loaded: [NOW, 0] }).pixels, renderMessage(['Loading'], SIZE));
  same(run(rows, { loaded: [NOW, 0], failed: [0, 1] }).pixels, renderMessage(['No', 'connection'], SIZE));
  same(run(rows, { loaded: [NOW, NOW - 601] }).pixels, renderMessage(['No', 'connection'], SIZE));
});

test('the ESPHome sign reads times', () => {
  assert.deepEqual(run([]).times, [Date.parse('2027-01-01T23:20:39Z') / 1000, Date.parse('2028-02-29T20:00:00Z') / 1000, 0]);
});

test('the ESPHome sign has the current font and flower', () => {
  assert.equal(readFileSync(join(SIGN, 'poppy_art.h'), 'utf8'), artHeader());
});
