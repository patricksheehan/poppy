import { minutesUntil, upcoming } from '../core/departures.ts';
import type { Departure } from '../core/types.ts';
import { LINE_HEIGHT, textColumns } from './font.ts';

export interface Frame {
  width: number;
  height: number;
  /** 0xRRGGBB, row by row. */
  pixels: Uint32Array;
}

export interface RenderOptions {
  width: number;
  height: number;
  /** True when the requested stops are the two directions; otherwise go by direction. */
  groupByStop: boolean;
  /** Overrides for the automatic labels, keyed by direction or stop. */
  labels?: Record<string, string>;
}

const AMBER = 0xffa000;
const DIM = 0x806030;

/** Draws two blocks, one per direction: a label, then minutes to the next departures. */
export function renderDepartures(all: Departure[], now: number, options: RenderOptions): Frame {
  const frame = blank(options);
  const groups = new Map<string, Departure[]>();
  for (const d of upcoming(all, now)) {
    const key = options.groupByStop ? d.stopId : d.direction;
    groups.set(key, [...(groups.get(key) ?? []), d]);
  }
  if (groups.size === 0) return renderMessage(['No', 'departures'], options);

  const blockHeight = LINE_HEIGHT * 2;
  const keys = [...groups.keys()].sort().slice(0, Math.max(1, Math.floor(frame.height / blockHeight)));
  keys.forEach((key, i) => {
    const departures = groups.get(key)!;
    const top = i * blockHeight;
    drawText(frame, options.labels?.[key] ?? labelFor(key, departures), 0, top, AMBER);

    let x = 0;
    for (const d of departures) {
      const text = String(minutesUntil(d.time, now));
      const width = textColumns(text).length;
      if (x + width > frame.width) break;
      drawText(frame, text, x, top + LINE_HEIGHT, d.realtime ? visible(d.color) : DIM);
      x += width + 6;
    }
    const unitX = frame.width - textColumns('min').length;
    if (x <= unitX) drawText(frame, 'min', unitX, top + LINE_HEIGHT, DIM);
  });
  return frame;
}

export function renderMessage(lines: string[], size: { width: number; height: number }): Frame {
  const frame = blank(size);
  lines.forEach((line, i) => drawText(frame, line, 0, i * LINE_HEIGHT, AMBER));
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

function drawText(frame: Frame, text: string, left: number, top: number, color: number) {
  textColumns(text).forEach((column, dx) => {
    for (let dy = 0; dy < 7; dy++) {
      const x = left + dx;
      const y = top + dy;
      if ((column >> dy) & 1 && x < frame.width && y < frame.height) {
        frame.pixels[y * frame.width + x] = color;
      }
    }
  });
}
