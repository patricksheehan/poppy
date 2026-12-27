import type { NearbyMode } from '../core/nearby.ts';
import type { Departure, Mode } from '../core/types.ts';

/** Made-up departures, for trying the app without an API key. */
export function demoNearby(): NearbyMode[] {
  const now = Date.now();
  const line = (
    mode: Mode, route: string, destination: string, color: string, minutes: number[], live = true,
  ): Departure[] =>
    minutes.map((m) => ({
      mode, route, destination, color, direction: '', stopId: 'demo', realtime: live,
      time: now + m * 60_000 + 30_000,
    }));
  const stop = (mode: Mode, name: string, distanceMeters: number) => ({
    mode, name, distanceMeters, stopIds: ['demo'],
  });
  return [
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
      stop: stop('lightRail', 'Church St & 16th St', 1_050),
      departures: [
        ...line('lightRail', 'J', 'Balboa Park', '#A96614', [4, 16, 28]),
        ...line('lightRail', 'J', 'Embarcadero', '#A96614', [9, 20, 31]),
      ],
    },
    {
      mode: 'train',
      stop: stop('train', '16th Street / Mission', 60),
      departures: [
        ...line('train', '', 'Antioch', '#FFFF33', [6, 26, 46]),
        ...line('train', '', 'Berryessa/North San Jose', '#339933', [1, 21, 41]),
        ...line('train', '', 'Millbrae', '#FF0000', [3, 23, 43]),
      ],
    },
  ];
}
