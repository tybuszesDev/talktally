// Sign-in in a real browser against the MSW mocks (packages/client/src/mocks): any password works,
// the email decides the path.
import { expect, test } from '@playwright/test';

import { expectNoSeriousAxeViolations } from '../accessibility';

test('the owner signs in, changes the dictation settings and signs out', async ({ page }) => {
  await page.goto('/');
  await expect(page).toHaveURL(/\/sign-in$/);
  await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();
  await expectNoSeriousAxeViolations(page);

  await page.getByTestId('sign-in-email').fill('owner@example.com');
  await page.getByTestId('sign-in-password').fill('any password works with the mocks');
  await page.getByTestId('sign-in-submit').click();

  await expect(page).toHaveURL(/\/projects$/);
  await page.getByTestId('nav-account').click();
  await expect(page.getByTestId('account-email')).toHaveText('owner@example.com');
  await expect(page.getByTestId('account-settings')).toBeVisible();
  await expectNoSeriousAxeViolations(page);

  await page.getByTestId('settings-time-zone').selectOption('America/New_York');
  await expect(page.getByTestId('settings-status')).toHaveText('Saved');
  await page.getByTestId('settings-dictation-language').selectOption('en-US');
  await expect(page.getByTestId('settings-status')).toHaveText('Saved');
  await expect(page.getByTestId('settings-time-zone')).toHaveValue('America/New_York');
  await expect(page.getByTestId('settings-dictation-language')).toHaveValue('en-US');
  await expectNoSeriousAxeViolations(page);

  await page.getByTestId('sign-out').click();
  await expect(page.getByTestId('sign-in-email')).toBeVisible();
});

test('an invited user chooses a password at the first sign-in', async ({ page }) => {
  await page.goto('/sign-in');
  await page.getByTestId('sign-in-email').fill('invited@example.com');
  await page.getByTestId('sign-in-password').fill('the temporary password');
  await page.getByTestId('sign-in-submit').click();

  await expect(page.getByRole('heading', { name: 'Choose your password' })).toBeVisible();
  await expectNoSeriousAxeViolations(page);
  await page.getByTestId('new-password').fill('correct horse battery staple');
  await page.getByTestId('sign-in-submit').click();

  await expect(page.getByRole('heading', { name: 'Projects' })).toBeVisible();
  await page.getByTestId('nav-account').click();
  await expect(page.getByTestId('account-email')).toHaveText('invited@example.com');
});

test('an unknown email gets an error message', async ({ page }) => {
  await page.goto('/sign-in');
  await page.getByTestId('sign-in-email').fill('nobody@example.com');
  await page.getByTestId('sign-in-password').fill('any password');
  await page.getByTestId('sign-in-submit').click();

  await expect(page.getByTestId('sign-in-error')).toBeVisible();
  await expectNoSeriousAxeViolations(page);
});
