const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { URL } = require('url');
const db = require('./db');
const inventoryStatusConfig = require('../src/config/inventoryStatus.json');

const PORT = Number(process.env.PORT || process.env.HITAS_BACKEND_PORT || 4000);
const IS_PRODUCTION = process.env.NODE_ENV === 'production';
const DEMO_ADMIN_ENABLED = String(
  process.env.HITAS_ENABLE_DEMO_ADMIN || (!IS_PRODUCTION ? 'true' : 'false')
).trim().toLowerCase() === 'true';
const DEMO_ADMIN_EMAIL = String(process.env.HITAS_DEMO_ADMIN_EMAIL || 'admin@hitas.app').trim().toLowerCase();
const DEMO_ADMIN_PASSWORD = String(
  process.env.HITAS_DEMO_ADMIN_PASSWORD || (!IS_PRODUCTION ? 'admin123' : '')
).trim();
const PLATFORM_ADMIN_EMAIL = String(process.env.HITAS_PLATFORM_ADMIN_EMAIL || 'app.super@hitas.app').trim().toLowerCase();
const PLATFORM_ADMIN_PASSWORD = String(
  process.env.HITAS_PLATFORM_ADMIN_PASSWORD || (!IS_PRODUCTION ? 'admin123' : '')
).trim();
const DATA_DIR = process.env.HITAS_DATA_DIR
  ? path.resolve(process.env.HITAS_DATA_DIR)
  : path.join(__dirname, 'data');
const FILES_DIR = path.join(DATA_DIR, 'files');
const STATE_FILE = path.join(DATA_DIR, 'app-state.json');
const PREFERENCES_FILE = path.join(DATA_DIR, 'ui-preferences.json');
const DIST_DIR = path.resolve(__dirname, '..', 'dist');
const INDEX_FILE = path.join(DIST_DIR, 'index.html');
const STATIC_FILE_CACHE = new Map();
const INVENTORY_SOON_DAYS = Number(inventoryStatusConfig?.expiryWindows?.soonDays || 30);
const INVENTORY_WARNING_DAYS = Number(inventoryStatusConfig?.expiryWindows?.warningDays || 90);

const DEFAULT_CLINICAL_DEPARTMENTS = [
  { id: 'SR-DEPT-001', name: 'General Medicine', type: 'Clinical', floor: 'OPD Wing', phoneExt: '101', status: 'Active', color: '#3B82F6' },
  { id: 'SR-DEPT-002', name: 'Pediatrics', type: 'Clinical', floor: 'Pediatric Wing', phoneExt: '102', status: 'Active', color: '#10B981' },
  { id: 'SR-DEPT-003', name: 'Neonatology', type: 'Clinical', floor: 'NICU', phoneExt: '103', status: 'Active', color: '#06B6D4' },
  { id: 'SR-DEPT-004', name: 'Obstetrics and Gynecology', type: 'Clinical', floor: 'Women Care', phoneExt: '104', status: 'Active', color: '#E91E6D' },
  { id: 'SR-DEPT-005', name: 'Dermatology', type: 'Clinical', floor: 'OPD Wing', phoneExt: '105', status: 'Active', color: '#EC4899' },
  { id: 'SR-DEPT-006', name: 'ENT', type: 'Clinical', floor: 'OPD Wing', phoneExt: '106', status: 'Active', color: '#F97316' },
  { id: 'SR-DEPT-007', name: 'Ophthalmology', type: 'Clinical', floor: 'OPD Wing', phoneExt: '107', status: 'Active', color: '#6366F1' },
  { id: 'SR-DEPT-008', name: 'Orthopedics', type: 'Clinical', floor: 'OPD Wing', phoneExt: '108', status: 'Active', color: '#0EA5E9' },
  { id: 'SR-DEPT-009', name: 'General Surgery', type: 'Clinical', floor: 'OT Block', phoneExt: '109', status: 'Active', color: '#0284C7' },
  { id: 'SR-DEPT-010', name: 'Anesthesia', type: 'Clinical', floor: 'OT Block', phoneExt: '110', status: 'Active', color: '#8B5CF6' },
  { id: 'SR-DEPT-011', name: 'Emergency Medicine', type: 'Clinical', floor: 'Ground Floor', phoneExt: '111', status: 'Active', color: '#DC2626' },
  { id: 'SR-DEPT-012', name: 'Critical Care and ICU', type: 'Clinical', floor: 'Critical Care', phoneExt: '112', status: 'Active', color: '#4F46E5' },
  { id: 'SR-DEPT-013', name: 'Cardiology', type: 'Clinical', floor: 'Super Specialty', phoneExt: '113', status: 'Active', color: '#EF4444' },
  { id: 'SR-DEPT-014', name: 'Neurology', type: 'Clinical', floor: 'Super Specialty', phoneExt: '114', status: 'Active', color: '#7C3AED' },
  { id: 'SR-DEPT-015', name: 'Neurosurgery', type: 'Clinical', floor: 'Super Specialty', phoneExt: '115', status: 'Active', color: '#6D28D9' },
  { id: 'SR-DEPT-016', name: 'Nephrology', type: 'Clinical', floor: 'Super Specialty', phoneExt: '116', status: 'Active', color: '#0891B2' },
  { id: 'SR-DEPT-017', name: 'Urology', type: 'Clinical', floor: 'Super Specialty', phoneExt: '117', status: 'Active', color: '#2563EB' },
  { id: 'SR-DEPT-018', name: 'Gastroenterology', type: 'Clinical', floor: 'Super Specialty', phoneExt: '118', status: 'Active', color: '#65A30D' },
  { id: 'SR-DEPT-019', name: 'Pulmonology', type: 'Clinical', floor: 'Super Specialty', phoneExt: '119', status: 'Active', color: '#059669' },
  { id: 'SR-DEPT-020', name: 'Endocrinology', type: 'Clinical', floor: 'Super Specialty', phoneExt: '120', status: 'Active', color: '#D97706' },
  { id: 'SR-DEPT-021', name: 'Diabetology', type: 'Clinical', floor: 'Super Specialty', phoneExt: '121', status: 'Active', color: '#EA580C' },
  { id: 'SR-DEPT-022', name: 'Oncology', type: 'Clinical', floor: 'Super Specialty', phoneExt: '122', status: 'Active', color: '#BE123C' },
  { id: 'SR-DEPT-023', name: 'Hematology', type: 'Clinical', floor: 'Super Specialty', phoneExt: '123', status: 'Active', color: '#B91C1C' },
  { id: 'SR-DEPT-024', name: 'Rheumatology', type: 'Clinical', floor: 'Super Specialty', phoneExt: '124', status: 'Active', color: '#9333EA' },
  { id: 'SR-DEPT-025', name: 'Psychiatry', type: 'Clinical', floor: 'OPD Wing', phoneExt: '125', status: 'Active', color: '#64748B' },
  { id: 'SR-DEPT-026', name: 'Dentistry', type: 'Clinical', floor: 'OPD Wing', phoneExt: '126', status: 'Active', color: '#14B8A6' },
  { id: 'SR-DEPT-027', name: 'Physiotherapy', type: 'Clinical', floor: 'Rehab Wing', phoneExt: '127', status: 'Active', color: '#22C55E' },
  { id: 'SR-DEPT-028', name: 'Radiology', type: 'Clinical', floor: 'Diagnostics', phoneExt: '128', status: 'Active', color: '#0F766E' },
  { id: 'SR-DEPT-029', name: 'Pathology', type: 'Clinical', floor: 'Diagnostics', phoneExt: '129', status: 'Active', color: '#F59E0B' },
  { id: 'SR-DEPT-030', name: 'Duty Doctors', type: 'Clinical', floor: 'Clinical Services', phoneExt: '130', status: 'Active', color: '#475569' },
  { id: 'SR-DEPT-031', name: 'PG Doctors', type: 'Clinical', floor: 'Clinical Services', phoneExt: '131', status: 'Active', color: '#1D4ED8' },
  { id: 'SR-DEPT-032', name: 'Nursing Services', type: 'Clinical', floor: 'Clinical Services', phoneExt: '132', status: 'Active', color: '#16A34A' }
];

const DEFAULT_DEPARTMENTS = [
  ...DEFAULT_CLINICAL_DEPARTMENTS,
  { id: 'SR-DEPT-033', name: 'Laboratory', type: 'Support', floor: 'Diagnostics', phoneExt: '201', status: 'Active', color: '#14B8A6' },
  { id: 'SR-DEPT-034', name: 'Pharmacy', type: 'Support', floor: 'Ground Floor', phoneExt: '202', status: 'Active', color: '#F59E0B' },
  { id: 'SR-DEPT-035', name: 'Blood Bank', type: 'Support', floor: 'Diagnostics', phoneExt: '203', status: 'Active', color: '#DC2626' },
  { id: 'SR-DEPT-036', name: 'Operation Theatre', type: 'Support', floor: 'OT Block', phoneExt: '204', status: 'Active', color: '#7C3AED' },
  { id: 'SR-DEPT-037', name: 'CSSD', type: 'Support', floor: 'Services Block', phoneExt: '205', status: 'Active', color: '#64748B' },
  { id: 'SR-DEPT-038', name: 'Biomedical Engineering', type: 'Support', floor: 'Services Block', phoneExt: '206', status: 'Active', color: '#475569' },
  { id: 'SR-DEPT-039', name: 'Human Resources', type: 'Administrative', floor: 'Admin Block', phoneExt: '301', status: 'Active', color: '#64748B' },
  { id: 'SR-DEPT-040', name: 'Administration', type: 'Administrative', floor: 'Admin Block', phoneExt: '302', status: 'Active', color: '#2563EB' },
  { id: 'SR-DEPT-041', name: 'Billing and Accounts', type: 'Administrative', floor: 'Admin Block', phoneExt: '303', status: 'Active', color: '#16A34A' },
  { id: 'SR-DEPT-042', name: 'Front Office', type: 'Administrative', floor: 'Ground Floor', phoneExt: '304', status: 'Active', color: '#0EA5E9' },
  { id: 'SR-DEPT-043', name: 'Medical Records', type: 'Administrative', floor: 'Admin Block', phoneExt: '305', status: 'Active', color: '#9333EA' },
  { id: 'SR-DEPT-044', name: 'Maintenance', type: 'Support', floor: 'Services Block', phoneExt: '401', status: 'Active', color: '#F97316' },
  { id: 'SR-DEPT-045', name: 'Housekeeping', type: 'Support', floor: 'Services Block', phoneExt: '402', status: 'Active', color: '#22C55E' },
  { id: 'SR-DEPT-046', name: 'Security', type: 'Support', floor: 'Ground Floor', phoneExt: '403', status: 'Active', color: '#111827' }
];

const APP_SUPER_ADMIN_PERMISSIONS = { dashboard: 'none', patients: 'none', appointments: 'none', billing: 'none', gstBilling: 'none', pharmacy: 'none', services: 'none', labs: 'none', beds: 'none', surgeries: 'none', hr: 'none', settings: 'full', reports: 'full' };
const FULL_ACCESS_PERMISSIONS = { dashboard: 'full', patients: 'full', appointments: 'full', billing: 'full', gstBilling: 'full', pharmacy: 'full', services: 'full', labs: 'full', beds: 'full', surgeries: 'full', hr: 'full', settings: 'full', reports: 'full' };
const CONSULTANCY_PERMISSIONS = { dashboard: 'none', patients: 'edit', appointments: 'edit', billing: 'none', gstBilling: 'none', pharmacy: 'order', services: 'order', labs: 'order', beds: 'view', surgeries: 'order', hr: 'none', settings: 'none', reports: 'view' };
const NURSING_PERMISSIONS = { dashboard: 'none', patients: 'edit', appointments: 'view', billing: 'none', gstBilling: 'none', pharmacy: 'view', services: 'view', labs: 'view', beds: 'edit', surgeries: 'view', hr: 'none', settings: 'none', reports: 'none' };
const PHARMACY_PERMISSIONS = { dashboard: 'none', patients: 'view', appointments: 'none', billing: 'none', gstBilling: 'none', pharmacy: 'full', services: 'none', labs: 'none', beds: 'none', surgeries: 'none', hr: 'none', settings: 'none', reports: 'none' };
const LAB_PERMISSIONS = { dashboard: 'none', patients: 'view', appointments: 'none', billing: 'none', gstBilling: 'none', pharmacy: 'none', services: 'full', labs: 'full', beds: 'none', surgeries: 'none', hr: 'none', settings: 'none', reports: 'none' };
const FRONT_DESK_PERMISSIONS = { dashboard: 'none', patients: 'edit', appointments: 'edit', billing: 'edit', gstBilling: 'edit', pharmacy: 'none', services: 'view', labs: 'view', beds: 'view', surgeries: 'none', hr: 'none', settings: 'none', reports: 'none' };
const HR_PERMISSIONS = { dashboard: 'view', patients: 'none', appointments: 'none', billing: 'none', gstBilling: 'none', pharmacy: 'none', services: 'none', labs: 'none', beds: 'none', surgeries: 'none', hr: 'full', settings: 'view', reports: 'view' };
const MAINTENANCE_PERMISSIONS = { dashboard: 'view', patients: 'none', appointments: 'none', billing: 'none', gstBilling: 'none', pharmacy: 'none', services: 'view', labs: 'view', beds: 'edit', surgeries: 'none', hr: 'none', settings: 'none', reports: 'view' };
const DEFAULT_ROLE_PERMISSIONS = {
  'App Super Admin': APP_SUPER_ADMIN_PERMISSIONS,
  'Super Admin': FULL_ACCESS_PERMISSIONS,
  'Admin': FULL_ACCESS_PERMISSIONS,
  'Consultancy': CONSULTANCY_PERMISSIONS,
  'Nursing': NURSING_PERMISSIONS,
  'Pharmacy': PHARMACY_PERMISSIONS,
  'Lab': LAB_PERMISSIONS,
  'Front Desk': FRONT_DESK_PERMISSIONS,
  'Human Resources': HR_PERMISSIONS,
  'Maintenance': MAINTENANCE_PERMISSIONS,
  'Chief Medical Officer': CONSULTANCY_PERMISSIONS,
  'IT Manager': FULL_ACCESS_PERMISSIONS,
  'HR Manager': HR_PERMISSIONS,
  'Senior Consultant': CONSULTANCY_PERMISSIONS,
  'Doctor': CONSULTANCY_PERMISSIONS,
  'Senior Doctor': CONSULTANCY_PERMISSIONS,
  'Junior Doctor': CONSULTANCY_PERMISSIONS,
  'Head Nurse': NURSING_PERMISSIONS,
  'Nurse': NURSING_PERMISSIONS,
  'Pharmacist': PHARMACY_PERMISSIONS,
  'Lab Technician': LAB_PERMISSIONS,
  'Receptionist': FRONT_DESK_PERMISSIONS,
  'Ward In-charge': NURSING_PERMISSIONS,
  'Biomedical Engineer': MAINTENANCE_PERMISSIONS,
  'Clinical': CONSULTANCY_PERMISSIONS
};

const ROLE_PERMISSION_PROFILE = {
  'Chief Medical Officer': 'Consultancy',
  'Senior Consultant': 'Consultancy',
  Doctor: 'Consultancy',
  'Senior Doctor': 'Consultancy',
  'Junior Doctor': 'Consultancy',
  Clinical: 'Consultancy',
  'Head Nurse': 'Nursing',
  Nurse: 'Nursing',
  'Ward In-charge': 'Nursing',
  Pharmacist: 'Pharmacy',
  'Lab Technician': 'Lab',
  Receptionist: 'Front Desk',
  'HR Manager': 'Human Resources',
  'Biomedical Engineer': 'Maintenance'
};

function resolvePermissionProfile(role) {
  const normalized = String(role || 'Front Desk').trim();
  return ROLE_PERMISSION_PROFILE[normalized] || normalized;
}

const defaultAdmin = DEMO_ADMIN_ENABLED && DEMO_ADMIN_PASSWORD
  ? {
      id: 'SR-ADMIN-001',
      name: 'System Administrator',
      email: DEMO_ADMIN_EMAIL,
      password: DEMO_ADMIN_PASSWORD,
      role: 'Super Admin',
      status: 'active',
      joinDate: new Date().toISOString().slice(0, 10),
      avatar: ''
    }
  : null;

const SYSTEM_ACTOR = {
  id: 'SYSTEM',
  name: 'System'
};

const PLATFORM_ADMIN_USER = {
  id: 'APP-SUPER-001',
  name: 'App Super Admin',
  email: PLATFORM_ADMIN_EMAIL,
  role: 'App Super Admin',
  status: 'active',
  joinDate: '2026-04-19',
  isPlatformAdmin: true
};

const PASSWORD_HASH_PREFIX = 'scrypt$';

function hashPassword(password) {
  const normalized = String(password || '').trim();
  if (!normalized) return '';
  const salt = crypto.randomBytes(16).toString('hex');
  const derivedKey = crypto.scryptSync(normalized, salt, 64).toString('hex');
  return `${PASSWORD_HASH_PREFIX}${salt}$${derivedKey}`;
}

function isPasswordHash(value) {
  return String(value || '').startsWith(PASSWORD_HASH_PREFIX);
}

function verifyPassword(storedValue, candidatePassword) {
  const candidate = String(candidatePassword || '').trim();
  const stored = String(storedValue || '').trim();
  if (!stored || !candidate) return false;
  if (!isPasswordHash(stored)) {
    return stored === candidate;
  }
  const [, encoded] = stored.split(PASSWORD_HASH_PREFIX);
  const [salt, expectedHex] = String(encoded || '').split('$');
  if (!salt || !expectedHex) return false;
  const candidateBuffer = crypto.scryptSync(candidate, salt, 64);
  const expectedBuffer = Buffer.from(expectedHex, 'hex');
  if (candidateBuffer.length !== expectedBuffer.length) return false;
  return crypto.timingSafeEqual(candidateBuffer, expectedBuffer);
}

function normalizeStoredPasswordRecord(record, rawPassword) {
  if (!record || typeof record !== 'object') return record;
  const next = { ...record };

  if (rawPassword !== undefined) {
    const normalized = String(rawPassword || '').trim();
    delete next.password;
    if (!normalized) {
      delete next.passwordHash;
      return next;
    }
    next.passwordHash = hashPassword(normalized);
    return next;
  }

  if (isPasswordHash(next.passwordHash)) {
    delete next.password;
    return next;
  }

  const legacyPassword = String(next.password || '').trim();
  if (!legacyPassword) {
    delete next.password;
    return next;
  }

  next.passwordHash = hashPassword(legacyPassword);
  delete next.password;
  return next;
}

const DEFAULT_TENANT_ID = 'TNT-DEFAULT';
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

function nowIso() {
  return new Date().toISOString();
}

function normalizeTenantId(tenantId) {
  const normalized = String(tenantId || '').trim();
  return normalized || DEFAULT_TENANT_ID;
}

function isPlatformUser(user) {
  return Boolean(user?.isPlatformAdmin || user?.role === 'App Super Admin');
}

function getTenantIdForUser(user) {
  if (!user || isPlatformUser(user)) return null;
  return normalizeTenantId(user.tenantId);
}

function isTenantScopedCollection(key) {
  return TENANT_SCOPED_COLLECTIONS.has(String(key || '').trim());
}

function matchesTenant(record, tenantId) {
  if (!tenantId) return true;
  const recordTenantId = String(record?.tenantId || '').trim();
  if (!recordTenantId) {
    return tenantId === DEFAULT_TENANT_ID;
  }
  return recordTenantId === tenantId;
}

function withTenant(record, tenantId) {
  if (!tenantId || !record || typeof record !== 'object') return record;
  return { ...record, tenantId };
}

function canonicalPerformanceDepartmentName(name) {
  const normalized = String(name || '').trim().toLowerCase();
  if (!normalized || ['laboratory', 'lab', 'pharmacy', 'hr', 'human resources', 'maintenance'].includes(normalized)) return null;
  if (['surgery', 'general surgery', 'operation theatre', 'ot'].includes(normalized)) return 'General Surgery';
  if (['obgyn', 'obstetrics', 'obstetrics & gynecology', 'obstetrics and gynecology', 'gynaecology', 'gynecology'].includes(normalized)) return 'OBGYN';
  if (normalized === 'er' || normalized === 'emergency department') return 'Emergency';
  if (normalized === 'critical care') return 'ICU';
  return String(name || '').trim();
}

function isPerformanceClinicalDepartment(department) {
  return department?.status === 'Active'
    && department?.type === 'Clinical'
    && Boolean(canonicalPerformanceDepartmentName(department.name));
}

function mergeDepartmentDefaults(departments) {
  const existingDepartments = Array.isArray(departments) ? departments : [];
  const existingNames = new Set(existingDepartments.map((dept) => String(dept?.name || '').trim().toLowerCase()).filter(Boolean));
  return [
    ...existingDepartments,
    ...DEFAULT_DEPARTMENTS.filter((dept) => !existingNames.has(String(dept.name || '').trim().toLowerCase()))
  ];
}

function getTenantCollection(state, key, tenantId) {
  const records = Array.isArray(state[key]) ? state[key] : [];
  if (!isTenantScopedCollection(key) || !tenantId) return records;
  return records.filter((record) => matchesTenant(record, tenantId));
}

function upsertTenantCollectionRecord(state, key, record, tenantId) {
  const nextRecord = isTenantScopedCollection(key) ? withTenant(record, tenantId) : record;
  const records = Array.isArray(state[key]) ? state[key] : [];
  const recordId = nextRecord?.id;
  if (!recordId) {
    state[key] = [nextRecord, ...records];
    return nextRecord;
  }
  const nextRecords = records.filter((entry) => !(String(entry?.id || '') === String(recordId) && matchesTenant(entry, tenantId)));
  state[key] = [nextRecord, ...nextRecords];
  return nextRecord;
}

function updateTenantCollectionRecord(state, key, recordId, updater, tenantId) {
  const records = Array.isArray(state[key]) ? state[key] : [];
  let found = null;
  state[key] = records.map((entry) => {
    if (String(entry?.id || '') !== String(recordId) || !matchesTenant(entry, tenantId)) return entry;
    found = withTenant(updater(entry), tenantId);
    return found;
  });
  return found;
}

function deleteTenantCollectionRecord(state, key, recordId, tenantId) {
  const records = Array.isArray(state[key]) ? state[key] : [];
  let removed = null;
  state[key] = records.filter((entry) => {
    const shouldRemove = String(entry?.id || '') === String(recordId) && matchesTenant(entry, tenantId);
    if (shouldRemove) removed = entry;
    return !shouldRemove;
  });
  return removed;
}

function getLegacySingletonFallback(state, key) {
  if (key === 'departments') return DEFAULT_DEPARTMENTS;
  if (key === 'globalPermissions') return DEFAULT_ROLE_PERMISSIONS;
  return state[key];
}

function getTenantStateBucket(state, tenantId, createIfMissing = false) {
  const scopedTenantId = normalizeTenantId(tenantId);
  if (!state.tenantState || typeof state.tenantState !== 'object') {
    if (!createIfMissing) return null;
    state.tenantState = {};
  }
  if (!state.tenantState[scopedTenantId] && createIfMissing) {
    state.tenantState[scopedTenantId] = {};
  }
  return state.tenantState[scopedTenantId] || null;
}

function getTenantSingleton(state, tenantId, key, fallbackValue) {
  const bucket = getTenantStateBucket(state, tenantId, false);
  const scopedValue = bucket && Object.prototype.hasOwnProperty.call(bucket, key) ? bucket[key] : undefined;
  if (scopedValue !== undefined) {
    return scopedValue;
  }
  const legacyValue = getLegacySingletonFallback(state, key);
  if (legacyValue !== undefined) {
    return legacyValue;
  }
  return fallbackValue;
}

function hasTenantSingleton(state, tenantId, key) {
  const bucket = getTenantStateBucket(state, tenantId, false);
  return Boolean(bucket && Object.prototype.hasOwnProperty.call(bucket, key));
}

function setTenantSingleton(state, tenantId, key, value) {
  const bucket = getTenantStateBucket(state, tenantId, true);
  bucket[key] = value;
  if (normalizeTenantId(tenantId) === DEFAULT_TENANT_ID) {
    state[key] = value;
  }
  return value;
}

function buildTenantStateView(state, tenantId) {
  if (!tenantId) return state;
  const tenantState = { ...state };
  for (const key of TENANT_SCOPED_COLLECTIONS) {
    tenantState[key] = getTenantCollection(state, key, tenantId);
  }
  for (const key of TENANT_SINGLETON_KEYS) {
    tenantState[key] = getTenantSingleton(state, tenantId, key, defaultState()[key]);
  }
  return tenantState;
}

function getSessionToken(req) {
  const cookieToken = getCookie(req, 'hitas_session');
  if (cookieToken) {
    return cookieToken;
  }
  const authHeader = String(req.headers.authorization || '').trim();
  if (authHeader.toLowerCase().startsWith('bearer ')) {
    return authHeader.slice(7).trim();
  }
  return String(req.headers['x-hitas-session'] || '').trim();
}

function parseCookies(req) {
  const header = String(req.headers.cookie || '');
  const cookies = {};
  if (!header) return cookies;
  for (const part of header.split(';')) {
    const [rawName, ...rawValue] = part.split('=');
    const name = String(rawName || '').trim();
    if (!name) continue;
    cookies[name] = decodeURIComponent(rawValue.join('=').trim());
  }
  return cookies;
}

function getCookie(req, name) {
  return parseCookies(req)[name] || '';
}

function buildSessionCookie(token, maxAgeSeconds = 60 * 60 * 12) {
  const parts = [
    `hitas_session=${encodeURIComponent(String(token || ''))}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${maxAgeSeconds}`
  ];
  if (IS_PRODUCTION) {
    parts.push('Secure');
  }
  return parts.join('; ');
}

function clearSessionCookie() {
  const parts = [
    'hitas_session=',
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    'Max-Age=0'
  ];
  if (IS_PRODUCTION) {
    parts.push('Secure');
  }
  return parts.join('; ');
}

