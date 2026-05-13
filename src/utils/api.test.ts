import { afterEach, describe, expect, it, vi } from 'vitest';
import { createPlatformTenant, getBootstrapState } from './api';

vi.mock('./authSync', () => ({
    broadcastAuthSync: vi.fn()
}));

describe('api network errors', () => {
    const originalFetch = window.fetch;

    afterEach(() => {
        window.fetch = originalFetch;
        vi.restoreAllMocks();
    });

    it('surfaces an actionable backend connectivity message for create tenant requests', async () => {
        window.fetch = vi.fn().mockRejectedValue(new TypeError('Failed to fetch'));

        await expect(
            createPlatformTenant({ name: 'Test Hospital', code: 'TST' })
        ).rejects.toThrow(
            'Unable to reach the backend at /api. Check that the API server is running and that'
        );
    });

    it('treats bootstrap connectivity failures as a logged-out startup state', async () => {
        window.fetch = vi.fn().mockRejectedValue(new TypeError('Failed to fetch'));

        await expect(getBootstrapState()).resolves.toEqual({ currentUser: null });
    });

    it('treats proxy bootstrap failures as a logged-out startup state', async () => {
        window.fetch = vi.fn().mockResolvedValue(new Response('', { status: 500 }));

        await expect(getBootstrapState()).resolves.toEqual({ currentUser: null });
    });
});
