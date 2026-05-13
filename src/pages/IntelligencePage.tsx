import { useEffect, useMemo, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { ResponsiveContainer, Line, BarChart, Bar, PieChart, Pie, Cell, CartesianGrid, XAxis, YAxis, Tooltip, Area, AreaChart, ComposedChart } from 'recharts';
import { AlertCircle, CheckCircle2, Box, DollarSign, Plus } from 'lucide-react';
import { useDataStore } from '../context/dataStore';
import { isLabOrderHistoryItem, isLabOrderPending } from '../utils/labWorkflow';
import { sumInvoiceTotals } from '../utils/analyticsSelectors';
import { FormInput, FormSelect } from '../components/ui/form';
import Pagination from '../components/ui/Pagination';
import AssetRegistryWorkspace from '../components/assets/AssetRegistryWorkspace';
import { getDrugInventoryMeta } from '../utils/inventoryStatus';

type Section = 'revenue' | 'resources' | 'clinical' | 'assets' | 'workforce' | 'feed';
type Severity = 'all' | 'info' | 'warning' | 'critical';
type RevenueViewMode = 'Monthly' | 'Quarterly' | 'Yearly';
const VISIBLE_SECTIONS: Section[] = ['revenue', 'clinical', 'resources', 'assets', 'workforce', 'feed'];

const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const INR = '\u20B9';
const THEME: Record<Section, {
    active: string;
    glow: string;
    text: string;
    subtext: string;
    icon: string;
    accent: string;
}> = {
    revenue: {
        active: 'from-emerald-500 to-teal-500',
        glow: 'glow-left-primary',
        text: 'text-white',
        subtext: 'text-emerald-100',
        icon: 'text-emerald-100/80',
        accent: 'var(--color-primary)',
    },
    resources: {
        active: 'from-indigo-500 to-violet-500',
        glow: 'glow-left-purple',
        text: 'text-white',
        subtext: 'text-indigo-100',
        icon: 'text-indigo-100/80',
        accent: 'var(--color-accent)',
    },
    clinical: {
        active: 'from-blue-500 to-cyan-500',
        glow: 'glow-left-blue',
        text: 'text-white',
        subtext: 'text-blue-100',
        icon: 'text-blue-100/80',
        accent: 'var(--color-primary)',
    },
    assets: {
        active: 'from-violet-500 to-fuchsia-500',
        glow: 'glow-left-amber',
        text: 'text-white',
        subtext: 'text-violet-100',
        icon: 'text-violet-100/80',
        accent: 'var(--color-accent)',
    },
    workforce: {
        active: 'from-slate-700 to-slate-500',
        glow: 'glow-left-purple',
        text: 'text-white',
        subtext: 'text-slate-200',
        icon: 'text-slate-200/80',
        accent: 'var(--color-primary)',
    },
    feed: {
        active: 'from-amber-500 to-orange-500',
        glow: 'glow-left-secondary',
        text: 'text-white',
        subtext: 'text-amber-100',
        icon: 'text-amber-100/80',
        accent: 'var(--color-accent)',
    },
};

const PIE = [
    'var(--color-primary)',
    'var(--color-accent)',
    'rgba(var(--brand-primary-rgb), 0.75)',
    'rgba(var(--brand-accent-rgb), 0.75)',
    'rgba(var(--brand-primary-rgb), 0.55)',
    'rgba(var(--brand-accent-rgb), 0.55)',
    'rgba(var(--brand-primary-rgb), 0.35)',
];
const ACCENT: Record<Section, string> = {
    revenue: THEME.revenue.accent,
    resources: THEME.resources.accent,
    clinical: THEME.clinical.accent,
    assets: THEME.assets.accent,
    workforce: THEME.workforce.accent,
    feed: THEME.feed.accent,
};
const TOOLTIP_SHADOW_LG = '0 10px 24px rgba(15,23,42,0.1)';

const money = (n: number) => {
    if (!Number.isFinite(n)) return `${INR}0`;
    const v = Math.abs(n);
    if (v >= 10000000) return INR + (n / 10000000).toFixed(2) + 'Cr';
    if (v >= 100000) return INR + (n / 100000).toFixed(2) + 'L';
    if (v >= 1000) return INR + (n / 1000).toFixed(1) + 'K';
    return INR + Math.round(n);
};

const exactMoney = (value: number) =>
    new Intl.NumberFormat('en-IN', {
        style: 'currency',
        currency: 'INR',
        maximumFractionDigits: Number.isInteger(value) ? 0 : 2,
    }).format(Number.isFinite(value) ? value : 0);

const humanize = (s: string) =>
    s.replace(/_/g, ' ').toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase());

const monthIndex = (raw?: string) => {
    if (!raw) return -1;
    const d = new Date(raw);
    return Number.isNaN(d.getTime()) ? -1 : d.getMonth();
};

const toDateInputValue = (date: Date) => {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
};

const getDefaultIntelligenceRange = () => {
    const now = new Date();
    const from = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    from.setDate(from.getDate() - 29);
    return {
        from: toDateInputValue(from),
        to: toDateInputValue(now)
    };
};

const getDateRangeBounds = (fromRaw: string, toRaw: string) => {
    const fallback = getDefaultIntelligenceRange();
    const start = new Date(fromRaw || fallback.from);
    const endBase = new Date(toRaw || fallback.to);

    if (Number.isNaN(start.getTime()) || Number.isNaN(endBase.getTime())) {
        const safeStart = new Date(fallback.from);
        const safeEnd = new Date(fallback.to);
        safeEnd.setDate(safeEnd.getDate() + 1);
        return { start: safeStart, end: safeEnd };
    }

    const normalizedStart = new Date(start.getFullYear(), start.getMonth(), start.getDate());
    const normalizedEndBase = new Date(endBase.getFullYear(), endBase.getMonth(), endBase.getDate());
    const startFinal = normalizedStart <= normalizedEndBase ? normalizedStart : normalizedEndBase;
    const endFinal = normalizedStart <= normalizedEndBase ? normalizedEndBase : normalizedStart;
    endFinal.setDate(endFinal.getDate() + 1);

    return { start: startFinal, end: endFinal };
};

const isDateWithinBounds = (raw: string | undefined, bounds: { start: Date; end: Date }) => {
    if (!raw) return false;
    const date = new Date(raw);
    if (Number.isNaN(date.getTime())) return false;
    return date >= bounds.start && date < bounds.end;
};

const doesRangeOverlap = (
    startRaw: string | undefined,
    endRaw: string | undefined,
    bounds: { start: Date; end: Date }
) => {
    const start = startRaw ? new Date(startRaw) : null;
    const end = endRaw ? new Date(endRaw) : start;
    if (!start || Number.isNaN(start.getTime()) || !end || Number.isNaN(end.getTime())) return false;
    return start < bounds.end && end >= bounds.start;
};

const CARD_IMAGES: Record<Section, string> = {
    revenue: '/images/intelligence/revenue_v4.png',
    resources: '/images/intelligence/inventory_v3.png',
    clinical: '/images/intelligence/patients_custom.jpg',
    assets: '/images/intelligence/assets_v3.png',
    workforce: '/images/intelligence/workforce_v3.png',
    feed: '/images/intelligence/feed_v4.png',
};

const CARD_SUBTITLES: Record<Section, string> = {
    revenue: 'From billing streams to net cash flow, track every rupee across your institute with precision analytics.',
    resources: 'Monitor stock levels, expiry risks, and procurement velocity across your entire pharmacy inventory.',
    clinical: 'From admissions to discharges, gain real-time visibility into patient volumes, outcomes, and clinical load.',
    assets: 'Track equipment lifecycle, maintenance schedules, and asset utilization across all departments.',
    workforce: 'Attendance trends, shift coverage, and team performance metrics all in one unified view.',
    feed: 'Real-time audit logs, system events, and operational alerts driving institutional awareness.',
};

const CARD_LABELS: Record<Section, string> = {
    revenue: 'Financial Intelligence',
    resources: 'Supply Chain & Pharmacy',
    clinical: 'Clinical Operations',
    assets: 'Infrastructure & Equipment',
    workforce: 'Human Capital',
    feed: 'Activity & Compliance',
};

const TopCard = ({ title, icon, type, onClick }: {
    active: boolean;
    title: string;
    icon: string;
    type: Section;
    onClick: () => void;
}) => {
    const theme = THEME[type];

    return (
        <button
            onClick={onClick}
            className="top-card-intel relative w-full overflow-hidden rounded-xl text-left transition-all duration-500 group hover:-translate-y-1 hover:shadow-[0_32px_64px_-20px_rgba(15,23,42,0.35)] shadow-[0_20px_50px_-24px_rgba(15,23,42,0.22)]"
            style={{ minHeight: '340px' }}
        >
            <div className="absolute inset-0 z-0">
                <img
                    src={CARD_IMAGES[type]}
                    alt={title}
                    className="h-full w-full object-cover transition-transform duration-700 group-hover:scale-105"
                />
            </div>

            <div
                className="absolute inset-0 z-10"
                style={{
                    background: 'linear-gradient(160deg, rgba(255,255,255,0.005) 0%, rgba(255,255,255,0.08) 30%, rgba(255,255,255,0.39) 70%, rgba(255,255,255,0.48) 100%)',
                }}
            />

            <div className="relative z-30 flex h-full flex-col justify-between p-7" style={{ minHeight: '340px' }}>
                <div className="flex items-start justify-between">
                    <div className="flex items-center gap-2.5">
                        <div
                            className="h-2 w-2 rounded-full"
                            style={{ backgroundColor: theme.accent, boxShadow: `0 0 10px ${theme.accent}` }}
                        />
                        <p className="text-[11px] font-black uppercase tracking-[0.22em] text-slate-500">
                            {CARD_LABELS[type]}
                        </p>
                    </div>
                    <div className="flex h-12 w-12 items-center justify-center rounded-xl border border-slate-200/50 bg-slate-100/80 text-slate-700 backdrop-blur-md transition-all duration-300 group-hover:bg-slate-200/90 group-hover:border-slate-300/60">
                        <span className="material-icons-outlined text-[24px]">{icon}</span>
                    </div>
                </div>

                <div className="space-y-4">
                    <div>
                        <h3 className="text-[36px] font-black leading-[1.05] tracking-tight text-slate-900">
                            {title} <span style={{ color: theme.accent }}>{title === 'Feed' ? 'Intelligence' : 'Analytics'}</span>
                        </h3>
                    </div>

                    <p className="text-[13px] leading-relaxed font-medium text-slate-600 max-w-[90%]">
                        {CARD_SUBTITLES[type]}
                    </p>

                    <div className="flex items-center justify-end">
                        <div className="flex items-center gap-1.5 text-slate-500 transition-all duration-300 group-hover:text-slate-900 group-hover:translate-x-1">
                            <span className="text-[12px] font-black uppercase tracking-wider">Explore</span>
                            <span className="material-icons-outlined text-[18px]">arrow_forward</span>
                        </div>
                    </div>
                </div>
            </div>
        </button>
    );
};

