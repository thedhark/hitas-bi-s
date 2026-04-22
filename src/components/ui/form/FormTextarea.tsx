import { type TextareaHTMLAttributes, forwardRef } from 'react';

interface FormTextareaProps extends TextareaHTMLAttributes<HTMLTextAreaElement> {
    error?: boolean;
}

const FormTextarea = forwardRef<HTMLTextAreaElement, FormTextareaProps>(
    ({ error, className = '', rows = 3, ...props }, ref) => {
        const base = 'ui-control w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-[15px] font-medium text-slate-800 resize-none transition-colors outline-none focus:border-primary focus:ring-2 focus:ring-primary/15';
        const errorStyle = error
            ? 'border-red-400 bg-red-50 focus:border-red-500 text-red-900 focus:shadow-[0_0_0_3px_rgba(248,113,113,0.2)]'
            : '';

        return (
            <textarea
                ref={ref}
                rows={rows}
                className={`${base} ${errorStyle} ${className}`}
                {...props}
            />
        );
    }
);

FormTextarea.displayName = 'FormTextarea';
export default FormTextarea;
