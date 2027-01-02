// Stands in for Poppy's server while the screenshots are taken: see planned.ts.
// Needs TRANSITLAND_API_KEY, or MADE_UP=1 to show the made-up times of src/demo.ts. Only for apps on this computer.
import { createServer } from 'node:http';
import { demoNearby } from '../../src/demo.ts';
import { parseNearby } from '../../worker/requests.ts';
import { createAnswerer, plannedFor, toAnswer } from './planned.ts';

const PORT = 8787; // also in serve.sh, local.sh and .github/workflows/screenshots.yml

const started = new Date();
const { date, time } = plannedFor(started);
const apiKey = process.env.TRANSITLAND_API_KEY;
const isMadeUp = Boolean(process.env.MADE_UP);
if (!apiKey && !isMadeUp) throw new Error('Set TRANSITLAND_API_KEY');

const madeUp = async (url: URL) => {
  const nearby = parseNearby(url);
  return nearby && toAnswer(demoNearby(nearby.modes, nearby.stopsEach), Date.now());
};
const answer = isMadeUp ? madeUp : createAnswerer({ apiKey: apiKey! }, started);

createServer(async (request, response) => {
  let status = 200;
  let body: unknown;
  try {
    body = await answer(new URL(request.url ?? '/', 'http://localhost'));
    if (!body) [status, body] = [404, { error: 'Not found' }];
  } catch (e) {
    [status, body] = [502, { error: (e as Error).message }];
  }
  console.log(status, request.url, status === 200 ? '' : JSON.stringify(body));
  response.writeHead(status, { 'Content-Type': 'application/json' }).end(JSON.stringify(body));
}).listen(PORT, 'localhost', () => {
  console.log(`Showing ${isMadeUp ? 'made-up times' : `what is planned for ${date} ${time}`}, on port ${PORT}`);
});
