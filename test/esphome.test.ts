import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { after, before, test } from 'node:test';
import type { Departure } from '../core/types.ts';
import { artHeader } from '../sign/esphome/art.ts';
import { textColumns } from '../sign/font.ts';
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

// Draws the small sign through the LED chain and back, for a way of connecting the LEDs.
const SMALL_PROGRAM = `
#include "poppy_sign.h"
#include <cstdlib>
int main(int argc, char **argv) {
  const long long now = atoll(argv[1]);
  const poppy::LedOrder order(argv[2], argv[3]);
  const long long loaded = atoll(argv[4]);
  std::vector<poppy::Stop> stops = {{"Beach", 1, {}, loaded, !loaded}, {"Ballpark", 2, {}, loaded, !loaded}};
  const std::vector<std::string> pictures = {argv[5], argv[6]};
  for (int i = 7; i + 2 < argc; i += 3) stops[atoi(argv[i])].departures.push_back({now + atoll(argv[i + 1]), atoi(argv[i + 2]) != 0});
  std::vector<uint32_t> leds(6 * 256);
  poppy::draw_small_sign([&](int x, int y, uint32_t c) { leds.at(order.index(x, y)) = c; }, stops, now, true, pictures);
  for (int y = 0; y < 32; y++) {
    for (int x = 0; x < 48; x++) { const uint32_t c = leds.at(order.index(x, y)); printf("%c", c == 0 ? '.' : c == 1 ? 'a' : c == 2 ? 'b' : '#'); }
    printf("\\n");
  }
  for (auto [x, y] : {std::pair{0, 0}, {47, 0}, {47, 16}, {0, 16}}) printf("%d ", order.index(x, y));
  std::vector<int> used(6 * 256);
  for (int i = 0; i < 48 * 32; i++) used.at(order.index(i % 48, i / 48))++;
  for (int n : used) if (n != 1) return 1;
}`;

let folder: string;
before(() => {
  folder = mkdtempSync(join(tmpdir(), 'poppy-'));
  for (const [name, program] of [['sign', PROGRAM], ['small', SMALL_PROGRAM]]) {
    writeFileSync(join(folder, `${name}.cpp`), program);
    execFileSync('g++', ['-std=c++20', '-Wall', '-Werror', '-I', SIGN, join(folder, `${name}.cpp`), '-o', join(folder, name)]);
  }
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

function small(rows: Row[], { now = NOW, loaded = NOW, first = 'top_left', runs = 'across', pictures = ['', ''] } = {}) {
  const args = [now, first, runs, loaded, ...pictures, ...rows.map(([s, t, live]) => [s, t, Number(live)])].flat().map(String);
  const lines = execFileSync(join(folder, 'small'), args, { encoding: 'utf8' }).trim().split('\n');
  return { picture: lines.slice(0, 32), corners: lines[32].trim().split(' ').map(Number) };
}

/** What `text` looks like in the sign's font, as rows of dots. */
const dots = (text: string, dot: string) =>
  Array.from({ length: 7 }, (_, y) => textColumns(text).map((column) => ((column >> y) & 1 ? dot : '.')).join(''));

test('the small ESPHome sign fits the widest times', () => {
  const { picture } = small([
    [0, 24 * 60, true], [0, 38 * 60, true], [0, 46 * 60, true], [0, 60 * 60, true], [1, 120, true], [1, 540, true], [1, 1020, false],
  ]);
  const row = (top: number, parts: [text: string, right: number, dot: string][]) =>
    Array.from({ length: 7 }, (_, y) => {
      let line = '';
      for (const [text, right, dot] of parts) {
        const part = dots(text, dot)[y];
        assert.ok(line.length + part.length <= right, 'times overlap');
        line = line.padEnd(right - part.length, '.') + part;
      }
      assert.equal(picture[top + y], line.padEnd(48, '.'));
    });
  row(0, [['Beach', textColumns('Beach').length, 'a']]);
  row(8, [['24', 14, 'a'], ['38', 31, 'a'], ['46', 48, 'a']]);
  row(16, [['Ballpark', textColumns('Ballpark').length, 'b']]);
  row(24, [['2', 14, 'b'], ['9', 31, 'b'], ['17', 48, '#']]); // not live, so dim
});

test('the small ESPHome sign shows pictures with two times', () => {
  const pictures = ['wave', 'baseball'];
  const rows: Row[] = [[0, 28 * 60, true], [0, 40 * 60, false], [0, 50 * 60, true], [1, 120, true], [1, 540, true]];
  const { picture } = small(rows, { pictures });
  const part = (top: number, height: number, from: number, to: number) => picture.slice(top, top + height).map((row) => row.slice(from, to));
  const lit = (area: string[]) => new Set(area.join('').replaceAll('.', ''));
  // The picture, the first time and the second, with empty columns between them.
  for (const top of [0, 16]) {
    assert.deepEqual(lit(part(top, 16, 0, 13)), new Set('#'));
    for (const [from, to] of [[13, 17], [32, 37]]) assert.deepEqual(lit(part(top, 16, from, to)), new Set());
  }
  assert.deepEqual(lit(part(0, 16, 17, 32)), new Set('a'));
  assert.deepEqual(part(8, 7, 37, 48), dots('40', '#')); // not live, so dim
  assert.deepEqual(lit(part(16, 16, 17, 32)), new Set('b'));
  assert.deepEqual(part(24, 7, 43, 48), dots('9', 'b'));
  assert.equal(part(17, 14, 25, 32).join('\n'), [
    '.bbbbb.', 'bbbbbbb', 'bb...bb', '.....bb', '.....bb', '.....bb', '....bb.',
    '...bb..', '..bb...', '.bb....', '.bb....', 'bb.....', 'bbbbbbb', 'bbbbbbb',
  ].join('\n'));

  // One direction can keep its name, and so does one with an unknown picture.
  const mixed = small(rows, { pictures: ['wave', 'boat'] }).picture;
  assert.deepEqual(mixed.slice(0, 16), picture.slice(0, 16));
  assert.deepEqual(mixed.slice(16), small(rows).picture.slice(16));
});

test('the small ESPHome sign shows each message in full', () => {
  const rows: Row[] = [[0, 300, true]];
  const shows = (picture: string[], ...texts: [string, number][]) => {
    const expected = Array<string>(32).fill('.'.repeat(48));
    for (const [text, top] of texts) {
      dots(text, '#').forEach((line, y) => (expected[top + y] = line.padStart(Math.floor((48 - line.length) / 2) + line.length, '.').padEnd(48, '.')));
    }
    assert.deepEqual(picture, expected);
  };
  shows(small(rows, { now: NOW - 30 }).picture, ['Poppy', 2], ['transit', 12], ['.app', 22]);
  shows(small([]).picture, ['No', 7], ['times', 17]);
  shows(small(rows, { loaded: 0 }).picture, ['No', 7], ['signal', 17]);
});

test('the small ESPHome sign looks the same however its LEDs are connected', () => {
  const rows: Row[] = [[0, 300, true], [1, 1200, true]];
  const { picture, corners } = small(rows);
  assert.deepEqual(corners, [0, 2 * 256 + 15, 3 * 256 + 15, 5 * 256]);
  for (const first of ['top_left', 'top_right', 'bottom_left', 'bottom_right']) {
    for (const runs of ['across', 'down']) assert.deepEqual(small(rows, { first, runs }).picture, picture);
  }
  assert.deepEqual(small(rows, { first: 'bottom_right', runs: 'down' }).corners, [255 - 15, 2 * 256 + 15, 3 * 256 + 15, 5 * 256 + 240]);
});
