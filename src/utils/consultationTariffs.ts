import type { Appointment, StaffMember, TariffItem } from '../context/dataStore';

export const DEFAULT_CONSULTATION_TARIFFS: TariffItem[] = [
    {
        id: 'SYS-TRF-CONS-INITIAL',
        name: 'Initial Consultation',
        category: 'consultation',
        type: 'fixed',
        billingLink: 'consultation',
        serviceScope: 'OPD',
        chargeUnit: 'per_service',
        resourceScope: 'department',
        basePrice: 500,
        taxPercent: 0,
        status: 'active',
        department: 'General Medicine',
        code: 'CONS-INITIAL',
        priceCash: 500,
        packagePrice: 0,
        discountPercent: 0,
        markupPercent: 0,
        taxSlab: '0',
        genderScope: 'All',
        notes: 'Default OPD consultation fee'
    },
    {
        id: 'SYS-TRF-CONS-FOLLOWUP',
        name: 'Follow-up Consultation',
        category: 'consultation',
        type: 'fixed',
        billingLink: 'consultation',
        serviceScope: 'OPD',
        chargeUnit: 'per_service',
        resourceScope: 'department',
        basePrice: 300,
        taxPercent: 0,
        status: 'active',
        department: 'General Medicine',
        code: 'CONS-FOLLOWUP',
        priceCash: 300,
        packagePrice: 0,
        discountPercent: 0,
        markupPercent: 0,
        taxSlab: '0',
        genderScope: 'All',
        notes: 'Default OPD follow-up fee'
    },
    {
        id: 'SYS-TRF-CONS-ER',
        name: 'Emergency Consultation',
        category: 'consultation',
        type: 'fixed',
        billingLink: 'consultation',
        serviceScope: 'Emergency',
        chargeUnit: 'per_service',
        resourceScope: 'department',
        basePrice: 1000,
        taxPercent: 0,
        status: 'active',
        department: 'Emergency',
        code: 'CONS-ER',
        priceCash: 1000,
        packagePrice: 0,
        discountPercent: 0,
        markupPercent: 0,
        taxSlab: '0',
        genderScope: 'All',
        notes: 'Default emergency consultation fee'
    },
    {
        id: 'SYS-TRF-CONS-SPECIALIST',
        name: 'Specialist Consultation',
        category: 'consultation',
        type: 'fixed',
        billingLink: 'consultation',
        serviceScope: 'OPD',
        chargeUnit: 'per_service',
        resourceScope: 'department',
        basePrice: 800,
        taxPercent: 0,
        status: 'active',
        department: 'Speciality Clinic',
        code: 'CONS-SPECIALIST',
        priceCash: 800,
        packagePrice: 0,
        discountPercent: 0,
        markupPercent: 0,
        taxSlab: '0',
        genderScope: 'All',
        notes: 'Default specialist consultation fee'
    },
    {
        id: 'SYS-TRF-CONS-TELE',
        name: 'Teleconsultation',
        category: 'consultation',
        type: 'fixed',
        billingLink: 'consultation',
        serviceScope: 'OPD',
        chargeUnit: 'per_service',
        resourceScope: 'global',
        basePrice: 400,
        taxPercent: 0,
        status: 'active',
        department: 'Telemedicine',
        code: 'CONS-TELE',
        priceCash: 400,
        packagePrice: 0,
        discountPercent: 0,
        markupPercent: 0,
        taxSlab: '0',
        genderScope: 'All',
        notes: 'Default teleconsultation fee'
    }
];

const normalize = (value?: string | null) =>
    String(value || '')
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, ' ');

const getRequestedConsultationCode = (appointment?: Pick<Appointment, 'type'> | null) => {
    const type = normalize(appointment?.type);
    if (type.includes('follow')) return 'CONS-FOLLOWUP';
    if (type.includes('emergency')) return 'CONS-ER';
    if (type.includes('tele')) return 'CONS-TELE';
    if (type.includes('special')) return 'CONS-SPECIALIST';
    if (type.includes('senior')) return 'CONS-SPECIALIST';
    if (type.includes('prenatal') || type.includes('antenatal')) return 'CONS-INITIAL';
    return 'CONS-INITIAL';
};

export const isConsultationTariff = (item: TariffItem) =>
    item.category === 'consultation' || item.billingLink === 'consultation';

export const computeTariffCashRate = (item: TariffItem) => {
    const profileRate = Number(item.priceCash ?? item.basePrice ?? 0);
    const markupMultiplier = 1 + (Number(item.markupPercent || 0) / 100);
    const discountMultiplier = 1 - (Number(item.discountPercent || 0) / 100);
    return Number(Math.max(0, profileRate * markupMultiplier * discountMultiplier).toFixed(2));
};

export function resolveConsultationTariff(
    tariffMaster: TariffItem[] = [],
    appointment?: Pick<Appointment, 'type' | 'doctorStaffId'> | null,
    staff: StaffMember[] = []
) {
    const activeConsultationTariffs = tariffMaster.filter(item => item.status === 'active' && isConsultationTariff(item));
    const candidates = activeConsultationTariffs.length ? activeConsultationTariffs : DEFAULT_CONSULTATION_TARIFFS;
    const requestedCode = getRequestedConsultationCode(appointment);
    const doctorDepartment = normalize(staff.find(member => member.id === appointment?.doctorStaffId)?.department);
    const appointmentType = normalize(appointment?.type);

    return [...candidates]
        .map((item, index) => {
            const code = String(item.code || '').trim().toUpperCase();
            const name = normalize(item.name);
            const department = normalize(item.department);
            const rate = computeTariffCashRate(item);
            let score = 0;

            if (code === requestedCode) score += 80;
            if (appointmentType && (name.includes(appointmentType) || appointmentType.includes(name))) score += 40;
            if (doctorDepartment && department && department === doctorDepartment) score += 20;
            if (rate > 0) score += 5;
            if (code === 'CONS-INITIAL') score += 1;

            return { item, score, index };
        })
        .sort((a, b) => b.score - a.score || a.index - b.index)[0]?.item || DEFAULT_CONSULTATION_TARIFFS[0];
}
