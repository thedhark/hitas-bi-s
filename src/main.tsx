import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { DataProvider } from './context/dataStore';
import { ToastProvider } from './components/ui/Toast';
import AppErrorBoundary from './components/common/AppErrorBoundary';
import App from './App.tsx';
import { API_BASE_URL } from './config/env';
import './index.css';

const SESSION_STORAGE_KEY = 'hitas.session.token';
const nativeFetch = window.fetch.bind(window);

window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    const requestUrl = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
    const isBackendRequest = requestUrl.startsWith(API_BASE_URL);
    if (!isBackendRequest) {
        return nativeFetch(input, init);
    }

    const token = window.localStorage.getItem(SESSION_STORAGE_KEY);
    const headers = new Headers(init?.headers || (input instanceof Request ? input.headers : undefined));
    if (token && !headers.has('Authorization')) {
        headers.set('Authorization', `Bearer ${token}`);
    }

    return nativeFetch(input, {
        ...init,
        headers
    });
};

createRoot(document.getElementById('root')!).render(
    <StrictMode>
        <AppErrorBoundary>
            <DataProvider>
                <ToastProvider>
                    <App />
                </ToastProvider>
            </DataProvider>
        </AppErrorBoundary>
    </StrictMode>
);
