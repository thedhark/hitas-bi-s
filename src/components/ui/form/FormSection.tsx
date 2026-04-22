import type { ReactNode } from 'react';

interface FormSectionProps {
    title: string;
    icon?: string;
    children: ReactNode;
    className?: string;
}

export default function FormSection({ title, icon, children, className = '' }: FormSectionProps) {
    return (
        <div className={`rounded-2xl border border-slate-200 bg-white p-6 ${className}`}>
            <h4 className="mb-5 flex items-center gap-2 border-b border-slate-200 pb-3 text-[11px] font-black uppercase tracking-[0.16em] text-slate-500">
                {icon && (
                    <span className="material-icons-outlined text-primary text-[17px]">{icon}</span>
                )}
                {title}
            </h4>
            {children}
        </div>
    );
}
