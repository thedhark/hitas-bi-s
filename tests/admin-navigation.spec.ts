import { test, expect } from '@playwright/test';

test('admin settings does not enter a render loop and still allows module navigation', async ({ page }) => {
  const consoleErrors: string[] = [];

  page.on('console', (message) => {
    if (message.type() === 'error') {
      consoleErrors.push(message.text());
    }
  });

  await page.goto('/login');
  await page.getByRole('textbox', { name: 'Work email' }).fill('admin@hitas.app');
  await page.getByRole('textbox', { name: 'Password' }).fill('admin123');
  await page.getByRole('button', { name: 'Log in' }).click();

  await page.waitForURL(/\/dashboard$/);
  await page.getByRole('link', { name: 'Admin Settings' }).click();

  await page.waitForURL(/\/admin$/);
  await expect(page.getByRole('heading', { name: 'Admin Settings' })).toBeVisible();

  await page.getByRole('button', { name: 'Hospital Configuration' }).click();
  await page.waitForURL(/\/admin#hospital$/);
  await expect(page.getByText('Generated ID Preview')).toBeVisible();

  expect(
    consoleErrors.some((message) => message.includes('Maximum update depth exceeded'))
  ).toBeFalsy();

  await page.getByRole('link', { name: 'Patients' }).click();
  await page.waitForURL(/\/patients$/);
  await expect(page.getByRole('heading', { name: 'Patients', exact: true })).toBeVisible();
});
