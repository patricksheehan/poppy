import type { NearbyMode } from '../core/nearby.ts';
import type { Mode } from '../core/types.ts';

type Line = [route: string, destination: string, color: string, minutes: number[], live?: boolean];

const STOPS: [mode: Mode, name: string, distanceMeters: number, lines: Line[]][] = [
  ['lightRail', 'Church St & 16th St', 1_050, [
    ['J', 'Balboa Park', '#A96614', [4, 16, 28]],
    ['J', 'Embarcadero', '#A96614', [9, 20, 31]],
  ]],
  ['subway', '16th Street / Mission', 60, [
    ['', 'Antioch', '#FFFF33', [6, 26, 46]],
    ['', 'Berryessa/North San Jose', '#339933', [1, 21, 41]],
    ['', 'Millbrae', '#FF0000', [3, 23, 43]],
  ]],
  ['train', 'Caltrain 22nd Street', 2_600, [
    ['Local', 'San Jose Diridon', '#E31837', [12, 42, 72]],
    ['Local', 'San Francisco', '#E31837', [17, 47, 77]],
  ]],
  ['bus', 'Mission St & 16th St', 110, [
    ['14', 'Daly City BART', '#005B95', [2, 11, 19]],
    ['14', 'Ferry Plaza', '#005B95', [5, 13, 24]],
    ['22', 'Marina District', '#005B95', [8, 21, 33], false],
  ]],
  ['lightRail', 'Church Station', 1_450, [
    ['N', 'Ocean Beach', '#005B95', [3, 12, 22]],
    ['N', 'Caltrain/Ball Park', '#005B95', [6, 18, 30]],
  ]],
  ['subway', '24th Street / Mission', 1_450, [
    ['', 'Antioch', '#FFFF33', [4, 24, 44]],
    ['', 'Millbrae', '#FF0000', [5, 25, 45]],
  ]],
  ['train', 'Caltrain San Francisco', 2_900, [
    ['Local', 'San Jose Diridon', '#E31837', [7, 37, 67]],
  ]],
  ['bus', '18th St & Valencia St', 480, [
    ['33', 'Arguello & Clement', '#005B95', [6, 21, 36]],
    ['33', '25th St & Potrero', '#005B95', [10, 25, 40]],
  ]],
  ['bus', 'Folsom St & 16th St', 560, [
    ['12', 'Van Ness & Pacific', '#005B95', [4, 19, 34]],
    ['12', '24th St & Mission', '#005B95', [9, 24, 39]],
  ]],
  ['bus', 'Potrero Ave & 16th St', 1_130, [
    ['9', 'Downtown', '#005B95', [3, 15, 27]],
    ['9', 'Visitacion Valley', '#005B95', [7, 19, 31]],
  ]],
  ['ferry', 'San Francisco Ferry Terminal', 4_100, [
    ['', 'Oakland Ferry Terminal', '#4FAB47', [9, 54]],
    ['', 'Sausalito', '#CC3333', [16, 76], false],
    ['', 'Vallejo Ferry Terminal', '#F68B1F', [24, 84]],
  ]],
];

/** Made-up departures, for trying the app without an API key. */
export function demoNearby(modes: Mode[], stopsEach: number): NearbyMode[] {
  const at = (minutes: number) => Date.now() + minutes * 60_000 + 30_000;
  return modes.flatMap((wanted) =>
    STOPS.filter(([mode]) => mode === wanted).slice(0, stopsEach).map(([mode, name, distanceMeters, lines]) => ({
      mode,
      stop: { mode, name, distanceMeters, stopIds: [`demo ${name}`], routeIds: [] },
      departures: lines.flatMap(([route, destination, color, minutes, realtime = true]) =>
        minutes.map((m) => ({
          mode, route, destination, color, direction: '', stopId: 'demo', realtime,
          time: at(m),
          ...(mode === 'ferry' && !realtime && { timetableOnly: true as const }),
          scheduled: realtime ? at(m - 1) : undefined, // all a minute late
        })),
      ),
    })),
  );
}
