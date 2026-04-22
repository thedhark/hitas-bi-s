import { test, expect, Page } from '@playwright/test';

// ─── Helper: Seed a user into localStorage and navigate ───
async function loginAsRole(page: Page, role: string, name: string = 'Test User') {
    const storageKey = 'hitasbi_dataStore_v31_mock_sync';

    // Build a minimal user object for the role
    const user = {
        id: `TEST-${role.replace(/\s+/g, '-').toUpperCase()}`,
        name,
        email: `${role.toLowerCase().replace(/\s+/g, '')}@test.com`,
        password: 'test',
        role,
        status: 'active',
        joinDate: 'Jan 1, 2026',
    };

    // Inject a minimal state into localStorage with this user already logged in
    await page.addInitScript(({ key, user }) => {
        const base = {
            currentUser: user,
            staff: [],
            wards: [],
            patients: [],
            drugs: [],
            appointments: [],
            admins: [user],
            departments: [],
            hospitalConfig: {
                name: "Hitas BI Children's Hospital",
                subtitle: "Test Mode",
                address: "Test",
                phone: "0",
                email: "test@test.com",
                gstin: "TEST",
                logo: "",
                primaryColor: "#2D9F6F",
                accentColor: "#E91E6D",
                contact: "0"
            },
            leaveRequests: [],
            consultations: [],
            attendance: [],
            labResults: [],
            labOrders: [],
            pharmacyOrders: [],
            invoices: [],
            surgeries: [],
            unbilledCharges: [],
            internalExpenses: [],
            tasks: [],
            salaryStructures: {},
            payrollHistory: [],
            globalPermissions: {
                'Super Admin': { dashboard: 'full', patients: 'full', appointments: 'full', billing: 'full', pharmacy: 'full', services: 'full', labs: 'full', beds: 'full', surgeries: 'full', hr: 'full', settings: 'full', reports: 'full' },
                'Admin': { dashboard: 'full', patients: 'full', appointments: 'full', billing: 'full', pharmacy: 'full', services: 'full', labs: 'full', beds: 'full', surgeries: 'full', hr: 'full', settings: 'full', reports: 'full' },
                'Doctor': { dashboard: 'none', patients: 'edit', appointments: 'edit', billing: 'none', pharmacy: 'order', services: 'order', labs: 'order', beds: 'view', surgeries: 'order', hr: 'none', settings: 'none', reports: 'none' },
                'Nurse': { dashboard: 'none', patients: 'edit', appointments: 'view', billing: 'none', pharmacy: 'view', services: 'view', labs: 'view', beds: 'edit', surgeries: 'none', hr: 'none', settings: 'none', reports: 'none' },
                'Pharmacist': { dashboard: 'none', patients: 'none', appointments: 'none', billing: 'none', pharmacy: 'full', services: 'none', labs: 'none', beds: 'none', surgeries: 'none', hr: 'none', settings: 'none', reports: 'none' },
                'Receptionist': { dashboard: 'none', patients: 'view', appointments: 'edit', billing: 'view', pharmacy: 'none', services: 'view', labs: 'view', beds: 'none', surgeries: 'none', hr: 'none', settings: 'none', reports: 'none' },
                'Lab Technician': { dashboard: 'none', patients: 'none', appointments: 'none', billing: 'none', pharmacy: 'none', services: 'full', labs: 'full', beds: 'none', surgeries: 'none', hr: 'none', settings: 'none', reports: 'none' },
                'HR Manager': { dashboard: 'edit', patients: 'none', appointments: 'none', billing: 'none', pharmacy: 'none', services: 'none', labs: 'none', beds: 'none', surgeries: 'none', hr: 'full', settings: 'none', reports: 'view' },
                'Finance Manager': { dashboard: 'full', patients: 'none', appointments: 'none', billing: 'full', pharmacy: 'none', services: 'none', labs: 'none', beds: 'none', surgeries: 'none', hr: 'none', settings: 'none', reports: 'full' },
            },
            auditLogs: [],
        };
        localStorage.setItem(key, JSON.stringify(base));
    }, { key: storageKey, user });
}

// ═══════════════════════════════════════════════════════════
// 1. ROLE-BASED ACCESS CONTROL TESTS
// ═══════════════════════════════════════════════════════════

