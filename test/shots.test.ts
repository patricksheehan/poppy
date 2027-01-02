import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createAnswerer, inSanFrancisco, plannedFor } from '../store/shots/planned.ts';

test('times in San Francisco follow daylight saving', () => {
  assert.equal(inSanFrancisco('2027-01-05', '17:10:00'), Date.parse('2027-01-06T01:10:00Z'));
  assert.equal(inSanFrancisco('2027-07-06', '17:10:00'), Date.parse('2027-07-07T00:10:00Z'));
  assert.equal(inSanFrancisco('2027-03-14', '02:30:00'), undefined); // skipped
});

test('screenshots are of the next Tuesday, at the time on this clock', () => {
  const at = new Date('2027-01-02T20:10:30Z');
  assert.deepEqual(plannedFor(at), { date: '2027-01-05', time: at.toTimeString().slice(0, 8) });
  assert.equal(plannedFor(new Date('2027-01-05T20:00:00Z')).date, '2027-01-12');
});

test('screenshots show planned departures as live ones, moved to now', async () => {
  const now = new Date('2027-01-02T20:10:30Z');
  const { date, time } = plannedFor(now);
  const then = inSanFrancisco(date, time)!;
  const asked: [string, any][] = [];
  const answer = createAnswerer({
    request: async (path, params) => {
      asked.push([path, params]);
      return {
        stops: [{
          departures: [20, 5].map((minutes) => ({
            service_date: date, stop_sequence: 1,
            departure: { scheduled_utc: new Date(then + minutes * 60_000).toISOString(), estimated_utc: null },
            trip: { trip_id: `t${minutes}`, trip_headsign: 'Millbrae', route: { route_type: 1, route_short_name: 'Red-S' } },
          })),
        }],
      };
    },
  }, now);
  const url = new URL('http://localhost/nearby?lat=37.7648&lon=-122.4240&modes=subway');
  const { modes, updatedAt } = (await answer(url, now.getTime()))!;
  assert.equal(updatedAt, now.getTime());
  assert.equal(modes[0].stop?.name, '16th Street / Mission');
  assert.deepEqual(modes[0].rows.map((r) => r.destination), ['Millbrae']);
  assert.deepEqual(
    modes[0].rows[0].departures.map((d) => [(d.time - now.getTime()) / 60_000, d.realtime]),
    [[5, true], [20, true]],
  );
  assert.ok(asked.every(([, params]) => params.service_date === date && params.start_time === time));

  const count = asked.length;
  await answer(url, now.getTime() + 60_000);
  assert.equal(asked.length, count); // costs nothing more
  assert.equal(await answer(new URL('http://localhost/other')), undefined);
});
