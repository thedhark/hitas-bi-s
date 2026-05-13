import type { AdminUser, StaffMember } from '../context/dataStore';

const ROLE_DISPLAY_LABELS: Partial<Record<AdminUser['role'], string>> = {
    Consultancy: 'Consultant',
};

const DOCTOR_ROLE_LABELS = new Set<string>([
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
    'physician',
    'medical officer',
    'pediatrician',
    'gynecologist',
];

export const DOCTOR_SCOPED_ROLES: AdminUser['role'][] = [
    'Consultancy',
    'Clinical',
    'Chief Medical Officer',
    'Senior Consultant',
    'Doctor',
    'Senior Doctor',
    'Junior Doctor',
];

export const WORKSPACE_ALLOWED_ROLES: AdminUser['role'][] = [
    'Super Admin',
    'Admin',
    ...DOCTOR_SCOPED_ROLES,
];

const normalizeRole = (role?: string) => String(role || '').trim().toLowerCase();

export const isDoctorScopedRole = (role?: string) => {
    const normalizedRole = normalizeRole(role);
    if (!normalizedRole) return false;
    return DOCTOR_ROLE_LABELS.has(normalizedRole) || DOCTOR_ROLE_TOKENS.some(token => normalizedRole.includes(token));
};

export const isWorkspaceAllowedRole = (role?: string) => {
    const normalizedRole = normalizeRole(role);
    if (!normalizedRole) return false;
    return normalizedRole === 'admin' || normalizedRole === 'super admin' || isDoctorScopedRole(role);
};

export const isDoctorRosterMember = (member?: Pick<StaffMember, 'role' | 'name'> | null) => {
    if (!member) return false;
    return isDoctorScopedRole(member.role) || String(member.name || '').trim().startsWith('Dr.');
};

export const getRoleDisplayLabel = (role?: AdminUser['role'] | string) => {
    const normalizedRole = String(role || '').trim() as AdminUser['role'];
    return ROLE_DISPLAY_LABELS[normalizedRole] || normalizedRole;
};
