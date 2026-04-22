import { test, expect } from '@playwright/test';

test('Quick Login as Super Admin', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Hitas BI' })).toBeVisible();

  await page.getByRole('textbox', { name: 'Work email' }).fill('admin@hitas.local');
  await page.getByRole('textbox', { name: 'Password' }).fill('admin123');
  await page.getByRole('button', { name: 'Log in' }).click();

  await expect(page).toHaveURL(/\/dashboard$/);
  await expect(page.getByRole('heading', { name: 'Dashboard' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'System Administrator' })).toBeVisible();
});