function createSessionToken() {
  return `sess_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

function defaultState() {
  return {
    currentUser: null,
    sessions: [],
    tenantState: {},
    subscription: {
      plan: 'explore',
      status: 'inactive',
      businessLine: 'healthcare',
      healthcareProducts: ['hospital'],
      seatCount: 5,
      paymentLink: '',
      createdAt: nowIso()
    },
    platformTenants: [],
    staff: [],
    wards: [],
    operationTheatres: [],
    patients: [],
    drugs: [],
    appointments: [],
    admins: defaultAdmin ? [defaultAdmin] : [],
    accessRequests: [],
    userInvites: [],
    departments: DEFAULT_DEPARTMENTS,
    hospitalConfig: {
      name: 'Shishuraksha Hospital',
      hospitalCode: 'SR',
      subtitle: 'Pediatric & Women Care',
      address: '',
      phone: '',
      email: '',
      gstin: '',
      logo: null,
      primaryColor: '#10B981',
      accentColor: '#E91E6D',
      gradientStartColor: '#10B981',
      gradientEndColor: '#3B82F6',
      gradientUseSecondColor: true,
      gradientSyncWithBrand: false,
      sidebarDesign: 'gradient-bleed',
      disableShadows: true,
      contact: ''
    },
    leaveRequests: [],
    labResults: [],
    labOrders: [],
    pharmacyOrders: [],
    pharmacyReturns: [],
    purchaseOrders: [],
    consultations: [],
    invoices: [],
    surgeries: [],
    unbilledCharges: [],
    ledgerTransactions: [],
    hospitalAssets: [],
    tasks: [],
    globalPermissions: DEFAULT_ROLE_PERMISSIONS,
    auditLogs: [],
    attendance: [],
    staffDocuments: {},
    salaryStructures: {},
    payrollHistory: [],
    systemAlerts: [],
    performanceTrendData: [],
    tariffMaster: [],
    surgeryTemplates: [],
    surgeryTemplateMeta: { favorites: [], recent: [] },
    labTemplates: [],
    labTemplateMeta: { favorites: [], recent: [] }
  };
}

function ensureDataDir() {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

function readState() {
  ensureDataDir();
  if (!fs.existsSync(STATE_FILE)) {
    const seeded = defaultState();
    fs.writeFileSync(STATE_FILE, JSON.stringify(seeded, null, 2));
    return seeded;
  }
  try {
    const parsed = JSON.parse(fs.readFileSync(STATE_FILE, 'utf8'));
    return normalizeState(parsed);
  } catch (error) {
    const fallback = defaultState();
    fs.writeFileSync(STATE_FILE, JSON.stringify(fallback, null, 2));
    return fallback;
  }
}

function writeState(nextState) {
  ensureDataDir();
  const normalized = normalizeState(nextState);
  fs.writeFileSync(STATE_FILE, JSON.stringify(normalized, null, 2));
  if (db.isDbEnabled()) {
    syncStateToDatabase(normalized).catch((error) => {
      console.error('Background database sync failed:', error.message || error);
    });
  }
  return normalized;
}

async function syncStateToDatabase(state) {
  const tenantState = state.tenantState && typeof state.tenantState === 'object' ? state.tenantState : {};
  const tenantIds = new Set([
    DEFAULT_TENANT_ID,
    ...Object.keys(tenantState),
    ...(state.platformTenants || []).map((tenant) => normalizeTenantId(tenant.id))
  ]);

  for (const tenantId of tenantIds) {
    for (const key of TENANT_SINGLETON_KEYS) {
      const isDefaultTenant = normalizeTenantId(tenantId) === DEFAULT_TENANT_ID;
      if (!isDefaultTenant && !hasTenantSingleton(state, tenantId, key)) continue;
      await db.setSingleton(`${tenantId}:${key}`, getTenantSingleton(state, tenantId, key, null));
    }
  }

  for (const session of state.sessions || []) await db.upsertRecord('sessions', session);

  for (const patient of state.patients || []) await db.upsertPatient(patient, patient.tenantId);
  for (const appointment of state.appointments || []) await db.upsertAppointment(appointment, appointment.tenantId);
  for (const drug of state.drugs || []) await db.upsertDrug(drug, drug.tenantId);
  for (const order of state.labOrders || []) await db.upsertLabOrder(order, order.tenantId);
  for (const order of state.pharmacyOrders || []) await db.upsertPharmacyOrder(order, order.tenantId);
  for (const charge of state.unbilledCharges || []) await db.upsertUnbilledCharge(charge, charge.tenantId);
  for (const invoice of state.invoices || []) await db.createInvoice(invoice, invoice.tenantId);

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
    platformTenants: state.platformTenants || [],
    tariffMaster: state.tariffMaster || [],
    surgeryTemplates: state.surgeryTemplates || [],
    labTemplates: state.labTemplates || [],
    auditLogs: state.auditLogs || []
  };

  for (const [collection, records] of Object.entries(genericCollections)) {
    for (const record of records) {
      await db.upsertRecord(collection, record, record?.tenantId);
    }
  }
}

function readPreferences() {
  ensureDataDir();
  if (!fs.existsSync(PREFERENCES_FILE)) {
    fs.writeFileSync(PREFERENCES_FILE, JSON.stringify({}, null, 2));
    return {};
  }
  try {
    const parsed = JSON.parse(fs.readFileSync(PREFERENCES_FILE, 'utf8'));
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch (error) {
    fs.writeFileSync(PREFERENCES_FILE, JSON.stringify({}, null, 2));
    return {};
  }
}

function writePreferences(nextPreferences) {
  ensureDataDir();
  const safePreferences = nextPreferences && typeof nextPreferences === 'object' ? nextPreferences : {};
  fs.writeFileSync(PREFERENCES_FILE, JSON.stringify(safePreferences, null, 2));
  return safePreferences;
}

function readTenantPreferences(tenantId) {
  const preferences = readPreferences();
  const scopedTenantId = normalizeTenantId(tenantId);
  return preferences[scopedTenantId] && typeof preferences[scopedTenantId] === 'object'
    ? preferences[scopedTenantId]
    : {};
}

function writeTenantPreference(tenantId, key, value) {
  const preferences = readPreferences();
  const scopedTenantId = normalizeTenantId(tenantId);
  const bucket = preferences[scopedTenantId] && typeof preferences[scopedTenantId] === 'object'
    ? preferences[scopedTenantId]
    : {};
  bucket[key] = value;
  preferences[scopedTenantId] = bucket;
  writePreferences(preferences);
  return bucket[key];
}

function attachRequestContext(state, requestContext) {
  Object.defineProperty(state, '__requestContext', {
    value: requestContext,
    enumerable: false,
    configurable: true
  });
  return state;
}

async function getSessionRecord(state, token) {
  if (!token) return null;
  if (db.isDbEnabled()) {
    return await db.getRecord('sessions', token);
  }
  return (state.sessions || []).find((session) => session.token === token) || null;
}

async function upsertSessionRecord(state, session) {
  if (db.isDbEnabled()) {
    await db.upsertRecord('sessions', session);
  }
  state.sessions = [session, ...(state.sessions || []).filter((entry) => entry.token !== session.token)];
  return session;
}

async function deleteSessionRecord(state, token) {
  if (!token) return null;
  if (db.isDbEnabled()) {
    await db.deleteRecord('sessions', token);
  }
  const existing = (state.sessions || []).find((session) => session.token === token) || null;
  state.sessions = (state.sessions || []).filter((session) => session.token !== token);
  return existing;
}

async function buildRequestContext(req, state) {
  const token = getSessionToken(req);
  const session = await getSessionRecord(state, token);
  const user = session && session.user ? sanitizeUser(session.user) : null;
  const tenantId = getTenantIdForUser(user);
  return {
    token,
    session,
    user,
    tenantId,
    tenantStatus: await getTenantLifecycleStatus(state, tenantId)
  };
}

function normalizeState(rawState) {
  const merged = { ...defaultState(), ...(rawState || {}) };
  merged.sessions = Array.isArray(merged.sessions) ? merged.sessions : [];
  merged.tenantState = merged.tenantState && typeof merged.tenantState === 'object' ? merged.tenantState : {};
  merged.admins = Array.isArray(merged.admins) && merged.admins.length > 0
    ? merged.admins.map((admin) => normalizeStoredPasswordRecord(admin))
    : (defaultAdmin ? [defaultAdmin] : []);
  merged.departments = mergeDepartmentDefaults(merged.departments);
  merged.globalPermissions = merged.globalPermissions || DEFAULT_ROLE_PERMISSIONS;
  merged.patients = Array.isArray(merged.patients) ? merged.patients : [];
  merged.appointments = Array.isArray(merged.appointments) ? merged.appointments : [];
  merged.auditLogs = Array.isArray(merged.auditLogs) ? merged.auditLogs : [];
  merged.platformTenants = Array.isArray(merged.platformTenants) ? merged.platformTenants : [];
  return merged;
}

function ensureDirectory(dirPath) {
  fs.mkdirSync(dirPath, { recursive: true });
}

function tenantFileDirectory(tenantId, bucket) {
  return path.join(FILES_DIR, normalizeTenantId(tenantId), bucket);
}

function parseDataUrl(dataUrl) {
  const raw = String(dataUrl || '').trim();
  const match = raw.match(/^data:([^;,]+)?(?:;charset=[^;,]+)?;base64,(.+)$/i);
  if (!match) return null;
  return {
    mimeType: String(match[1] || 'application/octet-stream').trim().toLowerCase(),
    buffer: Buffer.from(match[2], 'base64')
  };
}

function extensionForMimeType(mimeType) {
  const normalized = String(mimeType || '').trim().toLowerCase();
  if (normalized === 'application/pdf') return '.pdf';
  if (normalized === 'image/png') return '.png';
  if (normalized === 'image/jpeg') return '.jpg';
  if (normalized === 'image/webp') return '.webp';
  if (normalized === 'image/gif') return '.gif';
  if (normalized === 'text/plain') return '.txt';
  return '';
}

function writeTenantFile(tenantId, bucket, fileId, dataUrl, mimeTypeHint) {
  const parsed = parseDataUrl(dataUrl);
  if (!parsed) {
    throw new Error('Invalid file payload.');
  }
  const mimeType = mimeTypeHint || parsed.mimeType || 'application/octet-stream';
  const dir = tenantFileDirectory(tenantId, bucket);
  ensureDirectory(dir);
  const filename = `${String(fileId || createSessionToken()).trim()}${extensionForMimeType(mimeType)}`;
  const absolutePath = path.join(dir, filename);
  fs.writeFileSync(absolutePath, parsed.buffer);
  return {
    mimeType,
    sizeBytes: parsed.buffer.length,
    contentPath: path.relative(DATA_DIR, absolutePath).replace(/\\/g, '/')
  };
}

function absoluteStoredPath(contentPath) {
  return path.resolve(DATA_DIR, String(contentPath || '').replace(/\//g, path.sep));
}

function getPatientDocumentsByPatientId(state, tenantId) {
  return { ...(getTenantSingleton(state, tenantId, 'patientDocuments', {}) || {}) };
}

function setPatientDocumentsByPatientId(state, tenantId, documentsByPatientId) {
  return setTenantSingleton(state, tenantId, 'patientDocuments', documentsByPatientId);
}

function getPatientDocumentEntries(state, tenantId, patientId) {
  const bucket = getPatientDocumentsByPatientId(state, tenantId);
  return Array.isArray(bucket[patientId]) ? bucket[patientId] : [];
}

function buildPatientDocumentResponse(document, patientId) {
  if (!document) return null;
  return {
    ...document,
    patientId,
    fileUrl: `/api/patient-documents/${encodeURIComponent(String(document.id || ''))}/content`
  };
}

function findPatientDocument(state, tenantId, documentId) {
  const bucket = getPatientDocumentsByPatientId(state, tenantId);
  for (const [patientId, documents] of Object.entries(bucket)) {
    const found = (Array.isArray(documents) ? documents : []).find((entry) => String(entry?.id || '') === String(documentId || ''));
    if (found) {
      return { patientId, document: found };
    }
  }
  return null;
}

function getStaffDocumentsByStaffId(state, tenantId) {
  return { ...(getTenantSingleton(state, tenantId, 'staffDocuments', {}) || {}) };
}

function setStaffDocumentsByStaffId(state, tenantId, documentsByStaffId) {
  return setTenantSingleton(state, tenantId, 'staffDocuments', documentsByStaffId);
}

function getStaffDocumentEntries(state, tenantId, staffId) {
  const bucket = getStaffDocumentsByStaffId(state, tenantId);
  return Array.isArray(bucket[staffId]) ? bucket[staffId] : [];
}

function buildStaffDocumentResponse(document, staffId) {
  if (!document) return null;
  return {
    ...document,
    staffId,
    fileUrl: `/api/staff-documents/${encodeURIComponent(String(document.id || ''))}/content`
  };
}

function normalizeStaffDocumentsResponse(staffDocuments) {
  const source = staffDocuments && typeof staffDocuments === 'object' ? staffDocuments : {};
  return Object.fromEntries(
    Object.entries(source).map(([staffId, documents]) => [
      staffId,
      (Array.isArray(documents) ? documents : [])
        .map((document) => buildStaffDocumentResponse(document, staffId))
        .filter(Boolean)
    ])
  );
}

function findStaffDocument(state, tenantId, documentId) {
  const bucket = getStaffDocumentsByStaffId(state, tenantId);
  for (const [staffId, documents] of Object.entries(bucket)) {
    const found = (Array.isArray(documents) ? documents : []).find((entry) => String(entry?.id || '') === String(documentId || ''));
    if (found) {
      return { staffId, document: found };
    }
  }
  return null;
}

function buildHospitalConfigResponse(config) {
  if (!config || typeof config !== 'object') return config;
  const next = { ...config };
  if (String(next.logoPath || '').trim()) {
    next.logo = '/api/hospital-logo/content';
  }
  return next;
}

function buildTenantHospitalConfig(tenant, currentConfig) {
  const sourceTenant = tenant && typeof tenant === 'object' ? tenant : {};
  const sourceConfig = currentConfig && typeof currentConfig === 'object' ? currentConfig : {};
  const normalizedTenant = normalizePlatformTenant(sourceTenant);
  return {
    ...sourceConfig,
    name: normalizedTenant.name,
    hospitalCode: normalizedTenant.code,
    phone: normalizedTenant.contactPhone || sourceConfig.phone || '',
    email: normalizedTenant.contactEmail || sourceConfig.email || '',
    gstin: normalizedTenant.gstin || sourceConfig.gstin || '',
    contact: normalizedTenant.contactPhone || sourceConfig.contact || '',
    logo: normalizedTenant.logo || sourceConfig.logo || null
  };
}

async function syncTenantHospitalConfig(state, tenant) {
  const normalizedTenant = normalizePlatformTenant(tenant);
  const tenantId = normalizeTenantId(normalizedTenant.id);
  if (tenantId === DEFAULT_TENANT_ID) return state.hospitalConfig || {};
  const currentConfig = getTenantSingleton(state, tenantId, 'hospitalConfig', {});
  const nextConfig = buildTenantHospitalConfig(normalizedTenant, currentConfig);
  setTenantSingleton(state, tenantId, 'hospitalConfig', nextConfig);
  if (db.isDbEnabled()) {
    await db.setSingleton(`${tenantId}:hospitalConfig`, nextConfig);
  }
  return nextConfig;
}

function resolveTenantHospitalConfig(state, tenantId, config) {
  const normalizedTenantId = normalizeTenantId(tenantId);
  if (normalizedTenantId === DEFAULT_TENANT_ID) {
    return buildHospitalConfigResponse(config || state.hospitalConfig || {});
  }
  const tenant = (state.platformTenants || []).find((entry) => normalizeTenantId(entry?.id) === normalizedTenantId);
  if (!tenant) {
    return buildHospitalConfigResponse(config || {});
  }
  return buildHospitalConfigResponse(buildTenantHospitalConfig(tenant, config));
}

function cleanupStoredFile(contentPath) {
  const absolutePath = absoluteStoredPath(contentPath);
  if (fs.existsSync(absolutePath) && fs.statSync(absolutePath).isFile()) {
    fs.unlinkSync(absolutePath);
  }
}

function buildStaffResponse(staff) {
  if (!staff || typeof staff !== 'object') return staff;
  const next = { ...staff };
  if (String(next.avatarPath || '').trim()) {
    next.avatar = `/api/staff/${encodeURIComponent(String(next.id || ''))}/avatar/content`;
  }
  return next;
}

function normalizeStaffListResponse(staffList) {
  return Array.isArray(staffList) ? staffList.map((staff) => buildStaffResponse(staff)) : [];
}

function isBlockedTenantStatus(status) {
  return ['suspended', 'deleted'].includes(String(status || '').trim().toLowerCase());
}

function tenantStatusErrorMessage(status) {
  return String(status || '').trim().toLowerCase() === 'deleted'
    ? 'This tenant has been deleted.'
    : 'This tenant is suspended.';
}

async function getStoredPlatformTenant(state, tenantId) {
  const normalizedTenantId = normalizeTenantId(tenantId);
  if (!normalizedTenantId) return null;
  if (normalizedTenantId === DEFAULT_TENANT_ID) {
    return getDefaultPlatformTenant(state);
  }
  const records = db.isDbEnabled()
    ? await db.listRecords('platformTenants')
    : (state.platformTenants || []);
  const found = (records || []).find((tenant) => normalizeTenantId(tenant?.id) === normalizedTenantId);
  return found ? normalizePlatformTenant(found) : null;
}

async function getTenantLifecycleStatus(state, tenantId) {
  if (!tenantId) return null;
  const tenant = await getStoredPlatformTenant(state, tenantId);
  return tenant?.status || 'active';
}

async function removeTenantSessions(state, tenantId) {
  const normalizedTenantId = normalizeTenantId(tenantId);
  if (db.isDbEnabled()) {
    await db.query(
      `delete from app_records
        where collection = 'sessions'
          and coalesce(payload->'user'->>'tenantId', '') = $1`,
      [normalizedTenantId]
    );
  }
  state.sessions = (state.sessions || []).filter((session) => normalizeTenantId(session?.user?.tenantId) !== normalizedTenantId);
}

function purgeTenantStateData(state, tenantId) {
  const normalizedTenantId = normalizeTenantId(tenantId);
  const tenantScopedKeys = [
    ...Array.from(TENANT_SCOPED_COLLECTIONS),
    'patients',
    'appointments',
    'drugs',
    'labOrders',
    'pharmacyOrders',
    'unbilledCharges',
    'invoices'
  ];
  for (const key of tenantScopedKeys) {
    if (!Array.isArray(state[key])) continue;
    state[key] = state[key].filter((record) => !matchesTenant(record, normalizedTenantId));
  }
  if (state.tenantState && typeof state.tenantState === 'object') {
    delete state.tenantState[normalizedTenantId];
  }
}

function removeTenantFiles(tenantId) {
  const normalizedTenantId = normalizeTenantId(tenantId);
  fs.rmSync(path.join(FILES_DIR, normalizedTenantId), { recursive: true, force: true });
}

async function purgeTenantDatabaseData(tenantId) {
  const normalizedTenantId = normalizeTenantId(tenantId);
  await db.query(`delete from invoice_items where tenant_id = $1`, [normalizedTenantId]);
  await db.query(`delete from invoices where tenant_id = $1`, [normalizedTenantId]);
  await db.query(`delete from unbilled_charges where tenant_id = $1`, [normalizedTenantId]);
  await db.query(`delete from pharmacy_orders where tenant_id = $1`, [normalizedTenantId]);
  await db.query(`delete from lab_orders where tenant_id = $1`, [normalizedTenantId]);
  await db.query(`delete from drugs where tenant_id = $1`, [normalizedTenantId]);
  await db.query(`delete from appointments where tenant_id = $1`, [normalizedTenantId]);
  await db.query(`delete from patients where tenant_id = $1`, [normalizedTenantId]);
  await db.query(`delete from app_records where tenant_id = $1`, [normalizedTenantId]);
  await db.query(`delete from app_singletons where key like $1`, [`${normalizedTenantId}:%`]);
}

async function cleanupTenantLifecycleResources(state, tenantId) {
  await removeTenantSessions(state, tenantId);
  removeTenantFiles(tenantId);
  if (db.isDbEnabled()) {
    await purgeTenantDatabaseData(tenantId);
    return;
  }
  purgeTenantStateData(state, tenantId);
}

function sendJson(res, statusCode, payload) {
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET,POST,PATCH,PUT,DELETE,OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Hitas-Session'
  });
  res.end(JSON.stringify(payload));
}

function sendNoContent(res) {
  res.writeHead(204, {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET,POST,PATCH,PUT,DELETE,OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Hitas-Session'
  });
  res.end();
}

function sendText(res, statusCode, contentType, body) {
  res.writeHead(statusCode, {
    'Content-Type': `${contentType}; charset=utf-8`,
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET,POST,PATCH,PUT,DELETE,OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Hitas-Session'
  });
  res.end(body);
}

function sendJsonWithCookie(res, statusCode, payload, cookieValue) {
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET,POST,PATCH,PUT,DELETE,OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Hitas-Session',
    'Set-Cookie': cookieValue
  });
  res.end(JSON.stringify(payload));
}

function sendNoContentWithCookie(res, cookieValue) {
  res.writeHead(204, {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET,POST,PATCH,PUT,DELETE,OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Hitas-Session',
    'Set-Cookie': cookieValue
  });
  res.end();
}

function getContentType(filePath) {
  const ext = path.extname(filePath).toLowerCase();
  switch (ext) {
    case '.html':
      return 'text/html';
    case '.js':
      return 'application/javascript';
    case '.css':
      return 'text/css';
    case '.json':
      return 'application/json';
    case '.svg':
      return 'image/svg+xml';
    case '.png':
      return 'image/png';
    case '.jpg':
    case '.jpeg':
      return 'image/jpeg';
    case '.webp':
      return 'image/webp';
    case '.ico':
      return 'image/x-icon';
    case '.map':
      return 'application/json';
    case '.woff':
      return 'font/woff';
    case '.woff2':
      return 'font/woff2';
    case '.ttf':
      return 'font/ttf';
    default:
      return 'application/octet-stream';
  }
}

function normalizeStaticPath(pathname) {
  const decoded = decodeURIComponent(pathname || '/');
  const relative = decoded === '/' ? 'index.html' : decoded.replace(/^\/+/, '');
  const fullPath = path.resolve(DIST_DIR, relative);
  return fullPath.startsWith(DIST_DIR) ? fullPath : null;
}

function sendFile(res, filePath, contentTypeOverride) {
  try {
    const contentType = contentTypeOverride || getContentType(filePath);
    const shouldCache = !String(contentType).includes('text/html');
    let cached = shouldCache ? STATIC_FILE_CACHE.get(filePath) : null;
    if (!cached) {
      const body = fs.readFileSync(filePath);
      cached = {
        body,
        contentType
      };
      if (shouldCache) {
        STATIC_FILE_CACHE.set(filePath, cached);
      }
    }
    res.writeHead(200, { 'Content-Type': contentType });
    res.end(cached.body);
    return true;
  } catch {
    return false;
  }
}

function parseBody(req) {
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk;
      if (raw.length > 2 * 1024 * 1024) {
        reject(new Error('Payload too large'));
      }
    });
    req.on('end', () => {
      if (!raw.trim()) {
        resolve({});
        return;
      }
      try {
        resolve(JSON.parse(raw));
      } catch (error) {
        reject(new Error('Invalid JSON body'));
      }
    });
    req.on('error', reject);
  });
}

function sanitizeUser(user) {
  if (!user) return null;
  const clone = { ...user };
  delete clone.password;
  delete clone.passwordHash;
  return clone;
}

function getAdminLoginId(admin) {
  const username = String(admin && admin.username ? admin.username : '').trim();
  if (username) return username;
  return String(admin && admin.email ? admin.email : '').trim().toLowerCase();
}

function findMatchingRootAdmin(state, admin) {
  const admins = state && Array.isArray(state.admins) ? state.admins : [];
  const adminId = String(admin && admin.id ? admin.id : '').trim();
  const adminEmail = String(admin && admin.email ? admin.email : '').trim().toLowerCase();
  return admins.find((entry) => {
    const entryId = String(entry && entry.id ? entry.id : '').trim();
    const entryEmail = String(entry && entry.email ? entry.email : '').trim().toLowerCase();
    return (adminId && entryId === adminId) || (adminEmail && entryEmail === adminEmail);
  }) || null;
}

function hydrateTenantAdminCredentials(state, admin) {
  const rootAdmin = findMatchingRootAdmin(state, admin);
  return {
    ...admin,
    username: String(admin && admin.username ? admin.username : rootAdmin && rootAdmin.username ? rootAdmin.username : '').trim(),
    password: String(admin && admin.password ? admin.password : rootAdmin && rootAdmin.password ? rootAdmin.password : '').trim(),
    passwordHash: String(
      admin && admin.passwordHash
        ? admin.passwordHash
        : rootAdmin && rootAdmin.passwordHash
          ? rootAdmin.passwordHash
          : ''
    ).trim()
  };
}

async function listTenantAdminUsersForAuth(state) {
  const tenants = await listPlatformTenants(state);
  const users = [];

  for (const tenant of tenants) {
    const tenantId = normalizeTenantId(tenant.id);
    const platformUsers = Array.isArray(tenant.adminUsers) ? tenant.adminUsers : [];
    const directUsers = db.isDbEnabled()
      ? await db.listRecords('admins', tenantId)
      : getTenantCollection(state, 'admins', tenantId);
    const mergedUsers = new Map();

    [...platformUsers, ...directUsers].forEach((admin) => {
      const email = String(admin && admin.email || '').trim().toLowerCase();
      const id = String(admin && admin.id || '').trim();
      const key = email || id;
      if (!key) return;
      mergedUsers.set(key, {
        ...mergedUsers.get(key),
        ...hydrateTenantAdminCredentials(state, admin),
        tenantId,
        tenantName: tenant.name,
        tenantCode: tenant.code,
        tenantStatus: tenant.status
      });
    });

    users.push(...Array.from(mergedUsers.values()));
  }

  return users;
}

function matchesUserPassword(user, candidatePassword) {
  return verifyPassword(user?.passwordHash || user?.password, candidatePassword);
}

function getTenantPasswordPolicy(state, tenantId) {
  const tenantConfig = tenantId ? resolveTenantHospitalConfig(state, tenantId, getTenantSingleton(state, tenantId, 'hospitalConfig', null)) : null;
  return tenantConfig?.securityPolicy || null;
}

function validatePasswordValue(password, minLength) {
  const normalized = String(password || '').trim();
  if (!normalized) return 'Password is required.';
  if (normalized.length < minLength) return `Password must be at least ${minLength} characters long.`;
  return null;
}

async function persistUserPasswordUpgrade(state, user, tenantId) {
  if (!user || !user.password || user.passwordHash) return normalizeStoredPasswordRecord(user);
  const normalized = normalizeStoredPasswordRecord(user);
  if (db.isDbEnabled()) {
    await db.upsertRecord('admins', normalized, tenantId);
  } else {
    updateTenantCollectionRecord(state, 'admins', normalized.id, () => normalized, tenantId);
    writeState(state);
  }
  return normalized;
}

async function persistTenantAdminPasswordUpgrade(state, user) {
  if (!user || !user.password || user.passwordHash || !user.tenantId) return normalizeStoredPasswordRecord(user);
  const tenants = await listPlatformTenants(state);
  const tenant = tenants.find((entry) => entry.id === user.tenantId);
  if (!tenant) return normalizeStoredPasswordRecord(user);
  const normalizedUser = normalizeStoredPasswordRecord(user);
  const adminUsers = (tenant.adminUsers || []).map((admin) => admin.id === normalizedUser.id ? {
    ...admin,
    passwordHash: normalizedUser.passwordHash,
    password: undefined,
    updatedAt: nowIso()
  } : admin);
  await savePlatformTenant(state, { ...tenant, adminUsers });
  if (!db.isDbEnabled()) {
    writeState(state);
  }
  return normalizedUser;
}

function createId(prefix, hospitalCode) {
  const safePrefix = String(prefix || 'ID').toUpperCase();
  const safeHospital = String(hospitalCode || 'SR').toUpperCase();
  const serial = Math.random().toString(36).slice(2, 8).toUpperCase();
  return `${safeHospital}-${safePrefix}-${serial}`;
}

function normalizeIdSegment(value, fallback) {
  const cleaned = String(value || '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');
  return cleaned || fallback;
}

function nextSimpleNumericId(values = []) {
  const matchingNumbers = values
    .map((value) => String(value || '').trim())
    .map((value) => {
      const match = value.match(/(\d+)$/);
      if (!match) return null;
      const parsed = Number.parseInt(match[1], 10);
      return Number.isFinite(parsed) ? parsed : null;
    })
    .filter((value) => value !== null);
  return String((matchingNumbers.length ? Math.max(...matchingNumbers) : 0) + 1);
}

function nextUhidFromPatients(patients = [], hospitalCode = 'SR') {
  const codePrefix = normalizeIdSegment(hospitalCode, 'SR').slice(0, 2) || 'SR';
  const matchingSequences = patients
    .map((patient) => String(patient && patient.uhid ? patient.uhid : '').trim().toUpperCase())
    .map((code) => {
      const compactCode = code.replace(/[^A-Z0-9]/g, '');
      const match = compactCode.match(new RegExp(`^${codePrefix}(?:\\d{2})?(\\d{6})$`));
      if (!match) return null;
      const parsed = Number.parseInt(match[1], 10);
      return Number.isFinite(parsed) ? parsed : null;
    })
    .filter((value) => value !== null);
  const nextSequence = (matchingSequences.length ? Math.max(...matchingSequences) : 0) + 1;
  return `${codePrefix}${String(nextSequence).padStart(6, '0')}`;
}

async function peekNextGeneratedValue(kind, state, tenantId) {
  const hospitalCode = getTenantSingleton(state, tenantId, 'hospitalConfig', state.hospitalConfig)?.hospitalCode || 'SR';

  if (kind === 'uhid') {
    const patients = db.isDbEnabled()
      ? await db.listPatients(tenantId)
      : getTenantCollection(state, 'patients', tenantId);
    return nextUhidFromPatients(patients, hospitalCode);
  }

  if (kind === 'lab-order') {
    const labOrders = db.isDbEnabled()
      ? await db.listLabOrders(tenantId)
      : getTenantCollection(state, 'labOrders', tenantId);
    return nextSimpleNumericId(labOrders.map((order) => order.orderNo || order.id));
  }

  if (kind === 'surgery') {
    const surgeries = db.isDbEnabled()
      ? await db.listRecords('surgeries', tenantId)
      : getTenantCollection(state, 'surgeries', tenantId);
    return nextSimpleNumericId(surgeries.map((surgery) => surgery.id));
  }

  return null;
}

function displayDate(value) {
  const parsed = value ? new Date(value) : new Date();
  if (!Number.isFinite(parsed.getTime())) return String(value || '');
  return parsed.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

function addAuditLog(state, action, moduleName, details, actor) {
  const currentUser = actor || state.__requestContext?.user || SYSTEM_ACTOR;
  const tenantId = getTenantIdForUser(currentUser);
  const entry = withTenant({
    id: createId('LOG', getTenantSingleton(state, tenantId, 'hospitalConfig', state.hospitalConfig)?.hospitalCode),
    timestamp: nowIso(),
    userId: currentUser.id || SYSTEM_ACTOR.id,
    userName: currentUser.name || SYSTEM_ACTOR.name,
    action,
    module: moduleName,
    details,
    severity: 'info'
  }, tenantId);
  upsertTenantCollectionRecord(state, 'auditLogs', entry, tenantId);
}

function getActor(state, body) {
  if (body && body.actorId) {
    const tenantId = state.__requestContext?.tenantId;
    const matched = getTenantCollection(state, 'admins', tenantId).find((admin) => admin.id === body.actorId);
    if (matched) return matched;
  }
  return state.__requestContext?.user || null;
}

const PLATFORM_MODULES = [
  'hospital',
  'dashboard',
  'patients',
  'appointments',
  'billing',
  'pharmacy',
  'labs',
  'services',
  'beds',
  'surgeries',
  'hr',
  'assets',
  'settings',
  'reports'
];

function normalizeTenantModules(modules) {
  const source = modules && typeof modules === 'object' ? modules : {};
  return PLATFORM_MODULES.reduce((next, key) => {
    next[key] = source[key] !== false;
    return next;
  }, {});
}

function normalizePlatformTenant(tenant) {
  const raw = tenant && typeof tenant === 'object' ? tenant : {};
  const now = nowIso();
  return {
    id: String(raw.id || createId('TNT', raw.code || raw.hospitalCode || 'APP')),
    name: String(raw.name || raw.hospitalName || 'New Hospital').trim(),
    code: String(raw.code || raw.hospitalCode || 'HITAS').trim().toUpperCase(),
    contactName: String(raw.contactName || '').trim(),
    contactPhone: String(raw.contactPhone || raw.phone || '').trim(),
    contactEmail: String(raw.contactEmail || raw.email || '').trim().toLowerCase(),
    gstin: String(raw.gstin || '').trim().toUpperCase(),
    logo: raw.logo || '',
    status: ['active', 'suspended', 'deleted'].includes(raw.status) ? raw.status : 'active',
    seatLimit: Math.max(1, Number(raw.seatLimit || raw.seatCount || 5)),
    modules: normalizeTenantModules(raw.modules),
    adminUsers: Array.isArray(raw.adminUsers) ? raw.adminUsers.map((admin) => normalizeStoredPasswordRecord({
      ...admin,
      id: String(admin.id || createId('ADM', raw.code || 'APP')),
      name: String(admin.name || 'Tenant Admin').trim(),
      username: String(admin.username || '').trim(),
      email: String(admin.email || '').trim().toLowerCase(),
      password: String(admin.password || '').trim(),
      passwordHash: String(admin.passwordHash || '').trim(),
      role: admin.role || 'Super Admin',
      status: ['active', 'inactive', 'archived'].includes(admin.status) ? admin.status : 'active',
      joinDate: admin.joinDate || displayDate(admin.createdAt || now),
      createdAt: admin.createdAt || now,
      updatedAt: admin.updatedAt || admin.createdAt || now
    })) : [],
    usage: {
      users: Number(raw.usage?.users || (Array.isArray(raw.adminUsers) ? raw.adminUsers.filter((admin) => admin.status !== 'archived').length : 0)),
      patients: Number(raw.usage?.patients || 0),
      invoices: Number(raw.usage?.invoices || 0),
      storageMb: Number(raw.usage?.storageMb || 0)
    },
    createdAt: raw.createdAt || now,
    updatedAt: now
  };
}

function getDefaultPlatformTenant(state) {
  const config = state.hospitalConfig || {};
  return normalizePlatformTenant({
    id: 'TNT-DEFAULT',
    name: config.name || 'Default Hospital',
    code: config.hospitalCode || 'SR',
    contactPhone: config.phone || config.contact || '',
    contactEmail: config.email || '',
    gstin: config.gstin || '',
    logo: config.logo || '',
    status: 'active',
    seatLimit: state.subscription?.seatCount || 5,
    adminUsers: state.admins || [],
    usage: {
      users: (state.admins || []).filter((admin) => admin.status !== 'archived').length,
      patients: (state.patients || []).length,
      invoices: (state.invoices || []).length,
      storageMb: 0
    },
    modules: {
      hospital: true,
      dashboard: true,
      patients: true,
      appointments: true,
      pharmacy: true,
      labs: true,
      services: true,
      hr: true,
      billing: true,
      beds: true,
      surgeries: true,
      assets: true,
      settings: true,
      reports: true
    }
  });
}

async function listPlatformTenants(state) {
  const stateTenants = (state.platformTenants || []).length
    ? state.platformTenants.map(normalizePlatformTenant)
    : [getDefaultPlatformTenant(state)];
  if (db.isDbEnabled()) {
    const records = await db.listRecords('platformTenants');
    const dbTenants = records.map(normalizePlatformTenant);
    const mergedTenants = new Map();

    [...stateTenants, ...dbTenants].forEach((tenant) => {
      const tenantId = normalizeTenantId(tenant.id);
      const existing = mergedTenants.get(tenantId);
      if (!existing) {
        mergedTenants.set(tenantId, tenant);
        return;
      }

      const incomingAdminUsers = Array.isArray(tenant.adminUsers) ? tenant.adminUsers : [];
      const existingAdminUsers = Array.isArray(existing.adminUsers) ? existing.adminUsers : [];
      mergedTenants.set(tenantId, normalizePlatformTenant({
        ...existing,
        ...tenant,
        adminUsers: incomingAdminUsers.length ? incomingAdminUsers : existingAdminUsers,
      }));
    });

    const normalizedTenants = Array.from(mergedTenants.values());
    const fallbackTenants = normalizedTenants.length ? normalizedTenants : [getDefaultPlatformTenant(state)];
    return Promise.all(fallbackTenants.map(async (tenant) => {
      const usage = await db.getTenantUsageCounts(tenant.id);
      const fallbackUserCount = (tenant.adminUsers || []).filter((entry) => entry.status !== 'archived').length;
      return {
        ...tenant,
        usage: {
          ...tenant.usage,
          users: Math.max(usage.users, fallbackUserCount),
          patients: usage.patients,
          invoices: usage.invoices
        }
      };
    }));
  }
  return stateTenants;
}

async function listAdminUsersForTenant(state, tenantId) {
  const tenantKey = normalizeTenantId(tenantId);
  const directUsers = db.isDbEnabled()
    ? await db.listRecords('admins', tenantKey)
    : getTenantCollection(state, 'admins', tenantKey);
  const platformTenant = (await listPlatformTenants(state)).find((tenant) => normalizeTenantId(tenant.id) === tenantKey);
  const platformUsers = (platformTenant && platformTenant.adminUsers) || [];
  const merged = new Map();

  [...platformUsers, ...directUsers].forEach((user) => {
    const email = String(user && user.email || '').trim().toLowerCase();
    const id = String(user && user.id || '').trim();
    const key = email || id;
    if (!key) return;
    merged.set(key, {
      ...merged.get(key),
      ...user,
      tenantId: tenantKey,
      tenantName: platformTenant?.name || user.tenantName,
      tenantCode: platformTenant?.code || user.tenantCode,
      tenantStatus: platformTenant?.status || user.tenantStatus,
    });
  });

  return Array.from(merged.values());
}

async function findTenantAdminUserSources(state, tenantId, userId) {
  const tenantKey = normalizeTenantId(tenantId);
  const normalizedUserId = String(userId || '').trim();
  const directUsers = db.isDbEnabled()
    ? await db.listRecords('admins', tenantKey)
    : getTenantCollection(state, 'admins', tenantKey);
  const platformTenant = (await listPlatformTenants(state)).find((tenant) => normalizeTenantId(tenant.id) === tenantKey) || null;
  const platformUsers = (platformTenant && platformTenant.adminUsers) || [];
  const directUser = directUsers.find((user) => String(user && user.id || '').trim() === normalizedUserId) || null;
  const platformUser = platformUsers.find((user) => String(user && user.id || '').trim() === normalizedUserId) || null;
  const mergedUser = directUser || platformUser
    ? {
      ...(platformUser || {}),
      ...(directUser || {}),
      tenantId: tenantKey,
      tenantName: platformTenant?.name || directUser?.tenantName || platformUser?.tenantName,
      tenantCode: platformTenant?.code || directUser?.tenantCode || platformUser?.tenantCode,
      tenantStatus: platformTenant?.status || directUser?.tenantStatus || platformUser?.tenantStatus,
    }
    : null;

  return {
    tenantKey,
    directUser,
    platformTenant,
    platformUser,
    mergedUser,
  };
}

async function saveTenantPlatformAdmin(state, platformTenant, adminUsers) {
  if (!platformTenant) return null;
  return savePlatformTenant(state, {
    ...platformTenant,
    adminUsers,
    usage: {
      ...platformTenant.usage,
      users: adminUsers.filter((entry) => entry.status !== 'archived').length,
    }
  });
}

async function savePlatformTenant(state, tenant) {
  let normalized = normalizePlatformTenant(tenant);
  const storedTenant = await getStoredPlatformTenant(state, normalized.id);
  const incomingAdminUsers = Array.isArray(tenant?.adminUsers) ? tenant.adminUsers : null;
  if ((!incomingAdminUsers || incomingAdminUsers.length === 0) && (storedTenant?.adminUsers || []).length > 0) {
    normalized = normalizePlatformTenant({
      ...normalized,
      adminUsers: storedTenant.adminUsers
    });
  }
  const existingTenants = (state.platformTenants || []).length ? state.platformTenants : [getDefaultPlatformTenant(state)];
  state.platformTenants = [
    normalized,
    ...existingTenants.filter((entry) => entry.id !== normalized.id)
  ];
  await syncTenantHospitalConfig(state, normalized);
  writeState(state);
  if (db.isDbEnabled()) {
    await db.upsertRecord('platformTenants', normalized);
  }
  return normalized;
}

const PERMISSION_WEIGHT = {
  none: 0,
  view: 1,
  order: 2,
  edit: 3,
  full: 4
};

function getUserModulePermission(state, user, moduleKey) {
  if (!user) return 'none';
  const overrides = user.moduleRights || {};
  const tenantId = getTenantIdForUser(user);
  const permissionProfile = resolvePermissionProfile(user.role);
  const globalPermissions = getTenantSingleton(state, tenantId, 'globalPermissions', DEFAULT_ROLE_PERMISSIONS) || DEFAULT_ROLE_PERMISSIONS;
  return overrides[moduleKey]
    || (globalPermissions[permissionProfile] && globalPermissions[permissionProfile][moduleKey])
    || (globalPermissions[user.role] && globalPermissions[user.role][moduleKey])
    || (DEFAULT_ROLE_PERMISSIONS[permissionProfile] && DEFAULT_ROLE_PERMISSIONS[permissionProfile][moduleKey])
    || 'none';
}

function requireModuleAccess(res, state, moduleKey, minimumLevel, body) {
  const actor = getActor(state, body);
  if (!actor) {
    sendJson(res, 401, { message: 'Authentication is required for this action.' });
    return null;
  }
  const granted = getUserModulePermission(state, actor, moduleKey);
  const grantedWeight = PERMISSION_WEIGHT[String(granted || 'none').toLowerCase()] ?? 0;
  const requiredWeight = PERMISSION_WEIGHT[String(minimumLevel || 'none').toLowerCase()] ?? 0;
  if (grantedWeight < requiredWeight) {
    sendJson(res, 403, { message: `You do not have permission to modify ${moduleKey}.` });
    return null;
  }
  return actor;
}

function hasModuleAccess(state, user, moduleKey, minimumLevel = 'view') {
  if (!user) return false;
  const granted = getUserModulePermission(state, user, moduleKey);
  const grantedWeight = PERMISSION_WEIGHT[String(granted || 'none').toLowerCase()] ?? 0;
  const requiredWeight = PERMISSION_WEIGHT[String(minimumLevel || 'none').toLowerCase()] ?? 0;
  return grantedWeight >= requiredWeight;
}

async function buildBootstrapPayload(state, requestContext) {
  const user = requestContext.user ? sanitizeUser(requestContext.user) : null;
  if (!user) return { currentUser: null };
  if (isPlatformUser(user)) {
    return {
      currentUser: user,
      subscription: undefined,
      admins: [],
      staff: [],
      wards: [],
      operationTheatres: [],
      patients: [],
      drugs: [],
      appointments: [],
      departments: [],
      hospitalConfig: undefined,
      accessRequests: [],
      userInvites: [],
      leaveRequests: [],
      labResults: [],
      labOrders: [],
      pharmacyOrders: [],
      pharmacyReturns: [],
      purchaseOrders: [],
      consultations: [],
      invoices: [],
      surgeries: [],
      unbilledCharges: [],
      hospitalAssets: [],
      globalPermissions: undefined,
      auditLogs: [],
      attendance: [],
      staffDocuments: undefined,
      salaryStructures: undefined,
      systemAlerts: [],
      performanceTrendData: [],
      tariffMaster: [],
      surgeryTemplates: [],
      surgeryTemplateMeta: undefined,
      labTemplates: [],
      labTemplateMeta: undefined
    };
  }

  if (!requestContext.tenantId) {
    return { currentUser: user };
  }

  const tenantId = requestContext.tenantId;
  const tenantState = buildTenantStateView(state, tenantId);

  if (db.isDbEnabled()) {
    const [
      admins,
      staff,
      wards,
      operationTheatres,
      patients,
      drugs,
      appointments,
      departments,
      accessRequests,
      userInvites,
      leaveRequests,
      labResults,
      labOrders,
      pharmacyOrders,
      pharmacyReturns,
      purchaseOrders,
      consultations,
      invoices,
      surgeries,
      unbilledCharges,
      hospitalAssets,
      attendance,
      systemAlerts,
      performanceTrendData,
      tariffMaster,
      surgeryTemplates,
      labTemplates,
      subscription,
      hospitalConfigRecord,
      globalPermissions,
      staffDocuments,
      salaryStructures,
      surgeryTemplateMeta,
      labTemplateMeta
    ] = await Promise.all([
      hasModuleAccess(state, user, 'settings', 'view') ? listAdminUsersForTenant(state, tenantId) : [],
      hasModuleAccess(state, user, 'hr', 'view') ? db.listRecords('staff', tenantId) : [],
      hasModuleAccess(state, user, 'beds', 'view') ? db.listRecords('wards', tenantId) : [],
      hasModuleAccess(state, user, 'beds', 'view') ? db.listRecords('operationTheatres', tenantId) : [],
      hasModuleAccess(state, user, 'patients', 'view') ? db.listPatients(tenantId) : [],
      hasModuleAccess(state, user, 'pharmacy', 'view') ? db.listDrugs(tenantId) : [],
      hasModuleAccess(state, user, 'appointments', 'view') ? db.listAppointments(tenantId) : [],
      hasModuleAccess(state, user, 'settings', 'view') ? db.listRecords('departments', tenantId) : [],
      hasModuleAccess(state, user, 'settings', 'view') ? db.listRecords('accessRequests', tenantId) : [],
      hasModuleAccess(state, user, 'settings', 'view') ? db.listRecords('userInvites', tenantId) : [],
      hasModuleAccess(state, user, 'hr', 'view') ? db.listRecords('leaveRequests', tenantId) : [],
      hasModuleAccess(state, user, 'labs', 'view') ? db.listRecords('labResults', tenantId) : [],
      hasModuleAccess(state, user, 'labs', 'view') ? db.listLabOrders(tenantId) : [],
      hasModuleAccess(state, user, 'pharmacy', 'view') ? db.listPharmacyOrders(tenantId) : [],
      hasModuleAccess(state, user, 'pharmacy', 'view') ? db.listRecords('pharmacyReturns', tenantId) : [],
      hasModuleAccess(state, user, 'pharmacy', 'view') ? db.listRecords('purchaseOrders', tenantId) : [],
      hasModuleAccess(state, user, 'patients', 'view') ? db.listRecords('consultations', tenantId) : [],
      hasModuleAccess(state, user, 'billing', 'view') ? db.listInvoices(tenantId) : [],
      hasModuleAccess(state, user, 'surgeries', 'view') ? db.listRecords('surgeries', tenantId) : [],
      hasModuleAccess(state, user, 'billing', 'view') ? db.listUnbilledCharges(tenantId) : [],
      hasModuleAccess(state, user, 'reports', 'view') ? db.listRecords('hospitalAssets', tenantId) : [],
      hasModuleAccess(state, user, 'hr', 'view') ? db.listRecords('attendance', tenantId) : [],
      hasModuleAccess(state, user, 'reports', 'view') ? db.listRecords('systemAlerts', tenantId) : [],
      hasModuleAccess(state, user, 'reports', 'view') ? db.listRecords('performanceTrendData', tenantId) : [],
      hasModuleAccess(state, user, 'settings', 'view') ? db.listRecords('tariffMaster', tenantId) : [],
      hasModuleAccess(state, user, 'surgeries', 'view') ? db.listRecords('surgeryTemplates', tenantId) : [],
      hasModuleAccess(state, user, 'labs', 'view') ? db.listRecords('labTemplates', tenantId) : [],
      hasModuleAccess(state, user, 'settings', 'view') ? db.getSingleton(`${tenantId}:subscription`) : undefined,
      hasModuleAccess(state, user, 'settings', 'view') ? db.getSingleton(`${tenantId}:hospitalConfig`) : undefined,
      hasModuleAccess(state, user, 'settings', 'view') ? db.getSingleton(`${tenantId}:globalPermissions`) : undefined,
      hasModuleAccess(state, user, 'hr', 'view') ? db.getSingleton(`${tenantId}:staffDocuments`) : undefined,
      hasModuleAccess(state, user, 'hr', 'view') ? db.getSingleton(`${tenantId}:salaryStructures`) : undefined,
      hasModuleAccess(state, user, 'surgeries', 'view') ? db.getSingleton(`${tenantId}:surgeryTemplateMeta`) : undefined,
      hasModuleAccess(state, user, 'labs', 'view') ? db.getSingleton(`${tenantId}:labTemplateMeta`) : undefined
    ]);

    return {
      currentUser: user,
      subscription,
      admins: (admins || []).map(sanitizeUser),
      staff,
      wards,
      operationTheatres,
      patients,
      drugs,
      appointments,
      departments: mergeDepartmentDefaults(departments),
      hospitalConfig: resolveTenantHospitalConfig(state, tenantId, hospitalConfigRecord),
      accessRequests,
      userInvites,
      leaveRequests,
      labResults,
      labOrders,
      pharmacyOrders,
      pharmacyReturns,
      purchaseOrders,
      consultations,
      invoices,
      surgeries,
      unbilledCharges,
      hospitalAssets,
      globalPermissions,
      auditLogs: hasModuleAccess(state, user, 'settings', 'full') ? await db.listRecords('auditLogs', tenantId) : [],
      attendance,
      staffDocuments,
      salaryStructures,
      systemAlerts,
      performanceTrendData,
      tariffMaster,
      surgeryTemplates,
      surgeryTemplateMeta,
      labTemplates,
      labTemplateMeta
    };
  }

  return {
    currentUser: user,
    subscription: hasModuleAccess(state, user, 'settings', 'view') ? getTenantSingleton(tenantState, tenantId, 'subscription', null) : undefined,
    admins: hasModuleAccess(state, user, 'settings', 'view') ? (await listAdminUsersForTenant(state, tenantId)).map(sanitizeUser) : [],
    staff: hasModuleAccess(state, user, 'hr', 'view')
      ? normalizeStaffListResponse(getTenantCollection(tenantState, 'staff', tenantId))
      : [],
    wards: hasModuleAccess(state, user, 'beds', 'view') ? getTenantCollection(tenantState, 'wards', tenantId) : [],
    operationTheatres: hasModuleAccess(state, user, 'beds', 'view') ? getTenantCollection(tenantState, 'operationTheatres', tenantId) : [],
    patients: hasModuleAccess(state, user, 'patients', 'view') ? getTenantCollection(tenantState, 'patients', tenantId) : [],
    drugs: hasModuleAccess(state, user, 'pharmacy', 'view') ? getTenantCollection(tenantState, 'drugs', tenantId) : [],
    appointments: hasModuleAccess(state, user, 'appointments', 'view') ? getTenantCollection(tenantState, 'appointments', tenantId) : [],
    departments: hasModuleAccess(state, user, 'settings', 'view') ? mergeDepartmentDefaults(getTenantCollection(tenantState, 'departments', tenantId)) : [],
    hospitalConfig: hasModuleAccess(state, user, 'settings', 'view')
      ? resolveTenantHospitalConfig(state, tenantId, getTenantSingleton(tenantState, tenantId, 'hospitalConfig', null))
      : undefined,
    accessRequests: hasModuleAccess(state, user, 'settings', 'view') ? getTenantCollection(tenantState, 'accessRequests', tenantId) : [],
    userInvites: hasModuleAccess(state, user, 'settings', 'view') ? getTenantCollection(tenantState, 'userInvites', tenantId) : [],
    leaveRequests: hasModuleAccess(state, user, 'hr', 'view') ? getTenantCollection(tenantState, 'leaveRequests', tenantId) : [],
    labResults: hasModuleAccess(state, user, 'labs', 'view') ? getTenantCollection(tenantState, 'labResults', tenantId) : [],
    labOrders: hasModuleAccess(state, user, 'labs', 'view') ? getTenantCollection(tenantState, 'labOrders', tenantId) : [],
    pharmacyOrders: hasModuleAccess(state, user, 'pharmacy', 'view') ? getTenantCollection(tenantState, 'pharmacyOrders', tenantId) : [],
    pharmacyReturns: hasModuleAccess(state, user, 'pharmacy', 'view') ? getTenantCollection(tenantState, 'pharmacyReturns', tenantId) : [],
    purchaseOrders: hasModuleAccess(state, user, 'pharmacy', 'view') ? getTenantCollection(tenantState, 'purchaseOrders', tenantId) : [],
    consultations: hasModuleAccess(state, user, 'patients', 'view') ? getTenantCollection(tenantState, 'consultations', tenantId) : [],
    invoices: hasModuleAccess(state, user, 'billing', 'view') ? getTenantCollection(tenantState, 'invoices', tenantId) : [],
    surgeries: hasModuleAccess(state, user, 'surgeries', 'view') ? getTenantCollection(tenantState, 'surgeries', tenantId) : [],
    unbilledCharges: hasModuleAccess(state, user, 'billing', 'view') ? getTenantCollection(tenantState, 'unbilledCharges', tenantId) : [],
    hospitalAssets: hasModuleAccess(state, user, 'reports', 'view') ? getTenantCollection(tenantState, 'hospitalAssets', tenantId) : [],
    globalPermissions: hasModuleAccess(state, user, 'settings', 'view') ? getTenantSingleton(tenantState, tenantId, 'globalPermissions', null) : undefined,
    auditLogs: hasModuleAccess(state, user, 'settings', 'full') ? getTenantCollection(tenantState, 'auditLogs', tenantId) : [],
    attendance: hasModuleAccess(state, user, 'hr', 'view') ? getTenantCollection(tenantState, 'attendance', tenantId) : [],
    staffDocuments: hasModuleAccess(state, user, 'hr', 'view')
      ? normalizeStaffDocumentsResponse(getTenantSingleton(tenantState, tenantId, 'staffDocuments', undefined))
      : undefined,
    salaryStructures: hasModuleAccess(state, user, 'hr', 'view') ? getTenantSingleton(tenantState, tenantId, 'salaryStructures', undefined) : undefined,
    systemAlerts: hasModuleAccess(state, user, 'reports', 'view') ? getTenantCollection(tenantState, 'systemAlerts', tenantId) : [],
    performanceTrendData: hasModuleAccess(state, user, 'reports', 'view') ? getTenantCollection(tenantState, 'performanceTrendData', tenantId) : [],
    tariffMaster: hasModuleAccess(state, user, 'settings', 'view') ? getTenantCollection(tenantState, 'tariffMaster', tenantId) : [],
    surgeryTemplates: hasModuleAccess(state, user, 'surgeries', 'view') ? getTenantCollection(tenantState, 'surgeryTemplates', tenantId) : [],
    surgeryTemplateMeta: hasModuleAccess(state, user, 'surgeries', 'view') ? getTenantSingleton(tenantState, tenantId, 'surgeryTemplateMeta', undefined) : undefined,
    labTemplates: hasModuleAccess(state, user, 'labs', 'view') ? getTenantCollection(tenantState, 'labTemplates', tenantId) : [],
    labTemplateMeta: hasModuleAccess(state, user, 'labs', 'view') ? getTenantSingleton(tenantState, tenantId, 'labTemplateMeta', undefined) : undefined
  };
}

function isSuperAdminRole(userOrRole) {
  const role = typeof userOrRole === 'string' ? userOrRole : userOrRole?.role;
  return String(role || '').trim() === 'Super Admin';
}

function ensureCanManageUserRole(res, actor, targetUser, nextRole) {
  const actorIsSuperAdmin = isSuperAdminRole(actor);
  const targetIsSuperAdmin = isSuperAdminRole(targetUser);
  const assigningSuperAdmin = isSuperAdminRole(nextRole);
  if (!actorIsSuperAdmin && (targetIsSuperAdmin || assigningSuperAdmin)) {
    sendJson(res, 403, { message: 'Only Super Admin can manage Super Admin access.' });
    return false;
  }
  return true;
}

function validateStatusTransition(currentStatus, nextStatus, transitions) {
  const current = String(currentStatus || '').trim().toLowerCase();
  const next = String(nextStatus || '').trim().toLowerCase();
  if (!current || !next || current === next) return null;
  const allowed = transitions[current];
  if (!allowed) {
    return `Status transition from ${currentStatus} is not allowed.`;
  }
  if (!allowed.includes(next)) {
    return `Status transition from ${currentStatus} to ${nextStatus} is not allowed.`;
  }
  return null;
}

const APPOINTMENT_STATUS_TRANSITIONS = {
  scheduled: ['confirmed', 'checked-in', 'waiting', 'in-progress', 'completed', 'cancelled', 'no-show', 'rescheduled'],
  confirmed: ['checked-in', 'waiting', 'in-progress', 'completed', 'cancelled', 'no-show', 'rescheduled'],
  'checked-in': ['waiting', 'in-progress', 'completed', 'cancelled', 'no-show', 'rescheduled'],
  waiting: ['in-progress', 'completed', 'cancelled', 'no-show', 'rescheduled'],
  'in-progress': ['completed', 'cancelled'],
  completed: [],
  cancelled: ['rescheduled'],
  'no-show': ['rescheduled'],
  rescheduled: ['confirmed', 'checked-in', 'waiting', 'cancelled', 'no-show']
};

const LAB_ORDER_STATUS_TRANSITIONS = {
  ordered: ['sample-collected', 'processing', 'completed', 'rejected', 'recollect-requested'],
  'sample-collected': ['processing', 'completed', 'rejected', 'recollect-requested'],
  processing: ['completed', 'rejected', 'recollect-requested'],
  completed: ['delivered'],
  delivered: [],
  rejected: ['recollect-requested'],
  'recollect-requested': ['ordered', 'sample-collected']
};

const SURGERY_STATUS_TRANSITIONS = {
  scheduled: ['in-progress', 'completed', 'cancelled'],
  'in-progress': ['completed', 'cancelled'],
  completed: [],
  cancelled: []
};

function validatePatient(payload) {
  if (!payload || !String(payload.name || '').trim()) return 'Patient name is required.';
  if (!String(payload.uhid || '').trim()) return 'Patient UHID is required.';
  if (!String(payload.phone || '').trim()) return 'Patient phone is required.';
  return null;
}

function validateAppointment(payload) {
  if (!payload || !String(payload.uhid || '').trim()) return 'Appointment patient UHID is required.';
  if (!String(payload.patient || '').trim()) return 'Appointment patient name is required.';
  if (!String(payload.doctor || '').trim()) return 'Appointment doctor is required.';
  if (!String(payload.date || '').trim()) return 'Appointment date is required.';
  if (!String(payload.time || '').trim()) return 'Appointment time is required.';
  const status = String(payload.status || 'scheduled').trim().toLowerCase();
  if (!APPOINTMENT_STATUS_TRANSITIONS[status]) return 'Appointment status is invalid.';
  return null;
}

function validateLabOrder(payload) {
  if (!payload) return 'Lab order payload is required.';
  if (!String(payload.testName || '').trim()) return 'Lab test name is required.';
  const status = String(payload.status || 'ordered').trim().toLowerCase();
  if (!LAB_ORDER_STATUS_TRANSITIONS[status]) return 'Lab order status is invalid.';
  return null;
}

function validateDrug(payload) {
  if (!payload || !String(payload.name || '').trim()) return 'Drug name is required.';
  if (!String(payload.category || '').trim()) return 'Drug category is required.';
  if (!String(payload.batchNo || '').trim()) return 'Drug batch number is required.';
  return null;
}

function validatePharmacyOrder(payload) {
  if (!payload || !String(payload.patientUhid || '').trim()) return 'Pharmacy order patient UHID is required.';
  if (!Array.isArray(payload.items) || payload.items.length === 0) return 'At least one pharmacy item is required.';
  const total = Array.isArray(payload.items)
    ? payload.items.reduce((sum, item) => sum + Number(item.qty || 0), 0)
    : 0;
  if (total <= 0) return 'Pharmacy order quantities must be greater than zero.';
  return null;
}

function validateSurgery(payload) {
  if (!payload) return 'Surgery payload is required.';
  const status = String(payload.status || 'Scheduled').trim().toLowerCase();
  if (!SURGERY_STATUS_TRANSITIONS[status]) return 'Surgery status is invalid.';
  return null;
}

function validateInvoice(payload) {
  if (!payload || !String(payload.patientUhid || '').trim()) return 'Invoice patient UHID is required.';
  if (!Array.isArray(payload.items) || payload.items.length === 0) return 'Invoice must have at least one item.';
  if (Number(payload.total || 0) < 0) return 'Invoice total cannot be negative.';
  return null;
}

function toIsoDateKey(value) {
  const input = String(value || '').trim();
  if (!input) return '';
  if (/^\d{4}-\d{2}-\d{2}$/.test(input)) return input;
  const parsed = new Date(input);
  if (!Number.isFinite(parsed.getTime())) return '';
  return parsed.toISOString().slice(0, 10);
}

function getInventoryExpiryMeta(expiry) {
  if (!expiry) {
    return { state: 'unknown', daysUntilExpiry: null };
  }

  const parsed = new Date(expiry);
  if (!Number.isFinite(parsed.getTime())) {
    return { state: 'unknown', daysUntilExpiry: null };
  }

  const today = new Date();
  const todayStart = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  const expiryStart = new Date(parsed.getFullYear(), parsed.getMonth(), parsed.getDate());
  const diffDays = Math.ceil((expiryStart.getTime() - todayStart.getTime()) / 86400000);

  if (diffDays < 0) return { state: 'expired', daysUntilExpiry: diffDays };
  if (diffDays <= INVENTORY_SOON_DAYS) return { state: 'expiring-30', daysUntilExpiry: diffDays };
  if (diffDays <= INVENTORY_WARNING_DAYS) return { state: 'expiring-90', daysUntilExpiry: diffDays };
  return { state: 'good', daysUntilExpiry: diffDays };
}

function getInventoryMeta(drug) {
  const stock = Number(drug && drug.stock || 0);
  const reorderLevel = Number(drug && drug.reorderLevel || 0);
  const expiry = getInventoryExpiryMeta(drug && drug.expiry);
  const outOfStock = stock <= 0;
  const lowStock = !outOfStock && stock <= reorderLevel;
  const expired = expiry.state === 'expired';
  const expiringIn30Days = expiry.state === 'expiring-30';
  const expiringIn90Days = expiry.state === 'expiring-90';
  const expiringSoon = expiry.state === 'expiring-30' || expiry.state === 'expiring-90';
  const healthy = !outOfStock && !lowStock && !expired && !expiringSoon;

  return {
    stock,
    reorderLevel,
    expiry,
    outOfStock,
    lowStock,
    expired,
    expiringIn30Days,
    expiringIn90Days,
    expiringSoon,
    healthy
  };
}

function hasLabAccepted(order) {
  return Boolean(String(order && order.acceptedAt || '').trim());
}

function hasLabVerified(order) {
  return Boolean(String(order && order.resultVerifiedAt || '').trim());
}

function getLabStatus(order) {
  return String(order && order.status || '').trim().toLowerCase();
}

function isPublishedLabOrder(order) {
  const status = getLabStatus(order);
  return status === 'delivered' || hasLabVerified(order);
}

function isQueueLabOrder(order) {
  return getLabStatus(order) === 'ordered' && !hasLabAccepted(order) && !isPublishedLabOrder(order);
}

function isTodayLabOrder(order) {
  const status = getLabStatus(order);
  if (isPublishedLabOrder(order)) return false;
  return hasLabAccepted(order) || status === 'sample-collected' || status === 'processing' || status === 'completed';
}

function isPendingLabOrder(order) {
  return !isPublishedLabOrder(order);
}

function buildDashboardAnalytics(state) {
  const today = nowIso().slice(0, 10);
  const settledInvoices = (state.invoices || []).filter((invoice) => invoice.status === 'settled');
  const todaySettledInvoices = settledInvoices.filter((invoice) => String(invoice.date || '').slice(0, 10) === today);
  const pendingInvoices = (state.invoices || []).filter((invoice) => invoice.status !== 'settled');
  const labPending = (state.labOrders || []).filter(isPendingLabOrder).length;
  const pharmacyAlerts = (state.drugs || []).filter((drug) => {
    const meta = getInventoryMeta(drug);
    return meta.lowStock || meta.outOfStock || meta.expired || meta.expiringSoon;
  }).length;

  return {
    generatedAt: nowIso(),
    totals: {
      patients: (state.patients || []).length,
      appointmentsToday: (state.appointments || []).filter((appointment) => String(appointment.date || '').slice(0, 10) === today).length,
      labOrders: (state.labOrders || []).length,
      labPending,
      pharmacyAlerts,
      revenueToday: todaySettledInvoices.reduce((sum, invoice) => sum + Number(invoice.total || 0), 0),
      pendingBillsTotal: pendingInvoices.reduce((sum, invoice) => sum + Number(invoice.total || 0), 0),
      activeDepartments: new Set((state.departments || []).filter(isPerformanceClinicalDepartment).map((department) => canonicalPerformanceDepartmentName(department.name))).size,
      appointmentsTotal: (state.appointments || []).length,
      surgeriesTotal: (state.surgeries || []).length,
      revenueTotal: settledInvoices.reduce((sum, invoice) => sum + Number(invoice.total || 0), 0),
    }
  };
}

function buildAppointmentsAnalytics(state) {
  const today = nowIso().slice(0, 10);
  const normalizeStatus = (appointment) => String(appointment.status || '').trim().toLowerCase();
  const parseClockTime = (value) => {
    const raw = String(value || '').trim();
    if (!raw) return '00:00';
    if (/^\d{2}:\d{2}$/.test(raw)) return raw;
    const match = raw.match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/i);
    if (!match) return '00:00';
    let hours = Number(match[1]);
    const minutes = Number(match[2]);
    const period = String(match[3] || '').toUpperCase();
    if (period === 'PM' && hours !== 12) hours += 12;
    if (period === 'AM' && hours === 12) hours = 0;
    return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`;
  };
  const getWaitMinutes = (appointment) => {
    const statusAt = appointment.statusUpdatedAt ? new Date(appointment.statusUpdatedAt).getTime() : NaN;
    const appointmentDateTime = new Date(`${toIsoDateKey(appointment.date) || today}T${parseClockTime(appointment.time)}`).getTime();
    const baseTime = Number.isFinite(statusAt) ? statusAt : appointmentDateTime;
    if (!Number.isFinite(baseTime)) return 0;
    return Math.max(0, Math.round((Date.now() - baseTime) / 60000));
  };
  const todayAppointments = (state.appointments || []).filter((appointment) => toIsoDateKey(appointment.date) === today);
  const doctorRoster = (state.staff || []).filter((member) => {
    const text = `${member.role || ''} ${member.department || ''}`.toLowerCase();
    return /doctor|consultant|physician|medical officer|surgeon/.test(text);
  });
  const totalDoctors = Math.max(1, new Set(doctorRoster.map((member) => member.id || member.name)).size);
  const statusCounts = todayAppointments.reduce((acc, appointment) => {
    const status = normalizeStatus(appointment);
    acc[status] = (acc[status] || 0) + 1;
    return acc;
  }, {});
  const todayAppointmentIds = new Set(todayAppointments.map((appointment) => appointment.id).filter(Boolean));
  const consultationRecords = (state.consultations || []).filter((consultation) => todayAppointmentIds.has(consultation.appointmentId));
  const consultationAppointmentIds = new Set(consultationRecords.map((consultation) => consultation.appointmentId));
  const consultationCharges = (state.unbilledCharges || []).filter((charge) => {
    if (charge.sourceType !== 'consultation') return false;
    if (charge.appointmentId && todayAppointmentIds.has(charge.appointmentId)) return true;
    if (String(charge.sourceId || '').startsWith('CONSULTATION-FEE-')) {
      return todayAppointmentIds.has(String(charge.sourceId || '').replace('CONSULTATION-FEE-', ''));
    }
    return false;
  });
  const activeDoctorIds = new Set(
    todayAppointments
      .filter((appointment) => !['cancelled', 'no-show'].includes(normalizeStatus(appointment)))
      .map((appointment) => appointment.doctorStaffId || appointment.doctor)
      .filter(Boolean)
  );
  const queueWaitValues = todayAppointments
    .filter((appointment) => ['checked-in', 'waiting'].includes(normalizeStatus(appointment)))
    .map(getWaitMinutes);
  const todayPendingCount = todayAppointments.filter((appointment) => !['completed', 'cancelled', 'no-show'].includes(normalizeStatus(appointment))).length;
  const todayCompletedCount = statusCounts.completed || 0;
  const urgentPriorityCount = todayAppointments.filter((appointment) => String(appointment.type || '').toLowerCase().includes('emergency') && normalizeStatus(appointment) !== 'completed').length;
  const approvalRequiredCount = (statusCounts['checked-in'] || 0) + (statusCounts.waiting || 0);
  const cancelledCount = statusCounts.cancelled || 0;
  const noShowCount = statusCounts['no-show'] || 0;
  const rescheduledCount = statusCounts.rescheduled || 0;
  const analysingCount = todayPendingCount;
  const scheduledCount = statusCounts.scheduled || 0;
  const confirmedCount = statusCounts.confirmed || 0;
  const checkedInCount = statusCounts['checked-in'] || 0;
  const waitingCount = statusCounts.waiting || 0;
  const inProgressCount = statusCounts['in-progress'] || 0;
  const followupCount = todayAppointments.filter((appointment) => String(appointment.type || '').toLowerCase().includes('follow')).length;
  const queueCount = checkedInCount + waitingCount;
  const avgWaitMinutes = queueWaitValues.length
    ? Math.round(queueWaitValues.reduce((sum, value) => sum + value, 0) / queueWaitValues.length)
    : 0;
  const throughputPercent = todayAppointments.length ? Math.round((todayCompletedCount / todayAppointments.length) * 100) : 0;
  const pulseTrend = todayAppointments.length ? Math.round(((todayCompletedCount - Math.max(0, queueCount + inProgressCount)) / todayAppointments.length) * 100) : 0;
  const slotCapacity = Math.max(1, totalDoctors * 12);
  const capacityPercent = Math.max(0, Math.min(100, Math.round((todayAppointments.length / slotCapacity) * 100)));
  const staffOnDutyTotal = totalDoctors;
  const staffOnDutyActive = Math.max(1, Math.min(staffOnDutyTotal, activeDoctorIds.size || staffOnDutyTotal));
  const consultationLinkedCount = consultationRecords.length;
  const consultationCompletedCount = todayAppointments.filter((appointment) => normalizeStatus(appointment) === 'completed' && consultationAppointmentIds.has(appointment.id)).length;
  const consultationPendingCount = Math.max(0, todayPendingCount - consultationCompletedCount);
  const pendingConsultationBillingCount = consultationCharges.filter((charge) => charge.status === 'pending').length;
  const settledConsultationBillingCount = consultationCharges.filter((charge) => charge.status === 'settled').length;
  const completedWithoutConsultationCount = todayAppointments.filter((appointment) => normalizeStatus(appointment) === 'completed' && !consultationAppointmentIds.has(appointment.id)).length;
  const nextEtaHours = Math.max(
    0.2,
    Number((((queueCount * 15) / Math.max(1, staffOnDutyActive)) / 60).toFixed(1))
  );

  return {
    generatedAt: nowIso(),
    totals: {
      todayPendingCount,
      todayCompletedCount,
      urgentPriorityCount,
      approvalRequiredCount,
      rescheduledCount,
      analysingCount,
      scheduledCount,
      confirmedCount,
      checkedInCount,
      waitingCount,
      inProgressCount,
      cancelledCount,
      noShowCount,
      followupCount,
      queueCount,
      avgWaitMinutes,
      throughputPercent,
      pulseTrend,
      capacityPercent,
      staffOnDutyTotal,
      staffOnDutyActive,
      activeDoctors: activeDoctorIds.size,
      consultationLinkedCount,
      consultationCompletedCount,
      consultationPendingCount,
      pendingConsultationBillingCount,
      settledConsultationBillingCount,
      completedWithoutConsultationCount,
      criticalPendingCount: urgentPriorityCount,
      unbilledCompletedCount: pendingConsultationBillingCount,
      visitsTodayCount: todayAppointments.length,
      availableSlots: Math.max(0, slotCapacity - todayAppointments.length),
      workloadPercent: capacityPercent,
      nextEtaHours,
    }
  };
}

