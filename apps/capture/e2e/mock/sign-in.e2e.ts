// Sign-in in a real browser against the MSW mocks (packages/client/src/mocks): any password works,
// the email decides the path.
import { expect, test } from '@playwright/test';

import { expectNoSeriousAxeViolations } from '../accessibility';

test('the owner signs in, sees the home screen and signs out', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();
  await expectNoSeriousAxeViolations(page);

  await page.getByTestId('sign-in-email').fill('owner@example.com');
  await page.getByTestId('sign-in-password').fill('any password works with the mocks');
  await page.getByTestId('sign-in-submit').click();

  await expect(page.getByTestId('home-email')).toHaveText('owner@example.com');
  await expectNoSeriousAxeViolations(page);

  // The session survives a reload, like opening the app again from the home screen.
  await page.reload();
  await expect(page.getByTestId('home-email')).toHaveText('owner@example.com');

  await page.getByTestId('sign-out').click();
  await expect(page.getByTestId('sign-in-email')).toBeVisible();
});

test('an invited user chooses a password at the first sign-in', async ({ page }) => {
  await page.goto('/');
  await page.getByTestId('sign-in-email').fill('invited@example.com');
  await page.getByTestId('sign-in-password').fill('the temporary password');
  await page.getByTestId('sign-in-submit').click();

  await expect(page.getByRole('heading', { name: 'Choose your password' })).toBeVisible();
  await expectNoSeriousAxeViolations(page);
  await page.getByTestId('new-password').fill('correct horse battery staple');
  await page.getByTestId('sign-in-submit').click();

  await expect(page.getByTestId('home-email')).toHaveText('invited@example.com');
});

test('the manifest makes the app installable', async ({ page }) => {
  await page.goto('/');
  const href = await page.locator('link[rel="manifest"]').getAttribute('href');
  expect(href).toBe('/manifest.webmanifest');
  const manifest = (await (await page.request.get(href ?? '')).json()) as {
    display: string;
    start_url: string;
    icons: { src: string; sizes: string }[];
  };
  expect(manifest.display).toBe('standalone');
  expect(manifest.start_url).toBe('/');
  // Chromium requires a 192 px and a 512 px icon (MDN, "Making PWAs installable").
  expect(manifest.icons.map(({ sizes }) => sizes)).toEqual(
    expect.arrayContaining(['192x192', '512x512']),
  );
  for (const { src } of manifest.icons) {
    const icon = await page.request.get(src);
    expect(icon.headers()['content-type']).toBe('image/png');
  }
});
