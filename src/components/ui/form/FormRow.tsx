import type { ReactNode } from 'react';

interface FormRowProps {
    cols?: 1 | 2 | 3 | 4;
    children: ReactNode;
    className?: string;
}

const colClasses: Record<number, string> = {
    1: 'grid-cols-1',
    2: 'grid-cols-1 sm:grid-cols-2',
    3: 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3',
    4: 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-4',
};

export default function FormRow({ cols = 2, children, className = '' }: FormRowProps) {
    return (
        <div className={`grid ${colClasses[cols]} gap-4 ${className}`}>
            {children}
        </div>
    );
}
