import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Other ports let a second copy of the repository run next to this one (README, "Run it locally").
const WEB_PORT = Number(process.env.WEB_PORT ?? 5173);
const SERVER = `http://localhost:${process.env.PORT ?? 3000}`; // the server reads the same PORT

export default defineConfig({
  plugins: [react()],
  // Small files stay files: as data: links in the CSS the Content-Security-Policy would block them (fonts).
  build: { assetsInlineLimit: 0 },
  server: {
    port: WEB_PORT,
    strictPort: true, // taken: say so instead of quietly moving to the next one
    // In dev, the page is served by Vite (5173) but Socket.IO lives on the
    // Node server (3000). The proxy forwards /socket.io and /api there, so the browser
    // only ever talks to one origin — same as in production.
    proxy: {
      '/socket.io': { target: SERVER, ws: true },
      '/api': SERVER,
    },
  },
});
