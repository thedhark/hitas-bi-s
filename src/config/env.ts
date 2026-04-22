const parseBoolean = (value: string | undefined, fallback: boolean) => {
    if (value === undefined) return fallback;
    return value.trim().toLowerCase() === 'true';
};

const trimTrailingSlash = (value: string) => value.replace(/\/+$/, '');

const rawApiBaseUrl = (import.meta.env.VITE_API_BASE_URL || '/api').trim();

export const API_BASE_URL = trimTrailingSlash(rawApiBaseUrl || '/api');
export const DEMO_AUTH_ENABLED = parseBoolean(
    import.meta.env.VITE_ENABLE_DEMO_AUTH,
    import.meta.env.DEV
);
