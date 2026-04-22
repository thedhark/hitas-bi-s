import { ButtonHTMLAttributes, ReactNode } from 'react';

type ButtonVariant = 'primary' | 'accent' | 'secondary' | 'ghost' | 'danger';
type ButtonSize = 'sm' | 'md' | 'lg';

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
    variant?: ButtonVariant;
    size?: ButtonSize;
    startIcon?: ReactNode;
    endIcon?: ReactNode;
}

const base = 'ui-btn disabled:opacity-50 disabled:pointer-events-none';

const variants: Record<ButtonVariant, string> = {
    primary: 'ui-btn-primary',
    accent: 'ui-btn-accent',
    secondary: 'ui-btn-secondary',
    ghost: 'ui-btn-ghost',
    danger: 'ui-btn-danger'
};

const sizes: Record<ButtonSize, string> = {
    sm: 'text-xs px-3 py-2',
    md: 'text-sm px-4 py-2.5',
    lg: 'text-sm px-5 py-3'
};

export default function Button({
    variant = 'primary',
    size = 'md',
    startIcon,
    endIcon,
    className = '',
    children,
    type,
    ...rest
}: ButtonProps) {
    const resolvedType = type ?? 'button';
    return (
        <button type={resolvedType} className={`${base} ${variants[variant]} ${sizes[size]} ${className}`} {...rest}>
            {startIcon}
            {children}
            {endIcon}
        </button>
    );
}
