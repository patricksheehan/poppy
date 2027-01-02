// Stands in for Poppy's server while the screenshots are taken: see planned.ts.
// Needs TRANSITLAND_API_KEY. Only for apps on this computer.
import { createServer } from 'node:http';
import { createAnswerer, plannedFor } from './planned.ts';

const PORT = 8787; // also in .github/workflows/screenshots.yml and run.sh

const apiKey = process.env.TRANSITLAND_API_KEY;
if (!apiKey) throw new Error('Set TRANSITLAND_API_KEY');
const started = new Date();
const answer = createAnswerer({ apiKey }, started);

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
  const { date, time } = plannedFor(started);
  console.log(`Showing what is planned for ${date} ${time}, on port ${PORT}`);
});
