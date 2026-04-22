const fs = require('fs');
const path = require('path');
const db = require('../backend/db');

const DEFAULT_TENANT_ID = 'TNT-DEFAULT';

if (!db.isDbEnabled()) {
  console.error('Set HITAS_DATABASE_URL before importing JSON data.');
  process.exit(1);
}

const stateFile = process.env.HITAS_STATE_FILE
  ? path.resolve(process.env.HITAS_STATE_FILE)
  : path.resolve(__dirname, '..', 'backend', 'data', 'app-state.json');

function readState() {
  return JSON.parse(fs.readFileSync(stateFile, 'utf8'));
}

async function main() {
  const state = readState();
  const tenantState = state.tenantState && typeof state.tenantState === 'object' ? state.tenantState : {};
  const tenantIds = new Set([
    DEFAULT_TENANT_ID,
    ...Object.keys(tenantState),
    ...((state.platformTenants || []).map((tenant) => String(tenant.id || '').trim()).filter(Boolean))
  ]);

  for (const tenantId of tenantIds) {
    const bucket = tenantState[tenantId] || {};
    await db.setSingleton(`${tenantId}:subscription`, bucket.subscription ?? (tenantId === DEFAULT_TENANT_ID ? state.subscription || null : null));
    await db.setSingleton(`${tenantId}:hospitalConfig`, bucket.hospitalConfig ?? (tenantId === DEFAULT_TENANT_ID ? state.hospitalConfig || {} : {}));
    await db.setSingleton(`${tenantId}:globalPermissions`, bucket.globalPermissions ?? (tenantId === DEFAULT_TENANT_ID ? state.globalPermissions || {} : {}));
    await db.setSingleton(`${tenantId}:staffDocuments`, bucket.staffDocuments ?? (tenantId === DEFAULT_TENANT_ID ? state.staffDocuments || {} : {}));
    await db.setSingleton(`${tenantId}:salaryStructures`, bucket.salaryStructures ?? (tenantId === DEFAULT_TENANT_ID ? state.salaryStructures || {} : {}));
    await db.setSingleton(`${tenantId}:surgeryTemplateMeta`, bucket.surgeryTemplateMeta ?? (tenantId === DEFAULT_TENANT_ID ? state.surgeryTemplateMeta || {} : {}));
    await db.setSingleton(`${tenantId}:labTemplateMeta`, bucket.labTemplateMeta ?? (tenantId === DEFAULT_TENANT_ID ? state.labTemplateMeta || {} : {}));
  }

  for (const patient of state.patients || []) {
    await db.upsertPatient(patient, patient.tenantId);
  }

  for (const appointment of state.appointments || []) {
    await db.upsertAppointment(appointment, appointment.tenantId);
  }

  for (const drug of state.drugs || []) {
    await db.upsertDrug(drug, drug.tenantId);
  }

  for (const order of state.labOrders || []) {
    await db.upsertLabOrder(order, order.tenantId);
  }

  for (const order of state.pharmacyOrders || []) {
    await db.upsertPharmacyOrder(order, order.tenantId);
  }

  for (const session of state.sessions || []) {
    await db.upsertRecord('sessions', session);
  }

  for (const tenant of state.platformTenants || []) {
    await db.upsertRecord('platformTenants', tenant);
  }

  const genericCollections = {
    admins: state.admins || [],
    staff: state.staff || [],
    wards: state.wards || [],
    operationTheatres: state.operationTheatres || [],
    departments: state.departments || [],
    leaveRequests: state.leaveRequests || [],
    labResults: state.labResults || [],
    pharmacyReturns: state.pharmacyReturns || [],
    purchaseOrders: state.purchaseOrders || [],
    consultations: state.consultations || [],
    surgeries: state.surgeries || [],
    ledgerTransactions: state.ledgerTransactions || [],
    hospitalAssets: state.hospitalAssets || [],
    tasks: state.tasks || [],
    accessRequests: state.accessRequests || [],
    userInvites: state.userInvites || [],
    attendance: (state.attendance || []).map((record, index) => ({ id: `${record.staffId || 'STAFF'}-${record.date || index}`, ...record })),
    payrollHistory: state.payrollHistory || [],
    systemAlerts: state.systemAlerts || [],
    performanceTrendData: (state.performanceTrendData || []).map((record, index) => ({ id: record.id || `trend-${index + 1}`, ...record })),
    tariffMaster: state.tariffMaster || [],
    surgeryTemplates: state.surgeryTemplates || [],
    labTemplates: state.labTemplates || [],
    auditLogs: state.auditLogs || []
  };

  for (const [collection, records] of Object.entries(genericCollections)) {
    for (const record of records) {
      await db.upsertRecord(collection, record, record.tenantId);
    }
  }

  for (const charge of state.unbilledCharges || []) {
    await db.upsertUnbilledCharge(charge, charge.tenantId);
  }

  for (const invoice of state.invoices || []) {
    await db.createInvoice(invoice, invoice.tenantId);
  }

  for (const expense of state.internalExpenses || []) {
    await db.createInternalExpense(expense, expense.tenantId);
  }

  console.log(`Imported ${state.patients?.length || 0} patients`);
  console.log(`Imported ${state.appointments?.length || 0} appointments`);
  console.log(`Imported ${state.drugs?.length || 0} drugs`);
  console.log(`Imported ${state.labOrders?.length || 0} lab orders`);
  console.log(`Imported ${state.pharmacyOrders?.length || 0} pharmacy orders`);
  console.log(`Imported ${state.unbilledCharges?.length || 0} unbilled charges`);
  console.log(`Imported ${state.invoices?.length || 0} invoices`);
  console.log(`Imported ${state.internalExpenses?.length || 0} internal expenses`);
  console.log('Imported remaining app collections into app_records');
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
