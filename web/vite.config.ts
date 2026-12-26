import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  // Small files stay files: as data: links in the CSS the Content-Security-Policy would block them (fonts).
  build: { assetsInlineLimit: 0 },
  server: {
    port: 5173,
    // In dev, the page is served by Vite (5173) but Socket.IO lives on the
    // Node server (3000). The proxy forwards /socket.io and /api there, so the browser
    // only ever talks to one origin — same as in production.
    proxy: {
      '/socket.io': { target: 'http://localhost:3000', ws: true },
      '/api': 'http://localhost:3000',
    },
  },
});
