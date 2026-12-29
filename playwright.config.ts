import { defineConfig, devices } from '@playwright/test';

// End-to-end tests: real browsers against the built server (run `npm run build` first).
// Locally they use the installed Google Chrome; CI installs Playwright's Chromium.
// Not 3000/5173, so it never clashes with `npm run dev`. E2E_PORT: for a second copy of the repository.
const PORT = Number(process.env.E2E_PORT ?? 3200);

export default defineConfig({
  testDir: 'e2e',
  timeout: 60_000,
  fullyParallel: false,
  forbidOnly: !!process.env.CI,
  retries: 0,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: `http://localhost:${PORT}`,
    // On failure keep what is needed to see what went wrong.
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    {
      name: 'phone',
      use: {
        ...devices['Desktop Chrome'],
        viewport: { width: 390, height: 844 },
        hasTouch: true,
        locale: 'ru-RU', // the texts in the tests; other languages: i18n.spec.ts
        channel: process.env.CI ? undefined : 'chrome',
      },
    },
  ],
  webServer: {
    command: 'node server/dist/index.js',
    // A throwaway in-memory database: every run starts clean.
    env: { PORT: String(PORT), INTERNAL_PORT: String(PORT + 1), DB_PATH: ':memory:' },
    url: `http://localhost:${PORT}/health`,
    reuseExistingServer: false,
    timeout: 30_000,
  },
});
