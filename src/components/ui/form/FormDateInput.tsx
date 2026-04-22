import { type InputHTMLAttributes, useMemo, useRef } from 'react';
import { formControlStyles } from './formControlStyles';

interface FormDateInputProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'type'> {
    error?: boolean;
    icon?: string;
}

const formatDateLabel = (raw: string) => {
    if (!raw) return 'Select date';
    const d = new Date(`${raw}T00:00:00`);
    if (Number.isNaN(d.getTime())) return raw;
    return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
};

export default function FormDateInput({ error, icon = 'calendar_today', className = '', value, disabled, ...props }: FormDateInputProps) {
    const inputRef = useRef<HTMLInputElement>(null);
    const label = useMemo(() => formatDateLabel(String(value || '')), [value]);

    const openPicker = () => {
        if (disabled) return;
        const el = inputRef.current;
        if (!el) return;
        try {
            const pickerInput = el as HTMLInputElement & { showPicker?: () => void };
            pickerInput.showPicker?.();
        } catch {
            // ignore
        }
        el.focus();
    };

    return (
        <div className="relative">
            <div
                className={`${formControlStyles.fieldBase} ${error ? formControlStyles.fieldError : formControlStyles.fieldHover} ${disabled ? formControlStyles.fieldDisabled : 'cursor-pointer'} flex items-center gap-3 px-3 pr-11 ${className}`}
                onMouseDown={(e) => {
                    e.preventDefault();
                    openPicker();
                }}
            >
                <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${error ? 'bg-red-100 text-red-500' : 'bg-slate-100 text-slate-500'}`}>
                    <span className="material-icons-outlined text-[18px]">{icon}</span>
                </span>
                <span className={`${value ? 'text-slate-800' : 'text-slate-400'} truncate text-[15px] font-medium`}>{label}</span>
                <span className="absolute right-3 top-1/2 -translate-y-1/2 material-icons-outlined text-slate-400 text-[18px]">
                    expand_more
                </span>
            </div>
            <input
                ref={inputRef}
                type="date"
                value={String(value || '')}
                disabled={disabled}
                className="absolute inset-0 opacity-0 cursor-pointer z-10"
                onClick={() => openPicker()}
                aria-invalid={error || undefined}
                {...props}
            />
        </div>
    );
}
