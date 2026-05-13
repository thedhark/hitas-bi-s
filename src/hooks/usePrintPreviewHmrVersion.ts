import { useEffect, useState } from 'react';

const PRINT_PREVIEW_HMR_EVENT = 'print-preview:hmr-update';
const PRINT_PREVIEW_HMR_BRIDGE = '__print_preview_hmr_bridge__';

const globalScope = globalThis as typeof globalThis & Record<string, unknown>;

if (import.meta.hot && !globalScope[PRINT_PREVIEW_HMR_BRIDGE]) {
    import.meta.hot.on('vite:afterUpdate', () => {
        window.dispatchEvent(new CustomEvent(PRINT_PREVIEW_HMR_EVENT));
    });
    globalScope[PRINT_PREVIEW_HMR_BRIDGE] = true;
}

export const usePrintPreviewHmrVersion = () => {
    const [version, setVersion] = useState(0);

    useEffect(() => {
        if (!import.meta.hot) return;

        const handleUpdate = () => setVersion((current) => current + 1);
        window.addEventListener(PRINT_PREVIEW_HMR_EVENT, handleUpdate);
        return () => window.removeEventListener(PRINT_PREVIEW_HMR_EVENT, handleUpdate);
    }, []);

    return version;
};
