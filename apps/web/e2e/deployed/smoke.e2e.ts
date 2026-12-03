// Smoke tests of a deployed web app, without signing in (ADR-0037): the hosting, the headers that
// CloudFront adds, the caching that the deploy job sets, and the API's rejection of anonymous
// requests.
import { expect, test } from '@playwright/test';

import { expectNoSeriousAxeViolations } from '../accessibility';

test('the sign-in page loads without errors and passes axe', async ({ page }) => {
  // Content Security Policy violations and failed loads show up as console errors.
  const errors: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  page.on('pageerror', (error) => errors.push(error.message));

  const response = await page.goto('/');
  await expect(page.getByTestId('sign-in-email')).toBeVisible();
  await expectNoSeriousAxeViolations(page);
  expect(errors).toEqual([]);

  const headers = response?.headers() ?? {};
  expect(headers['content-security-policy']).toContain("default-src 'self'");
  expect(headers['strict-transport-security']).toContain('max-age=');
  expect(headers['x-frame-options']).toBe('DENY');
  expect(headers['cache-control']).toBe('no-cache');
});

test('a link to an app route opens the app', async ({ page }) => {
  const response = await page.goto('/sign-in');
  expect(response?.status()).toBe(200);
  await expect(page.getByTestId('sign-in-email')).toBeVisible();
});

test('a missing file gets an error status, not the app', async ({ request }) => {
  const response = await request.get('/assets/missing.js');
  expect(response.status()).toBeGreaterThanOrEqual(400);
});

test('the API rejects a request without a token', async ({ request }) => {
  const configResponse = await request.get('/config.json');
  expect(configResponse.headers()['cache-control']).toBe('no-cache');
  const { graphqlUrl } = (await configResponse.json()) as { graphqlUrl: string };

  const response = await request.post(graphqlUrl, { data: { query: '{ __typename }' } });
  expect(response.status()).toBe(401);
});
