import { expect, test, type APIRequestContext, type Page } from '@playwright/test';

const storageKey = 'hitasbi_dataStore_v31_mock_sync';

async function seedBedState(page: Page, request: APIRequestContext) {
    const user = {
            id: 'TEST-ADMIN-001',
            name: 'Bed Admin',
            email: 'bedadmin@test.com',
            password: 'test',
            role: 'Super Admin',
            status: 'active',
            joinDate: 'Jan 1, 2026'
    };

    const state = {
            currentUser: user,
            staff: [],
            wards: [
                {
                    id: 'W-1',
                    name: 'General Ward',
                    icon: 'hotel',
                    floor: '1',
                    beds: [
                        { id: 'B-101', number: '101', status: 'available' },
                        { id: 'B-102', number: '102', status: 'available' },
                        { id: 'B-103', number: '103', status: 'occupied' }
                    ]
                }
            ],
            patients: [
                {
                    id: 'PAT-ADMIT-1',
                    uhid: 'UH-ADMIT-1',
                    name: 'Test Admit',
                    age: 28,
                    gender: 'F',
                    phone: '9000000001',
                    bloodGroup: 'O+',
                    ward: '',
                    bed: '',
                    admitDate: '2026-04-01',
                    doctor: 'Dr. Bed',
                    diagnosis: 'Observation',
                    status: 'admitted',
                    vitals: { bp: '120/80', pulse: '78', temp: '98.6', spo2: '99' }
                }
            ],
            drugs: [],
            appointments: [],
            doctorAvailability: [],
            admins: [user],
            departments: [],
            hospitalConfig: {
                name: 'Hitas BI',
                hospitalCode: 'HBI',
                subtitle: 'Test Mode',
                address: 'Test Address',
                phone: '0',
                email: 'test@test.com',
                gstin: 'TEST',
                logo: null,
                primaryColor: '#10B981',
                accentColor: '#3B82F6',
                gradientStartColor: '#10B981',
                gradientEndColor: '#3B82F6',
                gradientUseSecondColor: true,
                gradientSyncWithBrand: false,
                contact: 'Test Contact'
            },
            leaveRequests: [],
            payroll: [],
            labResults: [],
            labOrders: [],
            pharmacyOrders: [],
            purchaseOrders: [],
            stockMovements: [],
            consultations: [],
            invoices: [],
            billingRecords: [],
            surgeries: [],
            unbilledCharges: [],
            internalExpenses: [],
            ledgerTransactions: [],
            insuranceClaims: [],
            hospitalAssets: [],
            tasks: [],
            messages: [],
            globalPermissions: {
                'Super Admin': {
                    dashboard: 'full',
                    patients: 'full',
                    appointments: 'full',
                    billing: 'full',
                    pharmacy: 'full',
                    services: 'full',
                    labs: 'full',
                    beds: 'full',
                    surgeries: 'full',
                    hr: 'full',
                    settings: 'full',
                    reports: 'full'
                }
            },
            auditLogs: [],
            attendance: [],
            systemAlerts: [],
            performanceTrendData: [],
            tariffMaster: [],
            surgeryTemplates: [],
            surgeryTemplateMeta: { favorites: [], recent: [] },
            labTemplates: [],
            labTemplateMeta: { favorites: [], recent: [] }
    };

    const response = await request.post('/api/state/import', { data: state });
    expect(response.ok()).toBeTruthy();
    await page.addInitScript(({ key, state }) => {
        localStorage.setItem(key, JSON.stringify(state));
    }, { key: storageKey, state });
    await page.goto('/login');
    await page.fill('input[type="email"]', user.email);
    await page.fill('input[type="password"]', user.password);
    await page.click('button[type="submit"]');
    await expect(page).not.toHaveURL(/\/login$/);
}

test.describe('Bed Management E2E', () => {
    test('occupies an available bed using patient input popup flow', async ({ page, request }) => {
        await seedBedState(page, request);
        await page.goto('/beds');

        await page.locator('button', { hasText: '101' }).first().click();
        await expect(page.getByText('Change Status')).toBeVisible();

        await page.getByRole('button', { name: /Occupy with Patient/i }).click();
        await expect(page.getByText('Occupy Bed #101')).toBeVisible();

        const patientSearch = page.getByPlaceholder('Search patient by name / UHID');
        await patientSearch.fill('Test Admit');
        await page.getByRole('option', { name: /Test Admit/i }).click();
        await page.getByRole('button', { name: /Confirm Occupancy/i }).click();

        await page.locator('button', { hasText: '101' }).first().click();
        await expect(page.getByText('UH-ADMIT-1')).toBeVisible();
    });

    test('changes available bed through reserved to maintenance with reserve popup', async ({ page, request }) => {
        await seedBedState(page, request);
        await page.goto('/beds');

        await page.locator('button', { hasText: '102' }).first().click();
        await page.getByRole('button', { name: /Set to Reserved/i }).click();
        await expect(page.getByText('Reserve Bed')).toBeVisible();
        await page.getByPlaceholder('Enter reserve name').fill('Cleaning Hold');
        await page.getByRole('button', { name: /^Reserve$/ }).click();

        await page.locator('button', { hasText: '102' }).first().click();
        await expect(page.getByText('Reserved')).toBeVisible();
        await page.getByRole('button', { name: /Set to Maintenance/i }).click();

        await page.locator('button', { hasText: '102' }).first().click();
        await expect(page.getByText('Maintenance')).toBeVisible();
    });

    test('shows occupied-without-link warning and allows recovery to available', async ({ page, request }) => {
        await seedBedState(page, request);
        await page.goto('/beds');

        await page.locator('button', { hasText: '103' }).first().click();
        await expect(page.getByText(/marked occupied, but no linked patient record was found/i)).toBeVisible();
        await page.getByRole('button', { name: /Set to Available/i }).click();

        await page.locator('button', { hasText: '103' }).first().click();
        await expect(page.getByText('Available')).toBeVisible();
    });
});
