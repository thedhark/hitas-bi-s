import { useState, useMemo, useEffect } from 'react';
import { useDataStore, genJourneyId, skipNextBackendStateSync } from '../context/dataStore';
import { useNavigate } from 'react-router-dom';
import Modal from '../components/ui/Modal';
import Pagination from '../components/ui/Pagination';
import EmptyState from '../components/ui/EmptyState';
import { FormField, FormInput, FormSelect, FormTextarea, FormSection, FormRow, FormSearchSelect } from '../components/ui/form';
import { useToast } from '../components/ui/Toast';
import { usePermissions } from '../context/permissions';
import QueueWorkflowCard from '../components/appointments/QueueWorkflowCard';
import OpenSourceBannerVisual from '../components/common/OpenSourceBannerVisual';
import { normalizeAppointmentStatus } from '../utils/appointmentStatus';
import { canTransitionAppointmentStatus, getQueuePriority, isQueueEligibleStatus } from '../utils/appointmentWorkflow';
import { getPatientWorkspacePath, type PatientWorkspaceTab } from '../utils/appointments';
import DashboardPageWrapper from '../components/layout/DashboardPageWrapper';
import BillingBrandWrapper from '../components/layout/BillingBrandWrapper';
import { createAppointment, createPatient, getAppointmentsAnalytics, getNextGeneratedId, updateAppointment as updateAppointmentRequest, updatePatient as updatePatientRequest } from '../utils/api';

interface TimeSlot {
    id?: string;
    uhid?: string;
    date?: string;
    time: string;
    patient: string | null;
    type: string;
    status: 'available' | 'booked' | 'scheduled' | 'confirmed' | 'checked-in' | 'waiting' | 'in-progress' | 'rescheduled' | 'completed' | 'cancelled' | 'no-show';
}

interface DoctorSchedule {
    id: string;
    name: string;
    specialization: string;
    slots: TimeSlot[];
}

interface DoctorSlotConfig {
    doctorId: string;
    shiftStart: string;
    shiftEnd: string;
    slotDurationMins: number;
    gapMins: number;
    breakStart: string;
    breakEnd: string;
    weeklyOffDays: number[];
    holidayDates: string[];
    blockedSlotsByDate: Record<string, string[]>;
}

const DEFAULT_SLOT_CONFIG: Omit<DoctorSlotConfig, 'doctorId'> = {
    shiftStart: '00:00',
    shiftEnd: '23:59',
    slotDurationMins: 15,
    gapMins: 0,
    breakStart: '',
    breakEnd: '',
    weeklyOffDays: [],
    holidayDates: [],
    blockedSlotsByDate: {},
};

const WEEK_DAYS = [
    { index: 0, label: 'Sun' },
    { index: 1, label: 'Mon' },
    { index: 2, label: 'Tue' },
    { index: 3, label: 'Wed' },
    { index: 4, label: 'Thu' },
    { index: 5, label: 'Fri' },
    { index: 6, label: 'Sat' },
] as const;

const MINUTES_IN_DAY = 24 * 60;

const toClockMinutes = (value: string) => {
    if (!value?.trim()) return 0;
    const [hoursRaw, minsRaw] = value.split(':');
    const hours = Number(hoursRaw);
    const mins = Number(minsRaw);
    if (Number.isNaN(hours) || Number.isNaN(mins)) return 0;
    return hours * 60 + mins;
};

const toClockLabel = (minutesRaw: number) => {
    const normalized = ((minutesRaw % MINUTES_IN_DAY) + MINUTES_IN_DAY) % MINUTES_IN_DAY;
    const hours = Math.floor(normalized / 60);
    const mins = normalized % 60;
    const period = hours >= 12 ? 'PM' : 'AM';
    const displayHour = hours % 12 === 0 ? 12 : hours % 12;
    return `${String(displayHour).padStart(2, '0')}:${String(mins).padStart(2, '0')} ${period}`;
};

const toSortableMinutes = (timeLabel: string) => {
    const [clock, periodRaw] = timeLabel.trim().split(' ');
    if (!clock) return 0;
    const [hoursRaw, minsRaw] = clock.split(':');
    let hours = Number(hoursRaw);
    const mins = Number(minsRaw || 0);
    const period = (periodRaw || '').toUpperCase();
    if (period === 'PM' && hours !== 12) hours += 12;
    if (period === 'AM' && hours === 12) hours = 0;
    return (hours * 60 + mins) % MINUTES_IN_DAY;
};

const generateSlotsForDate = (config: DoctorSlotConfig, dateIso: string) => {
    const date = new Date(`${dateIso}T00:00:00`);
    if (Number.isNaN(date.getTime())) return [] as string[];
    if (config.weeklyOffDays.includes(date.getDay())) return [] as string[];
    if (config.holidayDates.includes(dateIso)) return [] as string[];

    const shiftStart = toClockMinutes(config.shiftStart);
    const shiftEnd = toClockMinutes(config.shiftEnd);
    if (shiftEnd <= shiftStart) return [] as string[];

    const breakStart = toClockMinutes(config.breakStart);
    const breakEnd = toClockMinutes(config.breakEnd);
    const blocked = new Set(config.blockedSlotsByDate[dateIso] || []);
    const slots: string[] = [];
    const step = Math.max(config.slotDurationMins + config.gapMins, 5);

    for (let pointer = shiftStart; pointer + config.slotDurationMins <= shiftEnd; pointer += step) {
        const pointerEnd = pointer + config.slotDurationMins;
        const hitsBreak = breakEnd > breakStart && pointer < breakEnd && pointerEnd > breakStart;
        if (hitsBreak) continue;
        const slotLabel = toClockLabel(pointer);
        if (blocked.has(slotLabel)) continue;
        slots.push(slotLabel);
    }

    return slots;
};


const slotStyle: Record<string, { bg: string; border: string; text: string; label: string }> = {
    available: { bg: 'bg-green-50', border: 'border-green-200', text: 'text-green-700', label: 'Available' },
    booked: { bg: 'bg-blue-50', border: 'border-blue-200', text: 'text-blue-700', label: 'Booked' },
    scheduled: { bg: 'bg-blue-50', border: 'border-blue-200', text: 'text-blue-700', label: 'Scheduled' },
    confirmed: { bg: 'bg-indigo-50', border: 'border-indigo-200', text: 'text-indigo-700', label: 'Confirmed' },
    'checked-in': { bg: 'bg-cyan-50', border: 'border-cyan-200', text: 'text-cyan-700', label: 'Checked In' },
    waiting: { bg: 'bg-amber-50', border: 'border-amber-200', text: 'text-amber-700', label: 'Waiting' },
    completed: { bg: 'bg-gray-50', border: 'border-gray-200', text: 'text-gray-500', label: 'Completed' },
    cancelled: { bg: 'bg-red-50', border: 'border-red-200', text: 'text-red-600', label: 'Cancelled' },
    'in-progress': { bg: 'bg-amber-50', border: 'border-amber-200', text: 'text-amber-700', label: 'In Progress' },
    'no-show': { bg: 'bg-rose-50', border: 'border-rose-200', text: 'text-rose-700', label: 'No Show' },
    rescheduled: { bg: 'bg-violet-50', border: 'border-violet-200', text: 'text-violet-700', label: 'Rescheduled' },
};

const appointmentTypes = ['Prenatal Checkup', 'Post-natal Checkup', 'Consultation', 'Follow-up', 'Vaccination', 'Immunization', 'Ultrasound Review', 'Routine Checkup', 'Emergency'];

// Removed legacy static past-appointments list

type ApptTab = 'dashboard' | 'today' | 'past' | 'live-queue';

