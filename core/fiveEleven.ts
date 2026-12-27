// 511.org covers every Bay Area agency. Free key: https://511.org/open-data/token
import { getJson } from './http.ts';
import type { Departure } from './types.ts';

/** `agency` is 511's operator code ("SF" is Muni); `stopCode` is the number on the pole. */
export async function fetch511Departures(
  agency: string,
  stopCode: string,
  apiKey: string,
): Promise<Departure[]> {
  const url = new URL('https://api.511.org/transit/StopMonitoring');
  url.searchParams.set('api_key', apiKey);
  url.searchParams.set('agency', agency);
  url.searchParams.set('stopCode', stopCode);
  url.searchParams.set('format', 'json');
  return parse511Departures(await getJson(url), stopCode);
}

export function parse511Departures(json: any, stopCode: string): Departure[] {
  if (!json.ServiceDelivery) throw new Error('511: unexpected response');
  const deliveries = [json.ServiceDelivery.StopMonitoringDelivery ?? []].flat();
  const departures: Departure[] = [];
  for (const visit of deliveries.flatMap((d: any) => d.MonitoredStopVisit ?? [])) {
    const journey = visit.MonitoredVehicleJourney;
    const call = journey?.MonitoredCall;
    const live = call?.ExpectedDepartureTime ?? call?.ExpectedArrivalTime;
    const time = Date.parse(live ?? call?.AimedDepartureTime ?? call?.AimedArrivalTime);
    if (Number.isNaN(time)) continue;
    departures.push({
      // 511 does not say what kind of vehicle it is. Only the sign uses this
      // source, and it does not show the mode.
      mode: 'bus',
      route: journey.LineRef ?? '',
      destination: call.DestinationDisplay || journey.DestinationName || '',
      direction: journey.DirectionRef ?? '',
      stopId: stopCode,
      time,
      realtime: Boolean(live),
    });
  }
  return departures;
}