test.describe('Role-Based Access Control', () => {

    test('Super Admin can access Dashboard', async ({ page }) => {
        await loginAsRole(page, 'Super Admin', 'Admin User');
        await page.goto('/dashboard');
        // Should NOT be redirected away
        await page.waitForURL('**/dashboard');
        await expect(page.locator('body')).not.toContainText('Sign in');
    });

    test('Super Admin can access Admin Settings', async ({ page }) => {
        await loginAsRole(page, 'Super Admin', 'Admin User');
        await page.goto('/admin');
        await page.waitForURL('**/admin');
        await expect(page.locator('body')).not.toContainText('Sign in');
    });

    test('Doctor is redirected away from Dashboard', async ({ page }) => {
        await loginAsRole(page, 'Doctor', 'Dr. Test');
        await page.goto('/dashboard');
        // Doctor has dashboard: 'none', so ProtectedRoute redirects to /workspace
        await page.waitForURL('**/workspace');
    });

    test('Doctor can access Patients page', async ({ page }) => {
        await loginAsRole(page, 'Doctor', 'Dr. Test');
        await page.goto('/patients');
        await page.waitForURL('**/patients');
        await expect(page.locator('body')).not.toContainText('Sign in');
    });

    test('Doctor can access Appointments page', async ({ page }) => {
        await loginAsRole(page, 'Doctor', 'Dr. Test');
        await page.goto('/appointments');
        await page.waitForURL('**/appointments');
    });

    test('Nurse is blocked from Billing', async ({ page }) => {
        await loginAsRole(page, 'Nurse', 'Nurse Test');
        await page.goto('/billing');
        // Nurse has billing: 'none', so should be redirected to /workspace
        await page.waitForURL('**/workspace');
    });

    test('Nurse can access Bed Management', async ({ page }) => {
        await loginAsRole(page, 'Nurse', 'Nurse Test');
        await page.goto('/beds');
        await page.waitForURL('**/beds');
    });

    test('Pharmacist is blocked from Patients page', async ({ page }) => {
        await loginAsRole(page, 'Pharmacist', 'Pharma Test');
        await page.goto('/patients');
        await page.waitForURL('**/workspace');
    });

    test('Pharmacist can access Pharmacy page', async ({ page }) => {
        await loginAsRole(page, 'Pharmacist', 'Pharma Test');
        await page.goto('/pharmacy');
        await page.waitForURL('**/pharmacy');
    });

    test('Receptionist is blocked from HR', async ({ page }) => {
        await loginAsRole(page, 'Receptionist', 'Reception Test');
        await page.goto('/hr');
        await page.waitForURL('**/workspace');
    });

    test('Lab Technician can access Labs page', async ({ page }) => {
        await loginAsRole(page, 'Lab Technician', 'Lab Test');
        await page.goto('/labs');
        await page.waitForURL('**/labs');
    });

    test('Lab Technician is blocked from everything else', async ({ page }) => {
        await loginAsRole(page, 'Lab Technician', 'Lab Test');
        await page.goto('/billing');
        await page.waitForURL('**/workspace');
    });

    test('HR Manager can access HR page', async ({ page }) => {
        await loginAsRole(page, 'HR Manager', 'HR Test');
        await page.goto('/hr');
        await page.waitForURL('**/hr');
    });

    test('HR Manager is blocked from Pharmacy', async ({ page }) => {
        await loginAsRole(page, 'HR Manager', 'HR Test');
        await page.goto('/pharmacy');
        await page.waitForURL('**/workspace');
    });

    test('Finance Manager can access Billing', async ({ page }) => {
        await loginAsRole(page, 'Finance Manager', 'Finance Test');
        await page.goto('/billing');
        await page.waitForURL('**/billing');
    });
});

// ═══════════════════════════════════════════════════════════
// 2. AUTHENTICATION TESTS
// ═══════════════════════════════════════════════════════════

test.describe('Authentication', () => {

    test('Unauthenticated user is redirected to /login', async ({ page }) => {
        // Clear any existing localStorage
        await page.addInitScript(() => localStorage.clear());
        await page.goto('/dashboard');
        await page.waitForURL('**/login');
        await expect(page.getByText('Log in to Hitas BI')).toBeVisible();
    });

    test('Login page shows error for wrong credentials', async ({ page }) => {
        await page.addInitScript(() => localStorage.clear());
        await page.goto('/login');
        await page.fill('input[type="email"]', 'wrong@email.com');
        await page.fill('input[type="password"]', 'wrongpassword');
        await page.click('button[type="submit"]');
        await expect(page.getByText('Invalid email or password')).toBeVisible();
    });
});

// ═══════════════════════════════════════════════════════════
// 3. ROLE-BASED HOME REDIRECTION TESTS
// ═══════════════════════════════════════════════════════════

test.describe('Home Redirection by Role', () => {

    test('Super Admin is redirected to /dashboard on login', async ({ page }) => {
        await loginAsRole(page, 'Super Admin');
        await page.goto('/');
        await page.waitForURL('**/dashboard');
    });

    test('Doctor is redirected to /appointments on login', async ({ page }) => {
        await loginAsRole(page, 'Doctor');
        await page.goto('/');
        await page.waitForURL('**/appointments');
    });

    test('Nurse is redirected to /patients on login', async ({ page }) => {
        await loginAsRole(page, 'Nurse');
        await page.goto('/');
        await page.waitForURL('**/patients');
    });

    test('Pharmacist is redirected to /pharmacy on login', async ({ page }) => {
        await loginAsRole(page, 'Pharmacist');
        await page.goto('/');
        await page.waitForURL('**/pharmacy');
    });

    test('Lab Technician is redirected to /labs on login', async ({ page }) => {
        await loginAsRole(page, 'Lab Technician');
        await page.goto('/');
        await page.waitForURL('**/labs');
    });

    test('Receptionist is redirected to /appointments on login', async ({ page }) => {
        await loginAsRole(page, 'Receptionist');
        await page.goto('/');
        await page.waitForURL('**/appointments');
    });

    test('HR Manager is redirected to /hr on login', async ({ page }) => {
        await loginAsRole(page, 'HR Manager');
        await page.goto('/');
        await page.waitForURL('**/hr');
    });

    test('Finance Manager is redirected to /dashboard on login', async ({ page }) => {
        await loginAsRole(page, 'Finance Manager');
        await page.goto('/');
        await page.waitForURL('**/dashboard');
    });
});
