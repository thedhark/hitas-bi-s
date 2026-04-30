import { describe, expect, it } from 'vitest';
import { appReducer, normalizeStateShape, type AdminUser } from './dataStore';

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
});
