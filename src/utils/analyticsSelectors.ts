import type { Appointment, AttendanceRecord, Invoice, UnbilledCharge, Ward } from '../context/dataStore';

type RevenueSplitRow = {
    day: string;
    dayIndex: number;
    dateStr: string;
    consultations: number;
    pharmacy: number;
    labs: number;
    total: number;
};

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

export const countAppointmentsOnDate = (appointments: Appointment[], onDate: Date) =>
    appointments.filter(appointment => matchesDate(appointment.date, onDate)).length;

export const sumPendingUnbilled = (charges: UnbilledCharge[]) =>
    charges
        .filter(charge => charge.status === 'pending')
        .reduce((sum, charge) => sum + (charge.amount || 0), 0);

export const summarizeBeds = (wards: Ward[]) => {
    const totalBeds = wards.reduce((sum, ward) => sum + (ward.beds?.length || 0), 0);
    const occupiedBeds = wards.reduce(
        (sum, ward) => sum + (ward.beds?.filter(bed => bed.status === 'occupied').length || 0),
        0
    );
    const percent = totalBeds > 0 ? Math.round((occupiedBeds / totalBeds) * 100) : 0;
    return { totalBeds, occupiedBeds, percent };
};

const BED_BUCKETS: Array<{ label: string; keywords: string[] }> = [
    { label: 'ICU / NICU', keywords: ['icu', 'nicu'] },
    { label: 'Private Suite', keywords: ['private', 'suite', 'deluxe'] },
    { label: 'Semi-Private', keywords: ['semi'] },
    { label: 'General Ward', keywords: ['general', 'ward'] },
];

export const buildBedOccupancyBuckets = (wards: Ward[]) => {
    const buckets = new Map<string, { label: string; occupied: number; total: number }>();

    BED_BUCKETS.forEach(bucket => {
        buckets.set(bucket.label, { label: bucket.label, occupied: 0, total: 0 });
    });

    wards.forEach(ward => {
        const lowerName = (ward.name || '').toLowerCase();
        const bucket = BED_BUCKETS.find(entry => entry.keywords.some(keyword => lowerName.includes(keyword)));
        const bucketLabel = bucket?.label || 'General Ward';
        const current = buckets.get(bucketLabel) || { label: bucketLabel, occupied: 0, total: 0 };
        const wardTotal = ward.beds?.length || 0;
        const wardOccupied = ward.beds?.filter(bed => bed.status === 'occupied').length || 0;
        buckets.set(bucketLabel, {
            label: bucketLabel,
            occupied: current.occupied + wardOccupied,
            total: current.total + wardTotal,
        });
    });

    return Array.from(buckets.values());
};

export const attendancePercentForDate = (attendance: AttendanceRecord[], staffIds: string[], onDate: Date) => {
    const staffSet = new Set(staffIds);
    const todaysAttendance = attendance.filter(
        row => staffSet.has(row.staffId) && matchesDate(row.date, onDate)
    );
    const present = todaysAttendance.filter(row => row.status === 'Present').length;
    const percent = todaysAttendance.length ? Math.round((present / todaysAttendance.length) * 100) : 0;
    return percent;
};

export const buildSettledRevenueSplitByDay = (invoices: Invoice[], dateStrings: string[]): RevenueSplitRow[] => {
    return dateStrings.map(dateStr => {
        const dateObj = new Date(dateStr);
        const dayName = dateObj.toLocaleDateString('en-US', { weekday: 'short' });
        const dayIndex = dateObj.getDay();
        let ipd = 0;
        let opd = 0;
        let pharmacy = 0;
        let labs = 0;

        invoices.forEach(inv => {
            if (inv.status !== 'settled' || !matchesDate(inv.date, dateObj)) return;
            inv.items.forEach(item => {
                if (item.sourceType === 'consultation') opd += item.amount || 0;
                else if (item.sourceType === 'pharmacy') pharmacy += item.amount || 0;
                else if (item.sourceType === 'lab') labs += item.amount || 0;
                else ipd += item.amount || 0;
            });
        });

        const consultations = ipd + opd;
        return {
            day: dayName,
            dayIndex,
            dateStr,
            consultations,
            pharmacy,
            labs,
            total: consultations + pharmacy + labs,
        };
    });
};

