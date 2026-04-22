import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useDataStore } from '../context/dataStore';
import { FormSelect } from '../components/ui/form';

const shiftStyle: Record<string, { label: string; color: string }> = {
    morning: { label: 'Morning', color: 'bg-amber-100 text-amber-700' },
    afternoon: { label: 'Afternoon', color: 'bg-orange-100 text-orange-700' },
    night: { label: 'Night', color: 'bg-indigo-100 text-indigo-700' },
    off: { label: 'Off', color: 'bg-gray-100 text-gray-500' },
};

export default function StaffPage() {
    const navigate = useNavigate();
    const { state } = useDataStore();
    const staff = state.staff;
    const departments = state.departments;

    const [search, setSearch] = useState('');
    const [deptFilter, setDeptFilter] = useState('all');

    const filtered = staff.filter(s => {
        const matchSearch = s.name.toLowerCase().includes(search.toLowerCase()) || s.role.toLowerCase().includes(search.toLowerCase());
        const matchDept = deptFilter === 'all' || s.department === deptFilter;
        return matchSearch && matchDept;
    });

    const displayStaff = [...filtered].reverse();

    return (
        <div className="space-y-4 h-full flex flex-col pb-24">
            <div className="space-y-6 w-full">
                <div className="flex flex-col sm:flex-row gap-3 items-start sm:items-center justify-between">
                    <div className="flex flex-wrap gap-2 items-center">
                        <div className="relative">
                            <span className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none"><span className="material-icons-outlined text-gray-400 text-lg">search</span></span>
                            <input type="text" value={search} onChange={e => setSearch(e.target.value)} placeholder="Search staff..." className="pl-10 pr-4 py-2 border border-border-light rounded-lg text-sm bg-surface-light focus:ring-2 focus:ring-primary focus:outline-none w-64" />
                        </div>
                        <FormSelect
                            className="h-10 rounded-lg text-sm min-w-[180px]"
                            value={deptFilter}
                            onChange={e => setDeptFilter(e.target.value)}
                            options={[
                                { value: 'all', label: 'All Departments' },
                                ...departments.map(d => ({ value: d.name, label: d.name })),
                            ]}
                        />
                    </div>
                    <div className="rounded-xl border border-border-light bg-slate-50 px-3 py-2 text-[11px] font-semibold text-text-muted">
                        Staff directory is view-only. Open a profile to review details.
                    </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 h-[688px] content-start">
                    {displayStaff.map(s => {
                        const initials = s.name
                            .split(' ')
                            .filter((_, i, arr) => i === 0 || i === arr.length - 1)
                            .map(part => part[0])
                            .join('');

                        return (
                            <div key={s.id} onClick={() => navigate(`/hr/${s.id}`)} className="bg-surface-light rounded-xl p-5 shadow-sm border border-border-light transition-all cursor-pointer hover:shadow-md hover:border-primary/40 group">
                                <div className="flex items-start gap-3">
                                    <div className="h-12 w-12 rounded-full bg-primary-light text-primary flex items-center justify-center text-sm font-bold shrink-0 group-hover:bg-primary group-hover:text-white transition-colors">
                                        {s.avatar ? (
                                            <img src={s.avatar} alt={s.name} className="h-full w-full rounded-full object-cover" />
                                        ) : (
                                            initials
                                        )}
                                    </div>
                                    <div className="flex-1 min-w-0">
                                        <p className="font-semibold text-text-main truncate group-hover:text-primary transition-colors">{s.name}</p>
                                        <p className="text-xs text-text-muted truncate">{s.role}</p>
                                        <p className="text-xs text-text-muted truncate">{s.department}</p>
                                    </div>
                                </div>

                                <div className="mt-3">
                                    <button
                                        onClick={(e) => {
                                            e.stopPropagation();
                                            navigate(`/hr/${s.id}`);
                                        }}
                                        className="inline-flex w-full items-center gap-1.5 rounded-md border border-primary/20 bg-primary-light px-3 py-2 text-[11px] font-semibold text-primary transition-colors hover:bg-primary/10"
                                    >
                                        <span className="material-icons-outlined text-[14px]">folder_open</span>
                                        Open Record
                                        <span className="material-icons-outlined ml-auto text-[10px] opacity-60">arrow_forward</span>
                                    </button>
                                </div>

                                <div className="flex items-center justify-between mt-3 pt-3 border-t border-border-light">
                                    <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[10px] font-medium ${shiftStyle[s.shift].color}`}>
                                        {shiftStyle[s.shift].label}
                                    </span>
                                </div>
                            </div>
                        );
                    })}
                </div>
            </div>
        </div>
    );
}
