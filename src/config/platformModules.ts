export const PLATFORM_MODULE_CATALOG = [
  { key: 'hospital', label: 'Hospital Core', icon: 'local_hospital', description: 'Workspace shell, registration, and hospital setup' },
  { key: 'dashboard', label: 'Dashboard', icon: 'grid_view', description: 'Operational overview, KPIs, and command center' },
  { key: 'patients', label: 'Patients', icon: 'groups', description: 'Patient registration, profiles, and longitudinal records' },
  { key: 'appointments', label: 'Appointments', icon: 'event_available', description: 'Allows users with appointment access to view the doctors and consultants listed in this tenant.' },
  { key: 'billing', label: 'Billing', icon: 'receipt_long', description: 'Invoices, POS, GST billing, and collections' },
  { key: 'pharmacy', label: 'Pharmacy', icon: 'medication', description: 'Dispensing, returns, and medicine inventory operations' },
  { key: 'labs', label: 'Labs', icon: 'biotech', description: 'Orders, diagnostics, result entry, and report workflows' },
  { key: 'services', label: 'Services', icon: 'medical_services', description: 'Consultations, procedures, and clinical service delivery' },
  { key: 'beds', label: 'Beds', icon: 'hotel', description: 'Wards, beds, occupancy, and in-patient bed operations' },
  { key: 'surgeries', label: 'Surgeries', icon: 'healing', description: 'OT planning, surgery scheduling, and peri-op tracking' },
  { key: 'hr', label: 'HR', icon: 'badge', description: 'Staffing, attendance, payroll, and people operations' },
  { key: 'assets', label: 'Assets', icon: 'inventory_2', description: 'Biomedical, facility, and operational asset tracking' },
  { key: 'settings', label: 'Admin Settings', icon: 'settings_suggest', description: 'Users, permissions, departments, and hospital config' },
  { key: 'reports', label: 'Intelligence', icon: 'insights', description: 'Insights, analytics, and reporting workspaces' },
] as const;

export type PlatformModuleKey = typeof PLATFORM_MODULE_CATALOG[number]['key'];

export const DEFAULT_PLATFORM_MODULE_FLAGS: Record<PlatformModuleKey, boolean> = PLATFORM_MODULE_CATALOG.reduce(
  (flags, module) => {
    flags[module.key] = true;
    return flags;
  },
  {} as Record<PlatformModuleKey, boolean>
);