export default function AppointmentsPage() {
    const { state, dispatch } = useDataStore();
    const navigate = useNavigate();
    const { create: canCreate } = usePermissions('appointments');
    const [appointmentsAnalytics, setAppointmentsAnalytics] = useState<null | { generatedAt: string; totals: Record<string, number>; }>(null);
    const appointmentsPanelHeight = '826px';
    const doctorScopedRoles = ['Doctor', 'Senior Doctor', 'Junior Doctor', 'Senior Consultant', 'Chief Medical Officer'];
    const isDoctor = doctorScopedRoles.includes(state.currentUser?.role || '');
    const toIsoDate = (date: Date) => date.toISOString().split('T')[0];
    const [scheduleDate, setScheduleDate] = useState(toIsoDate(new Date()));
    const [slotConfigs, setSlotConfigs] = useState<Record<string, DoctorSlotConfig>>({});

    const isClinicalDoctorRole = (roleRaw: string) => {
        const role = String(roleRaw || '').toLowerCase();
        return (
            role.includes('doctor') ||
            role.includes('surgeon') ||
            role.includes('consultant') ||
            role.includes('physician') ||
            role.includes('medical officer')
        );
    };

    const baseDoctorRoster = useMemo(() => {
        const dynamicSchedules: DoctorSchedule[] = state.staff
            .filter((s: any) => isClinicalDoctorRole(s.role))
            .map((d: any) => ({
                id: d.id,
                name: d.name,
                specialization: d.department || 'General',
                slots: [],
            }));

        if (dynamicSchedules.length === 0) {
            return [{
                id: 'unassigned-doctor',
                name: 'No Doctors Found',
                specialization: 'System',
                slots: [],
            }];
        }

        return dynamicSchedules;
    }, [state.staff]);

    useEffect(() => {
        setSlotConfigs((prev) => {
            const next = { ...prev };
            let changed = false;
            for (const doctor of baseDoctorRoster) {
                if (!next[doctor.id]) {
                    next[doctor.id] = {
                        doctorId: doctor.id,
                        ...DEFAULT_SLOT_CONFIG,
                    };
                    changed = true;
                }
            }
            return changed ? next : prev;
        });
    }, [baseDoctorRoster]);

    useEffect(() => {
        let cancelled = false;

        const loadAnalytics = async () => {
            try {
                const summary = await getAppointmentsAnalytics();
                if (!cancelled) {
                    setAppointmentsAnalytics(summary);
                }
            } catch {
                if (!cancelled) {
                    setAppointmentsAnalytics(null);
                }
            }
        };

        void loadAnalytics();
        return () => {
            cancelled = true;
        };
    }, [state.appointments.length, state.staff.length]);

    // If Doctor, find their schedule by matching name; otherwise show all
    const visibleSchedules = useMemo(() => {
        let baseSchedules = baseDoctorRoster;

        if (isDoctor && state.currentUser) {
            const mySchedule = baseSchedules.find(d => d.name.toLowerCase().includes(state.currentUser!.name.split(' ').slice(-1)[0].toLowerCase()));
            baseSchedules = mySchedule ? [mySchedule] : baseSchedules.slice(0, 1); // fallback to first if no match
        }

        // Sync slots with state.appointments for real-time updates
        // FILTER: Remove completed appointments from Today's view
        return baseSchedules.map(doctor => ({
            ...doctor,
            slots: (() => {
                const config = slotConfigs[doctor.id] || { doctorId: doctor.id, ...DEFAULT_SLOT_CONFIG };
                const generatedTimes = generateSlotsForDate(config, scheduleDate);
                const appointmentsForDay = state.appointments.filter((a) => a.doctor === doctor.name && a.date === scheduleDate && a.status !== 'completed');
                const timeline = Array.from(new Set([...generatedTimes, ...appointmentsForDay.map((a) => a.time)])).sort((a, b) => toSortableMinutes(a) - toSortableMinutes(b));
                return timeline.map((timeLabel) => {
                    const slot: TimeSlot = { date: scheduleDate, time: timeLabel, patient: null, type: '', status: 'available' };
                    const match = appointmentsForDay.find((a) => a.time === timeLabel);
                    if (!match) return slot;
                    return {
                        ...slot,
                        id: match.id,
                        uhid: match.uhid,
                        date: match.date,
                        patient: match.patient,
                        status: match.status as TimeSlot['status'],
                        type: match.type,
                    };
                });
            })().map(slot => {
                const match = state.appointments.find(a =>
                    (slot.id && a.id === slot.id) ||
                    (a.doctor === doctor.name && a.time === slot.time && a.date === scheduleDate)
                );
                if (match) {
                    const uiStatus: TimeSlot['status'] = match.status as TimeSlot['status'];
                    return { ...slot, id: match.id, date: match.date, patient: match.patient, status: uiStatus, type: match.type, uhid: match.uhid };
                }
                return slot;
            }).filter(s => s.status !== 'completed')
        }));
    }, [baseDoctorRoster, isDoctor, scheduleDate, slotConfigs, state.currentUser, state.appointments]);

    // Combined Past Appointments (completed from store)
    const combinedPastAppointments = useMemo(() => {
        const completedFromStore = state.appointments
            .filter((a: any) => ['completed', 'cancelled', 'no-show'].includes(normalizeAppointmentStatus(String(a.status || ''))))
            .map((a: any) => ({
                id: a.id,
                uhid: a.uhid,
                date: a.date,
                patient: a.patient,
                doctor: a.doctor,
                type: a.type,
                status: normalizeAppointmentStatus(String(a.status || '')),
                notes: a.statusReason || 'Consultation record completed.'
            }));
        return completedFromStore;
    }, [state.appointments]);

    const [activeTab, setActiveTab] = useState<ApptTab>('today');
    const [calendarMonthOffset, setCalendarMonthOffset] = useState(0);
    const [selectedCalendarDate, setSelectedCalendarDate] = useState(() => toIsoDate(new Date()));
    const [viewMode, setViewMode] = useState<'list' | 'calendar'>('list');
    
    const [doctorSearch, setDoctorSearch] = useState('');
    const [doctorPage, setDoctorPage] = useState(1);
    const [slotPage, setSlotPage] = useState(1);
    const DOCTORS_PER_PAGE = 10;
    const SLOTS_PER_PAGE = 10;

    const filteredDoctors = useMemo(() => {
        return visibleSchedules.filter(d =>
            d.name.toLowerCase().includes(doctorSearch.toLowerCase()) ||
            d.specialization.toLowerCase().includes(doctorSearch.toLowerCase())
        );
    }, [visibleSchedules, doctorSearch]);

    const paginatedDoctors = useMemo(() => {
        return filteredDoctors.slice((doctorPage - 1) * DOCTORS_PER_PAGE, doctorPage * DOCTORS_PER_PAGE);
    }, [filteredDoctors, doctorPage]);

    const [selectedDoctor, setSelectedDoctor] = useState<string>(visibleSchedules[0]?.id || '');

    useEffect(() => {
        if (!selectedDoctor && visibleSchedules[0]?.id) {
            setSelectedDoctor(visibleSchedules[0].id);
            return;
        }
        if (selectedDoctor && !visibleSchedules.some((entry) => entry.id === selectedDoctor)) {
            setSelectedDoctor(visibleSchedules[0]?.id || '');
        }
    }, [selectedDoctor, visibleSchedules]);

    useEffect(() => {
        setDoctorPage(1);
    }, [doctorSearch]);

    useEffect(() => {
        setSlotPage(1);
    }, [selectedDoctor]);

    const [showBooking, setShowBooking] = useState(false);
    const [showSlotManager, setShowSlotManager] = useState(false);
    const [bookingSlot, setBookingSlot] = useState<TimeSlot | null>(null);
    const [bookingDate, setBookingDate] = useState(new Date().toISOString().split('T')[0]);
    const [bookingTime, setBookingTime] = useState('09:00 AM');
    const [bookingUHID, setBookingUHID] = useState('');
    const [bookingPatientName, setBookingPatientName] = useState('');
    const [bookingAppointmentType, setBookingAppointmentType] = useState('Consultation');
    const [bookingPhone, setBookingPhone] = useState('');
    const [bookingEmail, setBookingEmail] = useState('');
    const [bookingNotes, setBookingNotes] = useState('');
    const [slotManagerDoctorId, setSlotManagerDoctorId] = useState('');
    const [slotManagerDate, setSlotManagerDate] = useState(scheduleDate);
    const [slotShiftStart, setSlotShiftStart] = useState(DEFAULT_SLOT_CONFIG.shiftStart);
    const [slotShiftEnd, setSlotShiftEnd] = useState(DEFAULT_SLOT_CONFIG.shiftEnd);
    const [slotDurationMins, setSlotDurationMins] = useState(DEFAULT_SLOT_CONFIG.slotDurationMins);
    const [slotGapMins, setSlotGapMins] = useState(DEFAULT_SLOT_CONFIG.gapMins);
    const [slotBreakStart, setSlotBreakStart] = useState(DEFAULT_SLOT_CONFIG.breakStart);
    const [slotBreakEnd, setSlotBreakEnd] = useState(DEFAULT_SLOT_CONFIG.breakEnd);
    const [slotWeeklyOffDays, setSlotWeeklyOffDays] = useState<number[]>(DEFAULT_SLOT_CONFIG.weeklyOffDays);
    const [slotHolidayInput, setSlotHolidayInput] = useState(scheduleDate);
    const [slotBlockedTimes, setSlotBlockedTimes] = useState<string[]>([]);
    const [currentTime, setCurrentTime] = useState(new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }));
    const [callingId, setCallingId] = useState<string | null>(null);
    const [historyPage, setHistoryPage] = useState(1);
    const PAST_PER_PAGE = 10;

    useEffect(() => {
        const timer = setInterval(() => {
            setCurrentTime(new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }));
        }, 30000);
        return () => clearInterval(timer);
    }, []);

    const scheduleDateObj = useMemo(() => {
        const base = new Date(`${scheduleDate}T00:00:00`);
        return Number.isNaN(base.getTime()) ? new Date() : base;
    }, [scheduleDate]);

    const scheduleHeaderLabel = useMemo(() => {
        const isToday = toIsoDate(new Date()) === scheduleDate;
        const dayLabel = scheduleDateObj.toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric', weekday: 'long' });
        return isToday ? `Today — ${dayLabel}` : dayLabel;
    }, [scheduleDate, scheduleDateObj]);

    const weekLabel = useMemo(() => {
        const day = scheduleDateObj.getDay();
        const diffToMonday = day === 0 ? -6 : 1 - day;
        const weekStart = new Date(scheduleDateObj);
        weekStart.setDate(scheduleDateObj.getDate() + diffToMonday);
        const weekEnd = new Date(weekStart);
        weekEnd.setDate(weekStart.getDate() + 6);
        const left = weekStart.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
        const right = weekEnd.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
        return `Week of ${left} – ${right}`;
    }, [scheduleDateObj]);

    const shiftScheduleDate = (days: number) => {
        const next = new Date(scheduleDateObj);
        next.setDate(next.getDate() + days);
        setScheduleDate(toIsoDate(next));
    };

    const { addToast } = useToast();
    const workflowRules = state.hospitalConfig.workflowRules || {
        autoAssignDoctor: false,
        autoAssignNurse: false,
        triageSlaMinutes: 15,
        surgeryEscalationMinutes: 30,
        billingEscalationMinutes: 60
    };

    const doctor = visibleSchedules.find(d => d.id === selectedDoctor) || visibleSchedules[0];
    const allSlots = visibleSchedules.flatMap(d => d.slots);
    const getAppointmentCountForDoctor = (doctorName: string, date: string) =>
        state.appointments.filter((a: any) =>
            a.doctor === doctorName &&
            a.date === date &&
            !['cancelled', 'completed', 'no-show'].includes(a.status)
        ).length;
    const resolveAutoDoctorId = (date: string, time: string) => {
        const doctors = visibleSchedules.filter(d => d.name && d.name !== 'No Doctors Found');
        if (doctors.length === 0) return '';
        const withRequestedSlot = doctors
            .filter(d => getBookableTimes(d.id, date).includes(time))
            .sort((a, b) => getAppointmentCountForDoctor(a.name, date) - getAppointmentCountForDoctor(b.name, date));
        if (withRequestedSlot.length > 0) return withRequestedSlot[0].id;
        return doctors
            .slice()
            .sort((a, b) => getAppointmentCountForDoctor(a.name, date) - getAppointmentCountForDoctor(b.name, date))[0]?.id || '';
    };
    const resolveAutoNurseId = (date: string) => {
        const nurses = state.staff.filter((s: any) =>
            String(s.role || '').toLowerCase().includes('nurse') &&
            s.status !== 'off-duty'
        );
        if (nurses.length === 0) return '';
        const ranked = nurses.slice().sort((a: any, b: any) => {
            const aCount = state.appointments.filter((appt: any) => appt.date === date && appt.assignedNurseId === a.id && !['cancelled', 'completed', 'no-show'].includes(appt.status)).length;
            const bCount = state.appointments.filter((appt: any) => appt.date === date && appt.assignedNurseId === b.id && !['cancelled', 'completed', 'no-show'].includes(appt.status)).length;
            return aCount - bCount;
        });
        return ranked[0]?.id || '';
    };

    const normalizeUHIDLookup = (value: string) => value.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');

    const resolvePatientByUHIDInput = (value: string) => {
        const lookup = normalizeUHIDLookup(value);
        if (!lookup) return null;
        return state.patients.find((patient) => normalizeUHIDLookup(patient.uhid) === lookup)
            || state.patients.find((patient) => normalizeUHIDLookup(patient.uhid).endsWith(lookup))
            || null;
    };

    const fillBookingFromPatient = (patient: typeof state.patients[number]) => {
        const latestAppointment = state.appointments
            .filter((appointment: any) => appointment.uhid === patient.uhid || appointment.patientId === patient.id)
            .sort((a: any, b: any) => {
                const aTime = new Date(`${a.date || ''} ${a.time || ''}`).getTime();
                const bTime = new Date(`${b.date || ''} ${b.time || ''}`).getTime();
                return (Number.isFinite(bTime) ? bTime : 0) - (Number.isFinite(aTime) ? aTime : 0);
            })[0];
        setBookingUHID(patient.uhid);
        setBookingPatientName(patient.name);
        setBookingPhone(patient.phone || latestAppointment?.patientPhone || '');
        setBookingEmail(patient.email || latestAppointment?.patientEmail || '');
        if (latestAppointment?.type) setBookingAppointmentType(latestAppointment.type);
    };

    const handleBookingUHIDInput = (value: string) => {
        const upperVal = value.toUpperCase();
        const patient = resolvePatientByUHIDInput(upperVal);
        if (patient) {
            fillBookingFromPatient(patient);
            return;
        }
        setBookingUHID(upperVal);
    };

    const refreshGeneratedUhid = async (target: 'booking' | 'fast-lane') => {
        try {
            const nextUhid = await getNextGeneratedId('uhid');
            if (target === 'booking') {
                setBookingUHID(nextUhid);
                return;
            }
            setFastLaneUHID(nextUhid);
        } catch (error) {
            addToast(error instanceof Error ? error.message : 'Unable to generate UHID.', 'error');
        }
    };

    useEffect(() => {
        let active = true;
        (async () => {
            try {
                const nextUhid = await getNextGeneratedId('uhid');
                if (!active) return;
                setBookingUHID((current) => current || nextUhid);
                setFastLaneUHID((current) => current || nextUhid);
            } catch {
                // Keep manual entry available even if preview generation is unavailable.
            }
        })();
        return () => {
            active = false;
        };
    }, []);

    const resetBookingForm = () => {
        setShowBooking(false);
        setBookingSlot(null);
        void refreshGeneratedUhid('booking');
        setBookingPatientName('');
        setBookingTime('');
        setBookingAppointmentType('Consultation');
        setBookingPhone('');
        setBookingEmail('');
        setBookingNotes('');
    };

    const handleConfirmBooking = async () => {
        const normalizedUHID = bookingUHID.trim().toUpperCase();
        const normalizedPatientName = bookingPatientName.trim();
        const fallbackDoctorId = workflowRules.autoAssignDoctor ? resolveAutoDoctorId(bookingDate, bookingSlot?.time || bookingTime) : '';
        const effectiveDoctorId = selectedDoctor || fallbackDoctorId;
        const selectedDoctorRecord = visibleSchedules.find((d) => d.id === effectiveDoctorId);
        const targetDoctorName = selectedDoctorRecord?.name || doctor?.name;
        const targetTime = bookingSlot?.time || bookingTime;
        const normalizedPhone = bookingPhone.trim();
        const normalizedEmail = bookingEmail.trim();
        const isPhoneValid = !normalizedPhone || /^[\d\s+\-()]{7,15}$/.test(normalizedPhone);
        const isEmailValid = !normalizedEmail || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail);

        if (!bookingDate || !targetTime) {
            addToast('Appointment date and time are required.', 'error');
            return;
        }
        if (!normalizedUHID || !normalizedPatientName) {
            addToast('Patient name and UHID are required.', 'error');
            return;
        }
        if (!effectiveDoctorId || !targetDoctorName) {
            addToast(workflowRules.autoAssignDoctor ? 'No doctor available for auto assignment. Please select a doctor.' : 'Please select a doctor before confirming booking.', 'error');
            return;
        }
        if (!bookingSlot && !bookingTimeOptions.includes(targetTime)) {
            addToast('Selected slot is unavailable. Please pick a valid slot.', 'error');
            return;
        }
        if (!isPhoneValid) {
            addToast('Enter a valid phone number.', 'error');
            return;
        }
        if (!isEmailValid) {
            addToast('Enter a valid email address.', 'error');
            return;
        }

        const hasConflict = state.appointments.some((appt: any) =>
            appt.doctor === targetDoctorName &&
            appt.date === bookingDate &&
            appt.time === targetTime &&
            !['cancelled', 'completed', 'no-show'].includes(appt.status)
        );
        if (hasConflict) {
            addToast('This slot is already booked. Please choose another time.', 'error');
            return;
        }

        const existingPatient = resolvePatientByUHIDInput(normalizedUHID);
        const effectiveUHID = existingPatient?.uhid || normalizedUHID;
        let patientId = existingPatient?.id;
        let journeyId = existingPatient?.journeyId;
        try {
        if (!existingPatient) {
            const newPatientId = `P-${Date.now()}`;
            const newJourneyId = genJourneyId(effectiveUHID, state.hospitalConfig?.hospitalCode || 'SR');
            patientId = newPatientId;
            journeyId = newJourneyId;
            const savedPatient = await createPatient({
                id: newPatientId,
                uhid: effectiveUHID,
                journeyId: newJourneyId,
                name: normalizedPatientName,
                age: 0,
                gender: 'F',
                phone: normalizedPhone,
                email: normalizedEmail || undefined,
                bloodGroup: 'O+',
                ward: '',
                bed: '',
                admitDate: '',
                doctor: targetDoctorName,
                diagnosis: 'New Consultation',
                status: 'outpatient',
                vitals: { bp: '120/80', pulse: '78', temp: '98.4', spo2: '98%' }
            });
            skipNextBackendStateSync();
            dispatch({
                type: 'ADD_PATIENT',
                payload: savedPatient
            });
        } else {
            const migratedJourneyId = journeyId || genJourneyId(effectiveUHID, state.hospitalConfig?.hospitalCode || 'SR');
            journeyId = migratedJourneyId;
            const savedPatient = await updatePatientRequest(existingPatient.id, {
                ...existingPatient,
                journeyId: migratedJourneyId,
                phone: normalizedPhone || existingPatient.phone,
                email: normalizedEmail || existingPatient.email,
            });
            skipNextBackendStateSync();
            dispatch({
                type: 'UPDATE_PATIENT',
                payload: savedPatient
            });
        }

        const newAppt = {
            id: `APT-${Date.now()}`,
            patientId,
            journeyId,
            uhid: effectiveUHID,
            date: bookingDate,
            time: targetTime,
            patient: normalizedPatientName,
            doctorStaffId: effectiveDoctorId || undefined,
            doctor: targetDoctorName,
            type: bookingAppointmentType,
            patientPhone: normalizedPhone || undefined,
            patientEmail: normalizedEmail || undefined,
            notes: bookingNotes.trim() || undefined,
            status: 'scheduled' as const,
            assignedNurseId: workflowRules.autoAssignNurse ? resolveAutoNurseId(bookingDate) || undefined : undefined
        };

        const savedAppointment = await createAppointment(newAppt);
        skipNextBackendStateSync();
        dispatch({ type: 'ADD_APPOINTMENT', payload: savedAppointment });
        addToast('Appointment booked successfully', 'success');
        if (workflowRules.autoAssignDoctor && fallbackDoctorId && !selectedDoctor) {
            const autoDoctorName = visibleSchedules.find((d) => d.id === fallbackDoctorId)?.name;
            if (autoDoctorName) {
                addToast(`Doctor auto-assigned: ${autoDoctorName}`, 'info');
            }
        }
        resetBookingForm();
        } catch (error) {
            addToast(error instanceof Error ? error.message : 'Unable to book appointment.', 'error');
        }
    };

    const getDoctorSlotConfig = (doctorId: string) => {
        return slotConfigs[doctorId] || { doctorId, ...DEFAULT_SLOT_CONFIG };
    };

    useEffect(() => {
        if (!slotManagerDoctorId && doctor?.id) {
            setSlotManagerDoctorId(doctor.id);
        }
    }, [doctor?.id, slotManagerDoctorId]);

    useEffect(() => {
        setSlotManagerDate(scheduleDate);
    }, [scheduleDate]);

    useEffect(() => {
        if (!slotManagerDoctorId) return;
        const config = getDoctorSlotConfig(slotManagerDoctorId);
        setSlotShiftStart(config.shiftStart);
        setSlotShiftEnd(config.shiftEnd);
        setSlotDurationMins(config.slotDurationMins);
        setSlotGapMins(config.gapMins);
        setSlotBreakStart(config.breakStart);
        setSlotBreakEnd(config.breakEnd);
        setSlotWeeklyOffDays(config.weeklyOffDays);
    }, [slotConfigs, slotManagerDoctorId]);

    useEffect(() => {
        if (!slotManagerDoctorId) return;
        const config = getDoctorSlotConfig(slotManagerDoctorId);
        setSlotBlockedTimes(config.blockedSlotsByDate[slotManagerDate] || []);
    }, [slotConfigs, slotManagerDate, slotManagerDoctorId]);

    const slotManagerDoctorConfig = slotManagerDoctorId ? getDoctorSlotConfig(slotManagerDoctorId) : null;
    const slotManagerPreviewTimes = useMemo(() => {
        if (!slotManagerDoctorId) return [] as string[];
        const previewConfig: DoctorSlotConfig = {
            doctorId: slotManagerDoctorId,
            shiftStart: slotShiftStart,
            shiftEnd: slotShiftEnd,
            slotDurationMins: slotDurationMins,
            gapMins: slotGapMins,
            breakStart: slotBreakStart,
            breakEnd: slotBreakEnd,
            weeklyOffDays: slotWeeklyOffDays,
            holidayDates: slotManagerDoctorConfig?.holidayDates || [],
            blockedSlotsByDate: {
                ...(slotManagerDoctorConfig?.blockedSlotsByDate || {}),
                [slotManagerDate]: slotBlockedTimes,
            },
        };
        return generateSlotsForDate(previewConfig, slotManagerDate);
    }, [slotBlockedTimes, slotBreakEnd, slotBreakStart, slotDurationMins, slotGapMins, slotManagerDate, slotManagerDoctorConfig, slotManagerDoctorId, slotShiftEnd, slotShiftStart, slotWeeklyOffDays]);

    const slotManagerCandidateTimes = useMemo(() => {
        if (!slotManagerDoctorId) return [] as string[];
        const previewConfig: DoctorSlotConfig = {
            doctorId: slotManagerDoctorId,
            shiftStart: slotShiftStart,
            shiftEnd: slotShiftEnd,
            slotDurationMins: slotDurationMins,
            gapMins: slotGapMins,
            breakStart: slotBreakStart,
            breakEnd: slotBreakEnd,
            weeklyOffDays: slotWeeklyOffDays,
            holidayDates: slotManagerDoctorConfig?.holidayDates || [],
            blockedSlotsByDate: {
                ...(slotManagerDoctorConfig?.blockedSlotsByDate || {}),
                [slotManagerDate]: [],
            },
        };
        return generateSlotsForDate(previewConfig, slotManagerDate);
    }, [slotBreakEnd, slotBreakStart, slotDurationMins, slotGapMins, slotManagerDate, slotManagerDoctorConfig, slotManagerDoctorId, slotShiftEnd, slotShiftStart, slotWeeklyOffDays]);

    const getBookableTimes = (doctorId: string, dateIso: string) => {
        const targetDoctor = visibleSchedules.find((entry) => entry.id === doctorId);
        if (!targetDoctor) return [] as string[];
        const config = getDoctorSlotConfig(doctorId);
        const configured = generateSlotsForDate(config, dateIso);
        const occupied = state.appointments
            .filter((a) => a.doctor === targetDoctor.name && a.date === dateIso && !['completed', 'cancelled', 'no-show'].includes(a.status))
            .map((a) => a.time);
        return configured.filter((time) => !occupied.includes(time));
    };

    const openBookingModal = (slot: TimeSlot | null, dateIso?: string) => {
        const nextDate = dateIso || slot?.date || scheduleDate;
        const nextDoctorId = selectedDoctor || visibleSchedules[0]?.id || '';
        const availableTimes = getBookableTimes(nextDoctorId, nextDate);
        const preferredTime = slot?.time || availableTimes[0] || '09:00 AM';
        setBookingDate(nextDate);
        setBookingSlot(slot);
        setBookingTime(preferredTime);
        setBookingAppointmentType('Consultation');
        setBookingPhone('');
        setBookingEmail('');
        setBookingNotes('');
        setShowBooking(true);
    };

    const openSlotManager = () => {
        const managerDoctorId = selectedDoctor || visibleSchedules[0]?.id || '';
        if (!managerDoctorId) {
            addToast('No doctor selected to manage slots.', 'error');
            return;
        }
        const config = getDoctorSlotConfig(managerDoctorId);
        setSlotManagerDoctorId(managerDoctorId);
        setSlotManagerDate(scheduleDate);
        setSlotHolidayInput(scheduleDate);
        setSlotShiftStart(config.shiftStart);
        setSlotShiftEnd(config.shiftEnd);
        setSlotDurationMins(config.slotDurationMins);
        setSlotGapMins(config.gapMins);
        setSlotBreakStart(config.breakStart);
        setSlotBreakEnd(config.breakEnd);
        setSlotWeeklyOffDays(config.weeklyOffDays);
        setSlotBlockedTimes(config.blockedSlotsByDate[scheduleDate] || []);
        setShowSlotManager(true);
    };

    const toggleWeeklyOff = (dayIndex: number) => {
        setSlotWeeklyOffDays((prev) => prev.includes(dayIndex) ? prev.filter((d) => d !== dayIndex) : [...prev, dayIndex]);
    };

    const toggleBlockedTime = (slotTime: string) => {
        setSlotBlockedTimes((prev) => prev.includes(slotTime) ? prev.filter((t) => t !== slotTime) : [...prev, slotTime]);
    };

    const saveSlotManagerChanges = () => {
        if (!slotManagerDoctorId) return;
        if (toClockMinutes(slotShiftEnd) <= toClockMinutes(slotShiftStart)) {
            addToast('Shift end must be later than shift start.', 'error');
            return;
        }

        setSlotConfigs((prev) => {
            const existing = prev[slotManagerDoctorId] || { doctorId: slotManagerDoctorId, ...DEFAULT_SLOT_CONFIG };
            return {
                ...prev,
                [slotManagerDoctorId]: {
                    ...existing,
                    shiftStart: slotShiftStart,
                    shiftEnd: slotShiftEnd,
                    slotDurationMins: slotDurationMins,
                    gapMins: slotGapMins,
                    breakStart: slotBreakStart,
                    breakEnd: slotBreakEnd,
                    weeklyOffDays: [...slotWeeklyOffDays].sort((a, b) => a - b),
                    blockedSlotsByDate: {
                        ...existing.blockedSlotsByDate,
                        [slotManagerDate]: [...slotBlockedTimes].sort((a, b) => toSortableMinutes(a) - toSortableMinutes(b)),
                    },
                },
            };
        });
        addToast('Doctor slots updated successfully.', 'success');
        setShowSlotManager(false);
    };

    const resetSlotManagerDefaults = () => {
        setSlotShiftStart(DEFAULT_SLOT_CONFIG.shiftStart);
        setSlotShiftEnd(DEFAULT_SLOT_CONFIG.shiftEnd);
        setSlotDurationMins(DEFAULT_SLOT_CONFIG.slotDurationMins);
        setSlotGapMins(DEFAULT_SLOT_CONFIG.gapMins);
        setSlotBreakStart(DEFAULT_SLOT_CONFIG.breakStart);
        setSlotBreakEnd(DEFAULT_SLOT_CONFIG.breakEnd);
        setSlotWeeklyOffDays(DEFAULT_SLOT_CONFIG.weeklyOffDays);
        setSlotBlockedTimes([]);
    };

    const addHolidayForDoctor = () => {
        if (!slotManagerDoctorId || !slotHolidayInput) return;
        setSlotConfigs((prev) => {
            const existing = prev[slotManagerDoctorId] || { doctorId: slotManagerDoctorId, ...DEFAULT_SLOT_CONFIG };
            if (existing.holidayDates.includes(slotHolidayInput)) return prev;
            return {
                ...prev,
                [slotManagerDoctorId]: {
                    ...existing,
                    holidayDates: [...existing.holidayDates, slotHolidayInput].sort(),
                },
            };
        });
        addToast('Holiday added to doctor calendar.', 'success');
    };

    const removeHolidayForDoctor = (dateIso: string) => {
        if (!slotManagerDoctorId) return;
        setSlotConfigs((prev) => {
            const existing = prev[slotManagerDoctorId] || { doctorId: slotManagerDoctorId, ...DEFAULT_SLOT_CONFIG };
            return {
                ...prev,
                [slotManagerDoctorId]: {
                    ...existing,
                    holidayDates: existing.holidayDates.filter((value) => value !== dateIso),
                },
            };
        });
    };

    const doctorOptions = useMemo(
        () => visibleSchedules.map((d) => ({ id: d.id, name: d.name })).filter((d) => d.name && d.name !== 'No Doctors Found'),
        [visibleSchedules]
    );
    const nurseOptions = useMemo(
        () => state.staff.filter((s: any) => s.role?.toLowerCase().includes('nurse')).map((n: any) => ({ id: n.id, name: n.name })),
        [state.staff]
    );
    const [fastLaneUHID, setFastLaneUHID] = useState('');
    const [fastLanePatient, setFastLanePatient] = useState('');
    const [fastLanePhone, setFastLanePhone] = useState('');
    const [fastLaneEmail, setFastLaneEmail] = useState('');
    const [fastLaneDoctorId, setFastLaneDoctorId] = useState('');
    const [fastLaneTime, setFastLaneTime] = useState('09:00 AM');
    const [fastLaneDate, setFastLaneDate] = useState(scheduleDate);
    const [fastLaneVisitType, setFastLaneVisitType] = useState('Consultation');
    const [fastLaneNurseId, setFastLaneNurseId] = useState('');

    useEffect(() => {
        setFastLaneDate(scheduleDate);
    }, [scheduleDate]);

    useEffect(() => {
        if (!fastLaneDoctorId && doctorOptions.length > 0) {
            setFastLaneDoctorId(doctorOptions[0].id);
        }
    }, [doctorOptions, fastLaneDoctorId]);

    useEffect(() => {
        if (!fastLaneNurseId && nurseOptions.length > 0) {
            setFastLaneNurseId(nurseOptions[0].id);
        }
    }, [nurseOptions, fastLaneNurseId]);

    const bookingTimeOptions = useMemo(() => {
        const targetDoctorId = selectedDoctor || doctorOptions[0]?.id || '';
        if (!targetDoctorId || !bookingDate) return [] as string[];
        return getBookableTimes(targetDoctorId, bookingDate);
    }, [bookingDate, doctorOptions, selectedDoctor, state.appointments, visibleSchedules, slotConfigs]);

    useEffect(() => {
        if (bookingSlot?.time) {
            setBookingTime(bookingSlot.time);
            return;
        }
        if (bookingTimeOptions.length === 0) return;
        if (!bookingTime || !bookingTimeOptions.includes(bookingTime)) {
            setBookingTime(bookingTimeOptions[0]);
        }
    }, [bookingSlot, bookingTime, bookingTimeOptions]);

    const fastLaneTimeOptions = useMemo(() => {
        if (!fastLaneDoctorId || !fastLaneDate) return [] as string[];
        return getBookableTimes(fastLaneDoctorId, fastLaneDate);
    }, [fastLaneDate, fastLaneDoctorId, state.appointments, visibleSchedules, slotConfigs]);

    useEffect(() => {
        if (fastLaneTimeOptions.length === 0) {
            setFastLaneTime('');
            return;
        }
        if (!fastLaneTimeOptions.includes(fastLaneTime)) {
            setFastLaneTime(fastLaneTimeOptions[0]);
        }
    }, [fastLaneTime, fastLaneTimeOptions]);

    const resetFastLane = () => {
        void refreshGeneratedUhid('fast-lane');
        setFastLanePatient('');
        setFastLanePhone('');
        setFastLaneEmail('');
        setFastLaneDoctorId(doctorOptions[0]?.id || '');
        setFastLaneTime('');
        setFastLaneDate(scheduleDate);
        setFastLaneVisitType('Consultation');
        setFastLaneNurseId(nurseOptions[0]?.id || '');
    };

    const handleFastLaneBook = async () => {
        const fallbackDoctorId = workflowRules.autoAssignDoctor ? resolveAutoDoctorId(fastLaneDate, fastLaneTime) : '';
        const effectiveDoctorId = fastLaneDoctorId || fallbackDoctorId;
        if (!fastLaneUHID || !fastLanePatient || !effectiveDoctorId || !fastLaneDate || !fastLaneTime) {
            addToast(workflowRules.autoAssignDoctor ? 'UHID, patient, date and time are required. Doctor will auto-assign when available.' : 'UHID, patient, doctor, and date are required for quick booking.', 'error');
            return;
        }

        const doctorForBooking = doctorOptions.find((d) => d.id === effectiveDoctorId);
        if (!doctorForBooking) {
            addToast(workflowRules.autoAssignDoctor ? 'No valid doctor available for auto assignment.' : 'Please choose a valid doctor before booking.', 'error');
            return;
        }

        if (!fastLaneTimeOptions.includes(fastLaneTime)) {
            addToast('Selected slot is unavailable. Please refresh slot timing.', 'error');
            return;
        }

        const existingPatient = state.patients.find((p) => p.uhid === fastLaneUHID);
        let patientId = existingPatient?.id;
        let journeyId = existingPatient?.journeyId;
        try {
        if (!existingPatient) {
            const newPatientId = `P-${Date.now()}`;
            const newJourneyId = genJourneyId(fastLaneUHID, state.hospitalConfig?.hospitalCode || 'SR');
            patientId = newPatientId;
            journeyId = newJourneyId;
            const savedPatient = await createPatient({
                id: newPatientId,
                uhid: fastLaneUHID,
                journeyId: newJourneyId,
                name: fastLanePatient,
                age: 0,
                gender: 'F',
                phone: fastLanePhone || '',
                email: fastLaneEmail || '',
                bloodGroup: 'O+',
                ward: '',
                bed: '',
                admitDate: '',
                doctor: doctorForBooking.name,
                diagnosis: `New ${fastLaneVisitType}`,
                status: 'outpatient',
                vitals: { bp: '120/80', pulse: '78', temp: '98.4', spo2: '98%' }
            });
            skipNextBackendStateSync();
            dispatch({
                type: 'ADD_PATIENT',
                payload: savedPatient
            });
        } else if (!journeyId) {
            const migratedJourneyId = genJourneyId(fastLaneUHID, state.hospitalConfig?.hospitalCode || 'SR');
            journeyId = migratedJourneyId;
            const savedPatient = await updatePatientRequest(existingPatient.id, { ...existingPatient, journeyId: migratedJourneyId });
            skipNextBackendStateSync();
            dispatch({
                type: 'UPDATE_PATIENT',
                payload: savedPatient
            });
        }

        const savedAppointment = await createAppointment({
            id: `APT-${Date.now()}`,
            patientId,
            journeyId,
            uhid: fastLaneUHID,
            date: fastLaneDate,
            time: fastLaneTime,
            patient: fastLanePatient,
            doctorStaffId: doctorForBooking.id,
            doctor: doctorForBooking.name,
            type: fastLaneVisitType,
            patientPhone: fastLanePhone.trim() || undefined,
            status: 'scheduled',
            assignedNurseId: (fastLaneNurseId || (workflowRules.autoAssignNurse ? resolveAutoNurseId(fastLaneDate) : '')) || undefined
        });
        skipNextBackendStateSync();
        dispatch({
            type: 'ADD_APPOINTMENT',
            payload: savedAppointment
        });

        setSelectedDoctor(effectiveDoctorId);
        addToast('Appointment booked from Reception Fast Lane.', 'success');
        resetFastLane();
        } catch (error) {
            addToast(error instanceof Error ? error.message : 'Unable to book fast lane appointment.', 'error');
        }
    };
    const formattedFastLaneDate = useMemo(() => {
        const dateObj = new Date(`${fastLaneDate}T00:00:00`);
        if (Number.isNaN(dateObj.getTime())) return 'Select date';
        return dateObj.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
    }, [fastLaneDate]);

    const appointmentsBannerVisual = <OpenSourceBannerVisual variant="appointments" />;

    // Paginate active slots for the selected doctor
    const activeSlots = useMemo(() => {
        return doctor.slots.filter(s => s.status !== 'available');
    }, [doctor.slots]);

    const displaySlots = useMemo(() => {
        return activeSlots.slice((slotPage - 1) * SLOTS_PER_PAGE, slotPage * SLOTS_PER_PAGE);
    }, [activeSlots, slotPage]);

    const weekDates = useMemo(() => {
        const day = scheduleDateObj.getDay();
        const diffToMonday = day === 0 ? -6 : 1 - day;
        const start = new Date(scheduleDateObj);
        start.setDate(scheduleDateObj.getDate() + diffToMonday);
        return Array.from({ length: 7 }).map((_, idx) => {
            const d = new Date(start);
            d.setDate(start.getDate() + idx);
            return d;
        });
    }, [scheduleDateObj]);

    const todayIso = toIsoDate(new Date());
    const getStatus = (appointment: any) => normalizeAppointmentStatus(String(appointment?.status || ''));
    const parseWaitMinutes = (appointment: any) => {
        const statusAt = appointment?.statusUpdatedAt ? new Date(appointment.statusUpdatedAt).getTime() : Number.NaN;
        const appointmentAt = new Date(`${appointment?.date || todayIso} ${appointment?.time || '00:00 AM'}`).getTime();
        const base = Number.isFinite(statusAt) ? statusAt : appointmentAt;
        if (!Number.isFinite(base)) return 0;
        return Math.max(0, Math.round((Date.now() - base) / 60000));
    };
    const todayAppointments = state.appointments.filter((a: any) => a.date === todayIso);
    const todayAppointmentIds = new Set(todayAppointments.map((appointment: any) => appointment.id).filter(Boolean));
    const todayConsultations = state.consultations.filter((consultation: any) => todayAppointmentIds.has(consultation.appointmentId));
    const consultedAppointmentIds = new Set(todayConsultations.map((consultation: any) => consultation.appointmentId));
    const consultationCharges = state.unbilledCharges.filter((charge: any) => {
        if (charge.sourceType !== 'consultation') return false;
        if (charge.appointmentId && todayAppointmentIds.has(charge.appointmentId)) return true;
        if (String(charge.sourceId || '').startsWith('CONSULTATION-FEE-')) {
            return todayAppointmentIds.has(String(charge.sourceId || '').replace('CONSULTATION-FEE-', ''));
        }
        return false;
    });
    const realDoctorSchedules = visibleSchedules.filter((entry) => entry.name !== 'No Doctors Found');
    const totalDoctors = Math.max(1, realDoctorSchedules.length);
    const activeDoctors = appointmentsAnalytics?.totals.activeDoctors ?? realDoctorSchedules.filter((entry) => entry.slots.some((slot) => slot.status !== 'available')).length;
    const availableSlots = appointmentsAnalytics?.totals.availableSlots ?? Math.max(0, allSlots.filter((slot) => slot.status === 'available').length);
    const bookedSlots = Math.max(0, allSlots.length - availableSlots);
    const waitingLocal = todayAppointments.filter((appointment: any) => ['checked-in', 'waiting'].includes(getStatus(appointment)));
    const todayPendingCount = appointmentsAnalytics?.totals.todayPendingCount ?? todayAppointments.filter((appointment: any) => !['completed', 'cancelled', 'no-show'].includes(getStatus(appointment))).length;
    const todayCompletedCount = appointmentsAnalytics?.totals.todayCompletedCount ?? todayAppointments.filter((appointment: any) => getStatus(appointment) === 'completed').length;
    const urgentPriorityCount = appointmentsAnalytics?.totals.urgentPriorityCount ?? todayAppointments.filter((appointment: any) => String(appointment.type || '').toLowerCase().includes('emergency') && getStatus(appointment) !== 'completed').length;
    const scheduledCount = appointmentsAnalytics?.totals.scheduledCount ?? todayAppointments.filter((appointment: any) => getStatus(appointment) === 'scheduled').length;
    const confirmedCount = appointmentsAnalytics?.totals.confirmedCount ?? todayAppointments.filter((appointment: any) => getStatus(appointment) === 'confirmed').length;
    const checkedInCount = appointmentsAnalytics?.totals.checkedInCount ?? todayAppointments.filter((appointment: any) => getStatus(appointment) === 'checked-in').length;
    const waitingCount = appointmentsAnalytics?.totals.waitingCount ?? todayAppointments.filter((appointment: any) => getStatus(appointment) === 'waiting').length;
    const inProgressCount = appointmentsAnalytics?.totals.inProgressCount ?? todayAppointments.filter((appointment: any) => getStatus(appointment) === 'in-progress').length;
    const cancelledCount = appointmentsAnalytics?.totals.cancelledCount ?? todayAppointments.filter((appointment: any) => getStatus(appointment) === 'cancelled').length;
    const noShowCount = appointmentsAnalytics?.totals.noShowCount ?? todayAppointments.filter((appointment: any) => getStatus(appointment) === 'no-show').length;
    const rescheduledCount = appointmentsAnalytics?.totals.rescheduledCount ?? todayAppointments.filter((appointment: any) => getStatus(appointment) === 'rescheduled').length;
    const followupCount = appointmentsAnalytics?.totals.followupCount ?? todayAppointments.filter((appointment: any) => String(appointment.type || '').toLowerCase().includes('follow')).length;
    const queueCount = appointmentsAnalytics?.totals.queueCount ?? (checkedInCount + waitingCount);
    const avgWaitMinutes = appointmentsAnalytics?.totals.avgWaitMinutes ?? (waitingLocal.length ? Math.round(waitingLocal.reduce((sum: number, appointment: any) => sum + parseWaitMinutes(appointment), 0) / waitingLocal.length) : 0);
    const throughputPercent = appointmentsAnalytics?.totals.throughputPercent ?? (todayAppointments.length ? Math.round((todayCompletedCount / todayAppointments.length) * 100) : 0);
    const pulseTrend = appointmentsAnalytics?.totals.pulseTrend ?? (todayAppointments.length ? Math.round(((todayCompletedCount - Math.max(0, queueCount + inProgressCount)) / todayAppointments.length) * 100) : 0);
    const capacityPercent = appointmentsAnalytics?.totals.capacityPercent ?? Math.max(0, Math.min(100, Math.round((todayAppointments.length / Math.max(1, totalDoctors * 12)) * 100)));
    const staffOnDutyTotal = appointmentsAnalytics?.totals.staffOnDutyTotal ?? Math.max(1, state.staff.filter((member: any) => /doctor|nurse|reception|opd/i.test(`${member.role || ''} ${member.department || ''}`)).length);
    const staffOnDutyActive = appointmentsAnalytics?.totals.staffOnDutyActive ?? Math.max(1, activeDoctors);
    const consultationLinkedCount = appointmentsAnalytics?.totals.consultationLinkedCount ?? todayConsultations.length;
    const consultationCompletedCount = appointmentsAnalytics?.totals.consultationCompletedCount ?? todayAppointments.filter((appointment: any) => getStatus(appointment) === 'completed' && consultedAppointmentIds.has(appointment.id)).length;
    const consultationPendingCount = appointmentsAnalytics?.totals.consultationPendingCount ?? Math.max(0, todayPendingCount - consultationCompletedCount);
    const pendingConsultationBillingCount = appointmentsAnalytics?.totals.pendingConsultationBillingCount ?? consultationCharges.filter((charge: any) => charge.status === 'pending').length;
    const settledConsultationBillingCount = appointmentsAnalytics?.totals.settledConsultationBillingCount ?? consultationCharges.filter((charge: any) => charge.status === 'settled').length;
    const completedWithoutConsultationCount = appointmentsAnalytics?.totals.completedWithoutConsultationCount ?? todayAppointments.filter((appointment: any) => getStatus(appointment) === 'completed' && !consultedAppointmentIds.has(appointment.id)).length;
    const criticalPendingCount = appointmentsAnalytics?.totals.criticalPendingCount ?? urgentPriorityCount;
    const nextEtaHours = appointmentsAnalytics?.totals.nextEtaHours ?? Math.max(0.2, Number((((queueCount * 15) / Math.max(1, activeDoctors || totalDoctors)) / 60).toFixed(1)));
    const visitsTodayCount = appointmentsAnalytics?.totals.visitsTodayCount ?? todayAppointments.length;
    const workloadPercent = appointmentsAnalytics?.totals.workloadPercent ?? capacityPercent;
    const appointmentsTarget = Math.max(20, totalDoctors * 12);

    const updateQueueStatus = async (appointmentId: string, status: 'checked-in' | 'waiting' | 'in-progress' | 'no-show' | 'completed' | 'rescheduled') => {
        const target = state.appointments.find((a: any) => a.id === appointmentId);
        if (!target) return;
        const currentStatus = getStatus(target);
        if (!canTransitionAppointmentStatus(currentStatus, status)) {
            addToast(`Invalid step: ${currentStatus} -> ${status}.`, 'error');
            return;
        }

        if (status === 'in-progress') {
            const conflictingInProgress = state.appointments.filter((a: any) =>
                a.id !== appointmentId &&
                a.date === target.date &&
                a.doctor === target.doctor &&
                getStatus(a) === 'in-progress'
            );
            try {
                for (const active of conflictingInProgress) {
                    const waitingAppointment = await updateAppointmentRequest(active.id, {
                        ...active,
                        status: 'waiting',
                        statusReason: 'Returned to waiting: another patient moved in session.',
                        statusUpdatedAt: new Date().toISOString(),
                    });
                    skipNextBackendStateSync();
                    dispatch({
                        type: 'UPDATE_APPOINTMENT',
                        payload: waitingAppointment
                    });
                }
            } catch (error) {
                addToast(error instanceof Error ? error.message : 'Unable to update queue state.', 'error');
                return;
            }
        }
        try {
            const savedAppointment = await updateAppointmentRequest(target.id, {
                ...target,
                status,
                statusUpdatedAt: new Date().toISOString(),
                statusReason: status === 'no-show' ? (target.statusReason || 'Did not arrive on time') : target.statusReason,
            });
            skipNextBackendStateSync();
            dispatch({
                type: 'UPDATE_APPOINTMENT',
                payload: savedAppointment
            });
        } catch (error) {
            addToast(error instanceof Error ? error.message : 'Unable to update appointment.', 'error');
            return;
        }
        const statusCopy: Record<string, string> = {
            'checked-in': 'checked in',
            waiting: 'moved to waiting queue',
            'in-progress': 'called to consultation',
            'no-show': 'marked as no-show',
            completed: 'completed',
            rescheduled: 'rescheduled',
        };
        if (status === 'in-progress') {
            setCallingId(appointmentId);
            setTimeout(() => setCallingId((prev) => (prev === appointmentId ? null : prev)), 1200);
        }
        addToast(`${target.patient} ${statusCopy[status]}.`, 'success');
    };

    const getAppointmentPatientUhid = (appointmentId: string) => {
        const appointment = state.appointments.find((a: any) => a.id === appointmentId);
        if (!appointment) return null;
        const matchedPatient = state.patients.find((patient: any) =>
            (appointment.uhid && patient.uhid === appointment.uhid) ||
            (appointment.patientId && patient.id === appointment.patientId) ||
            (appointment.patient && patient.name === appointment.patient)
        );
        return appointment.uhid || matchedPatient?.uhid || null;
    };

    const openPatientWorkspaceFromAppointment = (appointmentId: string, tab: PatientWorkspaceTab) => {
        const uhid = getAppointmentPatientUhid(appointmentId);
        const workspacePath = getPatientWorkspacePath(uhid || undefined, tab);
        if (!workspacePath) {
            addToast('Patient ID not available for this appointment.', 'error');
            return;
        }
        navigate(workspacePath);
    };

    const openConsultationWorkspaceFromAppointment = (appointmentId: string) => {
        openPatientWorkspaceFromAppointment(appointmentId, 'assessments');
    };

    const openPatientProfileFromAppointment = (appointmentId: string) => {
        const uhid = getAppointmentPatientUhid(appointmentId);
        if (!uhid) {
            addToast('Patient ID not available for this appointment.', 'error');
            return;
        }
        navigate(`/patients/${encodeURIComponent(uhid)}`);
    };

    const openLastRxFromAppointment = (appointmentId: string) => {
        openPatientWorkspaceFromAppointment(appointmentId, 'medications');
    };

    const triggerPatientCall = (appointmentId: string) => {
        const appointment = state.appointments.find((a: any) => a.id === appointmentId);
        if (!appointment) return;

        const assignedNurse = state.staff.find((s: any) => s.id === appointment.assignedNurseId);
        const fallbackNurse = state.staff.find((s: any) =>
            (s.role === 'Nurse' || s.role === 'Head Nurse') && s.status === 'on-duty'
        );
        const targetNurse = assignedNurse || fallbackNurse;
        const nurseName = targetNurse?.name || 'front desk';

        dispatch({
            type: 'ADD_TASK', payload: {
                id: `TASK-CALL-${appointment.id}-${Date.now()}`,
                staffId: targetNurse?.id || state.currentUser?.id || 'SYSTEM',
                assignedBy: state.currentUser?.id || 'SYSTEM',
                createdAt: new Date().toISOString(),
                title: `Call Patient: ${appointment.patient}`,
                description: `Please call ${appointment.patient} (${appointment.uhid || 'Unknown UHID'}) for Dr. ${appointment.doctor}. [APPT:${appointment.id}]`,
                date: scheduleDate,
                startTime: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false }),
                endTime: '',
                type: 'Task',
                actionType: 'Patient Call',
                status: 'Pending',
                priority: 'High',
                visibility: 'Individual'
            }
        });

        addToast(`Call task sent to ${nurseName} for ${appointment.patient}.`, 'success');
    };

    const doctorLiveQueueItems = useMemo(() => {
        const nowDate = new Date();
        const currentMinutes = nowDate.getHours() * 60 + nowDate.getMinutes();

        return state.appointments
            .filter((a: any) => {
                if (a.date !== scheduleDate) return false;
                if (a.doctor !== doctor?.name) return false;
                const normalized = getStatus(a);
                return isQueueEligibleStatus(normalized);
            })
            .map((a: any) => {
                const normalized = getStatus(a);
                const appointmentMinutes = toSortableMinutes(a.time || '00:00 AM');
                const waitMins = Math.max(0, currentMinutes - appointmentMinutes);
                const lateBy = normalized !== 'in-progress' && normalized !== 'no-show' && waitMins > 10 ? waitMins : 0;
                const priority = getQueuePriority(normalized);

                return {
                    ...a,
                    normalized,
                    waitMins,
                    lateBy,
                    priority,
                };
            })
            .sort((a, b) => {
                if (a.priority !== b.priority) return a.priority - b.priority;
                if (a.lateBy !== b.lateBy) return b.lateBy - a.lateBy;
                return toSortableMinutes(a.time || '00:00 AM') - toSortableMinutes(b.time || '00:00 AM');
            });
    }, [state.appointments, scheduleDate, doctor?.name]);
    const nowServingPatient = doctorLiveQueueItems.find((item: any) => item.normalized === 'in-progress') || null;

    const now = new Date();
    const monthStart = new Date(now.getFullYear(), now.getMonth() + calendarMonthOffset, 1);
    const calendarHeaderLabel = monthStart.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
    const firstWeekday = monthStart.getDay();
    const monthGridStart = new Date(monthStart);
    monthGridStart.setDate(1 - firstWeekday);
    const monthGrid = Array.from({ length: 42 }, (_, idx) => {
        const d = new Date(monthGridStart);
        d.setDate(monthGridStart.getDate() + idx);
        const dateKey = toIsoDate(d);
        return { day: d.getDate(), dateKey, inCurrentMonth: d.getMonth() === monthStart.getMonth() };
    });
    const buildAppointmentEventsForDate = (dateKey: string) => state.appointments
        .filter((a: any) => a.date === dateKey)
        .map((a: any) => ({
            id: a.id,
            title: `${a.patient} - ${a.type}`,
            kind: getStatus(a) === 'completed' ? 'report' : (String(a.type || '').toLowerCase().includes('follow') ? 'followup' : 'appointment'),
            status: getStatus(a),
            time: a.time || '09:00 AM',
        }));
    const selectedDateEvents = buildAppointmentEventsForDate(selectedCalendarDate);
    const selectedDateLabel = (() => {
        const parsed = new Date(selectedCalendarDate);
        if (!Number.isFinite(parsed.getTime())) return selectedCalendarDate;
        return parsed.toLocaleDateString('en-US', { day: '2-digit', month: 'short', year: 'numeric' });
    })();
    const appointmentIndicator = selectedDateEvents.filter(e => e.kind === 'appointment').length;
    const followupIndicator = selectedDateEvents.filter(e => e.kind === 'followup').length;
    const maintenanceIndicator = selectedDateEvents.filter(e => e.kind === 'report').length;
    const eventDotKindsForDate = (dateKey: string) => {
        const events = buildAppointmentEventsForDate(dateKey);
        return {
            appointment: events.some(e => e.kind === 'appointment'),
            followup: events.some(e => e.kind === 'followup'),
            complete: events.some(e => e.kind === 'report'),
        };
    };
    return (
        <>
            <DashboardPageWrapper>

            <BillingBrandWrapper
                    joinWithContent
                    visual={appointmentsBannerVisual}
                    showGlow={false}
                    containerClassName="shadow-none"
                    visualClassName="h-[340px] md:h-[420px] lg:h-[500px] py-0 px-0 overflow-hidden"
                >
                    <section className="bg-gradient-to-r from-white via-slate-50 to-emerald-50/60 rounded-t-none rounded-b-xl border border-slate-200/60 border-t-0 overflow-hidden p-4 md:p-5">
                    <div className="space-y-5">
                        <div className="flex flex-col gap-4 md:flex-row md:items-start md:justify-between">
                            <div>
                                <p className="text-[12px] font-black tracking-[0.45em] text-blue-700 uppercase">Reception Fast Lane</p>
                                <h2 className="mt-1 text-2xl font-black text-slate-800 tracking-tight">Quick Booking</h2>
                            </div>
                            <button
                                onClick={() => {
                                    openBookingModal(null, scheduleDate);
                                }}
                                className="inline-flex h-10 items-center justify-center gap-2 rounded-2xl border border-[#9ED6F8] bg-[#F4FAFF] px-5 text-sm font-semibold text-[#0C66A1] transition hover:bg-white"
                            >
                                <span className="material-icons-outlined text-[28px]">open_in_new</span>
                                Advanced Form
                            </button>
                        </div>

                        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-12 mt-3">
                            <div className="xl:col-span-3">
                                <label className="mb-2 block text-xs font-black tracking-widest text-slate-500 uppercase">UHID</label>
                                <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-3">
                                    <input
                                        value={fastLaneUHID}
                                        onChange={(e) => setFastLaneUHID(e.target.value.toUpperCase())}
                                        className="h-12 w-full min-w-0 rounded-2xl border border-[#D5DEE8] bg-[#F5F8FC] px-4 text-lg font-semibold text-slate-700 outline-none focus:border-blue-300"
                                        placeholder="SR-24-000001"
                                    />
                                    <button
                                        onClick={() => void refreshGeneratedUhid('fast-lane')}
                                        className="h-12 shrink-0 rounded-2xl border border-[#D5DEE8] bg-white px-4 text-lg font-semibold text-slate-600 transition hover:bg-slate-50"
                                    >
                                        New
                                    </button>
                                </div>
                            </div>
                            <div className="xl:col-span-3">
                                <label className="mb-2 block text-xs font-black tracking-widest text-slate-500 uppercase">Patient</label>
                                <input
                                    value={fastLanePatient}
                                    onChange={(e) => setFastLanePatient(e.target.value)}
                                    className="h-12 w-full rounded-2xl border border-[#D5DEE8] bg-[#F5F8FC] px-4 text-lg font-semibold text-slate-700 outline-none focus:border-blue-300"
                                    placeholder="Full name"
                                />
                            </div>
                            <div className="xl:col-span-3">
                                <label className="mb-2 block text-xs font-black tracking-widest text-slate-500 uppercase">Phone</label>
                                <div className="relative">
                                    <span className="material-icons-outlined pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-slate-500 text-base">phone</span>
                                    <input
                                        value={fastLanePhone}
                                        onChange={(e) => setFastLanePhone(e.target.value)}
                                        className="h-12 w-full rounded-2xl border border-[#D5DEE8] bg-[#F5F8FC] pl-11 pr-4 text-lg font-semibold text-slate-700 outline-none focus:border-blue-300"
                                        placeholder="Mobile number"
                                    />
                                </div>
                            </div>
                            <div className="xl:col-span-3">
                                <label className="mb-2 block text-xs font-black tracking-widest text-slate-500 uppercase">Email</label>
                                <div className="relative">
                                    <span className="material-icons-outlined pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-slate-500 text-base">mail</span>
                                    <input
                                        value={fastLaneEmail}
                                        onChange={(e) => setFastLaneEmail(e.target.value)}
                                        className="h-12 w-full rounded-2xl border border-[#D5DEE8] bg-[#F5F8FC] pl-11 pr-4 text-lg font-semibold text-slate-700 outline-none focus:border-blue-300"
                                        placeholder="email@domain.com"
                                    />
                                </div>
                            </div>

                            <div className="xl:col-span-12 grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-5 mt-2">
                                <div>
                                    <label className="mb-2 block text-xs font-black tracking-widest text-slate-500 uppercase">Doctor</label>
                                    <FormSelect
                                        className="h-12 rounded-2xl border-[#D5DEE8] bg-[#F5F8FC] px-4 text-lg font-semibold"
                                        value={fastLaneDoctorId}
                                        onChange={(e) => setFastLaneDoctorId(e.target.value)}
                                        options={doctorOptions.map((d) => ({ value: d.id, label: d.name }))}
                                    />
                                </div>
                                <div>
                                    <label className="mb-2 block text-xs font-black tracking-widest text-slate-500 uppercase">Time</label>
                                    <div className="relative">
                                        <span className="material-icons-outlined pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-500 text-base">schedule</span>
                                        <FormSelect
                                            value={fastLaneTime}
                                            onChange={(e) => setFastLaneTime(e.target.value)}
                                            className="h-12 rounded-2xl border-[#D5DEE8] bg-[#F5F8FC] pl-10 text-lg font-semibold"
                                            options={[
                                                ...(fastLaneTimeOptions.length === 0 ? [{ value: '', label: 'No open slots' }] : []),
                                                ...fastLaneTimeOptions.map((slotTime) => ({ value: slotTime, label: slotTime })),
                                            ]}
                                        />
                                    </div>
                                </div>
                                <div>
                                    <label className="mb-2 block text-xs font-black tracking-widest text-slate-500 uppercase">Date</label>
                                    <FormInput
                                        type="date"
                                        value={fastLaneDate}
                                        onChange={(e) => setFastLaneDate(e.target.value)}
                                        className="h-12 rounded-2xl border-[#D5DEE8] bg-[#F5F8FC] text-lg font-semibold"
                                        aria-label={`Date ${formattedFastLaneDate}`}
                                    />
                                </div>
                                <div>
                                    <label className="mb-2 block text-xs font-black tracking-widest text-slate-500 uppercase">Visit Type</label>
                                    <FormSelect
                                        className="h-12 rounded-2xl border-[#D5DEE8] bg-[#F5F8FC] px-4 text-lg font-semibold"
                                        value={fastLaneVisitType}
                                        onChange={(e) => setFastLaneVisitType(e.target.value)}
                                        options={appointmentTypes.map((visitType) => ({ value: visitType, label: visitType }))}
                                    />
                                </div>
                                <div>
                                    <label className="mb-2 block text-xs font-black tracking-widest text-slate-500 uppercase">Nurse</label>
                                    <FormSelect
                                        className="h-12 rounded-2xl border-[#D5DEE8] bg-[#F5F8FC] px-4 text-lg font-semibold"
                                        value={fastLaneNurseId}
                                        onChange={(e) => setFastLaneNurseId(e.target.value)}
                                        options={[
                                            { value: '', label: 'Unassigned' },
                                            ...nurseOptions.map((n) => ({ value: n.id, label: n.name })),
                                        ]}
                                    />
                                </div>
                            </div>
                        </div>

                        <div className="mt-6 flex md:justify-end">
                            <div className="flex gap-3 md:gap-4 md:ml-auto">
                                <button
                                    onClick={resetFastLane}
                                    className="ui-btn ui-btn-secondary h-10 px-6"
                                >
                                    Clear
                                </button>
                                <button
                                    onClick={handleFastLaneBook}
                                    disabled={fastLaneTimeOptions.length === 0}
                                    className="ui-btn ui-btn-accent h-10 px-6 disabled:cursor-not-allowed disabled:bg-[#9CCCB8]"
                                >
                                    <span className="material-icons-outlined text-base">bolt</span>
                                    Quick Book
                                </button>
                            </div>
                        </div>
                    </div>
                    </section>
            </BillingBrandWrapper>

                <section className="mt-4 bg-surface-light rounded-xl shadow-sm border border-border-light overflow-hidden">
                    {/* Tabs and Actions */}
                    <div className="px-3 py-2 border-b border-border-light">
                        <div className="ui-segmented-control w-fit">
                            {([
                { key: 'dashboard' as ApptTab, label: 'Insights', icon: 'dashboard' },
                                { key: 'today' as ApptTab, label: 'Upcoming Appointments', icon: 'today' },
                                { key: 'live-queue' as ApptTab, label: 'Live Queue', icon: 'hail' },
                                { key: 'past' as ApptTab, label: 'Recent Appointments', icon: 'history' },
                            ]).map(t => (
                                <button key={t.key} onClick={() => setActiveTab(t.key)}
                                    data-active={activeTab === t.key}
                                    className="ui-segmented-button">
                                    <span className="material-icons-outlined text-[18px]">{t.icon}</span>{t.label}
                                </button>
                            ))}
                        </div>
                    </div>

                {activeTab === 'dashboard' && (
                    <div className="p-[var(--vanta-header-margin,10px)]">
                        <div className="grid grid-cols-1 xl:grid-cols-12 gap-[var(--vanta-header-margin,10px)] items-stretch">
                        <article className="xl:col-span-6 rounded-xl border border-slate-200 bg-white p-4 shadow-[0_12px_30px_-28px_rgba(15,23,42,0.65)] h-[332px] flex flex-col">
                            <div className="flex items-start justify-between gap-4">
                                <div>
                                    <div className="flex items-end gap-3">
                                        <h2 className="text-4xl font-black leading-none text-slate-900">{visitsTodayCount}</h2>
                                        <p className="text-sm font-bold uppercase tracking-wide text-slate-500 pb-1">Appointments Today</p>
                                    </div>
                                    <div className="mt-2 flex flex-wrap items-center gap-1.5">
                                        <span className="rounded-full bg-blue-50 px-3 py-1 text-xs font-black uppercase tracking-wide text-blue-700">OPD Bookings</span>
                                        <span className={`rounded-full px-3 py-1 text-xs font-black ${pulseTrend >= 0 ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-700'}`}>{pulseTrend >= 0 ? '+' : ''}{pulseTrend}%</span>
                                    </div>
                                </div>
                                <div className="h-10 w-10 rounded-xl bg-slate-100 flex items-center justify-center text-blue-600"><span className="material-icons-outlined">monitor_heart</span></div>
                            </div>
                            <div className="mt-2 grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm border-y border-slate-100 py-2">
                                <div className="space-y-1.5">
                                    <div className="flex items-center justify-between"><span className="text-slate-600">Pending Visit Flow</span><strong className="text-slate-900 text-xl">{todayPendingCount}</strong></div>
                                    <div className="flex items-center justify-between"><span className="text-slate-600">Completed</span><strong className="text-slate-900 text-xl">{todayCompletedCount}</strong></div>
                                </div>
                                <div className="space-y-1.5">
                                    <div className="flex items-center justify-between"><span className="text-slate-600">Urgent Priority</span><strong className="text-red-600 text-xl">{urgentPriorityCount}</strong></div>
                                    <div className="flex items-center justify-between"><span className="text-slate-600">Follow-up Visits</span><strong className="text-slate-900 text-xl">{followupCount}</strong></div>
                                </div>
                            </div>
                            <div className="mt-1.5 grid grid-cols-2 lg:grid-cols-4 gap-1.5">
                                <div className="rounded-lg border border-slate-100 bg-slate-50 px-3 py-1.5 min-h-[66px] flex flex-col justify-between"><p className="text-[10px] font-bold uppercase tracking-wide text-slate-500">Scheduled</p><p className="text-base font-black text-slate-800">{scheduledCount}</p></div>
                                <div className="rounded-lg border border-slate-100 bg-slate-50 px-3 py-1.5 min-h-[66px] flex flex-col justify-between"><p className="text-[10px] font-bold uppercase tracking-wide text-slate-500">Confirmed</p><p className="text-base font-black text-slate-800">{confirmedCount}</p></div>
                                <div className="rounded-lg border border-slate-100 bg-slate-50 px-3 py-1.5 min-h-[66px] flex flex-col justify-between"><p className="text-[10px] font-bold uppercase tracking-wide text-slate-500">Cancelled</p><p className="text-base font-black text-slate-800">{cancelledCount}</p></div>
                                <div className="rounded-lg border border-slate-100 bg-slate-50 px-3 py-1.5 min-h-[66px] flex flex-col justify-between"><p className="text-[10px] font-bold uppercase tracking-wide text-slate-500">No Show</p><p className="text-base font-black text-slate-800">{noShowCount}</p></div>
                            </div>
                            <div className="mt-2 pt-2">
                                <div className="h-4 rounded-full bg-slate-100 overflow-hidden border border-slate-200"><div className="h-full bg-gradient-to-r from-emerald-400 via-blue-500 to-emerald-400" style={{ width: `${Math.min(100, Math.max(8, throughputPercent))}%` }} /></div>
                                <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs">
                                    <p className="font-bold text-slate-700 min-w-0 break-words">Visit completion rate {throughputPercent}%</p>
                                    <p className="font-semibold text-slate-500 shrink-0">ETA {nextEtaHours.toFixed(1)}h</p>
                                </div>
                            </div>
                        </article>

                        <article className="xl:col-span-6 rounded-xl border border-slate-200 bg-white p-4 shadow-[0_12px_30px_-28px_rgba(15,23,42,0.65)] h-[332px] flex flex-col">
                            <div className="flex items-start justify-between gap-4">
                                <div>
                                    <div className="flex items-end gap-3">
                                        <h2 className="text-4xl font-black leading-none text-slate-900">{queueCount}</h2>
                                        <p className="text-sm font-bold uppercase tracking-wide text-slate-500 pb-1">Waiting Queue</p>
                                    </div>
                                    <div className="mt-2 flex flex-wrap items-center gap-1.5">
                                        <span className="rounded-full bg-orange-50 px-3 py-1 text-xs font-black uppercase tracking-wide text-orange-600">{avgWaitMinutes}m Avg Wait</span>
                                        <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-black uppercase tracking-wide text-slate-700">{inProgressCount} In Consultation</span>
                                    </div>
                                </div>
                                <div className="h-10 w-10 rounded-xl bg-slate-100 flex items-center justify-center text-rose-500"><span className="material-icons-outlined">assignment_turned_in</span></div>
                            </div>
                            <div className="mt-1.5 space-y-1 text-sm border-y border-slate-100 py-2">
                                <div className="flex items-center justify-between"><span className="text-slate-600">Checked In</span><strong className="text-slate-900 text-2xl leading-none">{checkedInCount}</strong></div>
                                <div className="flex items-center justify-between"><span className="text-slate-600">Waiting</span><strong className="text-slate-900 text-2xl leading-none">{waitingCount}</strong></div>
                                <div className="flex items-center justify-between"><span className="text-slate-600">In Progress</span><strong className="text-slate-900 text-2xl leading-none">{inProgressCount}</strong></div>
                                <div className="flex items-center justify-between"><span className="text-slate-600">Rescheduled</span><strong className="text-slate-900 text-2xl leading-none">{rescheduledCount}</strong></div>
                                <div className="flex items-center justify-between"><span className="text-slate-600">Urgent Still Pending</span><strong className="text-slate-900 text-2xl leading-none">{criticalPendingCount}</strong></div>
                            </div>
                            <div className="mt-2 pt-2">
                                <div className="h-4 rounded-full bg-slate-100 overflow-hidden border border-slate-200"><div className="h-full bg-gradient-to-r from-amber-400 via-orange-500 to-rose-500" style={{ width: `${Math.min(100, Math.max(8, Math.max(queueCount, inProgressCount) ? workloadPercent : 8))}%` }} /></div>
                                <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs">
                                    <p className="font-bold text-slate-700 min-w-0 break-words">{queueCount + inProgressCount} active in OPD flow</p>
                                    <p className="font-semibold text-slate-500 shrink-0">Desk load {workloadPercent}%</p>
                                </div>
                            </div>
                        </article>

                        <div className="xl:col-span-12 grid grid-cols-1 lg:grid-cols-3 gap-[var(--vanta-header-margin,10px)]">
                            <article className="rounded-xl border border-slate-200 bg-white p-4 h-full flex flex-col">
                                <div className="flex items-center justify-between"><h4 className="text-4xl font-black text-slate-900 leading-none">{consultationLinkedCount}</h4><span className="material-icons-outlined text-blue-500">stethoscope</span></div>
                                <p className="mt-1 text-2xl font-black text-slate-800">Consultations</p>
                                <div className="mt-3 inline-flex rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-black uppercase tracking-wide text-emerald-700">{consultationCompletedCount} Notes Saved</div>
                                <div className="mt-3 space-y-2 text-sm flex-1">
                                    <div className="flex items-center justify-between"><span className="text-slate-600">Completed With Notes</span><strong className="text-slate-900 text-xl">{consultationCompletedCount}</strong></div>
                                    <div className="flex items-center justify-between"><span className="text-slate-600">Pending Consultation</span><strong className="text-slate-900 text-xl">{consultationPendingCount}</strong></div>
                                    <div className="flex items-center justify-between"><span className="text-slate-600">Completed Without Note</span><strong className="text-slate-900 text-xl">{completedWithoutConsultationCount}</strong></div>
                                    <div className="flex items-center justify-between"><span className="text-slate-600">Appointments With Consultation</span><strong className="text-slate-900 text-xl">{consultationLinkedCount}</strong></div>
                                </div>
                            </article>
                            <article className="rounded-xl border border-slate-200 bg-white p-4 h-full flex flex-col">
                                <div className="flex items-center justify-between"><h4 className="text-4xl font-black text-slate-900 leading-none">{pendingConsultationBillingCount}</h4><span className="material-icons-outlined text-blue-500">payments</span></div>
                                <p className="mt-1 text-2xl font-black text-slate-800">Billing Follow-through</p>
                                <div className="mt-3 inline-flex rounded-full bg-blue-50 px-2.5 py-0.5 text-[11px] font-black uppercase tracking-wide text-blue-700">{settledConsultationBillingCount} Settled</div>
                                <div className="mt-3 space-y-2 text-sm flex-1">
                                    <div className="flex items-center justify-between"><span className="text-slate-600">Pending Consultation Charges</span><strong className="text-slate-900 text-xl">{pendingConsultationBillingCount}</strong></div>
                                    <div className="flex items-center justify-between"><span className="text-slate-600">Settled Consultation Charges</span><strong className="text-slate-900 text-xl">{settledConsultationBillingCount}</strong></div>
                                    <div className="flex items-center justify-between"><span className="text-slate-600">Completed Visits Awaiting Billing</span><strong className="text-slate-900 text-xl">{Math.max(0, consultationCompletedCount - settledConsultationBillingCount)}</strong></div>
                                    <div className="flex items-center justify-between"><span className="text-slate-600">Charge-linked Visits</span><strong className="text-slate-900 text-xl">{consultationCharges.length}</strong></div>
                                </div>
                            </article>
                            <article className="rounded-xl border border-slate-200 bg-white p-4 h-full flex flex-col">
                                <div className="flex items-center justify-between"><h4 className="text-4xl font-black text-slate-900 leading-none">{capacityPercent}%</h4><span className="material-icons-outlined text-blue-500">event_available</span></div>
                                <p className="mt-1 text-2xl font-black text-slate-800">Doctor Capacity</p>
                                <div className="mt-3 inline-flex rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-black uppercase tracking-wide text-slate-700">{appointmentsTarget} Slot Target</div>
                                <div className="mt-3 space-y-2 text-sm flex-1">
                                    <div className="flex items-center justify-between"><span className="text-slate-600">Doctors Scheduled</span><strong className="text-slate-900 text-xl">{activeDoctors} / {totalDoctors}</strong></div>
                                    <div className="flex items-center justify-between"><span className="text-slate-600">Support Staff On Duty</span><strong className="text-slate-900 text-xl">{staffOnDutyActive} / {staffOnDutyTotal}</strong></div>
                                    <div className="flex items-center justify-between"><span className="text-slate-600">Booked Slots</span><strong className="text-slate-900 text-xl">{bookedSlots}</strong></div>
                                    <div className="flex items-center justify-between"><span className="text-slate-600">Available Slots</span><strong className="text-slate-900 text-xl">{availableSlots}</strong></div>
                                </div>
                            </article>
                        </div>
                        </div>
                    </div>
                )}

                {/* ═══ TAB: Today's Schedule ═══ */}
                {(activeTab === 'today' || activeTab === 'live-queue') && (
                    <div className="p-4 -mx-4 -mb-4">
                        {/* Doctor Tabs + Slot Grid */}
                        <div
                            className={`grid grid-cols-1 ${isDoctor ? '' : 'lg:grid-cols-4'} gap-6 lg:gap-0`}
                            style={{ height: appointmentsPanelHeight }}
                        >
                            {!isDoctor && (
                                <div className="bg-white rounded-none shadow-none border-0 p-4 lg:pr-4 flex flex-col h-full min-h-0">
                                    <div className="flex items-center justify-between mb-3 px-1">
                                        <h3 className="font-bold text-text-main text-sm flex items-center gap-2">
                                            <span className="material-icons-outlined text-primary text-sm">groups</span>
                                            Physicians
                                        </h3>
                                        <span className="text-[10px] bg-gray-100 text-text-muted px-2 py-0.5 rounded-full font-bold">{filteredDoctors.length}</span>
                                    </div>

                                    {/* Doctor Search */}
                                    <div className="relative mb-4 group px-1">
                                        <span className="material-icons-outlined absolute left-3 top-1/2 -translate-y-1/2 text-text-muted text-sm group-focus-within:text-primary transition-colors">search</span>
                                        <input
                                            type="text"
                                            placeholder="Search doctor..."
                                            value={doctorSearch}
                                            onChange={(e) => setDoctorSearch(e.target.value)}
                                            className="w-full pl-9 pr-3 py-2 bg-gray-50 border border-border-light rounded-lg text-xs focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary transition-all"
                                        />
                                    </div>

                                    <div className="space-y-2 flex-1 min-h-0 overflow-x-hidden overflow-y-auto hide-scrollbar">
                                        {paginatedDoctors.map(d => {
                                            const bookedCount = d.slots.filter(s => s.status === 'booked' || s.status === 'in-progress').length;
                                            return (
                                                <button key={d.id} onClick={() => setSelectedDoctor(d.id)}
                                                    className={`w-full text-left p-3 rounded-xl transition-all border ${selectedDoctor === d.id ? 'border-primary bg-primary-light ring-1 ring-primary/30' : 'border-transparent hover:bg-gray-100'}`}>
                                                    <div className="flex items-center gap-3">
                                                        <div className="h-10 w-10 rounded-full bg-white text-primary border border-primary/20 flex items-center justify-center text-xs font-bold shrink-0 shadow-sm">
                                                            {d.name.split(' ').slice(1).map(n => n[0]).join('')}
                                                        </div>
                                                        <div className="min-w-0 flex-1">
                                                            <p className="text-sm font-semibold text-text-main truncate">{d.name}</p>
                                                            <p className="text-[10px] text-text-muted truncate uppercase tracking-wider font-medium">{d.specialization}</p>
                                                            <div className="flex gap-2 mt-1">
                                                                <span className="text-[9px] bg-white border border-blue-100 text-blue-700 px-2 py-0.5 rounded-full font-bold shadow-sm">{bookedCount} Appts</span>
                                                            </div>
                                                        </div>
                                                    </div>
                                                </button>
                                            );
                                        })}
                                        {paginatedDoctors.length === 0 && (
                                            <div className="py-8 text-center">
                                                <p className="text-xs text-text-muted">No doctors found</p>
                                            </div>
                                        )}
                                    </div>

                                    {/* Sidebar Pagination */}
                                    {filteredDoctors.length > DOCTORS_PER_PAGE && (
                                        <div className="mt-4 pt-4 border-t border-border-light">
                                            <Pagination page={doctorPage} total={filteredDoctors.length} perPage={DOCTORS_PER_PAGE} onChange={setDoctorPage} simple />
                                        </div>
                                    )}
                                </div>
                            )}

                            <div className={`${isDoctor ? '' : 'lg:col-span-3 lg:border-l lg:border-border-light lg:pl-4'} bg-white rounded-none shadow-none border-0 flex flex-col h-full min-h-0`}>
                                <div className="h-[64px] shrink-0 px-5 border-b border-border-light flex justify-between items-center">
                                    <div>
                                        <h3 className="font-bold text-text-main text-lg">{doctor.name}</h3>
                                        <p className="text-xs text-text-muted truncate">{doctor.specialization} • {doctor.slots.filter(s => s.status !== 'available').length} patients scheduled</p>
                                    </div>
                                    <div className="flex items-center gap-2">
                                        <button
                                            onClick={openSlotManager}
                                            className="border border-border-light bg-white text-text-main font-semibold py-2 px-4 rounded-lg text-sm hover:bg-gray-50 transition-all flex items-center gap-2"
                                        >
                                            <span className="material-icons-outlined text-lg">tune</span>Manage Slots
                                        </button>
                                    </div>
                                </div>
                                <div className="flex-1 overflow-y-auto custom-scrollbar">
                                    {activeTab === 'live-queue' ? (
                                        <div className="flex flex-col min-h-full bg-slate-50/30">
                                            {/* Waiting Hall Header / Stats */}
                                            <div className="px-6 py-4 flex items-center justify-between border-b border-border-light bg-white/50 backdrop-blur-sm sticky top-0 z-10">
                                                <div className="flex items-center gap-4">
                                                    <div className="ui-icon-shell ui-brand-icon-shell h-10 w-10 rounded-xl flex items-center justify-center">
                                                        <span className="material-icons-outlined">hail</span>
                                                    </div>
                                                    <div>
                                                        <h4 className="text-sm font-black text-text-main uppercase tracking-wider">Waiting Hall</h4>
                                                        <p className="text-[10px] font-bold text-text-muted uppercase">{scheduleDate}</p>
                                                    </div>
                                                </div>
                                                <div className="flex items-center gap-6">
                                                    <div className="text-right">
                                                        <p className="text-[10px] font-black text-text-muted uppercase tracking-widest">Total Scheduled</p>
                                                        <p className="text-lg font-black text-text-main line-height-none">{doctorLiveQueueItems.length}</p>
                                                    </div>
                                                    <div className="h-8 w-px bg-border-light"></div>
                                                    <div className="text-right">
                                                        <p className="text-[10px] font-black text-primary uppercase tracking-widest">Currently Waiting</p>
                                                        <p className="text-lg font-black text-primary line-height-none">
                                                            {doctorLiveQueueItems.filter(i => ['checked-in', 'waiting', 'confirmed'].includes(i.normalized)).length}
                                                        </p>
                                                    </div>
                                                </div>
                                            </div>

                                            <div className="p-6 space-y-8">
                                                {/* Now Serving Section */}
                                                <div className="space-y-4">
                                                    <h5 className="text-[11px] font-black text-amber-600 uppercase tracking-[0.2em] flex items-center gap-2">
                                                        <span className="material-icons text-sm">notification_important</span>
                                                        Now Serving
                                                    </h5>
                                                    <div className="grid grid-cols-1 gap-4">
                                                        {nowServingPatient && (
                                                            <div key={nowServingPatient.id} className="relative overflow-hidden rounded-[24px] border-2 border-primary bg-white p-6 shadow-xl ring-4 ring-primary/5 animate-pulse">
                                                                <div className="absolute top-0 right-0 p-4">
                                                                    <span className="h-3 w-3 rounded-full bg-primary animate-ping"></span>
                                                                </div>
                                                                <div className="flex items-center justify-between">
                                                                    <div className="flex items-center gap-5">
                                                                        <div className="h-16 w-16 rounded-2xl bg-primary text-white flex items-center justify-center text-2xl font-black shadow-lg shadow-primary/20">
                                                                            {nowServingPatient.patient.split(' ').slice(-1)[0][0]}
                                                                        </div>
                                                                        <div>
                                                                            <h3 className="text-2xl font-black text-text-main leading-none">{nowServingPatient.patient}</h3>
                                                                            <p className="text-sm font-bold text-text-muted mt-2 uppercase tracking-wider flex items-center gap-2">
                                                                                <span className="material-icons-outlined text-sm">fingerprint</span>
                                                                                {nowServingPatient.uhid || 'GEN-001'} • {nowServingPatient.type}
                                                                            </p>
                                                                        </div>
                                                                    </div>
                                                                    <div className="flex flex-col items-end gap-3">
                                                                        <span className="px-4 py-1.5 rounded-full bg-primary text-white text-xs font-black uppercase tracking-widest">IN SESSION</span>
                                                                        <button onClick={() => updateQueueStatus(nowServingPatient.id, 'completed')} 
                                                                            className="h-12 px-6 rounded-xl bg-emerald-600 text-white font-black text-sm shadow-lg shadow-emerald-200 hover:scale-[1.02] active:scale-95 transition-all flex items-center gap-2">
                                                                            <span className="material-icons-outlined">check_circle</span>
                                                                            COMPLETE VISIT
                                                                        </button>
                                                                    </div>
                                                                </div>
                                                            </div>
                                                        )}
                                                        {!nowServingPatient && (
                                                            <div className="rounded-[24px] border-2 border-dashed border-border-light p-8 text-center bg-white/50">
                                                                <p className="text-sm font-bold text-text-muted">No patient currently in the consulting room.</p>
                                                                <p className="text-[10px] font-black text-text-muted uppercase mt-1">Please call the next patient from the queue below.</p>
                                                            </div>
                                                        )}
                                                    </div>
                                                </div>

                                                {/* Queue Section */}
                                                <div className="space-y-4">
                                                    <h5 className="text-[11px] font-black text-text-muted uppercase tracking-[0.2em] flex items-center gap-2">
                                                        <span className="material-icons text-sm">groups</span>
                                                        Next in Line
                                                    </h5>
                                                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                                        {doctorLiveQueueItems.filter(i => i.normalized !== 'in-progress').map((item: any, idx: number) => (
                                                            <QueueWorkflowCard
                                                                key={item.id}
                                                                appointmentId={item.id}
                                                                patient={item.patient}
                                                                patientId={item.uhid}
                                                                visitTag={state.appointments.filter((appt: any) => appt.uhid && appt.uhid === item.uhid).length <= 1 ? 'First Visit' : 'Returning'}
                                                                time={item.time}
                                                                type={item.type}
                                                                status={item.normalized}
                                                                waitMins={item.waitMins}
                                                                lateBy={item.lateBy}
                                                                queueIndex={idx + 1}
                                                                isCalling={callingId === item.id}
                                                                onTransition={updateQueueStatus}
                                                                onOpenConsultation={openConsultationWorkspaceFromAppointment}
                                                                onOpenLastRx={openLastRxFromAppointment}
                                                                onOpenPatientProfile={openPatientProfileFromAppointment}
                                                                onCallPatient={triggerPatientCall}
                                                            />
                                                        ))}
                                                        {doctorLiveQueueItems.filter(i => i.normalized !== 'in-progress').length === 0 && (
                                                            <div className="col-span-full py-20 text-center flex flex-col items-center justify-center">
                                                                <div className="w-16 h-16 bg-white rounded-2xl shadow-sm border border-border-light flex items-center justify-center mb-4">
                                                                    <span className="material-icons-outlined text-3xl text-gray-300">queue</span>
                                                                </div>
                                                                <p className="text-text-muted font-bold">The waiting hall is empty.</p>
                                                                <p className="text-[10px] font-black text-text-muted uppercase mt-1">New check-ins will appear here automatically.</p>
                                                            </div>
                                                        )}
                                                    </div>
                                                </div>
                                            </div>

                                            {/* Footer summary */}
                                            <div className="mt-auto px-6 py-4 border-t border-border-light bg-white/80 backdrop-blur-sm">
                                                <div className="flex items-center justify-between">
                                                    <div className="flex items-center gap-4">
                                                        <span className="flex items-center gap-1.5 text-[10px] font-black text-emerald-600 uppercase">
                                                            <span className="h-1.5 w-1.5 rounded-full bg-emerald-500"></span>
                                                            Connected to Live Queue
                                                        </span>
                                                        <span className="h-4 w-px bg-border-light"></span>
                                                        <span className="text-[10px] font-black text-text-muted uppercase">{scheduleDate}</span>
                                                    </div>
                                                    <div className="flex items-center gap-2">
                                                        <span className="text-[10px] font-black text-text-muted uppercase">Queue Capacity:</span>
                                                        <div className="h-1.5 w-32 bg-slate-100 rounded-full overflow-hidden">
                                                            <div className="h-full bg-primary transition-all duration-500" style={{ width: `${capacityPercent}%` }}></div>
                                                        </div>
                                                        <span className="text-[10px] font-black text-text-main">{capacityPercent}%</span>
                                                    </div>
                                                </div>
                                            </div>
                                        </div>
                                    ) : viewMode === 'list' ? (
                                        <div className="flex flex-col min-h-full">
                                            <div className="p-6 grid grid-cols-1 sm:grid-cols-2 gap-4">
                                                {displaySlots.map((slot, i) => {
                                                    const sourceAppointment = state.appointments.find((a: any) =>
                                                        (slot.id && a.id === slot.id) ||
                                                        (a.date === scheduleDate && a.doctor === doctor.name && a.time === slot.time && a.patient === slot.patient)
                                                    );
                                                    const appointmentId = sourceAppointment?.id || slot.id || `slot-${i}`;
                                                    const normalizedStatus = getStatus(sourceAppointment || slot);
                                                    const appointmentMinutes = toSortableMinutes(slot.time || '00:00 AM');
                                                    const current = new Date();
                                                    const currentMinutes = current.getHours() * 60 + current.getMinutes();
                                                    const waitMins = Math.max(0, currentMinutes - appointmentMinutes);
                                                    const lateBy = normalizedStatus !== 'in-progress' && waitMins > 10 ? waitMins : 0;

                                                    return (
                                                        <QueueWorkflowCard
                                                            key={appointmentId}
                                                            appointmentId={appointmentId}
                                                            patient={slot.patient || sourceAppointment?.patient || 'Unknown Patient'}
                                                            patientId={sourceAppointment?.uhid || slot.uhid}
                                                            visitTag={state.appointments.filter((appt: any) => appt.uhid && appt.uhid === (sourceAppointment?.uhid || slot.uhid)).length <= 1 ? 'First Visit' : 'Returning'}
                                                            time={slot.time}
                                                            type={slot.type || sourceAppointment?.type || 'Consultation'}
                                                            status={normalizedStatus}
                                                            waitMins={waitMins}
                                                            lateBy={lateBy}
                                                            queueIndex={i + 1}
                                                            isCalling={callingId === appointmentId}
                                                            onTransition={updateQueueStatus}
                                                            onOpenConsultation={openConsultationWorkspaceFromAppointment}
                                                            onOpenLastRx={openLastRxFromAppointment}
                                                            onOpenPatientProfile={openPatientProfileFromAppointment}
                                                            onCallPatient={triggerPatientCall}
                                                        />
                                                    );
                                                })}

                                                {displaySlots.length === 0 && (
                                                    <div className="col-span-full py-20 text-center flex flex-col items-center justify-center">
                                                        <div className="w-16 h-16 bg-gray-50 rounded-full flex items-center justify-center mb-4">
                                                            <span className="material-icons-outlined text-3xl text-gray-300">event_busy</span>
                                                        </div>
                                                        <p className="text-text-muted font-medium">No appointments scheduled for selected date.</p>
                                                    </div>
                                                )}
                                            </div>

                                            {/* Spacer to push pagination down if there are few slots */}
                                            <div className="flex-1"></div>

                                            {/* Slot Pagination */}
                                            {activeSlots.length > SLOTS_PER_PAGE && (
                                                <div className="px-6 py-4 border-t border-border-light bg-gray-50/30">
                                                    <Pagination page={slotPage} total={activeSlots.length} perPage={SLOTS_PER_PAGE} onChange={setSlotPage} />
                                                </div>
                                            )}
                                        </div>
                                    ) : (
                                        <div className="p-0 overflow-x-auto h-full">
                                            <div className="min-w-[700px] h-full flex flex-col">
                                                <div className="grid grid-cols-7 border-b border-border-light bg-gray-50/50 font-bold text-[10px] text-text-muted uppercase tracking-widest text-center">
                                                    {weekDates.map((dateObj) => {
                                                        const label = dateObj.toLocaleDateString('en-US', { weekday: 'short' });
                                                        const isSelected = toIsoDate(dateObj) === scheduleDate;
                                                        return (
                                                            <div key={toIsoDate(dateObj)} className={`py-3 border-r border-border-light last:border-0 ${isSelected ? 'bg-primary-light/30 text-primary' : ''}`}>{label}</div>
                                                        );
                                                    })}
                                                </div>
                                                <div className="grid grid-cols-7 flex-1 bg-white">
                                                    {weekDates.map((dateObj) => {
                                                        const iso = toIsoDate(dateObj);
                                                        const isSelected = iso === scheduleDate;
                                                        const dayAppointments = state.appointments
                                                            .filter(a => a.doctor === doctor.name && a.date === iso && a.status !== 'completed')
                                                            .sort((a, b) => a.time.localeCompare(b.time));
                                                        return (
                                                            <div key={iso} className={`border-r border-border-light last:border-0 p-3 space-y-3 ${isSelected ? 'bg-[#F4FDF9]/30' : ''}`}>
                                                                <div className="text-[10px] font-bold text-text-muted">{dateObj.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}</div>
                                                                {dayAppointments.map((appt) => {
                                                                    const style = slotStyle[appt.status] || slotStyle.booked;
                                                                    return (
                                                                        <div key={appt.id} className={`p-2 rounded-lg border ${style.bg} ${style.border} text-left group hover:scale-[1.02] transition-transform overflow-hidden min-w-0`}>
                                                                            <p className={`text-[9px] font-bold ${style.text} truncate`}>{appt.time}</p>
                                                                            <p className="text-xs font-bold text-text-main truncate mt-0.5 w-full" title={appt.patient}>{appt.patient}</p>
                                                                            {appt.uhid && <p className="text-[8px] font-mono text-text-muted mt-0.5">{appt.uhid}</p>}
                                                                            <p className="text-[9px] text-text-muted truncate mt-0.5 uppercase tracking-tighter w-full" title={appt.type}>{appt.type}</p>
                                                                        </div>
                                                                    );
                                                                })}
                                                                {canCreate && <button
                                                                onClick={() => {
                                                                        openBookingModal(null, iso);
                                                                    }}
                                                                    className="w-full py-2 border border-dashed border-border-light rounded-lg text-[10px] text-text-muted hover:bg-primary-light hover:text-primary hover:border-primary/50 transition-all flex items-center justify-center gap-1 font-bold">
                                                                    <span className="material-icons-outlined text-[14px]">add</span>Book
                                                                </button>}
                                                            </div>
                                                        );
                                                    })}
                                                </div>
                                            </div>
                                        </div>
                                    )}
                                </div>
                            </div>
                        </div>
                    </div>
                )}

                {/* ═══ TAB: Past Appointments ═══ */}
                {activeTab === 'past' && (() => {
                    const filteredPast = combinedPastAppointments.filter(a => {
                        if (isDoctor && a.doctor !== doctor.name) return false;
                        return true;
                    }).sort((a, b) => {
                        const aScore = new Date(`${a.date}T00:00:00`).getTime();
                        const bScore = new Date(`${b.date}T00:00:00`).getTime();
                        return bScore - aScore;
                    });
                    const pSlice = filteredPast.slice((historyPage - 1) * PAST_PER_PAGE, historyPage * PAST_PER_PAGE);
                    return (
                        <div className="relative z-10 grid grid-cols-1 gap-4 p-4">
                            <div className="bg-white border-0 rounded-none shadow-none overflow-hidden flex flex-col -mx-4 -mb-4">
                                <div className="h-[64px] px-5 border-b border-border-light flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
                                    <h3 className="font-bold text-text-main text-lg flex items-center gap-2">
                                        <span className="material-icons-outlined text-primary">history</span>
                                        Recent Appointments
                                        <span className="text-xs bg-green-50 text-green-700 font-medium px-2.5 py-1 rounded-full ml-2">{filteredPast.length} found</span>
                                    </h3>
                                </div>
                                <div className="overflow-x-auto overflow-y-hidden h-[698px] flex flex-col">
                                    <table className="w-full text-left text-sm table-fixed min-w-[1000px]">
                                        <thead className="bg-gray-50 text-text-muted uppercase text-xs font-semibold tracking-wider h-[48px]">
                                            <tr>
                                                <th className="px-5 py-3 w-[5%]">S.No.</th>
                                                <th className="px-5 py-3 w-[10%]">UHID</th>
                                                <th className="px-5 py-3 w-[12%]">Date</th>
                                                <th className="px-5 py-3 w-[20%]">Patient</th>
                                                <th className="px-5 py-3 w-[15%]">Doctor</th>
                                                <th className="px-5 py-3 w-[15%]">Type</th>
                                                <th className="px-5 py-3 w-[10%] text-center">Status</th>
                                                <th className="px-5 py-3 w-[13%] text-right">Actions</th>
                                            </tr>
                                        </thead>
                                        <tbody className="divide-y divide-border-light">
                                            {pSlice.map((a, idx) => (
                                                <tr key={idx} className="h-[64px] hover:bg-gray-50 transition-colors cursor-pointer text-sm">
                                                    <td className="px-5 py-3 text-text-muted text-xs w-[5%] whitespace-nowrap">{(historyPage - 1) * PAST_PER_PAGE + idx + 1}</td>
                                                    <td className="px-5 py-3 font-bold text-primary w-[10%] whitespace-nowrap">{a.uhid}</td>
                                                    <td className="px-5 py-3 text-text-muted text-xs w-[12%] whitespace-nowrap">{a.date}</td>
                                                    <td className="px-5 py-3 font-bold text-text-main text-sm w-[20%] truncate max-w-0">{a.patient}</td>
                                                    <td className="px-5 py-3 text-text-muted text-xs w-[15%] truncate max-w-0">{a.doctor}</td>
                                                    <td className="px-5 py-3 w-[15%] truncate max-w-0"><span className="px-2.5 py-1 rounded-full text-[10px] font-bold border border-blue-100 bg-blue-50 text-blue-700 uppercase tracking-tight truncate">{a.type}</span></td>
                                                    <td className="px-5 py-3 text-center w-[10%] truncate max-w-0">
                                                        <span className={`px-2.5 py-1 rounded-full text-[10px] font-bold border uppercase tracking-wider ${
                                                            a.status === 'completed'
                                                                ? 'bg-green-50 text-green-700 border-green-200'
                                                                : a.status === 'no-show'
                                                                    ? 'bg-rose-50 text-rose-700 border-rose-200'
                                                                    : 'bg-red-50 text-red-600 border-red-200'
                                                        }`}>
                                                            {a.status === 'completed' ? 'DONE' : a.status === 'no-show' ? 'NO SHOW' : 'CANCELLED'}
                                                        </span>
                                                    </td>
                                                    <td className="px-5 py-3 text-right w-[13%] h-[64px] align-middle overflow-visible">
                                                        <div className="relative inline-block">
                                                            <button
                                                                onClick={(e) => { e.stopPropagation(); }}
                                                                className="text-gray-400 hover:text-gray-700 p-1.5 rounded-lg hover:bg-gray-100 transition-colors peer"
                                                            >
                                                                <span className="material-icons-outlined text-[20px]">more_vert</span>
                                                            </button>
                                                            <div className="hidden peer-focus:block hover:block absolute right-0 top-full mt-1 z-50 bg-white rounded-lg shadow-xl border border-border-light py-1 min-w-[190px]">
                                                                <button
                                                                    onClick={(e) => { e.stopPropagation(); openConsultationWorkspaceFromAppointment(a.id || `PAST-${idx}`); }}
                                                                    className="w-full flex items-center gap-2.5 px-4 py-2 text-[13px] text-gray-700 hover:bg-gray-50 transition-colors"
                                                                >
                                                                    <span className="material-icons-outlined text-[16px] text-gray-400">visibility</span>View Record
                                                                </button>
                                                                <button
                                                                    onClick={(e) => { e.stopPropagation(); }}
                                                                    className="w-full flex items-center gap-2.5 px-4 py-2 text-[13px] text-gray-700 hover:bg-gray-50 transition-colors"
                                                                >
                                                                    <span className="material-icons-outlined text-[16px] text-gray-400">print</span>Print Summary
                                                                </button>
                                                            </div>
                                                        </div>
                                                    </td>
                                                </tr>
                                            ))}
                                            {pSlice.length > 0 && pSlice.length <= 9 && <tr className="flex-1 border-0 border-transparent"></tr>}
                                            {pSlice.length === 0 && (
                                                <tr>
                                                    <td colSpan={8} className="h-[420px] px-6 py-8 text-center align-middle">
                                                        <EmptyState
                                                            variant="table"
                                                            icon="event_busy"
                                                            title="No Records Found"
                                                            description="We couldn't find any appointments for the selected date range."
                                                        />
                                                    </td>
                                                </tr>
                                            )}
                                        </tbody>
                                    </table>
                                </div>
                                <div className="h-[64px] border-t border-border-light flex items-center shrink-0">
                                    <Pagination page={historyPage} total={filteredPast.length} perPage={PAST_PER_PAGE} onChange={setHistoryPage} />
                                </div>
                            </div>
                        </div>
                    );
                })()}
                </section>

            </DashboardPageWrapper>

            <Modal
                open={showSlotManager}
                onClose={() => setShowSlotManager(false)}
                title="Manage Doctor Slots"
                size="lg"
                footer={
                    <>
                        <button
                            onClick={resetSlotManagerDefaults}
                            className="px-5 py-2.5 rounded-lg border border-border-light text-sm font-medium text-text-muted hover:bg-gray-50 transition-colors"
                        >
                            Reset Defaults
                        </button>
                        <button
                            onClick={() => setShowSlotManager(false)}
                            className="px-5 py-2.5 rounded-lg border border-border-light text-sm font-medium text-text-muted hover:bg-gray-50 transition-colors"
                        >
                            Cancel
                        </button>
                        <button
                            onClick={saveSlotManagerChanges}
                            className="px-5 py-2.5 bg-primary text-white rounded-lg text-sm font-semibold hover:bg-primary-dark flex items-center gap-2 transition-colors"
                        >
                            <span className="material-icons-outlined text-lg">check</span>Save Slot Rules
                        </button>
                    </>
                }
            >
                <div className="space-y-6">
                    <FormSection title="Doctor & Date" icon="manage_accounts">
                        <FormRow cols={2}>
                            <FormField label="Doctor" required>
                                <FormSelect
                                    value={slotManagerDoctorId}
                                    onChange={(e) => setSlotManagerDoctorId(e.target.value)}
                                    options={doctorOptions.map((item) => ({ value: item.id, label: item.name }))}
                                    placeholder="Select doctor"
                                />
                            </FormField>
                            <FormField label="Manage Date" required>
                                <FormInput type="date" value={slotManagerDate} onChange={(e) => setSlotManagerDate(e.target.value)} />
                            </FormField>
                        </FormRow>
                    </FormSection>

                    <FormSection title="Timing Rules" icon="schedule">
                        <FormRow cols={2}>
                            <FormField label="Shift Start">
                                <FormInput type="time" value={slotShiftStart} onChange={(e) => setSlotShiftStart(e.target.value)} />
                            </FormField>
                            <FormField label="Shift End">
                                <FormInput type="time" value={slotShiftEnd} onChange={(e) => setSlotShiftEnd(e.target.value)} />
                            </FormField>
                        </FormRow>
                        <FormRow cols={2}>
                            <FormField label="Slot Duration (mins)">
                                <FormInput type="number" value={slotDurationMins} min={5} step={5} onChange={(e) => setSlotDurationMins(Math.max(5, Number(e.target.value) || 30))} />
                            </FormField>
                            <FormField label="Gap Between Slots (mins)">
                                <FormInput type="number" value={slotGapMins} min={0} step={5} onChange={(e) => setSlotGapMins(Math.max(0, Number(e.target.value) || 0))} />
                            </FormField>
                        </FormRow>
                        <FormRow cols={2}>
                            <FormField label="Break Start">
                                <FormInput type="time" value={slotBreakStart} onChange={(e) => setSlotBreakStart(e.target.value)} />
                            </FormField>
                            <FormField label="Break End">
                                <FormInput type="time" value={slotBreakEnd} onChange={(e) => setSlotBreakEnd(e.target.value)} />
                            </FormField>
                        </FormRow>
                    </FormSection>

                    <FormSection title="Weekly Off & Holidays" icon="event_busy">
                        <div className="space-y-4">
                            <div>
                                <p className="text-xs font-semibold text-text-muted mb-2">Weekly Off Days</p>
                                <div className="flex flex-wrap gap-2">
                                    {WEEK_DAYS.map((day) => {
                                        const active = slotWeeklyOffDays.includes(day.index);
                                        return (
                                            <button
                                                key={day.index}
                                                onClick={() => toggleWeeklyOff(day.index)}
                                                className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition ${active ? 'bg-red-50 text-red-700 border-red-200' : 'bg-white text-text-muted border-border-light hover:bg-gray-50'}`}
                                            >
                                                {day.label}
                                            </button>
                                        );
                                    })}
                                </div>
                            </div>
                            <div>
                                <p className="text-xs font-semibold text-text-muted mb-2">Holiday Dates</p>
                                <div className="flex gap-2 mb-2">
                                    <FormInput type="date" value={slotHolidayInput} onChange={(e) => setSlotHolidayInput(e.target.value)} />
                                    <button
                                        onClick={addHolidayForDoctor}
                                        className="px-3 py-2 rounded-lg border border-border-light text-sm font-medium text-text-main hover:bg-gray-50"
                                    >
                                        Add
                                    </button>
                                </div>
                                <div className="flex flex-wrap gap-2">
                                    {(slotManagerDoctorConfig?.holidayDates || []).map((holiday) => (
                                        <button
                                            key={holiday}
                                            onClick={() => removeHolidayForDoctor(holiday)}
                                            className="px-3 py-1.5 rounded-full text-xs font-semibold bg-red-50 text-red-700 border border-red-100"
                                        >
                                            {holiday} x
                                        </button>
                                    ))}
                                    {(slotManagerDoctorConfig?.holidayDates || []).length === 0 && <p className="text-xs text-text-muted">No holidays configured.</p>}
                                </div>
                            </div>
                        </div>
                    </FormSection>

                    <FormSection title="Slot Availability For Selected Date" icon="view_timeline">
                        <p className="text-xs text-text-muted mb-3">Click a slot to mark it unavailable for {slotManagerDate}. Unavailable slots will not show in booking.</p>
                        {slotManagerCandidateTimes.length === 0 ? (
                            <div className="rounded-xl border border-border-light p-4 text-sm text-text-muted">No slots generated for this date. It may be a weekly off day or holiday.</div>
                        ) : (
                            <div className="flex flex-wrap gap-2">
                                {slotManagerCandidateTimes.map((slotTime) => {
                                    const blocked = slotBlockedTimes.includes(slotTime);
                                    return (
                                        <button
                                            key={slotTime}
                                            onClick={() => toggleBlockedTime(slotTime)}
                                            className={`px-3 py-1.5 rounded-lg border text-xs font-semibold transition ${blocked ? 'bg-red-50 text-red-700 border-red-200' : 'bg-emerald-50 text-emerald-700 border-emerald-200'}`}
                                        >
                                            {slotTime}
                                        </button>
                                    );
                                })}
                            </div>
                        )}
                        <p className="text-xs text-text-muted mt-3">Slots available after rules: <span className="font-semibold text-text-main">{slotManagerPreviewTimes.length}</span></p>
                    </FormSection>
                </div>
            </Modal>

            {/* ══ BOOKING MODAL ══ */}
            <Modal open={showBooking} onClose={resetBookingForm}
                title="Book New Appointment" size="lg"
                footer={<><button onClick={resetBookingForm} className="px-5 py-2.5 rounded-lg border border-border-light text-sm font-medium text-text-muted hover:bg-gray-50 transition-colors">Cancel</button><button onClick={handleConfirmBooking} className="px-5 py-2.5 bg-primary text-white rounded-lg text-sm font-semibold hover:bg-primary-dark flex items-center gap-2 transition-colors"><span className="material-icons-outlined text-lg">check</span>Confirm Booking</button></>}>
                <div className="space-y-6">
                    <FormSection title="Patient Identification" icon="badge">
                        <FormRow cols={2}>
                            <FormField label="UHID" required helperText="Enter existing UHID or auto-generate for new patient">
                                <div className="flex gap-2">
                                    <div className="flex-1">
                                        <FormSearchSelect
                                            value={bookingUHID}
                                            onSelectValue={handleBookingUHIDInput}
                                            placeholder="e.g. SR000001"
                                            icon="id_card"
                                            options={state.patients.map(p => ({ value: p.uhid, label: `${p.name} - ${p.uhid}` }))}
                                        />
                                    </div>
                                    <button onClick={() => void refreshGeneratedUhid('booking')} className="px-3 py-2 bg-gray-100 hover:bg-gray-200 rounded text-xs font-bold transition-colors shrink-0 h-[42px] mt-0">Generate</button>
                                </div>
                            </FormField>
                            <FormField label="Full Name" required>
                                <FormInput value={bookingPatientName} onChange={e => setBookingPatientName(e.target.value)} placeholder="Enter patient name" icon="person" />
                            </FormField>
                        </FormRow>
                    </FormSection>

                    <FormSection title="Schedule & Doctor" icon="event">
                        <FormRow cols={3}>
                            <FormField label="Appointment Date" required>
                                <FormInput type="date" value={bookingDate} onChange={e => setBookingDate(e.target.value)} />
                            </FormField>
                            <FormField label="Time" required>
                                <FormSelect
                                    value={bookingTime}
                                    onChange={(e) => setBookingTime(e.target.value)}
                                    disabled={!!bookingSlot}
                                    options={(bookingSlot ? [bookingSlot.time] : bookingTimeOptions).map((time) => ({ value: time, label: time }))}
                                    placeholder={bookingSlot ? bookingSlot.time : 'Select time slot'}
                                />
                            </FormField>
                            <FormField label="Doctor" required>
                                <FormSearchSelect
                                    value={selectedDoctor}
                                    onSelectValue={val => {
                                        setSelectedDoctor(val);
                                    }}
                                    options={visibleSchedules.map(d => ({ value: d.id, label: d.name }))}
                                    placeholder="Search doctor..."
                                    hideArrow={true}
                                />
                            </FormField>
                        </FormRow>
                    </FormSection>

                    <FormSection title="Visit Details" icon="medical_services">
                        <FormRow cols={3}>
                            <FormField label="Appointment Type" required>
                                <FormSelect value={bookingAppointmentType} onChange={(e) => setBookingAppointmentType(e.target.value)} placeholder="Select type..." options={appointmentTypes.map(t => ({ value: t, label: t }))} />
                            </FormField>
                            <FormField label="Phone Number">
                                <FormInput type="tel" value={bookingPhone} onChange={(e) => setBookingPhone(e.target.value)} placeholder="+91 98765 43210" icon="phone" />
                            </FormField>
                            <FormField label="Email Address">
                                <FormInput type="email" value={bookingEmail} onChange={(e) => setBookingEmail(e.target.value)} placeholder="patient@email.com" icon="mail" />
                            </FormField>
                        </FormRow>

                        <div className="mt-4">
                            <FormField label="Notes" helperText="Optional">
                                <FormTextarea rows={2} value={bookingNotes} onChange={(e) => setBookingNotes(e.target.value)} placeholder="Any special instructions or notes..." />
                            </FormField>
                        </div>
                    </FormSection>
                </div>
            </Modal>
        </>
    );
}



