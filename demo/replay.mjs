import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const browser = await chromium.launch({executablePath: process.env.CHROMIUM_PATH || undefined});
try {
  const context = await browser.newContext({serviceWorkers: 'block'});
  await context.routeFromHAR(fileURLToPath(new URL('../examples/clean.har', import.meta.url)), {notFound: 'abort'});
  const page = await context.newPage();
  const response = await page.goto('https://demo.invalid/api/profile');
  assert.equal(response?.status(), 200);
  assert.deepEqual(await response.json(), {displayName: 'Demo Student'});
  console.log('PASS: replay returned the synthetic profile from the checked fixture.');
} finally {
  await browser.close();
}
