import { useState, useRef, useMemo, useEffect } from 'react';
import { useDataStore, genId, skipNextBackendStateSync, type UnbilledCharge, type Surgery as StoreSurgery } from '../context/dataStore';
import Modal from '../components/ui/Modal';
import Pagination from '../components/ui/Pagination';
import EmptyState from '../components/ui/EmptyState';
import { FormField, FormInput, FormSelect, FormTextarea, FormSection, FormRow, FormSearchSelect } from '../components/ui/form';
import { useToast } from '../components/ui/Toast';
import { usePermissions } from '../context/permissions';
import { calculateDispenseQty } from '../utils/pharmacy';
import { useBackendPreference } from '../hooks/useBackendPreference';
import { createPharmacyOrder, createSurgery, createUnbilledCharge, deleteUnbilledChargeBySource, updateSurgery as updateSurgeryRequest } from '../utils/api';

// Local display type that the table uses
interface SurgeryDisplay {
    id: string;
    name: string;
    patient: string;
    uhid: string;
    surgeon: string;
    anesthetist: string;
    ot: string;
    date: string;
    time: string;
    duration: string;
    status: 'scheduled' | 'pre-op' | 'in-progress' | 'post-op' | 'completed' | 'cancelled';
    type: 'elective' | 'emergency';
    notes: string;
}

const surgeryTypes = [
    'LSCS (Cesarean Section)',
    'Laparoscopic Cholecystectomy',
    'Emergency Appendectomy',
    'Open Hernia Repair',
    'Dilatation & Curettage (D&C)',
    'Total Abdominal Hysterectomy',
    'Diagnostic Laparoscopy',
    'Pediatric Tonsillectomy',
    'NICU Intubation / Surfactant',
    'Myomectomy'
];

const statusConfig: Record<string, { label: string; color: string; step: number }> = {
    scheduled: { label: 'Scheduled', color: 'bg-blue-100 text-blue-700', step: 1 },
    'pre-op': { label: 'Pre-Op', color: 'bg-amber-100 text-amber-700', step: 2 },
    'in-progress': { label: 'In Surgery', color: 'bg-red-100 text-red-700', step: 3 },
    'post-op': { label: 'Post-Op', color: 'bg-purple-100 text-purple-700', step: 4 },
    completed: { label: 'Completed', color: 'bg-green-100 text-green-700', step: 5 },
    cancelled: { label: 'Cancelled', color: 'bg-gray-100 text-gray-500', step: 0 },
};

type SurgTab = 'today' | 'queue' | 'history';
const PER_PAGE = 10;
const asIsoDateKey = (value?: string) => {
    if (!value) return '';
    if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
    const parsed = new Date(value);
    if (!Number.isFinite(parsed.getTime())) return '';
    return `${parsed.getFullYear()}-${String(parsed.getMonth() + 1).padStart(2, '0')}-${String(parsed.getDate()).padStart(2, '0')}`;
};

type HeroIconPlacement = {
    icon: string;
    x: string;
    y: string;
    size: number;
    rotation: number;
    color: string;
    opacity: number;
    depth: 'foreground' | 'mid' | 'far';
    hideOnMobile?: boolean;
};

const SURGERY_HERO_ICONS: HeroIconPlacement[] = [
    { icon: 'biotech', x: '8%', y: '20%', size: 27, rotation: -12, color: 'text-cyan-500', opacity: 0.82, depth: 'mid' },
    { icon: 'vaccines', x: '15%', y: '73%', size: 24, rotation: 7, color: 'text-emerald-500', opacity: 0.84, depth: 'foreground' },
    { icon: 'monitor_heart', x: '25%', y: '14%', size: 21, rotation: 20, color: 'text-sky-500', opacity: 0.76, depth: 'far', hideOnMobile: true },
    { icon: 'health_and_safety', x: '32%', y: '74%', size: 25, rotation: -9, color: 'text-teal-500', opacity: 0.77, depth: 'mid', hideOnMobile: true },
    { icon: 'anesthesia', x: '42%', y: '10%', size: 19, rotation: 9, color: 'text-cyan-600', opacity: 0.62, depth: 'far', hideOnMobile: true },
    { icon: 'surgical', x: '91%', y: '22%', size: 28, rotation: 13, color: 'text-violet-500', opacity: 0.84, depth: 'mid' },
    { icon: 'healing', x: '85%', y: '72%', size: 24, rotation: -16, color: 'text-fuchsia-500', opacity: 0.82, depth: 'foreground' },
    { icon: 'ecg_heart', x: '75%', y: '13%', size: 21, rotation: -7, color: 'text-indigo-500', opacity: 0.74, depth: 'far', hideOnMobile: true },
    { icon: 'medication', x: '68%', y: '75%', size: 25, rotation: 12, color: 'text-rose-500', opacity: 0.75, depth: 'mid', hideOnMobile: true },
    { icon: 'emergency', x: '58%', y: '86%', size: 19, rotation: -11, color: 'text-emerald-600', opacity: 0.62, depth: 'far', hideOnMobile: true },
];

