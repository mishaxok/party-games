import { expect } from '@playwright/test';
import { cspViolations, test } from './phones';

// Every other test checks that our own pages never break the policy (see `test` in phones.ts).
// This one checks that the policy is really on, and that such a violation would be noticed.
test('the browser does not run an injected script', async ({ page }) => {
  await page.goto('/spy');
  await expect(page.getByRole('dialog', { name: 'Как играть' })).toBeVisible();

  const ran = await page.evaluate(() => {
    const script = document.createElement('script');
    script.textContent = 'window.injected = true';
    document.body.append(script);
    return 'injected' in window;
  });
  expect(ran).toBe(false);
  await expect.poll(() => cspViolations).toEqual(['script-src-elem blocked inline on /spy']);
  cspViolations.length = 0; // expected here, so not a failure
});
