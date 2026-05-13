import { test, expect, type Page } from '@playwright/test';

const ADMIN_EMAIL = 'admin@hitas.app';
const ADMIN_PASSWORD = 'admin123';
const ADMIN_NAME = 'System Administrator';
const USER_NAME = 'Nurse Workflow';
const USER_INITIALS = 'NW';
const SEEDED_PASSWORD = 'SeedLogin@123';
const TEMP_PASSWORD = 'TempReset@123';
const FIRST_REAL_PASSWORD = 'NurseFinal@123';
const SECOND_REAL_PASSWORD = 'NurseFinal@456';

function initialsFor(name: string) {
  return name
    .split(' ')
    .filter(Boolean)
    .filter((_, index, parts) => index === 0 || index === parts.length - 1)
    .map((part) => part[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();
}

async function login(page: Page, email: string, password: string, expectedUrl: RegExp) {
  await page.goto('/login');
  await expect(page.getByRole('heading', { name: 'Hitas BI' })).toBeVisible();
  await page.getByRole('textbox', { name: 'Work email' }).fill(email);
  await page.getByRole('textbox', { name: 'Password' }).fill(password);
  await expect(page.getByRole('button', { name: 'Log in' })).toBeEnabled({ timeout: 15000 });
  await page.getByRole('button', { name: 'Log in' }).click();
  await page.waitForURL(expectedUrl);
}

async function logout(page: Page, profileInitials: string) {
  await page.getByRole('button', { name: profileInitials }).click();
  await page.getByRole('button', { name: 'Log Out' }).click();
  await page.waitForURL(/\/login$/);
}

async function submitPasswordChange(page: Page) {
  const [response] = await Promise.all([
    page.waitForResponse((candidate) =>
      candidate.url().includes('/api/auth/change-password') && candidate.request().method() === 'POST'
    ),
    page.getByRole('button', { name: 'Save Password' }).click(),
  ]);
  return response;
}

test('tenant admin reset requires first-login password change and supports later self-service change', async ({ page }) => {
  test.slow();

  const adminInitials = initialsFor(ADMIN_NAME);
  const userEmail = `nurse.workflow.${Date.now()}@hitas.app`;

  await login(page, ADMIN_EMAIL, ADMIN_PASSWORD, /\/dashboard$/);
  await expect(page.getByRole('heading', { name: 'Dashboard' })).toBeVisible();

  await page.evaluate(async ({ email, name, seededPassword }) => {
    const response = await fetch('/api/users', {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name,
        email,
        role: 'Nurse',
        status: 'active',
        joinDate: '2026-05-01',
        password: seededPassword,
        passwordSetRequired: false
      })
    });

    const payload = await response.json().catch(() => ({}));
    if (!response.ok) {
      throw new Error(String(payload.message || 'Unable to seed test user.'));
    }
  }, { email: userEmail, name: USER_NAME, seededPassword: SEEDED_PASSWORD });

  await page.reload();
  await page.goto('/admin');
  await expect(page.getByRole('heading', { name: 'Admin Settings' })).toBeVisible();

  const userRow = page.locator('tr', { hasText: userEmail }).first();
  await expect(userRow).toBeVisible();
  await userRow.locator('button').last().click();
  await page.getByRole('button', { name: 'Edit Profile' }).click();
  await expect(page.getByRole('heading', { name: `Edit User: ${USER_NAME}` })).toBeVisible();
  await expect(page.getByText('Current Password')).toBeVisible();
  await expect(page.getByText(SEEDED_PASSWORD)).toBeVisible();
  await page.getByRole('button', { name: 'Cancel' }).click();
  await expect(page.getByRole('heading', { name: `Edit User: ${USER_NAME}` })).toHaveCount(0);

  await userRow.locator('button').last().click();
  await page.getByRole('button', { name: 'Reset Password' }).click();
  await expect(page.getByRole('heading', { name: `Reset Password: ${USER_NAME}` })).toBeVisible();
  await page.getByPlaceholder(/^Temporary password$/).fill(TEMP_PASSWORD);
  await page.getByPlaceholder(/^Confirm temporary password$/).fill(TEMP_PASSWORD);
  await page.getByRole('button', { name: 'Apply Reset' }).click();
  await expect(page.getByText(`Password reset for ${USER_NAME}. They must change it at next login.`)).toBeVisible();

  await userRow.locator('button').last().click();
  await page.getByRole('button', { name: 'Edit Profile' }).click();
  await expect(page.getByText(TEMP_PASSWORD)).toBeVisible();
  await page.getByRole('button', { name: 'Cancel' }).click();

  await logout(page, adminInitials);

  await login(page, userEmail, TEMP_PASSWORD, /\/beds$/);
  const forcedChangeModal = page.getByRole('heading', { name: 'Set Your New Password' });
  await expect(forcedChangeModal).toBeVisible();
  await expect(page.getByRole('button', { name: 'Cancel' })).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(forcedChangeModal).toBeVisible();

  await page.getByPlaceholder(/^New password$/).fill(FIRST_REAL_PASSWORD);
  await page.getByPlaceholder(/^Confirm new password$/).fill(FIRST_REAL_PASSWORD);
  const forcedSuccessResponse = await submitPasswordChange(page);
  expect(forcedSuccessResponse.ok()).toBeTruthy();
  await expect(page.getByText('Password updated. Your account is ready to use.')).toBeVisible();
  await expect(forcedChangeModal).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Bed Management' })).toBeVisible();

  await logout(page, USER_INITIALS);

  await page.goto('/login');
  await page.getByRole('textbox', { name: 'Work email' }).fill(userEmail);
  await page.getByRole('textbox', { name: 'Password' }).fill(TEMP_PASSWORD);
  await page.getByRole('button', { name: 'Log in' }).click();
  await expect(page.getByText('Invalid email or password')).toBeVisible();

  await login(page, userEmail, FIRST_REAL_PASSWORD, /\/beds$/);
  await expect(page.getByRole('heading', { name: 'Bed Management' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Set Your New Password' })).toHaveCount(0);

  await page.getByRole('button', { name: USER_INITIALS }).click();
  await page.getByRole('button', { name: 'Change Password' }).click();
  await expect(page.getByRole('heading', { name: 'Change Password' })).toBeVisible();
  await page.getByPlaceholder(/^Current password$/).fill('WrongCurrent@123');
  await page.getByPlaceholder(/^New password$/).fill(SECOND_REAL_PASSWORD);
  await page.getByPlaceholder(/^Confirm new password$/).fill(SECOND_REAL_PASSWORD);
  const selfServiceFailureResponse = await submitPasswordChange(page);
  expect(selfServiceFailureResponse.status()).toBe(401);

  await page.getByPlaceholder(/^Current password$/).fill(FIRST_REAL_PASSWORD);
  await page.getByPlaceholder(/^New password$/).fill(SECOND_REAL_PASSWORD);
  await page.getByPlaceholder(/^Confirm new password$/).fill(SECOND_REAL_PASSWORD);
  const selfServiceSuccessResponse = await submitPasswordChange(page);
  expect(selfServiceSuccessResponse.ok()).toBeTruthy();
  await expect(page.getByText('Password changed successfully.')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Change Password' })).toHaveCount(0);

  await logout(page, USER_INITIALS);

  await page.goto('/login');
  await page.getByRole('textbox', { name: 'Work email' }).fill(userEmail);
  await page.getByRole('textbox', { name: 'Password' }).fill(FIRST_REAL_PASSWORD);
  await page.getByRole('button', { name: 'Log in' }).click();
  await expect(page.getByText('Invalid email or password')).toBeVisible();

  await login(page, userEmail, SECOND_REAL_PASSWORD, /\/beds$/);
  await expect(page.getByRole('heading', { name: 'Bed Management' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Set Your New Password' })).toHaveCount(0);
});
