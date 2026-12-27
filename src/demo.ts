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
  ];
}
