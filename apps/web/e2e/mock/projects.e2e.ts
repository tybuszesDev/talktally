// Projects in a real browser against the MSW mocks: a project from a template, a second one that
// starts paused, the engagement editor, the dashboard skeleton, renaming and archiving. Each page
// is checked with axe.
import { expect, test, type Page } from '@playwright/test';

import { expectNoSeriousAxeViolations } from '../accessibility';

async function signIn(page: Page) {
  await page.goto('/sign-in');
  await page.getByTestId('sign-in-email').fill('owner@example.com');
  await page.getByTestId('sign-in-password').fill('any password works with the mocks');
  await page.getByTestId('sign-in-submit').click();
  await expect(page).toHaveURL(/\/projects$/);
}

async function createProject(page: Page, templateId: string, name: string) {
  await page.getByTestId('nav-projects').click();
  await page.getByTestId('new-project').click();
  await page.getByTestId(`template-${templateId}`).check();
  await page.getByTestId('project-name').fill(name);
  await page.getByTestId('create-project').click();
  await expect(page.getByRole('heading', { level: 1, name })).toBeVisible();
}

test('the owner starts projects, divides the capacity and archives one', async ({ page }) => {
  await signIn(page);
  await expect(page.getByTestId('projects-empty')).toBeVisible();
  await expectNoSeriousAxeViolations(page);

  await page.getByTestId('new-project').click();
  await expect(page.getByTestId('template-renovation')).toBeVisible();
  await expectNoSeriousAxeViolations(page);
  await page.getByTestId('template-renovation').check();
  await page.getByTestId('project-name').fill('Bathroom');
  await page.getByTestId('create-project').click();

  await expect(page.getByRole('heading', { level: 1, name: 'Bathroom' })).toBeVisible();
  await expect(page.getByTestId('project-engagement')).toHaveText(
    'Renovation template · 100% of your daily capacity',
  );
  await expect(page.getByTestId('module-routines')).toBeVisible();
  await expectNoSeriousAxeViolations(page);

  await createProject(page, 'blank', 'English');
  await expect(page.getByTestId('project-engagement')).toHaveText(
    'Blank template · Paused at 0% of your daily capacity',
  );

  await page.getByTestId('nav-projects').click();
  await page.getByTestId('change-engagement').click();
  await expect(page.getByTestId('engagement-total')).toHaveText('The shares add up to 100%.');
  const bathroom = page.getByRole('slider', { name: 'Bathroom' });
  const english = page.getByRole('slider', { name: 'English' });
  await bathroom.focus();
  for (let step = 0; step < 4; step += 1) await page.keyboard.press('PageDown');
  await expect(page.getByTestId('engagement-total')).toContainText('Remaining: 40%');
  await expect(page.getByTestId('engagement-save')).toBeDisabled();
  await expectNoSeriousAxeViolations(page);
  await english.focus();
  for (let step = 0; step < 4; step += 1) await page.keyboard.press('PageUp');
  await page.getByTestId('engagement-save').click();
  await expect(page.getByTestId('engagement-status')).toHaveText('Saved');

  await page.getByTestId('nav-projects').click();
  await expect(page.getByTestId('projects-active')).toContainText('Bathroom60%');
  await expect(page.getByTestId('projects-active')).toContainText('English40%');
  await expectNoSeriousAxeViolations(page);

  await page.getByRole('link', { name: /^English/ }).click();
  await page.getByTestId('project-settings').click();
  await page.getByTestId('rename-name').fill('English B2');
  await page.getByTestId('rename-save').click();
  await expect(page.getByTestId('rename-status')).toHaveText('Saved');
  await page.getByTestId('archive-project').click();
  await expectNoSeriousAxeViolations(page);
  await page.getByTestId('archive-confirm').click();

  await expect(page).toHaveURL(/\/projects$/);
  await expect(page.getByTestId('projects-active')).toContainText('Bathroom100%');
  await expect(page.getByTestId('projects-archived')).toContainText('English B2Archived');
});
