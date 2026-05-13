const AUTH_SYNC_STORAGE_KEY = 'hitas.auth.sync';
const AUTH_SYNC_EVENT_NAME = 'hitas:auth-sync';

export type AuthSyncReason = 'login' | 'logout' | 'expired' | 'refresh';

type AuthSyncPayload = {
    reason: AuthSyncReason;
    at: number;
    nonce: string;
};

function createPayload(reason: AuthSyncReason): AuthSyncPayload {
    return {
        reason,
        at: Date.now(),
        nonce: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
    };
}

export function broadcastAuthSync(reason: AuthSyncReason) {
    const payload = createPayload(reason);
    try {
        window.localStorage.setItem(AUTH_SYNC_STORAGE_KEY, JSON.stringify(payload));
        window.localStorage.removeItem(AUTH_SYNC_STORAGE_KEY);
    } catch {
        // Ignore localStorage failures; same-tab custom events still work.
    }
    window.dispatchEvent(new CustomEvent<AuthSyncPayload>(AUTH_SYNC_EVENT_NAME, { detail: payload }));
}

export function subscribeToAuthSync(onSync: (reason: AuthSyncReason) => void) {
    const handleStorage = (event: StorageEvent) => {
        if (event.key !== AUTH_SYNC_STORAGE_KEY || !event.newValue) return;
        try {
            const payload = JSON.parse(event.newValue) as AuthSyncPayload;
            onSync(payload.reason);
        } catch {
            // Ignore malformed cross-tab payloads.
        }
    };

    const handleCustomEvent = (event: Event) => {
        const customEvent = event as CustomEvent<AuthSyncPayload>;
        if (!customEvent.detail?.reason) return;
        onSync(customEvent.detail.reason);
    };

    window.addEventListener('storage', handleStorage);
    window.addEventListener(AUTH_SYNC_EVENT_NAME, handleCustomEvent);

    return () => {
        window.removeEventListener('storage', handleStorage);
        window.removeEventListener(AUTH_SYNC_EVENT_NAME, handleCustomEvent);
    };
}
