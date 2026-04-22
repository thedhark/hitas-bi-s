import type { Appointment } from '../context/dataStore';

export type AppointmentStatus = Appointment['status'];

export const APPOINTMENT_STATUS_ORDER: AppointmentStatus[] = [
    'scheduled',
    'confirmed',
    'checked-in',
    'waiting',
    'in-progress',
    'completed',
    'cancelled',
    'no-show',
    'rescheduled',
];

export const APPOINTMENT_STATUS_LABELS: Record<AppointmentStatus, string> = {
    scheduled: 'Scheduled',
    confirmed: 'Confirmed',
    'checked-in': 'Checked In',
    waiting: 'Waiting',
    'in-progress': 'In Progress',
    completed: 'Completed',
    cancelled: 'Cancelled',
    'no-show': 'No Show',
    rescheduled: 'Rescheduled',
};

export const APPOINTMENT_STATUS_BADGES: Record<AppointmentStatus, string> = {
    scheduled: 'bg-blue-50 text-blue-700 border-blue-200',
    confirmed: 'bg-indigo-50 text-indigo-700 border-indigo-200',
    'checked-in': 'bg-cyan-50 text-cyan-700 border-cyan-200',
    waiting: 'bg-amber-50 text-amber-700 border-amber-200',
    'in-progress': 'bg-orange-50 text-orange-700 border-orange-200',
    completed: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    cancelled: 'bg-red-50 text-red-700 border-red-200',
    'no-show': 'bg-rose-50 text-rose-700 border-rose-200',
    rescheduled: 'bg-violet-50 text-violet-700 border-violet-200',
};

export function normalizeAppointmentStatus(rawStatus: string): AppointmentStatus {
    const normalized = rawStatus.trim().toLowerCase();
    if (normalized === 'booked') return 'scheduled';
    if (normalized === 'check-in' || normalized === 'checkedin') return 'checked-in';
    if (normalized === 'inprogress') return 'in-progress';
    if (normalized === 'noshow') return 'no-show';
    if (normalized === 'reschedule') return 'rescheduled';

    if (APPOINTMENT_STATUS_ORDER.includes(normalized as AppointmentStatus)) {
        return normalized as AppointmentStatus;
    }

    return 'scheduled';
}
