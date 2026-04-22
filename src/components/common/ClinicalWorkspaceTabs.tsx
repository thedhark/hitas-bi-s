interface ClinicalWorkspaceTabItem<T extends string> {
    id: T;
    label: string;
    icon?: string;
}

interface ClinicalWorkspaceTabsProps<T extends string> {
    tabs: Array<ClinicalWorkspaceTabItem<T>>;
    activeTab: T;
    onChange: (tab: T) => void;
}

export default function ClinicalWorkspaceTabs<T extends string>({
    tabs,
    activeTab,
    onChange,
}: ClinicalWorkspaceTabsProps<T>) {
    return (
        <div className="mt-4 border-t border-border-light pt-3 overflow-x-auto no-scrollbar">
            <div className="ui-segmented-control min-w-max">
            {tabs.map((tab) => (
                <button
                    key={tab.id}
                    onClick={() => onChange(tab.id)}
                    data-active={activeTab === tab.id}
                    className="ui-segmented-button"
                >
                    {tab.icon && <span className="material-icons-outlined text-sm align-middle mr-1">{tab.icon}</span>}
                    {tab.label}
                </button>
            ))}
            </div>
        </div>
    );
}
