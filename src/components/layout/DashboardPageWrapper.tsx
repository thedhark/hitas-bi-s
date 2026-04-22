import type { ReactNode } from 'react';

interface DashboardPageWrapperProps {
    children: ReactNode;
    className?: string;
}

export default function DashboardPageWrapper({ children }: DashboardPageWrapperProps) {
    return <>{children}</>;
}
