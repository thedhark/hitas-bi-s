import type { ReactNode } from 'react';

interface ClinicalWorkspaceHeaderProps {
    avatarText: string;
    title: string;
    statusLabel?: string;
    metaItems: string[];
    actions?: ReactNode;
}

export default function ClinicalWorkspaceHeader({
    avatarText,
    title,
    statusLabel,
    metaItems,
    actions,
}: ClinicalWorkspaceHeaderProps) {
    return (
        <div className="bg-surface-light rounded-2xl border border-border-light shadow-sm p-5">
            <div className="flex flex-wrap items-center justify-between gap-4">
                <div className="flex items-center gap-4 min-w-0">
                    <div
                        className="h-16 w-16 rounded-2xl text-white flex items-center justify-center text-xl font-black shadow-lg"
                        style={{ background: 'linear-gradient(135deg, var(--color-primary), var(--color-accent))' }}
                    >
                        {avatarText}
                    </div>
                    <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                            <h1 className="text-3xl font-black text-text-main">{title}</h1>
                            {statusLabel && (
                                <span className="px-2.5 py-1 rounded-full text-[10px] font-black bg-primary/10 text-primary tracking-wider">
                                    {statusLabel}
                                </span>
                            )}
                        </div>
                        <div className="mt-1 text-xs text-text-muted font-semibold flex flex-wrap items-center gap-4">
                            {metaItems.filter(Boolean).map((item) => (
                                <span key={item}>{item}</span>
                            ))}
                        </div>
                    </div>
                </div>
                {actions && <div className="flex items-center gap-3 flex-wrap">{actions}</div>}
            </div>
        </div>
    );
}
