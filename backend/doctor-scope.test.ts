import { describe, expect, it } from 'vitest';

async function loadScopeHelpers() {
  const mod = await import('./doctor-scope.js');
  return (mod.default ?? mod) as any;
}

describe('doctor scope helpers', () => {
  it('treats doctor-like roles as doctor-scoped users', async () => {
    const helpers = await loadScopeHelpers();

    expect(helpers.isDoctorScopedRole('Doctor')).toBe(true);
    expect(helpers.isDoctorScopedRole('Senior Consultant')).toBe(true);
    expect(helpers.isDoctorScopedRole('Front Desk')).toBe(false);
  });

  it('filters patients to only those treated by the active doctor', async () => {
    const helpers = await loadScopeHelpers();
    const doctor = { id: 'ADMIN-1', staffId: 'DOC-1', name: 'Dr. Kandarashri', role: 'Doctor' };

    const filtered = helpers.filterCollectionsForDoctorUser(doctor, {
      appointments: [
        { id: 'APT-1', doctorStaffId: 'DOC-1', doctor: 'Dr. Kandarashri', uhid: 'UHID-1' },
        { id: 'APT-2', doctorStaffId: 'DOC-2', doctor: 'Dr. Sakar', uhid: 'UHID-2' },
      ],
      consultations: [
        { id: 'CON-1', appointmentId: 'APT-1', patientUhid: 'UHID-1', doctorId: 'DOC-1' },
        { id: 'CON-2', appointmentId: 'APT-2', patientUhid: 'UHID-2', doctorId: 'DOC-2' },
      ],
      patients: [
        { id: 'P-1', uhid: 'UHID-1', doctor: 'Dr. Kandarashri', doctorStaffIds: ['DOC-1'] },
        { id: 'P-2', uhid: 'UHID-2', doctor: 'Dr. Sakar', doctorStaffIds: ['DOC-2'] },
      ],
      labOrders: [],
      pharmacyOrders: [],
      surgeries: [],
      labResults: [],
      unbilledCharges: [],
      pharmacyReturns: [],
    });

    expect(filtered.appointments.map((entry: any) => entry.id)).toEqual(['APT-1']);
    expect(filtered.consultations.map((entry: any) => entry.id)).toEqual(['CON-1']);
    expect(filtered.patients.map((entry: any) => entry.id)).toEqual(['P-1']);
  });
});
