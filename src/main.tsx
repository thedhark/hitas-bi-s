import { Fragment, StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { DataProvider } from './context/dataStore';
import { ToastProvider } from './components/ui/Toast';
import AppErrorBoundary from './components/common/AppErrorBoundary';
import App from './App.tsx';
import { API_BASE_URL } from './config/env';
import './index.css';

const nativeFetch = window.fetch.bind(window);

window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    const requestUrl = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
    const isBackendRequest = requestUrl.startsWith(API_BASE_URL);
    if (!isBackendRequest) {
        return nativeFetch(input, init);
    }

    return nativeFetch(input, {
        ...init,
        credentials: init?.credentials ?? 'include'
    });
};

const RootMode = import.meta.env.DEV ? Fragment : StrictMode;

createRoot(document.getElementById('root')!).render(
    <RootMode>
        <AppErrorBoundary>
            <DataProvider>
                <ToastProvider>
                    <App />
                </ToastProvider>
            </DataProvider>
        </AppErrorBoundary>
    </RootMode>
);
