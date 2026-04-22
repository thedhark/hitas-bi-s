import { useEffect, useRef, useState } from 'react';
import { getBackendPreference, setBackendPreference } from '../utils/api';

export function useBackendPreference<T>(key: string, defaultValue: T, saveDelayMs = 350) {
    const [value, setValue] = useState<T>(defaultValue);
    const [isLoaded, setIsLoaded] = useState(false);
    const hydratedRef = useRef(false);

    useEffect(() => {
        let cancelled = false;

        const loadPreference = async () => {
            try {
                const stored = await getBackendPreference<T>(key);
                if (!cancelled && stored !== undefined) {
                    setValue(stored);
                }
            } catch {
                // Fall back to in-memory/default value when preference service is unavailable.
            } finally {
                if (!cancelled) {
                    hydratedRef.current = true;
                    setIsLoaded(true);
                }
            }
        };

        loadPreference();

        return () => {
            cancelled = true;
        };
    }, [key]);

    useEffect(() => {
        if (!hydratedRef.current) return;

        const timer = window.setTimeout(() => {
            void setBackendPreference(key, value).catch(() => {
                // Keep UI responsive even if the preference save fails.
            });
        }, saveDelayMs);

        return () => window.clearTimeout(timer);
    }, [key, saveDelayMs, value]);

    return { value, setValue, isLoaded } as const;
}
