import { ButtonHTMLAttributes, ReactNode } from 'react';

type ButtonVariant = 'primary' | 'accent' | 'secondary' | 'ghost' | 'danger';
type ButtonSize = 'sm' | 'md' | 'lg';

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
    variant?: ButtonVariant;
    size?: ButtonSize;
    startIcon?: ReactNode;
    endIcon?: ReactNode;
    isLoading?: boolean;
    loadingLabel?: ReactNode;
}

const base = 'ui-btn disabled:opacity-50 disabled:pointer-events-none';

export function ButtonBusyDots() {
    return (
        <span className="btn-busy-dots" aria-hidden="true">
            <span>.</span>
            <span>.</span>
            <span>.</span>
        </span>
    );
}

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
    isLoading = false,
    loadingLabel,
    className = '',
    children,
    type,
    disabled,
    ...rest
}: ButtonProps) {
    const resolvedType = type ?? 'button';
    const content = isLoading ? (loadingLabel ?? children) : children;

    return (
        <button
            type={resolvedType}
            className={`${base} ${variants[variant]} ${sizes[size]} ${isLoading ? 'btn-busy' : ''} ${className}`}
            disabled={disabled || isLoading}
            aria-busy={isLoading || undefined}
            {...rest}
        >
            {!isLoading && startIcon}
            {content}
            {isLoading ? <ButtonBusyDots /> : endIcon}
        </button>
    );
}
