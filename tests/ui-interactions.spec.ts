import { test, expect, Page } from '@playwright/test';

const storageKey = 'hitasbi_dataStore_v31_mock_sync';

async function seedUiState(page: Page) {
    await page.addInitScript(({ key }) => {
        const user = {
            id: 'TEST-ADMIN-001',
            name: 'UI Admin',
            email: 'uiadmin@test.com',
            password: 'test',
            role: 'Super Admin',
            status: 'active',
            joinDate: 'Jan 1, 2026'
        };

        const state = {
            currentUser: user,
            staff: [
                { id: 'DOC-1', name: 'Dr. Test', role: 'Doctor', department: 'Pediatrics', email: 'doc@test.com', phone: '9999999999', qualification: '', specialty: '', experience: 5, shift: 'morning', status: 'active', joinDate: 'Jan 1, 2024', salary: 100000, location: 'Main', employeeCode: 'EMP-1' }
            ],
            wards: [
                {
                    id: 'W-1',
                    name: 'General Ward',
                    icon: 'hotel',
                    floor: '1',
                    beds: [
                        {
                            id: 'B-1',
                            number: '101',
                            status: 'occupied',
                            patientName: 'Ananya Test',
                            patientUhid: 'UH-0001',
                            doctorName: 'Dr. Test',
                            admitDate: '2026-03-30',
                            history: [
                                {
                                    id: 'H-1',
                                    patientName: 'Ananya Test',
                                    patientUhid: 'UH-0001',
                                    doctorName: 'Dr. Test',
                                    admitDate: '2026-03-30',
                                    dischargeDate: '2026-04-02',
                                    eventType: 'discharge',
                                    notes: 'Recovered well'
                                }
                            ]
                        }
                    ]
                }
            ],
            patients: [
                {
                    id: 'PAT-1',
                    uhid: 'UH-0001',
                    name: 'Ananya Test',
                    age: 26,
                    gender: 'F',
                    phone: '9999999999',
                    bloodGroup: 'O+',
                    ward: '',
                    bed: '',
                    admitDate: '2026-03-30',
                    doctor: 'Dr. Test',
                    diagnosis: 'Fever',
                    status: 'outpatient',
                    vitals: { bp: '120/80', pulse: '78', temp: '98.6', spo2: '99' },
                    emergencyContactName: '',
                    emergencyContactPhone: '',
                    insuranceProvider: '',
                    insuranceNumber: '',
                    tpaName: '',
                    tpaApprovalNumber: '',
                    approvedLimit: 0,
                    address: 'Test Address',
                    medicalHistory: '',
                    allergies: ''
                }
            ],
            drugs: [
                {
                    id: 'DRUG-1',
                    name: 'Paracetamol',
                    generic: 'Acetaminophen',
                    category: 'Analgesic',
                    stock: 100,
                    unit: 'tablets',
                    reorderLevel: 20,
                    price: 12,
                    incomingPrice: 8,
                    expiry: '2027-01-01',
                    supplier: 'Health Supplier',
                    batchNo: 'BT-01',
                    batches: [{ batchNo: 'BT-01', quantity: 100, expiry: '2027-01-01', supplier: 'Health Supplier', incomingPrice: 8, receivedOn: '2026-03-20' }]
                }
            ],
            appointments: [],
            doctorAvailability: [],
            admins: [user],
            departments: [],
            hospitalConfig: {
                name: "Hitas BI Children's Hospital",
                subtitle: 'Test Mode',
                address: 'Test',
                phone: '0',
                email: 'test@test.com',
                gstin: 'TEST',
                logo: '',
                primaryColor: '#2D9F6F',
                accentColor: '#E91E6D',
                contact: '0',
                hospitalCode: 'SR'
            },
            leaveRequests: [],
            payroll: [],
            labResults: [],
            labOrders: [],
            pharmacyOrders: [
                {
                    id: 'RX-1',
                    patientUhid: 'UH-0001',
                    doctorId: 'DOC-1',
                    date: '2026-04-04T08:00:00.000Z',
                    status: 'dispensed',
                    billingStatus: 'billed',
                    totalAmount: 24,
                    items: [{ drugId: 'DRUG-1', name: 'Paracetamol', dosage: '500mg', frequency: 'BD', duration: '3 days', instructions: 'After food', qty: 2, price: 12 }]
                }
            ],
            purchaseOrders: [],
            stockMovements: [],
            consultations: [],
            invoices: [
                {
                    id: 'INV-UI-1',
                    patientId: 'PAT-1',
                    patientUhid: 'UH-0001',
                    date: '2026-04-04',
                    items: [{ id: 'INV-UI-1-1', description: 'Consultation', amount: 500, sourceType: 'consultation', department: 'General', sourceLabel: 'Consultation', sourceDate: '2026-04-04' }],
                    subtotal: 500,
                    tax: 0,
                    discount: 0,
                    total: 500,
                    balance: 500,
                    status: 'pending',
                    paymentMethod: 'Cash',
                    billedBy: 'UI Admin',
                    createdBy: 'TEST-ADMIN-001',
                    createdAt: '2026-04-04T08:00:00.000Z'
                }
            ],
            billingRecords: [],
            surgeries: [],
            unbilledCharges: [],
            internalExpenses: [],
            ledgerTransactions: [],
            insuranceClaims: [],
            hospitalAssets: [],
            tasks: [],
            globalPermissions: {
                'Super Admin': { dashboard: 'full', patients: 'full', appointments: 'full', billing: 'full', pharmacy: 'full', services: 'full', labs: 'full', beds: 'full', surgeries: 'full', hr: 'full', settings: 'full', reports: 'full' }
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

        localStorage.setItem(key, JSON.stringify(state));
    }, { key: storageKey });
}

test('Header profile Settings opens Admin page', async ({ page }) => {
    await seedUiState(page);
    await page.goto('/workspace');
    await page.locator('img[alt="UI Admin"]').first().click();
    await page.getByRole('button', { name: 'Settings' }).click();
    await expect(page).toHaveURL(/\/admin$/);
});

test('Billing row Edit action opens edit form modal', async ({ page }) => {
    await seedUiState(page);
    await page.goto('/billing');
    await page.getByRole('button', { name: /Outpatient \(OPD\)/ }).click();
    const row = page.locator('tr', { hasText: 'INV-UI-1' }).first();
    await row.locator('button').last().click();
    await page.getByRole('button', { name: /Edit Bill/ }).click();
    await expect(page.getByText('Edit Outpatient Bill')).toBeVisible();
});

test('Pharmacy inventory row action menu opens and can view details', async ({ page }) => {
    await seedUiState(page);
    await page.goto('/pharmacy');
    const row = page.locator('tr', { hasText: 'Paracetamol' }).first();
    await row.locator('button').last().click();
    await expect(page.getByRole('button', { name: /View Details/ })).toBeVisible();
    await page.getByRole('button', { name: /View Details/ }).click();
    await expect(page.getByText('Paracetamol')).toBeVisible();
});

