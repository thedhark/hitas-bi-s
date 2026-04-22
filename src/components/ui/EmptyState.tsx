

interface EmptyStateProps {
    icon: string;
    title: string;
    description: string;
    actionLabel?: string;
    onAction?: () => void;
    variant?: 'default' | 'table';
}

export default function EmptyState({ icon, title, description, actionLabel, onAction, variant = 'default' }: EmptyStateProps) {
    const isTableVariant = variant === 'table';
    return (
        <div
            className={`ui-empty-state mx-auto flex w-full flex-col items-center justify-center rounded-xl border border-dashed border-border-light bg-gray-50 text-center ${isTableVariant ? 'ui-empty-state--table max-w-none min-h-[250px] px-8 py-12' : 'h-48 p-10'}`}
        >
            <div className={`flex items-center justify-center rounded-full border border-gray-100 bg-white shadow-sm ${isTableVariant ? 'mb-4 h-14 w-14' : 'mb-3 h-12 w-12'}`}>
                <span className="material-icons-outlined text-gray-400 text-2xl">{icon}</span>
            </div>
            <h3 className={`font-bold text-text-main ${isTableVariant ? 'mb-2 text-xl' : 'mb-1 text-sm'}`}>{title}</h3>
            <p className={`text-text-muted ${isTableVariant ? 'mb-5 max-w-2xl text-sm leading-6' : 'mb-4 max-w-sm text-xs'}`}>{description}</p>
            {actionLabel && onAction && (
                <button
                    onClick={onAction}
                    className="px-4 py-2 bg-white border border-border-light text-text-main text-xs font-medium rounded-lg shadow-sm hover:bg-gray-50 transition-colors flex items-center gap-1.5"
                >
                    {actionLabel}
                </button>
            )}
        </div>
    );
}
