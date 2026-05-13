// @ts-nocheck
import { useState, useMemo, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useDataStore, skipNextBackendStateSync, type StaffMember, type AttendanceStatus } from '../context/dataStore';
import QueueWorkflowCard from '../components/appointments/QueueWorkflowCard';
import { FormSelect } from '../components/ui/form';
import { useToast } from '../components/ui/Toast';
import { markAttendance as markAttendanceRequest, updateAppointment as updateAppointmentRequest, updateLabOrder as updateLabOrderRequest, updateStaff as updateStaffRequest } from '../utils/api';
import { appointmentMatchesDoctorUser, buildLiveQueueAppointments, doctorNameMatches, getAppointmentPatientUhid, getAppointmentVisitTag, getPatientWorkspacePath } from '../utils/appointments';
import { normalizeAppointmentStatus } from '../utils/appointmentStatus';
import { canTransitionAppointmentStatus } from '../utils/appointmentWorkflow';
import { isLabOrderHistoryItem } from '../utils/labWorkflow';
import { getRoleDisplayLabel, isDoctorScopedRole, isWorkspaceAllowedRole } from '../utils/roles';
import { patientMatchesDoctorUser } from '../utils/doctorScope';

const currentStatusStyle: Record<string, { label: string; color: string; icon: string }> = {
    idle: { label: 'Idle', color: 'bg-slate-100 text-slate-700', icon: 'pause_circle' },
    'available': { label: 'Available', color: 'bg-green-100 text-green-700', icon: 'check_circle' },
    'in-surgery': { label: 'In Surgery', color: 'bg-emerald-100 text-emerald-700', icon: 'healing' },
    'with-patient': { label: 'With Patient', color: 'bg-orange-100 text-orange-700', icon: 'person' },
    'on-break': { label: 'On Break', color: 'bg-yellow-100 text-yellow-700', icon: 'local_cafe' },
    'emergency': { label: 'Emergency', color: 'bg-red-100 text-red-700', icon: 'emergency' },
    'in-meeting': { label: 'In Meeting', color: 'bg-purple-100 text-purple-700', icon: 'groups' },
    'training': { label: 'Training', color: 'bg-lime-100 text-lime-700', icon: 'school' },
    'in-icu-round': { label: 'In ICU Round', color: 'bg-teal-100 text-teal-700', icon: 'monitor_heart' },
};

const shiftLabels: Record<string, { label: string; icon: string; time: string }> = {
    morning: { label: 'Morning Shift', icon: 'sunny', time: '09:00 AM - 05:00 PM' },
    afternoon: { label: 'Afternoon Shift', icon: 'partly_cloudy_day', time: '02:00 PM - 09:00 PM' },
    night: { label: 'Night Shift', icon: 'dark_mode', time: '09:00 PM - 07:00 AM' },
    off: { label: 'Day Off', icon: 'remove', time: 'No shift scheduled' },
};

type MasterCalendarModule = 'appointments' | 'labs' | 'pharmacy' | 'surgeries' | 'building' | 'tasks';

interface MasterCalendarEvent {
    id: string;
    module: MasterCalendarModule;
    threadType: string;
    date: string;
    timeSort: string;
    timeLabel: string;
    title: string;
    subtitle: string;
    description: string;
    color: string;
    icon: string;
    navigateTo?: string;
    searchText: string;
}

const normalizeDateKey = (value?: string) => {
    const input = String(value || '').trim();
    if (!input) return '';
    if (/^\d{4}-\d{2}-\d{2}$/.test(input)) return input;
    const parsed = new Date(input);
    if (!Number.isFinite(parsed.getTime())) return '';
    return parsed.toISOString().split('T')[0];
};

const toSortableTime = (value?: string) => {
    const input = String(value || '').trim();
    if (!input) return '23:59';
    const h24 = input.match(/^(\d{1,2}):(\d{2})$/);
    if (h24) {
        const hh = Math.min(23, Math.max(0, Number(h24[1])));
        const mm = Math.min(59, Math.max(0, Number(h24[2])));
        return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
    }
    const h12 = input.match(/^(\d{1,2}):(\d{2})\s*([AP]M)$/i);
    if (h12) {
        let hh = Number(h12[1]) % 12;
        const mm = Math.min(59, Math.max(0, Number(h12[2])));
        if (h12[3].toUpperCase() === 'PM') hh += 12;
        return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
    }
    const parsed = new Date(input);
    if (Number.isFinite(parsed.getTime())) {
        return `${String(parsed.getHours()).padStart(2, '0')}:${String(parsed.getMinutes()).padStart(2, '0')}`;
    }
    return '23:59';
};

const toDisplayTime = (value?: string) => {
    const input = String(value || '').trim();
    if (!input) return '--:--';
    if (/^\d{1,2}:\d{2}(\s*[AP]M)?$/i.test(input)) return input;
    if (/^\d{4}-\d{2}-\d{2}$/.test(input)) return '--:--';
    const maybeSorted = toSortableTime(input);
    if (maybeSorted === '23:59') return '--:--';
    return maybeSorted;
};

const sortMasterEvents = (a: MasterCalendarEvent, b: MasterCalendarEvent) => {
    const byTime = a.timeSort.localeCompare(b.timeSort);
    if (byTime !== 0) return byTime;
    return a.title.localeCompare(b.title);
};

const normalizeCode = (value?: string) => String(value || '').trim().toUpperCase();


function calcHours(inStr: string, outStr: string): string {
    if (inStr === '-' || outStr === '-') return '-';
    try {
        const [ih, im] = inStr.split(':').map(Number);
        const [oh, om] = outStr.split(':').map(Number);
        const diff = (oh * 60 + om) - (ih * 60 + im);
        if (diff <= 0) return '-';
        return `${Math.floor(diff / 60)}h ${diff % 60}m`;
    } catch {
        return '-';
    }
}