function buildLabsAnalytics(state) {
  const today = nowIso().slice(0, 10);
  const orders = state.labOrders || [];
  const todayOrders = orders.filter((order) => toIsoDateKey(order.date) === today);
  const queueOrders = todayOrders.filter(isQueueLabOrder);
  const todayTests = todayOrders.filter(isTodayLabOrder);
  const categoryCounts = todayOrders.reduce((acc, order) => {
    const text = `${order.category || ''} ${order.testName || ''}`.toLowerCase();
    let key = 'other';
    if (/micro|culture|sensitivity|afb|gram|widal/.test(text)) key = 'microbiology';
    else if (/pathology|histo|cyto|biopsy|pap|fnac/.test(text)) key = 'pathology';
    else if (/biochem|chemistry|lft|kft|renal|liver|glucose|hba1c|electrolyte/.test(text)) key = 'biochemistry';
    else if (/hemat|cbc|coag|esr|platelet|hemoglobin/.test(text)) key = 'hematology';
    acc[key] = (acc[key] || 0) + 1;
    return acc;
  }, { hematology: 0, biochemistry: 0, microbiology: 0, pathology: 0, other: 0 });
  const staffOnDutyTotal = Math.max(1, (state.staff || []).filter((member) => /lab|pathology|diagnostic/i.test(`${member.department || ''} ${member.role || ''}`)).length);
  const avgMinutes = (values) => values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : 0;
  const orderAgeMinutes = (order) => {
    const orderedAt = `${order.date || ''} ${order.orderedAt || '00:00'}`.trim();
    const orderedMs = new Date(orderedAt).getTime();
    if (!Number.isFinite(orderedMs)) return 0;
    return Math.max(0, Math.round((Date.now() - orderedMs) / 60000));
  };
  const todayCompletedCount = todayOrders.filter(isPublishedLabOrder).length;
  const urgentPriorityCount = todayOrders.filter((order) => (order.urgency === 'urgent' || order.urgency === 'stat') && isPendingLabOrder(order)).length;
  const approvalRequiredCount = todayOrders.filter((order) => String(order.result || '').trim() && !hasLabVerified(order)).length;
  const queueCount = todayOrders.filter(isPendingLabOrder).length;

  return {
    generatedAt: nowIso(),
    totals: {
      todayPending: queueCount,
      todayCompletedCount,
      urgentPriorityCount,
      approvalRequiredCount,
      analysingCount: todayOrders.filter((order) => {
        const status = getLabStatus(order);
        return status === 'sample-collected' || status === 'processing';
      }).length,
      hematologyCount: categoryCounts.hematology,
      biochemistryCount: categoryCounts.biochemistry,
      microbiologyCount: categoryCounts.microbiology,
      pathologyCount: categoryCounts.pathology,
      otherSpecialCount: categoryCounts.other,
      throughputPercent: todayOrders.length ? Math.round((todayCompletedCount / todayOrders.length) * 100) : 0,
      sampleReceived: todayOrders.filter((order) => hasLabAccepted(order) || ['sample-collected', 'processing', 'completed', 'delivered'].includes(getLabStatus(order))).length,
      sampleInQueue: todayOrders.filter(isQueueLabOrder).length,
      sampleProcessing: todayOrders.filter((order) => {
        const status = getLabStatus(order);
        return status === 'processing' || status === 'sample-collected';
      }).length,
      sampleCompleted: todayCompletedCount,
      sampleTotal: todayOrders.length,
      avgWaitMinutes: Math.round(avgMinutes(queueOrders.map(orderAgeMinutes))),
      readyToDispatchCount: todayOrders.filter((order) => getLabStatus(order) === 'completed' && hasLabVerified(order)).length,
      dispatchedCount: todayOrders.filter((order) => getLabStatus(order) === 'delivered').length,
      riskQueueCount: todayOrders.filter((order) => order.urgency === 'stat' || order.urgency === 'urgent').length,
      criticalPendingCount: todayOrders.filter((order) => order.criticalResult && order.criticalAlertStatus !== 'acknowledged').length,
      sampleRecollectRejectedCount: todayOrders.filter((order) => order.specimenStatus === 'rejected' || order.specimenStatus === 'recollection-requested').length,
      walkInsCount: todayOrders.filter((order) => !order.patientId).length,
      scheduledCount: todayOrders.filter((order) => !!order.expectedCollection).length,
      confirmedCount: todayOrders.filter(hasLabAccepted).length,
      visitsTodayCount: todayOrders.filter((order) => !order.patientId).length + todayOrders.filter((order) => !!order.expectedCollection).length,
      unbilledCompletedCount: todayOrders.filter((order) => isPublishedLabOrder(order) && order.billingStatus !== 'billed').length,
      availableSlots: Math.max(0, 40 - todayOrders.length),
      staffOnDutyTotal,
      staffOnDutyActive: Math.max(1, Math.min(staffOnDutyTotal, staffOnDutyTotal - Math.floor(Math.max(0, queueOrders.length - 2) / 5))),
      pulseTrend: todayOrders.length ? Math.round(((todayCompletedCount - Math.max(1, queueOrders.length)) / todayOrders.length) * 100) : 0,
      capacityPercent: Math.max(0, Math.min(100, Math.round((todayOrders.length / 40) * 100))),
      queueCount,
      workloadPercent: Math.max(0, 100 - Math.round((todayTests.length / Math.max(1, todayOrders.length || 1)) * 100)),
    }
  };
}

function buildPharmacyAnalytics(state) {
  const today = nowIso().slice(0, 10);
  const todayOrders = (state.pharmacyOrders || []).filter((order) => toIsoDateKey(order.date) === today);
  const todayReturns = (state.pharmacyReturns || []).filter((entry) => toIsoDateKey(entry.date) === today);
  const todayProcurement = (state.purchaseOrders || []).filter((entry) => toIsoDateKey(entry.date) === today);
  const drugs = state.drugs || [];
  const inventory = drugs.map((drug) => ({ drug, meta: getInventoryMeta(drug) }));
  const lowStockCount = inventory.filter(({ meta }) => meta.lowStock).length;
  const expiringSoonCount = inventory.filter(({ meta }) => meta.expired || meta.expiringSoon).length;
  const queueCount = todayOrders.filter((order) => order.status === 'pending').length;
  const staffOnDutyTotal = Math.max(1, (state.staff || []).filter((member) => /pharmacy|pharmacist/i.test(`${member.department || ''} ${member.role || ''}`)).length);

  return {
    generatedAt: nowIso(),
    totals: {
      todayPending: queueCount,
      todayDispensed: todayOrders.filter((order) => order.status === 'dispensed').length,
      todayReturns: todayReturns.length,
      todayProcurement: todayProcurement.length,
      urgentPriorityCount: todayOrders.filter((order) => (order.items || []).length >= 4 && order.status === 'pending').length,
      approvalRequiredCount: todayReturns.filter((entry) => entry.status !== 'completed').length,
      rejectedCount: todayReturns.filter((entry) => entry.status === 'rejected').length,
      readyToDispenseCount: todayOrders.filter((order) => order.status === 'pending' && (order.items || []).every((item) => {
        const drug = drugs.find((candidate) => candidate.id === item.drugId);
        return drug && Number(drug.stock || 0) >= Number(item.qty || 0);
      })).length,
      queueCount,
      avgWaitMinutes: Math.max(0, Math.round((queueCount * 12) / Math.max(1, todayOrders.length || 1))),
      throughputPercent: todayOrders.length ? Math.round((todayOrders.filter((order) => order.status === 'dispensed').length / todayOrders.length) * 100) : 0,
      pulseTrend: todayOrders.length ? Math.round(((todayOrders.filter((order) => order.status === 'dispensed').length - Math.max(1, queueCount)) / todayOrders.length) * 100) : 0,
      analysingCount: queueCount + todayReturns.length + todayProcurement.length,
      pendingVerifyCount: todayReturns.filter((entry) => entry.status !== 'completed').length,
      lowStockCount,
      expiringSoonCount,
      goodStockCount: inventory.filter(({ meta }) => meta.healthy).length,
      outOfStockCount: inventory.filter(({ meta }) => meta.outOfStock).length,
      walkInSalesCount: todayOrders.filter((order) => !order.patientUhid || !String(order.patientUhid).trim()).length,
      availableSlots: Math.max(0, 120 - todayOrders.length),
      capacityPercent: Math.max(0, Math.min(100, Math.round((todayOrders.length / 120) * 100))),
      staffOnDutyTotal,
      staffOnDutyActive: Math.max(1, Math.min(staffOnDutyTotal, staffOnDutyTotal - Math.floor(Math.max(0, queueCount - 3) / 6))),
      criticalPendingCount: queueCount,
      unbilledCompletedCount: (state.unbilledCharges || []).filter((charge) => charge.sourceType === 'pharmacy' && charge.status === 'pending').length,
      visitsTodayCount: todayOrders.length,
      workloadPercent: Math.max(0, 100 - Math.round((queueCount / Math.max(1, todayOrders.length || 1)) * 100)),
    }
  };
}

function buildSurgeriesAnalytics(state) {
  const today = nowIso().slice(0, 10);
  const allSurgeries = state.surgeries || [];
  const todayAllSurgeries = allSurgeries.filter((surgery) => toIsoDateKey(surgery.date) === today);
  const queueSurgeries = allSurgeries.filter((surgery) => surgery.status === 'scheduled' || surgery.status === 'pre-op');
  const queuedCases = queueSurgeries.length;
  const staffOnDutyTotal = Math.max(1, (state.staff || []).filter((member) => /surgery|ot|surgeon|anesth/i.test(`${member.department || ''} ${member.role || ''}`)).length);

  return {
    generatedAt: nowIso(),
    totals: {
      todayPendingCount: todayAllSurgeries.filter((surgery) => surgery.status !== 'completed' && surgery.status !== 'cancelled').length,
      todayCompletedCount: todayAllSurgeries.filter((surgery) => surgery.status === 'completed').length,
      urgentPriorityCount: todayAllSurgeries.filter((surgery) => surgery.type === 'emergency' && surgery.status !== 'completed' && surgery.status !== 'cancelled').length,
      approvalRequiredCount: todayAllSurgeries.filter((surgery) => surgery.status === 'post-op').length,
      recollectRescheduleCount: todayAllSurgeries.filter((surgery) => surgery.status === 'cancelled').length,
      analysingCount: todayAllSurgeries.filter((surgery) => surgery.status === 'pre-op' || surgery.status === 'in-progress' || surgery.status === 'post-op').length,
      preOpCount: todayAllSurgeries.filter((surgery) => surgery.status === 'pre-op').length,
      inProgressCount: todayAllSurgeries.filter((surgery) => surgery.status === 'in-progress').length,
      postOpCount: todayAllSurgeries.filter((surgery) => surgery.status === 'post-op').length,
      recoveryCount: todayAllSurgeries.filter((surgery) => surgery.status === 'completed').length,
      emergencyCount: todayAllSurgeries.filter((surgery) => surgery.type === 'emergency').length,
      throughputPercent: todayAllSurgeries.length ? Math.round((todayAllSurgeries.filter((surgery) => surgery.status === 'completed').length / todayAllSurgeries.length) * 100) : 0,
      pulseTrend: todayAllSurgeries.length ? Math.round(((todayAllSurgeries.filter((surgery) => surgery.status === 'completed').length - Math.max(1, queuedCases)) / todayAllSurgeries.length) * 100) : 0,
      scheduledCount: todayAllSurgeries.filter((surgery) => surgery.status === 'scheduled').length,
      doneCases: todayAllSurgeries.filter((surgery) => surgery.status === 'completed').length,
      queuedCases,
      avgWaitMinutes: Math.max(0, Math.round((queuedCases * 25) / Math.max(1, todayAllSurgeries.length || 1))),
      visitsTodayCount: todayAllSurgeries.length,
      walkInsCount: todayAllSurgeries.filter((surgery) => surgery.type === 'emergency').length,
      confirmedCount: todayAllSurgeries.filter((surgery) => surgery.status !== 'cancelled').length,
      availableSlots: Math.max(0, 20 - todayAllSurgeries.length),
      capacityPercent: Math.max(0, Math.min(100, Math.round((todayAllSurgeries.length / 20) * 100))),
      staffOnDutyTotal,
      staffOnDutyActive: Math.max(1, Math.min(staffOnDutyTotal, staffOnDutyTotal - Math.floor(Math.max(0, queuedCases - 2) / 4))),
      criticalPendingCount: todayAllSurgeries.filter((surgery) => surgery.type === 'emergency' && surgery.status !== 'completed' && surgery.status !== 'cancelled').length,
      unbilledCompletedCount: (state.unbilledCharges || []).filter((charge) => charge.sourceType === 'surgery' && charge.status === 'pending').length,
      workloadPercent: Math.max(0, 100 - Math.round((queuedCases / Math.max(1, todayAllSurgeries.length || 1)) * 100)),
    }
  };
}

