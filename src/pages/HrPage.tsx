import { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import OpenSourceBannerVisual from '../components/common/OpenSourceBannerVisual';
import DashboardPageWrapper from '../components/layout/DashboardPageWrapper';
import HrDirectoryWorkspace from '../components/hr/HrDirectoryWorkspace';
import type { HrWorkspace } from '../modules/hr/types';

const workspaceTabs: { key: HrWorkspace; label: string; subtitle: string; icon: string }[] = [
    { key: 'directory', label: 'Directory', subtitle: 'Staff profiles and records', icon: 'badge' },
];

const isWorkspace = (value: string): value is HrWorkspace =>
    workspaceTabs.some(tab => tab.key === value);

export default function HrPage() {
    const location = useLocation();
    const navigate = useNavigate();

    const getHashWorkspace = (): HrWorkspace => {
        const hashValue = location.hash.replace('#', '');
        return isWorkspace(hashValue) ? hashValue : 'directory';
    };

    const [activeWorkspace, setActiveWorkspace] = useState<HrWorkspace>(getHashWorkspace());

    useEffect(() => {
        const hashWorkspace = getHashWorkspace();
        if (hashWorkspace !== activeWorkspace) {
            setActiveWorkspace(hashWorkspace);
        }
    }, [location.hash, activeWorkspace]);

    const changeWorkspace = (next: HrWorkspace) => {
        setActiveWorkspace(next);
        navigate(`#${next}`, { replace: true });
    };

    return (
        <DashboardPageWrapper className="w-full h-full">
            <div className="space-y-5">
                <section className="overflow-hidden rounded-xl border border-border-light bg-white">
                    <div className="grid gap-5 px-5 py-5 md:grid-cols-[minmax(0,1.15fr)_320px] md:items-center">
                        <div>
                            <p className="text-[11px] font-black uppercase tracking-[0.2em] text-text-muted">Staff Management</p>
                            <h1 className="mt-2 text-3xl font-black tracking-tight text-text-main">Human Resources</h1>
                            <p className="mt-1 text-sm text-text-muted">Staff directory, role visibility, and people operations at a glance.</p>
                            <div className="mt-5 grid grid-cols-1 gap-3">
                                {workspaceTabs.map(tab => (
                                    <button
                                        key={tab.key}
                                        onClick={() => changeWorkspace(tab.key)}
                                        className={`rounded-xl border px-4 py-3 text-left transition-colors ${
                                            activeWorkspace === tab.key
                                                ? 'border-primary/40 bg-primary-light text-primary'
                                                : 'border-border-light bg-white text-text-muted hover:border-primary/25'
                                        }`}
                                    >
                                        <div className="flex items-center gap-2">
                                            <span className="material-icons-outlined text-base">{tab.icon}</span>
                                            <p className="text-sm font-black tracking-tight">{tab.label}</p>
                                        </div>
                                        <p className="mt-1 text-xs">{tab.subtitle}</p>
                                    </button>
                                ))}
                            </div>
                        </div>
                        <div className="h-[180px] md:h-[200px]">
                            <OpenSourceBannerVisual variant="hr" />
                        </div>
                    </div>
                </section>

                <section>
                    {activeWorkspace === 'directory' && <HrDirectoryWorkspace />}
                </section>
            </div>
        </DashboardPageWrapper>
    );
}