export default function WorkspaceDashboardPage() {
    const { state, dispatch } = useDataStore();
    const navigate = useNavigate();
    const { addToast } = useToast();
    const currentUser = state.currentUser;
    const isDoctorWorkspace = isDoctorScopedRole(currentUser?.role);
    const isAdminWorkspace = currentUser?.role === 'Admin' || currentUser?.role === 'Super Admin';
    const canAccessWorkspace = isWorkspaceAllowedRole(currentUser?.role);
    const canViewAppointmentsPanel = isDoctorWorkspace || isAdminWorkspace;

    // ─── Resolve Staff Member ─────────────────────────────────
    let staff = state.staff.find(s => s.id === currentUser?.staffId || s.id === currentUser?.id);
    
    if (!staff && currentUser) {
        // Try to match by name before falling back to a synthetic profile
        staff = state.staff.find(s => doctorNameMatches(s.name, currentUser.name));
    }
    
    if (!staff && currentUser) {
        // Fallback for users not in the staff list so they aren't blocked from Workspace
        staff = {
            id: currentUser.id,
            name: currentUser.name,
            role: currentUser.role,
            department: 'General',
            shift: 'morning',
            phone: '-',
            joinDate: currentUser.joinDate || new Date().toISOString(),
            status: 'on-duty',
            currentStatus: 'available',
            rating: 5,
        } as StaffMember;
    }

    // ─── State ────────────────────────────────────────────────
    const [showStatusMenu, setShowStatusMenu] = useState(false);
    const [showAddTask, setShowAddTask] = useState(false);
    const [viewDate, setViewDate] = useState(new Date());
    const [queueNow, setQueueNow] = useState(() => new Date());
    const [selectedDate, setSelectedDate] = useState<Date | null>(null);

    const [taskForm, setTaskForm] = useState({ title: '', type: 'Clinical' as string, actionType: 'Execution' as string, startTime: '', endTime: '', priority: 'Medium' as string });
    const [selfReminderDraft, setSelfReminderDraft] = useState('');
    const [feedFilter, setFeedFilter] = useState<'Appointments' | 'My Patients'>('Appointments');
    const [dashboardSearch] = useState('');

    useEffect(() => {
        const intervalId = window.setInterval(() => setQueueNow(new Date()), 60000);
        return () => window.clearInterval(intervalId);
    }, []);

    // ─── Layout Configuration ────────────────────────────────
    const containerGap = 24;


    // ─── Derived Data ─────────────────────────────────────────
    const todayStr = new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
    const todayISO = new Date().toISOString().split('T')[0];
    const todayFormatted = new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });

    const todayLog = staff ? state.attendance.find(r => r.staffId === staff.id && r.date === todayStr) : null;
    const isCheckedIn = !!todayLog && todayLog.checkIn !== '-' && todayLog.checkOut === '-';
    const isCheckedOut = !!todayLog && todayLog.checkOut !== '-';

    const myPatientCount = state.patients.filter(p => p.status !== 'discharged').length;
    const onDutyCount = state.staff.filter(s => s.status === 'on-duty').length;

    // Scoped calendar tasks/events for this staff
    const scopedTaskEvents = useMemo(() => {
        if (!staff) return [];

        return state.tasks.filter(t => {
            const isMine = t.staffId === staff.id;
            const isGlobal = t.visibility === 'Global';
            const isDepartment = t.visibility === 'Department' && !!staff.department && t.department === staff.department;
            return isMine || isGlobal || isDepartment;
        });
    }, [state.tasks, staff]);

    const todayEvents = useMemo(() => {
        const term = dashboardSearch.trim().toLowerCase();
        return scopedTaskEvents
            .filter(t => t.date === todayISO)
            .filter(t => ['Task', 'Reminder', 'Event', 'Meeting', 'Clinical', 'Administrative', 'Message'].includes(t.type))
            .filter(t => !term || String(t.title || '').toLowerCase().includes(term) || String(t.description || '').toLowerCase().includes(term))
            .sort((a, b) => (a.startTime || '').localeCompare(b.startTime || ''));
    }, [scopedTaskEvents, todayISO, dashboardSearch]);

    const selfReminders = useMemo(() => {
        if (!staff) return [];
        return scopedTaskEvents
            .filter(t => t.staffId === staff.id)
            .filter(t => t.type === 'Reminder')
            .filter(t => t.visibility === 'Individual')
            .filter(t => t.status !== 'Completed')
            .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
    }, [scopedTaskEvents, staff]);

    const todayAppointments = useMemo(() => {
        if (!staff || !currentUser) return [];

        const apps = state.appointments.filter(a => {
            const matchesSearch = !dashboardSearch || a.patient.toLowerCase().includes(dashboardSearch.toLowerCase()) || (a.uhid || '').toLowerCase().includes(dashboardSearch.toLowerCase());
            if (a.date !== todayISO || a.status === 'completed' || !matchesSearch) return false;
            if (isAdminWorkspace) return true;
            if (isDoctorWorkspace) return appointmentMatchesDoctorUser(a, currentUser);
            return false;
        });

        return apps.sort((a, b) => a.time.localeCompare(b.time));
    }, [state.appointments, staff, currentUser, todayISO, dashboardSearch, isAdminWorkspace, isDoctorWorkspace]);

    const workspaceQueueAppointments = useMemo(
        () => buildLiveQueueAppointments(todayAppointments, queueNow),
        [todayAppointments, queueNow],
    );

    interface ScheduleItem {
        id: string;
        time: string;
        title: string;
        description: string;
        priority: string;
        doctor: string;
        patient: string;
        scheduleType: 'Appointment' | 'Event';
    }

    const todaySchedule = useMemo(() => {
        const combined: ScheduleItem[] = [
            ...todayAppointments.map(a => ({ 
                id: a.id,
                time: a.time,
                title: `Consultation: ${a.patient}`,
                description: `Scheduled with ${a.doctor} for ${a.type} checkup.`,
                priority: 'Medium',
                doctor: a.doctor,
                patient: a.patient,
                scheduleType: 'Appointment' as const
            })),
            ...todayEvents.map(e => ({ 
                id: e.id,
                time: e.startTime,
                title: e.title,
                description: e.description,
                priority: e.priority,
                doctor: 'Staff',
                patient: 'Team',
                scheduleType: 'Event' as const
            }))
        ];
        return combined.sort((a, b) => a.time.localeCompare(b.time));
    }, [todayAppointments, todayEvents]);


    const patientNameByUhid = useMemo(() => {
        const map = new Map<string, string>();
        (state.patients || []).forEach(p => {
            map.set(p.uhid, p.name);
        });
        return map;
    }, [state.patients]);

    const masterCalendarEvents = useMemo(() => {
        const events: MasterCalendarEvent[] = [];

        state.appointments.forEach(a => {
            const date = normalizeDateKey(a.date);
            if (!date) return;
            const timeSort = toSortableTime(a.time);
            events.push({
                id: `appt-${a.id}`,
                module: 'appointments',
                threadType: 'Appointment',
                date,
                timeSort,
                timeLabel: toDisplayTime(a.time),
                title: a.patient || 'Appointment',
                subtitle: `Consulting Physician: Dr. ${a.doctor}${a.type ? ` • ${a.type}` : ''}`,
                description: `Status: ${a.status}`,
                color: '#06b6d4',
                icon: 'person_search',
                navigateTo: getPatientWorkspacePath(a.uhid, 'assessments') || '/appointments',
                searchText: `${a.patient} ${a.doctor} ${a.uhid || ''} ${a.type || ''} ${a.status || ''}`.toLowerCase(),
            });
        });

        state.labOrders.forEach(order => {
            const date = normalizeDateKey(order.date);
            if (!date) return;
            const patientName = patientNameByUhid.get(order.patientUhid) || order.patientUhid || 'Patient';
            events.push({
                id: `lab-${order.id}`,
                module: 'labs',
                threadType: 'Lab',
                date,
                timeSort: toSortableTime(order.orderedAt),
                timeLabel: toDisplayTime(order.orderedAt),
                title: order.testName || 'Lab Order',
                subtitle: `Patient: ${patientName} • ${order.status}`,
                description: `Urgency: ${order.urgency || 'routine'} • Billing: ${order.billingStatus || 'pending'}`,
                color: '#ef4444',
                icon: 'science',
                navigateTo: '/labs',
                searchText: `${order.testName} ${order.category} ${patientName} ${order.patientUhid} ${order.status} ${order.urgency}`.toLowerCase(),
            });
        });

        state.pharmacyOrders.forEach(order => {
            const date = normalizeDateKey(order.date);
            if (!date) return;
            const patientName = patientNameByUhid.get(order.patientUhid) || order.patientUhid || 'Patient';
            const itemCount = Array.isArray(order.items) ? order.items.length : 0;
            events.push({
                id: `pharmacy-${order.id}`,
                module: 'pharmacy',
                threadType: 'Pharmacy',
                date,
                timeSort: toSortableTime(order.date),
                timeLabel: '--:--',
                title: `Prescription ${order.id}`,
                subtitle: `Patient: ${patientName} • ${order.status}`,
                description: `${itemCount} medicine item${itemCount === 1 ? '' : 's'} • ${order.billingStatus}`,
                color: '#10b981',
                icon: 'medication',
                navigateTo: `/pharmacy?tab=orders&orderId=${encodeURIComponent(order.id)}`,
                searchText: `${order.id} ${patientName} ${order.patientUhid} ${order.status} ${order.billingStatus}`.toLowerCase(),
            });
        });

        state.surgeries.forEach(s => {
            const date = normalizeDateKey(s.date);
            if (!date) return;
            const patientName = s.patientName || patientNameByUhid.get(s.patientUhid) || s.patientUhid || 'Patient';
            events.push({
                id: `surgery-${s.id}`,
                module: 'surgeries',
                threadType: 'Surgery',
                date,
                timeSort: toSortableTime(s.startTime),
                timeLabel: toDisplayTime(s.startTime),
                title: s.procedure || 'Surgery',
                subtitle: `Patient: ${patientName} • Surgeon: Dr. ${s.surgeon || 'TBD'}`,
                description: `OT: ${s.ot || 'Unassigned'} • ${s.status}`,
                color: '#8b5cf6',
                icon: 'medical_services',
                navigateTo: '/surgeries',
                searchText: `${s.procedure} ${patientName} ${s.patientUhid || ''} ${s.surgeon || ''} ${s.status || ''}`.toLowerCase(),
            });
        });

        scopedTaskEvents.forEach(t => {
            const date = normalizeDateKey(t.date);
            if (!date) return;
            const typeLower = String(t.type || '').toLowerCase();
            const color = typeLower.includes('clinical') ? '#8b5cf6' : typeLower.includes('meeting') ? '#ec4899' : '#64748b';
            const icon = typeLower.includes('clinical') ? 'biotech' : typeLower.includes('meeting') ? 'groups' : 'event_note';
            events.push({
                id: `task-${t.id}`,
                module: 'tasks',
                threadType: t.type || 'Task',
                date,
                timeSort: toSortableTime(t.startTime),
                timeLabel: toDisplayTime(t.startTime),
                title: t.title || 'Task',
                subtitle: `${t.priority || 'Medium'} Priority • ${t.status || 'Pending'}`,
                description: t.description || t.actionType || 'Operational workflow',
                color,
                icon,
                searchText: `${t.title || ''} ${t.description || ''} ${t.type || ''} ${t.priority || ''} ${t.status || ''}`.toLowerCase(),
            });
        });

        (state.patients || [])
            .filter(p => ['admitted', 'critical', 'ot'].includes(p.status))
            .forEach(p => {
                const date = normalizeDateKey(p.admitDate);
                if (!date) return;
                events.push({
                    id: `building-admission-${p.id}`,
                    module: 'building',
                    threadType: 'Building',
                    date,
                    timeSort: '06:00',
                    timeLabel: '06:00',
                    title: `Admission: ${p.name}`,
                    subtitle: `Ward ${p.ward || 'N/A'} • Bed ${p.bed || 'N/A'}`,
                    description: `Doctor: Dr. ${p.doctor || 'Unassigned'}`,
                    color: '#f59e0b',
                    icon: 'apartment',
                    navigateTo: '/beds',
                    searchText: `${p.name} ${p.uhid || ''} ${p.ward || ''} ${p.bed || ''} ${p.doctor || ''}`.toLowerCase(),
                });
            });

        (state.wards || []).forEach(ward => {
            (ward.beds || []).forEach(bed => {
                const expiresDate = normalizeDateKey(bed.reservationExpiresAt);
                if (expiresDate) {
                    events.push({
                        id: `building-reservation-${ward.id}-${bed.id}`,
                        module: 'building',
                        threadType: 'Building',
                        date: expiresDate,
                        timeSort: toSortableTime(bed.reservationExpiresAt),
                        timeLabel: toDisplayTime(bed.reservationExpiresAt),
                        title: `Reservation Window: Bed ${bed.number}`,
                        subtitle: `${ward.name} • ${bed.status}`,
                        description: bed.reservationReason || 'Reservation expires',
                        color: '#f59e0b',
                        icon: 'hotel',
                        navigateTo: '/beds',
                        searchText: `${ward.name} ${bed.number} ${bed.status} ${bed.reservationReason || ''}`.toLowerCase(),
                    });
                }
                (bed.history || []).forEach((h, idx) => {
                    const eventDate = normalizeDateKey(h.eventAt || h.admitDate || h.dischargeDate);
                    if (!eventDate) return;
                    const eventLabel = h.eventType ? h.eventType.replace(/-/g, ' ') : 'status change';
                    events.push({
                        id: `building-history-${ward.id}-${bed.id}-${h.id || idx}`,
                        module: 'building',
                        threadType: 'Building',
                        date: eventDate,
                        timeSort: toSortableTime(h.eventAt),
                        timeLabel: toDisplayTime(h.eventAt),
                        title: `Bed ${bed.number}: ${eventLabel}`,
                        subtitle: `${ward.name} • ${h.patientName || bed.patientName || 'Patient'}`,
                        description: h.note || `Event: ${eventLabel}`,
                        color: '#f59e0b',
                        icon: 'single_bed',
                        navigateTo: '/beds',
                        searchText: `${ward.name} ${bed.number} ${h.patientName || ''} ${h.note || ''} ${eventLabel}`.toLowerCase(),
                    });
                });
            });
        });

        return events.sort(sortMasterEvents);
    }, [state.appointments, state.labOrders, state.pharmacyOrders, state.surgeries, scopedTaskEvents, state.patients, state.wards, patientNameByUhid]);

    const filteredMasterCalendarEvents = useMemo(() => {
        const term = dashboardSearch.trim().toLowerCase();
        if (!term) return masterCalendarEvents;
        return masterCalendarEvents.filter(ev => ev.searchText.includes(term));
    }, [masterCalendarEvents, dashboardSearch]);

    const masterCalendarEventsByDate = useMemo(() => {
        const map = new Map<string, MasterCalendarEvent[]>();
        filteredMasterCalendarEvents.forEach(ev => {
            if (!map.has(ev.date)) map.set(ev.date, []);
            map.get(ev.date)!.push(ev);
        });
        map.forEach((list) => list.sort(sortMasterEvents));
        return map;
    }, [filteredMasterCalendarEvents]);

    const todayMasterCalendarEvents = useMemo(() => {
        return (masterCalendarEventsByDate.get(todayISO) || []).slice().sort(sortMasterEvents);
    }, [masterCalendarEventsByDate, todayISO]);

    const myPatients = useMemo(() => {
        if (!state.patients || !currentUser) return [];
        const term = dashboardSearch.toLowerCase();
        const baseFilter = (p: any) => {
            const name = String(p?.name || '').toLowerCase();
            const uhid = String(p?.uhid || '').toLowerCase();
            const matchesSearch = !term || name.includes(term) || uhid.includes(term);
            return p.status !== 'discharged' && matchesSearch;
        };
        if (isDoctorWorkspace) {
            const linkedDoctorIds = new Set([currentUser.staffId, currentUser.id].filter(Boolean).map((value) => String(value).trim()));
            const doctorConsultations = state.consultations.filter((consultation) =>
                linkedDoctorIds.has(String(consultation.doctorId || '').trim()),
            );
            const consultedPatientUhids = new Set(
                doctorConsultations
                    .map((consultation) => normalizeCode(consultation.patientUhid))
                    .filter(Boolean),
            );
            const completedVisitUhids = new Set(
                state.appointments
                    .filter((appointment) =>
                        appointment.status === 'completed'
                        && appointmentMatchesDoctorUser(appointment, currentUser),
                    )
                    .map((appointment) => normalizeCode(appointment.uhid))
                    .filter(Boolean),
            );
            const visibleUhids = new Set([...consultedPatientUhids, ...completedVisitUhids]);
            const patientMap = new Map<string, any>();

            state.patients.forEach((patient) => {
                if (!baseFilter(patient)) return;
                const patientUhid = normalizeCode(patient.uhid);
                const isAssignedPatient = patientMatchesDoctorUser(patient, currentUser, state.consultations);
                if (!patientUhid || (!isAssignedPatient && !visibleUhids.has(patientUhid))) return;
                patientMap.set(patientUhid, patient);
            });

            visibleUhids.forEach((patientUhid) => {
                if (!patientUhid || patientMap.has(patientUhid)) return;
                const latestAppointment = state.appointments
                    .filter((appointment) =>
                        normalizeCode(appointment.uhid) === patientUhid
                        && appointmentMatchesDoctorUser(appointment, currentUser),
                    )
                    .sort((left, right) => {
                        const leftStamp = new Date(`${left.date} ${left.time || '00:00'}`).getTime();
                        const rightStamp = new Date(`${right.date} ${right.time || '00:00'}`).getTime();
                        return rightStamp - leftStamp;
                    })[0];
                const latestConsultation = doctorConsultations
                    .filter((consultation) => normalizeCode(consultation.patientUhid) === patientUhid)
                    .sort((left, right) => new Date(right.date || 0).getTime() - new Date(left.date || 0).getTime())[0];

                const fallbackPatient = {
                    id: latestAppointment?.patientId || `WORKSPACE-${patientUhid}`,
                    uhid: latestAppointment?.uhid || latestConsultation?.patientUhid || patientUhid,
                    name: latestAppointment?.patient || `Patient ${patientUhid}`,
                    status: 'outpatient',
                    ward: 'OPD',
                    bed: 'N/A',
                    vitals: latestConsultation?.vitals || { bp: '', pulse: '', temp: '', spo2: '' },
                    doctor: latestAppointment?.doctor || currentUser.name || '',
                    doctorStaffId: latestAppointment?.doctorStaffId || currentUser.staffId || currentUser.id,
                    doctorStaffIds: [latestAppointment?.doctorStaffId || currentUser.staffId || currentUser.id].filter(Boolean),
                };
                if (baseFilter(fallbackPatient)) {
                    patientMap.set(patientUhid, fallbackPatient);
                }
            });

            return Array.from(patientMap.values()).sort((left, right) =>
                String(left.name || '').localeCompare(String(right.name || '')),
            );
        }
        return state.patients.filter(baseFilter);
    }, [state.appointments, state.consultations, state.patients, currentUser, dashboardSearch, isDoctorWorkspace]);

    // ─── Handlers ─────────────────────────────────────────────
    const handleSetCurrentStatus = async (newStatus: NonNullable<StaffMember['currentStatus']>) => {
        if (!staff) return;
        try {
            const savedStaff = await updateStaffRequest(staff.id, { ...staff, currentStatus: newStatus });
            skipNextBackendStateSync();
            dispatch({ type: 'UPDATE_STAFF', payload: savedStaff });
            setShowStatusMenu(false);
        } catch {
            setShowStatusMenu(false);
        }
    };

    const handleCheckIn = async () => {
        if (!staff) return;
        const now = new Date();
        const timeStr = now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false });
        const [h, m] = timeStr.split(':').map(Number);
        const status: AttendanceStatus = (h > 9 || (h === 9 && m > 30)) ? 'Late' : 'Present';

        const attendancePayload = {
                id: `ATT-WS-${Date.now()}`,
                staffId: staff.id,
                date: todayStr,
                checkIn: timeStr,
                checkOut: '-',
                status,
                hours: '-'
            };
        try {
            const savedAttendance = await markAttendanceRequest(attendancePayload);
            const savedStaff = await updateStaffRequest(staff.id, { ...staff, status: 'on-duty', currentStatus: 'available' });
            skipNextBackendStateSync(2);
            dispatch({ type: 'MARK_ATTENDANCE', payload: savedAttendance });
            dispatch({ type: 'UPDATE_STAFF', payload: savedStaff });
        } catch {
            // keep workspace quiet if sync fails
        }
    };

    const handleCheckOut = async () => {
        if (!staff || !todayLog) return;
        const now = new Date();
        const timeStr = now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false });

        const attendancePayload = {
                ...todayLog,
                checkOut: timeStr,
                hours: calcHours(todayLog.checkIn, timeStr)
            };
        try {
            const savedAttendance = await markAttendanceRequest(attendancePayload);
            const savedStaff = await updateStaffRequest(staff.id, { ...staff, status: 'off-duty', currentStatus: 'available' });
            skipNextBackendStateSync(2);
            dispatch({ type: 'MARK_ATTENDANCE', payload: savedAttendance });
            dispatch({ type: 'UPDATE_STAFF', payload: savedStaff });
        } catch {
            // keep workspace quiet if sync fails
        }
    };

    const handleAddEvent = () => {
        if (!staff || !currentUser || !taskForm.title.trim()) return;
        dispatch({
            type: 'ADD_TASK', payload: {
                id: `EVT-${Date.now()}`,
                staffId: staff.id,
                assignedBy: currentUser.id,
                createdAt: new Date().toISOString(),
                title: taskForm.title.trim(),
                description: '',
                date: todayISO,
                startTime: taskForm.startTime || '',
                endTime: taskForm.endTime || '',
                type: taskForm.type as any,
                actionType: taskForm.actionType,
                status: 'Pending',
                priority: taskForm.priority as any,
                visibility: 'Global',
                department: undefined
            }
        });
        setTaskForm({ title: '', type: 'Clinical', actionType: 'Execution', startTime: '', endTime: '', priority: 'Medium' });
        setShowAddTask(false);
    };

    const handleAddSelfReminder = () => {
        const title = selfReminderDraft.trim();
        if (!staff || !currentUser || !title) return;
        const now = new Date();
        dispatch({
            type: 'ADD_TASK',
            payload: {
                id: `SELF-REM-${Date.now()}`,
                staffId: staff.id,
                assignedBy: currentUser.id,
                createdAt: now.toISOString(),
                title,
                description: '',
                date: todayISO,
                startTime: now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false }),
                endTime: '',
                type: 'Reminder',
                actionType: 'Self Reminder',
                status: 'Pending',
                priority: 'Medium',
                visibility: 'Individual',
            }
        });
        setSelfReminderDraft('');
    };

    const handleDismissSelfReminder = (reminderId: string) => {
        dispatch({ type: 'DELETE_TASK', payload: reminderId });
    };

    const handleCallPatient = async (appointmentId: string) => {
        if (!staff) return;
        const appt = state.appointments.find(a => a.id === appointmentId);
        if (!appt) return;

        const assignedNurse = state.staff.find(s => s.id === appt.assignedNurseId);
        const fallbackNurse = state.staff.find(
            s =>
                (s.role === 'Nurse' || s.role === 'Head Nurse') &&
                s.status === 'on-duty'
        );
        const targetNurse = assignedNurse || fallbackNurse;
        const targetStaffId = targetNurse?.id || staff.id;
        const nurseName = targetNurse?.name || staff.name;
        const now = new Date();
        const callTaskId = `TASK-CALL-${appt.id}-${todayISO}`;
        const existingOpenCallTask = state.tasks.find(t =>
            (t.id === callTaskId || (t.actionType === 'Patient Call' && t.description.includes(`[APPT:${appt.id}]`))) &&
            t.status !== 'Completed'
        );

        if (!existingOpenCallTask) {
            dispatch({
                type: 'ADD_TASK', payload: {
                    id: callTaskId,
                    staffId: targetStaffId,
                    assignedBy: staff.id,
                    createdAt: now.toISOString(),
                    title: `Call Patient: ${appt.patient}`,
                    description: `Patient ${appt.patient} (UHID ${appt.uhid}) is ready. Please bring to Dr. ${staff.name}. [APPT:${appt.id}]`,
                    date: todayISO,
                    startTime: now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false }),
                    endTime: '',
                    type: 'Task',
                    actionType: 'Patient Call',
                    status: 'Pending',
                    priority: 'High',
                    visibility: 'Individual'
                }
            });
        }

        dispatch({
            type: 'ADD_TASK', payload: {
                id: `MSG-CALL-${Date.now()}`,
                staffId: staff.id,
                assignedBy: staff.id,
                createdAt: now.toISOString(),
                title: `Nurse Notified: ${appt.patient}`,
                description: `${nurseName} has been queued to call ${appt.patient} (UHID ${appt.uhid}).`,
                date: todayISO,
                startTime: now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false }),
                endTime: '',
                type: 'Message',
                status: 'Completed',
                priority: 'Medium',
                visibility: 'Individual'
            }
        });

        // If it's waiting, move to in-progress
        if (appt.status === 'waiting' || appt.status === 'scheduled') {
            try {
                const savedAppointment = await updateAppointmentRequest(appt.id, { ...appt, status: 'in-progress' });
                skipNextBackendStateSync();
                dispatch({ type: 'UPDATE_APPOINTMENT', payload: savedAppointment });
            } catch {
                // Keep workspace flow usable even if backend sync fails.
            }
        }
    };

    const resolveAppointmentPatientUhid = (appointmentId: string) => {
        const appointment = state.appointments.find(a => a.id === appointmentId);
        return getAppointmentPatientUhid(appointment, state.patients);
    };

    const openWorkspacePatientPortfolio = (appointmentId: string) => {
        const uhid = resolveAppointmentPatientUhid(appointmentId);
        const workspacePath = getPatientWorkspacePath(uhid || undefined, 'assessments');
        if (!workspacePath) {
            addToast('Patient portfolio is not available for this appointment yet.', 'error');
            return;
        }
        navigate(workspacePath);
    };

    const openWorkspacePatientProfile = (appointmentId: string) => {
        const uhid = resolveAppointmentPatientUhid(appointmentId);
        if (!uhid) {
            addToast('Patient ID not available for this appointment.', 'error');
            return;
        }
        navigate(`/patients/${encodeURIComponent(uhid)}`);
    };

    const openWorkspaceLastRx = (appointmentId: string) => {
        const uhid = resolveAppointmentPatientUhid(appointmentId);
        const workspacePath = getPatientWorkspacePath(uhid || undefined, 'medications');
        if (!workspacePath) {
            addToast('Medication history is not available for this appointment yet.', 'error');
            return;
        }
        navigate(workspacePath);
    };

    const updateWorkspaceAppointmentStatus = async (
        appointmentId: string,
        status: 'checked-in' | 'waiting' | 'in-progress' | 'no-show'
    ) => {
        const appointment = state.appointments.find(a => a.id === appointmentId);
        if (!appointment) return;
        const currentStatus = normalizeAppointmentStatus(String(appointment.status || ''));
        if (!canTransitionAppointmentStatus(currentStatus, status)) {
            addToast(`Invalid step: ${currentStatus} -> ${status}.`, 'error');
            return;
        }

        try {
            const savedAppointment = await updateAppointmentRequest(appointment.id, {
                ...appointment,
                status,
                statusUpdatedAt: new Date().toISOString(),
                statusReason: status === 'no-show' ? (appointment.statusReason || 'Did not arrive on time') : appointment.statusReason,
            });
            skipNextBackendStateSync();
            dispatch({ type: 'UPDATE_APPOINTMENT', payload: savedAppointment });
        } catch (error) {
            addToast(error instanceof Error ? error.message : 'Unable to update appointment.', 'error');
            return;
        }
    };

    if (!staff || !currentUser) {
        return (
            <div className="p-8 text-center">
                <h2 className="text-xl font-bold text-text-main mb-2">Profile Not Found</h2>
                <p className="text-text-muted mb-4">Unable to load your workspace profile.</p>
                <button onClick={() => navigate('/login')} className="px-4 py-2 bg-primary text-white rounded-lg">Return to Login</button>
            </div>
        );
    }

    if (!canAccessWorkspace) {
        return (
            <div className="p-8 text-center">
                <h2 className="text-xl font-bold text-text-main mb-2">Workspace Access Restricted</h2>
                <p className="text-text-muted mb-4">This workspace is available only for Doctors, Consultants, Admins, and Super Admins.</p>
                <button onClick={() => navigate('/')} className="px-4 py-2 bg-primary text-white rounded-lg">Go Back</button>
            </div>
        );
    }

    const cStatus = staff.currentStatus || 'available';
    const staffAvatar = staff.avatar || currentUser.avatar || '';
    const staffInitials = staff.name
        .split(' ')
        .filter(Boolean)
        .filter((_, index, parts) => index === 0 || index === parts.length - 1)
        .map(part => part[0])
        .join('')
        .slice(0, 2)
        .toUpperCase();

    const LeftProfilePanel = () => {
        const primaryColor = state.hospitalConfig.primaryColor || '#10b981';

        return (
            <div className="flex flex-col gap-0 h-full min-h-[720px] overflow-hidden rounded-xl border border-[#e8ecf0] shadow-xl relative lg:min-h-0">
                {/* Profile Card Refinement with Blobs */}
                <div className="absolute top-0 right-0 w-[200px] h-[200px] bg-primary/20 rounded-full blur-[80px] -mr-20 -mt-20 animate-blob" />
                <div className="absolute bottom-1/4 -left-10 w-[180px] h-[180px] bg-white/15 rounded-full blur-[60px] animate-blob" style={{ animationDelay: '4s' }} />
                <div className="absolute bottom-0 right-0 w-[250px] h-[250px] bg-black/10 rounded-full blur-[100px] -mr-28 -mb-28 animate-blob" style={{ animationDelay: '2s' }} />

                {/* 45% Height Profile Image Section */}
                <div className="h-[45%] relative overflow-hidden group shrink-0">
                    {staffAvatar ? (
                        <img
                            src={staffAvatar}
                            className="w-full h-full object-cover transition-transform duration-1000 group-hover:scale-110"
                            alt={staff.name}
                        />
                    ) : (
                        <div className="h-full w-full bg-primary-light text-primary flex items-center justify-center text-6xl font-black">
                            {staffInitials}
                        </div>
                    )}
                    <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/40 to-transparent" />
                    
                    {/* Floating Glass Meta Info */}
                    <div className="absolute bottom-6 left-6 right-6">
                        <div className="flex items-center gap-3 mb-2">
                            <div className="px-3 py-1 rounded-full bg-primary/20 backdrop-blur-md border border-primary/20">
                                <p className="text-[9px] font-black text-primary uppercase tracking-[0.2em]">{currentUser.role === 'Super Admin' ? 'Clinical Director' : getRoleDisplayLabel(currentUser.role)}</p>
                            </div>
                            <div className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse shadow-[0_0_10px_#10b981]" />
                        </div>
                        <h2 className="text-[28px] font-black text-white tracking-tighter leading-tight drop-shadow-2xl">{staff.name}</h2>
                    </div>
                </div>

                {/* Self reminders lower section */}
                <div 
                    className="p-5 flex-1 flex flex-col relative overflow-hidden"
                    style={{ backgroundColor: primaryColor }}
                >
                    {/* Blob layer for lower section */}
                    <div className="absolute -top-10 -right-10 w-40 h-40 bg-white/10 rounded-full blur-3xl animate-float-slow" />
                    <div className="absolute -bottom-10 -left-10 w-48 h-48 bg-black/10 rounded-full blur-3xl animate-float-slow" style={{ animationDelay: '5s' }} />

                    <div className="absolute inset-0 bg-black/5" />
                    
                    <div className="relative z-10 flex min-h-0 flex-1 flex-col gap-3">
                        <div className="shrink-0">
                            <p className="text-[10px] font-black uppercase tracking-[0.2em] text-white/60">Self Reminders</p>
                            <form
                                className="mt-3 flex items-center gap-2 rounded-2xl bg-white/15 p-2 backdrop-blur-sm"
                                onSubmit={(event) => {
                                    event.preventDefault();
                                    handleAddSelfReminder();
                                }}
                            >
                                <input
                                    type="text"
                                    value={selfReminderDraft}
                                    onChange={event => setSelfReminderDraft(event.target.value)}
                                    placeholder="Type a reminder"
                                    className="min-w-0 flex-1 bg-transparent px-2 text-sm font-bold text-white placeholder:text-white/45 focus:outline-none"
                                />
                                <button
                                    type="submit"
                                    disabled={!selfReminderDraft.trim()}
                                    className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white text-primary shadow-sm transition-all hover:scale-[1.03] disabled:cursor-not-allowed disabled:opacity-45"
                                    aria-label="Add self reminder"
                                >
                                    <span className="material-icons-outlined text-[20px]">add</span>
                                </button>
                            </form>
                        </div>

                        <div className="min-h-0 flex-1 space-y-2 overflow-y-auto pr-1 no-scrollbar">
                            {selfReminders.length > 0 ? (
                                selfReminders.map(reminder => (
                                    <button
                                        key={reminder.id}
                                        type="button"
                                        onClick={() => handleDismissSelfReminder(reminder.id)}
                                        className="group flex w-full items-start gap-2 rounded-2xl bg-white/12 px-3 py-3 text-left text-white backdrop-blur-sm transition-all hover:bg-white/20"
                                    >
                                        <span className="material-icons-outlined mt-0.5 text-[18px] text-white/60 group-hover:text-white">radio_button_unchecked</span>
                                        <span className="min-w-0 flex-1 break-words text-sm font-bold leading-snug">{reminder.title}</span>
                                    </button>
                                ))
                            ) : (
                                <div className="rounded-2xl border border-dashed border-white/25 px-4 py-5 text-center">
                                    <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-white/45">No self reminders</p>
                                </div>
                            )}
                        </div>
                    </div>
                </div>
            </div>
        );
    };

    const ClinicalAlertsPanel = () => {
        const isCurrentDoctorOrder = (order: any) => {
            if (!staff) return false;
            if (order.doctorStaffId && order.doctorStaffId === staff.id) return true;
            if (order.doctorId && order.doctorId === staff.id) return true;
            const byDoctorId = (state.staff || []).find(s => s.id === order.doctorId);
            if (byDoctorId?.id === staff.id) return true;
            return String(byDoctorId?.name || '').trim().toLowerCase() === String(staff.name || '').trim().toLowerCase();
        };
        const completedLabs = state.labOrders.filter(o => {
            return isCurrentDoctorOrder(o) && isLabOrderHistoryItem(o) && !o.sharedWithDoctor;
        });

        const criticalLabs = state.labOrders.filter(o => {
            return isCurrentDoctorOrder(o) && o.criticalResult && o.criticalAlertStatus !== 'acknowledged';
        });

        if (completedLabs.length === 0 && criticalLabs.length === 0) return null;

        return (
                    <div className="flex flex-col bg-white rounded-xl border border-[#ffeded] shadow-sm overflow-hidden mb-4">
                <div className="p-5 border-b border-red-50 bg-red-50/30 flex items-center justify-between">
                    <div>
                        <h3 className="text-sm font-black text-red-900">Clinical Alerts</h3>
                        <p className="text-[10px] font-bold text-red-400 uppercase tracking-widest mt-0.5">Urgent Results Ready</p>
                    </div>
                    <div className="w-8 h-8 rounded-lg bg-red-100 flex items-center justify-center text-red-600">
                        <span className="material-icons-outlined text-lg">notifications_active</span>
                    </div>
                </div>
                <div className="p-3 space-y-2">
                    {criticalLabs.map(lab => (
                        <div key={lab.id} className="p-3 rounded-2xl bg-red-50 border border-red-100 animate-pulse">
                            <div className="flex items-center gap-2 mb-1">
                                <span className="material-icons-outlined text-red-600 text-[16px]">warning</span>
                                <span className="text-[10px] font-black uppercase text-red-600 tracking-wider">CRITICAL RESULT</span>
                            </div>
                            <p className="text-[12px] font-bold text-red-900">{lab.testName}</p>
                            <p className="text-[11px] font-medium text-red-700/70 mt-0.5">Patient: {(state.patients || []).find(p => p.uhid === lab.patientUhid)?.name}</p>
                        </div>
                    ))}
                    {completedLabs.map(lab => (
                        <button 
                            key={lab.id} 
                            onClick={async () => {
                                try {
                                    const savedOrder = await updateLabOrderRequest(lab.id, { ...lab, sharedWithDoctor: true });
                                    skipNextBackendStateSync();
                                    dispatch({ type: 'UPDATE_LAB_ORDER', payload: savedOrder });
                                    addToast('Result marked as reviewed', 'success');
                                } catch (error) {
                                    addToast(error instanceof Error ? error.message : 'Unable to mark result reviewed.', 'error');
                                }
                            }}
                            className="w-full text-left p-3 rounded-2xl bg-emerald-50/50 border border-emerald-100 hover:bg-emerald-50 transition-all group"
                        >
                            <div className="flex items-center justify-between mb-1">
                                <span className="text-[10px] font-black uppercase text-emerald-600 tracking-wider">VERIFIED</span>
                                <span className="material-icons-outlined text-emerald-400 text-[14px] group-hover:translate-x-1 transition-transform">chevron_right</span>
                            </div>
                            <p className="text-[12px] font-bold text-[#0f2b3d]">{lab.testName}</p>
                            <p className="text-[11px] font-medium text-slate-500 mt-0.5">Result: {lab.result || 'View Details'}</p>
                        </button>
                    ))}
                </div>
            </div>
        );
    };

    return (
        <div className="w-full font-sans flex flex-col fade-in transition-all duration-300 min-h-[calc(100vh-var(--vanta-header-height)-1.5rem)] lg:h-[var(--vanta-shell-panel-height)] overflow-hidden">
            {/* Main Popups */}
            <div
                className="grid grid-cols-1 flex-1 h-full lg:grid-cols-[clamp(208px,15.6vw,247px)_minmax(0,1fr)] xl:grid-cols-[clamp(221px,15.6vw,260px)_minmax(0,1fr)]"
                style={{ gap: `10px` }}
            >
                 
                 {/* 1. Left Column - Anchor Profile */}
                 <div className="min-h-0 lg:h-full">
                     {LeftProfilePanel()}
                 </div>

                 {/* 2. Middle Column - Optimized Schedule */}
                 <div className="flex flex-col min-h-0 h-full">
                    <ClinicalAlertsPanel />
                    <div className="rounded-xl flex-1 flex flex-col overflow-hidden bg-white border border-[#e8ecf0]">
                        <div className="flex flex-col border-b border-[#e8ecf0]">
                            <div className="flex px-5 py-4 items-center justify-between">
                                <div className="flex items-center gap-3">
                                    <span className="material-icons-outlined text-xl text-primary">event_note</span>
                                    <div>
                                        <h3 className="text-[15px] font-black text-[#0f2b3d]">Today's Schedule</h3>
                                        <p className="text-[10px] font-bold uppercase tracking-widest text-[#8a9baa]">
                                            {feedFilter === 'Appointments'
                                                ? `${workspaceQueueAppointments.length} Appts`
                                                : `${myPatients.length} Patients`} - {todayFormatted}
                                        </p>
                                    </div>
                                </div>
                            </div>
                            
                            {/* Capsule Tabs */}
                            <div className="px-5 pb-4">
                                <div className="inline-flex p-1.5 gap-1 bg-[#f1f5f9] rounded-xl overflow-x-auto no-scrollbar max-w-full">
                                    {(['Appointments', 'My Patients'] as const).map(tab => (
                                    
                                        <button
                                            key={tab}
                                            onClick={() => setFeedFilter(tab as any)}
                                            className={`px-8 py-2.5 rounded-xl text-[11px] font-black uppercase tracking-wider transition-all duration-300 relative whitespace-nowrap ${
                                                feedFilter === tab 
                                                    ? 'bg-white shadow-[0_4px_12px_rgba(0,0,0,0.08)]' 
                                                    : 'text-[#94a3b8] hover:text-[#64748b]'
                                            }`}
                                            style={feedFilter === tab ? { color: state.hospitalConfig.primaryColor } : {}}
                                        >
                                            {tab}
                                            {feedFilter === tab && (
                                                <span 
                                                    className="absolute bottom-1 left-1/2 -translate-x-1/2 w-1 h-1 rounded-full"
                                                    style={{ backgroundColor: state.hospitalConfig.primaryColor }}
                                                />
                                            )}
                                        </button>
                                    ))}
                                </div>
                            </div>
                        </div>
                        <div className="flex-1 overflow-y-auto px-4 py-4 no-scrollbar bg-gray-50/20">
                            {feedFilter === 'Appointments' ? (
                                <section className="animate-in fade-in slide-in-from-bottom-2 duration-300">
                                    {canViewAppointmentsPanel ? (
                                        workspaceQueueAppointments.length > 0 ? (
                                            <div className="grid grid-cols-1 gap-3 xl:grid-cols-2 items-start">
                                                {workspaceQueueAppointments.map((appt, index) => (
                                                    <QueueWorkflowCard
                                                        key={appt.id}
                                                        appointmentId={appt.id}
                                                        patient={appt.patient}
                                                        patientId={appt.uhid}
                                                        visitTag={getAppointmentVisitTag(state.appointments, appt.uhid)}
                                                        time={appt.time}
                                                        type={appt.type}
                                                        status={appt.normalized}
                                                        waitMins={appt.waitMins}
                                                        queueIndex={index + 1}
                                                        onTransition={updateWorkspaceAppointmentStatus}
                                                        onOpenConsultation={openWorkspacePatientPortfolio}
                                                        onOpenLastRx={openWorkspaceLastRx}
                                                        onOpenPatientProfile={openWorkspacePatientProfile}
                                                        onCallPatient={handleCallPatient}
                                                    />
                                                ))}
                                            </div>
                                        ) : (
                                            <div className="p-8 rounded-xl border border-dashed border-slate-200 text-center bg-white/50">
                                                <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">
                                                    {isAdminWorkspace ? 'No appointments scheduled today' : 'No clinical appointments scheduled'}
                                                </p>
                                            </div>
                                        )
                                    ) : (
                                        /* Not Available View for roles outside workspace schedule scope */
                                        <div className="flex flex-col items-center justify-center py-16 text-center animate-in fade-in duration-500">
                                            <span className="material-icons-outlined mb-4 text-[32px] text-primary">calendar_today</span>
                                            <h4 className="text-[16px] font-black text-[#0f2b3d] mb-1">Not Available</h4>
                                            <p className="text-[12px] font-bold text-[#b4c3d1] max-w-[240px]">Appointments view is available only for Doctors, Consultants, Admins, and Super Admins.</p>
                                        </div>
                                    )}
                                </section>
                            ) : feedFilter === 'My Patients' ? (
                                <section className="animate-in fade-in slide-in-from-bottom-2 duration-300">
                                    {myPatients.length > 0 ? (
                                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                            {myPatients.map(p => (
                                                <div key={p.id} className="p-4 rounded-xl bg-white border border-slate-100 shadow-sm hover:shadow-md transition-all group">
                                                    <div className="flex items-start justify-between mb-3">
                                                        <div className="flex items-center gap-3">
                                                            <span className="material-icons-outlined text-primary">person</span>
                                                            <div>
                                                                <h5 className="text-[14px] font-black text-[#0f2b3d]">{p.name}</h5>
                                                                <p className="text-[10px] text-slate-400 font-bold uppercase tracking-widest">{p.uhid}</p>
                                                            </div>
                                                        </div>
                                                        <span className={`px-2 py-0.5 rounded-lg text-[9px] font-black uppercase tracking-widest border ${
                                                            p.status === 'admitted' ? 'bg-amber-50 text-amber-600 border-amber-100' :
                                                            p.status === 'critical' ? 'bg-rose-50 text-rose-600 border-rose-100' :
                                                            'bg-emerald-50 text-emerald-600 border-emerald-100'
                                                        }`}>
                                                            {p.status}
                                                        </span>
                                                    </div>
                                                    
                                                    <div className="grid grid-cols-2 gap-4 mb-4">
                                                        <div className="bg-slate-50/50 rounded-lg p-2 flex items-center gap-2">
                                                            <span className="material-icons-outlined text-[14px] text-slate-400">hotel</span>
                                                            <span className="text-[11px] font-bold text-slate-600">{p.ward || 'OPD'} / {p.bed || 'N/A'}</span>
                                                        </div>
                                                        <div className="bg-slate-50/50 rounded-lg p-2 flex items-center gap-2">
                                                            <span className="material-icons-outlined text-[14px] text-slate-400">monitor_heart</span>
                                                            <span className="text-[11px] font-bold text-slate-600">{p.vitals?.pulse || '--'} BPM</span>
                                                        </div>
                                                    </div>
                                                    
                                                    <button 
                                                        onClick={() => navigate(`/patients/${p.uhid}`)}
                                                        className="w-full py-2.5 rounded-lg border border-slate-100 text-[10px] font-black uppercase tracking-[0.2em] text-slate-400 hover:bg-primary hover:text-white hover:border-primary transition-all flex items-center justify-center gap-2"
                                                    >
                                                        Clinical Profile
                                                        <span className="material-icons-outlined text-sm">chevron_right</span>
                                                    </button>
                                                </div>
                                            ))}
                                        </div>
                                    ) : (
                                        <div className="p-8 rounded-xl border border-dashed border-slate-200 text-center bg-white/50">
                                            <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">No active patients found in your jurisdiction</p>
                                        </div>
                                    )}
                                </section>
                            ) : null}
                        </div>
                    </div>
                </div>
            </div>

            {/* ═══════════════ ADD TASK MODAL ═══════════════ */}
            {showAddTask && (
                <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50 animate-fade-in backdrop-blur-sm">
                    <div className="bg-white rounded-2xl w-full max-w-md shadow-2xl overflow-hidden scale-in">
                        <div className="px-6 py-4 border-b border-border-light flex justify-between items-center bg-surface-light/50">
                            <div>
                                <h3 className="text-lg font-bold text-text-main">Add Event / Notification</h3>
                                <p className="text-sm text-text-muted">Broadcast an update to your selected filter</p>
                            </div>
                            <button onClick={() => setShowAddTask(false)} className="ui-icon-button text-text-muted hover:text-red-500 transition-colors rounded-full p-1.5">
                                <span className="material-icons-outlined text-xl block">close</span>
                            </button>
                        </div>
                        <div className="p-6 space-y-4">
                            <div>
                                <label className="block text-xs font-bold text-text-muted uppercase tracking-wider mb-2">Title</label>
                                <input
                                    type="text"
                                    value={taskForm.title}
                                    onChange={e => setTaskForm({ ...taskForm, title: e.target.value })}
                                    placeholder="e.g. Morning Rounds, Shift Handover..."
                                    className="w-full border border-border-light rounded-xl px-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary transition-all bg-surface-light text-text-main font-medium"
                                />
                            </div>
                            <div>
                                <label className="block text-xs font-bold text-text-muted uppercase tracking-wider mb-2">Category</label>
                                <div className="flex gap-2">
                                    {['Clinical', 'Administrative', 'Meeting', 'Reminder'].map(t => (
                                        <button 
                                            key={t}
                                            onClick={() => setTaskForm({ ...taskForm, type: t })}
                                            className={`flex-1 py-2 rounded-xl text-[10px] font-black uppercase tracking-wider border transition-all ${taskForm.type === t ? 'bg-primary text-white border-primary' : 'bg-gray-50 text-text-muted border-border-light'}`}
                                        >
                                            {t}
                                        </button>
                                    ))}
                                </div>
                            </div>
                            <div>
                                <label className="block text-xs font-bold text-text-muted uppercase tracking-wider mb-2">Action Type</label>
                                <FormSelect
                                    className="h-12 rounded-xl text-sm bg-surface-light font-medium"
                                    value={taskForm.actionType}
                                    onChange={e => setTaskForm({ ...taskForm, actionType: e.target.value })}
                                    options={[
                                        { value: 'Execution', label: 'Execution' },
                                        { value: 'Verification', label: 'Verification / QC' },
                                        { value: 'Review', label: 'Review / Audit' },
                                        { value: 'Documentation', label: 'Documentation' },
                                    ]}
                                />
                            </div>
                            <div className="grid grid-cols-2 gap-4">
                                <div>
                                    <label className="block text-xs font-bold text-text-muted uppercase tracking-wider mb-2">Start Time</label>
                                    <input
                                        type="time"
                                        value={taskForm.startTime}
                                        onChange={e => setTaskForm({ ...taskForm, startTime: e.target.value })}
                                        className="w-full border border-border-light rounded-xl px-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary transition-all bg-surface-light text-text-main font-medium"
                                    />
                                </div>
                                <div>
                                    <label className="block text-xs font-bold text-text-muted uppercase tracking-wider mb-2">End Time</label>
                                    <input
                                        type="time"
                                        value={taskForm.endTime}
                                        onChange={e => setTaskForm({ ...taskForm, endTime: e.target.value })}
                                        className="w-full border border-border-light rounded-xl px-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary transition-all bg-surface-light text-text-main font-medium"
                                    />
                                </div>
                            </div>
                            <div>
                                <label className="block text-xs font-bold text-text-muted uppercase tracking-wider mb-2">Priority</label>
                                <div className="flex gap-2">
                                    {['Low', 'Medium', 'High'].map(p => (
                                        <button
                                            key={p}
                                            onClick={() => setTaskForm({ ...taskForm, priority: p })}
                                            className={`flex-1 py-2 rounded-xl text-xs font-black uppercase tracking-wider border transition-all ${taskForm.priority === p
                                                ? p === 'High' ? 'bg-red-100 text-red-700 border-red-200' : p === 'Medium' ? 'bg-amber-100 text-amber-700 border-amber-200' : 'bg-green-100 text-green-700 border-green-200'
                                                : 'bg-gray-50 text-text-muted border-border-light hover:bg-gray-100'
                                                }`}
                                        >
                                            {p}
                                        </button>
                                    ))}
                                </div>
                            </div>
                            <div className="pt-4 flex gap-3 justify-end">
                                <button onClick={() => setShowAddTask(false)} className="px-6 py-2.5 rounded-xl text-sm font-semibold text-text-muted hover:bg-gray-100 transition-colors">Cancel</button>
                                <button
                                    onClick={handleAddEvent}
                                    disabled={!taskForm.title.trim()}
                                    className="px-6 py-2.5 rounded-xl shadow-md text-sm font-semibold bg-primary text-white hover:bg-primary-dark hover:shadow-lg transition-all active:scale-[0.98] disabled:opacity-50 disabled:cursor-not-allowed"
                                >
                                    Add Event
                                </button>
                            </div>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}


