// Shows one stop's next departures, in both directions, on an LED panel.
//   node sign/main.ts [config.json] [--preview] [--once]
import { readFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import type { Departure } from '../core/types.ts';
import { openMatrix, toAnsi, type Display } from './displays.ts';
import { renderAddress, renderDepartures, renderMessage } from './render.ts';
import { checkConfig, loadDepartures, refreshSeconds, type SignConfig } from './source.ts';

const REDRAW_MS = 5_000;

async function main() {
  const { values: flags, positionals } = parseArgs({
    allowPositionals: true,
    options: { preview: { type: 'boolean' }, once: { type: 'boolean' } },
  });
  const path = positionals[0] ?? new URL('./config.json', import.meta.url);
  const config: SignConfig = JSON.parse(readFileSync(path, 'utf8'));
  checkConfig(config, process.env);

  const { cols = 64, rows = 32, chain = 1, stacked = false } = config.panel ?? {};
  const size = stacked ? { width: (cols * chain) / 2, height: rows * 2 } : { width: cols * chain, height: rows };
  const { stops, labels, colors } = config;
  const options = { ...size, stops: stops.length > 1 ? stops : undefined, labels, colors };

  if (flags.once) {
    const departures = await loadDepartures(config, process.env);
    process.stdout.write(toAnsi(renderDepartures(departures, Date.now(), options)));
    return;
  }

  const show: Display = flags.preview
    ? (frame) => process.stdout.write('\x1b[H\x1b[2J' + toAnsi(frame))
    : await openMatrix(config.panel);
  const refreshMs = refreshSeconds(config) * 1000;
  // Predictions keep counting down through a short outage, then stop being trusted.
  const staleMs = Math.max(10 * 60_000, refreshMs * 2);
  let departures: Departure[] = [];
  let loadedAt: number | undefined;

  const redraw = () => {
    const now = Date.now();
    if (loadedAt === undefined) show(renderMessage(['Loading'], size));
    else if (now - loadedAt > staleMs) show(renderMessage(['No', 'connection'], size));
    else if (config.showAddress && now % 60_000 < REDRAW_MS) show(renderAddress(size));
    else show(renderDepartures(departures, now, options));
  };
  const refresh = async () => {
    try {
      departures = await loadDepartures(config, process.env);
      loadedAt = Date.now();
    } catch (e) {
      console.error(new Date().toISOString(), (e as Error).message);
      loadedAt ??= 0; // never loaded: show "No connection", not "Loading"
    }
    redraw();
    setTimeout(refresh, refreshMs);
  };

  redraw();
  setInterval(redraw, REDRAW_MS);
  await refresh();
}

main().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
