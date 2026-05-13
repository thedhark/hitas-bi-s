function normalizePersonName(value) {
  return String(value || '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function doctorNameMatches(left, right) {
  const normalizedLeft = normalizePersonName(left);
  const normalizedRight = normalizePersonName(right);
  return Boolean(normalizedLeft) && Boolean(normalizedRight) && normalizedLeft === normalizedRight;
}

const DOCTOR_ROLE_LABELS = new Set([
  'consultancy',
  'clinical',
  'chief medical officer',
  'senior consultant',
  'doctor',
  'senior doctor',
  'junior doctor',
  'physician',
]);

const DOCTOR_ROLE_TOKENS = [
  'consultancy',
  'consultant',
  'clinical',
  'doctor',
  'physician',
  'surgeon',
  'medical officer',
  'pediatrician',
  'gynecologist',
];

function isDoctorScopedRole(role) {
  const normalizedRole = String(role || '').trim().toLowerCase();
  if (!normalizedRole) return false;
  return DOCTOR_ROLE_LABELS.has(normalizedRole) || DOCTOR_ROLE_TOKENS.some((token) => normalizedRole.includes(token));
}

function getDoctorScopedUserIds(user) {
  return [...new Set([user?.staffId, user?.id].map((value) => String(value || '').trim()).filter(Boolean))];
}

function normalizeCode(value) {
  return String(value || '').trim().toUpperCase();
}

function appointmentBelongsToDoctorUser(appointment, user) {
  if (!appointment || !user) return false;
  if (!isDoctorScopedRole(user.role)) return true;
  const linkedIds = getDoctorScopedUserIds(user);
  const doctorStaffId = String(appointment.doctorStaffId || '').trim();
  if (doctorStaffId && linkedIds.includes(doctorStaffId)) return true;
  return doctorNameMatches(appointment.doctor, user.name);
}

function consultationBelongsToDoctorUser(consultation, user, appointments = []) {
  if (!consultation || !user) return false;
  if (!isDoctorScopedRole(user.role)) return true;
  const linkedIds = getDoctorScopedUserIds(user);
  const doctorId = String(consultation.doctorId || '').trim();
  if (doctorId && linkedIds.includes(doctorId)) return true;
  if (consultation.appointmentId) {
    const linkedAppointment = appointments.find((appointment) => String(appointment?.id || '') === String(consultation.appointmentId));
    if (linkedAppointment) return appointmentBelongsToDoctorUser(linkedAppointment, user);
  }
  return false;
}

function labOrderBelongsToDoctorUser(order, user, appointments = []) {
  if (!order || !user) return false;
  if (!isDoctorScopedRole(user.role)) return true;
  const linkedIds = getDoctorScopedUserIds(user);
  const doctorStaffId = String(order.doctorStaffId || '').trim();
  const doctorId = String(order.doctorId || '').trim();
  if ((doctorStaffId && linkedIds.includes(doctorStaffId)) || (doctorId && linkedIds.includes(doctorId))) return true;
  if (order.appointmentId) {
    const linkedAppointment = appointments.find((appointment) => String(appointment?.id || '') === String(order.appointmentId));
    if (linkedAppointment) return appointmentBelongsToDoctorUser(linkedAppointment, user);
  }
  return false;
}

function pharmacyOrderBelongsToDoctorUser(order, user, appointments = []) {
  if (!order || !user) return false;
  if (!isDoctorScopedRole(user.role)) return true;
  const linkedIds = getDoctorScopedUserIds(user);
  const doctorStaffId = String(order.doctorStaffId || '').trim();
  const doctorId = String(order.doctorId || '').trim();
  if ((doctorStaffId && linkedIds.includes(doctorStaffId)) || (doctorId && linkedIds.includes(doctorId))) return true;
  if (order.appointmentId) {
    const linkedAppointment = appointments.find((appointment) => String(appointment?.id || '') === String(order.appointmentId));
    if (linkedAppointment) return appointmentBelongsToDoctorUser(linkedAppointment, user);
  }
  return false;
}

function surgeryBelongsToDoctorUser(surgery, user) {
  if (!surgery || !user) return false;
  if (!isDoctorScopedRole(user.role)) return true;
  const linkedIds = getDoctorScopedUserIds(user);
  const surgeonStaffId = String(surgery.surgeonStaffId || '').trim();
  if (surgeonStaffId && linkedIds.includes(surgeonStaffId)) return true;
  return doctorNameMatches(surgery.surgeon, user.name);
}

function patientBelongsToDoctorUser(patient, user, consultations = []) {
  if (!patient || !user) return false;
  if (!isDoctorScopedRole(user.role)) return true;
  const linkedIds = getDoctorScopedUserIds(user);
  const patientDoctorIds = [
    patient.doctorStaffId,
    patient.primaryDoctorStaffId,
    ...(Array.isArray(patient.doctorStaffIds) ? patient.doctorStaffIds : []),
    ...(Array.isArray(patient.consultedDoctorStaffIds) ? patient.consultedDoctorStaffIds : []),
  ]
    .map((value) => String(value || '').trim())
    .filter(Boolean);

  if (patientDoctorIds.some((value) => linkedIds.includes(value))) return true;
  if (doctorNameMatches(patient.doctor, user.name)) return true;

  const patientUhid = normalizeCode(patient.uhid);
  return consultations.some((consultation) => normalizeCode(consultation?.patientUhid) === patientUhid);
}

function filterCollectionsForDoctorUser(user, collections) {
  if (!isDoctorScopedRole(user?.role)) {
    return collections;
  }

  const appointments = Array.isArray(collections.appointments)
    ? collections.appointments.filter((appointment) => appointmentBelongsToDoctorUser(appointment, user))
    : [];
  const consultations = Array.isArray(collections.consultations)
    ? collections.consultations.filter((consultation) => consultationBelongsToDoctorUser(consultation, user, appointments))
    : [];
  const patients = Array.isArray(collections.patients)
    ? collections.patients.filter((patient) => patientBelongsToDoctorUser(patient, user, consultations))
    : [];
  const patientUhids = new Set(patients.map((patient) => normalizeCode(patient.uhid)).filter(Boolean));

  const labOrders = Array.isArray(collections.labOrders)
    ? collections.labOrders.filter((order) => labOrderBelongsToDoctorUser(order, user, appointments) || patientUhids.has(normalizeCode(order.patientUhid)))
    : [];
  const pharmacyOrders = Array.isArray(collections.pharmacyOrders)
    ? collections.pharmacyOrders.filter((order) => pharmacyOrderBelongsToDoctorUser(order, user, appointments) || patientUhids.has(normalizeCode(order.patientUhid)))
    : [];
  const surgeries = Array.isArray(collections.surgeries)
    ? collections.surgeries.filter((surgery) => surgeryBelongsToDoctorUser(surgery, user) || patientUhids.has(normalizeCode(surgery.patientUhid)))
    : [];
  const labResults = Array.isArray(collections.labResults)
    ? collections.labResults.filter((result) => patientUhids.has(normalizeCode(result.patientUhid)))
    : [];
  const unbilledCharges = Array.isArray(collections.unbilledCharges)
    ? collections.unbilledCharges.filter((charge) => {
        const chargeDoctorId = String(charge?.doctorId || '').trim();
        if (chargeDoctorId && getDoctorScopedUserIds(user).includes(chargeDoctorId)) return true;
        return patientUhids.has(normalizeCode(charge?.patientUhid));
      })
    : [];
  const pharmacyReturns = Array.isArray(collections.pharmacyReturns)
    ? collections.pharmacyReturns.filter((entry) => patientUhids.has(normalizeCode(entry.patientUhid)))
    : [];

  return {
    ...collections,
    appointments,
    consultations,
    patients,
    labOrders,
    pharmacyOrders,
    surgeries,
    labResults,
    unbilledCharges,
    pharmacyReturns,
  };
}

module.exports = {
  normalizePersonName,
  doctorNameMatches,
  isDoctorScopedRole,
  getDoctorScopedUserIds,
  appointmentBelongsToDoctorUser,
  consultationBelongsToDoctorUser,
  labOrderBelongsToDoctorUser,
  pharmacyOrderBelongsToDoctorUser,
  surgeryBelongsToDoctorUser,
  patientBelongsToDoctorUser,
  filterCollectionsForDoctorUser,
};
