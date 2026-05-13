import type { AdminUser, Appointment, Patient, StaffMember } from '../context/dataStore';
import { normalizeAppointmentStatus, type AppointmentStatus } from './appointmentStatus';
import { getQueuePriority, isQueueEligibleStatus } from './appointmentWorkflow';

export const normalizeAppointmentTime = (value: string) => {
    if (!value) return '';
    const normalized = value.trim();
    if (/^\d{2}:\d{2}$/.test(normalized)) return normalized;
    const match = normalized.match(/(\d{1,2}):(\d{2})\s*(AM|PM)/i);
    if (!match) return normalized;
    let hours = parseInt(match[1], 10);
    const minutes = match[2];
    const meridiem = match[3].toUpperCase();
    if (meridiem === 'PM' && hours !== 12) hours += 12;
    if (meridiem === 'AM' && hours === 12) hours = 0;
    return `${hours.toString().padStart(2, '0')}:${minutes}`;
};

export const isTerminalAppointmentStatus = (status: string) =>
    status === 'completed' || status === 'cancelled' || status === 'no-show';

export const normalizePersonName = (value: string) =>
    String(value || '')
        .toLowerCase()
        .replace(/[^a-z0-9\s]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();

export const doctorNameMatches = (left?: string, right?: string) => {
    const normalizedLeft = normalizePersonName(left || '');
    const normalizedRight = normalizePersonName(right || '');
    return !!normalizedLeft && !!normalizedRight && normalizedLeft === normalizedRight;
};

export const appointmentMatchesDoctorRecord = (
    appointment: Pick<Appointment, 'doctor' | 'doctorStaffId'>,
    doctorRecord?: Pick<StaffMember, 'id' | 'name'> | { id?: string; name?: string } | null,
) => {
    if (!doctorRecord) return false;
    if (appointment.doctorStaffId && doctorRecord.id && appointment.doctorStaffId === doctorRecord.id) {
        return true;
    }
    return doctorNameMatches(appointment.doctor, doctorRecord.name);
};

export const doctorRecordMatchesUser = (
    doctorRecord: Pick<StaffMember, 'id' | 'name'> | { id?: string; name?: string } | null | undefined,
    user?: Pick<AdminUser, 'id' | 'staffId' | 'name'> | null,
) => {
    if (!doctorRecord || !user) return false;
    const linkedUserIds = [user.staffId, user.id].filter(Boolean);
    if (doctorRecord.id && linkedUserIds.includes(doctorRecord.id)) {
        return true;
    }
    return doctorNameMatches(doctorRecord.name, user.name);
};

export const appointmentMatchesDoctorUser = (
    appointment: Pick<Appointment, 'doctor' | 'doctorStaffId'>,
    user?: Pick<AdminUser, 'id' | 'staffId' | 'name'> | null,
) => {
    if (!user) return false;
    const linkedUserIds = [user.staffId, user.id].filter(Boolean);
    if (appointment.doctorStaffId && linkedUserIds.includes(appointment.doctorStaffId)) {
        return true;
    }
    return doctorNameMatches(appointment.doctor, user.name);
};

export const getAppointmentPatientUhid = (
    appointment: Pick<Appointment, 'uhid' | 'patientId' | 'patient'> | null | undefined,
    patients: Array<Pick<Patient, 'id' | 'uhid' | 'name'>>,
) => {
    if (!appointment) return null;
    const matchedPatient = patients.find((patient) =>
        (appointment.uhid && patient.uhid === appointment.uhid) ||
        (appointment.patientId && patient.id === appointment.patientId) ||
        (appointment.patient && normalizePersonName(patient.name) === normalizePersonName(appointment.patient))
    );
    return appointment.uhid || matchedPatient?.uhid || null;
};

export const getAppointmentVisitTag = (
    appointments: Array<Pick<Appointment, 'uhid'>>,
    uhid?: string | null,
): 'First Visit' | 'Returning' => {
    if (!uhid) return 'Returning';
    return appointments.filter((appointment) => appointment.uhid && appointment.uhid === uhid).length <= 1
        ? 'First Visit'
        : 'Returning';
};

const getAppointmentTimeMinutes = (time?: string) => {
    const normalized = normalizeAppointmentTime(String(time || ''));
    const match = normalized.match(/^(\d{2}):(\d{2})$/);
    if (!match) return 0;
    return (Number(match[1]) * 60) + Number(match[2]);
};

const getAppointmentDateTime = (date?: string, time?: string) => {
    const normalizedTime = normalizeAppointmentTime(String(time || ''));
    const dateKey = String(date || '').trim();
    if (!dateKey || !/^\d{2}:\d{2}$/.test(normalizedTime)) return null;
    const parsed = new Date(`${dateKey}T${normalizedTime}:00`);
    return Number.isFinite(parsed.getTime()) ? parsed : null;
};

const getWaitStartTime = (
    appointment: Pick<Appointment, 'time'> & { date?: string; status?: string; statusUpdatedAt?: string },
    normalized: AppointmentStatus,
) => {
    const statusAt = appointment.statusUpdatedAt ? new Date(appointment.statusUpdatedAt) : null;
    if (['checked-in', 'waiting', 'in-progress'].includes(normalized) && statusAt && Number.isFinite(statusAt.getTime())) {
        return statusAt;
    }
    return getAppointmentDateTime(appointment.date, appointment.time);
};

export const getAppointmentQueueMetrics = (
    appointment: Pick<Appointment, 'time'> & { date?: string; status?: string; statusUpdatedAt?: string },
    now: Date = new Date(),
) => {
    const normalized = normalizeAppointmentStatus(String(appointment.status || ''));
    const waitStart = getWaitStartTime(appointment, normalized);
    const waitMins = waitStart ? Math.max(0, Math.round((now.getTime() - waitStart.getTime()) / 60000)) : 0;

    return { normalized, waitMins };
};

export interface LiveQueueAppointment extends Appointment {
    normalized: AppointmentStatus;
    waitMins: number;
    priority: number;
}

export const buildLiveQueueAppointments = (
    appointments: Appointment[],
    now: Date = new Date(),
): LiveQueueAppointment[] =>
    appointments
        .map((appointment) => {
            const { normalized, waitMins } = getAppointmentQueueMetrics(appointment, now);
            return {
                ...appointment,
                normalized,
                waitMins,
                priority: getQueuePriority(normalized),
            };
        })
        .filter((appointment) => isQueueEligibleStatus(appointment.normalized))
        .sort((left, right) => {
            if (left.priority !== right.priority) return left.priority - right.priority;
            if (left.waitMins !== right.waitMins) return right.waitMins - left.waitMins;
            return getAppointmentTimeMinutes(left.time) - getAppointmentTimeMinutes(right.time);
        });

export type PatientWorkspaceTab = 'clinical-path' | 'assessments' | 'investigations' | 'medications' | 'documents' | 'ledger';

export const getPatientWorkspacePath = (uhid?: string, tab: PatientWorkspaceTab = 'assessments') => {
    if (!uhid) return null;
    return `/patients/${encodeURIComponent(uhid)}?tab=${encodeURIComponent(tab)}`;
};
