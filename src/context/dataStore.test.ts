import { describe, expect, it } from 'vitest';
import { appReducer, genStaffNo, normalizeStateShape, type AdminUser } from './dataStore';

const loggedInUser: AdminUser = {
    id: 'SR-ADMIN-001',
    name: 'System Administrator',
    email: 'admin@hitas.app',
    role: 'Super Admin',
    status: 'active',
    joinDate: '2026-04-29'
};

describe('appReducer auth bootstrap behavior', () => {
    it('preserves an in-memory logged in user when bootstrap returns no current user', () => {
        const state = normalizeStateShape({ currentUser: loggedInUser });
        const nextState = appReducer(state, {
            type: 'LOAD_STATE',
            payload: normalizeStateShape({ currentUser: null })
        });

        expect(nextState.currentUser).toEqual(loggedInUser);
    });

    it('uses the backend current user when bootstrap returns an authenticated session', () => {
        const state = normalizeStateShape({ currentUser: loggedInUser });
        const platformUser: AdminUser = {
            id: 'APP-SUPER-001',
            name: 'App Super Admin',
            email: 'app.super@hitas.app',
            role: 'App Super Admin',
            status: 'active',
            joinDate: '2026-04-29',
            isPlatformAdmin: true
        };

        const nextState = appReducer(state, {
            type: 'LOAD_STATE',
            payload: normalizeStateShape({ currentUser: platformUser })
        });

        expect(nextState.currentUser).toEqual(platformUser);
    });

    it('hydrates bundled lab templates and syncs existing lab tariff links on bootstrap', () => {
        const state = normalizeStateShape({
            labTemplates: [],
            tariffMaster: [
                {
                    id: 'TRF-KFT-1',
                    name: 'Kidney Function Test (KFT)',
                    category: 'lab',
                    type: 'fixed',
                    status: 'active',
                    department: 'Biochemistry',
                    basePrice: 500
                }
            ]
        });

        expect(state.labTemplates.some(template => template.testName === 'KFT / RFT (Kidney Function Test)')).toBe(true);
        expect(state.tariffMaster[0].linkedTemplateId).toBeTruthy();
        expect(state.tariffMaster[0].linkedTemplateName).toBe('KFT / RFT (Kidney Function Test)');
    });

    it('overrides legacy hospital defaults with tenant name and code during bootstrap normalization', () => {
        const tenantUser: AdminUser = {
            id: 'TENANT-001',
            name: 'Tenant Admin',
            email: 'tenant@example.com',
            role: 'Super Admin',
            status: 'active',
            joinDate: '2026-05-01',
            tenantId: 'TEN-001',
            tenantName: 'Sunrise Care',
            tenantCode: 'SRC01',
        };

        const state = normalizeStateShape({
            currentUser: tenantUser,
            hospitalConfig: {
                name: 'Shishuraksha Hospital',
                hospitalCode: 'SR',
                subtitle: 'Pediatric & Women Care',
            } as any,
        });

        expect(state.hospitalConfig.name).toBe('Sunrise Care');
        expect(state.hospitalConfig.hospitalCode).toBe('SRC01');
        expect(state.hospitalConfig.subtitle).toBe('Code SRC01');
    });

    it('rehydrates hospital branding from tenant context on LOGIN_USER', () => {
        const tenantUser: AdminUser = {
            id: 'TENANT-002',
            name: 'Tenant Admin',
            email: 'tenant2@example.com',
            role: 'Super Admin',
            status: 'active',
            joinDate: '2026-05-01',
            tenantId: 'TEN-002',
            tenantName: 'North Star Hospital',
            tenantCode: 'NSH',
        };
        const baseState = normalizeStateShape({
            hospitalConfig: {
                name: 'Healthcare Facility',
                hospitalCode: 'SR',
                subtitle: 'Hospital Workspace',
            } as any,
        });

        const nextState = appReducer(baseState, {
            type: 'LOGIN_USER',
            payload: tenantUser,
        });

        expect(nextState.hospitalConfig.name).toBe('North Star Hospital');
        expect(nextState.hospitalConfig.hospitalCode).toBe('NSH');
    });

    it('reopens a linked unbilled charge after an invoice delete workflow updates local state', () => {
        const state = normalizeStateShape({
            invoices: [{
                id: 'INV-500',
                patientUhid: 'UHID-500',
                date: '2026-05-01',
                items: [{
                    id: 'INV-500-1',
                    description: 'Consultation',
                    amount: 750,
                    sourceId: 'SRC-500',
                    sourceType: 'consultation',
                }],
                subtotal: 750,
                tax: 0,
                discount: 0,
                total: 750,
                status: 'settled',
                billedBy: 'Admin',
            }],
            unbilledCharges: [{
                id: 'CHG-500',
                patientUhid: 'UHID-500',
                date: '2026-05-01',
                description: 'Consultation charge',
                amount: 750,
                sourceType: 'consultation',
                sourceId: 'SRC-500',
                status: 'settled',
            }]
        });

        const withoutInvoice = appReducer(state, {
            type: 'DELETE_INVOICE',
            payload: 'INV-500'
        });
        const reopenedState = appReducer(withoutInvoice, {
            type: 'UPDATE_UNBILLED_CHARGE',
            payload: { id: 'CHG-500', status: 'pending' }
        });

        expect(reopenedState.invoices).toHaveLength(0);
        expect(reopenedState.unbilledCharges[0]).toMatchObject({
            id: 'CHG-500',
            status: 'pending'
        });
    });

    it('increments ET staff numbers from stored staffNo values without falling back to opaque record ids', () => {
        const nextStaffNo = genStaffNo([
            { id: 'SR-ST-ABC123', staffNo: '' } as any,
            { id: 'SR-ST-DEF456', staffNo: 'ET1' } as any,
            { id: 'SR-ST-GHI789', staffNo: 'ET9' } as any,
        ]);

        expect(nextStaffNo).toBe('ET10');
    });
});
