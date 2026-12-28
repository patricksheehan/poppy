import type { NearbyMode } from '../core/nearby.ts';
import type { Departure, Mode } from '../core/types.ts';

/** Made-up departures, for trying the app without an API key. */
export function demoNearby(modes: Mode[], stopsEach: number): NearbyMode[] {
  const now = Date.now();
  const line = (
    mode: Mode, route: string, destination: string, color: string, minutes: number[], live = true,
  ): Departure[] =>
    minutes.map((m) => ({
      mode, route, destination, color, direction: '', stopId: 'demo', realtime: live,
      time: now + m * 60_000 + 30_000,
      scheduled: live ? now + (m - 1) * 60_000 + 30_000 : undefined, // all a minute late
    }));
  const stop = (mode: Mode, name: string, distanceMeters: number) => ({
    mode, name, distanceMeters, stopIds: [`demo ${name}`], routeIds: [],
  });
  const all: NearbyMode[] = [
    {
      mode: 'lightRail',
      stop: stop('lightRail', 'Church St & 16th St', 1_050),
      departures: [
        ...line('lightRail', 'J', 'Balboa Park', '#A96614', [4, 16, 28]),
        ...line('lightRail', 'J', 'Embarcadero', '#A96614', [9, 20, 31]),
      ],
    },
    {
      mode: 'subway',
      stop: stop('subway', '16th Street / Mission', 60),
      departures: [
        ...line('subway', '', 'Antioch', '#FFFF33', [6, 26, 46]),
        ...line('subway', '', 'Berryessa/North San Jose', '#339933', [1, 21, 41]),
        ...line('subway', '', 'Millbrae', '#FF0000', [3, 23, 43]),
      ],
    },
    {
      mode: 'train',
      stop: stop('train', 'Caltrain 22nd Street', 2_600),
      departures: [
        ...line('train', 'Local', 'San Jose Diridon', '#E31837', [12, 42, 72]),
        ...line('train', 'Local', 'San Francisco', '#E31837', [17, 47, 77]),
      ],
    },
    {
      mode: 'bus',
      stop: stop('bus', 'Mission St & 16th St', 110),
      departures: [
        ...line('bus', '14', 'Daly City BART', '#005B95', [2, 11, 19]),
        ...line('bus', '14', 'Ferry Plaza', '#005B95', [5, 13, 24]),
        ...line('bus', '22', 'Marina District', '#005B95', [8, 21, 33], false),
      ],
    },
    {
      mode: 'lightRail',
      stop: stop('lightRail', 'Church Station', 1450),
      departures: [
        ...line('lightRail', 'N', 'Ocean Beach', '#005B95', [3, 12, 22]),
        ...line('lightRail', 'N', 'Caltrain/Ball Park', '#005B95', [6, 18, 30]),
      ],
    },
    {
      mode: 'subway',
      stop: stop('subway', '24th Street / Mission', 1450),
      departures: [
        ...line('subway', '', 'Antioch', '#FFFF33', [4, 24, 44]),
        ...line('subway', '', 'Millbrae', '#FF0000', [5, 25, 45]),
      ],
    },
    {
      mode: 'train',
      stop: stop('train', 'Caltrain San Francisco', 2900),
      departures: [
        ...line('train', 'Local', 'San Jose Diridon', '#E31837', [7, 37, 67]),
      ],
    },
    {
      mode: 'bus',
      stop: stop('bus', '18th St & Valencia St', 480),
      departures: [
        ...line('bus', '33', 'Arguello & Clement', '#005B95', [6, 21, 36]),
        ...line('bus', '33', '25th St & Potrero', '#005B95', [10, 25, 40]),
      ],
    },
    {
      mode: 'bus',
      stop: stop('bus', 'Folsom St & 16th St', 560),
      departures: [
        ...line('bus', '12', 'Van Ness & Pacific', '#005B95', [4, 19, 34]),
        ...line('bus', '12', '24th St & Mission', '#005B95', [9, 24, 39]),
      ],
    },
    {
      mode: 'bus',
      stop: stop('bus', 'Potrero Ave & 16th St', 1130),
      departures: [
        ...line('bus', '9', 'Downtown', '#005B95', [3, 15, 27]),
        ...line('bus', '9', 'Visitacion Valley', '#005B95', [7, 19, 31]),
      ],
    },
  ];
  return modes.flatMap((mode) => all.filter((n) => n.mode === mode).slice(0, stopsEach));
}
