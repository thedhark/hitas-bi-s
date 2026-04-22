import { useCallback, useEffect, useRef, useState } from 'react';

type DictationPhase = 'idle' | 'starting' | 'listening' | 'speaking' | 'processing' | 'stopping' | 'error';

type DictationSession = {
    sectionId: string;
    baseValue: string;
    finalText: string;
};

type UseSpeechDictationOptions = {
    lang?: string;
    onUnsupported?: () => void;
    onLiveText: (sectionId: string, mergedText: string) => void;
    onFinalizeText: (sectionId: string, mergedText: string) => void;
};

const joinVoiceText = (baseValue: string, finalText: string, interimText = '') =>
    [baseValue, finalText, interimText]
        .map(part => part.trim())
        .filter(Boolean)
        .join(' ')
        .replace(/\s+/g, ' ')
        .trim();

export function useSpeechDictation(options: UseSpeechDictationOptions) {
    const { lang = 'en-IN', onUnsupported, onLiveText, onFinalizeText } = options;
    const [activeSectionId, setActiveSectionId] = useState<string | null>(null);
    const [phase, setPhase] = useState<DictationPhase>('idle');

    const recognitionRef = useRef<any>(null);
    const restartTimerRef = useRef<number | null>(null);
    const sessionRef = useRef<DictationSession | null>(null);
    const wantsActiveRef = useRef(false);
    const stopRequestedRef = useRef(false);
    const pendingStartRef = useRef<{ sectionId: string; baseValue: string } | null>(null);

    const clearRestartTimer = () => {
        if (restartTimerRef.current) {
            window.clearTimeout(restartTimerRef.current);
            restartTimerRef.current = null;
        }
    };

    const cleanupSession = useCallback(() => {
        sessionRef.current = null;
        setActiveSectionId(null);
        setPhase('idle');
    }, []);

    const startRecognition = useCallback(() => {
        const recognition = recognitionRef.current;
        if (!recognition) return;
        try {
            setPhase('starting');
            recognition.start();
        } catch {
            // InvalidStateError can happen if browser is already starting/listening.
        }
    }, []);

    const stop = useCallback(() => {
        clearRestartTimer();
        wantsActiveRef.current = false;
        stopRequestedRef.current = true;
        const recognition = recognitionRef.current;
        if (!recognition) {
            cleanupSession();
            return;
        }
        setPhase('stopping');
        try {
            recognition.stop();
        } catch {
            cleanupSession();
        }
    }, [cleanupSession]);

    const start = useCallback(
        (sectionId: string, baseValue: string) => {
            if (!recognitionRef.current) {
                onUnsupported?.();
                return;
            }
            clearRestartTimer();
            wantsActiveRef.current = true;
            stopRequestedRef.current = false;
            sessionRef.current = { sectionId, baseValue: (baseValue || '').trim(), finalText: '' };
            setActiveSectionId(sectionId);
            setPhase('starting');
            startRecognition();
        },
        [onUnsupported, startRecognition]
    );

    const toggle = useCallback(
        (sectionId: string, baseValue: string) => {
            if (activeSectionId === sectionId && wantsActiveRef.current) {
                stop();
                return;
            }
            if (activeSectionId && wantsActiveRef.current) {
                pendingStartRef.current = { sectionId, baseValue };
                stop();
                return;
            }
            start(sectionId, baseValue);
        },
        [activeSectionId, start, stop]
    );

    useEffect(() => {
        const SpeechRecognition = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
        if (!SpeechRecognition) {
            onUnsupported?.();
            return;
        }

        const recognition = new SpeechRecognition();
        recognition.lang = lang;
        recognition.interimResults = true;
        recognition.continuous = true;

        recognition.onstart = () => {
            setPhase('listening');
        };
        recognition.onspeechstart = () => {
            setPhase('speaking');
        };
        recognition.onspeechend = () => {
            if (wantsActiveRef.current && !stopRequestedRef.current) {
                setPhase('processing');
            }
        };
        recognition.onresult = (event: any) => {
            const session = sessionRef.current;
            if (!session) return;
            const finalChunks: string[] = [];
            const interimChunks: string[] = [];
            for (let i = event.resultIndex; i < event.results.length; i += 1) {
                const result = event.results[i];
                const transcript = result?.[0]?.transcript?.trim();
                if (!transcript) continue;
                if (result.isFinal) finalChunks.push(transcript);
                else interimChunks.push(transcript);
            }
            if (finalChunks.length > 0) {
                session.finalText = [session.finalText, ...finalChunks].filter(Boolean).join(' ').trim();
            }
            const interimText = interimChunks.join(' ').trim();
            const merged = joinVoiceText(session.baseValue, session.finalText, interimText);
            onLiveText(session.sectionId, merged);
            setPhase(interimText ? 'speaking' : 'listening');
        };
        recognition.onerror = () => {
            if (stopRequestedRef.current) return;
            setPhase('error');
        };
        recognition.onend = () => {
            const session = sessionRef.current;
            if (wantsActiveRef.current && !stopRequestedRef.current) {
                setPhase('processing');
                clearRestartTimer();
                restartTimerRef.current = window.setTimeout(() => {
                    startRecognition();
                }, 180);
                return;
            }

            if (session) {
                const merged = joinVoiceText(session.baseValue, session.finalText);
                onFinalizeText(session.sectionId, merged);
            }
            cleanupSession();

            if (pendingStartRef.current) {
                const pending = pendingStartRef.current;
                pendingStartRef.current = null;
                start(pending.sectionId, pending.baseValue);
            }
        };

        recognitionRef.current = recognition;
        return () => {
            clearRestartTimer();
            wantsActiveRef.current = false;
            stopRequestedRef.current = true;
            pendingStartRef.current = null;
            try {
                recognition.stop();
            } catch {
                // noop
            }
            recognitionRef.current = null;
        };
    }, [cleanupSession, lang, onFinalizeText, onLiveText, onUnsupported, start, startRecognition]);

    return {
        activeSectionId,
        phase,
        isActive: !!activeSectionId && wantsActiveRef.current,
        toggle,
        stop
    };
}