const Kpi = ({ label, value, icon, hint, tone = 'slate' }: any) => {
    const toneStyles: Record<string, { bg: string; ring: string; icon: string; tint: string }> = {
        slate: { bg: 'from-slate-50 to-white', ring: 'ring-slate-200/60', icon: 'text-slate-500', tint: 'text-slate-400' },
        amber: { bg: 'from-amber-50 to-white', ring: 'ring-amber-200/70', icon: 'text-amber-600', tint: 'text-amber-400' },
        blue: { bg: 'from-blue-50 to-white', ring: 'ring-blue-200/70', icon: 'text-blue-600', tint: 'text-blue-400' },
        emerald: { bg: 'from-emerald-50 to-white', ring: 'ring-emerald-200/70', icon: 'text-emerald-600', tint: 'text-emerald-400' },
        indigo: { bg: 'from-indigo-50 to-white', ring: 'ring-indigo-200/70', icon: 'text-indigo-600', tint: 'text-indigo-400' },
        rose: { bg: 'from-rose-50 to-white', ring: 'ring-rose-200/70', icon: 'text-rose-600', tint: 'text-rose-400' },
    };
    const t = toneStyles[tone] || toneStyles.slate;
    return (
        <div
            className={`kpi-intel relative overflow-hidden rounded-xl border border-border-light bg-gradient-to-br ${t.bg} p-6 shadow-sm ring-1 ${t.ring} h-[122px]`}
            title={hint || label}
        >
            <div className={`absolute top-5 right-5 pointer-events-none h-16 w-16 rounded-full ${t.tint} opacity-15 blur-2xl`} />
            <div className="relative flex items-start gap-4">
                <div className="h-14 w-14 rounded-xl border border-white/70 bg-white/85 flex items-center justify-center shadow-sm">
                    <span className={`material-icons-outlined text-[22px] ${t.icon}`}>{icon}</span>
                </div>
                <div className="min-w-0">
                    <p className="text-[11px] font-black tracking-[0.28em] text-slate-500 uppercase">{label}</p>
                    <p className="text-[18px] font-black text-slate-900 mt-3 tabular-nums sm:text-[24px]">{value}</p>
                    <p className="mt-3 text-[12px] font-semibold text-slate-400">{hint}</p>
                </div>
            </div>
        </div>
    );
};

const Panel = ({ title, subtitle, icon, right, children, className = '' }: any) => (
    <div className={`relative rounded-xl border border-[#e2e8f0] bg-surface-light p-8 transition-all duration-500 overflow-hidden ${className}`}>
        <div className="absolute top-0 right-0 w-64 h-64 bg-gradient-to-bl from-slate-100/40 via-transparent to-transparent rounded-bl-full pointer-events-none" />
        <div className="relative mb-6 flex items-start justify-between gap-4">
            <div className="flex items-center gap-4">
                <div className="h-14 w-14 rounded-xl bg-gradient-to-br from-slate-900 to-slate-700 flex items-center justify-center text-white">
                    <span className="material-icons-outlined text-[26px]">{icon}</span>
                </div>
                <div>
                    <h3 className="text-[26px] leading-none font-black text-slate-900 tracking-tight">{title}</h3>
                    <p className="mt-1.5 text-slate-400 font-bold text-sm tracking-wide">{subtitle}</p>
                </div>
            </div>
            <div className="flex items-center gap-3">
                {right}
            </div>
        </div>
        <div className="relative animate-in fade-in slide-in-from-bottom-4 duration-700 fill-mode-both">
            {children}
        </div>
    </div>
);

const EmptyState = ({ title, description, icon = 'inbox', actionLabel, onAction }: any) => (
    <div className="rounded-xl border border-dashed border-[#e2e8f0] bg-surface-light p-16 flex flex-col items-center text-center">
        <div className="h-20 w-20 rounded-xl bg-slate-50 flex items-center justify-center text-slate-400 mb-6 border border-[#e2e8f0]">
            <span className="material-icons-outlined text-[40px]">{icon}</span>
        </div>
        <h3 className="text-xl font-black text-slate-900 mb-2">{title}</h3>
        <p className="text-slate-500 max-w-sm mb-6 leading-relaxed font-medium">{description}</p>
        {actionLabel && (
            <button
                onClick={onAction}
                className="h-12 px-8 rounded-2xl bg-slate-900 text-white font-black text-sm hover:scale-[1.02] active:scale-95 transition-all flex items-center gap-2"
            >
                <Plus size={18} strokeWidth={3} />
                {actionLabel}
            </button>
        )}
    </div>
);

const RevenuePeriodTooltip = ({ active, payload, label }: any) => {
    if (!active || !payload?.length) return null;

    const row = payload[0]?.payload;
    if (!row) return null;

    const segments = [
        { key: 'consultations', label: 'Consultations', color: '#3b82f6' },
        { key: 'pharmacy', label: 'Pharmacy', color: '#8b5cf6' },
        { key: 'labs', label: 'Labs', color: '#10b981' },
        { key: 'surgeries', label: 'Surgeries', color: '#ef4444' },
    ].filter((item) => (row[item.key] || 0) > 0);

    return (
        <div
            className="min-w-[220px] rounded-2xl border border-slate-200/90 bg-white px-4 py-3 shadow-[0_16px_36px_rgba(15,23,42,0.16)]"
            style={{ transform: 'translate(-50%, calc(-100% - 18px))' }}
        >
            <p className="text-[10px] font-black uppercase tracking-[0.18em] text-slate-400">{label}</p>
            <p className="mt-1 text-lg font-black text-slate-900">{exactMoney(row.total || 0)}</p>
            <p className="mt-1 text-[11px] font-semibold text-slate-500">Exact revenue for this selected period</p>
            {!!segments.length && (
                <div className="mt-3 space-y-1.5 border-t border-slate-100 pt-3">
                    {segments.map((item) => (
                        <div key={item.key} className="flex items-center justify-between gap-3 text-xs">
                            <span className="flex items-center gap-2 font-bold text-slate-600">
                                <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: item.color }} />
                                {item.label}
                            </span>
                            <span className="font-black text-slate-900">{exactMoney(row[item.key] || 0)}</span>
                        </div>
                    ))}
                </div>
            )}
        </div>
    );
};

const DoctorList = ({ title, subtitle, rows, metricLabel = 'Appointments', valueFormatter }: any) => (
    <Panel title={title} subtitle={subtitle} icon="groups">
        <div className="overflow-hidden rounded-xl border border-slate-200/80">
            <div className="grid grid-cols-[80px_1.5fr_1fr_140px] bg-slate-50 px-5 py-3 text-[11px] font-black uppercase tracking-[0.18em] text-slate-400">
                <span>Rank</span>
                <span>Practitioner</span>
                <span>Department / Role</span>
                <span className="text-right">{metricLabel}</span>
            </div>
            <div className="divide-y divide-slate-100">
                {rows.slice(0, 5).map((row: any, index: number) => (
                    <div key={row.name} className="grid grid-cols-[80px_1.5fr_1fr_140px] items-center px-5 py-4 hover:bg-slate-50/70 transition-colors">
                        <span className="text-sm font-black text-slate-500">#{index + 1}</span>
                        <div className="min-w-0">
                            <p className="text-[16px] font-black text-slate-900 truncate tracking-tight">{row.name}</p>
                        </div>
                        <p className="text-xs font-bold uppercase tracking-[0.14em] text-slate-500 truncate">{row.meta}</p>
                        <p className="text-right text-[18px] font-black text-slate-900 tabular-nums">{valueFormatter ? valueFormatter(row.value) : row.value}</p>
                    </div>
                ))}
                {!rows.length && (
                    <div className="py-14 text-center bg-slate-50/50 italic text-slate-400">
                        No practitioner records found for the selected range.
                    </div>
                )}
            </div>
        </div>
    </Panel>
);

