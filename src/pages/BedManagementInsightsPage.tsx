import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useDataStore } from '../context/dataStore';
import Pagination from '../components/ui/Pagination';
import { getCompletionRate, getProgressWidth } from '../utils/insightMetrics';

const PER_PAGE = 10;

const getStayDays = (admitDate?: string | null) => {
    if (!admitDate) return 0;
    const start = new Date(admitDate);
    if (Number.isNaN(start.getTime())) return 0;
    const today = new Date();
    start.setHours(0, 0, 0, 0);
    today.setHours(0, 0, 0, 0);
    const diffDays = Math.floor((today.getTime() - start.getTime()) / (1000 * 60 * 60 * 24));
    return Math.max(1, diffDays + 1);
};

export default function BedManagementInsightsPage() {
    const navigate = useNavigate();
    const { state } = useDataStore();
    const wards = state.wards || [];
    const allBeds = wards.flatMap((w: any) => (w.beds || []).map((b: any) => ({ ...b, wardName: w.name, wardId: w.id })));

    const totalBeds = allBeds.length;
    const availableBeds = allBeds.filter((b: any) => b.status === 'available').length;
    const occupiedBeds = allBeds.filter((b: any) => b.status === 'occupied').length;
    const reservedBeds = allBeds.filter((b: any) => b.status === 'reserved').length;
    const maintenanceBeds = allBeds.filter((b: any) => b.status === 'maintenance').length;
    const todayIso = new Date().toISOString().split('T')[0];
    const todayAdmissions = (state.patients || []).filter((p: any) => p.admitDate === todayIso && ['admitted', 'critical', 'ot'].includes(p.status));
    const todayDischargeReady = (state.patients || []).filter((p: any) => p.status === 'discharged' && p.admitDate === todayIso).length;
    const throughputPercent = totalBeds ? Math.round((occupiedBeds / totalBeds) * 100) : 0;
    const pulseTrend = totalBeds ? Math.round(((occupiedBeds - Math.max(1, reservedBeds)) / totalBeds) * 100) : 0;
    const avgWaitMinutes = Math.max(0, Math.round((reservedBeds * 20) / Math.max(1, totalBeds)));
    const nextEtaHours = Math.max(0.5, Number((Math.max(15, avgWaitMinutes) / 60).toFixed(1)));
    const analysingCount = occupiedBeds + reservedBeds + maintenanceBeds;
    const icuBeds = wards.filter((w: any) => /icu/i.test(w.name)).flatMap((w: any) => w.beds || []).length;
    const generalBeds = wards.filter((w: any) => !/icu/i.test(w.name)).flatMap((w: any) => w.beds || []).length;
    const criticalPatients = (state.patients || []).filter((p: any) => p.status === 'critical').length;
    const staffOnDutyTotal = Math.max(1, (state.staff || []).filter((s: any) => /nurse|duty|ward|doctor/i.test(`${s.role || ''} ${s.department || ''}`)).length);
    const staffOnDutyActive = Math.max(1, Math.min(staffOnDutyTotal, staffOnDutyTotal - Math.floor(Math.max(0, reservedBeds - 1) / 4)));
    const capacityPercent = Math.max(0, Math.min(100, Math.round((occupiedBeds / Math.max(1, totalBeds)) * 100)));
    const unbilledCompletedCount = (state.unbilledCharges || []).filter((c: any) => c.sourceType === 'room' && c.status === 'pending').length;
    const readyBedRate = getCompletionRate(availableBeds, totalBeds);

    const [calendarMonthOffset, setCalendarMonthOffset] = useState(0);
    const [selectedCalendarDate, setSelectedCalendarDate] = useState(() => new Date().toISOString().split('T')[0]);
    const [tableSearch, setTableSearch] = useState('');
    const [stayFilter, setStayFilter] = useState<'all' | 'critical' | 'long'>('all');
    const [page, setPage] = useState(1);
    const now = new Date();
    const monthStart = new Date(now.getFullYear(), now.getMonth() + calendarMonthOffset, 1);
    const calendarHeaderLabel = monthStart.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
    const firstWeekday = monthStart.getDay();
    const monthGridStart = new Date(monthStart);
    monthGridStart.setDate(1 - firstWeekday);
    const monthGrid = Array.from({ length: 42 }, (_, idx) => {
        const d = new Date(monthGridStart);
        d.setDate(monthGridStart.getDate() + idx);
        const dateKey = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
        return { day: d.getDate(), dateKey, inCurrentMonth: d.getMonth() === monthStart.getMonth() };
    });
    const buildBedEventsForDate = (dateKey: string) => [
        ...(state.patients || [])
            .filter((p: any) => p.admitDate === dateKey)
            .map((p: any) => ({ id: `adm-${p.id}`, kind: 'appointment' as const, title: `${p.name} admitted` })),
        ...allBeds
            .filter((b: any) => b.reservationExpiresAt && new Date(b.reservationExpiresAt).toISOString().split('T')[0] === dateKey)
            .map((b: any) => ({ id: `res-${b.id}`, kind: 'followup' as const, title: `${b.number} reservation` })),
        ...allBeds
            .filter((b: any) => b.status === 'maintenance' && dateKey === todayIso)
            .map((b: any) => ({ id: `mnt-${b.id}`, kind: 'maintenance' as const, title: `${b.number} maintenance` })),
    ];
    const selectedDateEvents = buildBedEventsForDate(selectedCalendarDate);
    const selectedDateLabel = (() => {
        const parsed = new Date(selectedCalendarDate);
        if (!Number.isFinite(parsed.getTime())) return selectedCalendarDate;
        return parsed.toLocaleDateString('en-US', { day: '2-digit', month: 'short', year: 'numeric' });
    })();
    const appointmentIndicator = selectedDateEvents.filter(e => e.kind === 'appointment').length;
    const followupIndicator = selectedDateEvents.filter(e => e.kind === 'followup').length;
    const maintenanceIndicator = selectedDateEvents.filter(e => e.kind === 'maintenance').length;
    const eventDotKindsForDate = (dateKey: string) => {
        const events = buildBedEventsForDate(dateKey);
        return {
            admit: events.some(e => e.kind === 'appointment'),
            reserve: events.some(e => e.kind === 'followup'),
            maintenance: events.some(e => e.kind === 'maintenance'),
        };
    };
    const occupiedRows = useMemo(() => {
        return wards.flatMap((ward: any) => {
            return (ward.beds || [])
                .filter((bed: any) => bed.status === 'occupied')
                .map((bed: any) => {
                    const patient = bed.patientUhid
                        ? (state.patients || []).find((p: any) => p.uhid === bed.patientUhid)
                        : bed.patientName
                            ? (state.patients || []).find((p: any) => p.name === bed.patientName)
                            : undefined;
                    const admitDate = patient?.admitDate || bed.admitDate || '';
                    const stayDays = getStayDays(admitDate);
                    const isCritical = patient?.status === 'critical';
                    return {
                        id: `${ward.id}-${bed.id}`,
                        wardId: ward.id,
                        bedId: bed.id,
                        patientName: patient?.name || bed.patientName || 'Unknown',
                        uhid: patient?.uhid || bed.patientUhid || '-',
                        wardName: ward.name,
                        bedNo: bed.number,
                        doctor: patient?.doctor || bed.doctorName || '-',
                        diagnosis: patient?.diagnosis || '-',
                        fromDate: admitDate || '-',
                        toDate: todayIso,
                        stayDays,
                        isCritical,
                    };
                });
        });
    }, [state.patients, todayIso, wards]);
    const filteredRows = useMemo(() => {
        return occupiedRows
            .filter((row) => {
                const query = tableSearch.trim().toLowerCase();
                if (!query) return true;
                return (
                    row.patientName.toLowerCase().includes(query) ||
                    row.uhid.toLowerCase().includes(query) ||
                    row.wardName.toLowerCase().includes(query) ||
                    row.diagnosis.toLowerCase().includes(query)
                );
            })
            .filter((row) => {
                if (stayFilter === 'all') return true;
                if (stayFilter === 'critical') return row.isCritical;
                return row.stayDays >= 7;
            })
            .sort((a, b) => b.stayDays - a.stayDays);
    }, [occupiedRows, stayFilter, tableSearch]);
    const displayRows = filteredRows.slice((page - 1) * PER_PAGE, page * PER_PAGE);

    useEffect(() => {
        setPage(1);
    }, [stayFilter, tableSearch]);

    return (
        <div className="space-y-4 w-full">
            <section className="relative overflow-hidden rounded-xl bg-gradient-to-r from-white via-slate-50 to-emerald-50/60 border border-slate-200/60 shadow-[0_18px_48px_-35px_rgba(15,23,42,0.65)]">
                <div className="border-t border-slate-200/60 bg-gradient-to-r from-white via-slate-50/60 to-emerald-50/30 p-4 md:p-5">
                    <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-stretch">
                        <article className="xl:col-span-6 rounded-xl border border-slate-200 bg-white p-4 shadow-[0_12px_30px_-28px_rgba(15,23,42,0.65)] h-[332px] flex flex-col">
                            <div className="flex items-start justify-between gap-4">
                                <div>
                                    <div className="flex items-end gap-3">
                                        <h2 className="text-4xl font-black leading-none text-slate-900">{reservedBeds + maintenanceBeds}</h2>
                                        <p className="text-sm font-bold uppercase tracking-wide text-slate-500 pb-1">Today&apos;s Pulse</p>
                                    </div>
                                    <div className="mt-2 flex flex-wrap items-center gap-1.5">
                                        <span className="rounded-full bg-blue-50 px-3 py-1 text-xs font-black uppercase tracking-wide text-blue-700">Bed Flow</span>
                                        <span className={`rounded-full px-3 py-1 text-xs font-black ${pulseTrend >= 0 ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-700'}`}>{pulseTrend >= 0 ? '+' : ''}{pulseTrend}%</span>
                                    </div>
                                </div>
                                <div className="h-10 w-10 rounded-xl bg-slate-100 flex items-center justify-center text-blue-600"><span className="material-icons-outlined">hotel</span></div>
                            </div>
                            <div className="mt-2 grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm border-y border-slate-100 py-2">
                                <div className="space-y-1.5">
                                    <div className="flex items-center justify-between"><span className="text-slate-600">Today Pending</span><strong className="text-slate-900 text-xl">{reservedBeds + maintenanceBeds}</strong></div>
                                    <div className="flex items-center justify-between"><span className="text-slate-600">Reserved / Maintenance</span><strong className="text-slate-900 text-xl">{reservedBeds + maintenanceBeds}</strong></div>
                                </div>
                                <div className="space-y-1.5">
                                    <div className="flex items-center justify-between"><span className="text-slate-600">Urgent Priority</span><strong className="text-red-600 text-xl">{criticalPatients}</strong></div>
                                    <div className="flex items-center justify-between"><span className="text-slate-600">Discharge Ready</span><strong className="text-slate-900 text-xl">{todayDischargeReady}</strong></div>
                                </div>
                            </div>
                            <div className="mt-1.5 grid grid-cols-2 lg:grid-cols-4 gap-1.5">
                                <div className="rounded-lg border border-slate-100 bg-slate-50 px-3 py-1.5 min-h-[66px] flex flex-col justify-between"><p className="text-[10px] font-bold uppercase tracking-wide text-slate-500">Ready Beds</p><p className="text-base font-black text-slate-800">{availableBeds}</p></div>
                                <div className="rounded-lg border border-slate-100 bg-slate-50 px-3 py-1.5 min-h-[66px] flex flex-col justify-between"><p className="text-[10px] font-bold uppercase tracking-wide text-slate-500">Occupied</p><p className="text-base font-black text-slate-800">{occupiedBeds}</p></div>
                                <div className="rounded-lg border border-slate-100 bg-slate-50 px-3 py-1.5 min-h-[66px] flex flex-col justify-between"><p className="text-[10px] font-bold uppercase tracking-wide text-slate-500">Queue</p><p className="text-base font-black text-slate-800">{reservedBeds}</p></div>
                                <div className="rounded-lg border border-slate-100 bg-slate-50 px-3 py-1.5 min-h-[66px] flex flex-col justify-between"><p className="text-[10px] font-bold uppercase tracking-wide text-slate-500">Average Wait Time</p><p className="text-base font-black text-slate-800">{avgWaitMinutes}m</p></div>
                            </div>
                            <div className="mt-2 pt-2">
                                <div className="h-4 rounded-full bg-slate-100 overflow-hidden border border-slate-200"><div className="h-full bg-gradient-to-r from-emerald-400 via-blue-500 to-emerald-400" style={{ width: `${getProgressWidth(throughputPercent)}%` }} /></div>
                                <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs">
                                    <p className="font-bold text-slate-700 min-w-0 break-words">WORKLOAD - Bed Utilization - {throughputPercent}%</p>
                                    <p className="font-semibold text-slate-500 shrink-0">ETA {nextEtaHours.toFixed(1)}h</p>
                                </div>
                            </div>
                        </article>
                        <article className="xl:col-span-6 rounded-xl border border-slate-200 bg-white p-4 shadow-[0_12px_30px_-28px_rgba(15,23,42,0.65)] h-[332px] flex flex-col">
                            <div className="flex items-start justify-between gap-4">
                                <div>
                                    <div className="flex items-end gap-3">
                                        <h2 className="text-4xl font-black leading-none text-slate-900">{analysingCount}</h2>
                                        <p className="text-sm font-bold uppercase tracking-wide text-slate-500 pb-1">Bed Status</p>
                                    </div>
                                    <div className="mt-2 flex flex-wrap items-center gap-1.5">
                                        <span className="rounded-full bg-orange-50 px-3 py-1 text-xs font-black uppercase tracking-wide text-orange-600">{reservedBeds} Delayed</span>
                                        <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-black uppercase tracking-wide text-slate-700">{availableBeds} Ready</span>
                                    </div>
                                </div>
                                <div className="h-10 w-10 rounded-xl bg-slate-100 flex items-center justify-center text-rose-500"><span className="material-icons-outlined">assignment_turned_in</span></div>
                            </div>
                            <div className="mt-1.5 space-y-1 text-sm border-y border-slate-100 py-2">
                                <div className="flex items-center justify-between"><span className="text-slate-600">Available</span><strong className="text-slate-900 text-2xl leading-none">{availableBeds}</strong></div>
                                <div className="flex items-center justify-between"><span className="text-slate-600">Occupied</span><strong className="text-slate-900 text-2xl leading-none">{occupiedBeds}</strong></div>
                                <div className="flex items-center justify-between"><span className="text-slate-600">Reserved</span><strong className="text-slate-900 text-2xl leading-none">{reservedBeds}</strong></div>
                                <div className="flex items-center justify-between"><span className="text-slate-600">Maintenance</span><strong className="text-slate-900 text-2xl leading-none">{maintenanceBeds}</strong></div>
                                <div className="flex items-center justify-between"><span className="text-slate-600">Critical Patients</span><strong className="text-slate-900 text-2xl leading-none">{criticalPatients}</strong></div>
                            </div>
                            <div className="mt-2 pt-2">
                                <div className="h-4 rounded-full bg-slate-100 overflow-hidden border border-slate-200"><div className="h-full bg-gradient-to-r from-emerald-400 via-cyan-500 to-emerald-400" style={{ width: `${getProgressWidth(readyBedRate)}%` }} /></div>
                                <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs">
                                    <p className="font-bold text-slate-700 min-w-0 break-words">{availableBeds} Available / {occupiedBeds} Occupied</p>
                                    <p className="font-semibold text-slate-500 shrink-0">{readyBedRate}% ready</p>
                                </div>
                            </div>
                        </article>
                        <div className="xl:col-span-12 grid grid-cols-1 lg:grid-cols-3 gap-5">
                            <article className="rounded-xl border border-slate-200 bg-white p-4 h-full flex flex-col">
                                <div className="flex items-center justify-between"><h4 className="text-4xl font-black text-slate-900 leading-none">{wards.length}</h4><span className="material-icons-outlined text-blue-500">apartment</span></div>
                                <p className="mt-1 text-2xl font-black text-slate-800">Wards</p>
                                <div className="mt-3 inline-flex rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-black uppercase tracking-wide text-emerald-700">{criticalPatients} Critical Queue</div>
                                <div className="mt-3 space-y-2 text-sm flex-1">
                                    <div className="flex items-center justify-between"><span className="text-slate-600">ICU Beds</span><strong className="text-slate-900 text-xl">{icuBeds}</strong></div>
                                    <div className="flex items-center justify-between"><span className="text-slate-600">General Beds</span><strong className="text-slate-900 text-xl">{generalBeds}</strong></div>
                                    <div className="flex items-center justify-between"><span className="text-slate-600">Maintenance</span><strong className="text-slate-900 text-xl">{maintenanceBeds}</strong></div>
                                    <div className="flex items-center justify-between"><span className="text-slate-600">Reserved</span><strong className="text-slate-900 text-xl">{reservedBeds}</strong></div>
                                </div>
                            </article>
                            <article className="rounded-xl border border-slate-200 bg-white p-4 h-full flex flex-col">
                                <div className="flex items-center justify-between"><h4 className="text-4xl font-black text-slate-900 leading-none">{todayAdmissions.length}</h4><span className="material-icons-outlined text-blue-500">event_available</span></div>
                                <p className="mt-1 text-2xl font-black text-slate-800">Admissions</p>
                                <div className="mt-3 inline-flex rounded-full bg-blue-50 px-2.5 py-0.5 text-[11px] font-black uppercase tracking-wide text-blue-700">{todayAdmissions.length} Visits Today</div>
                                <div className="mt-3 space-y-2 text-sm flex-1">
                                    <div className="flex items-center justify-between"><span className="text-slate-600">Admitted Today</span><strong className="text-slate-900 text-xl">{todayAdmissions.length}</strong></div>
                                    <div className="flex items-center justify-between"><span className="text-slate-600">Reserved Beds</span><strong className="text-slate-900 text-xl">{reservedBeds}</strong></div>
                                    <div className="flex items-center justify-between"><span className="text-slate-600">Discharge Ready</span><strong className="text-slate-900 text-xl">{todayDischargeReady}</strong></div>
                                    <div className="flex items-center justify-between"><span className="text-slate-600">Beds Left</span><strong className="text-slate-900 text-xl">{availableBeds}</strong></div>
                                </div>
                            </article>
                            <article className="rounded-xl border border-slate-200 bg-white p-4 h-full flex flex-col">
                                <div className="flex items-center justify-between"><h4 className="text-4xl font-black text-slate-900 leading-none">{capacityPercent}%</h4><span className="material-icons-outlined text-blue-500">inventory_2</span></div>
                                <p className="mt-1 text-2xl font-black text-slate-800">Capacity</p>
                                <div className="mt-3 inline-flex rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-black uppercase tracking-wide text-slate-700">{reservedBeds} In Queue</div>
                                <div className="mt-3 space-y-2 text-sm flex-1">
                                    <div className="flex items-center justify-between"><span className="text-slate-600">Staff On Duty</span><strong className="text-slate-900 text-xl">{staffOnDutyActive} / {staffOnDutyTotal}</strong></div>
                                    <div className="flex items-center justify-between"><span className="text-slate-600">Ready Beds</span><strong className="text-slate-900 text-xl">{availableBeds}</strong></div>
                                    <div className="flex items-center justify-between"><span className="text-slate-600">Critical Pending</span><strong className="text-slate-900 text-xl">{criticalPatients}</strong></div>
                                    <div className="flex items-center justify-between"><span className="text-slate-600">Room Unbilled</span><strong className="text-slate-900 text-xl">{unbilledCompletedCount}</strong></div>
                                </div>
                            </article>
                        </div>
                    </div>
                </div>
            </section>

            <section className="bg-surface-light rounded-xl shadow-sm border border-border-light overflow-hidden flex flex-col mt-4">
                <div className="h-[64px] px-5 border-b border-border-light flex items-center justify-between gap-4">
                    <h3 className="font-bold text-text-main text-lg flex items-center gap-2">
                        <span className="material-icons-outlined text-primary">table_chart</span>
                        Occupied Patient Stay Insights
                        <span className="text-xs bg-blue-50 text-blue-700 font-medium px-2.5 py-1 rounded-full ml-2">{filteredRows.length} records</span>
                    </h3>
                    <div className="flex items-center gap-2">
                        <button onClick={() => setStayFilter('all')} className={`px-3 py-1.5 rounded-lg text-xs font-semibold border ${stayFilter === 'all' ? 'bg-primary/10 text-primary border-primary/30' : 'bg-white text-slate-600 border-slate-200'}`}>All</button>
                        <button onClick={() => setStayFilter('critical')} className={`px-3 py-1.5 rounded-lg text-xs font-semibold border ${stayFilter === 'critical' ? 'bg-red-50 text-red-700 border-red-200' : 'bg-white text-slate-600 border-slate-200'}`}>Critical</button>
                        <button onClick={() => setStayFilter('long')} className={`px-3 py-1.5 rounded-lg text-xs font-semibold border ${stayFilter === 'long' ? 'bg-amber-50 text-amber-700 border-amber-200' : 'bg-white text-slate-600 border-slate-200'}`}>Long Stay (7+)</button>
                    </div>
                </div>
                <div className="px-5 py-3 border-b border-border-light">
                    <div className="relative w-full md:w-[360px]">
                        <span className="material-icons-outlined absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 text-[18px]">search</span>
                        <input
                            type="text"
                            value={tableSearch}
                            onChange={(e) => setTableSearch(e.target.value)}
                            placeholder="Search patient, UHID, ward, diagnosis..."
                            className="w-full h-10 pl-10 pr-3 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-primary/20"
                        />
                    </div>
                </div>
                <div className="overflow-x-auto overflow-y-hidden h-[560px] flex flex-col">
                    <table className="w-full text-left text-sm table-fixed min-w-[1200px]">
                        <thead className="bg-gray-50 text-text-muted uppercase text-xs font-semibold tracking-wider h-[48px]">
                            <tr>
                                <th className="px-5 py-3 w-[6%] text-center">S.No.</th>
                                <th className="px-5 py-3 w-[18%]">Patient</th>
                                <th className="px-5 py-3 w-[10%]">UHID</th>
                                <th className="px-5 py-3 w-[14%] text-center">Ward / Bed</th>
                                <th className="px-5 py-3 w-[9%]">From</th>
                                <th className="px-5 py-3 w-[9%]">To</th>
                                <th className="px-5 py-3 w-[10%] text-center">Total Days</th>
                                <th className="px-5 py-3 w-[10%]">Doctor</th>
                                <th className="px-5 py-3 w-[14%]">Diagnosis</th>
                                <th className="px-5 py-3 w-[10%] text-center">Actions</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-border-light">
                            {displayRows.map((row, index) => (
                                <tr key={row.id} className="h-[64px] hover:bg-gray-50 transition-colors">
                                    <td className="px-5 py-3 text-center text-text-muted font-medium">{(page - 1) * PER_PAGE + index + 1}</td>
                                    <td className="px-5 py-3 truncate">
                                        <p className="font-bold text-text-main truncate">{row.patientName}</p>
                                        {row.isCritical ? <p className="text-[10px] font-bold text-red-700 uppercase">Critical</p> : null}
                                    </td>
                                    <td className="px-5 py-3 font-mono text-primary font-semibold truncate">{row.uhid}</td>
                                    <td className="px-5 py-3 text-center">
                                        <p className="text-text-main font-semibold truncate">{row.wardName}</p>
                                        <p className="text-[10px] text-text-muted uppercase">Bed {row.bedNo}</p>
                                    </td>
                                    <td className="px-5 py-3 text-text-muted truncate">{row.fromDate}</td>
                                    <td className="px-5 py-3 text-text-muted truncate">{row.toDate}</td>
                                    <td className="px-5 py-3 text-center">
                                        <span className={`inline-block px-2 py-0.5 rounded text-[10px] font-bold uppercase ${row.stayDays >= 7 ? 'bg-amber-100 text-amber-700' : 'bg-blue-100 text-blue-700'}`}>{row.stayDays} days</span>
                                    </td>
                                    <td className="px-5 py-3 text-text-muted truncate">{row.doctor}</td>
                                    <td className="px-5 py-3 text-text-muted truncate">{row.diagnosis}</td>
                                    <td className="px-5 py-3">
                                        <div className="flex items-center justify-center gap-2">
                                            <button onClick={() => navigate(`/beds/${row.wardId}/${row.bedId}`)} className="px-2.5 py-1 rounded-lg border border-primary/30 text-primary text-xs font-semibold hover:bg-primary/10">View Bed</button>
                                            <button onClick={() => row.uhid !== '-' && navigate(`/patients/${row.uhid}`)} disabled={row.uhid === '-'} className="px-2.5 py-1 rounded-lg border border-primary/30 text-primary text-xs font-semibold hover:bg-primary/10 disabled:opacity-40 disabled:cursor-not-allowed">Patient</button>
                                        </div>
                                    </td>
                                </tr>
                            ))}
                            {displayRows.length > 0 && displayRows.length < PER_PAGE && (
                                <tr className="flex-1 border-0 border-transparent" />
                            )}
                            {filteredRows.length === 0 && (
                                <tr>
                                    <td colSpan={10} className="h-[460px] text-center text-slate-500 font-medium">No occupied patient rows match the selected filters.</td>
                                </tr>
                            )}
                        </tbody>
                    </table>
                </div>
                <Pagination page={page} total={filteredRows.length} perPage={PER_PAGE} onChange={setPage} />
            </section>
        </div>
    );
}
