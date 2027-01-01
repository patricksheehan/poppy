import { minutesUntil, upcoming } from '../core/departures.ts';
import type { Departure } from '../core/types.ts';
import { LINE_HEIGHT, textColumns } from './font.ts';
import { POPPY, POPPY_SHADES } from './poppy.ts';

export interface Frame {
  width: number;
  height: number;
  /** 0xRRGGBB, row by row. */
  pixels: Uint32Array;
}

export interface RenderOptions {
  width: number;
  height: number;
  /** The two directions, top first, when each has its own stop. Otherwise go by direction. */
  stops?: string[];
  /** Overrides for the automatic labels, keyed by direction or stop. */
  labels?: Record<string, string>;
  /** "#rrggbb" for a direction's label and times, keyed like the labels. */
  colors?: Record<string, string>;
}

const AMBER = 0xffa000;
const DIM = 0x806030;
const LAVENDER = 0xc3c6f7; // the website's text color

/** From this size, text is drawn larger, to be read from the street. */
const isLarge = ({ width, height }: { width: number; height: number }) => width >= 128 && height >= 64;

/** Draws two blocks, one per direction: a label, then minutes to the next departures. */
export function renderDepartures(all: Departure[], now: number, options: RenderOptions): Frame {
  const frame = blank(options);
  const groups = new Map<string, Departure[]>();
  for (const d of upcoming(all, now)) {
    const key = options.stops ? d.stopId : d.direction;
    groups.set(key, [...(groups.get(key) ?? []), d]);
  }
  if (groups.size === 0) return renderMessage(['No', 'departures'], options);

  const large = isLarge(options);
  const blockHeight = LINE_HEIGHT * (large ? 4 : 2);
  // A named stop keeps its place while it has no departures.
  const order = options.stops?.filter((s) => groups.has(s) || options.labels?.[s]) ?? [...groups.keys()].sort();
  const keys = order.slice(0, Math.max(1, Math.floor(frame.height / blockHeight)));
  keys.forEach((key, i) => {
    const departures = groups.get(key) ?? [];
    const top = i * blockHeight;
    const chosen = options.colors?.[key];
    const colorOf = (d: Departure) => (d.realtime ? visible(chosen ?? d.color) : DIM);
    drawText(frame, options.labels?.[key] ?? labelFor(key, departures), large ? 1 : 0, top + (large ? 1 : 0), visible(chosen));
    if (large) return drawLargeTimes(frame, departures, now, top + 10, colorOf);

    let x = 0;
    for (const d of departures) {
      const text = String(minutesUntil(d.time, now));
      const width = textColumns(text).length;
      if (x + width > frame.width) break;
      drawText(frame, text, x, top + LINE_HEIGHT, colorOf(d));
      x += width + 6;
    }
    const unitX = frame.width - textColumns('min').length;
    if (x <= unitX) drawText(frame, 'min', unitX, top + LINE_HEIGHT, DIM);
  });
  return frame;
}

/** Minutes at three times the size, each in a fixed place so that they do not jump about. */
function drawLargeTimes(frame: Frame, departures: Departure[], now: number, top: number, colorOf: (d: Departure) => number) {
  const scale = 3;
  const slot = 46;
  const count = Math.floor((frame.width + 10) / slot);
  const soon = departures.filter((d) => minutesUntil(d.time, now) < 100); // two digits fit
  soon.slice(0, count).forEach((d, i) => {
    const text = String(minutesUntil(d.time, now));
    const right = frame.width - 2 - (count - 1 - i) * slot;
    drawText(frame, text, right - textColumns(text).length * scale, top, colorOf(d), scale);
  });
}

/** Tells people where to get the app. */
export function renderAddress(size: { width: number; height: number }): Frame {
  const frame = blank(size);
  const [first, second] = ['Poppy', 'transit.app'];
  const centered = (text: string, scale: number) =>
    Math.max(0, Math.floor((size.width - textColumns(text).length * scale) / 2));
  if (!isLarge(size)) {
    const top = Math.max(0, Math.floor((size.height - LINE_HEIGHT * 2) / 2));
    drawText(frame, first, centered(first, 1), top, AMBER);
    drawText(frame, second, centered(second, 1), top + LINE_HEIGHT, LAVENDER);
    return frame;
  }
  const left = Math.floor((size.width - 128) / 2);
  const top = Math.floor((size.height - 64) / 2);
  POPPY.forEach((row, y) => [...row].forEach((shade, x) => {
    if (shade !== '.') frame.pixels[(top + 3 + y) * size.width + left + 2 + x] = POPPY_SHADES[Number(shade)];
  }));
  drawText(frame, first, left + 39, top + 7, AMBER, 3);
  drawText(frame, second, centered(second, 2), top + 40, LAVENDER, 2);
  return frame;
}

export function renderMessage(lines: string[], size: { width: number; height: number }): Frame {
  const frame = blank(size);
  const scale = isLarge(size) ? 2 : 1;
  lines.forEach((line, i) => drawText(frame, line, 0, i * LINE_HEIGHT * scale, AMBER, scale));
  return frame;
}

function labelFor(key: string, departures: Departure[]): string {
  const names = new Set(departures.map((d) => `${d.route} ${d.destination}`.trim()));
  if (names.size === 1) return [...names][0];
  const destinations = new Set(departures.map((d) => d.destination));
  if (destinations.size === 1) return [...destinations][0];
  // Direction words ("North", "IB") read well; bare numbers do not.
  const direction = departures[0].direction || key;
  return /^\d*$/.test(direction) ? departures[0].destination : direction;
}

/** Near-black line colours would be invisible on LEDs. */
function visible(color?: string): number {
  const rgb = parseInt((color ?? '').replace('#', ''), 16);
  if (Number.isNaN(rgb)) return AMBER;
  const brightest = Math.max(rgb >> 16, (rgb >> 8) & 255, rgb & 255);
  return brightest < 96 ? AMBER : rgb;
}

function blank({ width, height }: { width: number; height: number }): Frame {
  return { width, height, pixels: new Uint32Array(width * height) };
}

function drawText(frame: Frame, text: string, left: number, top: number, color: number, scale = 1) {
  textColumns(text).forEach((column, i) => {
    for (let dot = 0; dot < 7 * scale * scale; dot++) {
      const dx = i * scale + (dot % scale);
      const dy = Math.floor(dot / scale);
      const x = left + dx;
      const y = top + dy;
      if ((column >> Math.floor(dy / scale)) & 1 && x < frame.width && y < frame.height) {
        frame.pixels[y * frame.width + x] = color;
      }
    }
  });
}
