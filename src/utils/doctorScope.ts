import type { AdminUser, Appointment, Consultation, LabOrder, LabResult, Patient, PharmacyOrder, Surgery, UnbilledCharge } from '../context/dataStore';
import { appointmentMatchesDoctorUser } from './appointments';
import { isDoctorScopedRole } from './roles';

const normalizeCode = (value: string | undefined) => String(value || '').trim().toUpperCase();

export const patientMatchesDoctorUser = (
    patient: Pick<Patient, 'uhid' | 'doctor' | 'doctorStaffId' | 'doctorStaffIds'>,
    user?: Pick<AdminUser, 'id' | 'staffId' | 'name' | 'role'> | null,
    consultations: Array<Pick<Consultation, 'patientUhid' | 'doctorId'>> = [],
) => {
    if (!user) return false;
    if (!isDoctorScopedRole(user.role)) return true;

    const linkedIds = [user.staffId, user.id].map((value) => String(value || '').trim()).filter(Boolean);
    const patientDoctorIds = [
        patient.doctorStaffId,
        ...(Array.isArray(patient.doctorStaffIds) ? patient.doctorStaffIds : []),
    ].map((value) => String(value || '').trim()).filter(Boolean);

    if (patientDoctorIds.some((value) => linkedIds.includes(value))) return true;
    if (String(patient.doctor || '').trim() && String(user.name || '').trim()) {
        const left = String(patient.doctor || '').trim().toLowerCase();
        const right = String(user.name || '').trim().toLowerCase();
        if (left === right) return true;
    }

    const patientUhid = normalizeCode(patient.uhid);
    return consultations.some((consultation) => {
        const consultationDoctorId = String(consultation.doctorId || '').trim();
        return normalizeCode(consultation.patientUhid) === patientUhid && linkedIds.includes(consultationDoctorId);
    });
};

export const filterDoctorScopedHistory = (
    history: {
        appointments: Appointment[];
        consultations: Consultation[];
        labResults: LabResult[];
        surgeries: Surgery[];
        pharmacyOrders: PharmacyOrder[];
        labOrders: LabOrder[];
        unbilledCharges: UnbilledCharge[];
    },
    user?: Pick<AdminUser, 'id' | 'staffId' | 'name' | 'role'> | null,
) => {
    if (!user || !isDoctorScopedRole(user.role)) return history;

    const linkedIds = [user.staffId, user.id].map((value) => String(value || '').trim()).filter(Boolean);
    const appointments = history.appointments.filter((appointment) => appointmentMatchesDoctorUser(appointment, user));
    const consultations = history.consultations.filter((consultation) => linkedIds.includes(String(consultation.doctorId || '').trim()));
    const patientUhids = new Set(consultations.map((consultation) => normalizeCode(consultation.patientUhid)));

    return {
        ...history,
        appointments,
        consultations,
        labResults: history.labResults.filter((entry) => patientUhids.has(normalizeCode(entry.patientUhid))),
        surgeries: history.surgeries.filter((entry) => patientUhids.has(normalizeCode(entry.patientUhid)) || linkedIds.includes(String(entry.surgeonStaffId || '').trim())),
        pharmacyOrders: history.pharmacyOrders.filter((entry) => patientUhids.has(normalizeCode(entry.patientUhid)) || linkedIds.includes(String(entry.doctorStaffId || entry.doctorId || '').trim())),
        labOrders: history.labOrders.filter((entry) => patientUhids.has(normalizeCode(entry.patientUhid)) || linkedIds.includes(String(entry.doctorStaffId || entry.doctorId || '').trim())),
        unbilledCharges: history.unbilledCharges.filter((entry) => patientUhids.has(normalizeCode(entry.patientUhid)) || linkedIds.includes(String(entry.doctorId || '').trim())),
    };
};
