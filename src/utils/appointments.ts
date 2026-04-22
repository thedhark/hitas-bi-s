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

export const formatAppointmentTimeLabel = (value: string) => {
    const normalized = normalizeAppointmentTime(value);
    if (!/^\d{2}:\d{2}$/.test(normalized)) return value;
    const [hourText, minute] = normalized.split(':');
    const hour = Number(hourText);
    const meridiem = hour >= 12 ? 'PM' : 'AM';
    const displayHour = hour % 12 === 0 ? 12 : hour % 12;
    return `${displayHour.toString().padStart(2, '0')}:${minute} ${meridiem}`;
};

export const getAppointmentDateTime = (date: string, time?: string) => {
    const normalizedTime = normalizeAppointmentTime(time || '00:00');
    const parsed = new Date(`${date}T${normalizedTime}:00`);
    if (!Number.isNaN(parsed.getTime())) return parsed;
    const fallback = new Date(date);
    return Number.isNaN(fallback.getTime()) ? null : fallback;
};

export const isTerminalAppointmentStatus = (status: string) =>
    status === 'completed' || status === 'cancelled' || status === 'no-show';

export type PatientWorkspaceTab = 'clinical-path' | 'assessments' | 'investigations' | 'medications' | 'documents' | 'ledger';

export const getPatientWorkspacePath = (uhid?: string, tab: PatientWorkspaceTab = 'assessments') => {
    if (!uhid) return null;
    return `/patients/${encodeURIComponent(uhid)}?tab=${encodeURIComponent(tab)}`;
};
