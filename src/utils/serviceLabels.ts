import type { HospitalConfig, InvoiceItem, UnbilledCharge } from '../context/dataStore';

export type ServiceLabelKey = 'pharmacy' | 'lab' | 'consultation' | 'room' | 'surgery' | 'other';

export type HospitalServiceLabels = {
    pharmacy: string;
    labs: string;
    labReport: string;
    labTemplate: string;
    consultation: string;
};

export const DEFAULT_SERVICE_LABELS: HospitalServiceLabels = {
    pharmacy: 'Pharmacy',
    labs: 'Labs & Diagnostics',
    labReport: 'Lab Report',
    labTemplate: 'Lab Report Template',
    consultation: 'Consultation',
};

const cleanLabel = (value: unknown, fallback: string) => {
    const text = String(value || '').trim();
    return text || fallback;
};

export const resolveServiceLabels = (
    config?: Partial<Pick<HospitalConfig, 'serviceLabels'>> | null,
): HospitalServiceLabels => ({
    pharmacy: cleanLabel(config?.serviceLabels?.pharmacy, DEFAULT_SERVICE_LABELS.pharmacy),
    labs: cleanLabel(config?.serviceLabels?.labs, DEFAULT_SERVICE_LABELS.labs),
    labReport: cleanLabel(config?.serviceLabels?.labReport, DEFAULT_SERVICE_LABELS.labReport),
    labTemplate: cleanLabel(config?.serviceLabels?.labTemplate, DEFAULT_SERVICE_LABELS.labTemplate),
    consultation: cleanLabel(config?.serviceLabels?.consultation, DEFAULT_SERVICE_LABELS.consultation),
});

const pluralize = (value: string) => value.endsWith('s') ? value : `${value}s`;

export const getServiceTypeLabel = (
    sourceType: InvoiceItem['sourceType'] | UnbilledCharge['sourceType'] | ServiceLabelKey | undefined,
    config?: Partial<Pick<HospitalConfig, 'serviceLabels'>> | null,
) => {
    const labels = resolveServiceLabels(config);
    switch (sourceType) {
        case 'pharmacy':
            return labels.pharmacy;
        case 'lab':
            return labels.labs;
        case 'consultation':
            return labels.consultation;
        case 'room':
            return 'Room';
        case 'surgery':
            return 'Surgery';
        default:
            return 'Other';
    }
};

export const getBillingTabLabel = (
    tab: 'unbilled' | 'lab' | 'consultation' | 'pharmacy' | 'all',
    config?: Partial<Pick<HospitalConfig, 'serviceLabels'>> | null,
) => {
    const labels = resolveServiceLabels(config);
    switch (tab) {
        case 'unbilled':
            return 'Unbilled';
        case 'lab':
            return labels.labs;
        case 'consultation':
            return pluralize(labels.consultation);
        case 'pharmacy':
            return labels.pharmacy;
        case 'all':
        default:
            return 'All';
    }
};
