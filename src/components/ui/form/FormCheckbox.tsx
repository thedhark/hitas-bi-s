import { type InputHTMLAttributes, forwardRef } from 'react';

interface FormCheckboxProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'type'> {
    label: string;
    description?: string;
}

const FormCheckbox = forwardRef<HTMLInputElement, FormCheckboxProps>(
    ({ label, description, className = '', ...props }, ref) => {
        return (
            <label className={`flex items-start gap-3 cursor-pointer group ${className}`}>
                <input
                    ref={ref}
                    type="checkbox"
                    className="mt-0.5 h-4 w-4 rounded border-gray-300 text-primary focus:ring-2 focus:ring-primary/30 cursor-pointer transition-colors"
                    {...props}
                />
                <div className="select-none">
                    <span className="text-sm font-medium text-text-main group-hover:text-primary transition-colors">
                        {label}
                    </span>
                    {description && (
                        <p className="text-xs text-text-muted mt-0.5">{description}</p>
                    )}
                </div>
            </label>
        );
    }
);

FormCheckbox.displayName = 'FormCheckbox';
export default FormCheckbox;
