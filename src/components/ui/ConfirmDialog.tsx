import { ButtonBusyDots } from './Button';

interface ConfirmDialogProps {
    open: boolean;
    onClose: () => void;
    onConfirm: () => void;
    title: string;
    message: string;
    confirmLabel?: string;
    danger?: boolean;
    confirmDisabled?: boolean;
    confirmLoadingLabel?: string;
}

export default function ConfirmDialog({ open, onClose, onConfirm, title, message, confirmLabel = 'Confirm', danger = true, confirmDisabled = false, confirmLoadingLabel }: ConfirmDialogProps) {
    if (!open) return null;

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center">
            <div className="absolute inset-0 bg-black/40 backdrop-blur-sm" onClick={onClose}></div>
            <div className="relative bg-white rounded-2xl shadow-2xl max-w-sm w-full mx-4 p-6">
                <div className={`w-12 h-12 rounded-full flex items-center justify-center mx-auto mb-4 ${danger ? 'bg-red-100' : 'bg-blue-100'}`}>
                    <span className={`material-icons-outlined text-2xl ${danger ? 'text-red-600' : 'text-blue-600'}`}>
                        {danger ? 'warning' : 'info'}
                    </span>
                </div>
                <h3 className="text-lg font-bold text-text-main text-center mb-2">{title}</h3>
                <p className="text-sm text-text-muted text-center mb-6">{message}</p>
                <div className="flex gap-3">
                    <button
                        onClick={onClose}
                        disabled={confirmDisabled}
                        className="flex-1 py-2.5 px-4 rounded-lg border border-border-light text-sm font-medium text-text-muted hover:bg-gray-50 transition-colors"
                    >
                        Cancel
                    </button>
                    <button
                        onClick={() => {
                            if (confirmDisabled) return;
                            onConfirm();
                        }}
                        disabled={confirmDisabled}
                        aria-busy={confirmDisabled || undefined}
                        className={`flex-1 py-2.5 px-4 rounded-lg text-sm font-semibold text-white transition-colors disabled:opacity-70 disabled:cursor-not-allowed inline-flex items-center justify-center gap-2 ${confirmDisabled ? 'btn-busy' : ''} ${danger ? 'bg-red-600 hover:bg-red-700' : 'bg-primary hover:bg-primary-dark'}`}
                    >
                        {confirmDisabled ? (confirmLoadingLabel || confirmLabel) : confirmLabel}
                        {confirmDisabled && <ButtonBusyDots />}
                    </button>
                </div>
            </div>
        </div>
    );
}
