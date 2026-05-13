import { toLocalIsoDate } from './dates';

type SurgeryLike = {
    date?: string | null;
    status?: string | null;
};

const asTrimmed = (value?: string | null) => String(value || '').trim();

export const getSurgeryStatus = (surgery?: SurgeryLike | null) => asTrimmed(surgery?.status).toLowerCase();

export const getSurgeryDateKey = (surgery?: SurgeryLike | null) => {
    const input = asTrimmed(surgery?.date);
    if (!input) return '';
    if (/^\d{4}-\d{2}-\d{2}$/.test(input)) return input;
    const parsed = new Date(input);
    if (!Number.isFinite(parsed.getTime())) return '';
    return toLocalIsoDate(parsed);
};

export const isSurgeryHistoryItem = (surgery?: SurgeryLike | null) => {
    const status = getSurgeryStatus(surgery);
    return status === 'completed' || status === 'cancelled';
};

export const isSurgeryTodayItem = (surgery?: SurgeryLike | null) => {
    if (!surgery || isSurgeryHistoryItem(surgery)) return false;
    return getSurgeryDateKey(surgery) === toLocalIsoDate();
};

export const isSurgeryUpcomingItem = (surgery?: SurgeryLike | null) => {
    if (!surgery || isSurgeryHistoryItem(surgery)) return false;
    if (getSurgeryStatus(surgery) !== 'scheduled') return false;
    const surgeryDate = getSurgeryDateKey(surgery);
    if (!surgeryDate) return true;
    return surgeryDate > toLocalIsoDate();
};
