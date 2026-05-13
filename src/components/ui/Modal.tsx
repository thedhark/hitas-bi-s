import { ReactNode, useEffect } from 'react';

interface ModalProps {
    open: boolean;
    onClose: () => void;
    title: string;
    children: ReactNode;
    footer?: ReactNode;
    size?: 'sm' | 'md' | 'lg' | 'full';
    className?: string;
    closeOnBackdrop?: boolean;
    closeOnEscape?: boolean;
    hideCloseButton?: boolean;
}

export default function Modal({
    open,
    onClose,
    title,
    children,
    footer,
    size = 'md',
    className = '',
    closeOnBackdrop = true,
    closeOnEscape = true,
    hideCloseButton = false
}: ModalProps) {
    // Close on Escape
    useEffect(() => {
        if (!open || !closeOnEscape) return;
        const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [closeOnEscape, open, onClose]);

    // Lock background scrolling while modal is open.
    useEffect(() => {
        if (!open) return;
        const prevBodyOverflow = document.body.style.overflow;
        const prevHtmlOverflow = document.documentElement.style.overflow;
        document.body.style.overflow = 'hidden';
        document.documentElement.style.overflow = 'hidden';
        return () => {
            document.body.style.overflow = prevBodyOverflow;
            document.documentElement.style.overflow = prevHtmlOverflow;
        };
    }, [open]);

    if (!open) return null;

    const widthClass =
        size === 'sm'
            ? 'max-w-md'
            : size === 'md'
                ? 'max-w-xl'
                : size === 'lg'
                    ? 'max-w-5xl'
                    : 'max-w-[95vw]';
    const panelHeightClass = size === 'full' ? 'max-h-[95vh]' : 'max-h-[90vh]';
    const bodyClass = 'px-6 py-4 overflow-y-auto hide-scrollbar flex-1 overscroll-contain';

    return (
        <div className="fixed inset-0 z-[1000] flex items-center justify-center p-4 md:p-6">
            {/* Backdrop */}
            <div className="absolute inset-0 bg-black/35" onClick={closeOnBackdrop ? onClose : undefined}></div>

            {/* Panel */}
            <div className={`relative w-full ${widthClass} ${panelHeightClass} flex flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xl animate-in ${className}`}>
                {/* Header */}
                <div className="flex items-center justify-between border-b border-border-light px-6 py-4 bg-white">
                    <h2 className="text-lg font-bold tracking-tight text-slate-900">{title}</h2>
                    {!hideCloseButton && (
                        <button
                            type="button"
                            onClick={onClose}
                            className="rounded-full p-2 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700"
                        >
                            <span className="material-icons-outlined text-xl">close</span>
                        </button>
                    )}
                </div>

                {/* Body */}
                <div className={bodyClass}>
                    {children}
                </div>

                {/* Footer */}
                {footer && (
                    <div className="modal-footer px-6 py-4 border-t border-border-light flex justify-end gap-3 bg-white">
                        {footer}
                    </div>
                )}
            </div>
        </div>
    );
}
