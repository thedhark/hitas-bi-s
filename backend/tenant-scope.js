const DEFAULT_TENANT_ID = 'TNT-DEFAULT';
const GLOBAL_SCOPE_ID = 'GLOBAL';

const TENANT_SCOPED_COLLECTIONS = new Set([
  'admins',
  'staff',
  'wards',
  'operationTheatres',
  'patients',
  'drugs',
  'appointments',
  'departments',
  'leaveRequests',
  'labResults',
  'labOrders',
  'pharmacyOrders',
  'pharmacyReturns',
  'purchaseOrders',
  'consultations',
  'invoices',
  'surgeries',
  'unbilledCharges',
  'ledgerTransactions',
  'hospitalAssets',
  'tasks',
  'accessRequests',
  'userInvites',
  'attendance',
  'payrollHistory',
  'systemAlerts',
  'performanceTrendData',
  'tariffMaster',
  'surgeryTemplates',
  'labTemplates',
  'auditLogs'
]);

const TENANT_SINGLETON_KEYS = new Set([
  'subscription',
  'hospitalConfig',
  'globalPermissions',
  'staffDocuments',
  'patientDocuments',
  'salaryStructures',
  'surgeryTemplateMeta',
  'labTemplateMeta'
]);

function normalizeTenantId(tenantId) {
  const normalized = String(tenantId || '').trim();
  return normalized || DEFAULT_TENANT_ID;
}

function isTenantScopedCollection(collection) {
  return TENANT_SCOPED_COLLECTIONS.has(String(collection || '').trim());
}

function isTenantScopedSingleton(key) {
  return TENANT_SINGLETON_KEYS.has(String(key || '').trim());
}

module.exports = {
  DEFAULT_TENANT_ID,
  GLOBAL_SCOPE_ID,
  TENANT_SCOPED_COLLECTIONS,
  TENANT_SINGLETON_KEYS,
  normalizeTenantId,
  isTenantScopedCollection,
  isTenantScopedSingleton
};