export default function IntelligencePage() {
    const { state } = useDataStore();
    const { sectionParam } = useParams<{ sectionParam?: Section }>();
    const navigate = useNavigate();
    const requestedSection = (sectionParam as Section | undefined) || null;
    const section = requestedSection && VISIBLE_SECTIONS.includes(requestedSection) ? requestedSection : null;
    const [assetCreateTrigger] = useState(0);
    const [search, setSearch] = useState('');
    const [severity, setSeverity] = useState<Severity>('all');
    const [clinicalPatientFilter, setClinicalPatientFilter] = useState<'all' | 'admitted' | 'critical' | 'ot'>('all');
    const [feedPage, setFeedPage] = useState(1);
    const [feedPerPage, setFeedPerPage] = useState(10);
    const [intelligenceRange, setIntelligenceRange] = useState(getDefaultIntelligenceRange);
    const [revenueViewMode, setRevenueViewMode] = useState<RevenueViewMode>('Monthly');
    const intelligenceBounds = useMemo(
        () => getDateRangeBounds(intelligenceRange.from, intelligenceRange.to),
        [intelligenceRange.from, intelligenceRange.to]
    );
    const sectionsWithDateFilter: Section[] = ['revenue', 'resources', 'clinical', 'workforce', 'feed'];

    const assets = state.hospitalAssets || [];

    const feed = useMemo(() => {
        const q = search.trim().toLowerCase();
        return (state.auditLogs || []).filter((log) => {
            const severityOk = severity === 'all' || log.severity === severity;
            const searchOk = !q || `${log.action} ${log.module} ${log.userName} ${log.details}`.toLowerCase().includes(q);
            return severityOk && searchOk && isDateWithinBounds(log.timestamp, intelligenceBounds);
        });
    }, [state.auditLogs, search, severity, intelligenceBounds]);

    const pagedFeed = useMemo(() => {
        const start = (feedPage - 1) * feedPerPage;
        return feed.slice(start, start + feedPerPage);
    }, [feed, feedPage, feedPerPage]);

    useEffect(() => {
        if (requestedSection && !VISIBLE_SECTIONS.includes(requestedSection)) {
            navigate('/intelligence', { replace: true });
        }
    }, [navigate, requestedSection]);

    useEffect(() => {
        setFeedPage(1);
    }, [search, severity, intelligenceRange.from, intelligenceRange.to, feedPerPage, section]);

    const revenueData = useMemo(() => {
        const filteredInvoices = state.invoices.filter((inv) => isDateWithinBounds(inv.date, intelligenceBounds));
        const filteredUnbilledCharges = state.unbilledCharges.filter((charge) => isDateWithinBounds(charge.date, intelligenceBounds));
        const invoiceTotal = sumInvoiceTotals(filteredInvoices, { settledOnly: true });
        const pendingBills = filteredInvoices.filter((inv) => inv.status !== 'settled').reduce((sum, inv) => sum + (inv.total || 0), 0);
        const openInvoices = filteredInvoices.filter((inv) => inv.status !== 'settled').length;
        const unbilled = filteredUnbilledCharges.filter((charge) => charge.status === 'pending').reduce((sum, charge) => sum + (charge.amount || 0), 0);

        let pharmacy = 0;
        let labs = 0;
        let surgeries = 0;
        const currentYear = new Date().getFullYear();
        const monthly = MONTH_NAMES.map((month) => ({ month, consultations: 0, surgeries: 0, pharmacy: 0, labs: 0, total: 0 }));

        filteredInvoices.forEach((inv) => {
            if (inv.status !== 'settled') return;
            const idx = monthIndex(inv.date);
            const invDate = new Date(inv.date);
            if (Number.isNaN(invDate.getTime()) || invDate.getFullYear() !== currentYear) return;
            inv.items.forEach((item) => {
                if (item.sourceType === 'pharmacy') pharmacy += item.amount || 0;
                if (item.sourceType === 'lab') labs += item.amount || 0;
                if (item.sourceType === 'surgery') surgeries += item.amount || 0;

                if (idx >= 0) {
                    if (item.sourceType === 'pharmacy') monthly[idx].pharmacy += item.amount || 0;
                    if (item.sourceType === 'lab') monthly[idx].labs += item.amount || 0;
                    if (item.sourceType === 'surgery') monthly[idx].surgeries += item.amount || 0;
                    if (item.sourceType === 'consultation') monthly[idx].consultations += item.amount || 0;
                    monthly[idx].total += item.amount || 0;
                }
            });
        });

        const monthsElapsed = new Date().getMonth() + 1;
        const perMonth = monthsElapsed > 0 ? monthly.reduce((sum, row) => sum + row.total, 0) / monthsElapsed : 0;

        const monthlyIncome = MONTH_NAMES.map((month, idx) => {
            const start = new Date(currentYear, idx, 1);
            const end = new Date(currentYear, idx + 1, 1);

            const income = filteredInvoices
                .filter((inv) => {
                    if (inv.status !== 'settled') return false;
                    const d = new Date(inv.date);
                    return d >= start && d < end;
                })
                .reduce((sum, inv) => sum + (inv.total || 0), 0);

            return { month, income, total: income };
        });

        return {
            totalRevenue: invoiceTotal,
            pharmacyRevenue: pharmacy,
            labRevenue: labs,
            surgeryRevenue: surgeries,
            pendingBills,
            openInvoices,
            revenuePerMonth: perMonth,
            unbilled,
            monthly,
            monthlyIncome,
        };
    }, [state.invoices, state.unbilledCharges, intelligenceBounds]);

    const revenueSeries = [
        { key: 'consultations', label: 'Consultations', color: 'var(--color-primary)' },
        { key: 'pharmacy', label: 'Pharmacy', color: 'var(--color-accent)' },
        { key: 'labs', label: 'Labs', color: 'rgba(var(--brand-primary-rgb), 0.72)' },
        { key: 'surgeries', label: 'Surgeries', color: 'rgba(var(--brand-accent-rgb), 0.72)' },
    ] as const;

    const revenueSectionData = useMemo(() => {
        const settledInvoices = state.invoices.filter((inv) => inv.status === 'settled' && isDateWithinBounds(inv.date, intelligenceBounds));

        const makeRow = (label: string) => ({
            label,
            consultations: 0,
            pharmacy: 0,
            labs: 0,
            surgeries: 0,
            income: 0,
            total: 0,
        });

        if (revenueViewMode === 'Monthly') {
            const distribution = revenueData.monthly.map((row) => ({
                label: row.month,
                consultations: row.consultations || 0,
                pharmacy: row.pharmacy || 0,
                labs: row.labs || 0,
                surgeries: row.surgeries || 0,
                total: row.total || 0,
            }));
            const incomeTrend = revenueData.monthlyIncome.map((row) => ({
                label: row.month,
                income: row.income || 0,
                total: row.total || 0,
            }));
            return { distribution, incomeTrend };
        }

        if (revenueViewMode === 'Quarterly') {
            const quarters = [
                { label: 'Q1', from: 0, to: 2 },
                { label: 'Q2', from: 3, to: 5 },
                { label: 'Q3', from: 6, to: 8 },
                { label: 'Q4', from: 9, to: 11 },
            ];
            const distribution = quarters.map((q) => {
                const slice = revenueData.monthly.slice(q.from, q.to + 1);
                const consultations = slice.reduce((sum, m) => sum + (m.consultations || 0), 0);
                const pharmacy = slice.reduce((sum, m) => sum + (m.pharmacy || 0), 0);
                const labs = slice.reduce((sum, m) => sum + (m.labs || 0), 0);
                const surgeries = slice.reduce((sum, m) => sum + (m.surgeries || 0), 0);
                return {
                    label: q.label,
                    consultations,
                    pharmacy,
                    labs,
                    surgeries,
                    total: consultations + pharmacy + labs + surgeries,
                };
            });
            const incomeTrend = quarters.map((q) => {
                const slice = revenueData.monthlyIncome.slice(q.from, q.to + 1);
                const income = slice.reduce((sum, m) => sum + (m.income || 0), 0);
                return { label: q.label, income, total: income };
            });
            return { distribution, incomeTrend };
        }

        if (revenueViewMode === 'Yearly') {
            const yearsSet = new Set<number>();
            settledInvoices.forEach((inv) => {
                const d = new Date(inv.date);
                if (!Number.isNaN(d.getTime())) yearsSet.add(d.getFullYear());
            });
            const years = Array.from(yearsSet).sort((a, b) => a - b).slice(-5);
            const distribution = years.map((year) => {
                const row = makeRow(String(year));
                settledInvoices.forEach((inv) => {
                    const d = new Date(inv.date);
                    if (Number.isNaN(d.getTime()) || d.getFullYear() !== year) return;
                    inv.items.forEach((item) => {
                        const amount = item.amount || 0;
                        if (item.sourceType === 'consultation') row.consultations += amount;
                        if (item.sourceType === 'pharmacy') row.pharmacy += amount;
                        if (item.sourceType === 'lab') row.labs += amount;
                        if (item.sourceType === 'surgery') row.surgeries += amount;
                        row.income += amount;
                    });
                });
                row.total = row.consultations + row.pharmacy + row.labs + row.surgeries;
                return row;
            });
            const incomeTrend = distribution.map((row) => ({
                label: row.label,
                income: row.income,
                total: row.income,
            }));
            return { distribution, incomeTrend };
        }

        return { distribution: [], incomeTrend: [] };
    }, [state.invoices, revenueData.monthly, revenueData.monthlyIncome, revenueViewMode, intelligenceBounds]);
    const revenueDistributionTotal = revenueSectionData.distribution.reduce((sum, row) => sum + (row.total || 0), 0);
    const resourceData = useMemo(() => {
        const filteredDrugs = state.drugs;
        const filteredPurchaseOrders = state.purchaseOrders.filter((po) => isDateWithinBounds(po.date, intelligenceBounds));
        const filteredLabOrders = state.labOrders.filter((order) => isDateWithinBounds(order.date, intelligenceBounds));
        const skuCount = filteredDrugs.length;
        const totalUnits = filteredDrugs.reduce((sum, drug) => sum + (drug.stock || 0), 0);
        const classifiedDrugs = filteredDrugs.map((drug) => ({ drug, meta: getDrugInventoryMeta(drug) }));
        const lowStock = classifiedDrugs.filter(({ meta }) => meta.lowStock).length;
        const outOfStock = classifiedDrugs.filter(({ meta }) => meta.outOfStock).length;
        const stockoutRate = skuCount ? (outOfStock / skuCount) * 100 : 0;
        const expiringSoon = classifiedDrugs.filter(({ meta }) => meta.expiringIn30Days).length;
        const atRiskInventory = classifiedDrugs.filter(({ meta }) => meta.expired || meta.expiringSoon).length;
        const expiredLoss = classifiedDrugs
            .filter(({ meta }) => meta.expired)
            .reduce((sum, { drug }) => sum + (drug.stock || 0) * (drug.incomingPrice || drug.price || 0), 0);
        const deadStockValue = classifiedDrugs
            .filter(({ drug, meta }) => {
                const days = meta.expiry.daysUntilExpiry;
                return !meta.expired && !meta.outOfStock && (drug.stock || 0) > (drug.reorderLevel || 0) * 1.5 && days !== null && days >= 0 && days <= 90;
            })
            .reduce((sum, { drug }) => sum + (drug.stock || 0) * (drug.incomingPrice || drug.price || 0), 0);
        const healthyCount = classifiedDrugs.filter(({ meta }) => meta.healthy).length;
        const healthy = skuCount ? Math.round((healthyCount / skuCount) * 100) : 100;
        const pendingPOs = filteredPurchaseOrders.filter((po) => po.status === 'Pending').length;
        const pendingLabs = filteredLabOrders.filter(isLabOrderPending).length;
        const inventoryValue = filteredDrugs.reduce((sum, drug) => sum + (drug.stock || 0) * (drug.price || 0), 0);
        const purchaseValue = filteredPurchaseOrders.reduce((sum, po) => sum + (po.totalCost || 0), 0);
        const stockTurnover = inventoryValue > 0 ? Math.round((purchaseValue / inventoryValue) * 100) : 0;
        const reorderPending = classifiedDrugs.filter(({ meta }) => meta.lowStock || meta.outOfStock).length;

        const monthly = MONTH_NAMES.map((month) => ({ month, purchase: 0, expiryExposure: 0 }));
        filteredPurchaseOrders.forEach((po) => {
            const idx = monthIndex(po.date);
            if (idx >= 0) monthly[idx].purchase += po.totalCost || 0;
        });
        classifiedDrugs.forEach(({ drug, meta }) => {
            const idx = monthIndex(drug.expiry);
            if (idx >= 0 && (meta.expired || meta.expiringSoon)) monthly[idx].expiryExposure += (drug.stock || 0) * (drug.incomingPrice || drug.price || 0);
        });

        const atRiskAssets = classifiedDrugs
            .map(({ drug, meta }) => {
                const daysToExpiry = meta.expiry.daysUntilExpiry;
                const lowInventory = meta.lowStock;
                const outInventory = meta.outOfStock;
                const expiring = meta.expiringSoon || meta.expired;
                const severity = outInventory || meta.expired || (daysToExpiry !== null && daysToExpiry <= 7) ? 'critical' : lowInventory || expiring ? 'warning' : 'ok';
                return { ...drug, daysToExpiry, lowInventory, outInventory, expiring, severity };
            })
            .filter((drug) => drug.lowInventory || drug.outInventory || drug.expiring)
            .sort((a, b) => {
                const severityRank = { critical: 0, warning: 1, ok: 2 } as const;
                const levelDiff = severityRank[a.severity as keyof typeof severityRank] - severityRank[b.severity as keyof typeof severityRank];
                if (levelDiff !== 0) return levelDiff;
                const aDays = a.daysToExpiry ?? 365;
                const bDays = b.daysToExpiry ?? 365;
                if (aDays !== bDays) return aDays - bDays;
                return (a.stock || 0) - (b.stock || 0);
            });

        const byCategory = Object.values(
            filteredDrugs.reduce((acc: Record<string, { category: string; value: number }>, drug) => {
                const key = drug.category || 'Other';
                if (!acc[key]) acc[key] = { category: key, value: 0 };
                acc[key].value += drug.stock || 0;
                return acc;
            }, {}),
        );
        const categoryTotal = byCategory.reduce((sum, row) => sum + row.value, 0);

        return {
            totalUnits,
            skuCount,
            lowStock,
            outOfStock,
            stockoutRate,
            expiringSoon,
            atRiskInventory,
            healthyCount,
            healthy,
            pendingPOs,
            pendingLabs,
            inventoryValue,
            expiredLoss,
            deadStockValue,
            purchaseValue,
            stockTurnover,
            reorderPending,
            monthly,
            byCategory,
            categoryTotal,
            atRiskAssets,
        };
    }, [state.drugs, state.purchaseOrders, state.labOrders, intelligenceBounds]);

    const clinicalData = useMemo(() => {
        const filteredPatients = state.patients.filter((patient) => isDateWithinBounds(patient.admitDate, intelligenceBounds));
        const filteredAppointments = state.appointments.filter((appointment) => isDateWithinBounds(appointment.date, intelligenceBounds));
        const filteredSurgeries = state.surgeries.filter((surgery) => isDateWithinBounds(surgery.date, intelligenceBounds));
        const filteredLabOrders = state.labOrders.filter((order) => isDateWithinBounds(order.date, intelligenceBounds));
        const filteredInvoices = state.invoices.filter((invoice) => isDateWithinBounds(invoice.date, intelligenceBounds));
        const activeInpatients = filteredPatients.filter((patient) => ['admitted', 'critical', 'ot'].includes(patient.status)).length;
        const admissions = filteredPatients.filter((patient) => patient.status === 'admitted').length;
        const newBabies = filteredPatients.filter((patient) => patient.ward === 'Maternity' && patient.age <= 1).length;
        const pendingLabs = filteredLabOrders.filter(isLabOrderPending).length;
        const orInProgress = filteredSurgeries.filter((surgery) => surgery.status === 'In-Progress').length;
        const emergencyVisits = filteredAppointments.filter((appointment) => String(appointment.type || '').toLowerCase() === 'emergency').length;
        const totalLos = filteredPatients
            .filter((patient) => ['admitted', 'critical', 'ot'].includes(patient.status) && patient.admitDate)
            .reduce((sum, patient) => {
                const ts = new Date(patient.admitDate).getTime();
                if (Number.isNaN(ts)) return sum;
                return sum + Math.max(0, (Date.now() - ts) / 86400000);
            }, 0);
        const avgLos = activeInpatients ? totalLos / activeInpatients : 0;
        const completedOrActiveSurgeries = filteredSurgeries.filter((surgery) => {
            const status = String(surgery.status || '').trim().toLowerCase();
            return !['scheduled', 'pre-op', 'cancelled'].includes(status);
        });

        const monthly = MONTH_NAMES.map((month) => ({ month, appointments: 0 }));
        filteredAppointments.forEach((appointment) => {
            const idx = monthIndex(appointment.date);
            if (idx >= 0) monthly[idx].appointments += 1;
        });

        const currentInpatients = filteredPatients
            .filter((patient) => ['admitted', 'critical', 'ot'].includes(patient.status))
            .sort((a, b) => {
                const aDate = new Date(a.admitDate || '').getTime();
                const bDate = new Date(b.admitDate || '').getTime();
                return (Number.isNaN(bDate) ? 0 : bDate) - (Number.isNaN(aDate) ? 0 : aDate);
            });

        const topDoctors = Object.values(
            filteredAppointments.reduce((acc: Record<string, { name: string; value: number; meta: string }>, appointment) => {
                const key = appointment.doctor || 'Unknown Doctor';
                const staffHit = state.staff.find((member) => member.name === key);
                if (!acc[key]) acc[key] = { name: key, value: 0, meta: `${staffHit?.department || 'General'} - ${staffHit?.role || 'Doctor'}` };
                acc[key].value += 1;
                return acc;
            }, {}),
        ).sort((a, b) => b.value - a.value).slice(0, 6);

        const patientDoctor = filteredPatients.reduce((acc: Record<string, string>, patient) => {
            if (patient.uhid && patient.doctor) acc[patient.uhid] = patient.doctor;
            return acc;
        }, {});

        const topDoctorsRevenue = Object.values(
            filteredInvoices.reduce((acc: Record<string, { name: string; value: number; meta: string }>, invoice) => {
                const doctor = patientDoctor[invoice.patientUhid] || 'Unknown Doctor';
                const staffHit = state.staff.find((member) => member.name === doctor);
                if (!acc[doctor]) acc[doctor] = { name: doctor, value: 0, meta: 'Revenue Leader' };
                acc[doctor].value += invoice.total || 0;
                if (staffHit?.department) acc[doctor].meta = `${staffHit.department} - Revenue Leader`;
                return acc;
            }, {}),
        ).sort((a, b) => b.value - a.value).slice(0, 6);

        return {
            totalPatients: filteredPatients.length,
            activeInpatients,
            appointments: filteredAppointments.length,
            surgeries: completedOrActiveSurgeries.length,
            labs: filteredLabOrders.filter(isLabOrderHistoryItem).length,
            admissions,
            newBabies,
            avgLos,
            pendingLabs,
            orInProgress,
            emergencyVisits,
            monthly,
            currentInpatients,
            topDoctors,
            topDoctorsRevenue,
        };
    }, [state.patients, state.appointments, state.surgeries, state.labOrders, state.staff, state.invoices, intelligenceBounds]);

    const assetData = useMemo(() => {
        const now = Date.now();
        const total = assets.length;
        const live = assets.filter((asset) => asset.status === 'Available' || asset.status === 'In Use').length;
        const inUse = assets.filter((asset) => asset.status === 'In Use').length;
        const maintenance = assets.filter((asset) => asset.status === 'Maintenance').length;
        const decommissioned = assets.filter((asset) => asset.status === 'Decommissioned').length;
        const value = assets.reduce((sum, asset) => sum + (asset.purchaseCost || 0), 0);
        const maintenanceDue = assets.filter((asset) => {
            if (!asset.nextMaintenanceDate) return false;
            const ts = new Date(asset.nextMaintenanceDate).getTime();
            if (Number.isNaN(ts)) return false;
            const days = (ts - now) / 86400000;
            return days >= 0 && days <= 30;
        }).length;
        const overdue = assets.filter((asset) => {
            if (!asset.nextMaintenanceDate) return false;
            const ts = new Date(asset.nextMaintenanceDate).getTime();
            return !Number.isNaN(ts) && ts < now;
        }).length;
        const availability = total ? Math.round((live / total) * 100) : 0;
        const downtime = Math.max(total - live, 0);
        const utilization = total ? Math.round((inUse / total) * 100) : 0;
        const avgAge = total
            ? assets.reduce((sum, asset) => {
                const ts = asset.purchaseDate ? new Date(asset.purchaseDate).getTime() : now;
                if (Number.isNaN(ts)) return sum;
                return sum + (now - ts) / (365.25 * 86400000);
            }, 0) / total
            : 0;

        const monthly = MONTH_NAMES.map((month) => ({ month, total: 0, added: 0 }));
        assets.forEach((asset) => {
            const idx = monthIndex(asset.purchaseDate);
            if (idx >= 0) {
                monthly[idx].total += asset.purchaseCost || 0;
                monthly[idx].added += 1;
            }
        });

        const top = [...assets].sort((a, b) => (b.purchaseCost || 0) - (a.purchaseCost || 0)).slice(0, 6);

        return {
            total,
            live,
            inUse,
            maintenance,
            decommissioned,
            value,
            maintenanceDue,
            overdue,
            availability,
            downtime,
            utilization,
            avgAge,
            monthly,
            top,
        };
    }, [assets]);

    const workforceData = useMemo(() => {
        const filteredAttendance = state.attendance.filter((row: any) => isDateWithinBounds(row.date, intelligenceBounds));
        const filteredLeaves = state.leaveRequests.filter((request: any) => doesRangeOverlap(request.startDate, request.endDate, intelligenceBounds) || isDateWithinBounds(request.appliedOn, intelligenceBounds));
        const filteredTasks = state.tasks.filter((task: any) => isDateWithinBounds(task.date, intelligenceBounds));
        const activeStaffIds = new Set<string>();
        filteredAttendance.forEach((row: any) => activeStaffIds.add(row.staffId));
        filteredLeaves.forEach((request: any) => activeStaffIds.add(request.staffId));
        filteredTasks.forEach((task: any) => activeStaffIds.add(task.staffId));
        state.staff.forEach((staff: any) => {
            if (isDateWithinBounds(staff.joinDate, intelligenceBounds)) activeStaffIds.add(staff.id);
        });
        const scopedStaff = activeStaffIds.size > 0 ? state.staff.filter((s: any) => activeStaffIds.has(s.id)) : state.staff;

        const total = scopedStaff.length;
        const onDuty = scopedStaff.filter((s: any) => s.status === 'on-duty').length;
        const onLeave = scopedStaff.filter((s: any) => s.status === 'on-leave').length;
        const pendingLeaves = filteredLeaves.filter((r: any) => r.status === 'Pending').length;
        const avgRating = total ? (scopedStaff.reduce((acc: number, s: any) => acc + (s.rating || 0), 0) / total).toFixed(1) : '0.0';
        const attendanceRate = filteredAttendance.length
            ? Math.round((filteredAttendance.filter((row: any) => ['Present', 'Late', 'Overtime', 'Half Day'].includes(row.status)).length / filteredAttendance.length) * 100)
            : 0;
        const absentStaff = filteredAttendance.filter((row: any) => row.status === 'Absent').length;
        const overtimeHours = Math.round(
            filteredAttendance
                .filter((row: any) => row.status === 'Overtime')
                .reduce((sum: number, row: any) => sum + (Number.parseFloat(String(row.hours || '0')) || 0), 0),
        );
        const shiftVacancies = absentStaff + onLeave;

        const byDept = Object.values(
            scopedStaff.reduce((acc: Record<string, { name: string; value: number }>, s: any) => {
                const d = s.department || 'General';
                if (!acc[d]) acc[d] = { name: d, value: 0 };
                acc[d].value += 1;
                return acc;
            }, {})
        ).sort((a: any, b: any) => b.value - a.value).slice(0, 5);

        return {
            total,
            onDuty,
            onLeave,
            pendingLeaves,
            avgRating,
            capacityUtilization: total ? Math.round((onDuty / total) * 100) : 0,
            attendanceRate,
            absentStaff,
            overtimeHours,
            shiftVacancies,
            byDept,
        };
    }, [state.staff, state.leaveRequests, state.attendance, state.tasks, state.auditLogs, intelligenceBounds]);

    const cards = [
        { id: 'revenue' as Section, title: 'Revenue', icon: 'account_balance_wallet' },
        { id: 'clinical' as Section, title: 'Patients', icon: 'monitor_heart' },
        { id: 'resources' as Section, title: 'Inventory', icon: 'inventory_2' },
        { id: 'assets' as Section, title: 'Assets', icon: 'domain' },
        { id: 'workforce' as Section, title: 'Workforce', icon: 'groups' },
        { id: 'feed' as Section, title: 'Feed', icon: 'feed' },
    ];

    return (
        <div className="space-y-4 pb-8">
            {!section ? (
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                    {cards.map((card) => (
                        <div key={card.id} className="min-w-0">
                            <TopCard
                                active={false}
                                title={card.title}
                                icon={card.icon}
                                type={card.id}
                                onClick={() => navigate(`/intelligence/${card.id}`)}
                            />
                        </div>
                    ))}
                </div>
            ) : (
                <div className="mb-2">
                    <button
                        onClick={() => navigate('/intelligence')}
                        className="flex items-center gap-2 text-[13px] font-black text-slate-500 hover:text-slate-800 transition-colors bg-white/80 border border-slate-200 px-4 py-2.5 rounded-2xl shadow-sm hover:shadow hover:bg-white"
                    >
                        <span className="material-icons-outlined text-[18px]">arrow_back</span>
                        Back to Overview
                    </button>
                </div>
            )}

            {section && sectionsWithDateFilter.includes(section) && (
                <div className="rounded-xl border border-[#dfe8f1] bg-white/85 px-5 py-3 shadow-[0_18px_40px_-34px_rgba(15,23,42,0.28)] backdrop-blur-sm">
                    <div className="flex flex-col gap-4 xl:flex-row xl:items-center xl:justify-between">
                        <div className="flex flex-col gap-4 lg:flex-row lg:flex-wrap lg:items-center">
                            <div className="flex items-center gap-3 pr-2">
                                <div className="flex h-11 w-11 items-center justify-center rounded-2xl border border-slate-200 bg-slate-50 text-slate-500">
                                    <span className="material-icons-outlined text-[20px]">calendar_month</span>
                                </div>
                                <div>
                                    <p className="text-[11px] font-black uppercase tracking-[0.22em] text-slate-400">Date Range</p>
                                    <p className="text-[18px] font-black text-slate-900">Workspace Filter</p>
                                </div>
                            </div>

                            <div className="flex flex-wrap items-center gap-2">
                                {[
                                    { label: 'Today', days: 0 },
                                    { label: '7D', days: 6 },
                                    { label: '30D', days: 29 },
                                    { label: 'Custom', days: null }
                                ].map((preset) => (
                                    <button
                                        key={preset.label}
                                        onClick={() => {
                                            if (preset.days === null) return;
                                            const to = new Date();
                                            const from = new Date();
                                            from.setDate(from.getDate() - preset.days);
                                            setIntelligenceRange({ from: toDateInputValue(from), to: toDateInputValue(to) });
                                        }}
                                        className="h-11 px-5 rounded-full border border-slate-200 bg-white text-[12px] font-black text-slate-600 transition-colors hover:border-slate-300 hover:text-slate-900"
                                    >
                                        {preset.label}
                                    </button>
                                ))}
                            </div>

                            <div className="grid grid-cols-1 gap-2 sm:grid-cols-[minmax(180px,1fr)_auto_minmax(180px,1fr)] sm:items-center">
                                <label className="flex flex-col gap-1">
                                    <span className="px-3 text-[10px] font-black uppercase tracking-[0.22em] text-slate-400">From</span>
                                    <FormInput
                                        type="date"
                                        value={intelligenceRange.from}
                                        onChange={(event) => setIntelligenceRange((prev) => ({ ...prev, from: event.target.value }))}
                                        icon="calendar_today"
                                        className="h-11 bg-slate-50 text-sm font-black"
                                    />
                                </label>
                                <div className="hidden sm:flex h-11 items-center justify-center px-1 text-slate-300">
                                    <span className="material-icons-outlined text-[18px]">arrow_forward</span>
                                </div>
                                <label className="flex flex-col gap-1">
                                    <span className="px-3 text-[10px] font-black uppercase tracking-[0.22em] text-slate-400">To</span>
                                    <FormInput
                                        type="date"
                                        value={intelligenceRange.to}
                                        onChange={(event) => setIntelligenceRange((prev) => ({ ...prev, to: event.target.value }))}
                                        icon="calendar_today"
                                        className="h-11 bg-slate-50 text-sm font-black"
                                    />
                                </label>
                            </div>
                        </div>

                        <div className="flex items-center justify-end gap-3">
                            <button
                                onClick={() => setIntelligenceRange(getDefaultIntelligenceRange())}
                                className="h-11 px-5 rounded-2xl border border-slate-200 bg-white text-[13px] font-black text-slate-500 transition-colors hover:border-slate-300 hover:text-slate-800"
                            >
                                Reset
                            </button>
                            <button
                                className="h-11 px-7 rounded-2xl bg-primary text-[13px] font-black text-white shadow-md shadow-primary/25 transition-transform hover:-translate-y-0.5 hover:bg-primary-dark"
                            >
                                Apply
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {section === 'revenue' && (
                <div className="space-y-4 animate-in fade-in slide-in-from-bottom-8 duration-1000">
                    <div className="grid auto-rows-fr grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                        <Kpi label="Institute Revenue" value={money(revenueData.totalRevenue)} icon="account_balance_wallet" hint="Gross collections across all billing streams" tone="emerald" />
                        <Kpi label="Unbilled Exposure" value={money(revenueData.unbilled)} icon="pending_actions" hint="Pending billable charges not yet settled" tone="rose" />
                        <Kpi label="Realized Revenue" value={money(revenueData.totalRevenue)} icon="account_balance" hint="Settled billing revenue in the selected period" tone="blue" />
                        <Kpi label="Open Invoices" value={String(revenueData.openInvoices)} icon="receipt_long" hint="Unsettled invoices pending collection" tone="amber" />
                        <Kpi label="Revenue / Month" value={money(revenueData.revenuePerMonth)} icon="trending_up" hint="Average monthly billing throughput" tone="slate" />
                        <Kpi label="Pharmacy" value={money(revenueData.pharmacyRevenue)} icon="medication" hint="Medication sales and dispensation revenue" tone="indigo" />
                        <Kpi label="Lab" value={money(revenueData.labRevenue)} icon="science" hint="Diagnostics and pathology collections" tone="emerald" />
                        <Kpi label="Pending Bills" value={money(revenueData.pendingBills)} icon="pending_actions" hint="Outstanding invoice value" tone="amber" />
                    </div>

                    <div className="grid grid-cols-1 gap-4 xl:grid-cols-[1.55fr_1fr]">
                        <Panel
                            title="Revenue Intelligence"
                            subtitle="Period revenue breakdown with exact hover values"
                            icon="bar_chart"
                            right={(
                                <div className="flex flex-wrap items-center gap-2">
                                    {(['Monthly', 'Quarterly', 'Yearly'] as RevenueViewMode[]).map((mode) => (
                                        <button
                                            key={mode}
                                            onClick={() => setRevenueViewMode(mode)}
                                            className={`h-10 rounded-full px-4 text-[11px] font-black uppercase tracking-[0.16em] transition-all ${
                                                revenueViewMode === mode
                                                    ? 'bg-slate-900 text-white shadow-sm'
                                                    : 'border border-slate-200 bg-white text-slate-500 hover:border-slate-300 hover:text-slate-900'
                                            }`}
                                        >
                                            {mode}
                                        </button>
                                    ))}
                                </div>
                            )}
                        >
                            <div className="mb-5 grid grid-cols-1 gap-3 sm:grid-cols-3">
                                <div className="rounded-2xl border border-slate-200/80 bg-slate-50 px-4 py-3">
                                    <p className="text-[10px] font-black uppercase tracking-[0.2em] text-slate-400">Selected View</p>
                                    <p className="mt-2 text-xl font-black text-slate-900">{revenueViewMode}</p>
                                </div>
                                <div className="rounded-2xl px-4 py-3" style={{ border: '1px solid rgba(var(--brand-primary-rgb), 0.22)', backgroundColor: 'rgba(var(--brand-primary-rgb), 0.08)' }}>
                                    <p className="text-[10px] font-black uppercase tracking-[0.2em]" style={{ color: 'var(--color-primary)' }}>Period Revenue</p>
                                    <p className="mt-2 text-xl font-black tabular-nums" style={{ color: 'var(--color-primary-dark)' }}>{money(revenueDistributionTotal)}</p>
                                </div>
                                <div className="rounded-2xl px-4 py-3" style={{ border: '1px solid rgba(var(--brand-accent-rgb), 0.22)', backgroundColor: 'rgba(var(--brand-accent-rgb), 0.08)' }}>
                                    <p className="text-[10px] font-black uppercase tracking-[0.2em]" style={{ color: 'var(--color-accent)' }}>Period Rows</p>
                                    <p className="mt-2 text-xl font-black tabular-nums" style={{ color: 'var(--color-accent)' }}>{revenueSectionData.distribution.length}</p>
                                </div>
                            </div>

                            <div className="h-[340px] rounded-2xl border border-slate-100 px-2 py-3" style={{ background: 'linear-gradient(to bottom, white, rgba(var(--brand-primary-rgb), 0.04))' }}>
                                <ResponsiveContainer width="100%" height="100%">
                                    <BarChart data={revenueSectionData.distribution} margin={{ top: 18, right: 14, left: 0, bottom: 8 }} barGap={8}>
                                        <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#eef2f7" />
                                        <XAxis dataKey="label" axisLine={false} tickLine={false} tick={{ fill: '#94a3b8', fontSize: 11, fontWeight: 700 }} dy={8} />
                                        <YAxis axisLine={false} tickLine={false} tick={{ fill: '#94a3b8', fontSize: 11, fontWeight: 700 }} tickFormatter={money} />
                                        <Tooltip
                                            cursor={{ fill: '#f8fafc' }}
                                            offset={22}
                                            reverseDirection={{ x: false, y: true }}
                                            wrapperStyle={{ outline: 'none', pointerEvents: 'none' }}
                                            content={<RevenuePeriodTooltip />}
                                        />
                                        {revenueSeries.map((series) => (
                                            <Bar
                                                key={series.key}
                                                dataKey={series.key}
                                                name={series.label}
                                                stackId="revenue"
                                                fill={series.color}
                                                radius={series.key === 'consultations' ? [8, 8, 0, 0] : [0, 0, 0, 0]}
                                                barSize={26}
                                            />
                                        ))}
                                    </BarChart>
                                </ResponsiveContainer>
                            </div>
                        </Panel>

                        <Panel title="Settled Income Trend" subtitle="Matched against the same selected period" icon="monitoring">
                            <div className="mb-5 space-y-3">
                                <div className="rounded-2xl border border-slate-200/80 bg-slate-50 px-4 py-3">
                                    <p className="text-[10px] font-black uppercase tracking-[0.2em] text-slate-400">Settled Income</p>
                                    <p className="mt-2 text-xl font-black text-slate-900 tabular-nums">{money(revenueData.totalRevenue)}</p>
                                </div>
                                <div className="rounded-2xl px-4 py-3" style={{ border: '1px solid rgba(var(--brand-accent-rgb), 0.22)', backgroundColor: 'rgba(var(--brand-accent-rgb), 0.08)' }}>
                                    <p className="text-[10px] font-black uppercase tracking-[0.2em]" style={{ color: 'var(--color-accent)' }}>Unbilled Exposure</p>
                                    <p className="mt-2 text-xl font-black tabular-nums" style={{ color: 'var(--color-accent)' }}>{money(revenueData.unbilled)}</p>
                                </div>
                            </div>

                            <div className="h-[340px] rounded-2xl border border-slate-100 px-2 py-3" style={{ background: 'linear-gradient(to bottom, white, rgba(var(--brand-primary-rgb), 0.04))' }}>
                                <ResponsiveContainer width="100%" height="100%">
                                    <ComposedChart data={revenueSectionData.incomeTrend} margin={{ top: 10, right: 14, left: 0, bottom: 8 }}>
                                        <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#eef2f7" />
                                        <XAxis dataKey="label" axisLine={false} tickLine={false} tick={{ fill: '#94a3b8', fontSize: 11, fontWeight: 700 }} dy={8} />
                                        <YAxis axisLine={false} tickLine={false} tick={{ fill: '#94a3b8', fontSize: 11, fontWeight: 700 }} tickFormatter={money} />
                                        <Tooltip
                                            formatter={(value: number | string | undefined) => exactMoney(Number(value || 0))}
                                            contentStyle={{ borderRadius: '20px', border: 'none', boxShadow: TOOLTIP_SHADOW_LG }}
                                        />
                                        <Bar dataKey="income" name="Income" fill="var(--color-primary)" radius={[8, 8, 0, 0]} barSize={26} />
                                    </ComposedChart>
                                </ResponsiveContainer>
                            </div>
                        </Panel>
                    </div>
                </div>
            )}

            {section === 'resources' && (
                <div className="space-y-4 animate-in fade-in slide-in-from-bottom-8 duration-1000">
                    <div className="grid auto-rows-fr grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
                        <Kpi label="Total Units" value={String(resourceData.totalUnits)} icon="warehouse" hint="Total quantity tracked in current inventory" tone="slate" />
                        <Kpi label="Low Stock" value={String(resourceData.lowStock)} icon="warning" hint="SKUs below configured reorder threshold" tone="amber" />
                        <Kpi label="Out Of Stock" value={String(resourceData.outOfStock)} icon="remove_circle" hint="SKUs currently unavailable for dispensing" tone="rose" />
                        <Kpi label="Inventory Value" value={money(resourceData.inventoryValue)} icon="trending_up" hint="Current valuation of stocked inventory" tone="blue" />
                        <Kpi label="Expiring < 30D" value={String(resourceData.expiringSoon)} icon="schedule" hint="Batches due within 30 days only" tone="indigo" />
                        <Kpi label="Expiry Loss" value={money(resourceData.expiredLoss)} icon="warning" hint="Expired stock loss" tone="rose" />
                        <Kpi label="Dead Stock" value={money(resourceData.deadStockValue)} icon="inventory" hint="Slow-moving stock value" tone="amber" />
                        <Kpi label="Purchase Value" value={money(resourceData.purchaseValue)} icon="shopping_cart" hint="Purchases in current filter" tone="blue" />
                        <Kpi label="Stock Turnover" value={`${resourceData.stockTurnover}%`} icon="sync_alt" hint="Stock usage rate" tone="indigo" />
                        <Kpi label="Reorder Pending" value={String(resourceData.reorderPending)} icon="playlist_add_check_circle" hint="Items to restock" tone="slate" />
                    </div>

                    <div className="grid grid-cols-1 gap-4 xl:grid-cols-[1.55fr_1fr]">
                        <Panel title="Inventory Velocity" subtitle="Procurement burn vs expiry exposure with month trend" icon="auto_graph">
                            <div className="mb-5 grid grid-cols-1 gap-3 sm:grid-cols-3">
                                <div className="rounded-2xl border border-slate-200/80 bg-slate-50 px-4 py-3">
                                    <p className="text-[10px] font-black uppercase tracking-[0.2em] text-slate-400">Monthly Procurement</p>
                                    <p className="mt-2 text-xl font-black text-slate-900 tabular-nums">{money(resourceData.purchaseValue)}</p>
                                </div>
                                <div className="rounded-2xl border border-amber-200/80 bg-amber-50 px-4 py-3">
                                    <p className="text-[10px] font-black uppercase tracking-[0.2em] text-amber-500">Expiry Exposure</p>
                                    <p className="mt-2 text-xl font-black text-amber-700 tabular-nums">{money(resourceData.expiredLoss)}</p>
                                </div>
                                <div className="rounded-2xl px-4 py-3" style={{ border: '1px solid rgba(var(--brand-accent-rgb), 0.22)', backgroundColor: 'rgba(var(--brand-accent-rgb), 0.08)' }}>
                                    <p className="text-[10px] font-black uppercase tracking-[0.2em]" style={{ color: 'var(--color-accent)' }}>Velocity Index</p>
                                    <p className="mt-2 text-xl font-black tabular-nums" style={{ color: 'var(--color-accent)' }}>{resourceData.stockTurnover}%</p>
                                </div>
                            </div>
                            <div className="h-[330px] rounded-2xl border border-slate-100 px-2 py-3" style={{ background: 'linear-gradient(to bottom, white, rgba(var(--brand-primary-rgb), 0.04))' }}>
                                <ResponsiveContainer width="100%" height="100%">
                                    <ComposedChart data={resourceData.monthly} margin={{ top: 10, right: 14, left: 0, bottom: 8 }}>
                                        <defs>
                                            <linearGradient id="inventoryPurchaseFill" x1="0" y1="0" x2="0" y2="1">
                                                <stop offset="0%" stopColor="var(--color-primary)" stopOpacity={0.82} />
                                                <stop offset="100%" stopColor="var(--color-accent)" stopOpacity={0.42} />
                                            </linearGradient>
                                        </defs>
                                        <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#eef2f7" />
                                        <XAxis dataKey="month" axisLine={false} tickLine={false} tick={{ fill: '#94a3b8', fontSize: 11, fontWeight: 700 }} dy={8} />
                                        <YAxis axisLine={false} tickLine={false} tick={{ fill: '#94a3b8', fontSize: 11, fontWeight: 700 }} tickFormatter={(value: number) => `${Math.round(value / 1000)}K`} />
                                        <Tooltip contentStyle={{ borderRadius: '20px', border: 'none', boxShadow: TOOLTIP_SHADOW_LG }} />
                                        <Bar dataKey="purchase" name="Procurement" fill="url(#inventoryPurchaseFill)" radius={[8, 8, 0, 0]} barSize={24} />
                                        <Line type="monotone" dataKey="expiryExposure" name="Expiry Exposure" stroke="var(--color-accent)" strokeWidth={3} dot={{ r: 3, fill: 'var(--color-accent)' }} />
                                    </ComposedChart>
                                </ResponsiveContainer>
                            </div>
                        </Panel>

                        <Panel title="At-Risk Assets" subtitle="Critical stock and expiry alerts" icon="crisis_alert" className="flex flex-col">
                            <div className="space-y-3 flex-1">
                                {resourceData.atRiskAssets.slice(0, 5).map((drug: any) => (
                                    <div key={drug.id} className="rounded-2xl border border-slate-200/70 bg-white px-4 py-3.5 hover:border-slate-300 hover:shadow-sm transition-all">
                                        <div className="flex items-start justify-between gap-3">
                                            <div className="min-w-0">
                                                <p className="text-sm font-black text-slate-900 truncate">{drug.name}</p>
                                                <p className="mt-1 text-[10px] font-black uppercase tracking-[0.18em] text-slate-400 truncate">{drug.category || 'General'} | Batch {drug.batchNo}</p>
                                            </div>
                                            <span className={`inline-flex items-center rounded-full px-2.5 py-1 text-[10px] font-black uppercase tracking-[0.14em] ${
                                                drug.severity === 'critical' ? 'bg-rose-100 text-rose-700' : 'bg-amber-100 text-amber-700'
                                            }`}>
                                                {drug.severity}
                                            </span>
                                        </div>
                                        <div className="mt-3 grid grid-cols-3 gap-2 text-xs">
                                            <div className="rounded-lg bg-slate-50 px-2 py-1.5">
                                                <p className="text-[9px] font-black uppercase tracking-[0.14em] text-slate-400">Stock</p>
                                                <p className="mt-1 font-black text-slate-700">{drug.stock}</p>
                                            </div>
                                            <div className="rounded-lg bg-slate-50 px-2 py-1.5">
                                                <p className="text-[9px] font-black uppercase tracking-[0.14em] text-slate-400">Reorder</p>
                                                <p className="mt-1 font-black text-slate-700">{drug.reorderLevel}</p>
                                            </div>
                                            <div className="rounded-lg bg-slate-50 px-2 py-1.5">
                                                <p className="text-[9px] font-black uppercase tracking-[0.14em] text-slate-400">Expiry</p>
                                                <p className="mt-1 font-black text-slate-700">{drug.daysToExpiry === null ? 'NA' : `${drug.daysToExpiry}d`}</p>
                                            </div>
                                        </div>
                                    </div>
                                ))}
                                {!resourceData.atRiskAssets.length && (
                                    <div className="h-full flex flex-col items-center justify-center py-12 text-slate-300">
                                        <CheckCircle2 size={48} strokeWidth={1} className="mb-4 opacity-20" />
                                        <p className="font-bold italic">No immediate risks detected</p>
                                    </div>
                                )}
                            </div>
                        </Panel>
                    </div>

                    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                        <Panel title="Category Distribution" subtitle="Stock mix with premium category breakdown" icon="donut_large">
                            <div className="grid grid-cols-1 gap-4 lg:grid-cols-[1fr_1.05fr]">
                                <div className="h-[280px]">
                                    <ResponsiveContainer width="100%" height="100%">
                                        <PieChart>
                                            <Pie data={resourceData.byCategory as any} dataKey="value" nameKey="category" innerRadius={72} outerRadius={108} paddingAngle={4}>
                                                {resourceData.byCategory.map((_: any, idx: number) => (
                                                    <Cell key={idx} fill={PIE[idx % PIE.length]} />
                                                ))}
                                            </Pie>
                                            <Tooltip contentStyle={{ borderRadius: '20px', border: 'none', boxShadow: TOOLTIP_SHADOW_LG }} />
                                        </PieChart>
                                    </ResponsiveContainer>
                                </div>
                                <div className="space-y-3">
                                    {resourceData.byCategory
                                        .slice()
                                        .sort((a: any, b: any) => b.value - a.value)
                                        .slice(0, 6)
                                        .map((row: any, idx: number) => {
                                            const share = resourceData.categoryTotal ? Math.round((row.value / resourceData.categoryTotal) * 100) : 0;
                                            return (
                                                <div key={row.category} className="rounded-2xl border border-slate-200/70 bg-white px-4 py-3">
                                                    <div className="mb-2 flex items-center justify-between gap-3">
                                                        <div className="flex items-center gap-2 min-w-0">
                                                            <span className="inline-block h-2.5 w-2.5 rounded-full" style={{ backgroundColor: PIE[idx % PIE.length] }} />
                                                            <p className="truncate text-sm font-black text-slate-800">{row.category}</p>
                                                        </div>
                                                        <p className="text-xs font-black text-slate-500">{share}%</p>
                                                    </div>
                                                    <div className="h-2 rounded-full bg-slate-100">
                                                        <div className="h-full rounded-full" style={{ width: `${share}%`, backgroundColor: PIE[idx % PIE.length] }} />
                                                    </div>
                                                </div>
                                            );
                                        })}
                                </div>
                            </div>
                        </Panel>
                        <Panel title="Inventory Health Status" subtitle="Availability and stock posture" icon="analytics">
                            <div className="space-y-4 pt-4">
                                {[
                                    { label: 'Optimum Stock', value: resourceData.healthyCount, color: 'bg-emerald-500', icon: <CheckCircle2 size={16} /> },
                                    { label: 'Low Inventory', value: resourceData.lowStock, color: 'bg-amber-400', icon: <AlertCircle size={16} /> },
                                    { label: 'Critical / At Risk', value: resourceData.outOfStock + resourceData.atRiskInventory, color: 'bg-rose-500', icon: <Box size={16} /> },
                                ].map((row) => {
                                    const share = resourceData.skuCount ? Math.round((row.value / resourceData.skuCount) * 100) : 0;
                                    return (
                                        <div key={row.label} className="group">
                                            <div className="mb-3 flex items-center justify-between">
                                                <div className="flex items-center gap-2">
                                                    <span className={`${row.color.replace('bg-', 'text-')} opacity-80`}>{row.icon}</span>
                                                    <span className="text-[13px] font-black text-slate-700 tracking-tight uppercase tracking-wider">{row.label}</span>
                                                </div>
                                                <span className="text-sm font-black text-slate-400 group-hover:text-slate-900 transition-colors">{row.value} ({share}%)</span>
                                            </div>
                                            <div className="h-4 rounded-full bg-slate-100 overflow-hidden shadow-inner">
                                                <div className={`h-4 rounded-full ${row.color} transition-all duration-1000 ease-out`} style={{ width: `${share}%` }} />
                                            </div>
                                        </div>
                                    );
                                })}
                            </div>
                        </Panel>
                    </div>
                </div>
            )}

            {section === 'clinical' && (
                <div className="space-y-4 animate-in fade-in slide-in-from-bottom-8 duration-1000">
                    <div className="grid auto-rows-fr grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
                        <Kpi label="Active Inpatients" value={String(clinicalData.activeInpatients)} icon="group_add" hint="Patients currently admitted under care" tone="blue" />
                        <Kpi label="Appointments" value={String(clinicalData.appointments)} icon="calendar_month" hint="Scheduled consults across all departments" tone="indigo" />
                        <Kpi label="Avg LOS" value={`${Number.isFinite(clinicalData.avgLos) ? clinicalData.avgLos.toFixed(1) : '0.0'} days`} icon="schedule" hint="Average inpatient stay duration" tone="slate" />
                        <Kpi label="Pending Labs" value={String(clinicalData.pendingLabs)} icon="hourglass_top" hint="Orders waiting for sample processing/reporting" tone="amber" />
                        <Kpi label="OR In Progress" value={String(clinicalData.orInProgress)} icon="medical_services" hint="Current surgeries active in operation theaters" tone="rose" />
                        <Kpi label="Admissions" value={String(clinicalData.admissions)} icon="group_add" hint="Patients admitted" tone="blue" />
                        <Kpi label="Surgeries" value={String(clinicalData.surgeries)} icon="medical_services" hint="Surgeries done" tone="rose" />
                        <Kpi label="Emergency Visits" value={String(clinicalData.emergencyVisits)} icon="emergency" hint="Emergency patient visits" tone="amber" />
                        <Kpi label="Lab Tests" value={String(clinicalData.labs)} icon="biotech" hint="Lab tests done" tone="indigo" />
                        <Kpi label="New Babies" value={String(clinicalData.newBabies)} icon="child_care" hint="New babies born in hospital" tone="pink" />
                    </div>

                    <Panel title="Clinical Volume Trend" subtitle="Appointments volume" icon="show_chart">
                        <div className="h-[400px]">
                            <ResponsiveContainer width="100%" height="100%">
                                <AreaChart data={clinicalData.monthly}>
                                    <defs>
                                        <linearGradient id="colorApp" x1="0" y1="0" x2="0" y2="1"><stop offset="5%" stopColor="var(--color-primary)" stopOpacity={0.1} /><stop offset="95%" stopColor="var(--color-primary)" stopOpacity={0} /></linearGradient>
                                    </defs>
                                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
                                    <XAxis dataKey="month" axisLine={false} tickLine={false} tick={{ fill: '#94a3b8', fontSize: 12, fontWeight: 700 }} dy={10} />
                                    <YAxis axisLine={false} tickLine={false} tick={{ fill: '#94a3b8', fontSize: 12, fontWeight: 700 }} />
                                    <Tooltip contentStyle={{ borderRadius: '24px', border: 'none', boxShadow: TOOLTIP_SHADOW_LG }} />
                                    <Area type="monotone" dataKey="appointments" name="Appointments" stroke="var(--color-primary)" strokeWidth={4} fill="url(#colorApp)" />
                                </AreaChart>
                            </ResponsiveContainer>
                        </div>
                    </Panel>

                    <Panel
                        title="Current Patient Census"
                        subtitle="Only active inpatients with stay-duration tracking"
                        icon="table_rows"
                        right={(
                            <div className="flex items-center gap-2">
                                <span className="text-[10px] font-black uppercase tracking-[0.18em] text-slate-400">Status</span>
                                <FormSelect
                                    className="h-10 rounded-2xl text-sm font-bold"
                                    value={clinicalPatientFilter}
                                    onChange={(event) => setClinicalPatientFilter(event.target.value as 'all' | 'admitted' | 'critical' | 'ot')}
                                    options={[
                                        { value: 'all', label: 'All Current' },
                                        { value: 'critical', label: 'Critical' },
                                        { value: 'admitted', label: 'Admitted' },
                                        { value: 'ot', label: 'OT' },
                                    ]}
                                />
                            </div>
                        )}
                    >
                        <div className="overflow-hidden rounded-xl border border-slate-200/80">
                            <div className="overflow-x-auto">
                                <table className="table-unified w-full text-sm">
                                    <thead className="bg-slate-50 text-[11px] font-black uppercase tracking-[0.18em] text-slate-400">
                                        <tr>
                                            <th className="px-4 py-3 text-left">Patient</th>
                                            <th className="px-4 py-3 text-left">UHID</th>
                                            <th className="px-4 py-3 text-left">Ward / Bed</th>
                                            <th className="px-4 py-3 text-left">Doctor</th>
                                            <th className="px-4 py-3 text-left">Admit Date</th>
                                            <th className="px-4 py-3 text-left">Stay</th>
                                            <th className="px-4 py-3 text-left">Status</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-slate-100">
                                        {clinicalData.currentInpatients
                                            .filter((patient: any) => clinicalPatientFilter === 'all' || patient.status === clinicalPatientFilter)
                                            .slice(0, 10)
                                            .map((patient: any) => {
                                                const admitTs = new Date(patient.admitDate || '').getTime();
                                                const stayDays = Number.isNaN(admitTs) ? 0 : Math.max(1, Math.ceil((Date.now() - admitTs) / 86400000));
                                                return (
                                                    <tr key={patient.id} className="h-[62px]">
                                                        <td className="px-4 py-3 font-black text-slate-900">{patient.name}</td>
                                                        <td className="px-4 py-3 font-mono text-xs font-black" style={{ color: 'var(--color-primary)' }}>{patient.uhid}</td>
                                                        <td className="px-4 py-3 text-slate-600">{patient.ward || '-'} / {patient.bed || '-'}</td>
                                                        <td className="px-4 py-3 text-slate-600">{patient.doctor || '-'}</td>
                                                        <td className="px-4 py-3 text-slate-500">{patient.admitDate ? new Date(patient.admitDate).toLocaleDateString() : '-'}</td>
                                                        <td className="px-4 py-3 text-slate-900 font-black">{stayDays} day{stayDays === 1 ? '' : 's'}</td>
                                                        <td className="px-4 py-3">
                                                            <span className={`inline-flex rounded-full px-2.5 py-1 text-[10px] font-black uppercase tracking-[0.12em] ${
                                                                patient.status === 'critical' ? 'bg-rose-100 text-rose-700' : patient.status === 'ot' ? 'bg-blue-100 text-blue-700' : 'bg-emerald-100 text-emerald-700'
                                                            }`}>
                                                                {patient.status}
                                                            </span>
                                                        </td>
                                                    </tr>
                                                );
                                            })}
                                        {!clinicalData.currentInpatients.filter((patient: any) => clinicalPatientFilter === 'all' || patient.status === clinicalPatientFilter).length && (
                                            <tr>
                                                <td colSpan={7} className="py-16 text-center text-sm font-semibold text-slate-400">No active patients found for this filter.</td>
                                            </tr>
                                        )}
                                    </tbody>
                                </table>
                            </div>
                        </div>
                    </Panel>

                    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                        <DoctorList title="Top Practitioners" subtitle="Appointments-based leaderboard" rows={clinicalData.topDoctors} metricLabel="Appointments" />
                        <DoctorList title="Top Revenue Contributors" subtitle="Top 5 billing contributors" rows={clinicalData.topDoctorsRevenue} metricLabel="Revenue" valueFormatter={money} />
                    </div>
                </div>
            )}

            {section === 'assets' && (
                <div className="space-y-4 animate-in fade-in slide-in-from-bottom-8 duration-1000">
                    <div className="grid auto-rows-fr grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
                        <Kpi label="Total Assets" value={String(assetData.total)} icon="business" hint="Registered equipment and infrastructure units" tone="slate" />
                        <Kpi label="Asset Value" value={money(assetData.value)} icon="currency_rupee" hint="Capital value under active management" tone="emerald" />
                        <Kpi label="Maintenance Due" value={String(assetData.maintenanceDue)} icon="schedule" hint="Assets due for scheduled servicing within 30 days" tone="amber" />
                        <Kpi label="Overdue Maint." value={String(assetData.overdue)} icon="error" hint="Maintenance overdue and requires urgent attention" tone="rose" />
                        <Kpi label="In Maintenance" value={String(assetData.maintenance)} icon="build" hint="Assets presently under service or repair" tone="indigo" />
                    </div>

                    <AssetRegistryWorkspace showOverviewStats={false} createTrigger={assetCreateTrigger} />

                    <div className="grid grid-cols-1 gap-4 xl:grid-cols-[1.5fr_1fr]">
                        <Panel title="Lifecycle Assessment" subtitle="Cumulative asset value and procurement rate" icon="query_stats">
                            <div className="h-[300px]">
                                <ResponsiveContainer width="100%" height="100%">
                                    <AreaChart data={assetData.monthly}>
                                        <defs>
                                            <linearGradient id="colorAsset" x1="0" y1="0" x2="0" y2="1"><stop offset="5%" stopColor="var(--color-primary)" stopOpacity={0.1} /><stop offset="95%" stopColor="var(--color-primary)" stopOpacity={0} /></linearGradient>
                                        </defs>
                                        <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
                                        <XAxis dataKey="month" axisLine={false} tickLine={false} tick={{ fill: '#94a3b8', fontSize: 12, fontWeight: 700 }} dy={10} />
                                        <YAxis axisLine={false} tickLine={false} tick={{ fill: '#94a3b8', fontSize: 12, fontWeight: 700 }} />
                                        <Tooltip contentStyle={{ borderRadius: '24px', border: 'none', boxShadow: TOOLTIP_SHADOW_LG }} />
                                        <Area type="monotone" dataKey="total" stroke="var(--color-primary)" strokeWidth={4} fill="url(#colorAsset)" />
                                        <Line type="monotone" dataKey="added" stroke="var(--color-accent)" strokeWidth={3} dot={{ r: 4, fill: 'var(--color-accent)' }} />
                                    </AreaChart>
                                </ResponsiveContainer>
                            </div>
                        </Panel>
                        <Panel title="Valuation Leaderboard" subtitle="Highest value enterprise equipment" icon="stars">
                            <div className="space-y-4">
                                {assetData.top.map((asset) => (
                                    <div key={asset.id} className="group rounded-xl border border-slate-100 bg-white p-5 flex items-center justify-between hover:border-slate-300 hover:shadow-xl transition-all cursor-pointer">
                                        <div className="flex items-center gap-4">
                                            <div className="h-12 w-12 rounded-2xl bg-slate-900 border-4 border-slate-50 text-white flex items-center justify-center shadow-lg transition-transform group-hover:scale-110">
                                                <DollarSign size={20} strokeWidth={3} />
                                            </div>
                                            <div>
                                                <h4 className="font-black text-slate-900 tracking-tight leading-tight">{asset.name || asset.id}</h4>
                                                <p className="text-[10px] font-black uppercase tracking-widest text-slate-400 mt-1">{asset.category}</p>
                                            </div>
                                        </div>
                                        <div className="text-right">
                                            <p className="text-lg font-black text-slate-900 tracking-tight">{money(asset.purchaseCost || 0)}</p>
                                        </div>
                                    </div>
                                ))}
                                {!assetData.top.length && <div className="py-12 text-center italic text-slate-400">No data available</div>}
                            </div>
                        </Panel>
                    </div>
                </div>
            )}

            {section === 'workforce' && (
                <div className="space-y-4 animate-in fade-in slide-in-from-bottom-8 duration-1000">
                    <div className="grid auto-rows-fr grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
                        <Kpi label="Total Personnel" value={String(workforceData.total)} icon="groups" hint="Total active workforce in the roster" tone="slate" />
                        <Kpi label="On Duty Now" value={String(workforceData.onDuty)} icon="person_check" hint="Staff currently clocked in and active" tone="emerald" />
                        <Kpi label="Avg Staff Rating" value={String(workforceData.avgRating)} icon="star" hint="Composite quality score from evaluations" tone="indigo" />
                        <Kpi label="Pending Leaves" value={String(workforceData.pendingLeaves)} icon="event_busy" hint="Leave requests awaiting approval workflow" tone="amber" />
                        <Kpi label="Capacity Utilization" value={`${workforceData.capacityUtilization}%`} icon="psychology" hint="Current deployment against active roster size" tone="blue" />
                        <Kpi label="Attendance" value={`${workforceData.attendanceRate}%`} icon="event_available" hint="Staff present rate" tone="blue" />
                        <Kpi label="Absentees" value={String(workforceData.absentStaff)} icon="person_off" hint="Staff absent" tone="rose" />
                        <Kpi label="Overtime Hours" value={String(workforceData.overtimeHours)} icon="more_time" hint="Extra hours worked" tone="indigo" />
                        <Kpi label="Shift Vacancies" value={String(workforceData.shiftVacancies)} icon="groups_2" hint="Coverage gaps by leave or absence" tone="amber" />
                    </div>

                    <Panel title="Staff Department Density" subtitle="Staff distribution across active departments" icon="corporate_fare">
                        <div className="h-[360px]">
                            <ResponsiveContainer width="100%" height="100%">
                                <BarChart data={workforceData.byDept as any} layout="vertical" margin={{ top: 8, right: 18, left: 0, bottom: 8 }}>
                                    <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="#eef2f7" />
                                    <XAxis type="number" axisLine={false} tickLine={false} tick={{ fill: '#94a3b8', fontSize: 11, fontWeight: 700 }} />
                                    <YAxis dataKey="name" type="category" axisLine={false} tickLine={false} tick={{ fill: '#334155', fontSize: 12, fontWeight: 800 }} width={130} />
                                    <Tooltip cursor={{ fill: '#f8fafc' }} contentStyle={{ borderRadius: '20px', border: 'none', boxShadow: TOOLTIP_SHADOW_LG }} />
                                    <Bar dataKey="value" name="Staff" fill={ACCENT.workforce} radius={[0, 10, 10, 0]} barSize={26} />
                                </BarChart>
                            </ResponsiveContainer>
                        </div>
                    </Panel>
                </div>
            )}

            {section === 'feed' && (
                <div className="space-y-4 animate-in fade-in slide-in-from-bottom-8 duration-700">
                    <Panel
                        title="Activity Ledger"
                        subtitle="Patients-table style controls, pagination, and row management"
                        icon="table_chart"
                        right={<span className="text-xs uppercase tracking-[0.2em] font-black text-slate-400">Total {feed.length}</span>}
                    >
                        <div className="mb-4 grid grid-cols-1 gap-3 md:grid-cols-[minmax(0,1fr)_220px_180px]">
                            <input
                                value={search}
                                onChange={(event) => setSearch(event.target.value)}
                                placeholder="Search by user, module, action, or details..."
                                className="ui-control h-10 rounded-2xl px-3 text-sm"
                            />
                            <FormSelect
                                className="h-10 rounded-2xl text-sm font-semibold"
                                value={severity}
                                onChange={(event) => setSeverity(event.target.value as Severity)}
                                options={[
                                    { value: 'all', label: 'All Severities' },
                                    { value: 'info', label: 'Info' },
                                    { value: 'warning', label: 'Warning' },
                                    { value: 'critical', label: 'Critical' },
                                ]}
                            />
                            <FormSelect
                                className="h-10 rounded-2xl text-sm font-semibold"
                                value={String(feedPerPage)}
                                onChange={(event) => setFeedPerPage(Number(event.target.value))}
                                options={[
                                    { value: '10', label: '10 rows / page' },
                                    { value: '20', label: '20 rows / page' },
                                    { value: '50', label: '50 rows / page' },
                                ]}
                            />
                        </div>

                        <div className="bg-surface-light rounded-xl border border-border-light overflow-hidden flex flex-col table-card-patients-match">
                            <div className="overflow-x-auto overflow-y-visible table-scroll-patients-match">
                                <table className="table-unified w-full text-sm min-w-[980px]">
                                    <thead className="bg-slate-50 text-xs uppercase tracking-[0.2em] text-slate-400 font-black h-[48px]">
                                        <tr>
                                            <th className="px-4 py-3 text-left">Timestamp</th>
                                            <th className="px-4 py-3 text-left">User</th>
                                            <th className="px-4 py-3 text-left">Action</th>
                                            <th className="px-4 py-3 text-left">Module</th>
                                            <th className="px-4 py-3 text-left">Details</th>
                                            <th className="px-4 py-3 text-left">Severity</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-slate-100">
                                        {pagedFeed.map((log, idx) => (
                                            <tr key={`${log.id || idx}-${log.timestamp}`} className="h-[64px]">
                                                <td className="px-4 py-3 text-slate-500 whitespace-nowrap">{new Date(log.timestamp).toLocaleString()}</td>
                                                <td className="px-4 py-3 font-semibold text-slate-700">{log.userName}</td>
                                                <td className="px-4 py-3 font-black text-slate-900">{humanize(log.action)}</td>
                                                <td className="px-4 py-3 text-slate-600">{log.module}</td>
                                                <td className="px-4 py-3 text-slate-600">{log.details}</td>
                                                <td className="px-4 py-3">
                                                    <span className={`px-2 py-1 rounded-full text-xs font-black uppercase ${
                                                        log.severity === 'critical' ? 'bg-rose-100 text-rose-700' : log.severity === 'warning' ? 'bg-amber-100 text-amber-700' : 'bg-emerald-100 text-emerald-700'
                                                    }`}>
                                                        {log.severity}
                                                    </span>
                                                </td>
                                            </tr>
                                        ))}
                                        {pagedFeed.length > 0 && pagedFeed.length < feedPerPage && (
                                            Array.from({ length: feedPerPage - pagedFeed.length }).map((_, index) => (
                                                <tr key={`feed-empty-${index}`} className="h-[64px] border-0 border-transparent pointer-events-none">
                                                    <td colSpan={6}></td>
                                                </tr>
                                            ))
                                        )}
                                        {feed.length === 0 && (
                                            <tr>
                                                <td colSpan={6} className="h-[420px] text-center align-middle">
                                                    <EmptyState title="No Activity Logs" description="No activity events found for the current filters." icon="inbox" />
                                                </td>
                                            </tr>
                                        )}
                                    </tbody>
                                </table>
                            </div>
                            <div className="h-[64px] border-t border-border-light flex items-center">
                                <Pagination page={feedPage} total={feed.length} perPage={feedPerPage} onChange={setFeedPage} />
                            </div>
                        </div>
                    </Panel>
                </div>
            )}
        </div>
    );
}
