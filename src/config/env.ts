const trimTrailingSlash = (value: string) => value.replace(/\/+$/, '');

const rawApiBaseUrl = (import.meta.env.VITE_API_BASE_URL || '/api').trim();

export const API_BASE_URL = trimTrailingSlash(rawApiBaseUrl || '/api');
