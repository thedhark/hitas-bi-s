import type { ReactNode } from 'react';

interface FormFieldProps {
    label: string;
    required?: boolean;
    error?: string;
    helperText?: string;
    children: ReactNode;
    className?: string;
    extra?: ReactNode;
}

export default function FormField({ label, required, error, helperText, children, className = '', extra }: FormFieldProps) {
    return (
        <div className={className}>
            <div className="flex items-center justify-between mb-1.5 px-0.5">
                <label className="block text-[11px] font-bold uppercase tracking-[0.08em] text-slate-500">
                    {label}
                    {required && <span className="text-red-500 ml-0.5">*</span>}
                </label>
                {extra && extra}
            </div>
            {children}
            {error && (
                <p className="text-xs text-red-500 mt-1 flex items-center gap-1">
                    <span className="material-icons-outlined text-[13px]">error_outline</span>
                    {error}
                </p>
            )}
            {!error && helperText && (
                <p className="text-xs text-text-muted mt-1">{helperText}</p>
            )}
        </div>
    );
}
