import { createServer } from 'node:http';
import type { SpyStats } from './spy/socket.js';

/**
 * The internal HTTP server: never published through Cloudflare, reachable only inside
 * the container and the Docker networks it is on.
 *   GET /status — how busy the server is; scripts/deploy.sh waits for zero rooms.
 * Later (stage 7) it also serves /metrics for Prometheus.
 * Only numbers: no room codes, names or anything else about the players.
 */
export function createInternalServer(spy: SpyStats) {
  return createServer((req, res) => {
    if (req.method === 'GET' && req.url === '/status') {
      res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
      res.end(
        JSON.stringify({
          rooms: spy.rooms(),
          roundsInProgress: spy.roundsInProgress(),
          playersOnline: spy.playersOnline(),
        }),
      );
      return;
    }
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Not found');
  });
}
