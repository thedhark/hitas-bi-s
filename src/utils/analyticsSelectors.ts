import type { Invoice } from '../context/dataStore';

const toValidDate = (raw: string | undefined | null) => {
    if (!raw) return null;
    const parsed = new Date(raw);
    return Number.isNaN(parsed.getTime()) ? null : parsed;
};

const isSameLocalDay = (a: Date, b: Date) =>
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate();

const isInRange = (date: Date, start?: Date, end?: Date) => {
    if (start && date < start) return false;
    if (end && date >= end) return false;
    return true;
};

export const matchesDate = (rawDate: string | undefined | null, target: Date) => {
    const parsed = toValidDate(rawDate);
    return parsed ? isSameLocalDay(parsed, target) : false;
};

export const sumInvoiceTotals = (
    invoices: Invoice[],
    options?: {
        settledOnly?: boolean;
        unsettledOnly?: boolean;
        start?: Date;
        end?: Date;
        onDate?: Date;
    }
) => {
    return invoices
        .filter(inv => {
            if (options?.settledOnly && inv.status !== 'settled') return false;
            if (options?.unsettledOnly && inv.status === 'settled') return false;
            const d = toValidDate(inv.date);
            if (!d) return false;
            if (options?.onDate && !isSameLocalDay(d, options.onDate)) return false;
            return isInRange(d, options?.start, options?.end);
        })
        .reduce((sum, inv) => sum + (inv.total || 0), 0);
};