function isAppointmentConflict(state, payload, ignoreId) {
  return (state.appointments || []).some((appointment) =>
    appointment.id !== ignoreId &&
    appointment.date === payload.date &&
    appointment.time === payload.time &&
    appointment.doctor === payload.doctor &&
    appointment.status !== 'cancelled' &&
    appointment.status !== 'no-show'
  );
}

async function handleRequest(req, res) {
  const requestUrl = new URL(req.url, `http://${req.headers.host}`);
  const pathname = requestUrl.pathname;
  const normalizedPathname = pathname.length > 1 ? pathname.replace(/\/+$/, '') : pathname;
  const platformPath = normalizedPathname === '/api/platform' || normalizedPathname.startsWith('/api/platform/')
    ? normalizedPathname.slice(4)
    : normalizedPathname;
  const requestState = readState();
  const requestContext = await buildRequestContext(req, requestState);
  attachRequestContext(requestState, requestContext);

  if (req.method === 'OPTIONS') {
    sendNoContent(res);
    return;
  }

  if (req.method === 'GET' && normalizedPathname === '/api/health') {
    sendJson(res, 200, { ok: true, service: 'hitas-backend', port: PORT, database: db.isDbEnabled() ? 'postgres' : 'json', timestamp: nowIso() });
    return;
  }

  if (
    requestContext.user &&
    !isPlatformUser(requestContext.user) &&
    isBlockedTenantStatus(requestContext.tenantStatus) &&
    !(req.method === 'POST' && normalizedPathname === '/api/auth/logout')
  ) {
    await deleteSessionRecord(requestState, requestContext.token);
    writeState(requestState);
    sendJsonWithCookie(res, 403, { message: tenantStatusErrorMessage(requestContext.tenantStatus) }, clearSessionCookie());
    return;
  }

  if (req.method === 'GET' && platformPath === '/platform/tenants') {
    const state = requestState;
    if (!isPlatformUser(requestContext.user)) {
      sendJson(res, 403, { message: 'Platform admin access is required.' });
      return;
    }
    const tenants = await listPlatformTenants(state);
    sendJson(res, 200, { tenants });
    return;
  }

  if (req.method === 'POST' && platformPath === '/platform/tenants') {
    const body = await parseBody(req);
    const state = requestState;
    if (!isPlatformUser(requestContext.user)) {
      sendJson(res, 403, { message: 'Platform admin access is required.' });
      return;
    }
    const tenants = await listPlatformTenants(state);
    const code = String(body.code || body.hospitalCode || '').trim().toUpperCase();
    if (!String(body.name || '').trim()) {
      sendJson(res, 400, { message: 'Hospital name is required.' });
      return;
    }
    if (!code) {
      sendJson(res, 400, { message: 'Hospital code is required.' });
      return;
    }
    if (tenants.some((tenant) => tenant.code === code && tenant.status !== 'deleted')) {
      sendJson(res, 409, { message: 'A tenant with this hospital code already exists.' });
      return;
    }
    const tenant = await savePlatformTenant(state, {
      ...body,
      id: body.id || createId('TNT', code),
      code,
      status: body.status || 'active'
    });
    addAuditLog(state, 'CREATE_TENANT', 'Platform', `Created tenant ${tenant.name}`, getActor(state, body) || SYSTEM_ACTOR);
    writeState(state);
    sendJson(res, 201, { tenant });
    return;
  }

  if (req.method === 'PATCH' && platformPath.match(/^\/platform\/tenants\/[^/]+$/)) {
    const tenantId = platformPath.split('/')[3];
    const body = await parseBody(req);
    const state = requestState;
    if (!isPlatformUser(requestContext.user)) {
      sendJson(res, 403, { message: 'Platform admin access is required.' });
      return;
    }
    const tenants = await listPlatformTenants(state);
    const current = tenants.find((tenant) => tenant.id === tenantId);
    if (!current) {
      sendJson(res, 404, { message: 'Tenant not found.' });
      return;
    }
    const nextCode = String(body.code || current.code).trim().toUpperCase();
    if (tenants.some((tenant) => tenant.id !== tenantId && tenant.code === nextCode && tenant.status !== 'deleted')) {
      sendJson(res, 409, { message: 'A tenant with this hospital code already exists.' });
      return;
    }
    const tenant = await savePlatformTenant(state, {
      ...current,
      ...body,
      id: current.id,
      code: nextCode,
      modules: body.modules ? { ...current.modules, ...body.modules } : current.modules,
      usage: { ...current.usage, ...(body.usage || {}) }
    });
    addAuditLog(state, 'UPDATE_TENANT', 'Platform', `Updated tenant ${tenant.name}`, getActor(state, body) || SYSTEM_ACTOR);
    writeState(state);
    sendJson(res, 200, { tenant });
    return;
  }

  if (req.method === 'DELETE' && platformPath.match(/^\/platform\/tenants\/[^/]+$/)) {
    const tenantId = platformPath.split('/')[3];
    const state = requestState;
    if (!isPlatformUser(requestContext.user)) {
      sendJson(res, 403, { message: 'Platform admin access is required.' });
      return;
    }
    const tenants = await listPlatformTenants(state);
    const current = tenants.find((tenant) => tenant.id === tenantId);
    if (!current) {
      sendJson(res, 404, { message: 'Tenant not found.' });
      return;
    }
    await cleanupTenantLifecycleResources(state, tenantId);
    const tenant = await savePlatformTenant(state, {
      ...current,
      adminUsers: (current.adminUsers || []).map((admin) => ({ ...admin, status: 'archived', updatedAt: nowIso() })),
      usage: { ...current.usage, users: 0, patients: 0, invoices: 0 },
      status: 'deleted'
    });
    addAuditLog(state, 'DELETE_TENANT', 'Platform', `Deleted tenant ${tenant.name}`, requestContext.user || SYSTEM_ACTOR);
    writeState(state);
    sendJson(res, 200, { tenant });
    return;
  }

  if (req.method === 'POST' && platformPath.match(/^\/platform\/tenants\/[^/]+\/admins$/)) {
    const tenantId = platformPath.split('/')[3];
    const body = await parseBody(req);
    const state = requestState;
    if (!isPlatformUser(requestContext.user)) {
      sendJson(res, 403, { message: 'Platform admin access is required.' });
      return;
    }
    const tenants = await listPlatformTenants(state);
    const current = tenants.find((tenant) => tenant.id === tenantId);
    if (!current) {
      sendJson(res, 404, { message: 'Tenant not found.' });
      return;
    }
    const email = String(body.email || '').trim().toLowerCase();
    if (!String(body.name || '').trim() || !email) {
      sendJson(res, 400, { message: 'Admin name and email are required.' });
      return;
    }
    if ((current.adminUsers || []).some((admin) => String(admin.email || '').trim().toLowerCase() === email && admin.status !== 'archived')) {
      sendJson(res, 409, { message: 'This tenant already has an admin with that email.' });
      return;
    }
    const admin = normalizeStoredPasswordRecord({
      id: body.id || createId('ADM', current.code),
      name: String(body.name).trim(),
      username: String(body.username || '').trim(),
      email,
      password: String(body.password || 'ChangeMe123').trim(),
      role: body.role || 'Super Admin',
      status: 'active',
      joinDate: nowIso().slice(0, 10),
      createdAt: nowIso()
    });
    const tenant = await savePlatformTenant(state, {
      ...current,
      adminUsers: [admin, ...(current.adminUsers || [])],
      usage: { ...current.usage, users: (current.adminUsers || []).filter((entry) => entry.status !== 'archived').length + 1 }
    });
    addAuditLog(state, 'CREATE_TENANT_ADMIN', 'Platform', `Created admin ${email} for ${tenant.name}`, getActor(state, body) || SYSTEM_ACTOR);
    writeState(state);
    sendJson(res, 201, { tenant, admin: sanitizeUser(admin) });
    return;
  }

  if (req.method === 'PATCH' && platformPath.match(/^\/platform\/tenants\/[^/]+\/admins\/[^/]+$/)) {
    const parts = platformPath.split('/');
    const tenantId = parts[3];
    const adminId = parts[5];
    const body = await parseBody(req);
    const state = requestState;
    if (!isPlatformUser(requestContext.user)) {
      sendJson(res, 403, { message: 'Platform admin access is required.' });
      return;
    }
    const tenants = await listPlatformTenants(state);
    const current = tenants.find((tenant) => tenant.id === tenantId);
    if (!current) {
      sendJson(res, 404, { message: 'Tenant not found.' });
      return;
    }
    const adminUsers = (current.adminUsers || []).map((admin) => {
      if (admin.id !== adminId) return admin;
      return normalizeStoredPasswordRecord({
        ...admin,
        name: body.name ? String(body.name).trim() : admin.name,
        username: body.username !== undefined ? String(body.username || '').trim() : admin.username,
        email: body.email ? String(body.email).trim().toLowerCase() : admin.email,
        password: body.password ? String(body.password).trim() : admin.password,
        status: body.status || admin.status,
        updatedAt: nowIso()
      }, body.password !== undefined ? body.password : undefined);
    });
    if (!adminUsers.some((admin) => admin.id === adminId)) {
      sendJson(res, 404, { message: 'Tenant admin not found.' });
      return;
    }
    const tenant = await savePlatformTenant(state, {
      ...current,
      adminUsers,
      usage: { ...current.usage, users: adminUsers.filter((entry) => entry.status !== 'archived').length }
    });
    addAuditLog(state, 'UPDATE_TENANT_ADMIN', 'Platform', `Updated tenant admin for ${tenant.name}`, getActor(state, body) || SYSTEM_ACTOR);
    writeState(state);
    sendJson(res, 200, { tenant });
    return;
  }

  if (req.method === 'GET' && platformPath === '/platform/users') {
    const state = requestState;
    if (!isPlatformUser(requestContext.user)) {
      sendJson(res, 403, { message: 'Platform admin access is required.' });
      return;
    }
    const users = await listTenantAdminUsersForAuth(state);
    sendJson(res, 200, { users: users.map((admin) => ({
      ...sanitizeUser(admin),
      loginId: getAdminLoginId(admin),
    })) });
    return;
  }

  if (req.method === 'GET' && normalizedPathname === '/api/bootstrap') {
    if (!requestContext.user) {
      sendJson(res, 401, { message: 'Authentication is required for this action.' });
      return;
    }
    if (!isPlatformUser(requestContext.user) && !requestContext.tenantId) {
      sendJson(res, 403, { message: 'Tenant context is required.' });
      return;
    }
    sendJson(res, 200, await buildBootstrapPayload(requestState, requestContext));
    return;
  }

  if (req.method === 'GET' && normalizedPathname === '/api/analytics/dashboard') {
    const actor = requireModuleAccess(res, requestState, 'dashboard', 'view');
    if (!actor) return;
    if (!requestContext.tenantId) {
      sendJson(res, 403, { message: 'Tenant context is required.' });
      return;
    }
    if (db.isDbEnabled()) {
      const state = {
        ...buildTenantStateView(requestState, requestContext.tenantId),
        patients: await db.listPatients(requestContext.tenantId),
        appointments: await db.listAppointments(requestContext.tenantId),
        labOrders: await db.listLabOrders(requestContext.tenantId),
        drugs: await db.listDrugs(requestContext.tenantId),
        invoices: await db.listInvoices(requestContext.tenantId),
        departments: mergeDepartmentDefaults(await db.listRecords('departments', requestContext.tenantId)),
        surgeries: await db.listRecords('surgeries', requestContext.tenantId)
      };
      sendJson(res, 200, buildDashboardAnalytics(state));
      return;
    }
    const state = buildTenantStateView(requestState, requestContext.tenantId);
    sendJson(res, 200, buildDashboardAnalytics(state));
    return;
  }

  if (req.method === 'GET' && normalizedPathname === '/api/analytics/appointments') {
    const actor = requireModuleAccess(res, requestState, 'appointments', 'view');
    if (!actor) return;
    if (!requestContext.tenantId) {
      sendJson(res, 403, { message: 'Tenant context is required.' });
      return;
    }
    const state = buildTenantStateView(requestState, requestContext.tenantId);
    sendJson(res, 200, buildAppointmentsAnalytics(state));
    return;
  }

  if (req.method === 'GET' && normalizedPathname === '/api/analytics/labs') {
    const actor = requireModuleAccess(res, requestState, 'labs', 'view');
    if (!actor) return;
    if (!requestContext.tenantId) {
      sendJson(res, 403, { message: 'Tenant context is required.' });
      return;
    }
    const state = buildTenantStateView(requestState, requestContext.tenantId);
    sendJson(res, 200, buildLabsAnalytics(state));
    return;
  }

  if (req.method === 'GET' && normalizedPathname === '/api/analytics/pharmacy') {
    const actor = requireModuleAccess(res, requestState, 'pharmacy', 'view');
    if (!actor) return;
    if (!requestContext.tenantId) {
      sendJson(res, 403, { message: 'Tenant context is required.' });
      return;
    }
    const state = buildTenantStateView(requestState, requestContext.tenantId);
    sendJson(res, 200, buildPharmacyAnalytics(state));
    return;
  }

  if (req.method === 'GET' && normalizedPathname === '/api/analytics/surgeries') {
    const actor = requireModuleAccess(res, requestState, 'surgeries', 'view');
    if (!actor) return;
    if (!requestContext.tenantId) {
      sendJson(res, 403, { message: 'Tenant context is required.' });
      return;
    }
    const state = buildTenantStateView(requestState, requestContext.tenantId);
    sendJson(res, 200, buildSurgeriesAnalytics(state));
    return;
  }

  if (req.method === 'GET' && normalizedPathname === '/api/subscription') {
    const actor = requireModuleAccess(res, requestState, 'settings', 'view');
    if (!actor) return;
    if (!requestContext.tenantId) {
      sendJson(res, 403, { message: 'Tenant context is required.' });
      return;
    }
    if (db.isDbEnabled()) {
      sendJson(res, 200, { subscription: await db.getSingleton(`${requestContext.tenantId}:subscription`) });
      return;
    }
    const state = requestState;
    sendJson(res, 200, { subscription: getTenantSingleton(state, requestContext.tenantId, 'subscription', null) });
    return;
  }

  if (req.method === 'GET' && normalizedPathname === '/api/operation-theatres') {
    const actor = requireModuleAccess(res, requestState, 'beds', 'view');
    if (!actor) return;
    if (!requestContext.tenantId) {
      sendJson(res, 403, { message: 'Tenant context is required.' });
      return;
    }
    if (db.isDbEnabled()) {
      sendJson(res, 200, { operationTheatres: await db.listRecords('operationTheatres', requestContext.tenantId) });
      return;
    }
    const state = requestState;
    sendJson(res, 200, { operationTheatres: getTenantCollection(state, 'operationTheatres', requestContext.tenantId) });
    return;
  }

  if (req.method === 'GET' && normalizedPathname === '/api/leave-requests') {
    const actor = requireModuleAccess(res, requestState, 'hr', 'view');
    if (!actor) return;
    if (!requestContext.tenantId) {
      sendJson(res, 403, { message: 'Tenant context is required.' });
      return;
    }
    if (db.isDbEnabled()) {
      sendJson(res, 200, { leaveRequests: await db.listRecords('leaveRequests', requestContext.tenantId) });
      return;
    }
    const state = requestState;
    sendJson(res, 200, { leaveRequests: getTenantCollection(state, 'leaveRequests', requestContext.tenantId) });
    return;
  }

  if (req.method === 'GET' && normalizedPathname === '/api/lab-results') {
    const actor = requireModuleAccess(res, requestState, 'labs', 'view');
    if (!actor) return;
    if (!requestContext.tenantId) {
      sendJson(res, 403, { message: 'Tenant context is required.' });
      return;
    }
    if (db.isDbEnabled()) {
      sendJson(res, 200, { labResults: await db.listRecords('labResults', requestContext.tenantId) });
      return;
    }
    const state = requestState;
    sendJson(res, 200, { labResults: getTenantCollection(state, 'labResults', requestContext.tenantId) });
    return;
  }

  if (req.method === 'GET' && normalizedPathname === '/api/pharmacy-returns') {
    const actor = requireModuleAccess(res, requestState, 'pharmacy', 'view');
    if (!actor) return;
    if (!requestContext.tenantId) {
      sendJson(res, 403, { message: 'Tenant context is required.' });
      return;
    }
    if (db.isDbEnabled()) {
      sendJson(res, 200, { pharmacyReturns: await db.listRecords('pharmacyReturns', requestContext.tenantId) });
      return;
    }
    const state = requestState;
    sendJson(res, 200, { pharmacyReturns: getTenantCollection(state, 'pharmacyReturns', requestContext.tenantId) });
    return;
  }

  if (req.method === 'GET' && normalizedPathname === '/api/purchase-orders') {
    const actor = requireModuleAccess(res, requestState, 'pharmacy', 'view');
    if (!actor) return;
    if (!requestContext.tenantId) {
      sendJson(res, 403, { message: 'Tenant context is required.' });
      return;
    }
    if (db.isDbEnabled()) {
      sendJson(res, 200, { purchaseOrders: await db.listRecords('purchaseOrders', requestContext.tenantId) });
      return;
    }
    const state = requestState;
    sendJson(res, 200, { purchaseOrders: getTenantCollection(state, 'purchaseOrders', requestContext.tenantId) });
    return;
  }

  if (req.method === 'GET' && normalizedPathname === '/api/unbilled-charges') {
    const actor = requireModuleAccess(res, requestState, 'billing', 'view');
    if (!actor) return;
    if (!requestContext.tenantId) {
      sendJson(res, 403, { message: 'Tenant context is required.' });
      return;
    }
    if (db.isDbEnabled()) {
      sendJson(res, 200, { unbilledCharges: await db.listUnbilledCharges(requestContext.tenantId) });
      return;
    }
    const state = requestState;
    sendJson(res, 200, { unbilledCharges: getTenantCollection(state, 'unbilledCharges', requestContext.tenantId) });
    return;
  }

  if (req.method === 'GET' && normalizedPathname === '/api/ledger-transactions') {
    const actor = requireModuleAccess(res, requestState, 'billing', 'view');
    if (!actor) return;
    if (!requestContext.tenantId) {
      sendJson(res, 403, { message: 'Tenant context is required.' });
      return;
    }
    if (db.isDbEnabled()) {
      sendJson(res, 200, { ledgerTransactions: await db.listRecords('ledgerTransactions', requestContext.tenantId) });
      return;
    }
    const state = requestState;
    sendJson(res, 200, { ledgerTransactions: getTenantCollection(state, 'ledgerTransactions', requestContext.tenantId) });
    return;
  }

  if (req.method === 'GET' && normalizedPathname === '/api/tasks') {
    if (!requestContext.tenantId) {
      sendJson(res, 403, { message: 'Tenant context is required.' });
      return;
    }
    if (db.isDbEnabled()) {
      sendJson(res, 200, { tasks: await db.listRecords('tasks', requestContext.tenantId) });
      return;
    }
    const state = requestState;
    sendJson(res, 200, { tasks: getTenantCollection(state, 'tasks', requestContext.tenantId) });
    return;
  }

  if (req.method === 'GET' && normalizedPathname === '/api/attendance') {
    const actor = requireModuleAccess(res, requestState, 'hr', 'view');
    if (!actor) return;
    if (!requestContext.tenantId) {
      sendJson(res, 403, { message: 'Tenant context is required.' });
      return;
    }
    if (db.isDbEnabled()) {
      sendJson(res, 200, { attendance: await db.listRecords('attendance', requestContext.tenantId) });
      return;
    }
    const state = requestState;
    sendJson(res, 200, { attendance: getTenantCollection(state, 'attendance', requestContext.tenantId) });
    return;
  }

  if (req.method === 'GET' && normalizedPathname === '/api/staff-documents') {
    const actor = requireModuleAccess(res, requestState, 'hr', 'view');
    if (!actor) return;
    if (!requestContext.tenantId) {
      sendJson(res, 403, { message: 'Tenant context is required.' });
      return;
    }
    if (db.isDbEnabled()) {
      sendJson(res, 200, {
        staffDocuments: normalizeStaffDocumentsResponse(await db.getSingleton(`${requestContext.tenantId}:staffDocuments`) || {})
      });
      return;
    }
    const state = requestState;
    sendJson(res, 200, {
      staffDocuments: normalizeStaffDocumentsResponse(getTenantSingleton(state, requestContext.tenantId, 'staffDocuments', {}) || {})
    });
    return;
  }

  if (req.method === 'GET' && normalizedPathname === '/api/salary-structures') {
    const actor = requireModuleAccess(res, requestState, 'hr', 'view');
    if (!actor) return;
    if (!requestContext.tenantId) {
      sendJson(res, 403, { message: 'Tenant context is required.' });
      return;
    }
    if (db.isDbEnabled()) {
      sendJson(res, 200, { salaryStructures: await db.getSingleton(`${requestContext.tenantId}:salaryStructures`) || {} });
      return;
    }
    const state = requestState;
    sendJson(res, 200, { salaryStructures: getTenantSingleton(state, requestContext.tenantId, 'salaryStructures', {}) || {} });
    return;
  }

  if (req.method === 'GET' && normalizedPathname === '/api/payroll-history') {
    const actor = requireModuleAccess(res, requestState, 'hr', 'view');
    if (!actor) return;
    if (!requestContext.tenantId) {
      sendJson(res, 403, { message: 'Tenant context is required.' });
      return;
    }
    if (db.isDbEnabled()) {
      sendJson(res, 200, { payrollHistory: await db.listRecords('payrollHistory', requestContext.tenantId) });
      return;
    }
    const state = requestState;
    sendJson(res, 200, { payrollHistory: getTenantCollection(state, 'payrollHistory', requestContext.tenantId) });
    return;
  }

  if (req.method === 'GET' && normalizedPathname === '/api/system-alerts') {
    const actor = requireModuleAccess(res, requestState, 'reports', 'view');
    if (!actor) return;
    if (!requestContext.tenantId) {
      sendJson(res, 403, { message: 'Tenant context is required.' });
      return;
    }
    if (db.isDbEnabled()) {
      sendJson(res, 200, { systemAlerts: await db.listRecords('systemAlerts', requestContext.tenantId) });
      return;
    }
    const state = requestState;
    sendJson(res, 200, { systemAlerts: getTenantCollection(state, 'systemAlerts', requestContext.tenantId) });
    return;
  }

  if (req.method === 'GET' && normalizedPathname === '/api/performance-trends') {
    const actor = requireModuleAccess(res, requestState, 'reports', 'view');
    if (!actor) return;
    if (!requestContext.tenantId) {
      sendJson(res, 403, { message: 'Tenant context is required.' });
      return;
    }
    if (db.isDbEnabled()) {
      sendJson(res, 200, { performanceTrendData: await db.listRecords('performanceTrendData', requestContext.tenantId) });
      return;
    }
    const state = requestState;
    sendJson(res, 200, { performanceTrendData: getTenantCollection(state, 'performanceTrendData', requestContext.tenantId) });
    return;
  }

  if (req.method === 'GET' && normalizedPathname === '/api/tariff-master') {
    const actor = requireModuleAccess(res, requestState, 'settings', 'view');
    if (!actor) return;
    if (!requestContext.tenantId) {
      sendJson(res, 403, { message: 'Tenant context is required.' });
      return;
    }
    if (db.isDbEnabled()) {
      sendJson(res, 200, { tariffMaster: await db.listRecords('tariffMaster', requestContext.tenantId) });
      return;
    }
    const state = requestState;
    sendJson(res, 200, { tariffMaster: getTenantCollection(state, 'tariffMaster', requestContext.tenantId) });
    return;
  }

  if (req.method === 'POST' && normalizedPathname === '/api/tariff-master') {
    const body = await parseBody(req);
    const state = requestState;
    if (!requestContext.tenantId) {
      sendJson(res, 403, { message: 'Tenant context is required.' });
      return;
    }
    if (!String(body.name || '').trim()) {
      sendJson(res, 400, { message: 'Tariff name is required.' });
      return;
    }
    const tariffItem = {
      ...body,
      id: body.id || createId('TRF', state.hospitalConfig && state.hospitalConfig.hospitalCode),
      name: String(body.name || '').trim(),
      category: body.category || 'other',
      billingLink: body.billingLink || body.category || 'other',
      basePrice: Number(body.basePrice || 0),
      priceCash: Number(body.priceCash ?? body.basePrice ?? 0),
      taxPercent: Number(body.taxPercent || 0),
      status: body.status || 'active',
      tenantId: requestContext.tenantId
    };
    if (db.isDbEnabled()) {
      const saved = await db.upsertRecord('tariffMaster', tariffItem, requestContext.tenantId);
      await db.audit('UPSERT_TARIFF', 'Settings', `Saved tariff ${saved.name}`, requestContext.user || SYSTEM_ACTOR, requestContext.tenantId);
      sendJson(res, 201, { tariffItem: saved });
      return;
    }
    const saved = upsertTenantCollectionRecord(state, 'tariffMaster', tariffItem, requestContext.tenantId);
    addAuditLog(state, 'UPSERT_TARIFF', 'Settings', `Saved tariff ${saved.name}`, requestContext.user || SYSTEM_ACTOR);
    writeState(state);
    sendJson(res, 201, { tariffItem: saved });
    return;
  }

  const tariffDeleteMatch = normalizedPathname.match(/^\/api\/tariff-master\/([^/]+)$/);
  if (req.method === 'DELETE' && tariffDeleteMatch) {
    const tariffItemId = decodeURIComponent(tariffDeleteMatch[1]);
    const state = requestState;
    if (!requestContext.tenantId) {
      sendJson(res, 403, { message: 'Tenant context is required.' });
      return;
    }
    if (db.isDbEnabled()) {
      const removed = await db.deleteRecord('tariffMaster', tariffItemId, requestContext.tenantId);
      if (!removed) {
        sendJson(res, 404, { message: 'Tariff item not found.' });
        return;
      }
      await db.audit('DELETE_TARIFF', 'Settings', `Deleted tariff ${removed.name}`, requestContext.user || SYSTEM_ACTOR, requestContext.tenantId);
      sendJson(res, 200, { tariffItem: removed });
      return;
    }
    const removed = deleteTenantCollectionRecord(state, 'tariffMaster', tariffItemId, requestContext.tenantId);
    if (!removed) {
      sendJson(res, 404, { message: 'Tariff item not found.' });
      return;
    }
    addAuditLog(state, 'DELETE_TARIFF', 'Settings', `Deleted tariff ${removed.name}`, requestContext.user || SYSTEM_ACTOR);
    writeState(state);
    sendJson(res, 200, { tariffItem: removed });
    return;
  }

  if (req.method === 'GET' && normalizedPathname === '/api/surgery-templates') {
    const actor = requireModuleAccess(res, requestState, 'surgeries', 'view');
    if (!actor) return;
    if (!requestContext.tenantId) {
      sendJson(res, 403, { message: 'Tenant context is required.' });
      return;
    }
    if (db.isDbEnabled()) {
      sendJson(res, 200, {
        surgeryTemplates: await db.listRecords('surgeryTemplates', requestContext.tenantId),
        surgeryTemplateMeta: await db.getSingleton(`${requestContext.tenantId}:surgeryTemplateMeta`) || { favorites: [], recent: [] }
      });
      return;
    }
    const state = requestState;
    sendJson(res, 200, {
      surgeryTemplates: getTenantCollection(state, 'surgeryTemplates', requestContext.tenantId),
      surgeryTemplateMeta: getTenantSingleton(state, requestContext.tenantId, 'surgeryTemplateMeta', { favorites: [], recent: [] }) || { favorites: [], recent: [] }
    });
    return;
  }

  if (req.method === 'GET' && normalizedPathname === '/api/lab-templates') {
    const actor = requireModuleAccess(res, requestState, 'labs', 'view');
    if (!actor) return;
    if (!requestContext.tenantId) {
      sendJson(res, 403, { message: 'Tenant context is required.' });
      return;
    }
    if (db.isDbEnabled()) {
      sendJson(res, 200, {
        labTemplates: await db.listRecords('labTemplates', requestContext.tenantId),
        labTemplateMeta: await db.getSingleton(`${requestContext.tenantId}:labTemplateMeta`) || { favorites: [], recent: [] }
      });
      return;
    }
    const state = requestState;
    sendJson(res, 200, {
      labTemplates: getTenantCollection(state, 'labTemplates', requestContext.tenantId),
      labTemplateMeta: getTenantSingleton(state, requestContext.tenantId, 'labTemplateMeta', { favorites: [], recent: [] }) || { favorites: [], recent: [] }
    });
    return;
  }

  if (req.method === 'GET' && normalizedPathname.startsWith('/api/preferences/')) {
    if (!requestContext.tenantId) {
      sendJson(res, 403, { message: 'Tenant context is required for preferences.' });
      return;
    }
    const key = decodeURIComponent(normalizedPathname.slice('/api/preferences/'.length));
    const preferences = readTenantPreferences(requestContext.tenantId);
    sendJson(res, 200, { key, value: preferences[key] });
    return;
  }

  if (req.method === 'PUT' && normalizedPathname.startsWith('/api/preferences/')) {
    if (!requestContext.tenantId) {
      sendJson(res, 403, { message: 'Tenant context is required for preferences.' });
      return;
    }
    const key = decodeURIComponent(normalizedPathname.slice('/api/preferences/'.length));
    const body = await parseBody(req);
    const value = writeTenantPreference(requestContext.tenantId, key, body.value);
    sendJson(res, 200, { key, value });
    return;
  }

  if (req.method === 'GET' && normalizedPathname.startsWith('/api/id-sequences/')) {
    if (!requestContext.tenantId) {
      sendJson(res, 403, { message: 'Tenant context is required for generated ids.' });
      return;
    }
    const kind = decodeURIComponent(normalizedPathname.slice('/api/id-sequences/'.length)).trim().toLowerCase();
    const value = await peekNextGeneratedValue(kind, requestState, requestContext.tenantId);
    if (!value) {
      sendJson(res, 404, { message: 'Generated id type not found.' });
      return;
    }
    sendJson(res, 200, { kind, value });
    return;
  }

  if (req.method === 'POST' && normalizedPathname === '/api/auth/login') {
    const body = await parseBody(req);
    const email = String(body.email || '').trim().toLowerCase();
    const password = String(body.password || '').trim();
    const state = requestState;
    const createSessionResponse = async (user, action, details, actor) => {
      const token = createSessionToken();
      const sanitizedUser = sanitizeUser(user);
      await upsertSessionRecord(state, {
        id: token,
        token,
        user: sanitizedUser,
        createdAt: nowIso(),
        updatedAt: nowIso()
      });
      if (db.isDbEnabled()) {
        await db.audit(action, 'Auth', details, actor || sanitizedUser, getTenantIdForUser(sanitizedUser));
      }
      addAuditLog(state, action, 'Auth', details, actor || sanitizedUser);
      writeState(state);
      sendJsonWithCookie(res, 200, { user: sanitizedUser }, buildSessionCookie(token));
    };
    if (PLATFORM_ADMIN_PASSWORD && email === PLATFORM_ADMIN_EMAIL && password === PLATFORM_ADMIN_PASSWORD) {
      await createSessionResponse(PLATFORM_ADMIN_USER, 'PLATFORM_LOGIN', `App Super Admin ${email} logged in`, PLATFORM_ADMIN_USER);
      return;
    }
    if (db.isDbEnabled()) {
      const dbAdmin = (await db.listRecords('admins', DEFAULT_TENANT_ID)).find((entry) =>
        String(entry.email || '').trim().toLowerCase() === email &&
        entry.status !== 'archived' &&
        matchesUserPassword(entry, password)
      );
      if (dbAdmin) {
        const persistedAdmin = await persistUserPasswordUpgrade(state, dbAdmin, DEFAULT_TENANT_ID);
        await createSessionResponse(withTenant(persistedAdmin, getTenantIdForUser(persistedAdmin)), 'LOGIN', `User ${persistedAdmin.email} logged in`, persistedAdmin);
        return;
      }

      const tenantAdmin = (await listTenantAdminUsersForAuth(state)).find((entry) =>
        String(entry.email || '').trim().toLowerCase() === email &&
        entry.status !== 'archived' &&
        matchesUserPassword(entry, password)
      );
      if (!tenantAdmin) {
        sendJson(res, 401, { message: 'Invalid email or password' });
        return;
      }
      if (isBlockedTenantStatus(tenantAdmin.tenantStatus)) {
        sendJson(res, 403, { message: tenantStatusErrorMessage(tenantAdmin.tenantStatus) });
        return;
      }
      const persistedTenantAdmin = await persistTenantAdminPasswordUpgrade(state, tenantAdmin);
      await createSessionResponse(persistedTenantAdmin, 'LOGIN', `User ${persistedTenantAdmin.email} logged in`, persistedTenantAdmin);
      return;
    }
    const admin = getTenantCollection(state, 'admins', DEFAULT_TENANT_ID).find((entry) =>
      String(entry.email || '').trim().toLowerCase() === email &&
      entry.status !== 'archived' &&
      matchesUserPassword(entry, password)
    );

    if (!admin) {
      const tenantAdmin = (await listTenantAdminUsersForAuth(state)).find((entry) =>
        String(entry.email || '').trim().toLowerCase() === email &&
        entry.status !== 'archived' &&
        matchesUserPassword(entry, password)
      );
      if (!tenantAdmin) {
        sendJson(res, 401, { message: 'Invalid email or password' });
        return;
      }
      if (isBlockedTenantStatus(tenantAdmin.tenantStatus)) {
        sendJson(res, 403, { message: tenantStatusErrorMessage(tenantAdmin.tenantStatus) });
        return;
      }
      const persistedTenantAdmin = await persistTenantAdminPasswordUpgrade(state, tenantAdmin);
      await createSessionResponse(persistedTenantAdmin, 'LOGIN', `User ${persistedTenantAdmin.email} logged in`, persistedTenantAdmin);
      return;
    }

    const persistedAdmin = await persistUserPasswordUpgrade(state, admin, DEFAULT_TENANT_ID);
    await createSessionResponse(withTenant(persistedAdmin, getTenantIdForUser(persistedAdmin)), 'LOGIN', `User ${persistedAdmin.email} logged in`, persistedAdmin);
    return;
  }

  if (req.method === 'POST' && normalizedPathname === '/api/auth/logout') {
    const state = requestState;
    const actor = requestContext.user;
    await deleteSessionRecord(state, requestContext.token);
    if (db.isDbEnabled()) {
      await db.audit('LOGOUT', 'Auth', 'User logged out', actor || SYSTEM_ACTOR, requestContext.tenantId);
    }
    addAuditLog(state, 'LOGOUT', 'Auth', 'User logged out', actor || SYSTEM_ACTOR);
    writeState(state);
    sendJsonWithCookie(res, 200, { ok: true }, clearSessionCookie());
    return;
  }

  if (req.method === 'POST' && normalizedPathname === '/api/auth/change-password') {
    const actor = requestContext.user;
    if (!actor) {
      sendJson(res, 401, { message: 'You must be logged in to change your password.' });
      return;
    }
    if (isPlatformUser(actor)) {
      sendJson(res, 400, { message: 'Platform admin password must be managed from environment configuration.' });
      return;
    }
    if (!requestContext.tenantId) {
      sendJson(res, 403, { message: 'Tenant context is required.' });
      return;
    }
    const body = await parseBody(req);
    const currentPassword = String(body.currentPassword || '').trim();
    const newPassword = String(body.newPassword || '').trim();
    const minLength = Math.max(6, Number(getTenantPasswordPolicy(requestState, requestContext.tenantId)?.passwordMinLength || 8));
    const validationError = validatePasswordValue(newPassword, minLength);
    if (validationError) {
      sendJson(res, 400, { message: validationError });
      return;
    }
    if (!currentPassword) {
      sendJson(res, 400, { message: 'Current password is required.' });
      return;
    }
    if (currentPassword === newPassword) {
      sendJson(res, 400, { message: 'New password must be different from the current password.' });
      return;
    }

    const saveUpdatedUser = async (currentRecord) => {
      if (!currentRecord) {
        sendJson(res, 404, { message: 'User account not found.' });
        return;
      }
      if (!matchesUserPassword(currentRecord, currentPassword)) {
        sendJson(res, 401, { message: 'Current password is incorrect.' });
        return;
      }
      const nextUser = normalizeStoredPasswordRecord({
        ...currentRecord,
        passwordSetRequired: false,
        updatedAt: nowIso()
      }, newPassword);
      const savedUser = db.isDbEnabled()
        ? await db.upsertRecord('admins', nextUser, requestContext.tenantId)
        : upsertTenantCollectionRecord(requestState, 'admins', nextUser, requestContext.tenantId);
      const sanitizedUser = sanitizeUser(savedUser);
      if (requestContext.token) {
        await upsertSessionRecord(requestState, {
          ...(requestContext.session || { id: requestContext.token, token: requestContext.token, createdAt: nowIso() }),
          id: requestContext.token,
          token: requestContext.token,
          user: sanitizedUser,
          updatedAt: nowIso()
        });
      }
      if (db.isDbEnabled()) {
        await db.audit('CHANGE_PASSWORD_SELF', 'Auth', `User ${savedUser.email} changed their password`, sanitizedUser, requestContext.tenantId);
      }
      addAuditLog(requestState, 'CHANGE_PASSWORD_SELF', 'Auth', `User ${savedUser.email} changed their password`, sanitizedUser);
      writeState(requestState);
      sendJson(res, 200, { user: sanitizedUser });
    };

    if (db.isDbEnabled()) {
      const currentRecord = await db.getRecord('admins', actor.id, requestContext.tenantId);
      await saveUpdatedUser(currentRecord);
      return;
    }

    const currentRecord = getTenantCollection(requestState, 'admins', requestContext.tenantId).find((entry) => entry.id === actor.id) || null;
    await saveUpdatedUser(currentRecord);
    return;
  }

  if (req.method === 'GET' && normalizedPathname === '/api/staff') {
    const actor = requireModuleAccess(res, requestState, 'hr', 'view');
    if (!actor) return;
    if (!requestContext.tenantId) {
      sendJson(res, 403, { message: 'Tenant context is required.' });
      return;
    }
    if (db.isDbEnabled()) {
      sendJson(res, 200, { staff: normalizeStaffListResponse(await db.listRecords('staff', requestContext.tenantId)) });
      return;
    }
    const state = requestState;
    sendJson(res, 200, { staff: normalizeStaffListResponse(getTenantCollection(state, 'staff', requestContext.tenantId)) });
    return;
  }

  if (req.method === 'POST' && normalizedPathname === '/api/staff') {
    const body = await parseBody(req);
    const state = requestState;
    const actor = requireModuleAccess(res, state, 'hr', 'edit', body);
    if (!actor) return;
    if (!requestContext.tenantId) {
      sendJson(res, 403, { message: 'Tenant context is required.' });
      return;
    }
    const name = String(body.name || '').trim();
    if (!name) {
      sendJson(res, 400, { message: 'Staff name is required.' });
      return;
    }
    const existingStaff = db.isDbEnabled() ? await db.listRecords('staff', requestContext.tenantId) : getTenantCollection(state, 'staff', requestContext.tenantId);
    const staffNoValue = String(body.staffNo || '').trim().toUpperCase();
    if (staffNoValue.length > 8) {
      sendJson(res, 400, { message: 'Staff number must be 8 characters or fewer.' });
      return;
    }
    const staffNo = staffNoValue.toLowerCase();
    const email = String(body.email || '').trim().toLowerCase();
    const duplicateStaff = existingStaff.find((staffMember) => {
      const sameStaffNo = staffNo && String(staffMember.staffNo || '').trim().toLowerCase() === staffNo;
      const sameEmail = email && String(staffMember.email || '').trim().toLowerCase() === email;
      const sameNameAndDepartment =
        String(staffMember.name || '').trim().toLowerCase() === name.toLowerCase() &&
        String(staffMember.department || '').trim().toLowerCase() === String(body.department || '').trim().toLowerCase();
      return sameStaffNo || sameEmail || sameNameAndDepartment;
    });
    if (duplicateStaff) {
      sendJson(res, 409, { message: 'A matching staff profile already exists.' });
      return;
    }
    const created = {
      id: body.id || createId('ST', state.hospitalConfig && state.hospitalConfig.hospitalCode),
      ...body,
      staffNo: staffNoValue || body.staffNo || '',
      name,
      role: body.role || '',
      department: body.department || '',
      shift: body.shift || 'morning',
      phone: body.phone || '',
      joinDate: body.joinDate || nowIso().slice(0, 10),
      status: body.status || 'on-duty',
      rating: Number(body.rating || 4),
      currentStatus: body.currentStatus || 'available',
      tenantId: requestContext.tenantId
    };
    if (db.isDbEnabled()) {
      const saved = await db.upsertRecord('staff', created, requestContext.tenantId);
      await db.audit('CREATE_STAFF', 'HR', `Created staff ${saved.name}`, actor, requestContext.tenantId);
      sendJson(res, 201, { staff: buildStaffResponse(saved) });
      return;
    }
    upsertTenantCollectionRecord(state, 'staff', created, requestContext.tenantId);
    addAuditLog(state, 'CREATE_STAFF', 'HR', `Created staff ${created.name}`, actor);
    writeState(state);
    sendJson(res, 201, { staff: buildStaffResponse(created) });
    return;
  }

  if (req.method === 'PATCH' && normalizedPathname.match(/^\/api\/staff\/[^/]+$/)) {
    const staffId = normalizedPathname.split('/').pop();
    const body = await parseBody(req);
    const state = requestState;
    const actor = requireModuleAccess(res, state, 'hr', 'edit', body);
    if (!actor) return;
    if (!requestContext.tenantId) {
      sendJson(res, 403, { message: 'Tenant context is required.' });
      return;
    }
    if (Object.prototype.hasOwnProperty.call(body, 'staffNo')) {
      const staffNoValue = String(body.staffNo || '').trim().toUpperCase();
      if (staffNoValue.length > 8) {
        sendJson(res, 400, { message: 'Staff number must be 8 characters or fewer.' });
        return;
      }
      body.staffNo = staffNoValue;
    }
    if (db.isDbEnabled()) {
      const current = await db.getRecord('staff', staffId, requestContext.tenantId);
      if (!current) {
        sendJson(res, 404, { message: 'Staff member not found.' });
        return;
      }
      const next = { ...current, ...body, id: current.id };
      const saved = await db.upsertRecord('staff', next, requestContext.tenantId);
      await db.audit('UPDATE_STAFF', 'HR', `Updated staff ${saved.name}`, actor, requestContext.tenantId);
      sendJson(res, 200, { staff: buildStaffResponse(saved) });
      return;
    }
    const next = updateTenantCollectionRecord(state, 'staff', staffId, (current) => ({ ...current, ...body, id: current.id }), requestContext.tenantId);
    if (!next) {
      sendJson(res, 404, { message: 'Staff member not found.' });
      return;
    }
    addAuditLog(state, 'UPDATE_STAFF', 'HR', `Updated staff ${next.name}`, actor);
    writeState(state);
    sendJson(res, 200, { staff: buildStaffResponse(next) });
    return;
  }

  if (req.method === 'POST' && normalizedPathname.match(/^\/api\/staff\/[^/]+\/avatar$/)) {
    const staffId = normalizedPathname.split('/')[3];
    const body = await parseBody(req);
    const state = requestState;
    const actor = requireModuleAccess(res, state, 'hr', 'edit', body);
    if (!actor) return;
    if (!requestContext.tenantId) {
      sendJson(res, 403, { message: 'Tenant context is required.' });
      return;
    }
    if (!String(body.avatar || '').trim()) {
      sendJson(res, 400, { message: 'Avatar file is required.' });
      return;
    }
    const current = db.isDbEnabled()
      ? await db.getRecord('staff', staffId, requestContext.tenantId)
      : getTenantCollection(state, 'staff', requestContext.tenantId).find((entry) => entry.id === staffId);
    if (!current) {
      sendJson(res, 404, { message: 'Staff member not found.' });
      return;
    }
    const fileMeta = writeTenantFile(
      requestContext.tenantId,
      'staff-avatars',
      `avatar-${staffId}`,
      body.avatar,
      String(body.mimeType || '').trim()
    );
    if (String(current.avatarPath || '').trim() && current.avatarPath !== fileMeta.contentPath) {
      cleanupStoredFile(current.avatarPath);
    }
    const next = {
      ...current,
      avatar: `/api/staff/${encodeURIComponent(staffId)}/avatar/content`,
      avatarPath: fileMeta.contentPath,
      avatarMimeType: fileMeta.mimeType
    };
    if (db.isDbEnabled()) {
      const saved = await db.upsertRecord('staff', next, requestContext.tenantId);
      await db.audit('UPDATE_STAFF_AVATAR', 'HR', `Updated avatar for ${saved.name}`, actor, requestContext.tenantId);
      sendJson(res, 200, { staff: buildStaffResponse(saved) });
      return;
    }
    const saved = updateTenantCollectionRecord(state, 'staff', staffId, () => next, requestContext.tenantId);
    addAuditLog(state, 'UPDATE_STAFF_AVATAR', 'HR', `Updated avatar for ${saved.name}`, actor);
    writeState(state);
    sendJson(res, 200, { staff: buildStaffResponse(saved) });
    return;
  }

  if (req.method === 'GET' && normalizedPathname.match(/^\/api\/staff\/[^/]+\/avatar\/content$/)) {
    const staffId = normalizedPathname.split('/')[3];
    if (!requestContext.user) {
      sendJson(res, 401, { message: 'Authentication is required for this action.' });
      return;
    }
    if (!requestContext.tenantId) {
      sendJson(res, 403, { message: 'Tenant context is required.' });
      return;
    }
    const canView =
      hasModuleAccess(requestState, requestContext.user, 'hr', 'view') ||
      String(requestContext.user.staffId || '').trim() === String(staffId || '').trim() ||
      String(requestContext.user.id || '').trim() === String(staffId || '').trim();
    if (!canView) {
      sendJson(res, 403, { message: 'You do not have access to this avatar.' });
      return;
    }
    const current = db.isDbEnabled()
      ? await db.getRecord('staff', staffId, requestContext.tenantId)
      : getTenantCollection(requestState, 'staff', requestContext.tenantId).find((entry) => entry.id === staffId);
    if (!current || !String(current.avatarPath || '').trim()) {
      sendJson(res, 404, { message: 'Avatar not found.' });
      return;
    }
    const absolutePath = absoluteStoredPath(current.avatarPath);
    if (!fs.existsSync(absolutePath) || !fs.statSync(absolutePath).isFile()) {
      sendJson(res, 404, { message: 'Avatar file not found.' });
      return;
    }
    sendFile(res, absolutePath, String(current.avatarMimeType || '').trim() || 'application/octet-stream');
    return;
  }

  if (req.method === 'DELETE' && normalizedPathname.match(/^\/api\/staff\/[^/]+$/)) {
    const staffId = normalizedPathname.split('/').pop();
    const state = requestState;
    const actor = requireModuleAccess(res, state, 'hr', 'edit');
    if (!actor) return;
    if (!requestContext.tenantId) {
      sendJson(res, 403, { message: 'Tenant context is required.' });
      return;
    }
    if (db.isDbEnabled()) {
      const removedRecord = await db.deleteRecord('staff', staffId, requestContext.tenantId);
      if (!removedRecord) {
        sendJson(res, 404, { message: 'Staff member not found.' });
        return;
      }
      if (String(removedRecord.avatarPath || '').trim()) {
        cleanupStoredFile(removedRecord.avatarPath);
      }
      const staffDocuments = getStaffDocumentsByStaffId(
        { tenantState: { [requestContext.tenantId]: { staffDocuments: await db.getSingleton(`${requestContext.tenantId}:staffDocuments`) || {} } } },
        requestContext.tenantId
      );
      const salaryStructures = { ...(await db.getSingleton(`${requestContext.tenantId}:salaryStructures`) || {}) };
      for (const document of Array.isArray(staffDocuments[staffId]) ? staffDocuments[staffId] : []) {
        cleanupStoredFile(document?.contentPath);
      }
      delete staffDocuments[staffId];
      delete salaryStructures[staffId];
      await db.setSingleton(`${requestContext.tenantId}:staffDocuments`, staffDocuments);
      await db.setSingleton(`${requestContext.tenantId}:salaryStructures`, salaryStructures);
      await db.audit('DELETE_STAFF', 'HR', `Deleted staff ${removedRecord.name}`, actor, requestContext.tenantId);
      sendJson(res, 200, { staff: removedRecord });
      return;
    }
    const removed = deleteTenantCollectionRecord(state, 'staff', staffId, requestContext.tenantId);
    if (!removed) {
      sendJson(res, 404, { message: 'Staff member not found.' });
      return;
    }
    if (String(removed.avatarPath || '').trim()) {
      cleanupStoredFile(removed.avatarPath);
    }
    const staffDocuments = getStaffDocumentsByStaffId(state, requestContext.tenantId);
    const salaryStructures = { ...(getTenantSingleton(state, requestContext.tenantId, 'salaryStructures', {}) || {}) };
    for (const document of Array.isArray(staffDocuments[staffId]) ? staffDocuments[staffId] : []) {
      cleanupStoredFile(document?.contentPath);
    }
    delete staffDocuments[staffId];
    delete salaryStructures[staffId];
    setStaffDocumentsByStaffId(state, requestContext.tenantId, staffDocuments);
    setTenantSingleton(state, requestContext.tenantId, 'salaryStructures', salaryStructures);
    addAuditLog(state, 'DELETE_STAFF', 'HR', `Deleted staff ${removed.name}`, actor);
    writeState(state);
    sendJson(res, 200, { staff: removed });
    return;
  }

  if (req.method === 'POST' && normalizedPathname.match(/^\/api\/staff\/[^/]+\/documents$/)) {
    const staffId = normalizedPathname.split('/')[3];
    const body = await parseBody(req);
    const state = requestState;
    const actor = requireModuleAccess(res, state, 'hr', 'edit', body);
    if (!actor) return;
    if (!requestContext.tenantId) {
      sendJson(res, 403, { message: 'Tenant context is required.' });
      return;
    }
    if (!String(body.name || '').trim() || !String(body.fileDataUrl || '').trim()) {
      sendJson(res, 400, { message: 'Document name and file are required.' });
      return;
    }
    const documentId = String(body.id || createId('SDOC', getTenantSingleton(state, requestContext.tenantId, 'hospitalConfig', state.hospitalConfig)?.hospitalCode)).trim();
    const fileMeta = writeTenantFile(
      requestContext.tenantId,
      'staff-documents',
      documentId,
      body.fileDataUrl,
      String(body.mimeType || '').trim()
    );
    const created = {
      id: documentId,
      staffId,
      name: String(body.name || 'Document').trim(),
      category: body.category || 'other',
      sizeLabel: body.sizeLabel || `${fileMeta.sizeBytes} B`,
      mimeType: fileMeta.mimeType,
      uploadedOn: body.uploadedOn || nowIso(),
      contentPath: fileMeta.contentPath
    };
    const staffDocuments = getStaffDocumentsByStaffId(state, requestContext.tenantId);
    staffDocuments[staffId] = [created, ...(staffDocuments[staffId] || [])];
    setStaffDocumentsByStaffId(state, requestContext.tenantId, staffDocuments);
    addAuditLog(state, 'ADD_STAFF_DOCUMENT', 'HR', `Added document ${created.name} for ${staffId}`, actor);
    writeState(state);
    sendJson(res, 201, { document: buildStaffDocumentResponse(created, staffId) });
    return;
  }

  if (req.method === 'DELETE' && normalizedPathname.match(/^\/api\/staff\/[^/]+\/documents\/[^/]+$/)) {
    const parts = normalizedPathname.split('/');
    const staffId = parts[3];
    const documentId = parts[5];
    const state = requestState;
    const actor = requireModuleAccess(res, state, 'hr', 'edit');
    if (!actor) return;
    if (!requestContext.tenantId) {
      sendJson(res, 403, { message: 'Tenant context is required.' });
      return;
    }
    const staffDocuments = getStaffDocumentsByStaffId(state, requestContext.tenantId);
    const currentDocs = Array.isArray(staffDocuments[staffId]) ? staffDocuments[staffId] : [];
    const removed = currentDocs.find((document) => document.id === documentId) || null;
    const nextDocs = currentDocs.filter((document) => document.id !== documentId);
    if (!removed) {
      sendJson(res, 404, { message: 'Document not found.' });
      return;
    }
    cleanupStoredFile(removed.contentPath);
    staffDocuments[staffId] = nextDocs;
    setStaffDocumentsByStaffId(state, requestContext.tenantId, staffDocuments);
    addAuditLog(state, 'DELETE_STAFF_DOCUMENT', 'HR', `Removed document ${documentId} for ${staffId}`, actor);
    writeState(state);
    sendJson(res, 200, { ok: true });
    return;
  }

  if (req.method === 'GET' && normalizedPathname.match(/^\/api\/staff-documents\/[^/]+\/content$/)) {
    const documentId = normalizedPathname.split('/')[3];
    const actor = requireModuleAccess(res, requestState, 'hr', 'view');
    if (!actor) return;
    if (!requestContext.tenantId) {
      sendJson(res, 403, { message: 'Tenant context is required.' });
      return;
    }
    const found = findStaffDocument(requestState, requestContext.tenantId, documentId);
    if (!found) {
      sendJson(res, 404, { message: 'Document not found.' });
      return;
    }
    const absolutePath = absoluteStoredPath(found.document.contentPath);
    if (!fs.existsSync(absolutePath) || !fs.statSync(absolutePath).isFile()) {
      sendJson(res, 404, { message: 'Document file not found.' });
      return;
    }
    sendFile(res, absolutePath, found.document.mimeType || 'application/octet-stream');
    return;
  }

  if (req.method === 'PATCH' && normalizedPathname.match(/^\/api\/staff\/[^/]+\/salary-structure$/)) {
    const staffId = normalizedPathname.split('/')[3];
    const body = await parseBody(req);
    const state = requestState;
    const actor = requireModuleAccess(res, state, 'hr', 'edit', body);
    if (!actor) return;
    if (!requestContext.tenantId) {
      sendJson(res, 403, { message: 'Tenant context is required.' });
      return;
    }
    const salaryStructures = { ...(getTenantSingleton(state, requestContext.tenantId, 'salaryStructures', {}) || {}) };
    salaryStructures[staffId] = {
      base: Number(body.base || 0),
      hra: Number(body.hra || 0),
      ta: Number(body.ta || 0),
      otherAllowances: Number(body.otherAllowances || 0),
      pf: Number(body.pf || 0),
      tax: Number(body.tax || 0),
      otherDeductions: Number(body.otherDeductions || 0)
    };
    setTenantSingleton(state, requestContext.tenantId, 'salaryStructures', salaryStructures);
    addAuditLog(state, 'UPDATE_SALARY_STRUCTURE', 'HR', `Updated salary structure for ${staffId}`, actor);
    writeState(state);
    sendJson(res, 200, { structure: salaryStructures[staffId] });
    return;
  }

  if (req.method === 'POST' && normalizedPathname === '/api/attendance') {
    const body = await parseBody(req);
    const state = requestState;
    const actor = requireModuleAccess(res, state, 'hr', 'edit', body);
    if (!actor) return;
    if (!requestContext.tenantId) {
      sendJson(res, 403, { message: 'Tenant context is required.' });
      return;
    }
    if (!String(body.staffId || '').trim()) {
      sendJson(res, 400, { message: 'Staff ID is required.' });
      return;
    }
    const nextRecord = {
      ...body,
      id: body.id || `${body.staffId}-${body.date || nowIso().slice(0, 10)}`,
      staffId: body.staffId,
      date: body.date || nowIso().slice(0, 10),
      checkIn: body.checkIn || '-',
      checkOut: body.checkOut || '-',
      status: body.status || 'Present',
      hours: body.hours || '-',
      tenantId: requestContext.tenantId
    };
    if (db.isDbEnabled()) {
      const saved = await db.upsertRecord('attendance', nextRecord, requestContext.tenantId);
      await db.audit('MARK_ATTENDANCE', 'HR', `Marked attendance for ${body.staffId} as ${saved.status}`, actor, requestContext.tenantId);
      sendJson(res, 200, { attendance: saved });
      return;
    }
    upsertTenantCollectionRecord(state, 'attendance', nextRecord, requestContext.tenantId);
    addAuditLog(state, 'MARK_ATTENDANCE', 'HR', `Marked attendance for ${body.staffId} as ${nextRecord.status}`, actor);
    writeState(state);
    sendJson(res, 200, { attendance: nextRecord });
    return;
  }

  if (req.method === 'POST' && normalizedPathname === '/api/leave-requests') {
    const body = await parseBody(req);
    const state = requestState;
    const actor = requireModuleAccess(res, state, 'hr', 'edit', body);
    if (!actor) return;
    if (!requestContext.tenantId) {
      sendJson(res, 403, { message: 'Tenant context is required.' });
      return;
    }
    const created = {
      id: body.id || createId('LVR', getTenantSingleton(state, requestContext.tenantId, 'hospitalConfig', state.hospitalConfig)?.hospitalCode),
      ...body,
      staffId: body.staffId,
      type: body.type || 'Other',
      startDate: body.startDate || nowIso().slice(0, 10),
      endDate: body.endDate || nowIso().slice(0, 10),
      reason: body.reason || '',
      status: body.status || 'Pending',
      appliedOn: body.appliedOn || nowIso().slice(0, 10),
      tenantId: requestContext.tenantId
    };
    if (db.isDbEnabled()) {
      const saved = await db.upsertRecord('leaveRequests', created, requestContext.tenantId);
      await db.audit('CREATE_LEAVE_REQUEST', 'HR', `Created leave request ${saved.id}`, actor, requestContext.tenantId);
      sendJson(res, 201, { leaveRequest: saved });
      return;
    }
    upsertTenantCollectionRecord(state, 'leaveRequests', created, requestContext.tenantId);
    addAuditLog(state, 'CREATE_LEAVE_REQUEST', 'HR', `Created leave request ${created.id}`, actor);
    writeState(state);
    sendJson(res, 201, { leaveRequest: created });
    return;
  }

  if (req.method === 'PATCH' && normalizedPathname.match(/^\/api\/leave-requests\/[^/]+$/)) {
    const requestId = normalizedPathname.split('/').pop();
    const body = await parseBody(req);
    const state = requestState;
    const actor = requireModuleAccess(res, state, 'hr', 'edit', body);
    if (!actor) return;
    if (!requestContext.tenantId) {
      sendJson(res, 403, { message: 'Tenant context is required.' });
      return;
    }
    const next = updateTenantCollectionRecord(
      state,
      'leaveRequests',
      requestId,
      (current) => ({ ...current, ...body, id: current.id }),
      requestContext.tenantId
    );
    if (!next) {
      sendJson(res, 404, { message: 'Leave request not found.' });
      return;
    }
    addAuditLog(state, 'UPDATE_LEAVE_STATUS', 'HR', `Updated leave request ${next.id} to ${next.status}`, actor);
    writeState(state);
    sendJson(res, 200, { leaveRequest: next });
    return;
  }

  if (req.method === 'GET' && normalizedPathname === '/api/assets') {
    const actor = requireModuleAccess(res, requestState, 'reports', 'view');
    if (!actor) return;
    if (!requestContext.tenantId) {
      sendJson(res, 403, { message: 'Tenant context is required.' });
      return;
    }
    if (db.isDbEnabled()) {
      sendJson(res, 200, { assets: await db.listRecords('hospitalAssets', requestContext.tenantId) });
      return;
    }
    const state = requestState;
    sendJson(res, 200, { assets: getTenantCollection(state, 'hospitalAssets', requestContext.tenantId) });
    return;
  }

  if (req.method === 'POST' && normalizedPathname === '/api/assets') {
    const body = await parseBody(req);
    const state = requestState;
    const actor = requireModuleAccess(res, state, 'reports', 'edit', body);
    if (!actor) return;
    if (!requestContext.tenantId) {
      sendJson(res, 403, { message: 'Tenant context is required.' });
      return;
    }
    const name = String(body.name || '').trim();
    if (!name) {
      sendJson(res, 400, { message: 'Asset name is required.' });
      return;
    }
    const created = {
      id: body.id || createId('AST', state.hospitalConfig && state.hospitalConfig.hospitalCode),
      ...body,
      name,
      serialNumber: String(body.serialNumber || '').trim(),
      department: String(body.department || '').trim(),
      location: String(body.location || '').trim(),
      purchaseDate: body.purchaseDate || nowIso().slice(0, 10),
      purchaseCost: Number(body.purchaseCost || 0),
      status: body.status || 'Available',
      category: body.category || 'Equipment',
      tenantId: requestContext.tenantId
    };
    if (db.isDbEnabled()) {
      const saved = await db.upsertRecord('hospitalAssets', created, requestContext.tenantId);
      await db.audit('CREATE_ASSET', 'Assets', `Created asset ${saved.name}`, actor, requestContext.tenantId);
      sendJson(res, 201, { asset: saved });
      return;
    }
    upsertTenantCollectionRecord(state, 'hospitalAssets', created, requestContext.tenantId);
    addAuditLog(state, 'CREATE_ASSET', 'Assets', `Created asset ${created.name}`, actor);
    writeState(state);
    sendJson(res, 201, { asset: created });
    return;
  }

  if (req.method === 'PATCH' && normalizedPathname.startsWith('/api/assets/')) {
    const assetId = normalizedPathname.split('/').pop();
    const body = await parseBody(req);
    const state = requestState;
    const actor = requireModuleAccess(res, state, 'reports', 'edit', body);
    if (!actor) return;
    if (!requestContext.tenantId) {
      sendJson(res, 403, { message: 'Tenant context is required.' });
      return;
    }
    if (db.isDbEnabled()) {
      const current = await db.getRecord('hospitalAssets', assetId, requestContext.tenantId);
      if (!current) {
        sendJson(res, 404, { message: 'Asset not found.' });
        return;
      }
      const next = {
        ...current,
        ...body,
        id: current.id,
        name: body.name ? String(body.name).trim() : current.name,
        serialNumber: body.serialNumber ? String(body.serialNumber).trim() : current.serialNumber,
        department: body.department ? String(body.department).trim() : current.department,
        location: body.location ? String(body.location).trim() : current.location,
        purchaseCost: body.purchaseCost !== undefined ? Number(body.purchaseCost || 0) : current.purchaseCost
      };
      const saved = await db.upsertRecord('hospitalAssets', next, requestContext.tenantId);
      await db.audit('UPDATE_ASSET', 'Assets', `Updated asset ${saved.name}`, actor, requestContext.tenantId);
      sendJson(res, 200, { asset: saved });
      return;
    }
    const next = updateTenantCollectionRecord(
      state,
      'hospitalAssets',
      assetId,
      (current) => ({
        ...current,
        ...body,
        id: current.id,
        name: body.name ? String(body.name).trim() : current.name,
        serialNumber: body.serialNumber ? String(body.serialNumber).trim() : current.serialNumber,
        department: body.department ? String(body.department).trim() : current.department,
        location: body.location ? String(body.location).trim() : current.location,
        purchaseCost: body.purchaseCost !== undefined ? Number(body.purchaseCost || 0) : current.purchaseCost
      }),
      requestContext.tenantId
    );
    if (!next) {
      sendJson(res, 404, { message: 'Asset not found.' });
      return;
    }
    addAuditLog(state, 'UPDATE_ASSET', 'Assets', `Updated asset ${next.name}`, actor);
    writeState(state);
    sendJson(res, 200, { asset: next });
    return;
  }

  if (req.method === 'DELETE' && normalizedPathname.startsWith('/api/assets/')) {
    const assetId = normalizedPathname.split('/').pop();
    const state = requestState;
    const actor = requireModuleAccess(res, state, 'reports', 'edit');
    if (!actor) return;
    if (!requestContext.tenantId) {
      sendJson(res, 403, { message: 'Tenant context is required.' });
      return;
    }
    if (db.isDbEnabled()) {
      const removedRecord = await db.deleteRecord('hospitalAssets', assetId, requestContext.tenantId);
      if (!removedRecord) {
        sendJson(res, 404, { message: 'Asset not found.' });
        return;
      }
      await db.audit('DELETE_ASSET', 'Assets', `Deleted asset ${removedRecord.name}`, actor, requestContext.tenantId);
      sendJson(res, 200, { asset: removedRecord });
      return;
    }
    const removed = deleteTenantCollectionRecord(state, 'hospitalAssets', assetId, requestContext.tenantId);
    if (!removed) {
      sendJson(res, 404, { message: 'Asset not found.' });
      return;
    }
    addAuditLog(state, 'DELETE_ASSET', 'Assets', `Deleted asset ${removed.name}`, actor);
    writeState(state);
    sendJson(res, 200, { asset: removed });
    return;
  }

  if (req.method === 'GET' && normalizedPathname === '/api/auth/me') {
    sendJson(res, 200, { user: requestContext.user });
    return;
  }

  if (req.method === 'GET' && normalizedPathname === '/api/users') {
    const actor = requireModuleAccess(res, requestState, 'settings', 'view');
    if (!actor) return;
    if (!requestContext.tenantId) {
      sendJson(res, 403, { message: 'Tenant context is required.' });
      return;
    }
    const state = requestState;
    sendJson(res, 200, { users: (await listAdminUsersForTenant(state, requestContext.tenantId)).map(sanitizeUser) });
    return;
  }

  if (req.method === 'POST' && normalizedPathname === '/api/users') {
    const body = await parseBody(req);
    const state = requestState;
    const actor = requireModuleAccess(res, state, 'settings', 'edit', body);
    if (!actor) return;
    if (!requestContext.tenantId) {
      sendJson(res, 403, { message: 'Tenant context is required.' });
      return;
    }
    const email = String(body.email || '').trim().toLowerCase();
    if (!email) {
      sendJson(res, 400, { message: 'User email is required.' });
      return;
    }
    const existingUsers = await listAdminUsersForTenant(state, requestContext.tenantId);
    if (existingUsers.some((entry) => String(entry.email || '').trim().toLowerCase() === email)) {
      sendJson(res, 409, { message: 'A user with this email already exists.' });
      return;
    }
    if (!ensureCanManageUserRole(res, actor, null, body.role || 'Admin')) {
      return;
    }
    const requestedPassword = String(body.password || '').trim();
    const minLength = Math.max(6, Number(getTenantPasswordPolicy(state, requestContext.tenantId)?.passwordMinLength || 8));
    if (requestedPassword) {
      const validationError = validatePasswordValue(requestedPassword, minLength);
      if (validationError) {
        sendJson(res, 400, { message: validationError });
        return;
      }
    }
    const created = normalizeStoredPasswordRecord({
      id: body.id || createId('ADM', state.hospitalConfig && state.hospitalConfig.hospitalCode),
      name: String(body.name || '').trim() || 'New User',
      username: body.username || '',
      email,
      password: requestedPassword || 'changeme123',
      staffId: body.staffId || undefined,
      role: body.role || 'Admin',
      status: body.status || 'active',
      joinDate: body.joinDate || new Date().toISOString().slice(0, 10),
      avatar: body.avatar || '',
      department: body.department || '',
      mfaRequired: !!body.mfaRequired,
      passwordSetRequired: body.passwordSetRequired !== undefined ? !!body.passwordSetRequired : true,
      moduleRights: body.moduleRights || undefined,
      tenantId: requestContext.tenantId
    });
    if (db.isDbEnabled()) {
      const saved = await db.upsertRecord('admins', created, requestContext.tenantId);
      await db.audit('CREATE_USER', 'Settings', `Created user ${saved.email}`, actor || saved, requestContext.tenantId);
      sendJson(res, 201, { user: sanitizeUser(saved) });
      return;
    }
    upsertTenantCollectionRecord(state, 'admins', created, requestContext.tenantId);
    addAuditLog(state, 'CREATE_USER', 'Settings', `Created user ${created.email}`, actor || created);
    writeState(state);
    sendJson(res, 201, { user: sanitizeUser(created) });
    return;
  }

  if (req.method === 'POST' && normalizedPathname.match(/^\/api\/users\/[^/]+\/reset-password$/)) {
    const userId = normalizedPathname.split('/')[3];
    const body = await parseBody(req);
    const state = requestState;
    const actor = requireModuleAccess(res, state, 'settings', 'edit', body);
    if (!actor) return;
    if (!requestContext.tenantId) {
      sendJson(res, 403, { message: 'Tenant context is required.' });
      return;
    }
    if (String(actor.id || '') === String(userId || '')) {
      sendJson(res, 400, { message: 'Use the change password flow to update your own password.' });
      return;
    }
    const newPassword = String(body.newPassword ?? body.password ?? '').trim();
    const minLength = Math.max(6, Number(getTenantPasswordPolicy(state, requestContext.tenantId)?.passwordMinLength || 8));
    const validationError = validatePasswordValue(newPassword, minLength);
    if (validationError) {
      sendJson(res, 400, { message: validationError });
      return;
    }

    const { directUser, platformTenant, platformUser, mergedUser } = await findTenantAdminUserSources(state, requestContext.tenantId, userId);
    if (!mergedUser) {
      sendJson(res, 404, { message: 'User not found.' });
      return;
    }
    if (!ensureCanManageUserRole(res, actor, mergedUser, mergedUser.role)) {
      return;
    }

    const updatedAt = nowIso();
    let savedDirectUser = null;
    let savedPlatformUser = null;

    if (directUser) {
      const nextDirectUser = normalizeStoredPasswordRecord({
        ...directUser,
        passwordSetRequired: true,
        updatedAt,
      }, newPassword);
      if (db.isDbEnabled()) {
        savedDirectUser = await db.upsertRecord('admins', nextDirectUser, requestContext.tenantId);
      } else {
        savedDirectUser = updateTenantCollectionRecord(state, 'admins', userId, () => nextDirectUser, requestContext.tenantId);
      }
    }

    if (platformTenant && platformUser) {
      const nextPlatformUser = normalizeStoredPasswordRecord({
        ...platformUser,
        passwordSetRequired: true,
        updatedAt,
      }, newPassword);
      const savedTenant = await saveTenantPlatformAdmin(
        state,
        platformTenant,
        (platformTenant.adminUsers || []).map((user) => String(user && user.id || '').trim() === String(userId || '').trim() ? nextPlatformUser : user)
      );
      savedPlatformUser = (savedTenant?.adminUsers || []).find((user) => String(user && user.id || '').trim() === String(userId || '').trim()) || nextPlatformUser;
    }

    const savedUser = sanitizeUser(savedDirectUser || savedPlatformUser || mergedUser);
    if (db.isDbEnabled()) {
      await db.audit('RESET_USER_PASSWORD', 'Settings', `Reset password for ${savedUser.email}`, actor, requestContext.tenantId);
    } else {
      addAuditLog(state, 'RESET_USER_PASSWORD', 'Settings', `Reset password for ${savedUser.email}`, actor);
      writeState(state);
    }
    sendJson(res, 200, { user: savedUser });
    return;
  }

  if (req.method === 'PATCH' && normalizedPathname.startsWith('/api/users/')) {
    const userId = normalizedPathname.split('/').pop();
    const body = await parseBody(req);
    const state = requestState;
    const actor = requireModuleAccess(res, state, 'settings', 'edit', body);
    if (!actor) return;
    if (!requestContext.tenantId) {
      sendJson(res, 403, { message: 'Tenant context is required.' });
      return;
    }

    const { directUser, platformTenant, platformUser, mergedUser } = await findTenantAdminUserSources(state, requestContext.tenantId, userId);
    if (!mergedUser) {
      sendJson(res, 404, { message: 'User not found.' });
      return;
    }
    if (!ensureCanManageUserRole(res, actor, mergedUser, body.role || mergedUser.role)) {
      return;
    }
    const nextPassword = body.password !== undefined && String(body.password || '').trim()
      ? String(body.password || '').trim()
      : undefined;
    if (nextPassword) {
      const minLength = Math.max(6, Number(getTenantPasswordPolicy(state, requestContext.tenantId)?.passwordMinLength || 8));
      const validationError = validatePasswordValue(nextPassword, minLength);
      if (validationError) {
        sendJson(res, 400, { message: validationError });
        return;
      }
    }

    const updatedAt = nowIso();
    let savedDirectUser = null;
    let savedPlatformUser = null;

    if (directUser) {
      const nextDirectUser = normalizeStoredPasswordRecord({
        ...directUser,
        ...body,
        id: directUser.id,
        email: body.email ? String(body.email).trim().toLowerCase() : directUser.email,
        updatedAt,
      }, nextPassword);
      if (db.isDbEnabled()) {
        savedDirectUser = await db.upsertRecord('admins', nextDirectUser, requestContext.tenantId);
      } else {
        savedDirectUser = updateTenantCollectionRecord(state, 'admins', userId, () => nextDirectUser, requestContext.tenantId);
      }
    }

    if (platformTenant && platformUser) {
      const nextPlatformUser = normalizeStoredPasswordRecord({
        ...platformUser,
        ...body,
        id: platformUser.id,
        email: body.email ? String(body.email).trim().toLowerCase() : platformUser.email,
        updatedAt,
      }, nextPassword);
      const savedTenant = await saveTenantPlatformAdmin(
        state,
        platformTenant,
        (platformTenant.adminUsers || []).map((user) => String(user && user.id || '').trim() === String(userId || '').trim() ? nextPlatformUser : user)
      );
      savedPlatformUser = (savedTenant?.adminUsers || []).find((user) => String(user && user.id || '').trim() === String(userId || '').trim()) || nextPlatformUser;
    }

    const savedUser = sanitizeUser({
      ...(savedPlatformUser || platformUser || {}),
      ...(savedDirectUser || directUser || {}),
      tenantId: requestContext.tenantId,
      tenantName: platformTenant?.name || mergedUser.tenantName,
      tenantCode: platformTenant?.code || mergedUser.tenantCode,
      tenantStatus: platformTenant?.status || mergedUser.tenantStatus,
    });
    if (db.isDbEnabled()) {
      await db.audit('UPDATE_USER', 'Settings', `Updated user ${savedUser.email}`, actor, requestContext.tenantId);
    } else {
      addAuditLog(state, 'UPDATE_USER', 'Settings', `Updated user ${savedUser.email}`, actor);
      writeState(state);
    }
    sendJson(res, 200, { user: savedUser });
    return;
  }

  if (req.method === 'DELETE' && normalizedPathname.startsWith('/api/users/')) {
    const userId = normalizedPathname.split('/').pop();
    const state = requestState;
    const actor = requireModuleAccess(res, state, 'settings', 'edit');
    if (!actor) return;
    if (!requestContext.tenantId) {
      sendJson(res, 403, { message: 'Tenant context is required.' });
      return;
    }
    if (String(actor.id || '') === String(userId || '')) {
      sendJson(res, 403, { message: 'Users cannot delete their own account.' });
      return;
    }

    const { directUser, platformTenant, platformUser, mergedUser } = await findTenantAdminUserSources(state, requestContext.tenantId, userId);
    if (!mergedUser) {
      sendJson(res, 404, { message: 'User not found.' });
      return;
    }
    if (!ensureCanManageUserRole(res, actor, mergedUser, mergedUser.role)) {
      return;
    }

    let removedDirectUser = null;
    let removedPlatformUser = null;

    if (directUser) {
      if (db.isDbEnabled()) {
        removedDirectUser = await db.deleteRecord('admins', userId, requestContext.tenantId);
      } else {
        removedDirectUser = deleteTenantCollectionRecord(state, 'admins', userId, requestContext.tenantId);
      }
    }

    if (platformTenant && platformUser) {
      removedPlatformUser = platformUser;
      await saveTenantPlatformAdmin(
        state,
        platformTenant,
        (platformTenant.adminUsers || []).filter((user) => String(user && user.id || '').trim() !== String(userId || '').trim())
      );
    }

    const removedUser = sanitizeUser(removedDirectUser || removedPlatformUser || mergedUser);
    if (db.isDbEnabled()) {
      await db.audit('DELETE_USER', 'Settings', `Deleted user ${removedUser.email}`, actor, requestContext.tenantId);
    } else {
      addAuditLog(state, 'DELETE_USER', 'Settings', `Deleted user ${removedUser.email}`, actor);
      writeState(state);
    }
    sendJson(res, 200, { user: removedUser });
    return;
  }

  if (req.method === 'GET' && normalizedPathname === '/api/departments') {
    const actor = requireModuleAccess(res, requestState, 'settings', 'view');
    if (!actor) return;
    if (!requestContext.tenantId) {
      sendJson(res, 403, { message: 'Tenant context is required.' });
      return;
    }
    if (db.isDbEnabled()) {
      sendJson(res, 200, { departments: mergeDepartmentDefaults(await db.listRecords('departments', requestContext.tenantId)) });
      return;
    }
    const state = requestState;
    sendJson(res, 200, { departments: getTenantCollection(state, 'departments', requestContext.tenantId) });
    return;
  }

  if (req.method === 'POST' && normalizedPathname === '/api/departments') {
    const body = await parseBody(req);
    const state = requestState;
    const actor = requireModuleAccess(res, state, 'settings', 'edit', body);
    if (!actor) return;
    if (!requestContext.tenantId) {
      sendJson(res, 403, { message: 'Tenant context is required.' });
      return;
    }
    const name = String(body.name || '').trim();
    if (!name) {
      sendJson(res, 400, { message: 'Department name is required.' });
      return;
    }
    if (getTenantCollection(state, 'departments', requestContext.tenantId).some((department) => String(department.name || '').trim().toLowerCase() === name.toLowerCase())) {
      sendJson(res, 409, { message: 'Department already exists.' });
      return;
    }
    const created = {
      id: body.id || createId('DEPT', state.hospitalConfig && state.hospitalConfig.hospitalCode),
      name,
      type: body.type || 'Clinical',
      floor: body.floor || '',
      phoneExt: body.phoneExt || '',
      status: body.status || 'Active',
      color: body.color || '#3B82F6'
    };
    if (db.isDbEnabled()) {
      const saved = await db.upsertRecord('departments', created, requestContext.tenantId);
      await db.audit('CREATE_DEPARTMENT', 'Settings', `Created department ${saved.name}`, actor, requestContext.tenantId);
      sendJson(res, 201, { department: saved });
      return;
    }
    upsertTenantCollectionRecord(state, 'departments', created, requestContext.tenantId);
    addAuditLog(state, 'CREATE_DEPARTMENT', 'Settings', `Created department ${created.name}`, actor);
    writeState(state);
    sendJson(res, 201, { department: created });
    return;
  }

  if (req.method === 'PATCH' && normalizedPathname.startsWith('/api/departments/')) {
    const departmentId = normalizedPathname.split('/').pop();
    const body = await parseBody(req);
    const state = requestState;
    const actor = requireModuleAccess(res, state, 'settings', 'edit', body);
    if (!actor) return;
    if (!requestContext.tenantId) {
      sendJson(res, 403, { message: 'Tenant context is required.' });
      return;
    }
    if (db.isDbEnabled()) {
      const current = await db.getRecord('departments', departmentId, requestContext.tenantId);
      if (!current) {
        sendJson(res, 404, { message: 'Department not found.' });
        return;
      }
      const next = { ...current, ...body, id: current.id, name: String(body.name || current.name || '').trim() };
      const saved = await db.upsertRecord('departments', next, requestContext.tenantId);
      await db.audit('UPDATE_DEPARTMENT', 'Settings', `Updated department ${saved.name}`, actor, requestContext.tenantId);
      sendJson(res, 200, { department: saved });
      return;
    }
    const next = updateTenantCollectionRecord(
      state,
      'departments',
      departmentId,
      (current) => ({ ...current, ...body, id: current.id, name: String(body.name || current.name || '').trim() }),
      requestContext.tenantId
    );
    if (!next) {
      sendJson(res, 404, { message: 'Department not found.' });
      return;
    }
    addAuditLog(state, 'UPDATE_DEPARTMENT', 'Settings', `Updated department ${next.name}`, actor);
    writeState(state);
    sendJson(res, 200, { department: next });
    return;
  }

  if (req.method === 'DELETE' && normalizedPathname.startsWith('/api/departments/')) {
    const departmentId = normalizedPathname.split('/').pop();
    const state = requestState;
    const actor = requireModuleAccess(res, state, 'settings', 'edit');
    if (!actor) return;
    if (!requestContext.tenantId) {
      sendJson(res, 403, { message: 'Tenant context is required.' });
      return;
    }
    if (db.isDbEnabled()) {
      const removedRecord = await db.deleteRecord('departments', departmentId, requestContext.tenantId);
      if (!removedRecord) {
        sendJson(res, 404, { message: 'Department not found.' });
        return;
      }
      await db.audit('DELETE_DEPARTMENT', 'Settings', `Deleted department ${removedRecord.name}`, actor, requestContext.tenantId);
      sendJson(res, 200, { department: removedRecord });
      return;
    }
    const removed = deleteTenantCollectionRecord(state, 'departments', departmentId, requestContext.tenantId);
    if (!removed) {
      sendJson(res, 404, { message: 'Department not found.' });
      return;
    }
    addAuditLog(state, 'DELETE_DEPARTMENT', 'Settings', `Deleted department ${removed.name}`, actor);
    writeState(state);
    sendJson(res, 200, { department: removed });
    return;
  }

  if (req.method === 'GET' && normalizedPathname === '/api/hospital-config') {
    const actor = requireModuleAccess(res, requestState, 'settings', 'view');
    if (!actor) return;
    if (!requestContext.tenantId) {
      sendJson(res, 403, { message: 'Tenant context is required.' });
      return;
    }
    if (db.isDbEnabled()) {
      const storedConfig = await db.getSingleton(`${requestContext.tenantId}:hospitalConfig`) || {};
      sendJson(res, 200, {
        hospitalConfig: resolveTenantHospitalConfig(requestState, requestContext.tenantId, storedConfig)
      });
      return;
    }
    const state = requestState;
    sendJson(res, 200, {
      hospitalConfig: resolveTenantHospitalConfig(state, requestContext.tenantId, getTenantSingleton(state, requestContext.tenantId, 'hospitalConfig', {}) || {})
    });
    return;
  }

  if (req.method === 'GET' && normalizedPathname === '/api/hospital-logo/content') {
    if (!requestContext.user) {
      sendJson(res, 401, { message: 'Authentication is required for this action.' });
      return;
    }
    if (!requestContext.tenantId) {
      sendJson(res, 403, { message: 'Tenant context is required.' });
      return;
    }
    const config = db.isDbEnabled()
      ? await db.getSingleton(`${requestContext.tenantId}:hospitalConfig`) || {}
      : getTenantSingleton(requestState, requestContext.tenantId, 'hospitalConfig', {}) || {};
    if (!String(config?.logoPath || '').trim()) {
      sendJson(res, 404, { message: 'Hospital logo not found.' });
      return;
    }
    const absolutePath = absoluteStoredPath(config.logoPath);
    if (!fs.existsSync(absolutePath) || !fs.statSync(absolutePath).isFile()) {
      sendJson(res, 404, { message: 'Hospital logo file not found.' });
      return;
    }
    sendFile(res, absolutePath, String(config.logoMimeType || '').trim() || 'application/octet-stream');
    return;
  }

  if (req.method === 'PATCH' && normalizedPathname === '/api/hospital-config') {
    const body = await parseBody(req);
    const state = requestState;
    const actor = requireModuleAccess(res, state, 'settings', 'edit', body);
    if (!actor) return;
    if (!requestContext.tenantId) {
      sendJson(res, 403, { message: 'Tenant context is required.' });
      return;
    }
    const currentConfig = resolveTenantHospitalConfig(
      state,
      requestContext.tenantId,
      getTenantSingleton(state, requestContext.tenantId, 'hospitalConfig', {}) || {}
    );
    const nextConfig = { ...currentConfig, ...(body || {}) };
    const nextLogo = String(body?.logo ?? currentConfig.logo ?? '').trim();
    const currentLogoPath = String(currentConfig.logoPath || '').trim();
    if (Object.prototype.hasOwnProperty.call(body || {}, 'logo')) {
      if (!nextLogo) {
        if (currentLogoPath) cleanupStoredFile(currentLogoPath);
        nextConfig.logo = '';
        delete nextConfig.logoPath;
        delete nextConfig.logoMimeType;
      } else if (parseDataUrl(nextLogo)) {
        const fileMeta = writeTenantFile(
          requestContext.tenantId,
          'hospital-branding',
          `hospital-logo-${requestContext.tenantId}`,
          nextLogo,
          ''
        );
        if (currentLogoPath && currentLogoPath !== fileMeta.contentPath) cleanupStoredFile(currentLogoPath);
        nextConfig.logo = '/api/hospital-logo/content';
        nextConfig.logoPath = fileMeta.contentPath;
        nextConfig.logoMimeType = fileMeta.mimeType;
      } else if (nextLogo === '/api/hospital-logo/content' && currentLogoPath) {
        nextConfig.logo = '/api/hospital-logo/content';
        nextConfig.logoPath = currentLogoPath;
        nextConfig.logoMimeType = currentConfig.logoMimeType;
      } else {
        if (currentLogoPath) cleanupStoredFile(currentLogoPath);
        nextConfig.logo = nextLogo;
        delete nextConfig.logoPath;
        delete nextConfig.logoMimeType;
      }
    }
    setTenantSingleton(state, requestContext.tenantId, 'hospitalConfig', nextConfig);
    if (db.isDbEnabled()) {
      const saved = await db.setSingleton(`${requestContext.tenantId}:hospitalConfig`, nextConfig);
      await db.audit('UPDATE_HOSPITAL_CONFIG', 'Settings', 'Updated hospital configuration', actor, requestContext.tenantId);
      sendJson(res, 200, { hospitalConfig: buildHospitalConfigResponse(saved) });
      return;
    }
    addAuditLog(state, 'UPDATE_HOSPITAL_CONFIG', 'Settings', 'Updated hospital configuration', actor);
    writeState(state);
    sendJson(res, 200, { hospitalConfig: buildHospitalConfigResponse(nextConfig) });
    return;
  }

  if (req.method === 'GET' && normalizedPathname === '/api/access-requests') {
    if (!requestContext.tenantId) {
      sendJson(res, 403, { message: 'Tenant context is required.' });
      return;
    }
    if (db.isDbEnabled()) {
      sendJson(res, 200, { accessRequests: await db.listRecords('accessRequests', requestContext.tenantId) });
      return;
    }
    const state = requestState;
    sendJson(res, 200, { accessRequests: getTenantCollection(state, 'accessRequests', requestContext.tenantId) });
    return;
  }

  if (req.method === 'POST' && normalizedPathname === '/api/access-requests') {
    const body = await parseBody(req);
    const state = requestState;
    const actor = requireModuleAccess(res, state, 'settings', 'edit', body);
    if (!actor) return;
    if (!requestContext.tenantId) {
      sendJson(res, 403, { message: 'Tenant context is required.' });
      return;
    }
    if (!String(body.targetUserId || '').trim()) {
      sendJson(res, 400, { message: 'Target user is required.' });
      return;
    }
    const created = {
      ...body,
      id: body.id || createId('ARQ', state.hospitalConfig && state.hospitalConfig.hospitalCode),
      status: body.status || 'pending',
      requestedAt: body.requestedAt || nowIso()
    };
    if (db.isDbEnabled()) {
      const saved = await db.upsertRecord('accessRequests', withTenant(created, requestContext.tenantId), requestContext.tenantId);
      await db.audit('CREATE_ACCESS_REQUEST', 'Settings', `Created access request ${saved.id}`, actor, requestContext.tenantId);
      sendJson(res, 201, { accessRequest: saved });
      return;
    }
    upsertTenantCollectionRecord(state, 'accessRequests', created, requestContext.tenantId);
    addAuditLog(state, 'CREATE_ACCESS_REQUEST', 'Settings', `Created access request ${created.id}`, actor);
    writeState(state);
    sendJson(res, 201, { accessRequest: created });
    return;
  }

  if (req.method === 'PATCH' && normalizedPathname.startsWith('/api/access-requests/')) {
    const requestId = normalizedPathname.split('/').pop();
    const body = await parseBody(req);
    const state = requestState;
    const actor = requireModuleAccess(res, state, 'settings', 'edit', body);
    if (!actor) return;
    if (!requestContext.tenantId) {
      sendJson(res, 403, { message: 'Tenant context is required.' });
      return;
    }
    if (db.isDbEnabled()) {
      const current = await db.getRecord('accessRequests', requestId, requestContext.tenantId);
      if (!current) {
        sendJson(res, 404, { message: 'Access request not found.' });
        return;
      }
      const next = { ...current, ...body, id: current.id };
      const saved = await db.upsertRecord('accessRequests', next, requestContext.tenantId);
      await db.audit('UPDATE_ACCESS_REQUEST', 'Settings', `Updated access request ${saved.id}`, actor, requestContext.tenantId);
      sendJson(res, 200, { accessRequest: saved });
      return;
    }
    const next = updateTenantCollectionRecord(state, 'accessRequests', requestId, (current) => ({ ...current, ...body, id: current.id }), requestContext.tenantId);
    if (!next) {
      sendJson(res, 404, { message: 'Access request not found.' });
      return;
    }
    addAuditLog(state, 'UPDATE_ACCESS_REQUEST', 'Settings', `Updated access request ${next.id}`, actor);
    writeState(state);
    sendJson(res, 200, { accessRequest: next });
    return;
  }

  if (req.method === 'GET' && normalizedPathname === '/api/user-invites') {
    const actor = requireModuleAccess(res, requestState, 'settings', 'view');
    if (!actor) return;
    if (!requestContext.tenantId) {
      sendJson(res, 403, { message: 'Tenant context is required.' });
      return;
    }
    if (db.isDbEnabled()) {
      sendJson(res, 200, { userInvites: await db.listRecords('userInvites', requestContext.tenantId) });
      return;
    }
    const state = requestState;
    sendJson(res, 200, { userInvites: getTenantCollection(state, 'userInvites', requestContext.tenantId) });
    return;
  }

  if (req.method === 'POST' && normalizedPathname === '/api/user-invites') {
    const body = await parseBody(req);
    const state = requestState;
    const actor = requireModuleAccess(res, state, 'settings', 'edit', body);
    if (!actor) return;
    if (!requestContext.tenantId) {
      sendJson(res, 403, { message: 'Tenant context is required.' });
      return;
    }
    const email = String(body.email || '').trim().toLowerCase();
    if (!email) {
      sendJson(res, 400, { message: 'Invite email is required.' });
      return;
    }
    if (!ensureCanManageUserRole(res, actor, null, body.role || 'Front Desk')) {
      return;
    }
    const created = {
      ...body,
      id: body.id || createId('INV', state.hospitalConfig && state.hospitalConfig.hospitalCode),
      email,
      status: body.status || 'pending',
      invitedAt: body.invitedAt || nowIso()
    };
    if (db.isDbEnabled()) {
      const saved = await db.upsertRecord('userInvites', withTenant(created, requestContext.tenantId), requestContext.tenantId);
      await db.audit('CREATE_USER_INVITE', 'Settings', `Created user invite ${saved.email}`, actor, requestContext.tenantId);
      sendJson(res, 201, { userInvite: saved });
      return;
    }
    upsertTenantCollectionRecord(state, 'userInvites', created, requestContext.tenantId);
    addAuditLog(state, 'CREATE_USER_INVITE', 'Settings', `Created user invite ${created.email}`, actor);
    writeState(state);
    sendJson(res, 201, { userInvite: created });
    return;
  }

  if (req.method === 'PATCH' && normalizedPathname.startsWith('/api/user-invites/')) {
    const inviteId = normalizedPathname.split('/').pop();
    const body = await parseBody(req);
    const state = requestState;
    const actor = requireModuleAccess(res, state, 'settings', 'edit', body);
    if (!actor) return;
    if (!requestContext.tenantId) {
      sendJson(res, 403, { message: 'Tenant context is required.' });
      return;
    }
    if (db.isDbEnabled()) {
      const current = await db.getRecord('userInvites', inviteId, requestContext.tenantId);
      if (!current) {
        sendJson(res, 404, { message: 'User invite not found.' });
        return;
      }
      const next = { ...current, ...body, id: current.id, email: body.email ? String(body.email).trim().toLowerCase() : current.email };
      const saved = await db.upsertRecord('userInvites', next, requestContext.tenantId);
      await db.audit('UPDATE_USER_INVITE', 'Settings', `Updated user invite ${saved.email}`, actor, requestContext.tenantId);
      sendJson(res, 200, { userInvite: saved });
      return;
    }
    const next = updateTenantCollectionRecord(
      state,
      'userInvites',
      inviteId,
      (current) => ({ ...current, ...body, id: current.id, email: body.email ? String(body.email).trim().toLowerCase() : current.email }),
      requestContext.tenantId
    );
    if (!next) {
      sendJson(res, 404, { message: 'User invite not found.' });
      return;
    }
    addAuditLog(state, 'UPDATE_USER_INVITE', 'Settings', `Updated user invite ${next.email}`, actor);
    writeState(state);
    sendJson(res, 200, { userInvite: next });
    return;
  }

  if (req.method === 'GET' && normalizedPathname === '/api/global-permissions') {
    const actor = requireModuleAccess(res, requestState, 'settings', 'view');
    if (!actor) return;
    if (!requestContext.tenantId) {
      sendJson(res, 403, { message: 'Tenant context is required.' });
      return;
    }
    if (db.isDbEnabled()) {
      sendJson(res, 200, { globalPermissions: await db.getSingleton(`${requestContext.tenantId}:globalPermissions`) || DEFAULT_ROLE_PERMISSIONS });
      return;
    }
    const state = requestState;
    sendJson(res, 200, { globalPermissions: getTenantSingleton(state, requestContext.tenantId, 'globalPermissions', DEFAULT_ROLE_PERMISSIONS) || DEFAULT_ROLE_PERMISSIONS });
    return;
  }

  if (req.method === 'PATCH' && normalizedPathname === '/api/global-permissions') {
    const body = await parseBody(req);
    const state = requestState;
    const actor = requireModuleAccess(res, state, 'settings', 'full', body);
    if (!actor) return;
    if (!isSuperAdminRole(actor)) {
      sendJson(res, 403, { message: 'Only Super Admin can modify global permission profiles.' });
      return;
    }
    if (!requestContext.tenantId) {
      sendJson(res, 403, { message: 'Tenant context is required.' });
      return;
    }
    const role = body.role;
    const permissions = body.permissions;
    if (!role || !permissions || typeof permissions !== 'object') {
      sendJson(res, 400, { message: 'Role and permissions are required.' });
      return;
    }
    const nextPermissions = {
      ...(getTenantSingleton(state, requestContext.tenantId, 'globalPermissions', DEFAULT_ROLE_PERMISSIONS) || DEFAULT_ROLE_PERMISSIONS),
      [role]: permissions
    };
    setTenantSingleton(state, requestContext.tenantId, 'globalPermissions', nextPermissions);
    if (db.isDbEnabled()) {
      const saved = await db.setSingleton(`${requestContext.tenantId}:globalPermissions`, nextPermissions);
      await db.audit('UPDATE_GLOBAL_PERMISSIONS', 'Settings', `Updated global permissions for ${role}`, actor, requestContext.tenantId);
      sendJson(res, 200, { globalPermissions: saved });
      return;
    }
    addAuditLog(state, 'UPDATE_GLOBAL_PERMISSIONS', 'Settings', `Updated global permissions for ${role}`, actor);
    writeState(state);
    sendJson(res, 200, { globalPermissions: nextPermissions });
    return;
  }

  if (req.method === 'GET' && normalizedPathname === '/api/audit-logs') {
    const actor = requireModuleAccess(res, requestState, 'settings', 'full');
    if (!actor) return;
    if (!requestContext.tenantId) {
      sendJson(res, 403, { message: 'Tenant context is required.' });
      return;
    }
    if (db.isDbEnabled()) {
      sendJson(res, 200, { auditLogs: await db.listRecords('auditLogs', requestContext.tenantId) });
      return;
    }
    const state = requestState;
    sendJson(res, 200, { auditLogs: getTenantCollection(state, 'auditLogs', requestContext.tenantId) });
    return;
  }

  if (req.method === 'GET' && normalizedPathname === '/api/wards') {
    const actor = requireModuleAccess(res, requestState, 'beds', 'view');
    if (!actor) return;
    if (!requestContext.tenantId) {
      sendJson(res, 403, { message: 'Tenant context is required.' });
      return;
    }
    if (db.isDbEnabled()) {
      sendJson(res, 200, { wards: await db.listRecords('wards', requestContext.tenantId) });
      return;
    }
    const state = requestState;
    sendJson(res, 200, { wards: getTenantCollection(state, 'wards', requestContext.tenantId) });
    return;
  }

  if (req.method === 'POST' && normalizedPathname === '/api/wards') {
    const body = await parseBody(req);
    const state = requestState;
    const actor = requireModuleAccess(res, state, 'beds', 'edit', body);
    if (!actor) return;
    if (!requestContext.tenantId) {
      sendJson(res, 403, { message: 'Tenant context is required.' });
      return;
    }
    const existingWards = db.isDbEnabled() ? await db.listRecords('wards', requestContext.tenantId) : getTenantCollection(state, 'wards', requestContext.tenantId);
    let fallbackWardIndex = existingWards.length + 1;
    let fallbackWardName = `Ward ${fallbackWardIndex}`;
    while (existingWards.some((ward) => String(ward.name || '').trim().toLowerCase() === fallbackWardName.toLowerCase())) {
      fallbackWardIndex += 1;
      fallbackWardName = `Ward ${fallbackWardIndex}`;
    }
    const name = String(body.name || '').trim() || fallbackWardName;
    const duplicateWard = existingWards.some((ward) => String(ward.name || '').trim().toLowerCase() === name.toLowerCase());
    if (duplicateWard) {
      sendJson(res, 409, { message: 'Ward with this name already exists.' });
      return;
    }
    const created = {
      id: body.id || createId('WRD', state.hospitalConfig && state.hospitalConfig.hospitalCode),
      name,
      icon: body.icon || 'hotel',
      floor: body.floor || '',
      beds: Array.isArray(body.beds) ? body.beds : [],
      tenantId: requestContext.tenantId
    };
    if (db.isDbEnabled()) {
      const saved = await db.upsertRecord('wards', created, requestContext.tenantId);
      await db.audit('CREATE_WARD', 'Beds', `Created ward ${saved.name}`, actor, requestContext.tenantId);
      sendJson(res, 201, { ward: saved });
      return;
    }
    upsertTenantCollectionRecord(state, 'wards', created, requestContext.tenantId);
    addAuditLog(state, 'CREATE_WARD', 'Beds', `Created ward ${created.name}`, actor);
    writeState(state);
    sendJson(res, 201, { ward: created });
    return;
  }

  if (req.method === 'DELETE' && normalizedPathname.startsWith('/api/wards/')) {
    const wardId = normalizedPathname.split('/').pop();
    const state = requestState;
    const actor = requireModuleAccess(res, state, 'beds', 'edit');
    if (!actor) return;
    if (!requestContext.tenantId) {
      sendJson(res, 403, { message: 'Tenant context is required.' });
      return;
    }
    if (db.isDbEnabled()) {
      const ward = await db.getRecord('wards', wardId, requestContext.tenantId);
      if (!ward) {
        sendJson(res, 404, { message: 'Ward not found.' });
        return;
      }
      const hasActiveBeds = (ward.beds || []).some((bed) => bed.status === 'occupied' || bed.status === 'reserved');
      if (hasActiveBeds) {
        sendJson(res, 409, { message: 'Ward cannot be deleted while beds are occupied or reserved.' });
        return;
      }
      const removed = await db.deleteRecord('wards', wardId, requestContext.tenantId);
      await db.audit('DELETE_WARD', 'Beds', `Deleted ward ${removed.name}`, actor, requestContext.tenantId);
      sendJson(res, 200, { ward: removed });
      return;
    }
    const ward = getTenantCollection(state, 'wards', requestContext.tenantId).find((entry) => entry.id === wardId);
    if (!ward) {
      sendJson(res, 404, { message: 'Ward not found.' });
      return;
    }
    const hasActiveBeds = (ward.beds || []).some((bed) => bed.status === 'occupied' || bed.status === 'reserved');
    if (hasActiveBeds) {
      sendJson(res, 409, { message: 'Ward cannot be deleted while beds are occupied or reserved.' });
      return;
    }
    const removed = deleteTenantCollectionRecord(state, 'wards', wardId, requestContext.tenantId);
    addAuditLog(state, 'DELETE_WARD', 'Beds', `Deleted ward ${removed.name}`, actor);
    writeState(state);
    sendJson(res, 200, { ward: removed });
    return;
  }

  if (req.method === 'POST' && normalizedPathname.match(/^\/api\/wards\/[^/]+\/beds$/)) {
    const wardId = normalizedPathname.split('/')[3];
    const body = await parseBody(req);
    const state = requestState;
    const actor = requireModuleAccess(res, state, 'beds', 'edit', body);
    if (!actor) return;
    if (!requestContext.tenantId) {
      sendJson(res, 403, { message: 'Tenant context is required.' });
      return;
    }
    if (db.isDbEnabled()) {
      const ward = await db.getRecord('wards', wardId, requestContext.tenantId);
      if (!ward) {
        sendJson(res, 404, { message: 'Ward not found.' });
        return;
      }
      const existingBeds = ward.beds || [];
      let fallbackBedIndex = existingBeds.length + 1;
      let fallbackBedNumber = String(fallbackBedIndex);
      while (existingBeds.some((bed) => String(bed.number || '').trim().toLowerCase() === fallbackBedNumber.toLowerCase())) {
        fallbackBedIndex += 1;
        fallbackBedNumber = String(fallbackBedIndex);
      }
      const number = String(body.number || '').trim() || fallbackBedNumber;
      if (existingBeds.some((bed) => String(bed.number || '').trim().toLowerCase() === number.toLowerCase())) {
        sendJson(res, 409, { message: 'Bed number already exists in this ward.' });
        return;
      }
      const created = {
        id: body.id || createId('BED', state.hospitalConfig && state.hospitalConfig.hospitalCode),
        number,
        status: body.status || 'available'
      };
      const savedWard = await db.upsertRecord('wards', { ...ward, beds: [created, ...existingBeds] }, requestContext.tenantId);
      await db.audit('CREATE_BED', 'Beds', `Created bed ${created.number} in ${savedWard.name}`, actor, requestContext.tenantId);
      sendJson(res, 201, { bed: created, ward: savedWard });
      return;
    }
    const wardIndex = (state.wards || []).findIndex((ward) => ward.id === wardId && matchesTenant(ward, requestContext.tenantId));
    if (wardIndex < 0) {
      sendJson(res, 404, { message: 'Ward not found.' });
      return;
    }
    const existingBeds = state.wards[wardIndex].beds || [];
    let fallbackBedIndex = existingBeds.length + 1;
    let fallbackBedNumber = String(fallbackBedIndex);
    while (existingBeds.some((bed) => String(bed.number || '').trim().toLowerCase() === fallbackBedNumber.toLowerCase())) {
      fallbackBedIndex += 1;
      fallbackBedNumber = String(fallbackBedIndex);
    }
    const number = String(body.number || '').trim() || fallbackBedNumber;
    const duplicateBed = (state.wards[wardIndex].beds || []).some((bed) => String(bed.number || '').trim().toLowerCase() === number.toLowerCase());
    if (duplicateBed) {
      sendJson(res, 409, { message: 'Bed number already exists in this ward.' });
      return;
    }
    const created = {
      id: body.id || createId('BED', state.hospitalConfig && state.hospitalConfig.hospitalCode),
      number,
      status: body.status || 'available'
    };
    state.wards[wardIndex] = {
      ...state.wards[wardIndex],
      beds: [created, ...((state.wards[wardIndex].beds || []))]
    };
    addAuditLog(state, 'CREATE_BED', 'Beds', `Created bed ${created.number} in ${state.wards[wardIndex].name}`, actor);
    writeState(state);
    sendJson(res, 201, { bed: created, ward: state.wards[wardIndex] });
    return;
  }

  if (req.method === 'PATCH' && normalizedPathname.match(/^\/api\/wards\/[^/]+\/beds\/[^/]+$/)) {
    const parts = normalizedPathname.split('/');
    const wardId = parts[3];
    const bedId = parts[5];
    const body = await parseBody(req);
    const state = requestState;
    const actor = requireModuleAccess(res, state, 'beds', 'edit', body);
    if (!actor) return;
    if (!requestContext.tenantId) {
      sendJson(res, 403, { message: 'Tenant context is required.' });
      return;
    }
    if (db.isDbEnabled()) {
      const ward = await db.getRecord('wards', wardId, requestContext.tenantId);
      if (!ward) {
        sendJson(res, 404, { message: 'Ward not found.' });
        return;
      }
      const bedIndex = (ward.beds || []).findIndex((bed) => bed.id === bedId);
      if (bedIndex < 0) {
        sendJson(res, 404, { message: 'Bed not found.' });
        return;
      }
      const current = ward.beds[bedIndex];
      const nextNumber = body.number === undefined ? current.number : String(body.number || '').trim();
      if (!nextNumber) {
        sendJson(res, 400, { message: 'Bed number is required.' });
        return;
      }
      const duplicateBed = (ward.beds || []).some((bed, index) =>
        index !== bedIndex && String(bed.number || '').trim().toLowerCase() === nextNumber.toLowerCase()
      );
      if (duplicateBed) {
        sendJson(res, 409, { message: 'Bed number already exists in this ward.' });
        return;
      }
      const next = { ...current, ...body, id: current.id, number: nextNumber };
      const nextBeds = [...(ward.beds || [])];
      nextBeds[bedIndex] = next;
      const savedWard = await db.upsertRecord('wards', { ...ward, beds: nextBeds }, requestContext.tenantId);
      await db.audit('UPDATE_BED', 'Beds', `Updated bed ${next.number} in ${savedWard.name}`, actor, requestContext.tenantId);
      sendJson(res, 200, { bed: next, ward: savedWard });
      return;
    }
    const wardIndex = (state.wards || []).findIndex((ward) => ward.id === wardId && matchesTenant(ward, requestContext.tenantId));
    if (wardIndex < 0) {
      sendJson(res, 404, { message: 'Ward not found.' });
      return;
    }
    const bedIndex = (state.wards[wardIndex].beds || []).findIndex((bed) => bed.id === bedId);
    if (bedIndex < 0) {
      sendJson(res, 404, { message: 'Bed not found.' });
      return;
    }
    const current = state.wards[wardIndex].beds[bedIndex];
    const nextNumber = body.number === undefined ? current.number : String(body.number || '').trim();
    if (!nextNumber) {
      sendJson(res, 400, { message: 'Bed number is required.' });
      return;
    }
    const duplicateBed = (state.wards[wardIndex].beds || []).some((bed, index) =>
      index !== bedIndex && String(bed.number || '').trim().toLowerCase() === nextNumber.toLowerCase()
    );
    if (duplicateBed) {
      sendJson(res, 409, { message: 'Bed number already exists in this ward.' });
      return;
    }
    const next = {
      ...current,
      ...body,
      id: current.id,
      number: nextNumber
    };
    state.wards[wardIndex].beds[bedIndex] = next;
    addAuditLog(state, 'UPDATE_BED', 'Beds', `Updated bed ${next.number} in ${state.wards[wardIndex].name}`, actor);
    writeState(state);
    sendJson(res, 200, { bed: next, ward: state.wards[wardIndex] });
    return;
  }

  if (req.method === 'POST' && normalizedPathname === '/api/beds/assign') {
    const body = await parseBody(req);
    const state = requestState;
    const actor = requireModuleAccess(res, state, 'beds', 'edit', body);
    if (!actor) return;
    if (!requestContext.tenantId) {
      sendJson(res, 403, { message: 'Tenant context is required.' });
      return;
    }
    if (db.isDbEnabled()) {
      const ward = await db.getRecord('wards', body.wardId, requestContext.tenantId);
      if (!ward) {
        sendJson(res, 404, { message: 'Ward not found.' });
        return;
      }
      const bedIndex = (ward.beds || []).findIndex((bed) => bed.id === body.bedId);
      if (bedIndex < 0) {
        sendJson(res, 404, { message: 'Bed not found.' });
        return;
      }
      const patient = await db.getPatientByUhid(String(body.patientUhid || '').trim().toUpperCase(), requestContext.tenantId);
      if (!patient) {
        sendJson(res, 404, { message: 'Patient not found.' });
        return;
      }
      const currentBed = ward.beds[bedIndex];
      const nextBed = {
        ...currentBed,
        status: 'occupied',
        patientName: patient.name,
        patientUhid: patient.uhid,
        admitDate: patient.admitDate || nowIso().slice(0, 10),
        doctorName: patient.doctor || currentBed.doctorName,
        reservationReason: undefined,
        reservationExpiresAt: undefined
      };
      const nextBeds = [...(ward.beds || [])];
      nextBeds[bedIndex] = nextBed;
      const savedWard = await db.upsertRecord('wards', { ...ward, beds: nextBeds }, requestContext.tenantId);
      const savedPatient = await db.upsertPatient({ ...patient, ward: savedWard.name, bed: nextBed.number }, requestContext.tenantId);
      await db.audit('ASSIGN_BED', 'Beds', `Assigned ${patient.uhid} to ${savedWard.name} / ${nextBed.number}`, actor, requestContext.tenantId);
      sendJson(res, 200, { ward: savedWard, bed: nextBed, patient: savedPatient });
      return;
    }
    const wardIndex = (state.wards || []).findIndex((ward) => ward.id === body.wardId && matchesTenant(ward, requestContext.tenantId));
    if (wardIndex < 0) {
      sendJson(res, 404, { message: 'Ward not found.' });
      return;
    }
    const bedIndex = (state.wards[wardIndex].beds || []).findIndex((bed) => bed.id === body.bedId);
    if (bedIndex < 0) {
      sendJson(res, 404, { message: 'Bed not found.' });
      return;
    }
    const patientIndex = (state.patients || []).findIndex((patient) => patient.uhid === body.patientUhid && matchesTenant(patient, requestContext.tenantId));
    if (patientIndex < 0) {
      sendJson(res, 404, { message: 'Patient not found.' });
      return;
    }
    const patient = state.patients[patientIndex];
    const currentBed = state.wards[wardIndex].beds[bedIndex];
    const nextBed = {
      ...currentBed,
      status: 'occupied',
      patientName: patient.name,
      patientUhid: patient.uhid,
      admitDate: patient.admitDate || nowIso().slice(0, 10),
      doctorName: patient.doctor || currentBed.doctorName,
      reservationReason: undefined,
      reservationExpiresAt: undefined
    };
    state.wards[wardIndex].beds[bedIndex] = nextBed;
    state.patients[patientIndex] = {
      ...patient,
      ward: state.wards[wardIndex].name,
      bed: nextBed.number
    };
    addAuditLog(state, 'ASSIGN_BED', 'Beds', `Assigned ${patient.uhid} to ${state.wards[wardIndex].name} / ${nextBed.number}`, actor);
    writeState(state);
    sendJson(res, 200, { ward: state.wards[wardIndex], bed: nextBed, patient: state.patients[patientIndex] });
    return;
  }

  if (req.method === 'POST' && normalizedPathname === '/api/beds/reserve') {
    const body = await parseBody(req);
    const state = requestState;
    const actor = requireModuleAccess(res, state, 'beds', 'edit', body);
    if (!actor) return;
    if (!requestContext.tenantId) {
      sendJson(res, 403, { message: 'Tenant context is required.' });
      return;
    }
    if (db.isDbEnabled()) {
      const ward = await db.getRecord('wards', body.wardId, requestContext.tenantId);
      if (!ward) {
        sendJson(res, 404, { message: 'Ward not found.' });
        return;
      }
      const bedIndex = (ward.beds || []).findIndex((bed) => bed.id === body.bedId);
      if (bedIndex < 0) {
        sendJson(res, 404, { message: 'Bed not found.' });
        return;
      }
      const current = ward.beds[bedIndex];
      const historyRecord = {
        id: createId('BOR', state.hospitalConfig && state.hospitalConfig.hospitalCode),
        patientUhid: current.patientUhid || 'RESERVED',
        patientName: current.patientName || 'Reservation',
        admitDate: displayDate(nowIso()),
        dischargeDate: body.reservationExpiresAt ? displayDate(body.reservationExpiresAt) : '-',
        doctorName: current.doctorName,
        eventType: 'reserved',
        eventAt: nowIso(),
        note: body.reservationReason || 'Bed reserved'
      };
      const next = {
        ...current,
        status: 'reserved',
        reservationReason: body.reservationReason || '',
        reservationExpiresAt: body.reservationExpiresAt,
        history: [historyRecord, ...(current.history || [])]
      };
      const nextBeds = [...(ward.beds || [])];
      nextBeds[bedIndex] = next;
      const savedWard = await db.upsertRecord('wards', { ...ward, beds: nextBeds }, requestContext.tenantId);
      await db.audit('RESERVE_BED', 'Beds', `Reserved ${savedWard.name} / ${next.number}`, actor, requestContext.tenantId);
      sendJson(res, 200, { ward: savedWard, bed: next });
      return;
    }
    const wardIndex = (state.wards || []).findIndex((ward) => ward.id === body.wardId && matchesTenant(ward, requestContext.tenantId));
    if (wardIndex < 0) {
      sendJson(res, 404, { message: 'Ward not found.' });
      return;
    }
    const bedIndex = (state.wards[wardIndex].beds || []).findIndex((bed) => bed.id === body.bedId);
    if (bedIndex < 0) {
      sendJson(res, 404, { message: 'Bed not found.' });
      return;
    }
    const current = state.wards[wardIndex].beds[bedIndex];
    const historyRecord = {
      id: createId('BOR', state.hospitalConfig && state.hospitalConfig.hospitalCode),
      patientUhid: current.patientUhid || 'RESERVED',
      patientName: current.patientName || 'Reservation',
      admitDate: displayDate(nowIso()),
      dischargeDate: body.reservationExpiresAt ? displayDate(body.reservationExpiresAt) : '-',
      doctorName: current.doctorName,
      eventType: 'reserved',
      eventAt: nowIso(),
      note: body.reservationReason || 'Bed reserved'
    };
    const next = {
      ...current,
      status: 'reserved',
      reservationReason: body.reservationReason || '',
      reservationExpiresAt: body.reservationExpiresAt,
      history: [historyRecord, ...(current.history || [])]
    };
    state.wards[wardIndex].beds[bedIndex] = next;
    addAuditLog(state, 'RESERVE_BED', 'Beds', `Reserved ${state.wards[wardIndex].name} / ${next.number}`, actor);
    writeState(state);
    sendJson(res, 200, { ward: state.wards[wardIndex], bed: next });
    return;
  }

  if (req.method === 'POST' && normalizedPathname === '/api/beds/release') {
    const body = await parseBody(req);
    const state = requestState;
    const actor = requireModuleAccess(res, state, 'beds', 'edit', body);
    if (!actor) return;
    if (!requestContext.tenantId) {
      sendJson(res, 403, { message: 'Tenant context is required.' });
      return;
    }
    if (db.isDbEnabled()) {
      const ward = await db.getRecord('wards', body.wardId, requestContext.tenantId);
      if (!ward) {
        sendJson(res, 404, { message: 'Ward not found.' });
        return;
      }
      const bedIndex = (ward.beds || []).findIndex((bed) => bed.id === body.bedId);
      if (bedIndex < 0) {
        sendJson(res, 404, { message: 'Bed not found.' });
        return;
      }
      const current = ward.beds[bedIndex];
      const historyRecord = current.patientName ? {
        id: createId('BOH', state.hospitalConfig && state.hospitalConfig.hospitalCode),
        patientUhid: current.patientUhid || 'UNKNOWN',
        patientName: current.patientName,
        admitDate: current.admitDate || displayDate(nowIso()),
        dischargeDate: displayDate(nowIso()),
        doctorName: current.doctorName,
        eventType: 'occupancy-ended',
        eventAt: nowIso(),
        note: body.note || 'Bed marked available'
      } : null;
      const next = {
        ...current,
        status: 'available',
        patientName: undefined,
        patientUhid: undefined,
        admitDate: undefined,
        doctorName: undefined,
        reservationReason: undefined,
        reservationExpiresAt: undefined,
        history: historyRecord ? [historyRecord, ...(current.history || [])] : (current.history || [])
      };
      const nextBeds = [...(ward.beds || [])];
      nextBeds[bedIndex] = next;
      const savedWard = await db.upsertRecord('wards', { ...ward, beds: nextBeds }, requestContext.tenantId);
      if (body.patientUhid) {
        const patient = await db.getPatientByUhid(String(body.patientUhid || '').trim().toUpperCase(), requestContext.tenantId);
        if (patient) await db.upsertPatient({ ...patient, ward: '', bed: '' }, requestContext.tenantId);
      }
      await db.audit('RELEASE_BED', 'Beds', `Released ${savedWard.name} / ${next.number}`, actor, requestContext.tenantId);
      sendJson(res, 200, { ward: savedWard, bed: next, patientUhid: body.patientUhid || null });
      return;
    }
    const wardIndex = (state.wards || []).findIndex((ward) => ward.id === body.wardId && matchesTenant(ward, requestContext.tenantId));
    if (wardIndex < 0) {
      sendJson(res, 404, { message: 'Ward not found.' });
      return;
    }
    const bedIndex = (state.wards[wardIndex].beds || []).findIndex((bed) => bed.id === body.bedId);
    if (bedIndex < 0) {
      sendJson(res, 404, { message: 'Bed not found.' });
      return;
    }
    const current = state.wards[wardIndex].beds[bedIndex];
    const historyRecord = current.patientName ? {
      id: createId('BOH', state.hospitalConfig && state.hospitalConfig.hospitalCode),
      patientUhid: current.patientUhid || 'UNKNOWN',
      patientName: current.patientName,
      admitDate: current.admitDate || displayDate(nowIso()),
      dischargeDate: displayDate(nowIso()),
      doctorName: current.doctorName,
      eventType: 'occupancy-ended',
      eventAt: nowIso(),
      note: body.note || 'Bed marked available'
    } : null;
    const next = {
      ...current,
      status: 'available',
      patientName: undefined,
      patientUhid: undefined,
      admitDate: undefined,
      doctorName: undefined,
      reservationReason: undefined,
      reservationExpiresAt: undefined,
      history: historyRecord ? [historyRecord, ...(current.history || [])] : (current.history || [])
    };
    state.wards[wardIndex].beds[bedIndex] = next;
    if (body.patientUhid) {
      state.patients = (state.patients || []).map((patient) =>
        matchesTenant(patient, requestContext.tenantId) && patient.uhid === body.patientUhid ? { ...patient, ward: '', bed: '' } : patient
      );
    }
    addAuditLog(state, 'RELEASE_BED', 'Beds', `Released ${state.wards[wardIndex].name} / ${next.number}`, actor);
    writeState(state);
    sendJson(res, 200, { ward: state.wards[wardIndex], bed: next, patientUhid: body.patientUhid || null });
    return;
  }

  if (req.method === 'POST' && normalizedPathname === '/api/beds/transfer') {
    const body = await parseBody(req);
    const state = requestState;
    const actor = requireModuleAccess(res, state, 'beds', 'edit', body);
    if (!actor) return;
    if (!requestContext.tenantId) {
      sendJson(res, 403, { message: 'Tenant context is required.' });
      return;
    }
    if (db.isDbEnabled()) {
      const fromWard = await db.getRecord('wards', body.fromWardId, requestContext.tenantId);
      const toWard = await db.getRecord('wards', body.toWardId, requestContext.tenantId);
      if (!fromWard || !toWard) {
        sendJson(res, 404, { message: 'Ward not found.' });
        return;
      }
      const fromBedIndex = (fromWard.beds || []).findIndex((bed) => bed.id === body.fromBedId);
      const toBedIndex = (toWard.beds || []).findIndex((bed) => bed.id === body.toBedId);
      if (fromBedIndex < 0 || toBedIndex < 0) {
        sendJson(res, 404, { message: 'Bed not found.' });
        return;
      }
      const fromBed = fromWard.beds[fromBedIndex];
      const toBed = toWard.beds[toBedIndex];
      if (toBed.status !== 'available') {
        sendJson(res, 409, { message: 'Target bed is not available.' });
        return;
      }
      const transferOutRecord = {
        id: createId('BOT', state.hospitalConfig && state.hospitalConfig.hospitalCode),
        patientUhid: body.patientUhid,
        patientName: fromBed.patientName || 'UNKNOWN',
        admitDate: fromBed.admitDate || displayDate(nowIso()),
        dischargeDate: displayDate(nowIso()),
        doctorName: fromBed.doctorName,
        eventType: 'transfer-out',
        eventAt: nowIso(),
        note: `Transferred to ${toWard.name} / Bed ${toBed.number}`
      };
      const transferInRecord = {
        id: createId('BIN', state.hospitalConfig && state.hospitalConfig.hospitalCode),
        patientUhid: body.patientUhid,
        patientName: fromBed.patientName || 'UNKNOWN',
        admitDate: fromBed.admitDate || displayDate(nowIso()),
        dischargeDate: '-',
        doctorName: fromBed.doctorName,
        eventType: 'status-change',
        eventAt: nowIso(),
        note: `Transferred in from ${fromWard.name} / Bed ${fromBed.number}`
      };
      const nextFromBed = {
        ...fromBed,
        status: 'available',
        patientName: undefined,
        patientUhid: undefined,
        admitDate: undefined,
        doctorName: undefined,
        reservationReason: undefined,
        reservationExpiresAt: undefined,
        history: [transferOutRecord, ...(fromBed.history || [])]
      };
      const nextToBed = {
        ...toBed,
        status: 'occupied',
        patientName: fromBed.patientName,
        patientUhid: body.patientUhid,
        admitDate: fromBed.admitDate,
        doctorName: fromBed.doctorName,
        reservationReason: undefined,
        reservationExpiresAt: undefined,
        history: [transferInRecord, ...(toBed.history || [])]
      };
      const nextFromBeds = [...(fromWard.beds || [])];
      const nextToBeds = [...(toWard.beds || [])];
      nextFromBeds[fromBedIndex] = nextFromBed;
      nextToBeds[toBedIndex] = nextToBed;
      const savedFromWard = await db.upsertRecord('wards', { ...fromWard, beds: nextFromBeds }, requestContext.tenantId);
      const savedToWard = await db.upsertRecord('wards', { ...toWard, beds: nextToBeds }, requestContext.tenantId);
      const patient = await db.getPatientByUhid(String(body.patientUhid || '').trim().toUpperCase(), requestContext.tenantId);
      const savedPatient = patient ? await db.upsertPatient({ ...patient, ward: savedToWard.name, bed: nextToBed.number }, requestContext.tenantId) : null;
      await db.audit('TRANSFER_BED', 'Beds', `Transferred ${body.patientUhid} to ${savedToWard.name} / ${nextToBed.number}`, actor, requestContext.tenantId);
      sendJson(res, 200, { fromWard: savedFromWard, toWard: savedToWard, patient: savedPatient });
      return;
    }
    const fromWardIndex = (state.wards || []).findIndex((ward) => ward.id === body.fromWardId && matchesTenant(ward, requestContext.tenantId));
    const toWardIndex = (state.wards || []).findIndex((ward) => ward.id === body.toWardId && matchesTenant(ward, requestContext.tenantId));
    if (fromWardIndex < 0 || toWardIndex < 0) {
      sendJson(res, 404, { message: 'Ward not found.' });
      return;
    }
    const fromBedIndex = (state.wards[fromWardIndex].beds || []).findIndex((bed) => bed.id === body.fromBedId);
    const toBedIndex = (state.wards[toWardIndex].beds || []).findIndex((bed) => bed.id === body.toBedId);
    if (fromBedIndex < 0 || toBedIndex < 0) {
      sendJson(res, 404, { message: 'Bed not found.' });
      return;
    }
    const fromWard = state.wards[fromWardIndex];
    const toWard = state.wards[toWardIndex];
    const fromBed = fromWard.beds[fromBedIndex];
    const toBed = toWard.beds[toBedIndex];
    if (toBed.status !== 'available') {
      sendJson(res, 409, { message: 'Target bed is not available.' });
      return;
    }
    const transferOutRecord = {
      id: createId('BOT', state.hospitalConfig && state.hospitalConfig.hospitalCode),
      patientUhid: body.patientUhid,
      patientName: fromBed.patientName || 'UNKNOWN',
      admitDate: fromBed.admitDate || displayDate(nowIso()),
      dischargeDate: displayDate(nowIso()),
      doctorName: fromBed.doctorName,
      eventType: 'transfer-out',
      eventAt: nowIso(),
      note: `Transferred to ${toWard.name} / Bed ${toBed.number}`
    };
    const transferInRecord = {
      id: createId('BIN', state.hospitalConfig && state.hospitalConfig.hospitalCode),
      patientUhid: body.patientUhid,
      patientName: fromBed.patientName || 'UNKNOWN',
      admitDate: fromBed.admitDate || displayDate(nowIso()),
      dischargeDate: '-',
      doctorName: fromBed.doctorName,
      eventType: 'status-change',
      eventAt: nowIso(),
      note: `Transferred in from ${fromWard.name} / Bed ${fromBed.number}`
    };
    const nextFromBed = {
      ...fromBed,
      status: 'available',
      patientName: undefined,
      patientUhid: undefined,
      admitDate: undefined,
      doctorName: undefined,
      reservationReason: undefined,
      reservationExpiresAt: undefined,
      history: [transferOutRecord, ...(fromBed.history || [])]
    };
    const nextToBed = {
      ...toBed,
      status: 'occupied',
      patientName: fromBed.patientName,
      patientUhid: body.patientUhid,
      admitDate: fromBed.admitDate,
      doctorName: fromBed.doctorName,
      reservationReason: undefined,
      reservationExpiresAt: undefined,
      history: [transferInRecord, ...(toBed.history || [])]
    };
    state.wards[fromWardIndex].beds[fromBedIndex] = nextFromBed;
    state.wards[toWardIndex].beds[toBedIndex] = nextToBed;
    state.patients = (state.patients || []).map((patient) =>
      matchesTenant(patient, requestContext.tenantId) && patient.uhid === body.patientUhid ? { ...patient, ward: toWard.name, bed: nextToBed.number } : patient
    );
    addAuditLog(state, 'TRANSFER_BED', 'Beds', `Transferred ${body.patientUhid} to ${toWard.name} / ${nextToBed.number}`, actor);
    writeState(state);
    sendJson(res, 200, { fromWard: state.wards[fromWardIndex], toWard: state.wards[toWardIndex], patient: (state.patients || []).find((patient) => patient.uhid === body.patientUhid) || null });
    return;
  }

  if (req.method === 'POST' && normalizedPathname === '/api/beds/discharge') {
    const body = await parseBody(req);
    const state = requestState;
    const actor = requireModuleAccess(res, state, 'beds', 'edit', body);
    if (!actor) return;
    if (!requestContext.tenantId) {
      sendJson(res, 403, { message: 'Tenant context is required.' });
      return;
    }
    if (db.isDbEnabled()) {
      const ward = await db.getRecord('wards', body.wardId, requestContext.tenantId);
      if (!ward) {
        sendJson(res, 404, { message: 'Ward not found.' });
        return;
      }
      const bedIndex = (ward.beds || []).findIndex((bed) => bed.id === body.bedId);
      if (bedIndex < 0) {
        sendJson(res, 404, { message: 'Bed not found.' });
        return;
      }
      const patient = await db.getPatientByUhid(String(body.patientUhid || '').trim().toUpperCase(), requestContext.tenantId);
      if (!patient) {
        sendJson(res, 404, { message: 'Patient not found.' });
        return;
      }
      const currentBed = ward.beds[bedIndex];
      const historyRecord = {
        id: createId('BOH', state.hospitalConfig && state.hospitalConfig.hospitalCode),
        patientUhid: currentBed.patientUhid || body.patientUhid,
        patientName: currentBed.patientName || patient.name || 'UNKNOWN',
        admitDate: currentBed.admitDate || displayDate(nowIso()),
        dischargeDate: displayDate(nowIso()),
        doctorName: currentBed.doctorName,
        eventType: 'occupancy-ended',
        eventAt: nowIso(),
        note: body.note || 'Patient Discharged (Workflow)'
      };
      const nextBed = {
        ...currentBed,
        status: 'available',
        patientName: undefined,
        patientUhid: undefined,
        admitDate: undefined,
        doctorName: undefined,
        reservationReason: undefined,
        reservationExpiresAt: undefined,
        history: [historyRecord, ...(currentBed.history || [])]
      };
      const nextBeds = [...(ward.beds || [])];
      nextBeds[bedIndex] = nextBed;
      const savedWard = await db.upsertRecord('wards', { ...ward, beds: nextBeds }, requestContext.tenantId);
      const savedPatient = await db.upsertPatient({ ...patient, status: 'discharged', ward: '', bed: '' }, requestContext.tenantId);
      await db.audit('DISCHARGE_PATIENT', 'Beds', `Discharged ${body.patientUhid} from ${savedWard.name} / ${currentBed.number}`, actor, requestContext.tenantId);
      sendJson(res, 200, { ward: savedWard, bed: nextBed, patient: savedPatient });
      return;
    }
    const wardIndex = (state.wards || []).findIndex((ward) => ward.id === body.wardId && matchesTenant(ward, requestContext.tenantId));
    if (wardIndex < 0) {
      sendJson(res, 404, { message: 'Ward not found.' });
      return;
    }
    const bedIndex = (state.wards[wardIndex].beds || []).findIndex((bed) => bed.id === body.bedId);
    if (bedIndex < 0) {
      sendJson(res, 404, { message: 'Bed not found.' });
      return;
    }
    const patientIndex = (state.patients || []).findIndex((patient) => patient.uhid === body.patientUhid && matchesTenant(patient, requestContext.tenantId));
    if (patientIndex < 0) {
      sendJson(res, 404, { message: 'Patient not found.' });
      return;
    }
    const currentBed = state.wards[wardIndex].beds[bedIndex];
    const historyRecord = {
      id: createId('BOH', state.hospitalConfig && state.hospitalConfig.hospitalCode),
      patientUhid: currentBed.patientUhid || body.patientUhid,
      patientName: currentBed.patientName || state.patients[patientIndex].name || 'UNKNOWN',
      admitDate: currentBed.admitDate || displayDate(nowIso()),
      dischargeDate: displayDate(nowIso()),
      doctorName: currentBed.doctorName,
      eventType: 'occupancy-ended',
      eventAt: nowIso(),
      note: body.note || 'Patient Discharged (Workflow)'
    };
    const nextBed = {
      ...currentBed,
      status: 'available',
      patientName: undefined,
      patientUhid: undefined,
      admitDate: undefined,
      doctorName: undefined,
      reservationReason: undefined,
      reservationExpiresAt: undefined,
      history: [historyRecord, ...(currentBed.history || [])]
    };
    state.wards[wardIndex].beds[bedIndex] = nextBed;
    state.patients[patientIndex] = {
      ...state.patients[patientIndex],
      status: 'discharged',
      ward: '',
      bed: ''
    };
    addAuditLog(state, 'DISCHARGE_PATIENT', 'Beds', `Discharged ${body.patientUhid} from ${state.wards[wardIndex].name} / ${currentBed.number}`, actor);
    writeState(state);
    sendJson(res, 200, { ward: state.wards[wardIndex], bed: nextBed, patient: state.patients[patientIndex] });
    return;
  }

  if (req.method === 'GET' && normalizedPathname === '/api/patients') {
    const actor = requireModuleAccess(res, requestState, 'patients', 'view');
    if (!actor) return;
    if (!requestContext.tenantId) {
      sendJson(res, 403, { message: 'Tenant context is required.' });
      return;
    }
    if (db.isDbEnabled()) {
      sendJson(res, 200, { patients: await db.listPatients(requestContext.tenantId) });
      return;
    }
    const state = requestState;
    sendJson(res, 200, { patients: getTenantCollection(state, 'patients', requestContext.tenantId) });
    return;
  }

  if (req.method === 'GET' && normalizedPathname.match(/^\/api\/patients\/[^/]+\/documents$/)) {
    const patientId = normalizedPathname.split('/')[3];
    const actor = requireModuleAccess(res, requestState, 'patients', 'view');
    if (!actor) return;
    if (!requestContext.tenantId) {
      sendJson(res, 403, { message: 'Tenant context is required.' });
      return;
    }
    const documents = getPatientDocumentEntries(requestState, requestContext.tenantId, patientId)
      .map((document) => buildPatientDocumentResponse(document, patientId));
    sendJson(res, 200, { documents });
    return;
  }

  if (req.method === 'POST' && normalizedPathname.match(/^\/api\/patients\/[^/]+\/documents$/)) {
    const patientId = normalizedPathname.split('/')[3];
    const body = await parseBody(req);
    const state = requestState;
    const actor = requireModuleAccess(res, state, 'patients', 'edit', body);
    if (!actor) return;
    if (!requestContext.tenantId) {
      sendJson(res, 403, { message: 'Tenant context is required.' });
      return;
    }
    const patient = db.isDbEnabled()
      ? await db.getPatientById(patientId, requestContext.tenantId)
      : getTenantCollection(state, 'patients', requestContext.tenantId).find((entry) => entry.id === patientId);
    if (!patient) {
      sendJson(res, 404, { message: 'Patient not found.' });
      return;
    }
    if (!String(body.name || '').trim() || !String(body.fileDataUrl || '').trim()) {
      sendJson(res, 400, { message: 'Document name and file are required.' });
      return;
    }
    const documentId = String(body.id || createId('PDOC', getTenantSingleton(state, requestContext.tenantId, 'hospitalConfig', state.hospitalConfig)?.hospitalCode)).trim();
    const fileMeta = writeTenantFile(
      requestContext.tenantId,
      'patient-documents',
      documentId,
      body.fileDataUrl,
      String(body.mimeType || '').trim()
    );
    const created = {
      id: documentId,
      name: String(body.name || 'Document').trim(),
      category: body.category || 'other',
      sizeLabel: body.sizeLabel || `${fileMeta.sizeBytes} B`,
      mimeType: fileMeta.mimeType,
      uploadedOn: body.uploadedOn || nowIso(),
      notes: String(body.notes || '').trim() || undefined,
      contentPath: fileMeta.contentPath
    };
    const patientDocuments = getPatientDocumentsByPatientId(state, requestContext.tenantId);
    patientDocuments[patientId] = [created, ...(patientDocuments[patientId] || [])];
    setPatientDocumentsByPatientId(state, requestContext.tenantId, patientDocuments);
    addAuditLog(state, 'ADD_PATIENT_DOCUMENT', 'Patients', `Added document ${created.name} for ${patient.uhid || patientId}`, actor);
    writeState(state);
    sendJson(res, 201, { document: buildPatientDocumentResponse(created, patientId) });
    return;
  }

  if (req.method === 'DELETE' && normalizedPathname.match(/^\/api\/patients\/[^/]+\/documents\/[^/]+$/)) {
    const parts = normalizedPathname.split('/');
    const patientId = parts[3];
    const documentId = parts[5];
    const state = requestState;
    const actor = requireModuleAccess(res, state, 'patients', 'edit');
    if (!actor) return;
    if (!requestContext.tenantId) {
      sendJson(res, 403, { message: 'Tenant context is required.' });
      return;
    }
    const patientDocuments = getPatientDocumentsByPatientId(state, requestContext.tenantId);
    const currentDocs = Array.isArray(patientDocuments[patientId]) ? patientDocuments[patientId] : [];
    const removed = currentDocs.find((document) => document.id === documentId) || null;
    const nextDocs = currentDocs.filter((document) => document.id !== documentId);
    if (!removed) {
      sendJson(res, 404, { message: 'Document not found.' });
      return;
    }
    const absolutePath = absoluteStoredPath(removed.contentPath);
    if (fs.existsSync(absolutePath) && fs.statSync(absolutePath).isFile()) {
      fs.unlinkSync(absolutePath);
    }
    patientDocuments[patientId] = nextDocs;
    setPatientDocumentsByPatientId(state, requestContext.tenantId, patientDocuments);
    addAuditLog(state, 'DELETE_PATIENT_DOCUMENT', 'Patients', `Removed patient document ${documentId} for ${patientId}`, actor);
    writeState(state);
    sendJson(res, 200, { ok: true });
    return;
  }

  if (req.method === 'GET' && normalizedPathname.match(/^\/api\/patient-documents\/[^/]+\/content$/)) {
    const documentId = normalizedPathname.split('/')[3];
    const actor = requireModuleAccess(res, requestState, 'patients', 'view');
    if (!actor) return;
    if (!requestContext.tenantId) {
      sendJson(res, 403, { message: 'Tenant context is required.' });
      return;
    }
    const found = findPatientDocument(requestState, requestContext.tenantId, documentId);
    if (!found) {
      sendJson(res, 404, { message: 'Document not found.' });
      return;
    }
    const absolutePath = absoluteStoredPath(found.document.contentPath);
    if (!fs.existsSync(absolutePath) || !fs.statSync(absolutePath).isFile()) {
      sendJson(res, 404, { message: 'Document file not found.' });
      return;
    }
    sendFile(res, absolutePath, found.document.mimeType || 'application/octet-stream');
    return;
  }

  if (req.method === 'POST' && normalizedPathname === '/api/patients') {
    const body = await parseBody(req);
    const state = requestState;
    const actor = requireModuleAccess(res, state, 'patients', 'edit', body);
    if (!actor) return;
    if (!requestContext.tenantId) {
      sendJson(res, 403, { message: 'Tenant context is required.' });
      return;
    }
    const validationError = validatePatient(body);
    if (validationError) {
      sendJson(res, 400, { message: validationError });
      return;
    }
    if (db.isDbEnabled()) {
      const requestedUhid = String(body.uhid || await peekNextGeneratedValue('uhid', state, requestContext.tenantId)).trim().toUpperCase();
      const existing = await db.getPatientByUhid(requestedUhid, requestContext.tenantId);
      if (existing) {
        sendJson(res, 409, { message: 'A patient with this UHID already exists.' });
        return;
      }
      const created = {
        id: body.id || createId('PAT', state.hospitalConfig && state.hospitalConfig.hospitalCode),
        journeyId: body.journeyId || undefined,
        name: String(body.name).trim(),
        uhid: requestedUhid,
        age: Number(body.age || 0),
        gender: body.gender || 'M',
        phone: String(body.phone).trim(),
        email: body.email || '',
        bloodGroup: body.bloodGroup || '',
        ward: body.ward || '',
        bed: body.bed || '',
        admitDate: body.admitDate || new Date().toISOString().slice(0, 10),
        doctor: body.doctor || '',
        diagnosis: body.diagnosis || '',
        status: body.status || 'outpatient',
        vitals: body.vitals || { bp: '', pulse: '', temp: '', spo2: '' },
        emergencyContactName: body.emergencyContactName || '',
        emergencyContactPhone: body.emergencyContactPhone || '',
        address: body.address || '',
        medicalHistory: body.medicalHistory || '',
        allergies: body.allergies || '',
        tenantId: requestContext.tenantId
      };
      const saved = await db.upsertPatient(created, requestContext.tenantId);
      await db.audit('CREATE_PATIENT', 'Patients', `Created patient ${saved.uhid}`, actor, requestContext.tenantId);
      sendJson(res, 201, { patient: saved });
      return;
    }
    const requestedUhid = String(body.uhid || await peekNextGeneratedValue('uhid', state, requestContext.tenantId)).trim().toUpperCase();
    if (getTenantCollection(state, 'patients', requestContext.tenantId).some((patient) => patient.uhid === requestedUhid)) {
      sendJson(res, 409, { message: 'A patient with this UHID already exists.' });
      return;
    }
    const created = {
      id: body.id || createId('PAT', state.hospitalConfig && state.hospitalConfig.hospitalCode),
      journeyId: body.journeyId || undefined,
      name: String(body.name).trim(),
      uhid: requestedUhid,
      age: Number(body.age || 0),
      gender: body.gender || 'M',
      phone: String(body.phone).trim(),
      email: body.email || '',
      bloodGroup: body.bloodGroup || '',
      ward: body.ward || '',
      bed: body.bed || '',
      admitDate: body.admitDate || new Date().toISOString().slice(0, 10),
      doctor: body.doctor || '',
      diagnosis: body.diagnosis || '',
      status: body.status || 'outpatient',
      vitals: body.vitals || { bp: '', pulse: '', temp: '', spo2: '' },
      emergencyContactName: body.emergencyContactName || '',
      emergencyContactPhone: body.emergencyContactPhone || '',
      address: body.address || '',
      medicalHistory: body.medicalHistory || '',
      allergies: body.allergies || '',
      tenantId: requestContext.tenantId
    };
    upsertTenantCollectionRecord(state, 'patients', created, requestContext.tenantId);
    addAuditLog(state, 'CREATE_PATIENT', 'Patients', `Created patient ${created.uhid}`, actor);
    writeState(state);
    sendJson(res, 201, { patient: created });
    return;
  }

  if (req.method === 'PATCH' && normalizedPathname.startsWith('/api/patients/')) {
    const patientId = normalizedPathname.split('/').pop();
    const body = await parseBody(req);
    const state = requestState;
    const actor = requireModuleAccess(res, state, 'patients', 'edit', body);
    if (!actor) return;
    if (!requestContext.tenantId) {
      sendJson(res, 403, { message: 'Tenant context is required.' });
      return;
    }
    if (db.isDbEnabled()) {
      const current = await db.getPatientById(patientId, requestContext.tenantId);
      if (!current) {
        sendJson(res, 404, { message: 'Patient not found.' });
        return;
      }
      const next = { ...current, ...body, id: current.id, uhid: body.uhid ? String(body.uhid).trim().toUpperCase() : current.uhid };
      const validationError = validatePatient(next);
      if (validationError) {
        sendJson(res, 400, { message: validationError });
        return;
      }
      const saved = await db.upsertPatient(next, requestContext.tenantId);
      await db.audit('UPDATE_PATIENT', 'Patients', `Updated patient ${saved.uhid}`, actor, requestContext.tenantId);
      sendJson(res, 200, { patient: saved });
      return;
    }
    const next = updateTenantCollectionRecord(
      state,
      'patients',
      patientId,
      (current) => ({ ...current, ...body, id: current.id, uhid: body.uhid ? String(body.uhid).trim().toUpperCase() : current.uhid }),
      requestContext.tenantId
    );
    if (!next) {
      sendJson(res, 404, { message: 'Patient not found.' });
      return;
    }
    addAuditLog(state, 'UPDATE_PATIENT', 'Patients', `Updated patient ${next.uhid}`, actor);
    writeState(state);
    sendJson(res, 200, { patient: next });
    return;
  }

  if (req.method === 'DELETE' && normalizedPathname.startsWith('/api/patients/')) {
    const patientId = normalizedPathname.split('/').pop();
    const state = requestState;
    const actor = requireModuleAccess(res, state, 'patients', 'edit');
    if (!actor) return;
    if (!requestContext.tenantId) {
      sendJson(res, 403, { message: 'Tenant context is required.' });
      return;
    }
    if (db.isDbEnabled()) {
      const removed = await db.deletePatient(patientId, requestContext.tenantId);
      if (!removed) {
        sendJson(res, 404, { message: 'Patient not found.' });
        return;
      }
      await db.audit('DELETE_PATIENT', 'Patients', `Deleted patient ${removed.uhid}`, actor, requestContext.tenantId);
      sendJson(res, 200, { patient: removed });
      return;
    }
    const removed = deleteTenantCollectionRecord(state, 'patients', patientId, requestContext.tenantId);
    if (!removed) {
      sendJson(res, 404, { message: 'Patient not found.' });
      return;
    }
    addAuditLog(state, 'DELETE_PATIENT', 'Patients', `Deleted patient ${removed.uhid}`, actor);
    writeState(state);
    sendJson(res, 200, { patient: removed });
    return;
  }

  if (req.method === 'GET' && normalizedPathname === '/api/appointments') {
    const actor = requireModuleAccess(res, requestState, 'appointments', 'view');
    if (!actor) return;
    if (!requestContext.tenantId) {
      sendJson(res, 403, { message: 'Tenant context is required.' });
      return;
    }
    if (db.isDbEnabled()) {
      sendJson(res, 200, { appointments: await db.listAppointments(requestContext.tenantId) });
      return;
    }
    const state = requestState;
    sendJson(res, 200, { appointments: getTenantCollection(state, 'appointments', requestContext.tenantId) });
    return;
  }

  if (req.method === 'POST' && normalizedPathname === '/api/appointments') {
    const body = await parseBody(req);
    const state = requestState;
    const actor = requireModuleAccess(res, state, 'appointments', 'edit', body);
    if (!actor) return;
    if (!requestContext.tenantId) {
      sendJson(res, 403, { message: 'Tenant context is required.' });
      return;
    }
    const validationError = validateAppointment(body);
    if (validationError) {
      sendJson(res, 400, { message: validationError });
      return;
    }
    if (isAppointmentConflict(state, body)) {
      sendJson(res, 409, { message: 'Doctor already has an appointment at the selected date and time.' });
      return;
    }
    const created = {
      id: body.id || createId('APT', state.hospitalConfig && state.hospitalConfig.hospitalCode),
      patientId: body.patientId || undefined,
      uhid: String(body.uhid).trim().toUpperCase(),
      date: String(body.date).trim(),
      time: String(body.time).trim(),
      patient: String(body.patient).trim(),
      doctorStaffId: body.doctorStaffId || undefined,
      doctor: String(body.doctor).trim(),
      type: body.type || 'Consultation',
      patientPhone: body.patientPhone || '',
      patientEmail: body.patientEmail || '',
      notes: body.notes || '',
      status: body.status || 'scheduled',
      journeyId: body.journeyId || undefined,
      assignedNurseId: body.assignedNurseId || undefined,
      statusReason: body.statusReason || undefined,
      statusUpdatedAt: nowIso(),
      previousDate: body.previousDate || undefined,
      previousTime: body.previousTime || undefined,
      tenantId: requestContext.tenantId
    };
    if (db.isDbEnabled()) {
      const saved = await db.upsertAppointment(created, requestContext.tenantId);
      await db.audit('CREATE_APPOINTMENT', 'Appointments', `Created appointment ${saved.id} for ${saved.uhid}`, actor, requestContext.tenantId);
      sendJson(res, 201, { appointment: saved });
      return;
    }
    upsertTenantCollectionRecord(state, 'appointments', created, requestContext.tenantId);
    addAuditLog(state, 'CREATE_APPOINTMENT', 'Appointments', `Created appointment ${created.id} for ${created.uhid}`, actor);
    writeState(state);
    sendJson(res, 201, { appointment: created });
    return;
  }

  if (req.method === 'PATCH' && normalizedPathname.startsWith('/api/appointments/')) {
    const appointmentId = normalizedPathname.split('/').pop();
    const body = await parseBody(req);
    const state = requestState;
    const actor = requireModuleAccess(res, state, 'appointments', 'edit', body);
    if (!actor) return;
    if (!requestContext.tenantId) {
      sendJson(res, 403, { message: 'Tenant context is required.' });
      return;
    }
    if (db.isDbEnabled()) {
      const current = await db.getAppointmentById(appointmentId, requestContext.tenantId);
      if (!current) {
        sendJson(res, 404, { message: 'Appointment not found.' });
        return;
      }
      const candidate = { ...current, ...body, id: current.id };
      const transitionError = validateStatusTransition(current.status, candidate.status, APPOINTMENT_STATUS_TRANSITIONS);
      if (transitionError) {
        sendJson(res, 409, { message: transitionError });
        return;
      }
      const validationError = validateAppointment(candidate);
      if (validationError) {
        sendJson(res, 400, { message: validationError });
        return;
      }
      candidate.statusUpdatedAt = nowIso();
      const saved = await db.upsertAppointment(candidate, requestContext.tenantId);
      await db.audit('UPDATE_APPOINTMENT', 'Appointments', `Updated appointment ${saved.id}`, actor, requestContext.tenantId);
      sendJson(res, 200, { appointment: saved });
      return;
    }
    const existing = getTenantCollection(state, 'appointments', requestContext.tenantId).find((appointment) => appointment.id === appointmentId);
    if (!existing) {
      sendJson(res, 404, { message: 'Appointment not found.' });
      return;
    }
    const candidate = { ...existing, ...body, id: existing.id };
    const transitionError = validateStatusTransition(existing.status, candidate.status, APPOINTMENT_STATUS_TRANSITIONS);
    if (transitionError) {
      sendJson(res, 409, { message: transitionError });
      return;
    }
    const validationError = validateAppointment(candidate);
    if (validationError) {
      sendJson(res, 400, { message: validationError });
      return;
    }
    if (isAppointmentConflict({ ...state, appointments: getTenantCollection(state, 'appointments', requestContext.tenantId) }, candidate, existing.id)) {
      sendJson(res, 409, { message: 'Doctor already has an appointment at the selected date and time.' });
      return;
    }
    candidate.statusUpdatedAt = nowIso();
    updateTenantCollectionRecord(state, 'appointments', appointmentId, () => candidate, requestContext.tenantId);
    addAuditLog(state, 'UPDATE_APPOINTMENT', 'Appointments', `Updated appointment ${candidate.id}`, actor);
    writeState(state);
    sendJson(res, 200, { appointment: candidate });
    return;
  }

  if (req.method === 'DELETE' && normalizedPathname.startsWith('/api/appointments/')) {
    const appointmentId = normalizedPathname.split('/').pop();
    const state = requestState;
    const actor = requireModuleAccess(res, state, 'appointments', 'edit');
    if (!actor) return;
    if (!requestContext.tenantId) {
      sendJson(res, 403, { message: 'Tenant context is required.' });
      return;
    }
    if (db.isDbEnabled()) {
      const removed = await db.deleteAppointment(appointmentId, requestContext.tenantId);
      if (!removed) {
        sendJson(res, 404, { message: 'Appointment not found.' });
        return;
      }
      await db.audit('DELETE_APPOINTMENT', 'Appointments', `Deleted appointment ${removed.id}`, actor, requestContext.tenantId);
      sendJson(res, 200, { appointment: removed });
      return;
    }
    const removed = deleteTenantCollectionRecord(state, 'appointments', appointmentId, requestContext.tenantId);
    if (!removed) {
      sendJson(res, 404, { message: 'Appointment not found.' });
      return;
    }
    addAuditLog(state, 'DELETE_APPOINTMENT', 'Appointments', `Deleted appointment ${removed.id}`, actor);
    writeState(state);
    sendJson(res, 200, { appointment: removed });
    return;
  }

  if (req.method === 'GET' && normalizedPathname === '/api/lab-orders') {
    const actor = requireModuleAccess(res, requestState, 'labs', 'view');
    if (!actor) return;
    if (!requestContext.tenantId) {
      sendJson(res, 403, { message: 'Tenant context is required.' });
      return;
    }
    if (db.isDbEnabled()) {
      sendJson(res, 200, { labOrders: await db.listLabOrders(requestContext.tenantId) });
      return;
    }
    const state = requestState;
    sendJson(res, 200, { labOrders: getTenantCollection(state, 'labOrders', requestContext.tenantId) });
    return;
  }

  if (req.method === 'POST' && normalizedPathname === '/api/lab-orders') {
    const body = await parseBody(req);
    const state = requestState;
    const actor = requireModuleAccess(res, state, 'labs', 'order', body);
    if (!actor) return;
    if (!requestContext.tenantId) {
      sendJson(res, 403, { message: 'Tenant context is required.' });
      return;
    }
    const validationError = validateLabOrder(body);
    if (validationError) {
      sendJson(res, 400, { message: validationError });
      return;
    }
    const created = {
      ...body,
      id: body.id || createId('LBO', state.hospitalConfig && state.hospitalConfig.hospitalCode),
      orderNo: String(body.orderNo || await peekNextGeneratedValue('lab-order', state, requestContext.tenantId)).trim(),
      patientUhid: String(body.patientUhid || `LAB-WALKIN-${Date.now()}`).trim().toUpperCase(),
      testName: String(body.testName || '').trim(),
      category: String(body.category || 'General').trim() || 'General',
      status: body.status || 'ordered',
      date: body.date || nowIso().slice(0, 10),
      orderedAt: body.orderedAt || nowIso(),
      tenantId: requestContext.tenantId
    };
    if (db.isDbEnabled()) {
      const saved = await db.upsertLabOrder(created, requestContext.tenantId);
      await db.audit('CREATE_LAB_ORDER', 'Labs', `Created lab order ${saved.id} for ${saved.patientUhid}`, actor, requestContext.tenantId);
      sendJson(res, 201, { labOrder: saved });
      return;
    }
    upsertTenantCollectionRecord(state, 'labOrders', created, requestContext.tenantId);
    addAuditLog(state, 'CREATE_LAB_ORDER', 'Labs', `Created lab order ${created.id} for ${created.patientUhid}`, actor);
    writeState(state);
    sendJson(res, 201, { labOrder: created });
    return;
  }

  if (req.method === 'PATCH' && normalizedPathname.startsWith('/api/lab-orders/')) {
    const labOrderId = normalizedPathname.split('/').pop();
    const body = await parseBody(req);
    const state = requestState;
    const actor = requireModuleAccess(res, state, 'labs', 'order', body);
    if (!actor) return;
    if (!requestContext.tenantId) {
      sendJson(res, 403, { message: 'Tenant context is required.' });
      return;
    }
    if (db.isDbEnabled()) {
      const existing = await db.getLabOrderById(labOrderId, requestContext.tenantId);
      if (!existing) {
        sendJson(res, 404, { message: 'Lab order not found.' });
        return;
      }
      const updated = {
        ...existing,
        ...body,
        id: existing.id,
        patientUhid: String(body.patientUhid || existing.patientUhid || '').trim().toUpperCase()
      };
      const transitionError = validateStatusTransition(existing.status, updated.status, LAB_ORDER_STATUS_TRANSITIONS);
      if (transitionError) {
        sendJson(res, 409, { message: transitionError });
        return;
      }
      const validationError = validateLabOrder(updated);
      if (validationError) {
        sendJson(res, 400, { message: validationError });
        return;
      }
      const saved = await db.upsertLabOrder(updated, requestContext.tenantId);
      await db.audit('UPDATE_LAB_ORDER', 'Labs', `Updated lab order ${saved.id}`, actor, requestContext.tenantId);
      sendJson(res, 200, { labOrder: saved });
      return;
    }
    const existing = getTenantCollection(state, 'labOrders', requestContext.tenantId).find((order) => order.id === labOrderId);
    if (!existing) {
      sendJson(res, 404, { message: 'Lab order not found.' });
      return;
    }
    const updated = {
      ...existing,
      ...body,
      id: existing.id,
      patientUhid: String(body.patientUhid || existing.patientUhid || '').trim().toUpperCase()
    };
    const transitionError = validateStatusTransition(existing.status, updated.status, LAB_ORDER_STATUS_TRANSITIONS);
    if (transitionError) {
      sendJson(res, 409, { message: transitionError });
      return;
    }
    const validationError = validateLabOrder(updated);
    if (validationError) {
      sendJson(res, 400, { message: validationError });
      return;
    }
    updateTenantCollectionRecord(state, 'labOrders', labOrderId, () => updated, requestContext.tenantId);
    addAuditLog(state, 'UPDATE_LAB_ORDER', 'Labs', `Updated lab order ${updated.id}`, actor);
    writeState(state);
    sendJson(res, 200, { labOrder: updated });
    return;
  }

  if (req.method === 'POST' && normalizedPathname === '/api/unbilled-charges') {
    const body = await parseBody(req);
    const state = requestState;
    if (!requestContext.tenantId) {
      sendJson(res, 403, { message: 'Tenant context is required.' });
      return;
    }
    if (!String(body.patientUhid || '').trim()) {
      sendJson(res, 400, { message: 'Patient UHID is required for unbilled charge.' });
      return;
    }
    if (!String(body.description || '').trim()) {
      sendJson(res, 400, { message: 'Charge description is required.' });
      return;
    }
    const sourceId = String(body.sourceId || '').trim();
    const patientUhid = String(body.patientUhid || '').trim().toUpperCase();
    if (db.isDbEnabled()) {
      const charge = {
        ...body,
        id: body.id || createId('CHG', state.hospitalConfig && state.hospitalConfig.hospitalCode),
        patientUhid,
        description: String(body.description || '').trim(),
        amount: Number(body.amount || 0),
        sourceId,
        sourceType: body.sourceType || 'other',
        status: body.status || 'pending',
        date: body.date || nowIso().slice(0, 10),
        tenantId: requestContext.tenantId
      };
      const saved = await db.upsertUnbilledCharge(charge, requestContext.tenantId);
      await db.audit('UPSERT_UNBILLED_CHARGE', 'Billing', `Saved unbilled charge ${saved.id} for ${saved.patientUhid}`, requestContext.user || SYSTEM_ACTOR, requestContext.tenantId);
      sendJson(res, 201, { charge: saved });
      return;
    }
    const scopedCharges = getTenantCollection(state, 'unbilledCharges', requestContext.tenantId);
    const existingIndex = scopedCharges.findIndex((charge) =>
      String(charge.sourceId || '') === sourceId && String(charge.patientUhid || '').trim().toUpperCase() === patientUhid
    );
    const nextCharge = {
      ...body,
      id: existingIndex >= 0
        ? scopedCharges[existingIndex].id
        : body.id || createId('CHG', state.hospitalConfig && state.hospitalConfig.hospitalCode),
      patientUhid,
      description: String(body.description || '').trim(),
      amount: Number(body.amount || 0),
      status: body.status || 'pending',
      date: body.date || nowIso().slice(0, 10),
      tenantId: requestContext.tenantId
    };
    upsertTenantCollectionRecord(state, 'unbilledCharges', nextCharge, requestContext.tenantId);
    addAuditLog(state, 'UPSERT_UNBILLED_CHARGE', 'Billing', `Saved unbilled charge ${nextCharge.id} for ${nextCharge.patientUhid}`, requestContext.user || SYSTEM_ACTOR);
    writeState(state);
    sendJson(res, existingIndex >= 0 ? 200 : 201, { charge: nextCharge });
    return;
  }

  if (req.method === 'DELETE' && normalizedPathname.startsWith('/api/unbilled-charges/by-source/')) {
    const sourceId = decodeURIComponent(normalizedPathname.slice('/api/unbilled-charges/by-source/'.length));
    if (!requestContext.tenantId) {
      sendJson(res, 403, { message: 'Tenant context is required.' });
      return;
    }
    if (db.isDbEnabled()) {
      const removed = await db.deleteUnbilledChargesBySource(sourceId, requestContext.tenantId);
      if (removed.length === 0) {
        sendJson(res, 404, { message: 'Unbilled charge not found.' });
        return;
      }
      await db.audit('REMOVE_UNBILLED_CHARGE', 'Billing', `Removed unbilled charge(s) for source ${sourceId}`, requestContext.user || SYSTEM_ACTOR, requestContext.tenantId);
      sendJson(res, 200, { removed });
      return;
    }
    const state = requestState;
    const removed = getTenantCollection(state, 'unbilledCharges', requestContext.tenantId).filter((charge) => String(charge.sourceId || '') === sourceId);
    if (removed.length === 0) {
      sendJson(res, 404, { message: 'Unbilled charge not found.' });
      return;
    }
    state.unbilledCharges = (state.unbilledCharges || []).filter((charge) => !(matchesTenant(charge, requestContext.tenantId) && String(charge.sourceId || '') === sourceId));
    addAuditLog(state, 'REMOVE_UNBILLED_CHARGE', 'Billing', `Removed unbilled charge(s) for source ${sourceId}`, requestContext.user || SYSTEM_ACTOR);
    writeState(state);
    sendJson(res, 200, { removed });
    return;
  }

  if (req.method === 'DELETE' && normalizedPathname.startsWith('/api/unbilled-charges/')) {
    const chargeId = normalizedPathname.split('/').pop();
    if (!requestContext.tenantId) {
      sendJson(res, 403, { message: 'Tenant context is required.' });
      return;
    }
    if (db.isDbEnabled()) {
      const removed = await db.deleteUnbilledCharge(chargeId, requestContext.tenantId);
      if (!removed) {
        sendJson(res, 404, { message: 'Unbilled charge not found.' });
        return;
      }
      await db.audit('DELETE_UNBILLED_CHARGE', 'Billing', `Deleted unbilled charge ${removed.id}`, requestContext.user || SYSTEM_ACTOR, requestContext.tenantId);
      sendJson(res, 200, { charge: removed });
      return;
    }
    const state = requestState;
    const removed = deleteTenantCollectionRecord(state, 'unbilledCharges', chargeId, requestContext.tenantId);
    if (!removed) {
      sendJson(res, 404, { message: 'Unbilled charge not found.' });
      return;
    }
    addAuditLog(state, 'DELETE_UNBILLED_CHARGE', 'Billing', `Deleted unbilled charge ${removed.id}`, requestContext.user || SYSTEM_ACTOR);
    writeState(state);
    sendJson(res, 200, { charge: removed });
    return;
  }

  if (req.method === 'POST' && normalizedPathname === '/api/unbilled-charges/settle') {
    const body = await parseBody(req);
    const state = requestState;
    if (!requestContext.tenantId) {
      sendJson(res, 403, { message: 'Tenant context is required.' });
      return;
    }
    const ids = Array.isArray(body.ids) ? body.ids.map((id) => String(id)) : [];
    if (ids.length === 0) {
      sendJson(res, 400, { message: 'At least one unbilled charge id is required.' });
      return;
    }
    if (db.isDbEnabled()) {
      await db.settleUnbilledCharges(ids, requestContext.tenantId);
      await db.audit('SETTLE_UNBILLED_CHARGES', 'Billing', `Settled ${ids.length} unbilled charge(s)`, requestContext.user || SYSTEM_ACTOR, requestContext.tenantId);
      sendJson(res, 200, { ids });
      return;
    }
    state.unbilledCharges = (state.unbilledCharges || []).map((charge) =>
      matchesTenant(charge, requestContext.tenantId) && ids.includes(String(charge.id)) ? { ...charge, status: 'settled' } : charge
    );
    addAuditLog(state, 'SETTLE_UNBILLED_CHARGES', 'Billing', `Settled ${ids.length} unbilled charge(s)`, requestContext.user || SYSTEM_ACTOR);
    writeState(state);
    sendJson(res, 200, { ids });
    return;
  }

  if (req.method === 'GET' && normalizedPathname === '/api/drugs') {
    const actor = requireModuleAccess(res, requestState, 'pharmacy', 'view');
    if (!actor) return;
    if (!requestContext.tenantId) {
      sendJson(res, 403, { message: 'Tenant context is required.' });
      return;
    }
    if (db.isDbEnabled()) {
      sendJson(res, 200, { drugs: await db.listDrugs(requestContext.tenantId) });
      return;
    }
    const state = requestState;
    sendJson(res, 200, { drugs: getTenantCollection(state, 'drugs', requestContext.tenantId) });
    return;
  }

  if (req.method === 'POST' && normalizedPathname === '/api/drugs') {
    const body = await parseBody(req);
    const state = requestState;
    if (!requestContext.tenantId) {
      sendJson(res, 403, { message: 'Tenant context is required.' });
      return;
    }
    const validationError = validateDrug(body);
    if (validationError) {
      sendJson(res, 400, { message: validationError });
      return;
    }
    const created = {
      ...body,
      id: body.id || createId('DRG', state.hospitalConfig && state.hospitalConfig.hospitalCode),
      name: String(body.name || '').trim(),
      category: String(body.category || '').trim(),
      batchNo: String(body.batchNo || '').trim(),
      stock: Number(body.stock || 0),
      reorderLevel: Number(body.reorderLevel || 0),
      price: Number(body.price || 0),
      incomingPrice: Number(body.incomingPrice || 0),
      tenantId: requestContext.tenantId
    };
    if (db.isDbEnabled()) {
      const saved = await db.upsertDrug(created, requestContext.tenantId);
      await db.audit('CREATE_DRUG', 'Pharmacy', `Created drug ${saved.name}`, requestContext.user || SYSTEM_ACTOR, requestContext.tenantId);
      sendJson(res, 201, { drug: saved });
      return;
    }
    upsertTenantCollectionRecord(state, 'drugs', created, requestContext.tenantId);
    addAuditLog(state, 'CREATE_DRUG', 'Pharmacy', `Created drug ${created.name}`, requestContext.user || SYSTEM_ACTOR);
    writeState(state);
    sendJson(res, 201, { drug: created });
    return;
  }

  if (req.method === 'PATCH' && normalizedPathname.startsWith('/api/drugs/')) {
    const drugId = normalizedPathname.split('/').pop();
    const body = await parseBody(req);
    const state = requestState;
    if (!requestContext.tenantId) {
      sendJson(res, 403, { message: 'Tenant context is required.' });
      return;
    }
    if (db.isDbEnabled()) {
      const existing = await db.getDrugById(drugId, requestContext.tenantId);
      if (!existing) {
        sendJson(res, 404, { message: 'Drug not found.' });
        return;
      }
      const updated = {
        ...existing,
        ...body,
        id: existing.id,
        stock: Number(body.stock ?? existing.stock ?? 0),
        reorderLevel: Number(body.reorderLevel ?? existing.reorderLevel ?? 0),
        price: Number(body.price ?? existing.price ?? 0),
        incomingPrice: Number(body.incomingPrice ?? existing.incomingPrice ?? 0)
      };
      const validationError = validateDrug(updated);
      if (validationError) {
        sendJson(res, 400, { message: validationError });
        return;
      }
      const saved = await db.upsertDrug(updated, requestContext.tenantId);
      await db.audit('UPDATE_DRUG', 'Pharmacy', `Updated drug ${saved.name}`, requestContext.user || SYSTEM_ACTOR, requestContext.tenantId);
      sendJson(res, 200, { drug: saved });
      return;
    }
    const existing = getTenantCollection(state, 'drugs', requestContext.tenantId).find((drug) => drug.id === drugId);
    if (!existing) {
      sendJson(res, 404, { message: 'Drug not found.' });
      return;
    }
    const updated = {
      ...existing,
      ...body,
      id: existing.id,
      stock: Number(body.stock ?? existing.stock ?? 0),
      reorderLevel: Number(body.reorderLevel ?? existing.reorderLevel ?? 0),
      price: Number(body.price ?? existing.price ?? 0),
      incomingPrice: Number(body.incomingPrice ?? existing.incomingPrice ?? 0)
    };
    const validationError = validateDrug(updated);
    if (validationError) {
      sendJson(res, 400, { message: validationError });
      return;
    }
    updateTenantCollectionRecord(state, 'drugs', drugId, () => updated, requestContext.tenantId);
    addAuditLog(state, 'UPDATE_DRUG', 'Pharmacy', `Updated drug ${updated.name}`, requestContext.user || SYSTEM_ACTOR);
    writeState(state);
    sendJson(res, 200, { drug: updated });
    return;
  }

  if (req.method === 'GET' && normalizedPathname === '/api/pharmacy-orders') {
    const actor = requireModuleAccess(res, requestState, 'pharmacy', 'view');
    if (!actor) return;
    if (!requestContext.tenantId) {
      sendJson(res, 403, { message: 'Tenant context is required.' });
      return;
    }
    if (db.isDbEnabled()) {
      sendJson(res, 200, { pharmacyOrders: await db.listPharmacyOrders(requestContext.tenantId) });
      return;
    }
    const state = requestState;
    sendJson(res, 200, { pharmacyOrders: getTenantCollection(state, 'pharmacyOrders', requestContext.tenantId) });
    return;
  }

  if (req.method === 'POST' && normalizedPathname === '/api/pharmacy-orders') {
    const body = await parseBody(req);
    const state = requestState;
    if (!requestContext.tenantId) {
      sendJson(res, 403, { message: 'Tenant context is required.' });
      return;
    }
    const validationError = validatePharmacyOrder(body);
    if (validationError) {
      sendJson(res, 400, { message: validationError });
      return;
    }
    const created = {
      ...body,
      id: body.id || createId('PHR', state.hospitalConfig && state.hospitalConfig.hospitalCode),
      patientUhid: String(body.patientUhid || '').trim().toUpperCase(),
      date: body.date || nowIso().slice(0, 10),
      totalAmount: Number(body.totalAmount || 0),
      items: Array.isArray(body.items) ? body.items : [],
      status: body.status || 'pending',
      billingStatus: body.billingStatus || 'unbilled',
      tenantId: requestContext.tenantId
    };
    if (db.isDbEnabled()) {
      const saved = await db.upsertPharmacyOrder(created, requestContext.tenantId);
      await db.audit('CREATE_PHARMACY_ORDER', 'Pharmacy', `Created pharmacy order ${saved.id} for ${saved.patientUhid}`, requestContext.user || SYSTEM_ACTOR, requestContext.tenantId);
      sendJson(res, 201, { pharmacyOrder: saved });
      return;
    }
    upsertTenantCollectionRecord(state, 'pharmacyOrders', created, requestContext.tenantId);
    addAuditLog(state, 'CREATE_PHARMACY_ORDER', 'Pharmacy', `Created pharmacy order ${created.id} for ${created.patientUhid}`, requestContext.user || SYSTEM_ACTOR);
    writeState(state);
    sendJson(res, 201, { pharmacyOrder: created });
    return;
  }

  if (req.method === 'PATCH' && normalizedPathname.startsWith('/api/pharmacy-orders/')) {
    const orderId = normalizedPathname.split('/').pop();
    const body = await parseBody(req);
    const state = requestState;
    if (!requestContext.tenantId) {
      sendJson(res, 403, { message: 'Tenant context is required.' });
      return;
    }
    if (db.isDbEnabled()) {
      const existing = await db.getPharmacyOrderById(orderId, requestContext.tenantId);
      if (!existing) {
        sendJson(res, 404, { message: 'Pharmacy order not found.' });
        return;
      }
      const updated = {
        ...existing,
        ...body,
        id: existing.id,
        patientUhid: String(body.patientUhid || existing.patientUhid || '').trim().toUpperCase(),
        totalAmount: Number(body.totalAmount ?? existing.totalAmount ?? 0)
      };
      const validationError = validatePharmacyOrder(updated);
      if (validationError) {
        sendJson(res, 400, { message: validationError });
        return;
      }
      const saved = await db.upsertPharmacyOrder(updated, requestContext.tenantId);
      await db.audit('UPDATE_PHARMACY_ORDER', 'Pharmacy', `Updated pharmacy order ${saved.id}`, requestContext.user || SYSTEM_ACTOR, requestContext.tenantId);
      sendJson(res, 200, { pharmacyOrder: saved });
      return;
    }
    const existing = getTenantCollection(state, 'pharmacyOrders', requestContext.tenantId).find((order) => order.id === orderId);
    if (!existing) {
      sendJson(res, 404, { message: 'Pharmacy order not found.' });
      return;
    }
    const updated = {
      ...existing,
      ...body,
      id: existing.id,
      patientUhid: String(body.patientUhid || existing.patientUhid || '').trim().toUpperCase(),
      totalAmount: Number(body.totalAmount ?? existing.totalAmount ?? 0)
    };
    const validationError = validatePharmacyOrder(updated);
    if (validationError) {
      sendJson(res, 400, { message: validationError });
      return;
    }
    updateTenantCollectionRecord(state, 'pharmacyOrders', orderId, () => updated, requestContext.tenantId);
    addAuditLog(state, 'UPDATE_PHARMACY_ORDER', 'Pharmacy', `Updated pharmacy order ${updated.id}`, requestContext.user || SYSTEM_ACTOR);
    writeState(state);
    sendJson(res, 200, { pharmacyOrder: updated });
    return;
  }

  if (req.method === 'POST' && normalizedPathname === '/api/purchase-orders') {
    const body = await parseBody(req);
    const state = requestState;
    if (!requestContext.tenantId) {
      sendJson(res, 403, { message: 'Tenant context is required.' });
      return;
    }
    const created = {
      ...body,
      id: body.id || createId('PO', state.hospitalConfig && state.hospitalConfig.hospitalCode),
      quantity: Number(body.quantity || 0),
      costPrice: Number(body.costPrice || 0),
      mrp: Number(body.mrp || 0),
      totalCost: Number(body.totalCost || 0),
      date: body.date || nowIso().slice(0, 10),
      status: body.status || 'Received',
      tenantId: requestContext.tenantId
    };
    if (db.isDbEnabled()) {
      const saved = await db.upsertRecord('purchaseOrders', created, requestContext.tenantId);
      await db.audit('CREATE_PURCHASE_ORDER', 'Pharmacy', `Created purchase order ${saved.id}`, requestContext.user || SYSTEM_ACTOR, requestContext.tenantId);
      sendJson(res, 201, { purchaseOrder: saved });
      return;
    }
    upsertTenantCollectionRecord(state, 'purchaseOrders', created, requestContext.tenantId);
    addAuditLog(state, 'CREATE_PURCHASE_ORDER', 'Pharmacy', `Created purchase order ${created.id}`, requestContext.user || SYSTEM_ACTOR);
    writeState(state);
    sendJson(res, 201, { purchaseOrder: created });
    return;
  }

  if (req.method === 'GET' && normalizedPathname === '/api/surgeries') {
    const actor = requireModuleAccess(res, requestState, 'surgeries', 'view');
    if (!actor) return;
    if (!requestContext.tenantId) {
      sendJson(res, 403, { message: 'Tenant context is required.' });
      return;
    }
    if (db.isDbEnabled()) {
      sendJson(res, 200, { surgeries: await db.listRecords('surgeries', requestContext.tenantId) });
      return;
    }
    const state = requestState;
    sendJson(res, 200, { surgeries: getTenantCollection(state, 'surgeries', requestContext.tenantId) });
    return;
  }

  if (req.method === 'POST' && normalizedPathname === '/api/surgeries') {
    const body = await parseBody(req);
    const state = requestState;
    if (!requestContext.tenantId) {
      sendJson(res, 403, { message: 'Tenant context is required.' });
      return;
    }
    const validationError = validateSurgery(body);
    if (validationError) {
      sendJson(res, 400, { message: validationError });
      return;
    }
    const created = {
      ...body,
      id: String(body.id || await peekNextGeneratedValue('surgery', state, requestContext.tenantId)).trim(),
      patientUhid: String(body.patientUhid || `SURG-WALKIN-${Date.now()}`).trim().toUpperCase(),
      patientName: String(body.patientName || body.patientUhid || 'Patient Pending').trim(),
      procedure: String(body.procedure || 'Procedure Pending').trim(),
      surgeon: String(body.surgeon || 'Doctor Pending').trim(),
      date: body.date || nowIso().slice(0, 10),
      startTime: body.startTime || '09:00',
      status: body.status || 'Scheduled',
      estimatedCost: Number(body.estimatedCost || 0),
      tenantId: requestContext.tenantId
    };
    if (db.isDbEnabled()) {
      const saved = await db.upsertRecord('surgeries', created, requestContext.tenantId);
      await db.audit('CREATE_SURGERY', 'Surgeries', `Created surgery ${saved.id} for ${saved.patientUhid}`, requestContext.user || SYSTEM_ACTOR, requestContext.tenantId);
      sendJson(res, 201, { surgery: saved });
      return;
    }
    upsertTenantCollectionRecord(state, 'surgeries', created, requestContext.tenantId);
    addAuditLog(state, 'CREATE_SURGERY', 'Surgeries', `Created surgery ${created.id} for ${created.patientUhid}`, requestContext.user || SYSTEM_ACTOR);
    writeState(state);
    sendJson(res, 201, { surgery: created });
    return;
  }

  if (req.method === 'PATCH' && normalizedPathname.startsWith('/api/surgeries/')) {
    const surgeryId = normalizedPathname.split('/').pop();
    const body = await parseBody(req);
    const state = requestState;
    if (!requestContext.tenantId) {
      sendJson(res, 403, { message: 'Tenant context is required.' });
      return;
    }
    if (db.isDbEnabled()) {
      const existing = await db.getRecord('surgeries', surgeryId, requestContext.tenantId);
      if (!existing) {
        sendJson(res, 404, { message: 'Surgery not found.' });
        return;
      }
      const updated = {
        ...existing,
        ...body,
        id: existing.id,
        patientUhid: String(body.patientUhid || existing.patientUhid || '').trim().toUpperCase(),
        estimatedCost: Number(body.estimatedCost ?? existing.estimatedCost ?? 0)
      };
      const validationError = validateSurgery(updated);
      if (validationError) {
        sendJson(res, 400, { message: validationError });
        return;
      }
      const saved = await db.upsertRecord('surgeries', updated, requestContext.tenantId);
      await db.audit('UPDATE_SURGERY', 'Surgeries', `Updated surgery ${saved.id}`, requestContext.user || SYSTEM_ACTOR, requestContext.tenantId);
      sendJson(res, 200, { surgery: saved });
      return;
    }
    const existing = getTenantCollection(state, 'surgeries', requestContext.tenantId).find((surgery) => surgery.id === surgeryId);
    if (!existing) {
      sendJson(res, 404, { message: 'Surgery not found.' });
      return;
    }
    const updated = {
      ...existing,
      ...body,
      id: existing.id,
      patientUhid: String(body.patientUhid || existing.patientUhid || '').trim().toUpperCase(),
      estimatedCost: Number(body.estimatedCost ?? existing.estimatedCost ?? 0)
    };
    const validationError = validateSurgery(updated);
    if (validationError) {
      sendJson(res, 400, { message: validationError });
      return;
    }
    updateTenantCollectionRecord(state, 'surgeries', surgeryId, () => updated, requestContext.tenantId);
    addAuditLog(state, 'UPDATE_SURGERY', 'Surgeries', `Updated surgery ${updated.id}`, requestContext.user || SYSTEM_ACTOR);
    writeState(state);
    sendJson(res, 200, { surgery: updated });
    return;
  }

  if (req.method === 'GET' && normalizedPathname === '/api/invoices') {
    const actor = requireModuleAccess(res, requestState, 'billing', 'view');
    if (!actor) return;
    if (!requestContext.tenantId) {
      sendJson(res, 403, { message: 'Tenant context is required.' });
      return;
    }
    if (db.isDbEnabled()) {
      sendJson(res, 200, { invoices: await db.listInvoices(requestContext.tenantId) });
      return;
    }
    const state = requestState;
    sendJson(res, 200, { invoices: getTenantCollection(state, 'invoices', requestContext.tenantId) });
    return;
  }

  if (req.method === 'POST' && normalizedPathname === '/api/invoices') {
    const body = await parseBody(req);
    const state = requestState;
    if (!requestContext.tenantId) {
      sendJson(res, 403, { message: 'Tenant context is required.' });
      return;
    }
    const validationError = validateInvoice(body);
    if (validationError) {
      sendJson(res, 400, { message: validationError });
      return;
    }
    if (db.isDbEnabled()) {
      const created = {
        ...body,
        id: body.id || createId('INV', state.hospitalConfig && state.hospitalConfig.hospitalCode),
        patientUhid: String(body.patientUhid || '').trim().toUpperCase(),
        items: Array.isArray(body.items) ? body.items : [],
        subtotal: Number(body.subtotal || 0),
        tax: Number(body.tax || 0),
        discount: Number(body.discount || 0),
        total: Number(body.total || 0),
        date: body.date || nowIso().slice(0, 10),
        status: body.status || 'draft',
        tenantId: requestContext.tenantId
      };
      const saved = await db.createInvoice(created, requestContext.tenantId);
      await db.audit('CREATE_INVOICE', 'Billing', `Created invoice ${saved.id} for ${saved.patientUhid}`, requestContext.user || SYSTEM_ACTOR, requestContext.tenantId);
      sendJson(res, 201, { invoice: saved });
      return;
    }
    const created = {
      ...body,
      id: body.id || createId('INV', state.hospitalConfig && state.hospitalConfig.hospitalCode),
      patientUhid: String(body.patientUhid || '').trim().toUpperCase(),
      items: Array.isArray(body.items) ? body.items : [],
      subtotal: Number(body.subtotal || 0),
      tax: Number(body.tax || 0),
      discount: Number(body.discount || 0),
      total: Number(body.total || 0),
      date: body.date || nowIso().slice(0, 10),
      status: body.status || 'draft',
      tenantId: requestContext.tenantId
    };
    upsertTenantCollectionRecord(state, 'invoices', created, requestContext.tenantId);
    addAuditLog(state, 'CREATE_INVOICE', 'Billing', `Created invoice ${created.id} for ${created.patientUhid}`, requestContext.user || SYSTEM_ACTOR);
    writeState(state);
    sendJson(res, 201, { invoice: created });
    return;
  }

  if (req.method === 'GET' && normalizedPathname === '/api/consultations') {
    const actor = requireModuleAccess(res, requestState, 'patients', 'view');
    if (!actor) return;
    if (!requestContext.tenantId) {
      sendJson(res, 403, { message: 'Tenant context is required.' });
      return;
    }
    if (db.isDbEnabled()) {
      sendJson(res, 200, { consultations: await db.listRecords('consultations', requestContext.tenantId) });
      return;
    }
    const state = requestState;
    sendJson(res, 200, { consultations: getTenantCollection(state, 'consultations', requestContext.tenantId) });
    return;
  }

  if (req.method === 'POST' && normalizedPathname === '/api/consultations') {
    const body = await parseBody(req);
    const state = requestState;
    if (!requestContext.tenantId) {
      sendJson(res, 403, { message: 'Tenant context is required.' });
      return;
    }
    const created = {
      id: body.id || createId('CON', state.hospitalConfig && state.hospitalConfig.hospitalCode),
      appointmentId: body.appointmentId || 'DIRECT',
      patientUhid: String(body.patientUhid || '').trim().toUpperCase(),
      doctorId: body.doctorId || 'SYSTEM',
      journeyId: body.journeyId || undefined,
      date: body.date || nowIso(),
      chiefComplaint: body.chiefComplaint || '',
      vitals: body.vitals || { bp: '', pulse: '', temp: '', spo2: '' },
      soap: body.soap || { subjective: '', objective: '', assessment: '', plan: '' },
      diagnosisCodes: Array.isArray(body.diagnosisCodes) ? body.diagnosisCodes : [],
      prescriptions: Array.isArray(body.prescriptions) ? body.prescriptions : [],
      labOrderIds: Array.isArray(body.labOrderIds) ? body.labOrderIds : [],
      tenantId: requestContext.tenantId
    };
    if (db.isDbEnabled()) {
      const saved = await db.upsertRecord('consultations', created, requestContext.tenantId);
      await db.audit('CREATE_CONSULTATION', 'Consultation', `Created consultation ${saved.id} for ${saved.patientUhid}`, requestContext.user || SYSTEM_ACTOR, requestContext.tenantId);
      sendJson(res, 201, { consultation: saved });
      return;
    }
    upsertTenantCollectionRecord(state, 'consultations', created, requestContext.tenantId);
    addAuditLog(state, 'CREATE_CONSULTATION', 'Consultation', `Saved consultation ${created.id} for ${created.patientUhid}`, requestContext.user || SYSTEM_ACTOR);
    writeState(state);
    sendJson(res, 201, { consultation: created });
    return;
  }

  if ((req.method === 'GET' || req.method === 'HEAD') && !normalizedPathname.startsWith('/api')) {
    const requestedFile = normalizeStaticPath(pathname);
    if (requestedFile && fs.existsSync(requestedFile) && fs.statSync(requestedFile).isFile()) {
      sendFile(res, requestedFile);
      return;
    }

    if (path.extname(pathname)) {
      sendText(res, 404, 'text/plain', 'Static asset not found.');
      return;
    }

    if (fs.existsSync(INDEX_FILE)) {
      sendFile(res, INDEX_FILE);
      return;
    }
  }

  sendJson(res, 404, { message: 'Route not found.' });
}

const server = http.createServer((req, res) => {
  handleRequest(req, res).catch((error) => {
    sendJson(res, 500, { message: error.message || 'Unexpected server error.' });
  });
});

server.listen(PORT, () => {
  console.log(`Hitas backend listening on http://localhost:${PORT}`);
});
