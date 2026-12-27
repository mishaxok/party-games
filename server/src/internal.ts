import { createServer } from 'node:http';
import { METRICS_CONTENT_TYPE, type Metrics } from './metrics.js';
import type { RoomStats } from './core/socket.js';

/**
 * The internal HTTP server: never published through Cloudflare, reachable only inside
 * the container and the Docker networks it is on.
 *   GET /status  — how busy the server is; scripts/deploy.sh waits for zero rooms.
 *   GET /metrics — the same numbers and counters for Prometheus (metrics.ts).
 * Only numbers: no room codes, names or anything else about the players.
 */
export function createInternalServer(rooms: RoomStats, metrics: Metrics) {
  const gauges = () => ({
    rooms: rooms.rooms(),
    roundsInProgress: rooms.roundsInProgress(),
    playersOnline: rooms.playersOnline(),
  });
  return createServer((req, res) => {
    if (req.method === 'GET' && req.url === '/status') {
      res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
      res.end(JSON.stringify(gauges()));
      return;
    }
    if (req.method === 'GET' && req.url === '/metrics') {
      res.writeHead(200, { 'Content-Type': METRICS_CONTENT_TYPE, 'Cache-Control': 'no-store' });
      res.end(metrics.render(gauges()));
      return;
    }
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Not found');
  });
}