export default function SurgeriesPage() {
    const { state, dispatch } = useDataStore();
    const { create: canCreate, update: canUpdate } = usePermissions('surgeries');
    const doctors = state.staff.filter(s => s.role.toLowerCase().includes('doctor') || s.role.toLowerCase().includes('surgeon') || s.role.toLowerCase().includes('pediatrician') || s.role.toLowerCase().includes('gynecologist') || s.name.startsWith('Dr.'));

    const [activeTab, setActiveTab] = useState<SurgTab>('today');
    const [selectedSurgery, setSelectedSurgery] = useState<SurgeryDisplay | null>(null);
    const [showSchedule, setShowSchedule] = useState(false);
    const [todayPage, setTodayPage] = useState(1);
    const [queuePage, setQueuePage] = useState(1);
    const [historyPage, setHistoryPage] = useState(1);
    const [tableSearch, setTableSearch] = useState('');
    const [calendarMonthOffset, setCalendarMonthOffset] = useState(0);
    const [selectedCalendarDate, setSelectedCalendarDate] = useState(() => new Date().toISOString().split('T')[0]);

    // Prescription Shortcut State
    const { addToast } = useToast();
    const [showRxModal, setShowRxModal] = useState(false);
    const [prescriptions, setPrescriptions] = useState<any[]>([]);
    const [rxDrug, setRxDrug] = useState('');
    const [rxDosage, setRxDosage] = useState('');
    const [rxFreq, setRxFreq] = useState('');
    const [rxDuration, setRxDuration] = useState('');
    const [rxInstr, setRxInstr] = useState('');
    const [targetSurgery, setTargetSurgery] = useState<SurgeryDisplay | null>(null);

    const handleAddRx = () => {
        const drug = state.drugs.find(d => d.id === rxDrug);
        if (!drug) return;

        setPrescriptions([...prescriptions, {
            drugId: drug.id,
            name: `${drug.name} (${drug.generic})`,
            dosage: rxDosage,
            frequency: rxFreq,
            duration: rxDuration,
            instructions: rxInstr
        }]);

        setRxDrug(''); setRxDosage(''); setRxFreq(''); setRxDuration(''); setRxInstr('');
    };

    const removeRx = (idx: number) => {
        const newRx = [...prescriptions];
        newRx.splice(idx, 1);
        setPrescriptions(newRx);
    };

    const submitPrescription = async () => {
        if (!targetSurgery || prescriptions.length === 0) return;
        const linkedPatient = state.patients.find(p => p.uhid === targetSurgery.uhid);
        const linkedDoctor = state.staff.find(member => member.role === 'Doctor' && member.name === targetSurgery.surgeon);

        const orderId = `PHR-${Date.now()}`;
        const pricedItems = prescriptions.map((prescription) => {
            const qty = calculateDispenseQty(prescription.frequency, prescription.duration);
            return {
                ...prescription,
                qty
            };
        });
        const totalAmount = pricedItems.reduce((sum, p) => {
            const drug = state.drugs.find(d => d.id === p.drugId);
            return sum + (drug ? drug.price * (p.qty || 1) : 0);
        }, 0);

        const pharmacyOrder: any = {
            id: orderId,
            patientId: linkedPatient?.id,
            patientUhid: targetSurgery.uhid,
            doctorStaffId: linkedDoctor?.id,
            doctorId: linkedDoctor?.id || state.currentUser?.id || 'Direct',
            journeyId: linkedPatient?.journeyId,
            date: new Date().toISOString(),
            items: pricedItems,
            status: 'pending',
            billingStatus: 'unbilled',
            totalAmount
        };

        try {
            const savedOrder = await createPharmacyOrder(pharmacyOrder);
            const savedCharge = await createUnbilledCharge({
                id: orderId,
                patientId: linkedPatient?.id,
                patientUhid: targetSurgery.uhid,
                doctorId: linkedDoctor?.id || state.currentUser?.id || undefined,
                journeyId: linkedPatient?.journeyId,
                date: new Date().toISOString(),
                description: `Surgery Post-Op Meds: ${targetSurgery.name} (${targetSurgery.id})`,
                amount: totalAmount,
                sourceType: 'pharmacy',
                sourceId: orderId,
                status: 'pending'
            });
            skipNextBackendStateSync(2);
            dispatch({ type: 'ADD_PHARMACY_ORDER', payload: savedOrder });
            dispatch({ type: 'ADD_UNBILLED_CHARGE', payload: savedCharge });
            addToast('Post-op medications prescribed successfully', 'success');
            setPrescriptions([]);
            setShowRxModal(false);
            setTargetSurgery(null);
        } catch (error) {
            addToast(error instanceof Error ? error.message : 'Unable to prescribe post-op medications.', 'error');
        }
    };

    // Schedule form state
    const [surgFormProcedure, setSurgFormProcedure] = useState('');
    const [surgFormPatient, setSurgFormPatient] = useState('');  // stores UHID
    const [surgFormPatientName, setSurgFormPatientName] = useState('');  // auto-filled from patient
    const [surgFormSurgeon, setSurgFormSurgeon] = useState('');
    const [surgFormAnesthetist, setSurgFormAnesthetist] = useState('');
    const [surgFormDate, setSurgFormDate] = useState(new Date().toISOString().split('T')[0]);
    const [surgFormTime, setSurgFormTime] = useState('');
    const [surgFormOT, setSurgFormOT] = useState('OT-1');
    const [surgFormType, setSurgFormType] = useState<'elective' | 'emergency'>('elective');
    const [surgFormNotes, setSurgFormNotes] = useState('');
    const [surgFormCost, setSurgFormCost] = useState(0);
    const [surgFormWard, setSurgFormWard] = useState('');
    const [surgFormBed, setSurgFormBed] = useState('');

    const otOptions = useMemo(() => {
        const activeOts = (state.operationTheatres || [])
            .filter(ot => ot.status !== 'inactive')
            .map(ot => ot.name?.trim())
            .filter(Boolean) as string[];
        const base = activeOts.length ? activeOts : ['OT-1', 'OT-2', 'OT-3'];
        return Array.from(new Set(base)).sort((a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' }));
    }, [state.operationTheatres]);

    const procedureOptions = useMemo(() => {
        const existingProcedures = state.surgeries.map(surgery => surgery.procedure).filter(Boolean);
        const merged = Array.from(new Set([...surgeryTypes, ...existingProcedures]));
        return merged.sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' }));
    }, [state.surgeries]);

    // When patient changes, auto-populate name
    const handlePatientSelect = (value: string) => {
        setSurgFormPatient(value);
        const normalized = value.trim().toLowerCase();
        const patient = state.patients.find(p =>
            p.uhid.toLowerCase() === normalized ||
            p.name.toLowerCase() === normalized
        );
        setSurgFormPatientName(patient?.name || value);
        setSurgFormWard(patient?.ward || '');
        setSurgFormBed(patient?.bed || '');
        if (patient?.doctor) setSurgFormSurgeon(patient.doctor);
    };

    const handleStatusChange = async (surgeryId: string, newStatus: string) => {
        const surgeryDisplay = allSurgeries.find(s => s.id === surgeryId);
        if (!surgeryDisplay) return;

        // Map input string to the precise StoreSurgery['status'] type
        let storeStatus: StoreSurgery['status'] = 'Scheduled';
        if (newStatus === 'In-Progress' || newStatus.toLowerCase() === 'in-progress') storeStatus = 'In-Progress';
        else if (newStatus === 'Completed' || newStatus.toLowerCase() === 'completed') storeStatus = 'Completed';

        // Find original in store
        const originalSurgery = state.surgeries.find(s => s.id === surgeryId);
        if (originalSurgery) {
            try {
                const savedSurgery = await updateSurgeryRequest(surgeryId, { ...originalSurgery, status: storeStatus });
                if (newStatus === 'Cancelled') {
                    await deleteUnbilledChargeBySource(surgeryId);
                    skipNextBackendStateSync(2);
                    dispatch({
                        type: 'UPDATE_SURGERY',
                        payload: savedSurgery
                    });
                    dispatch({ type: 'REMOVE_UNBILLED_CHARGE', payload: { sourceId: surgeryId } });
                    addToast('Surgery cancelled and charge removed', 'info');
                } else {
                    skipNextBackendStateSync();
                    dispatch({
                        type: 'UPDATE_SURGERY',
                        payload: savedSurgery
                    });
                    addToast(`Surgery marked as ${newStatus}`, 'success');
                }
            } catch (error) {
                addToast(error instanceof Error ? error.message : 'Unable to update surgery.', 'error');
            }
        } else if (newStatus === 'Cancelled') {
            addToast('Surgery not found in live records', 'error');
        }
    };

    const handleScheduleSurgery = async () => {
        const now = new Date();
        const draftTime = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
        const resolvedProcedure = surgFormProcedure.trim() || 'Procedure Pending';
        const resolvedPatientRef = surgFormPatient.trim() || surgFormPatientName.trim() || `SURG-WALKIN-${Date.now()}`;
        const resolvedPatientName = surgFormPatientName.trim() || surgFormPatient.trim() || 'Patient Pending';
        const resolvedSurgeon = surgFormSurgeon.trim() || 'Doctor Pending';
        const resolvedDate = surgFormDate || new Date().toISOString().split('T')[0];
        const resolvedTime = surgFormTime || draftTime;
        const resolvedOt = surgFormOT || otOptions[0] || 'OT-1';
        const shouldCheckConflict = Boolean(surgFormTime && (surgFormOT || surgFormSurgeon));
        const conflictingSurgery = shouldCheckConflict
            ? state.surgeries.find((s) =>
                s.date === resolvedDate &&
                s.startTime === resolvedTime &&
                s.status !== 'Completed' &&
                ((surgFormOT && s.ot === resolvedOt) || (surgFormSurgeon && s.surgeon === resolvedSurgeon))
            )
            : null;
        if (conflictingSurgery) {
            addToast('Schedule conflict detected for OT or surgeon at the selected time.', 'error');
            return;
        }
        const normalizedPatient = resolvedPatientRef.toLowerCase();
        const patient = state.patients.find(p =>
            p.uhid.toLowerCase() === normalizedPatient ||
            p.name.toLowerCase() === normalizedPatient
        );
        const surgeonStaff = state.staff.find(member => member.name === resolvedSurgeon);
        const surgeryId = genId('SURG', state.hospitalConfig?.hospitalCode || 'SR');
        try {
            const savedSurgery = await createSurgery({
                id: surgeryId,
                patientId: patient?.id,
                patientUhid: patient?.uhid || resolvedPatientRef,
                journeyId: patient?.journeyId,
                patientName: patient?.name || resolvedPatientName,
                procedure: resolvedProcedure,
                surgeonStaffId: surgeonStaff?.id,
                surgeon: resolvedSurgeon,
                anesthetist: surgFormAnesthetist || undefined,
                ot: resolvedOt,
                date: resolvedDate,
                startTime: resolvedTime,
                endTime: '',
                notes: surgFormNotes,
                status: 'Scheduled',
                type: surgFormType,
                estimatedCost: surgFormCost || 0,
                ward: surgFormWard,
                bed: surgFormBed
            });
            const savedCharge = await createUnbilledCharge({
                id: `UC-${Date.now()}`,
                patientId: patient?.id,
                patientUhid: patient?.uhid || resolvedPatientRef,
                journeyId: patient?.journeyId,
                doctorId: surgeonStaff?.id,
                date: resolvedDate,
                description: `Surgery: ${resolvedProcedure} | Surgery ID: ${surgeryId}`,
                amount: surgFormCost || 0,
                sourceType: 'surgery',
                sourceId: surgeryId,
                status: 'pending'
            } as UnbilledCharge as unknown as Record<string, unknown>);
            skipNextBackendStateSync(2);
            dispatch({
                type: 'ADD_SURGERY',
                payload: savedSurgery
            });
            dispatch({ type: 'ADD_UNBILLED_CHARGE', payload: savedCharge });
            addToast('Surgery scheduled successfully', 'success');
            setShowSchedule(false);
            setSurgFormProcedure(''); setSurgFormPatient(''); setSurgFormPatientName('');
            setSurgFormSurgeon(''); setSurgFormAnesthetist(''); setSurgFormDate(new Date().toISOString().split('T')[0]); setSurgFormTime('');
            setSurgFormOT(otOptions[0] || 'OT-1'); setSurgFormType('elective');
            setSurgFormNotes(''); setSurgFormCost(0);
            setSurgFormWard(''); setSurgFormBed('');
        } catch (error) {
            addToast(error instanceof Error ? error.message : 'Unable to schedule surgery.', 'error');
        }
    };

    useEffect(() => {
        if (!otOptions.includes(surgFormOT)) {
            setSurgFormOT(otOptions[0] || 'OT-1');
        }
    }, [otOptions, surgFormOT]);

    // Build display list from live state.surgeries only
    const allSurgeries: SurgeryDisplay[] = useMemo(() => {
        const fromStore: SurgeryDisplay[] = state.surgeries.map(s => {
            const patient = state.patients.find(p => p.uhid === s.patientUhid);
            return {
                id: s.id,
                name: s.procedure,
                patient: s.patientName || patient?.name || s.patientUhid,
                uhid: s.patientUhid,
                surgeon: s.surgeon,
                anesthetist: s.anesthetist || '',
                ot: s.ot || 'OT-1',
                date: s.date,
                time: s.startTime,
                duration: '',
                status: s.status.toLowerCase() as SurgeryDisplay['status'],
                type: s.type || 'elective',
                notes: s.notes
            };
        });
        // Newest first for store entries
        return [...fromStore.reverse()];
    }, [state.surgeries, state.patients]);

    // ─── Developer Layout Controls ──────────────────────────────────
    const filteredHistorySurgeries = useMemo(() => {
        return allSurgeries.filter(s => s.status === 'completed' || s.status === 'cancelled');
    }, [allSurgeries]);

    const isDevMode = false;
    const { value: columnWidths, setValue: setColumnWidths } = useBackendPreference<number[]>('tableWidths_Surgeries', [60, 200, 250, 180, 150, 100, 110, 80]);
    const resizingRef = useRef<{ index: number; startX: number; startWidth: number } | null>(null);

    const onMouseDown = (e: React.MouseEvent, index: number) => {
        if (!isDevMode) return;
        resizingRef.current = {
            index,
            startX: e.pageX,
            startWidth: columnWidths[index]
        };
        document.body.style.cursor = 'col-resize';
        document.addEventListener('mousemove', onMouseMove);
        document.addEventListener('mouseup', onMouseUp);
    };

    const onMouseMove = (e: MouseEvent) => {
        if (!resizingRef.current) return;
        const { index, startX, startWidth } = resizingRef.current;
        const newWidth = Math.max(50, startWidth + (e.pageX - startX));
        setColumnWidths(prev => {
            const next = [...prev];
            next[index] = newWidth;
            return next;
        });
    };

    const onMouseUp = () => {
        resizingRef.current = null;
        document.body.style.cursor = 'default';
        document.removeEventListener('mousemove', onMouseMove);
        document.removeEventListener('mouseup', onMouseUp);
    };

    const todaySurgeries = useMemo(() => {
        const todayStr = new Date().toISOString().split('T')[0];
        return allSurgeries.filter(s => {
            // Ensure s.date is compared in YYYY-MM-DD format
            let surgeryDateStr = s.date;
            try {
                // If it's already ISO format, use as is. If it's a date string like "Oct 27, 2023", convert it.
                if (!s.date.includes('-') && s.date.includes(',')) {
                    surgeryDateStr = new Date(s.date).toISOString().split('T')[0];
                }
            } catch (e) {
                console.error("Date parse error", e);
            }
            return surgeryDateStr === todayStr && s.status !== 'scheduled' && s.status !== 'completed' && s.status !== 'cancelled';
        });
    }, [allSurgeries]);

    const searchTerm = tableSearch.trim().toLowerCase();
    const matchesSearch = (surgery: SurgeryDisplay) => {
        if (!searchTerm) return true;
        return [
            surgery.id,
            surgery.name,
            surgery.patient,
            surgery.uhid,
            surgery.surgeon,
            surgery.anesthetist,
            surgery.ot,
            surgery.date,
            surgery.time,
            surgery.status,
            surgery.type,
            surgery.notes
        ].some(value => String(value || '').toLowerCase().includes(searchTerm));
    };

    const filteredTodaySurgeries = useMemo(() => todaySurgeries.filter(matchesSearch), [todaySurgeries, searchTerm]);
    const todaySlice = filteredTodaySurgeries.slice((todayPage - 1) * PER_PAGE, todayPage * PER_PAGE);
    const queueSurgeries = useMemo(() => {
        return allSurgeries
            .filter(s => s.status === 'scheduled')
            .sort((a, b) => {
                const aTs = new Date(`${a.date} ${a.time || '00:00'}`).getTime();
                const bTs = new Date(`${b.date} ${b.time || '00:00'}`).getTime();
                return aTs - bTs;
            });
    }, [allSurgeries]);
    const filteredQueueSurgeries = useMemo(() => queueSurgeries.filter(matchesSearch), [queueSurgeries, searchTerm]);
    const queueSlice = filteredQueueSurgeries.slice((queuePage - 1) * PER_PAGE, queuePage * PER_PAGE);

    useEffect(() => {
        setTodayPage(1);
        setQueuePage(1);
        setHistoryPage(1);
    }, [tableSearch]);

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
    const buildSurgeryEventsForDate = (dateKey: string) => allSurgeries
        .filter(s => asIsoDateKey(s.date) === dateKey)
        .map(s => ({
            id: s.id,
            title: s.name,
            type: s.type,
            status: s.status,
            time: s.time || '09:00',
        }))
        .sort((a, b) => String(a.time).localeCompare(String(b.time)));
    const selectedDateEvents = buildSurgeryEventsForDate(selectedCalendarDate);
    const selectedDateLabel = (() => {
        const parsed = new Date(selectedCalendarDate);
        if (!Number.isFinite(parsed.getTime())) return selectedCalendarDate;
        return parsed.toLocaleDateString('en-US', { day: '2-digit', month: 'short', year: 'numeric' });
    })();
    const appointmentIndicator = selectedDateEvents.length;
    const followupIndicator = selectedDateEvents.filter(e => e.status === 'post-op' || e.status === 'pre-op').length;
    const maintenanceIndicator = selectedDateEvents.filter(e => e.status === 'cancelled').length;
    const eventDotKindsForDate = (dateKey: string) => {
        const events = buildSurgeryEventsForDate(dateKey);
        return {
            elective: events.some(e => e.type === 'elective'),
            emergency: events.some(e => e.type === 'emergency'),
            progress: events.some(e => e.status === 'in-progress' || e.status === 'post-op'),
        };
    };

    return (
        <div className="space-y-4 h-full flex flex-col pb-24">
            <div className="space-y-4 w-full">
                <section className="relative overflow-hidden rounded-xl bg-gradient-to-r from-white via-slate-50 to-emerald-50/60 border border-slate-200/60 shadow-[0_18px_48px_-35px_rgba(15,23,42,0.65)]">
                    <div className="absolute top-0 right-0 -mr-20 -mt-20 w-80 h-80 bg-emerald-500 opacity-[0.08] rounded-full blur-3xl pointer-events-none"></div>
                    <div className="relative z-10 h-[180px] md:h-[220px] flex items-center justify-center py-5 md:py-6 px-4">
                        {SURGERY_HERO_ICONS.map(({ icon, x, y, size, rotation, color, opacity, depth, hideOnMobile }) => {
                            const depthClass = depth === 'foreground'
                                ? 'drop-shadow-[0_8px_12px_rgba(8,145,178,0.15)]'
                                : depth === 'mid'
                                    ? 'drop-shadow-[0_5px_8px_rgba(15,23,42,0.12)]'
                                    : 'drop-shadow-[0_2px_4px_rgba(15,23,42,0.08)]';
                            return (
                                <span
                                    key={icon}
                                    className={`absolute material-icons-outlined pointer-events-none ${color} ${depthClass} ${hideOnMobile ? 'hidden sm:block' : ''}`}
                                    style={{
                                        left: x,
                                        top: y,
                                        fontSize: `${size}px`,
                                        opacity,
                                        transform: `translate(-50%, -50%) rotate(${rotation}deg)`,
                                    }}
                                    aria-hidden="true"
                                >
                                    {icon}
                                </span>
                            );
                        })}
                        <img
                            src="/surgeries-banner.svg"
                            alt="Surgeries visual"
                            className="h-[112%] md:h-[118%] w-auto max-w-full object-contain mx-auto"
                            loading="lazy"
                        />
                    </div>
                </section>
                <section>
                {/* Tabs */}
                <div className="flex flex-col gap-3">
                    {canCreate && (
                        <div className="flex justify-start sm:justify-end">
                            <button
                                onClick={() => setShowSchedule(true)}
                                type="button"
                                aria-label="Schedule Surgery"
                                title="Schedule Surgery"
                                className="ui-btn ui-btn-accent h-10 px-4 whitespace-nowrap"
                            >
                                <span className="material-icons-outlined text-lg">add_circle</span>
                                <span className="text-sm font-semibold">Schedule Surgery</span>
                            </button>
                        </div>
                    )}
                    <div className="overflow-x-auto no-scrollbar lg:flex-1">
                        <div className="ui-segmented-control min-w-max">
                            {([
                                { key: 'today' as SurgTab, label: "Today's Schedule", icon: 'today' },
                                { key: 'queue' as SurgTab, label: `Surgery Queue (${queueSurgeries.length})`, icon: 'pending_actions' },
                                { key: 'history' as SurgTab, label: 'Surgery History', icon: 'history' },
                            ]).map(t => (
                                <button key={t.key} onClick={() => setActiveTab(t.key)}
                                    data-active={activeTab === t.key}
                                    className="ui-segmented-button group">
                                    <span className="material-icons-outlined text-[18px] transition-colors">{t.icon}</span>{t.label}
                                </button>
                            ))}
                        </div>
                    </div>
                </div>

                {/* ═══ TAB: Today's Schedule ═══ */}
                {activeTab === 'today' && (
                    <div className="bg-surface-light rounded-xl shadow-sm border border-border-light overflow-hidden flex flex-col mt-4">
                        <div className="min-h-[64px] px-5 py-3 border-b border-border-light flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                            <h3 className="font-bold text-text-main text-lg flex items-center gap-2">
                                <span className="material-icons-outlined text-primary">healing</span>
                                Surgery Schedule
                            </h3>
                            <div className="relative w-full sm:w-[320px]">
                                <span className="material-icons-outlined absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 text-[18px]">search</span>
                                <input
                                    type="text"
                                    value={tableSearch}
                                    onChange={(e) => setTableSearch(e.target.value)}
                                    placeholder="Search surgery, patient, UHID..."
                                    className="w-full h-10 pl-10 pr-3 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-primary/20"
                                />
                            </div>
                        </div>
                        <div className="overflow-x-auto overflow-y-hidden h-[698px] flex flex-col">
                            <table className="w-full text-left text-sm table-fixed min-w-[1000px]">
                                <thead className="bg-gray-50 text-text-muted uppercase text-xs font-semibold tracking-wider h-[48px]">
                                    <tr>
                                        {[
                                            { label: 'S.No.', align: 'left' },
                                            { label: 'Procedure', align: 'left' },
                                            { label: 'Patient', align: 'left' },
                                            { label: 'Surgeon', align: 'left' },
                                            { label: 'OT / Time', align: 'left' },
                                            { label: 'Type', align: 'center' },
                                            { label: 'Status', align: 'center' },
                                            { label: 'Action', align: 'center' }
                                        ].map((col, i) => (
                                            <th
                                                key={i}
                                                style={{ width: columnWidths[i] }}
                                                className={`px-5 py-3 text-${col.align} relative group/th select-none ${isDevMode ? 'cursor-col-resize hover:bg-amber-50' : ''}`}
                                                onMouseDown={(e) => onMouseDown(e, i)}
                                            >
                                                {col.label}
                                                {isDevMode && (
                                                    <>
                                                        <div className="absolute top-1 left-1/2 -translate-x-1/2 bg-amber-600 text-white text-[10px] px-1.5 rounded font-mono font-bold z-50 shadow-sm pointer-events-none whitespace-nowrap min-w-max">
                                                            {columnWidths[i]}px
                                                        </div>
                                                        <div className="absolute right-0 top-0 h-full w-1.5 bg-amber-400 opacity-20 group-hover/th:opacity-100 transition-opacity" />
                                                    </>
                                                )}
                                            </th>
                                        ))}
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-border-light">
                                    {todaySlice.map((s, idx) => (
                                        <tr key={s.id} className="h-[64px] hover:bg-gray-50 transition-colors">
                                            <td style={{ width: columnWidths[0] }} className="px-5 py-3 text-text-muted font-medium truncate max-w-0">{(todayPage - 1) * PER_PAGE + idx + 1}</td>
                                            <td style={{ width: columnWidths[1] }} className="px-5 py-3 truncate max-w-0">
                                                <p className="font-medium text-text-main truncate">{s.name}</p>
                                                <p className="text-xs text-text-muted truncate">{s.id} • {s.duration}</p>
                                            </td>
                                            <td style={{ width: columnWidths[2] }} className="px-5 py-3 truncate max-w-0">
                                                <p className="text-sm text-text-main truncate">{s.patient}</p>
                                                <p className="text-xs text-text-muted truncate">{s.uhid}</p>
                                            </td>
                                            <td style={{ width: columnWidths[3] }} className="px-5 py-3 text-text-muted text-xs truncate max-w-0">{s.surgeon}</td>
                                            <td style={{ width: columnWidths[4] }} className="px-5 py-3 text-text-muted text-xs truncate max-w-0">{s.ot} • {s.time}</td>
                                            <td style={{ width: columnWidths[5] }} className="px-5 py-3 text-center truncate max-w-0">
                                                <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[10px] font-medium uppercase border ${s.type === 'emergency' ? 'bg-red-100 text-red-700 border-red-200' : 'bg-gray-100 text-gray-600 border-gray-200'}`}>
                                                    {s.type}
                                                </span>
                                            </td>
                                            <td style={{ width: columnWidths[6] }} className="px-5 py-3 text-center truncate max-w-0">
                                                <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[10px] font-medium border ${statusConfig[s.status]?.color?.replace('bg-', 'border-').split(' ')[0]} ${statusConfig[s.status]?.color}`}>
                                                    {statusConfig[s.status]?.label || s.status}
                                                </span>
                                            </td>
                                            <td style={{ width: columnWidths[7] }} className="px-5 py-3 text-center truncate max-w-0 text-right overflow-visible relative group">
                                                <button className="p-1.5 rounded hover:bg-gray-100 text-text-muted hover:text-primary transition-colors inline-flex items-center justify-center">
                                                    <span className="material-icons-outlined text-base">more_vert</span>
                                                </button>
                                                <div className="absolute right-6 top-6 mt-1 w-48 bg-white rounded-lg shadow-lg border border-border-light z-50 opacity-0 invisible group-hover:opacity-100 group-hover:visible transition-all duration-200">
                                                    <div className="py-1">
                                                        <button onClick={() => setSelectedSurgery(selectedSurgery?.id === s.id ? null : s)} className="w-full text-left px-4 py-2 text-sm text-text-main hover:bg-gray-50 flex items-center gap-2">
                                                            <span className="material-icons-outlined text-[18px] text-gray-500">visibility</span> View Details
                                                        </button>

                                                        {canUpdate && (
                                                            <>
                                                                {(s.status === 'scheduled' || s.status.toLowerCase() === 'scheduled') && (
                                                                    <button onClick={() => handleStatusChange(s.id, 'In-Progress')} className="w-full text-left px-4 py-2 text-sm text-text-main hover:bg-gray-50 flex items-center gap-2 border-t border-border-light">
                                                                        <span className="material-icons-outlined text-[18px] text-amber-500">play_circle</span> Start Surgery
                                                                    </button>
                                                                )}

                                                                {(s.status === 'in-progress' || s.status.toLowerCase() === 'in-progress' || s.status === 'pre-op' || s.status === 'post-op') && (
                                                                    <button onClick={() => handleStatusChange(s.id, 'Completed')} className="w-full text-left px-4 py-2 text-sm text-text-main hover:bg-gray-50 flex items-center gap-2 border-t border-border-light">
                                                                        <span className="material-icons-outlined text-[18px] text-green-500">done_all</span> Mark Completed
                                                                    </button>
                                                                )}

                                                                <button onClick={() => { setTargetSurgery(s); setShowRxModal(true); }} className="w-full text-left px-4 py-2 text-sm text-primary font-bold hover:bg-primary-light/30 flex items-center gap-2 border-t border-border-light">
                                                                    <span className="material-icons-outlined text-[18px]">medication</span> Prescribe Meds
                                                                </button>

                                                                {(s.status !== 'completed' && s.status !== 'cancelled' && s.status.toLowerCase() !== 'completed') && (
                                                                    <button onClick={() => handleStatusChange(s.id, 'Cancelled')} className="w-full text-left px-4 py-2 text-sm text-red-600 hover:bg-red-50 flex items-center gap-2 border-t border-border-light">
                                                                        <span className="material-icons-outlined text-[18px]">cancel</span> Cancel Surgery
                                                                    </button>
                                                                )}
                                                            </>
                                                        )}
                                                    </div>
                                                </div>
                                            </td>
                                        </tr>
                                    ))}
                                    {todaySlice.length > 0 && todaySlice.length <= 9 && <tr className="flex-1 border-0 border-transparent"></tr>}
                                    {todaySlice.length === 0 && (
                                        <tr>
                                            <td colSpan={8} className="h-[420px] px-6 py-8 text-center align-middle">
                                                <EmptyState
                                                    variant="table"
                                                    icon="event_available"
                                                    title="No Surgeries Scheduled"
                                                    description="There are no surgeries in the schedule at this moment."
                                                />
                                            </td>
                                        </tr>
                                    )}
                                </tbody>
                            </table>
                        </div>
                        <div className="h-[64px] flex items-center">
                            <Pagination page={todayPage} total={filteredTodaySurgeries.length} perPage={PER_PAGE} onChange={setTodayPage} />
                        </div>
                    </div>
                )}

                {/* ═══ TAB: Surgery History ═══ */}
                {activeTab === 'queue' && (
                    <div className="bg-surface-light rounded-xl shadow-sm border border-border-light overflow-hidden flex flex-col mt-4">
                        <div className="min-h-[64px] px-5 py-3 border-b border-border-light flex flex-col sm:flex-row justify-between sm:items-center gap-3">
                            <h3 className="font-bold text-text-main text-lg flex items-center gap-2">
                                <span className="material-icons-outlined text-primary">pending_actions</span>
                                Surgery Queue
                                <span className="text-xs bg-amber-50 text-amber-700 font-medium px-2.5 py-1 rounded-full ml-2">{queueSurgeries.length} queued</span>
                            </h3>
                            <div className="relative w-full sm:w-[320px]">
                                <span className="material-icons-outlined absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 text-[18px]">search</span>
                                <input
                                    type="text"
                                    value={tableSearch}
                                    onChange={(e) => setTableSearch(e.target.value)}
                                    placeholder="Search surgery, patient, UHID..."
                                    className="w-full h-10 pl-10 pr-3 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-primary/20"
                                />
                            </div>
                        </div>
                        <div className="overflow-x-auto overflow-y-hidden h-[698px] flex flex-col">
                            <table className="w-full text-left text-sm table-fixed min-w-[1000px]">
                                <thead className="bg-gray-50 text-text-muted uppercase text-xs font-semibold tracking-wider h-[48px]">
                                    <tr>
                                        <th className="px-5 py-3 w-[6%]">S.No.</th>
                                        <th className="px-5 py-3 w-[22%]">Procedure</th>
                                        <th className="px-5 py-3 w-[22%]">Patient</th>
                                        <th className="px-5 py-3 w-[16%]">Surgeon</th>
                                        <th className="px-5 py-3 w-[16%]">OT / Time</th>
                                        <th className="px-5 py-3 w-[8%] text-center">Type</th>
                                        <th className="px-5 py-3 w-[10%] text-center">Action</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-border-light">
                                    {queueSlice.map((s, idx) => (
                                        <tr key={s.id} className="h-[64px] hover:bg-gray-50 transition-colors">
                                            <td className="px-5 py-3 text-text-muted font-medium truncate max-w-0">{(queuePage - 1) * PER_PAGE + idx + 1}</td>
                                            <td className="px-5 py-3 truncate max-w-0">
                                                <p className="font-medium text-text-main truncate">{s.name}</p>
                                                <p className="text-xs text-text-muted truncate">{s.id}</p>
                                            </td>
                                            <td className="px-5 py-3 truncate max-w-0">
                                                <p className="text-sm text-text-main truncate">{s.patient}</p>
                                                <p className="text-xs text-text-muted truncate">{s.uhid}</p>
                                            </td>
                                            <td className="px-5 py-3 text-text-muted text-xs truncate max-w-0">{s.surgeon}</td>
                                            <td className="px-5 py-3 text-text-muted text-xs truncate max-w-0">{s.ot} • {s.date} • {s.time}</td>
                                            <td className="px-5 py-3 text-center truncate max-w-0">
                                                <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[10px] font-medium uppercase border ${s.type === 'emergency' ? 'bg-red-100 text-red-700 border-red-200' : 'bg-gray-100 text-gray-600 border-gray-200'}`}>
                                                    {s.type}
                                                </span>
                                            </td>
                                            <td className="px-5 py-3 text-center truncate max-w-0">
                                                <div className="flex items-center justify-center gap-2">
                                                    <button
                                                        onClick={() => setSelectedSurgery(selectedSurgery?.id === s.id ? null : s)}
                                                        className="p-1.5 rounded hover:bg-gray-100 text-text-muted hover:text-primary transition-colors"
                                                        title="View details"
                                                    >
                                                        <span className="material-icons-outlined text-base">visibility</span>
                                                    </button>
                                                    {canUpdate && (
                                                        <button
                                                            onClick={() => handleStatusChange(s.id, 'In-Progress')}
                                                            className="p-1.5 rounded hover:bg-amber-50 text-amber-600 transition-colors"
                                                            title="Start surgery"
                                                        >
                                                            <span className="material-icons-outlined text-base">play_circle</span>
                                                        </button>
                                                    )}
                                                </div>
                                            </td>
                                        </tr>
                                    ))}
                                    {queueSlice.length > 0 && queueSlice.length <= 9 && <tr className="flex-1 border-0 border-transparent"></tr>}
                                    {queueSlice.length === 0 && (
                                        <tr>
                                            <td colSpan={7} className="h-[420px] px-6 py-8 text-center align-middle">
                                                <EmptyState
                                                    variant="table"
                                                    icon="queue"
                                                    title="No Surgeries In Queue"
                                                    description="There are no scheduled or pre-op surgeries waiting in queue."
                                                />
                                            </td>
                                        </tr>
                                    )}
                                </tbody>
                            </table>
                        </div>
                        <div className="h-[64px] flex items-center">
                            <Pagination page={queuePage} total={filteredQueueSurgeries.length} perPage={PER_PAGE} onChange={setQueuePage} />
                        </div>
                    </div>
                )}

                {activeTab === 'history' && (() => {
                    const filteredHistory = filteredHistorySurgeries.filter(matchesSearch);
                    const hSlice = filteredHistory.slice((historyPage - 1) * PER_PAGE, historyPage * PER_PAGE);
                    return (
                        <div className="bg-surface-light rounded-xl shadow-sm border border-border-light overflow-hidden flex flex-col mt-4">
                            <div className="h-[64px] px-5 border-b border-border-light flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
                                <h3 className="font-bold text-text-main text-lg flex items-center gap-2 whitespace-nowrap">
                                    <span className="material-icons-outlined text-primary">history</span>
                                    Surgery History
                                    <span className="text-xs bg-green-50 text-green-700 font-medium px-2.5 py-1 rounded-full ml-2">{filteredHistory.length} records</span>
                                </h3>
                                <div className="relative w-full sm:w-[320px]">
                                    <span className="material-icons-outlined absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 text-[18px]">search</span>
                                    <input
                                        type="text"
                                        value={tableSearch}
                                        onChange={(e) => setTableSearch(e.target.value)}
                                        placeholder="Search surgery, patient, UHID..."
                                        className="w-full h-10 pl-10 pr-3 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-primary/20"
                                    />
                                </div>
                            </div>
                            <div className="overflow-x-auto overflow-y-hidden h-[698px] flex flex-col">
                                <table className="w-full text-left text-sm table-fixed min-w-[1000px]">
                                    <thead className="bg-gray-50 text-text-muted uppercase text-xs font-semibold tracking-wider h-[48px]">
                                        <tr>
                                            <th className="px-5 py-3 w-[5%]">S.No.</th>
                                            <th className="px-5 py-3 w-[8%]">ID</th>
                                            <th className="px-5 py-3 w-[19%]">Procedure</th>
                                            <th className="px-5 py-3 w-[18%]">Patient</th>
                                            <th className="px-5 py-3 w-[15%]">Surgeon</th>
                                            <th className="px-5 py-3 w-[12%]">Date / Time</th>
                                            <th className="px-5 py-3 w-[8%] text-center">Type</th>
                                            <th className="px-5 py-3 w-[15%]">Notes</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-border-light">
                                        {hSlice.map((s, idx) => (
                                            <tr key={s.id} className="h-[64px] hover:bg-gray-50 transition-colors">
                                                <td className="px-5 py-3 text-text-muted font-medium w-[5%] truncate max-w-0">{(historyPage - 1) * PER_PAGE + idx + 1}</td>
                                                <td className="px-5 py-3 font-medium text-primary w-[8%] truncate max-w-0">{s.id}</td>
                                                <td className="px-5 py-3 w-[19%] truncate max-w-0">
                                                    <p className="text-text-main font-medium text-sm truncate">{s.name}</p>
                                                    <p className="text-[11px] text-text-muted truncate">{s.duration}</p>
                                                </td>
                                                <td className="px-5 py-3 w-[18%] truncate max-w-0">
                                                    <p className="text-text-main text-sm truncate">{s.patient}</p>
                                                    <p className="text-[11px] text-text-muted truncate">{s.uhid}</p>
                                                </td>
                                                <td className="px-5 py-3 text-text-muted text-xs truncate max-w-0">{s.surgeon}</td>
                                                <td className="px-5 py-3 text-text-muted text-xs w-[12%] truncate max-w-0">{s.date} • {s.time}</td>
                                                <td className="px-5 py-3 text-center w-[8%] truncate max-w-0">
                                                    <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-medium uppercase border ${s.type === 'emergency' ? 'bg-red-100 text-red-700 border-red-200' : 'bg-gray-100 text-gray-600 border-gray-200'}`}>{s.type}</span>
                                                </td>
                                                <td className="px-5 py-3 text-xs text-text-muted w-[15%] truncate max-w-0">{s.notes}</td>
                                            </tr>
                                        ))}
                                        {hSlice.length > 0 && hSlice.length <= 9 && <tr className="flex-1 border-0 border-transparent"></tr>}
                                        {hSlice.length === 0 && (
                                            <tr>
                                                <td colSpan={8} className="h-[420px] px-6 py-8 text-center align-middle">
                                                    <EmptyState
                                                        variant="table"
                                                        icon="history"
                                                        title="No Records Found"
                                                        description="No surgeries matched your selected criteria."
                                                    />
                                                </td>
                                            </tr>
                                        )}
                                    </tbody>
                                </table>
                            </div>
                            <div className="h-[64px] flex items-center">
                                <Pagination page={historyPage} total={filteredHistory.length} perPage={PER_PAGE} onChange={setHistoryPage} />
                            </div>
                        </div>
                    );
                })()}

                </section>

                {/* Surgery Detail Detail Panel */}
                {selectedSurgery && (
                    <div className="bg-surface-light rounded-xl shadow-lg border border-border-light p-6 relative">
                        <button onClick={() => setSelectedSurgery(null)} className="absolute top-4 right-4 p-1 rounded-full hover:bg-gray-100 text-text-muted"><span className="material-icons-outlined">close</span></button>
                        <h3 className="text-lg font-bold text-text-main mb-1">{selectedSurgery.name}</h3>
                        <p className="text-xs text-text-muted mb-4 truncate">{selectedSurgery.id}</p>
                        <div className="flex items-center gap-1 mb-6 overflow-x-auto pb-2">
                            {Object.entries(statusConfig).filter(([k]) => k !== 'cancelled').map(([, s], i) => {
                                const current = statusConfig[selectedSurgery.status].step;
                                const active = s.step <= current;
                                return (
                                    <div key={s.label} className="flex items-center">
                                        <div className="flex flex-col items-center min-w-[70px]">
                                            <div className={`w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold ${active ? 'bg-primary text-white' : 'bg-gray-200 text-gray-400'}`}>
                                                {active ? <span className="material-icons-outlined text-sm">check</span> : s.step}
                                            </div>
                                            <p className={`text-[10px] mt-1 font-medium text-center ${active ? 'text-primary' : 'text-text-muted'}`}>{s.label}</p>
                                        </div>
                                        {i < 4 && <div className={`w-6 h-0.5 ${s.step < current ? 'bg-primary' : 'bg-gray-200'} mt-[-16px]`}></div>}
                                    </div>
                                );
                            })}
                        </div>
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-4">
                            {[
                                { label: 'Patient', value: selectedSurgery.patient },
                                { label: 'Surgeon', value: selectedSurgery.surgeon },
                                { label: 'Anesthetist', value: selectedSurgery.anesthetist },
                                { label: 'OT / Time', value: `${selectedSurgery.ot} • ${selectedSurgery.time}` },
                            ].map(r => (
                                <div key={r.label} className="bg-gray-50 rounded-lg p-3 truncate"><p className="text-xs text-text-muted truncate">{r.label}</p><p className="text-sm font-semibold text-text-main truncate">{r.value}</p></div>
                            ))}
                        </div>

                        {/* Pre-Op Checklist */}
                        <div className="mb-4">
                            <h4 className="text-sm font-bold text-text-main mb-3 flex items-center gap-2"><span className="material-icons-outlined text-sm text-primary">fact_check</span>Pre-Op Checklist</h4>
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                {[
                                    { label: 'Patient Identification & Consent Signed', checked: selectedSurgery.status === 'completed' || selectedSurgery.status === 'post-op' || selectedSurgery.status === 'in-progress' },
                                    { label: 'Surgical Site Marked', checked: selectedSurgery.status !== 'scheduled' },
                                    { label: 'Anesthesia Safety Check Completed', checked: selectedSurgery.status === 'in-progress' || selectedSurgery.status === 'post-op' || selectedSurgery.status === 'completed' },
                                    { label: 'Allergies & Vitals Verified', checked: true },
                                ].map((item, i) => (
                                    <label key={i} className={`flex items-start gap-3 p-3 rounded-lg border ${item.checked ? 'bg-green-50/50 border-green-200' : 'bg-gray-50 border-border-light'} cursor-pointer hover:bg-gray-50 transition-colors`}>
                                        <input type="checkbox" defaultChecked={item.checked} className="mt-0.5 rounded text-primary focus:ring-primary h-4 w-4" />
                                        <span className={`text-sm ${item.checked ? 'text-green-800 line-through opacity-70 truncate' : 'text-text-main font-medium truncate'}`}>{item.label}</span>
                                    </label>
                                ))}
                            </div>
                        </div>

                        <div className="bg-blue-50 border border-blue-200 rounded-lg p-4">
                            <p className="text-xs text-blue-700 font-medium mb-1">Surgery Notes</p>
                            <p className="text-sm text-blue-800 truncate">{selectedSurgery.notes}</p>
                        </div>
                    </div>
                )}
            </div>

            {/* ══ SCHEDULE SURGERY MODAL ══ */}
            <Modal open={showSchedule} onClose={() => setShowSchedule(false)} title="Schedule New Surgery" size="lg"
                footer={<><button onClick={() => setShowSchedule(false)} className="px-5 py-2.5 rounded-lg border border-border-light text-sm font-medium text-text-muted hover:bg-gray-50 transition-colors">Cancel</button><button onClick={handleScheduleSurgery} className="px-5 py-2.5 rounded-lg bg-primary text-white text-sm font-semibold hover:bg-primary-dark flex items-center gap-2 transition-colors"><span className="material-icons-outlined text-lg">check</span>Schedule</button></>}>
                <div className="space-y-6">
                    <FormSection title="Procedure & Patient" icon="medical_services">
                        <FormRow cols={2}>
                            <FormField label="Procedure Name" helperText="Leave blank to save as Procedure Pending">
                                <FormSearchSelect
                                    placeholder="Type or select procedure..."
                                    value={surgFormProcedure}
                                    onSelectValue={setSurgFormProcedure}
                                    options={procedureOptions.map(t => ({ value: t, label: t }))}
                                    icon="healing"
                                />
                            </FormField>
                            <FormField label="Patient" helperText={surgFormPatientName ? `Patient: ${surgFormPatientName}` : 'Type patient name or UHID, or pick from suggestions'}>
                                <FormSearchSelect
                                    placeholder="Type patient name or UHID..."
                                    value={surgFormPatient}
                                    onSelectValue={handlePatientSelect}
                                    options={state.patients.filter(p => p.status !== 'discharged').map(p => ({ value: p.uhid, label: `${p.name} — ${p.uhid}` }))}
                                    icon="person_search"
                                />
                            </FormField>
                        </FormRow>
                        <FormRow cols={2} className="mt-4">
                            <FormField label="Ward (Auto-filled)" helperText="Patient's current ward">
                                <FormInput value={surgFormWard} readOnly className="bg-gray-50 cursor-not-allowed" />
                            </FormField>
                            <FormField label="Bed (Auto-filled)" helperText="Patient's current bed">
                                <FormInput value={surgFormBed} readOnly className="bg-gray-50 cursor-not-allowed" />
                            </FormField>
                        </FormRow>
                        <FormRow cols={2} className="mt-4">
                            <FormField label="Lead Surgeon">
                                <FormSearchSelect
                                    placeholder="Type or select surgeon..."
                                    value={surgFormSurgeon}
                                    onSelectValue={setSurgFormSurgeon}
                                    options={doctors.map(d => ({ value: d.name, label: d.name }))}
                                    icon="badge"
                                />
                            </FormField>
                            <FormField label="Anesthetist">
                                <FormSearchSelect
                                    placeholder="Type or select anesthetist..."
                                    value={surgFormAnesthetist}
                                    onSelectValue={setSurgFormAnesthetist}
                                    options={doctors.map(d => ({ value: d.name, label: d.name }))}
                                    icon="air"
                                />
                            </FormField>
                        </FormRow>
                    </FormSection>

                    <FormSection title="Schedule" icon="event">
                        <FormRow cols={2}>
                            <FormField label="Surgery Date" helperText="Defaults to today">
                                <FormInput type="date" value={surgFormDate} onChange={(e: React.ChangeEvent<HTMLInputElement>) => setSurgFormDate(e.target.value)} />
                            </FormField>
                            <FormField label="Time" helperText="Defaults to the current time">
                                <FormInput type="time" icon="schedule" value={surgFormTime} onChange={(e: React.ChangeEvent<HTMLInputElement>) => setSurgFormTime(e.target.value)} />
                            </FormField>
                        </FormRow>
                        <FormRow cols={2} className="mt-4">
                            <FormField label="Operation Theatre">
                                <FormSearchSelect
                                    placeholder="Type or select OT..."
                                    value={surgFormOT}
                                    onSelectValue={setSurgFormOT}
                                    options={otOptions.map(ot => ({ value: ot, label: ot }))}
                                    icon="meeting_room"
                                />
                            </FormField>
                            <FormField label="Surgery Type">
                                <FormSelect value={surgFormType} onChange={(e: React.ChangeEvent<HTMLSelectElement>) => setSurgFormType(e.target.value as any)} options={[{ value: 'elective', label: 'Elective' }, { value: 'emergency', label: 'Emergency' }]} />
                            </FormField>
                        </FormRow>
                    </FormSection>

                    <FormRow cols={2}>
                        <FormField
                            label="Surgery Notes"
                            helperText="Pre-op notes, special instructions"
                        >
                            <FormTextarea
                                rows={2}
                                placeholder="Pre-op notes, special instructions..."
                                value={surgFormNotes}
                                onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) => setSurgFormNotes(e.target.value)}
                            />
                        </FormField>
                        <FormField label="Estimated Cost (₹)" helperText="Approximate surgery charges">
                            <FormInput type="number" placeholder="e.g. 25000" value={surgFormCost || ''} onChange={(e: React.ChangeEvent<HTMLInputElement>) => setSurgFormCost(parseInt(e.target.value) || 0)} />
                        </FormField>
                    </FormRow>
                </div>
            </Modal>
            {/* ══ ADD PRESCRIPTION MODAL ══ */}
            <Modal
                open={showRxModal}
                onClose={() => { setShowRxModal(false); setPrescriptions([]); setTargetSurgery(null); }}
                title={`Post-Op Medication: ${targetSurgery?.patient}`}
                size="lg"
                footer={(
                    <div className="flex justify-end gap-3 w-full">
                        <button onClick={() => { setShowRxModal(false); setPrescriptions([]); setTargetSurgery(null); }} className="px-6 py-2.5 rounded-xl border border-border-light text-xs font-black uppercase text-text-muted hover:bg-gray-50 transition-all">Discard</button>
                        <button
                            disabled={prescriptions.length === 0}
                            onClick={submitPrescription}
                            className="px-8 py-2.5 rounded-xl bg-primary text-white text-xs font-black uppercase shadow-lg shadow-primary/20 hover:shadow-primary/30 transition-all disabled:opacity-50 disabled:shadow-none"
                        >
                            Confirm & Send to Pharmacy
                        </button>
                    </div>
                )}
            >
                <div className="grid grid-cols-1 md:grid-cols-2 gap-8 min-h-[400px]">
                    {/* Form Side */}
                    <div className="space-y-6 border-r border-border-light pr-4">
                        <h4 className="text-[11px] font-black text-primary uppercase tracking-widest mb-4 flex items-center gap-2">
                            <span className="material-icons-outlined text-lg">add_circle</span> Add Post-Op Medicine
                        </h4>
                        <div className="space-y-4">
                            <FormField label="Medicine Name" required>
                                <FormSelect
                                    placeholder="Search medicine..."
                                    value={rxDrug}
                                    onChange={(e: React.ChangeEvent<HTMLSelectElement>) => setRxDrug(e.target.value)}
                                    options={state.drugs.map(d => ({ value: d.id, label: `${d.name} (${d.generic}) - stock: ${d.stock}` }))}
                                />
                            </FormField>
                            <FormRow cols={2}>
                                <FormField label="Dosage" required>
                                    <FormInput placeholder="e.g. 500mg" value={rxDosage} onChange={(e: React.ChangeEvent<HTMLInputElement>) => setRxDosage(e.target.value)} />
                                </FormField>
                                <FormField label="Frequency" required>
                                    <FormSelect
                                        placeholder="Freq..."
                                        value={rxFreq}
                                        onChange={(e: React.ChangeEvent<HTMLSelectElement>) => setRxFreq(e.target.value)}
                                        options={['1-0-1', '1-1-1', '0-0-1', '1-0-0', 'S.O.S (If needed)', 'Stat (Now)'].map(f => ({ value: f, label: f }))}
                                    />
                                </FormField>
                            </FormRow>
                            <FormRow cols={2}>
                                <FormField label="Duration" required>
                                    <FormInput placeholder="e.g. 5 Days" value={rxDuration} onChange={(e: React.ChangeEvent<HTMLInputElement>) => setRxDuration(e.target.value)} />
                                </FormField>
                                <FormField label="Instructions">
                                    <FormInput placeholder="After food, etc." value={rxInstr} onChange={(e: React.ChangeEvent<HTMLInputElement>) => setRxInstr(e.target.value)} />
                                </FormField>
                            </FormRow>
                            <button
                                onClick={handleAddRx}
                                disabled={!rxDrug || !rxDosage || !rxFreq}
                                className="w-full py-3 rounded-xl bg-gray-100 text-text-main text-[11px] font-black uppercase hover:bg-gray-200 transition-all flex items-center justify-center gap-2"
                            >
                                <span className="material-icons-outlined text-sm">add</span> Add to List
                            </button>
                        </div>
                    </div>

                    {/* Preview Side */}
                    <div className="flex flex-col">
                        <h4 className="text-[11px] font-black text-text-muted uppercase tracking-widest mb-4 flex items-center justify-between px-1">
                            Medicine Draft List
                            <span className="bg-primary text-white px-2 py-0.5 rounded-full text-[9px]">{prescriptions.length} items</span>
                        </h4>
                        <div className="flex-1 bg-gray-50/50 rounded-2xl border border-dashed border-border-light p-4 overflow-y-auto">
                            {prescriptions.length === 0 ? (
                                <div className="h-full flex flex-col items-center justify-center opacity-30">
                                    <span className="material-icons-outlined text-4xl mb-2">list_alt</span>
                                    <p className="text-[10px] font-black uppercase tracking-widest">No meds added</p>
                                </div>
                            ) : (
                                <div className="space-y-3">
                                    {prescriptions.map((rx, idx) => (
                                        <div key={idx} className="bg-white p-3 rounded-xl border border-border-light flex items-center justify-between group shadow-sm">
                                            <div>
                                                <p className="font-black text-text-main text-xs">{rx.name}</p>
                                                <p className="text-[9px] text-text-muted font-bold uppercase mt-0.5">{rx.dosage} • {rx.frequency} • {rx.duration}</p>
                                            </div>
                                            <button onClick={() => removeRx(idx)} className="p-1.5 text-text-muted hover:text-red-500 hover:bg-red-50 rounded-lg transition-all">
                                                <span className="material-icons-outlined text-sm">delete</span>
                                            </button>
                                        </div>
                                    ))}
                                </div>
                            )}
                        </div>
                    </div>
                </div>
            </Modal>
        </div>
    );
}

