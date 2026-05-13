import { useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { buildHospitalBackupFileName, resolveHospitalConfig, useDataStore, genId, skipNextBackendStateSync, type AdminUser, type Department, type HospitalConfig, type AccessRequest, type UserInvite } from '../context/dataStore';
import Modal from '../components/ui/Modal';
import ConfirmDialog from '../components/ui/ConfirmDialog';
import Pagination from '../components/ui/Pagination';
import Button from '../components/ui/Button';
import { FormField, FormInput, FormSelect, FormRow, FormTextarea } from '../components/ui/form';
import { CORE_PERMISSION_ROLES, DEFAULT_ROLE_PERMISSIONS, resolvePermissionProfile, type ModulePermissions, type PermissionLevel } from '../context/dataStore';
import { useFormValidation } from '../hooks/useFormValidation';
import { useToast } from '../components/ui/Toast';
import DashboardPageWrapper from '../components/layout/DashboardPageWrapper';
import AdminAdmissionWizard from '../components/admin/AdminAdmissionWizard';
import TariffMasterPanel from '../components/settings/TariffMasterPanel';
import { canCreateUsers, getActiveUserSeatUsage } from '../utils/adminAdmission';
import { createAccessRequest, createDepartment, createUser, createUserInvite, deleteDepartment, deleteUser, getNextGeneratedId, resetUserPassword, updateAccessRequest, updateDepartment, updateGlobalPermissions, updateHospitalConfig, updateStaffAvatar, updateUser, updateUserInvite } from '../utils/api';
import { useBackendPreference } from '../hooks/useBackendPreference';
import { MAX_LOGO_UPLOAD_SIZE_BYTES, MAX_LOGO_UPLOAD_SIZE_LABEL, readFileAsDataUrl } from '../utils/mediaFiles';
import { getRoleDisplayLabel, isDoctorScopedRole } from '../utils/roles';
import { resolveServiceLabels } from '../utils/serviceLabels';

const roleColors: Record<string, string> = {
    'Super Admin': 'bg-purple-100 text-purple-700',
    'Consultancy': 'bg-teal-100 text-teal-700',
    'Nursing': 'bg-rose-100 text-rose-700',
    'Pharmacy': 'bg-emerald-100 text-emerald-700',
    'Lab': 'bg-cyan-100 text-cyan-700',
    'Clinical': 'bg-teal-100 text-teal-700',
    'Maintenance': 'bg-orange-100 text-orange-700',
    'Human Resources': 'bg-slate-100 text-slate-700',
    'Chief Medical Officer': 'bg-red-100 text-red-700',
    'Admin': 'bg-blue-100 text-blue-700',
    'IT Manager': 'bg-indigo-100 text-indigo-700',
    'HR Manager': 'bg-slate-100 text-slate-700',
    'Senior Consultant': 'bg-teal-100 text-teal-700',
    'Doctor': 'bg-teal-100 text-teal-700',
    'Senior Doctor': 'bg-teal-100 text-teal-700',
    'Junior Doctor': 'bg-sky-100 text-sky-700',
    'Head Nurse': 'bg-rose-100 text-rose-700',
    'Nurse': 'bg-pink-100 text-pink-700',
    'Pharmacist': 'bg-emerald-100 text-emerald-700',
    'Lab Technician': 'bg-cyan-100 text-cyan-700',
    'Receptionist': 'bg-amber-100 text-amber-700',
    'Ward In-charge': 'bg-orange-100 text-orange-700',
    'Biomedical Engineer': 'bg-lime-100 text-lime-700',
    'Front Desk': 'bg-amber-100 text-amber-700',
};

const SUGGESTED_DEPTS: Record<string, string[]> = {
    'Clinical': ['Pediatrics', 'General Medicine', 'Cardiology', 'Anesthesia', 'General Surgery', 'Emergency', 'ICU', 'OBGYN', 'NICU', 'Neurology', 'Oncology', 'Dermatology', 'Psychiatry', 'Radiology', 'Pathology', 'ENT', 'Dental', 'Orthopedics', 'Physiotherapy'],
    'Administrative': ['Human Resources', 'Operations', 'Billing', 'IT Support', 'Procurement', 'PR & Marketing', 'Legal', 'Quality Assurance', 'Records'],
    'Support': ['Biomedical', 'Housekeeping', 'Security', 'Transport', 'Cafeteria', 'Maintenance', 'Sterilization (CSSD)', 'Ambulance']
};

const COMMON_LOCATIONS = ['Ground Floor', 'Level 1', 'Level 2', 'Level 3', 'Wing A', 'Wing B', 'Wing C', 'Block A', 'Block B', 'Main Building', 'New Wing', 'Emergency Block'];

const uniquePermissionProfiles = Array.from(
    new Set(CORE_PERMISSION_ROLES.map((role) => resolvePermissionProfile(role)))
) as AdminUser['role'][];

const PERMISSION_MODULES: Array<{ key: keyof ModulePermissions; label: string; icon: string }> = [
  { key: 'dashboard', label: 'Insights', icon: 'dashboard' },
    { key: 'patients', label: 'Patients', icon: 'assignment_ind' },
    { key: 'appointments', label: 'Appointments', icon: 'calendar_month' },
    { key: 'billing', label: 'Billing', icon: 'account_balance_wallet' },
    { key: 'pharmacy', label: 'Pharmacy', icon: 'medication_liquid' },
    { key: 'services', label: 'Services', icon: 'medical_services' },
    { key: 'labs', label: 'Labs', icon: 'biotech' },
    { key: 'beds', label: 'Bed Management', icon: 'single_bed' },
    { key: 'surgeries', label: 'Surgery', icon: 'healing' },
    { key: 'hr', label: 'Human Resources', icon: 'badge' },
    { key: 'settings', label: 'Admin Settings', icon: 'settings' },
    { key: 'reports', label: 'Intelligence / Reports', icon: 'insights' },
];

const normalizeHospitalConfig = (config: HospitalConfig) => ({
    ...config,
    contact: config.contact || config.phone || '',
    gradientStartColor: config.gradientStartColor || config.primaryColor || '#10B981',
    gradientEndColor: config.gradientEndColor || config.accentColor || '#3B82F6',
    gradientUseSecondColor: config.gradientUseSecondColor ?? true,
    gradientSyncWithBrand: config.gradientSyncWithBrand ?? false,
    disableGradients: config.disableGradients ?? false,
    sidebarDesign: config.sidebarDesign || 'gradient-bleed',
    disableShadows: config.disableShadows ?? true,
    serviceLabels: resolveServiceLabels(config),
    securityPolicy: {
        sessionTimeoutMinutes: config.securityPolicy?.sessionTimeoutMinutes ?? 43_200,
        passwordMinLength: config.securityPolicy?.passwordMinLength ?? 8,
        lockoutAttempts: config.securityPolicy?.lockoutAttempts ?? 5,
        maxActiveSessions: config.securityPolicy?.maxActiveSessions ?? (config.securityPolicy?.forceSingleSession ? 1 : 3),
        forceSingleSession: (config.securityPolicy?.maxActiveSessions ?? (config.securityPolicy?.forceSingleSession ? 1 : 3)) === 1,
        ipAllowlistEnabled: config.securityPolicy?.ipAllowlistEnabled ?? false,
        ipAllowlist: config.securityPolicy?.ipAllowlist ?? [],
    },
    integrationConfig: {
        smsEnabled: config.integrationConfig?.smsEnabled ?? true,
        emailEnabled: config.integrationConfig?.emailEnabled ?? true,
        whatsappEnabled: config.integrationConfig?.whatsappEnabled ?? false,
        labLisEnabled: config.integrationConfig?.labLisEnabled ?? false,
        lisEndpoint: config.integrationConfig?.lisEndpoint || '',
        paymentGateway: config.integrationConfig?.paymentGateway || 'none',
        webhookUrl: config.integrationConfig?.webhookUrl || '',
    },
    workflowRules: {
        autoAssignDoctor: config.workflowRules?.autoAssignDoctor ?? false,
        autoAssignNurse: config.workflowRules?.autoAssignNurse ?? false,
        triageSlaMinutes: config.workflowRules?.triageSlaMinutes ?? 15,
        surgeryEscalationMinutes: config.workflowRules?.surgeryEscalationMinutes ?? 30,
        billingEscalationMinutes: config.workflowRules?.billingEscalationMinutes ?? 60,
    },
    notificationTemplates: {
        appointmentReminder: config.notificationTemplates?.appointmentReminder || 'Reminder: {patientName}, your appointment is at {time} with Dr. {doctor}.',
        labReady: config.notificationTemplates?.labReady || 'Hi {patientName}, your lab report ({testName}) is ready for download.',
        surgeryUpdate: config.notificationTemplates?.surgeryUpdate || 'Update: {patientName} surgery status is now {status}.',
        paymentReceipt: config.notificationTemplates?.paymentReceipt || 'Receipt: Payment of Rs {amount} received. Invoice: {invoiceId}.',
    },
    complianceSettings: {
        consentRequiredAtCheckin: config.complianceSettings?.consentRequiredAtCheckin ?? true,
        phiMaskingEnabled: config.complianceSettings?.phiMaskingEnabled ?? false,
        auditRetentionDays: config.complianceSettings?.auditRetentionDays ?? 365,
        allowDataExport: config.complianceSettings?.allowDataExport ?? true,
    },
    backupPolicy: {
        autoBackupEnabled: config.backupPolicy?.autoBackupEnabled ?? false,
        frequency: config.backupPolicy?.frequency || 'weekly',
        retentionDays: config.backupPolicy?.retentionDays ?? 30,
        lastBackupAt: config.backupPolicy?.lastBackupAt,
    },
});

const emptyAdmin = { 
    name: '', 
    username: '',
    email: '', 
    department: '',
    role: 'Admin' as AdminUser['role'], 
    status: 'active' as AdminUser['status'], 
    joinDate: '',
    password: '',
    staffId: '',
    linkToStaff: false
};

type AdminTab =
    | 'users'
    | 'access'
    | 'lifecycle'
    | 'hospital'
    | 'departments'
    | 'data'
    | 'roles'
    | 'logs'
    | 'security'
    | 'integrations'
    | 'notifications'
    | 'compliance'
    | 'tariff';

const ADMIN_TAB_KEYS: AdminTab[] = [
    'users',
    'hospital',
    'departments',
    'tariff',
];

const DEFAULT_ADMIN_TAB: AdminTab = 'users';

const resolveAdminTabFromHash = (hash: string): AdminTab => {
    const normalizedHash = hash.replace(/^#/, '') as AdminTab;
    return ADMIN_TAB_KEYS.includes(normalizedHash) ? normalizedHash : DEFAULT_ADMIN_TAB;
};

export default function AdminSettingsPage() {
    const location = useLocation();
    const navigate = useNavigate();
    const { state, dispatch, isBootstrapping } = useDataStore();
    const { admins, accessRequests, userInvites, departments, staff, patients, drugs, currentUser } = state;
    const hospitalConfig = useMemo(
        () => resolveHospitalConfig(state.hospitalConfig, currentUser),
        [state.hospitalConfig, currentUser]
    );
    const normalizedHospitalConfig = useMemo(
        () => normalizeHospitalConfig(hospitalConfig),
        [hospitalConfig]
    );

    const isSuperAdmin = currentUser?.role === 'Super Admin';
    const canViewCurrentPasswords = isSuperAdmin || currentUser?.role === 'App Super Admin';
    const canCreateUserAccounts = canCreateUsers(currentUser?.role);
    const seatUsage = getActiveUserSeatUsage(admins, state.subscription?.seatCount || 0);

    const isAdminRoute = location.pathname === '/admin';
    const activeTab = useMemo(() => resolveAdminTabFromHash(location.hash), [location.hash]);

    // Admin user modals
    const [showAdminForm, setShowAdminForm] = useState(false);
    const [editingAdmin, setEditingAdmin] = useState<AdminUser | null>(null);
    const [adminForm, setAdminForm] = useState(emptyAdmin);
    const [deleteAdminTarget, setDeleteAdminTarget] = useState<AdminUser | null>(null);
    const [passwordResetTarget, setPasswordResetTarget] = useState<AdminUser | null>(null);
    const [passwordResetForm, setPasswordResetForm] = useState({ password: '', confirmPassword: '' });
    const [accessReviewComment, setAccessReviewComment] = useState('');
    const [savingAction, setSavingAction] = useState<'admin' | 'password' | 'permissions' | 'department' | 'role' | 'deleteAdmin' | 'deleteDept' | null>(null);
    const { addToast } = useToast();

    const { errors, validate, validateAll, clearError, clearAllErrors } = useFormValidation<typeof adminForm>({
        name: { required: true, minLength: 2 },
        email: { required: true, pattern: /^[^\s@]+@[^\s@]+\.[^\s@]+$/, patternMessage: 'Invalid email address' },
        password: { minLength: 6 }
    });

    // Roles state
    const [editingRole, setEditingRole] = useState<AdminUser['role'] | null>(null);
    const [rolePermissionsForm, setRolePermissionsForm] = useState<Partial<ModulePermissions>>({});

    // Permission Override Modal
    const [editingPermissionsUser, setEditingPermissionsUser] = useState<AdminUser | null>(null);
    const [permissionsForm, setPermissionsForm] = useState<Partial<ModulePermissions>>({});

    // Hospital config
    const [hConfig, setHConfig] = useState(normalizedHospitalConfig);
    const [configSaved, setConfigSaved] = useState(false);
    const [logoPreview, setLogoPreview] = useState(hospitalConfig.logo || '');
    const [currentIdPreviews, setCurrentIdPreviews] = useState({ uhid: '', labOrder: '', surgery: '' });
    const [draftIdPreviews, setDraftIdPreviews] = useState({ uhid: '', labOrder: '', surgery: '' });
    const [securityForm, setSecurityForm] = useState(normalizedHospitalConfig.securityPolicy);
    const [integrationForm, setIntegrationForm] = useState(normalizedHospitalConfig.integrationConfig);
    const [workflowForm, setWorkflowForm] = useState(normalizedHospitalConfig.workflowRules);
    const [notificationForm, setNotificationForm] = useState(normalizedHospitalConfig.notificationTemplates);
    const [complianceForm, setComplianceForm] = useState(normalizedHospitalConfig.complianceSettings);
    const [backupForm, setBackupForm] = useState(normalizedHospitalConfig.backupPolicy);

    // Audit Logs filtering
    const [logFilter, setLogFilter] = useState({
        module: 'all',
        severity: 'all',
        searchTerm: ''
    });

    // Department
    const [showDeptForm, setShowDeptForm] = useState(false);
    const [editingDept, setEditingDept] = useState<Department | null>(null);
    const [deptForm, setDeptForm] = useState<Partial<Department>>({ type: 'Clinical', status: 'Active' });
    const [deleteDeptTarget, setDeleteDeptTarget] = useState<Department | null>(null);

    // Row dropdown state
    const [rowMenuOpen, setRowMenuOpen] = useState<string | null>(null);
    const [rowMenuPosition, setRowMenuPosition] = useState<{ top: number; left: number } | null>(null);
    const avatarInputRef = useRef<HTMLInputElement | null>(null);
    const [avatarUploadUser, setAvatarUploadUser] = useState<AdminUser | null>(null);
    const [usersPage, setUsersPage] = useState(1);
    const [logsPage, setLogsPage] = useState(1);
    const [accessPage, setAccessPage] = useState(1);
    const [invitePage, setInvitePage] = useState(1);
    const TABLE_PER_PAGE = 10;
    const [accessRequestForm, setAccessRequestForm] = useState({
        targetAdminId: '',
        module: 'patients' as keyof ModulePermissions,
        requestedLevel: 'view' as PermissionLevel,
        reason: '',
    });
    const [inviteForm, setInviteForm] = useState({
        name: '',
        email: '',
        role: 'Clinical' as AdminUser['role'],
        department: '',
        expiresInDays: 7,
    });

    const normalizedDraftHospitalCode = useMemo(() => {
        const cleaned = String(hConfig.hospitalCode || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
        return cleaned || 'SR';
    }, [hConfig.hospitalCode]);


    useEffect(() => {
        setHConfig(normalizedHospitalConfig);
        setLogoPreview(hospitalConfig.logo || '');
        setSecurityForm(normalizedHospitalConfig.securityPolicy);
        setIntegrationForm(normalizedHospitalConfig.integrationConfig);
        setWorkflowForm(normalizedHospitalConfig.workflowRules);
        setNotificationForm(normalizedHospitalConfig.notificationTemplates);
        setComplianceForm(normalizedHospitalConfig.complianceSettings);
        setBackupForm(normalizedHospitalConfig.backupPolicy);
    }, [hospitalConfig.logo, normalizedHospitalConfig]);

    useEffect(() => {
        if (!isAdminRoute) return;

        const canonicalTab = resolveAdminTabFromHash(location.hash);
        const canonicalHash = `#${canonicalTab}`;
        if (location.hash === canonicalHash) return;

        navigate(
            {
                pathname: location.pathname,
                search: location.search,
                hash: canonicalHash,
            },
            { replace: true }
        );
    }, [isAdminRoute, location.hash, location.pathname, location.search, navigate]);

    const loadIdPreviewSet = async (hospitalCode?: string) => {
        const options = hospitalCode ? { hospitalCode } : undefined;
        const [uhid, labOrder, surgery] = await Promise.all([
            getNextGeneratedId('uhid', options),
            getNextGeneratedId('lab-order', options),
            getNextGeneratedId('surgery', options),
        ]);
        return { uhid, labOrder, surgery };
    };

    useEffect(() => {
        if (activeTab !== 'hospital') return;
        void (async () => {
            try {
                const [current, draft] = await Promise.all([
                    loadIdPreviewSet(),
                    loadIdPreviewSet(normalizedDraftHospitalCode),
                ]);
                setCurrentIdPreviews(current);
                setDraftIdPreviews(draft);
            } catch (error) {
                addToast(error instanceof Error ? error.message : 'Unable to load ID previews.', 'error');
            }
        })();
    }, [activeTab, normalizedDraftHospitalCode, hospitalConfig.hospitalCode]);

    const openAddAdmin = () => { 
        if (!canCreateUserAccounts) {
            addToast('Only Super Admin and Admin can add users', 'error');
            return;
        }
        if (seatUsage.isFull) {
            addToast(`Seat limit reached (${seatUsage.activeUsers}/${seatUsage.seatCount})`, 'error');
            dispatch({
                type: 'ADD_AUDIT_LOG',
                payload: {
                    id: genId('LOG'),
                    timestamp: new Date().toISOString(),
                    userId: currentUser?.id || 'SYSTEM',
                    userName: currentUser?.name || 'System',
                    action: 'ADMISSION_BLOCKED_SEAT_LIMIT',
                    module: 'Settings',
                    details: `Attempted to open admission at seat capacity ${seatUsage.activeUsers}/${seatUsage.seatCount}`,
                    severity: 'warning'
                }
            });
            return;
        }
        clearAllErrors();
        setEditingAdmin(null); 
        setAdminForm({ ...emptyAdmin, joinDate: new Date().toLocaleDateString('en-US', { month: 'short', year: 'numeric' }) }); 
        setShowAdminForm(true); 
    };
    
    const openEditAdmin = (a: AdminUser) => { 
        clearAllErrors();
        setEditingAdmin(a); 
        setAdminForm({ 
            name: a.name, 
            username: a.username || '',
            email: a.email, 
            department: a.department || '',
            role: a.role,
            status: a.status, 
            joinDate: a.joinDate,
            password: '',
            staffId: a.staffId || '',
            linkToStaff: !!a.staffId
        }); 
        setShowAdminForm(true); 
    };

    const editableRoleOptions = useMemo(() => {
        const baseRoles = isSuperAdmin ? CORE_PERMISSION_ROLES : CORE_PERMISSION_ROLES.filter(role => role !== 'Super Admin');
        if (editingAdmin?.role && !baseRoles.includes(editingAdmin.role)) {
            return [editingAdmin.role, ...baseRoles];
        }
        return baseRoles;
    }, [editingAdmin?.role, isSuperAdmin]);

    const updateAdminField = (field: string, value: any) => {
        setAdminForm(f => ({ ...f, [field]: value }));
        clearError(field);
    };

    const handleSaveAdmin = async () => {
        if (savingAction) return;
        if (!validateAll(adminForm)) return;
        const duplicateEmail = admins.some((a) =>
            a.email.trim().toLowerCase() === adminForm.email.trim().toLowerCase() && (!editingAdmin || a.id !== editingAdmin.id)
        );
        if (duplicateEmail) {
            addToast('An admin with this email already exists', 'error');
            return;
        }
        if (currentUser?.role === 'Admin' && adminForm.role === 'Super Admin') {
            addToast('Admin users cannot create or assign Super Admin access', 'error');
            return;
        }
        
        const payload = {
            name: adminForm.name.trim(),
            username: adminForm.username.trim() || undefined,
            email: adminForm.email.trim(),
            department: adminForm.department.trim() || undefined,
            role: adminForm.role,
            status: adminForm.status,
            joinDate: adminForm.joinDate,
            staffId: adminForm.staffId || undefined
        } as Record<string, unknown>;
        const nextPassword = adminForm.password?.trim();
        if (nextPassword) {
            payload.password = nextPassword;
        }

        setSavingAction('admin');
        try {
            const savedAdmin = editingAdmin
                ? await updateUser(editingAdmin.id, payload)
                : await createUser({
                    id: genId('ADM', state.hospitalConfig?.hospitalCode || 'SR'),
                    ...payload,
                });
            skipNextBackendStateSync();
            dispatch({ type: editingAdmin ? 'UPDATE_ADMIN' : 'ADD_ADMIN', payload: { ...(editingAdmin || {}), ...savedAdmin } as AdminUser });
            addToast(`Admin ${adminForm.name} ${editingAdmin ? 'updated' : 'created'} successfully`, 'success');
            setShowAdminForm(false);
        } catch (error) {
            addToast(error instanceof Error ? error.message : `Unable to ${editingAdmin ? 'update' : 'create'} admin.`, 'error');
        } finally {
            setSavingAction(null);
        }
    };

    const openResetPassword = (admin: AdminUser) => {
        setPasswordResetTarget(admin);
        setPasswordResetForm({ password: '', confirmPassword: '' });
    };

    const handleResetPassword = async () => {
        if (savingAction) return;
        if (!passwordResetTarget) return;
        const nextPassword = passwordResetForm.password.trim();
        if (!nextPassword) {
            addToast('Temporary password is required.', 'error');
            return;
        }
        if (nextPassword !== passwordResetForm.confirmPassword.trim()) {
            addToast('Password confirmation does not match.', 'error');
            return;
        }
        setSavingAction('password');
        try {
            const savedAdmin = await resetUserPassword(passwordResetTarget.id, nextPassword);
            skipNextBackendStateSync();
            dispatch({ type: 'UPDATE_ADMIN', payload: { ...passwordResetTarget, ...savedAdmin } });
            addToast(`Password reset for ${passwordResetTarget.name}. They must change it at next login.`, 'success');
            setPasswordResetTarget(null);
            setPasswordResetForm({ password: '', confirmPassword: '' });
        } catch (error) {
            addToast(error instanceof Error ? error.message : 'Unable to reset user password.', 'error');
        } finally {
            setSavingAction(null);
        }
    };

    const handleSavePermissions = async () => {
        if (savingAction) return;
        if (!editingPermissionsUser) return;
        setSavingAction('permissions');
        try {
            const savedAdmin = await updateUser(editingPermissionsUser.id, { moduleRights: permissionsForm });
            skipNextBackendStateSync();
            dispatch({ type: 'UPDATE_ADMIN', payload: { ...editingPermissionsUser, ...savedAdmin } });
            setEditingPermissionsUser(null);
        } catch (error) {
            addToast(error instanceof Error ? error.message : 'Unable to update permissions.', 'error');
        } finally {
            setSavingAction(null);
        }
    };

    const submitAccessRequest = async () => {
        if (!accessRequestForm.targetAdminId) {
            addToast('Select a user for access change request', 'error');
            return;
        }
        if (!accessRequestForm.reason.trim()) {
            addToast('Please provide request reason', 'error');
            return;
        }
        const target = admins.find(a => a.id === accessRequestForm.targetAdminId);
        if (!target) {
            addToast('Selected user not found', 'error');
            return;
        }
        const request: AccessRequest = {
            id: genId('ARQ', state.hospitalConfig?.hospitalCode || 'SR'),
            requestedByUserId: currentUser?.id || 'SYSTEM',
            requestedByName: currentUser?.name || 'System',
            targetUserId: target.id,
            targetUserName: target.name,
            requestedRole: target.role,
            module: accessRequestForm.module,
            requestedLevel: accessRequestForm.requestedLevel,
            reason: accessRequestForm.reason.trim(),
            status: 'pending',
            requestedAt: new Date().toISOString(),
        };
        try {
            const savedRequest = await createAccessRequest(request as unknown as Record<string, unknown>);
            skipNextBackendStateSync();
            dispatch({ type: 'ADD_ACCESS_REQUEST', payload: savedRequest });
        } catch (error) {
            addToast(error instanceof Error ? error.message : 'Unable to submit access request.', 'error');
            return;
        }
        dispatch({
            type: 'ADD_AUDIT_LOG',
            payload: {
                id: genId('LOG'),
                timestamp: new Date().toISOString(),
                userId: currentUser?.id || 'SYSTEM',
                userName: currentUser?.name || 'System',
                action: 'ACCESS_REQUEST',
                module: 'Settings',
                details: `Requested ${request.requestedLevel} access on ${request.module} for ${target.name}`,
                severity: 'warning'
            }
        });
        setAccessRequestForm({
            targetAdminId: '',
            module: 'patients',
            requestedLevel: 'view',
            reason: '',
        });
        addToast('Access request submitted', 'success');
    };

    const reviewAccessRequest = async (request: AccessRequest, decision: 'approved' | 'rejected') => {
        const reviewed: AccessRequest = {
            ...request,
            status: decision,
            reviewedByUserId: currentUser?.id || 'SYSTEM',
            reviewedByName: currentUser?.name || 'System',
            reviewedAt: new Date().toISOString(),
            reviewComment: accessReviewComment.trim() || undefined,
        };
        try {
            const savedRequest = await updateAccessRequest(request.id, reviewed as unknown as Record<string, unknown>);
            skipNextBackendStateSync();
            dispatch({ type: 'UPDATE_ACCESS_REQUEST', payload: savedRequest });
            if (decision === 'approved') {
                const target = admins.find(a => a.id === request.targetUserId && a.status !== 'archived');
                if (target) {
                    const savedAdmin = await updateUser(target.id, {
                        moduleRights: {
                            ...(target.moduleRights || {}),
                            [request.module]: request.requestedLevel,
                        }
                    });
                    skipNextBackendStateSync();
                    dispatch({ type: 'UPDATE_ADMIN', payload: { ...target, ...savedAdmin } });
                }
            }
        } catch (error) {
            addToast(error instanceof Error ? error.message : 'Unable to review access request.', 'error');
            return;
        }
        dispatch({
            type: 'ADD_AUDIT_LOG',
            payload: {
                id: genId('LOG'),
                timestamp: new Date().toISOString(),
                userId: currentUser?.id || 'SYSTEM',
                userName: currentUser?.name || 'System',
                action: decision === 'approved' ? 'ACCESS_APPROVED' : 'ACCESS_REJECTED',
                module: 'Settings',
                details: `${decision.toUpperCase()} request ${request.id} (${request.module}: ${request.requestedLevel})`,
                severity: decision === 'approved' ? 'info' : 'warning'
            }
        });
        setAccessReviewComment('');
        addToast(`Access request ${decision}`, decision === 'approved' ? 'success' : 'info');
    };

    const submitUserInvite = async () => {
        if (!inviteForm.name.trim() || !inviteForm.email.trim()) {
            addToast('Name and email are required', 'error');
            return;
        }
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(inviteForm.email.trim())) {
            addToast('Enter a valid invite email', 'error');
            return;
        }
        const duplicate = admins.some(a => a.email.toLowerCase() === inviteForm.email.trim().toLowerCase());
        if (duplicate) {
            addToast('User already exists with this email', 'error');
            return;
        }
        const invitedAt = new Date();
        const expiresAt = new Date(invitedAt);
        expiresAt.setDate(expiresAt.getDate() + Math.max(1, inviteForm.expiresInDays));
        const invite: UserInvite = {
            id: genId('INVITE', state.hospitalConfig?.hospitalCode || 'SR'),
            name: inviteForm.name.trim(),
            email: inviteForm.email.trim(),
            role: inviteForm.role,
            department: inviteForm.department.trim() || undefined,
            status: 'pending',
            invitedAt: invitedAt.toISOString(),
            expiresAt: expiresAt.toISOString(),
            invitedByUserId: currentUser?.id || 'SYSTEM',
            invitedByName: currentUser?.name || 'System',
        };
        try {
            const savedInvite = await createUserInvite(invite as unknown as Record<string, unknown>);
            skipNextBackendStateSync();
            dispatch({ type: 'ADD_USER_INVITE', payload: savedInvite });
        } catch (error) {
            addToast(error instanceof Error ? error.message : 'Unable to create invite.', 'error');
            return;
        }
        dispatch({
            type: 'ADD_AUDIT_LOG',
            payload: {
                id: genId('LOG'),
                timestamp: new Date().toISOString(),
                userId: currentUser?.id || 'SYSTEM',
                userName: currentUser?.name || 'System',
                action: 'INVITE_SENT',
                module: 'Settings',
                details: `Invite sent to ${invite.name} (${invite.email}) as ${invite.role}`,
                severity: 'info'
            }
        });
        setInviteForm({
            name: '',
            email: '',
            role: 'Clinical',
            department: '',
            expiresInDays: 7,
        });
        addToast('Invite created successfully', 'success');
    };

    const acceptInvite = async (invite: UserInvite) => {
        if (invite.status !== 'pending') return;
        const acceptedInvite: UserInvite = {
            ...invite,
            status: 'accepted',
            acceptedByUserId: currentUser?.id || 'SYSTEM',
            acceptedAt: new Date().toISOString(),
        };
        const newAdmin: AdminUser = {
            id: genId('ADM', state.hospitalConfig?.hospitalCode || 'SR'),
            name: invite.name,
            email: invite.email,
            role: invite.role,
            status: 'active',
            joinDate: new Date().toLocaleDateString('en-US', { month: 'short', year: 'numeric' }),
            department: invite.department,
        };
        try {
            const savedInvite = await updateUserInvite(invite.id, acceptedInvite as unknown as Record<string, unknown>);
            const savedAdmin = await createUser(newAdmin as unknown as Record<string, unknown>);
            skipNextBackendStateSync(2);
            dispatch({ type: 'UPDATE_USER_INVITE', payload: savedInvite });
            dispatch({ type: 'ADD_ADMIN', payload: savedAdmin });
            addToast(`Invite accepted and user ${invite.name} created`, 'success');
        } catch (error) {
            addToast(error instanceof Error ? error.message : 'Unable to accept invite.', 'error');
        }
    };

    const cancelInvite = async (invite: UserInvite) => {
        if (invite.status !== 'pending') return;
        try {
            const savedInvite = await updateUserInvite(invite.id, { ...invite, status: 'cancelled' } as unknown as Record<string, unknown>);
            skipNextBackendStateSync();
            dispatch({ type: 'UPDATE_USER_INVITE', payload: savedInvite });
            addToast('Invite cancelled', 'info');
        } catch (error) {
            addToast(error instanceof Error ? error.message : 'Unable to cancel invite.', 'error');
        }
    };

    const toggleAdminActive = async (admin: AdminUser) => {
        const nextStatus: AdminUser['status'] = admin.status === 'active' ? 'inactive' : 'active';
        try {
            const savedAdmin = await updateUser(admin.id, { status: nextStatus });
            skipNextBackendStateSync();
            dispatch({ type: 'UPDATE_ADMIN', payload: { ...admin, ...savedAdmin } });
            addToast(`${admin.name} is now ${nextStatus}`, 'success');
        } catch (error) {
            addToast(error instanceof Error ? error.message : 'Unable to update admin status.', 'error');
        }
    };

    const handleSaveConfig = async () => {
        try {
            const savedConfig = await updateHospitalConfig({ ...hConfig, logo: logoPreview });
            skipNextBackendStateSync();
            dispatch({ type: 'UPDATE_HOSPITAL_CONFIG', payload: savedConfig });
            setConfigSaved(true);
            setTimeout(() => setConfigSaved(false), 2000);
            addToast('Hospital configuration updated', 'success');
        } catch (error) {
            addToast(error instanceof Error ? error.message : 'Unable to update hospital configuration.', 'error');
        }
    };

    const saveAdminPolicyConfig = async (msg: string) => {
        const payload: HospitalConfig = {
            ...hConfig,
            logo: logoPreview,
            securityPolicy: securityForm,
            integrationConfig: integrationForm,
            workflowRules: workflowForm,
            notificationTemplates: notificationForm,
            complianceSettings: complianceForm,
            backupPolicy: backupForm,
        };
        try {
            const savedConfig = await updateHospitalConfig(payload as unknown as Record<string, unknown>);
            skipNextBackendStateSync();
            dispatch({ type: 'UPDATE_HOSPITAL_CONFIG', payload: savedConfig });
            setHConfig(normalizeHospitalConfig(savedConfig));
            addToast(msg, 'success');
        } catch (error) {
            addToast(error instanceof Error ? error.message : 'Unable to update admin policy config.', 'error');
        }
    };

    const handleSaveDept = async () => {
        if (savingAction) return;
        if (!deptForm.name?.trim()) {
            addToast('Department name is required', 'error');
            return;
        }
        if (!deptForm.floor?.trim()) {
            addToast('Location/Floor is required', 'error');
            return;
        }
        if (deptForm.phoneExt && !/^[0-9]{2,6}$/.test(deptForm.phoneExt.trim())) {
            addToast('Phone extension should be numeric (2-6 digits)', 'error');
            return;
        }
        const duplicateDepartment = departments.some((d) =>
            d.name.trim().toLowerCase() === deptForm.name!.trim().toLowerCase() && (!editingDept || d.id !== editingDept.id)
        );
        if (duplicateDepartment) {
            addToast('Department with this name already exists', 'error');
            return;
        }
        setSavingAction('department');
        try {
            if (editingDept) {
                const savedDepartment = await updateDepartment(editingDept.id, { ...editingDept, ...deptForm, name: deptForm.name?.trim(), floor: deptForm.floor?.trim(), phoneExt: deptForm.phoneExt?.trim() });
                skipNextBackendStateSync();
                dispatch({ type: 'UPDATE_DEPARTMENT', payload: savedDepartment as Department });
            } else {
                const savedDepartment = await createDepartment({ id: genId('DEPT'), ...deptForm, name: deptForm.name?.trim(), floor: deptForm.floor?.trim(), phoneExt: deptForm.phoneExt?.trim() });
                skipNextBackendStateSync();
                dispatch({ type: 'ADD_DEPARTMENT', payload: savedDepartment as Department });
            }
        } catch (error) {
            addToast(error instanceof Error ? error.message : 'Unable to save department.', 'error');
            return;
        } finally {
            setSavingAction(null);
        }
        setShowDeptForm(false);
        setDeptForm({ type: 'Clinical', status: 'Active' });
    };

    const tabs = [
        { key: 'users' as const, label: 'User Management', icon: 'group', description: 'All login accounts, roles, passwords, and profile controls' },
        { key: 'hospital' as const, label: 'Hospital Configuration', icon: 'local_hospital', description: 'Identity, branding, colors, and default settings' },
        { key: 'departments' as const, label: 'Department Structure', icon: 'domain', description: 'Department structure, status and locations' },
        { key: 'tariff' as const, label: 'Tariff Master', icon: 'payments', description: 'Bed, lab, surgery and department-linked tariff controls' },
    ];

    const tabSections: Array<{ title: string; items: typeof tabs }> = [
        {
            title: 'Core Controls',
            items: tabs.filter(t => ['users', 'hospital', 'tariff'].includes(t.key)),
        },
        {
            title: 'Organization & Governance',
            items: tabs.filter(t => ['departments'].includes(t.key)),
        },
    ];

    const handleTabChange = (tab: AdminTab) => {
        if (tab === activeTab) return;
        navigate(
            {
                pathname: location.pathname,
                search: location.search,
                hash: `#${tab}`,
            },
            { replace: true }
        );
    };

    const downloadBackup = () => {
        const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = buildHospitalBackupFileName(hospitalConfig, currentUser);
        a.click();
        URL.revokeObjectURL(url);
        const backupAt = new Date().toISOString();
        setBackupForm(prev => ({ ...prev, lastBackupAt: backupAt }));
        saveAdminPolicyConfig('Backup created and policy timestamp updated');
    };

    const exportCSV = (name: string, headers: string[], rows: string[][]) => {
        const csv = [headers.join(','), ...rows.map(r => r.map(c => `"${c}"`).join(','))].join('\n');
        const blob = new Blob([csv], { type: 'text/csv' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `${name}_${new Date().toISOString().slice(0, 10)}.csv`;
        a.click();
        URL.revokeObjectURL(url);
    };

    // Developer table controls are disabled in production UI.
    const isDevMode = false;
    const { value: columnWidths, setValue: setColumnWidths } = useBackendPreference<number[]>('tableWidths_AdminSettings', [60, 300, 150, 250, 100, 120, 120]);
    const resizingRef = useRef<{ index: number; startX: number; startWidth: number } | null>(null);

    const onMouseDown = (e: React.MouseEvent, index: number) => {
        if (!isDevMode) return;
        resizingRef.current = {
            index,
            startX: e.pageX,
            startWidth: columnWidths[index]
        };
        document.body.style.cursor = 'col-resize';
        document.addEventListener('mousemove', onMouseMove);
        document.addEventListener('mouseup', onMouseUp);
    };

    const onMouseMove = (e: MouseEvent) => {
        if (!resizingRef.current) return;
        const { index, startX, startWidth } = resizingRef.current;
        const newWidth = Math.max(50, startWidth + (e.pageX - startX));
        setColumnWidths(prev => {
            const next = [...prev];
            next[index] = newWidth;
            return next;
        });
    };

    const onMouseUp = () => {
        resizingRef.current = null;
        document.body.style.cursor = 'default';
        document.removeEventListener('mousemove', onMouseMove);
        document.removeEventListener('mouseup', onMouseUp);
    };

    const filteredLogs = useMemo(() => {
        const searchTerm = logFilter.searchTerm.toLowerCase();
        return state.auditLogs.filter(log => {
            const matchesModule = logFilter.module === 'all' || log.module === logFilter.module;
            const matchesSeverity = logFilter.severity === 'all' || log.severity === logFilter.severity;
            const matchesSearch =
                log.details.toLowerCase().includes(searchTerm) ||
                log.userName.toLowerCase().includes(searchTerm) ||
                log.action.toLowerCase().includes(searchTerm);
            return matchesModule && matchesSeverity && matchesSearch;
        });
    }, [logFilter.module, logFilter.searchTerm, logFilter.severity, state.auditLogs]);

    const usersSlice = useMemo(
        () => admins.slice((usersPage - 1) * TABLE_PER_PAGE, usersPage * TABLE_PER_PAGE),
        [admins, usersPage]
    );

    const filteredLogsSlice = useMemo(
        () => filteredLogs.slice((logsPage - 1) * TABLE_PER_PAGE, logsPage * TABLE_PER_PAGE),
        [filteredLogs, logsPage]
    );

    const accessSlice = useMemo(
        () => accessRequests.slice((accessPage - 1) * TABLE_PER_PAGE, accessPage * TABLE_PER_PAGE),
        [accessPage, accessRequests]
    );

    const invitesSlice = useMemo(
        () => userInvites.slice((invitePage - 1) * TABLE_PER_PAGE, invitePage * TABLE_PER_PAGE),
        [invitePage, userInvites]
    );

    const auditModules = useMemo(
        () => Array.from(new Set(state.auditLogs.map((log) => log.module))),
        [state.auditLogs]
    );

    const getLinkedStaffMember = (admin: AdminUser) => staff.find(member =>
        member.id === admin.staffId ||
        member.id === admin.id ||
        member.name.trim().toLowerCase() === admin.name.trim().toLowerCase()
    );

    const getAdminAvatar = (admin: AdminUser) => admin.avatar || getLinkedStaffMember(admin)?.avatar || '';

    const triggerAvatarUpload = (admin: AdminUser) => {
        setAvatarUploadUser(admin);
        avatarInputRef.current?.click();
    };

    const onAdminAvatarSelected = async (file?: File) => {
        if (!file || !avatarUploadUser) return;

        try {
            const avatarDataUrl = await readFileAsDataUrl(file);
            const linkedStaff = getLinkedStaffMember(avatarUploadUser);
            let nextAvatar = avatarDataUrl;

            if (linkedStaff) {
                const savedStaff = await updateStaffAvatar(linkedStaff.id, {
                    avatar: avatarDataUrl,
                    mimeType: file.type || 'application/octet-stream'
                });
                nextAvatar = savedStaff.avatar || avatarDataUrl;
                skipNextBackendStateSync();
                dispatch({ type: 'UPDATE_STAFF', payload: savedStaff });
            }

            const savedUser = await updateUser(avatarUploadUser.id, {
                ...avatarUploadUser,
                avatar: nextAvatar,
            } as unknown as Record<string, unknown>);
            dispatch({ type: 'UPDATE_ADMIN', payload: savedUser });
            addToast('User photo updated', 'success');
        } catch (error) {
            addToast(error instanceof Error ? error.message : 'Unable to update user photo.', 'error');
        } finally {
            setAvatarUploadUser(null);
            if (avatarInputRef.current) {
                avatarInputRef.current.value = '';
            }
        }
    };

    const copySecret = async (label: string, value?: string) => {
        if (!value?.trim()) {
            addToast(`No ${label.toLowerCase()} is stored for this user yet.`, 'error');
            return;
        }
        try {
            await navigator.clipboard.writeText(value);
            addToast(`${label} copied.`, 'success');
        } catch {
            addToast(`Unable to copy ${label.toLowerCase()}.`, 'error');
        }
    };

    return (
        <DashboardPageWrapper className="h-full flex flex-col pb-24">
                <input
                    ref={avatarInputRef}
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={e => void onAdminAvatarSelected(e.target.files?.[0])}
                />
                <section className="rounded-xl border border-slate-200/70 bg-white p-4 shadow-sm">
                    <div className="space-y-4">
                        {tabSections.map(section => (
                            <div key={section.title} className="space-y-2">
                                <p className="text-[11px] font-black uppercase tracking-[0.2em] text-slate-500">
                                    {section.title}
                                </p>
                                <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-4">
                                    {section.items.map(t => (
                                        <button
                                            key={t.key}
                                            onClick={() => handleTabChange(t.key)}
                                            className={`rounded-2xl border p-4 text-left transition-all ${activeTab === t.key ? 'border-emerald-300 bg-white shadow-[0_8px_18px_rgba(16,185,129,0.16)]' : 'border-slate-200/70 bg-white/70 hover:bg-white hover:border-emerald-200'}`}
                                        >
                                            <div className="flex items-start gap-3">
                                                <div className={`mt-0.5 flex h-11 w-11 items-center justify-center rounded-xl ${activeTab === t.key ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-100 text-slate-600'}`}>
                                                    <span className="material-icons-outlined text-[22px]">{t.icon}</span>
                                                </div>
                                                <div className="min-w-0">
                                                    <p className={`text-[1rem] font-bold ${activeTab === t.key ? 'text-emerald-800' : 'text-slate-900'}`}>{t.label}</p>
                                                    <p className={`mt-0.5 text-sm leading-snug ${activeTab === t.key ? 'text-emerald-700/80' : 'text-slate-500'}`}>{t.description}</p>
                                                </div>
                                            </div>
                                        </button>
                                    ))}
                                </div>
                            </div>
                        ))}
                    </div>
                </section>

                {/* Tab Content */}
                {activeTab === 'users' && (
                    <div className="bg-surface-light rounded-xl shadow-sm border border-border-light flex flex-col p-4 gap-4 mt-6">
                        <div className="h-[64px] px-5 border-b border-border-light flex items-center justify-between gap-4 bg-white/50 backdrop-blur-sm">
                            <h3 className="font-bold text-text-main text-lg flex items-center gap-2">
                                <span className="material-icons-outlined text-primary">group</span>
                                User Management
                            </h3>
                            <div className="flex gap-3">
                                <button
                                    onClick={openAddAdmin}
                                    disabled={!canCreateUserAccounts || seatUsage.isFull}
                                    aria-label={seatUsage.isFull ? 'Seat Full' : 'Add User'}
                                    className={`h-10 w-10 rounded-xl inline-flex items-center justify-center shadow-lg transition-all ${!canCreateUserAccounts || seatUsage.isFull ? 'bg-gray-300 text-gray-700 cursor-not-allowed shadow-none' : 'bg-primary text-white hover:bg-primary-dark shadow-primary/20 hover:scale-[1.02]'}`}
                                    title={!canCreateUserAccounts ? 'Only Super Admin/Admin can create users' : seatUsage.isFull ? `Seat limit reached (${seatUsage.activeUsers}/${seatUsage.seatCount})` : 'Add User'}
                                >
                                    <span className="material-icons-outlined text-lg">person_add</span>
                                </button>
                            </div>
                        </div>
                        {(!canCreateUserAccounts || seatUsage.isFull) && (
                            <div className={`mx-5 mt-4 rounded-xl border p-3 ${seatUsage.isFull ? 'border-amber-200 bg-amber-50' : 'border-slate-200 bg-slate-50'}`}>
                                <p className={`text-xs font-black uppercase tracking-wider ${seatUsage.isFull ? 'text-amber-700' : 'text-slate-700'}`}>
                                    {seatUsage.isFull ? 'Seat Capacity Block' : 'Creation Restricted'}
                                </p>
                                <p className={`text-sm mt-1 ${seatUsage.isFull ? 'text-amber-700' : 'text-slate-600'}`}>
                                    {seatUsage.isFull
                                        ? `Active users are at plan limit (${seatUsage.activeUsers}/${seatUsage.seatCount}). Upgrade seats to continue admission.`
                                        : 'Only Super Admin and Admin roles can create new user accounts.'}
                                </p>
                            </div>
                        )}
                        <div className="bg-white rounded-xl border border-border-light overflow-hidden flex flex-col">
                            <div className="overflow-x-auto h-[698px] no-scrollbar">
                                <table className="w-full text-left text-sm table-fixed min-w-[1000px]">
                                    <thead className="bg-gray-50 text-text-muted uppercase text-[10px] font-bold tracking-widest h-[48px] sticky top-0 z-20">
                                        <tr>
                                            {[
                                                { label: 'S.No.', align: 'left' },
                                                { label: 'User', align: 'left' },
                                                { label: 'Role', align: 'left' },
                                                { label: 'Permissions', align: 'left' },
                                                { label: 'Status', align: 'center' },
                                                { label: 'Joined', align: 'left' },
                                                { label: 'Actions', align: 'right' }
                                            ].map((col, i) => (
                                                <th
                                                    key={i}
                                                    style={{ width: columnWidths[i] }}
                                                    className={`px-5 py-3 text-${col.align} relative group/th select-none ${isDevMode ? 'cursor-col-resize hover:bg-amber-50' : ''}`}
                                                    onMouseDown={(e) => onMouseDown(e, i)}
                                                >
                                                    {col.label}
                                                    {isDevMode && (
                                                        <>
                                                            <div className="absolute top-1 left-1/2 -translate-x-1/2 bg-amber-600 text-white text-[9px] px-1 rounded font-mono font-black z-50 shadow-sm pointer-events-none">
                                                                {columnWidths[i]}px
                                                            </div>
                                                            <div className="absolute right-0 top-0 h-full w-1.5 bg-amber-400 opacity-20 group-hover/th:opacity-100 transition-opacity" />
                                                        </>
                                                    )}
                                                </th>
                                            ))}
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-border-light">
                                        {usersSlice.map((a, idx) => (
                                            <tr key={a.id} className="h-[64px] hover:bg-gray-50 transition-colors">
                                                <td style={{ width: columnWidths[0] }} className="px-5 py-3 text-text-muted font-medium truncate max-w-0">{(usersPage - 1) * TABLE_PER_PAGE + idx + 1}</td>
                                                <td style={{ width: columnWidths[1] }} className="px-5 py-3 truncate max-w-0">
                                                    <div className="flex items-center gap-3">
                                                        <div className="h-9 w-9 rounded-full bg-primary-light text-primary flex items-center justify-center text-xs font-bold shrink-0 overflow-hidden">
                                                            {getAdminAvatar(a) ? (
                                                                <img src={getAdminAvatar(a)} alt={a.name} className="h-full w-full object-cover" />
                                                            ) : (
                                                                a.name.split(' ').map(n => n[0]).join('').slice(0, 2)
                                                            )}
                                                        </div>
                                                        <div className="min-w-0">
                                                            <p className="font-medium text-text-main truncate">{a.name}</p>
                                                            <p className="text-xs text-text-muted truncate">{a.email}</p>
                                                            <p className="text-[11px] text-slate-400 truncate">{a.username || a.email}</p>
                                                        </div>
                                                    </div>
                                                </td>
                                                <td style={{ width: columnWidths[2] }} className="px-5 py-3 truncate max-w-0"><span className={`inline-flex px-2.5 py-0.5 rounded-full text-xs font-medium ${roleColors[a.role] || 'bg-gray-100 text-gray-600'} truncate`}>{getRoleDisplayLabel(a.role)}</span></td>
                                                <td style={{ width: columnWidths[3] }} className="px-5 py-3 truncate max-w-0">
                                                    <div className="flex flex-wrap gap-1 max-h-12 overflow-hidden">
                                                        {a.role === 'Super Admin' && <span className="px-2 py-0.5 bg-gray-100 text-gray-700 text-[10px] font-medium rounded border border-gray-200 truncate max-w-full">Full System Access</span>}
                                                        {a.role === 'Consultancy' && <><span className="px-2 py-0.5 bg-teal-50 text-teal-700 text-[10px] font-medium rounded border border-teal-100 truncate max-w-full">Patients</span><span className="px-2 py-0.5 bg-blue-50 text-blue-700 text-[10px] font-medium rounded border border-blue-100 truncate max-w-full">Clinical Orders</span></>}
                                                        {a.role === 'Nursing' && <><span className="px-2 py-0.5 bg-pink-50 text-pink-700 text-[10px] font-medium rounded border border-pink-100 truncate max-w-full">Patient Care</span><span className="px-2 py-0.5 bg-amber-50 text-amber-700 text-[10px] font-medium rounded border border-amber-100 truncate max-w-full">Beds</span></>}
                                                        {a.role === 'Pharmacy' && <span className="px-2 py-0.5 bg-emerald-50 text-emerald-700 text-[10px] font-medium rounded border border-emerald-100 truncate max-w-full">Pharmacy</span>}
                                                        {a.role === 'Lab' && <span className="px-2 py-0.5 bg-cyan-50 text-cyan-700 text-[10px] font-medium rounded border border-cyan-100 truncate max-w-full">Labs & Diagnostics</span>}
                                                        {a.role === 'Chief Medical Officer' && <span className="px-2 py-0.5 bg-red-50 text-red-700 text-[10px] font-medium rounded border border-red-100 truncate max-w-full">Clinical Oversight</span>}
                                                        {a.role === 'Admin' && <><span className="px-2 py-0.5 bg-blue-50 text-blue-700 text-[10px] font-medium rounded border border-blue-100 truncate max-w-full">All Modules</span><span className="px-2 py-0.5 bg-purple-50 text-purple-700 text-[10px] font-medium rounded border border-purple-100 truncate max-w-full">Settings</span></>}
{(a.role === 'IT Manager' || a.role === 'HR Manager') && <span className="px-2 py-0.5 bg-indigo-50 text-indigo-700 text-[10px] font-medium rounded border border-indigo-100 truncate max-w-full">Dept Management</span>}
                                                        {(a.role === 'Senior Consultant' || a.role === 'Doctor' || a.role === 'Senior Doctor') && <><span className="px-2 py-0.5 bg-teal-50 text-teal-700 text-[10px] font-medium rounded border border-teal-100 truncate max-w-full">Patients</span><span className="px-2 py-0.5 bg-blue-50 text-blue-700 text-[10px] font-medium rounded border border-blue-100 truncate max-w-full">Clinical</span></>}
                                                        {a.role === 'Junior Doctor' && <span className="px-2 py-0.5 bg-sky-50 text-sky-700 text-[10px] font-medium rounded border border-sky-100 truncate max-w-full">Clinical Asst</span>}
                                                        {a.role === 'Head Nurse' && <><span className="px-2 py-0.5 bg-rose-50 text-rose-700 text-[10px] font-medium rounded border border-rose-100 truncate max-w-full">Ward Mgmt</span><span className="px-2 py-0.5 bg-orange-50 text-orange-700 text-[10px] font-medium rounded border border-orange-100 truncate max-w-full">Beds</span></>}
                                                        {a.role === 'Nurse' && <><span className="px-2 py-0.5 bg-pink-50 text-pink-700 text-[10px] font-medium rounded border border-pink-100 truncate max-w-full">Patients</span><span className="px-2 py-0.5 bg-amber-50 text-amber-700 text-[10px] font-medium rounded border border-amber-100 truncate max-w-full">Beds</span></>}
                                                        {a.role === 'Pharmacist' && <span className="px-2 py-0.5 bg-emerald-50 text-emerald-700 text-[10px] font-medium rounded border border-emerald-100 truncate max-w-full">Pharmacy</span>}
                                                        {a.role === 'Lab Technician' && <span className="px-2 py-0.5 bg-cyan-50 text-cyan-700 text-[10px] font-medium rounded border border-cyan-100 truncate max-w-full">Labs & Diagnostics</span>}
                                                            {(a.role === 'Front Desk' || a.role === 'Receptionist') && <><span className="px-2 py-0.5 bg-amber-50 text-amber-700 text-[10px] font-medium rounded border border-amber-100 truncate max-w-full">Reception</span><span className="px-2 py-0.5 bg-green-50 text-green-700 text-[10px] font-medium rounded border border-green-100 truncate max-w-full">Billing</span></>}
                                                        {a.role === 'Biomedical Engineer' && <span className="px-2 py-0.5 bg-lime-50 text-lime-700 text-[10px] font-medium rounded border border-lime-100 truncate max-w-full">Equipment</span>}
                                                        {a.moduleRights && Object.keys(a.moduleRights).length > 0 && (
                                                            <span className="px-2 py-0.5 bg-gray-800 text-white text-[10px] font-bold rounded border border-gray-900 shadow-sm truncate max-w-full flex items-center gap-1">
                                                                <span className="material-icons-outlined text-[10px]">key</span> Custom Overrides
                                                            </span>
                                                        )}
                                                    </div>
                                                </td>
                                                <td style={{ width: columnWidths[4] }} className="px-5 py-3 text-center truncate max-w-0"><span className={`inline-flex px-2.5 py-0.5 rounded-full text-xs font-medium ${a.status === 'active' ? 'bg-green-100 text-green-700' : 'bg-gray-100 text-gray-500'} truncate`}>{a.status === 'active' ? 'Active' : 'Inactive'}</span></td>
                                                <td style={{ width: columnWidths[5] }} className="px-5 py-3 text-text-muted truncate max-w-0">{a.joinDate}</td>
                                                <td style={{ width: columnWidths[6] }} className="px-5 py-3 text-right overflow-visible">
                                                    <div className="relative inline-block">
                                                        <button
                                                            onClick={(e) => {
                                                                e.stopPropagation();
                                                                if (rowMenuOpen === a.id) {
                                                                    setRowMenuOpen(null);
                                                                    setRowMenuPosition(null);
                                                                    return;
                                                                }
                                                                const rect = e.currentTarget.getBoundingClientRect();
                                                                setRowMenuPosition({
                                                                    top: Math.min(window.innerHeight - 220, rect.bottom + 6),
                                                                    left: Math.max(12, rect.right - 198),
                                                                });
                                                                setRowMenuOpen(a.id);
                                                            }}
                                                            className={`p-1.5 rounded-lg transition-all ${rowMenuOpen === a.id ? 'bg-primary text-white scale-110 shadow-md' : 'text-gray-400 hover:text-gray-700 hover:bg-gray-100'}`}
                                                        >
                                                            <span className="material-icons-outlined text-[20px]">more_vert</span>
                                                        </button>
                                                        
                                                        {rowMenuOpen === a.id && (
                                                            <>
                                                                <div
                                                                    className="fixed inset-0 z-[1200]"
                                                                    onClick={() => {
                                                                        setRowMenuOpen(null);
                                                                        setRowMenuPosition(null);
                                                                    }}
                                                                />
                                                                <div
                                                                    className="fixed z-[1210] bg-white rounded-lg shadow-xl border border-border-light py-1 min-w-[190px]"
                                                                    style={{ top: rowMenuPosition?.top ?? 0, left: rowMenuPosition?.left ?? 12 }}
                                                                >
                                                                    {(isSuperAdmin || currentUser?.role === 'Admin') && (
                                                                        <>
                                                                            <button onClick={() => { openEditAdmin(a); setRowMenuOpen(null); setRowMenuPosition(null); }} className="w-full flex items-center gap-2.5 px-4 py-2 text-[13px] text-gray-700 hover:bg-gray-50 transition-colors">
                                                                                <span className="material-icons-outlined text-[16px] text-blue-500">edit</span>Edit Profile
                                                                            </button>
                                                                            {canViewCurrentPasswords && (
                                                                                <button onClick={() => { void copySecret('Current password', a.password); setRowMenuOpen(null); setRowMenuPosition(null); }} className="w-full flex items-center gap-2.5 px-4 py-2 text-[13px] text-gray-700 hover:bg-gray-50 transition-colors">
                                                                                    <span className="material-icons-outlined text-[16px] text-violet-500">content_copy</span>Copy Current Password
                                                                                </button>
                                                                            )}
                                                                            <button onClick={() => { triggerAvatarUpload(a); setRowMenuOpen(null); setRowMenuPosition(null); }} className="w-full flex items-center gap-2.5 px-4 py-2 text-[13px] text-gray-700 hover:bg-gray-50 transition-colors">
                                                                                <span className="material-icons-outlined text-[16px] text-emerald-500">upload</span>Update Photo
                                                                            </button>
                                                                        </>
                                                                    )}
                                                                    {((isSuperAdmin && a.id !== currentUser?.id) || (currentUser?.role === 'Admin' && a.role !== 'Super Admin' && a.id !== currentUser?.id)) && (
                                                                        <>
                                                                            <button onClick={() => { openResetPassword(a); setRowMenuOpen(null); setRowMenuPosition(null); }} className="w-full flex items-center gap-2.5 px-4 py-2 text-[13px] text-gray-700 hover:bg-gray-50 transition-colors">
                                                                                <span className="material-icons-outlined text-[16px] text-emerald-500">key</span>Reset Password
                                                                            </button>
                                                                            {isSuperAdmin && (
                                                                                <button onClick={() => { setEditingPermissionsUser(a); setPermissionsForm(a.moduleRights || {}); setRowMenuOpen(null); setRowMenuPosition(null); }} className="w-full flex items-center gap-2.5 px-4 py-2 text-[13px] text-text-main font-bold hover:bg-gray-50 transition-colors">
                                                                                    <span className="material-icons-outlined text-[16px] text-amber-500">vpn_key</span>Custom Permissions
                                                                                </button>
                                                                            )}
                                                                            <div className="border-t border-gray-100 my-1" />
                                                                            <button onClick={() => { setDeleteAdminTarget(a); setRowMenuOpen(null); setRowMenuPosition(null); }} className="w-full flex items-center gap-2.5 px-4 py-2 text-[13px] text-red-600 hover:bg-red-50 transition-colors">
                                                                                <span className="material-icons-outlined text-[16px]">person_remove</span>Delete User
                                                                            </button>
                                                                        </>
                                                                    )}
                                                                    {(!isSuperAdmin && currentUser?.role !== 'Admin') && (
                                                                        <p className="px-4 py-2 text-[12px] text-gray-400 italic">No actions available</p>
                                                                    )}
                                                                </div>
                                                            </>
                                                        )}
                                                    </div>
                                                </td>
                                            </tr>
                                        ))}
                                        {usersSlice.length > 0 && usersSlice.length <= 9 && <tr className="flex-1 border-0 border-transparent"></tr>}
                                        {usersSlice.length === 0 && !isBootstrapping && (
                                            <tr>
                                                <td colSpan={7} className="p-8 text-center sticky left-0">
                                                    <div className="inline-block">
                                                        <span className="material-icons-outlined text-4xl text-gray-300 mb-2">group_off</span>
                                                        <h3 className="font-semibold text-text-main">No Admins</h3>
                                                        <p className="text-sm text-text-muted">No admin users found.</p>
                                                    </div>
                                                </td>
                                            </tr>
                                        )}
                                        {usersSlice.length === 0 && isBootstrapping && (
                                            <tr>
                                                <td colSpan={7} className="p-8 text-center sticky left-0">
                                                    <div className="inline-block">
                                                        <span className="material-icons-outlined text-4xl text-gray-300 mb-2">sync</span>
                                                        <h3 className="font-semibold text-text-main">Loading Users</h3>
                                                        <p className="text-sm text-text-muted">Refreshing tenant users from backend state.</p>
                                                    </div>
                                                </td>
                                            </tr>
                                        )}
                                    </tbody>
                                </table>
                            </div>
                            <Pagination page={usersPage} total={admins.length} perPage={TABLE_PER_PAGE} onChange={setUsersPage} />
                        </div>
                    </div>
                )}

                {activeTab === 'access' && (
                    <div className="space-y-4">
                        <div className="bg-surface-light rounded-xl shadow-sm border border-border-light p-6 space-y-4">
                            <h3 className="font-bold text-text-main">Create Access Request</h3>
                            <FormRow cols={2}>
                                <FormField label="Target User">
                                    <FormSelect
                                        value={accessRequestForm.targetAdminId}
                                        onChange={e => setAccessRequestForm(f => ({ ...f, targetAdminId: e.target.value }))}
                                        options={[
                                            { value: '', label: 'Select user' },
                                            ...admins.filter(a => a.status !== 'archived').map(a => ({ value: a.id, label: `${a.name} (${getRoleDisplayLabel(a.role)})` }))
                                        ]}
                                    />
                                </FormField>
                                <FormField label="Module">
                                    <FormSelect
                                        value={accessRequestForm.module}
                                        onChange={e => setAccessRequestForm(f => ({ ...f, module: e.target.value as keyof ModulePermissions }))}
                                        options={PERMISSION_MODULES.map(m => ({ value: m.key, label: m.label }))}
                                    />
                                </FormField>
                            </FormRow>
                            <FormRow cols={2}>
                                <FormField label="Requested Level">
                                    <FormSelect
                                        value={accessRequestForm.requestedLevel}
                                        onChange={e => setAccessRequestForm(f => ({ ...f, requestedLevel: e.target.value as PermissionLevel }))}
                                        options={[
                                            { value: 'none', label: 'None' },
                                            { value: 'view', label: 'View' },
                                            { value: 'order', label: 'Order' },
                                            { value: 'edit', label: 'Edit' },
                                            { value: 'full', label: 'Full' },
                                        ]}
                                    />
                                </FormField>
                                <FormField label="Reason">
                                    <FormInput value={accessRequestForm.reason} onChange={e => setAccessRequestForm(f => ({ ...f, reason: e.target.value }))} placeholder="Why is this access needed?" />
                                </FormField>
                            </FormRow>
                            <div className="flex justify-end">
                                <button onClick={submitAccessRequest} className="bg-primary text-white font-semibold py-2.5 px-5 rounded-lg text-sm hover:bg-primary-dark">
                                    Submit Request
                                </button>
                            </div>
                        </div>

                        <div className="bg-surface-light rounded-[24px] shadow-sm border border-border-light overflow-hidden flex flex-col">
                            <div className="h-[64px] px-5 border-b border-border-light flex items-center justify-between gap-4 bg-white/50 backdrop-blur-sm">
                                <h3 className="font-bold text-text-main text-lg flex items-center gap-2">
                                    <span className="material-icons-outlined text-primary">fact_check</span>
                                    Access Request Queue
                                </h3>
                                <span className="text-xs font-bold text-text-muted bg-gray-100 px-3 py-1 rounded-full">{accessRequests.length} REQUESTS</span>
                            </div>
                            <div className="bg-white overflow-hidden flex flex-col">
                                <div className="overflow-x-auto h-[500px] no-scrollbar">
                                    <table className="w-full text-left text-sm min-w-[980px]">
                                        <thead className="bg-gray-50 text-text-muted uppercase text-[10px] font-bold tracking-widest h-[48px] sticky top-0 z-20">
                                        <tr>
                                            <th className="px-4 py-3">Request ID</th>
                                            <th className="px-4 py-3">Requested By</th>
                                            <th className="px-4 py-3">Module</th>
                                            <th className="px-4 py-3">Level</th>
                                            <th className="px-4 py-3">Reason</th>
                                            <th className="px-4 py-3">Status</th>
                                            <th className="px-4 py-3 text-right">Actions</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-border-light">
                                        {accessSlice.map(req => (
                                            <tr key={req.id} className="hover:bg-gray-50">
                                                <td className="px-4 py-3 font-mono text-xs">{req.id}</td>
                                                <td className="px-4 py-3">
                                                    <p className="font-semibold text-text-main">{req.requestedByName}</p>
                                                    <p className="text-xs text-text-muted">For: {req.targetUserName}</p>
                                                </td>
                                                <td className="px-4 py-3 capitalize">{String(req.module)}</td>
                                                <td className="px-4 py-3 uppercase text-xs font-bold">{req.requestedLevel}</td>
                                                <td className="px-4 py-3 max-w-[240px] truncate" title={req.reason}>{req.reason}</td>
                                                <td className="px-4 py-3">
                                                    <span className={`px-2 py-1 rounded-full text-[10px] font-bold uppercase ${req.status === 'pending' ? 'bg-amber-100 text-amber-700' : req.status === 'approved' ? 'bg-green-100 text-green-700' : 'bg-red-100 text-red-700'}`}>{req.status}</span>
                                                </td>
                                                <td className="px-4 py-3 text-right">
                                                    {req.status === 'pending' ? (
                                                        <div className="flex items-center justify-end gap-2">
                                                            <FormInput value={accessReviewComment} onChange={e => setAccessReviewComment(e.target.value)} placeholder="Comment" className="w-36" />
                                                            <button onClick={() => reviewAccessRequest(req, 'approved')} className="px-3 py-1.5 text-xs rounded bg-primary text-white hover:bg-primary-dark">Approve</button>
                                                            <button onClick={() => reviewAccessRequest(req, 'rejected')} className="px-3 py-1.5 text-xs rounded bg-red-600 text-white hover:bg-red-700">Reject</button>
                                                        </div>
                                                    ) : (
                                                        <span className="text-xs text-text-muted">{req.reviewedByName || '-'} </span>
                                                    )}
                                                </td>
                                            </tr>
                                        ))}
                                        {accessSlice.length === 0 && (
                                            <tr><td colSpan={7} className="px-4 py-12 text-center text-text-muted">No access requests found.</td></tr>
                                        )}
                                    </tbody>
                                </table>
                            </div>
                            <Pagination page={accessPage} total={accessRequests.length} perPage={TABLE_PER_PAGE} onChange={setAccessPage} />
                        </div>
                    </div>
                </div>
                )}

                {activeTab === 'lifecycle' && (
                    <div className="space-y-4">
                        <div className="bg-surface-light rounded-xl shadow-sm border border-border-light p-6 space-y-4">
                            <h3 className="font-bold text-text-main">Invite New User</h3>
                            <FormRow cols={2}>
                                <FormField label="Full Name">
                                    <FormInput value={inviteForm.name} onChange={e => setInviteForm(f => ({ ...f, name: e.target.value }))} />
                                </FormField>
                                <FormField label="Email">
                                    <FormInput value={inviteForm.email} onChange={e => setInviteForm(f => ({ ...f, email: e.target.value }))} />
                                </FormField>
                            </FormRow>
                            <FormRow cols={3}>
                                <FormField label="Role">
                                    <FormSelect value={inviteForm.role} onChange={e => setInviteForm(f => ({ ...f, role: e.target.value as AdminUser['role'] }))} options={CORE_PERMISSION_ROLES.map(r => ({ value: r, label: getRoleDisplayLabel(r) }))} />
                                </FormField>
                                <FormField label="Department">
                                    <FormInput value={inviteForm.department} onChange={e => setInviteForm(f => ({ ...f, department: e.target.value }))} />
                                </FormField>
                                <FormField label="Invite Expiry (days)">
                                    <FormInput type="number" value={String(inviteForm.expiresInDays)} onChange={e => setInviteForm(f => ({ ...f, expiresInDays: Math.max(1, Number(e.target.value) || 7) }))} />
                                </FormField>
                            </FormRow>
                            <div className="flex justify-end">
                                <button onClick={submitUserInvite} className="bg-primary text-white font-semibold py-2.5 px-5 rounded-lg text-sm hover:bg-primary-dark">
                                    Send Invite
                                </button>
                            </div>
                        </div>

                        <div className="bg-surface-light rounded-[24px] shadow-sm border border-border-light overflow-hidden flex flex-col">
                            <div className="h-[64px] px-5 border-b border-border-light flex items-center justify-between gap-4 bg-white/50 backdrop-blur-sm">
                                <h3 className="font-bold text-text-main text-lg flex items-center gap-2">
                                    <span className="material-icons-outlined text-primary">mail</span>
                                    Invite Overview
                                </h3>
                                <span className="text-xs font-bold text-text-muted bg-gray-100 px-3 py-1 rounded-full">{userInvites.length} INVITES</span>
                            </div>
                            <div className="bg-white overflow-hidden flex flex-col">
                                <div className="overflow-x-auto h-[400px] no-scrollbar">
                                    <table className="w-full text-left text-sm min-w-[980px]">
                                        <thead className="bg-gray-50 text-text-muted uppercase text-[10px] font-bold tracking-widest h-[48px] sticky top-0 z-20">
                                        <tr>
                                            <th className="px-4 py-3">Invite</th>
                                            <th className="px-4 py-3">Role</th>
                                            <th className="px-4 py-3">Invited By</th>
                                            <th className="px-4 py-3">Expires</th>
                                            <th className="px-4 py-3">Status</th>
                                            <th className="px-4 py-3 text-right">Actions</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-border-light">
                                        {invitesSlice.map(inv => (
                                            <tr key={inv.id} className="hover:bg-gray-50">
                                                <td className="px-4 py-3">
                                                    <p className="font-semibold text-text-main">{inv.name}</p>
                                                    <p className="text-xs text-text-muted">{inv.email}</p>
                                                </td>
                                                <td className="px-4 py-3">{inv.role}</td>
                                                <td className="px-4 py-3">{inv.invitedByName}</td>
                                                <td className="px-4 py-3 text-xs">{new Date(inv.expiresAt).toLocaleDateString()}</td>
                                                <td className="px-4 py-3"><span className={`px-2 py-1 rounded-full text-[10px] font-bold uppercase ${inv.status === 'pending' ? 'bg-amber-100 text-amber-700' : inv.status === 'accepted' ? 'bg-green-100 text-green-700' : 'bg-gray-100 text-gray-600'}`}>{inv.status}</span></td>
                                                <td className="px-4 py-3 text-right">
                                                    {inv.status === 'pending' ? (
                                                        <div className="flex items-center justify-end gap-2">
                                                            <button onClick={() => acceptInvite(inv)} className="px-3 py-1.5 text-xs rounded bg-primary text-white hover:bg-primary-dark">Mark Accepted</button>
                                                            <button onClick={() => cancelInvite(inv)} className="px-3 py-1.5 text-xs rounded bg-red-600 text-white hover:bg-red-700">Cancel</button>
                                                        </div>
                                                    ) : <span className="text-xs text-text-muted">Closed</span>}
                                                </td>
                                            </tr>
                                        ))}
                                        {invitesSlice.length === 0 && (
                                            <tr><td colSpan={6} className="px-4 py-12 text-center text-text-muted">No invites created yet.</td></tr>
                                        )}
                                    </tbody>
                                </table>
                            </div>
                            <Pagination page={invitePage} total={userInvites.length} perPage={TABLE_PER_PAGE} onChange={setInvitePage} />
                        </div>
                    </div>

                    <div className="bg-white rounded-xl shadow-sm border border-border-light p-5">
                            <h3 className="font-bold text-text-main mb-3">Activation & Deactivation</h3>
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                                {admins.filter(a => a.status !== 'archived').slice(0, 12).map(admin => (
                                    <div key={admin.id} className="border border-border-light rounded-lg p-3 flex items-center justify-between">
                                        <div>
                                            <p className="font-semibold text-sm text-text-main">{admin.name}</p>
                                            <p className="text-xs text-text-muted">{admin.role} • {admin.email}</p>
                                        </div>
                                        <button onClick={() => toggleAdminActive(admin)} className={`px-3 py-1.5 text-xs rounded-lg font-semibold ${admin.status === 'active' ? 'bg-amber-100 text-amber-700 hover:bg-amber-200' : 'bg-green-100 text-green-700 hover:bg-green-200'}`}>
                                            {admin.status === 'active' ? 'Deactivate' : 'Activate'}
                                        </button>
                                    </div>
                                ))}
                            </div>
                        </div>
                    </div>
                )}

                {activeTab === 'roles' && (
                    <div className="space-y-4">
                        <div className="flex justify-between items-center">
                            <h3 className="font-bold text-text-main text-lg flex items-center gap-2">
                                <span className="material-icons-outlined text-primary">security</span>
                                Global Role Permissions
                            </h3>
                            <button 
                                onClick={() => {
                                    if (!isSuperAdmin) {
                                        addToast('Only Super Admin can modify global role templates', 'error');
                                        return;
                                    }
                                    if (confirm('Reset all roles to factory defaults? This will overwrite your custom changes.')) {
                                        void (async () => {
                                            try {
                                                for (const role of uniquePermissionProfiles) {
                                                    await updateGlobalPermissions(role as AdminUser['role'], DEFAULT_ROLE_PERMISSIONS[role as AdminUser['role']] as unknown as Record<string, unknown>);
                                                    skipNextBackendStateSync();
                                                    dispatch({ type: 'UPDATE_GLOBAL_PERMISSIONS', payload: { role: role as AdminUser['role'], permissions: DEFAULT_ROLE_PERMISSIONS[role as AdminUser['role']] } });
                                                }
                                            } catch (error) {
                                                addToast(error instanceof Error ? error.message : 'Unable to reset role permissions.', 'error');
                                            }
                                        })();
                                    }
                                }} 
                                className={`text-xs font-bold ${isSuperAdmin ? 'text-primary hover:underline' : 'text-gray-400 cursor-not-allowed'}`}
                            >
                                Reset All to Default
                            </button>
                        </div>
                        <p className="text-xs text-text-muted mb-4">Customize the base access level for each role globally. Individual user overrides still apply.</p>
                        
                        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                            {CORE_PERMISSION_ROLES.map(role => {
                                const permissionProfile = resolvePermissionProfile(role);
                                const perms = state.globalPermissions?.[permissionProfile] || DEFAULT_ROLE_PERMISSIONS[permissionProfile];
                                const isModified = state.globalPermissions?.[permissionProfile] && JSON.stringify(state.globalPermissions[permissionProfile]) !== JSON.stringify(DEFAULT_ROLE_PERMISSIONS[permissionProfile]);
                                
                                return (
                                    <div key={role} className={`bg-white rounded-2xl p-5 border transition-all hover:shadow-lg ${isModified ? 'border-amber-200' : 'border-border-light'}`}>
                                        <div className="flex items-center justify-between mb-4">
                                            <div className="flex items-center gap-3">
                                                <div className={`w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold ${roleColors[role] || 'bg-gray-100 text-gray-600'}`}>
                                                    {role[0]}
                                                </div>
                                                <div>
                                                    <h4 className="font-bold text-text-main text-sm">{getRoleDisplayLabel(role)}</h4>
                                                    {isModified && <span className="text-[10px] font-bold text-amber-600">MODIFIED</span>}
                                                </div>
                                            </div>
                                                <button
                                                    onClick={() => {
                                                        if (!isSuperAdmin) {
                                                            addToast('Only Super Admin can edit global role templates', 'error');
                                                            return;
                                                        }
                                                    setEditingRole(role as AdminUser['role']);
                                                    setRolePermissionsForm(perms);
                                                }}
                                                className={`w-8 h-8 rounded-lg transition-colors flex items-center justify-center border border-border-light ${isSuperAdmin ? 'bg-gray-50 hover:bg-primary-light text-text-muted hover:text-primary' : 'bg-gray-100 text-gray-400 cursor-not-allowed'}`}
                                            >
                                                <span className="material-icons-outlined text-[18px]">settings</span>
                                            </button>
                                        </div>
                                        <div className="space-y-2">
                                            {Object.entries(perms).slice(0, 4).map(([mod, level]) => (
                                                <div key={mod} className="flex justify-between items-center text-[11px]">
                                                    <span className="text-text-muted capitalize">{mod}</span>
                                                    <span className={`font-bold px-2 py-0.5 rounded-full ${
                                                        level === 'full' ? 'bg-green-50 text-green-600' : 
                                                        level === 'none' ? 'bg-red-50 text-red-500' : 
                                                        'bg-blue-50 text-blue-600'
                                                    }`}>{level}</span>
                                                </div>
                                            ))}
                                            <div className="pt-2 border-t border-gray-50 text-center">
                                                <span className="text-[10px] text-text-muted italic">Click settings to manage all 15 modules</span>
                                            </div>
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    </div>
                )}

                {activeTab === 'logs' && (
                    <div className="space-y-4">
                        <div className="flex justify-between items-center">
                            <h3 className="font-bold text-text-main text-lg flex items-center gap-2">
                                <span className="material-icons-outlined text-primary">assignment</span>
                                System Audit Trail
                            </h3>
                            <div className="flex gap-2">
                                <button onClick={() => exportCSV('audit_logs', ['ID', 'Date', 'User', 'Action', 'Module', 'Details'], state.auditLogs.map(l => [l.id, l.timestamp, l.userName, l.action, l.module, l.details]))} 
                                    className="bg-primary text-white font-semibold py-2 px-4 rounded-lg text-xs hover:bg-primary-dark flex items-center gap-2 shadow-sm transition-all">
                                    <span className="material-icons-outlined text-sm">download</span>Export Trail
                                </button>
                            </div>
                        </div>

                        {/* Audit Dashboard / Filtering */}
                        <div className="grid grid-cols-1 lg:grid-cols-4 gap-4">
                            <div className="lg:col-span-3 bg-white rounded-2xl p-6 border border-border-light shadow-sm">
                                <div className="flex items-center justify-between mb-6">
                                    <h4 className="font-bold text-text-main text-sm uppercase tracking-wider">Activity Frequency Trend</h4>
                                    <div className="flex gap-2">
                                        <span className="flex items-center gap-1.5 text-[10px] font-bold text-blue-500 bg-blue-50 px-2 py-1 rounded-md">
                                            <span className="w-2 h-2 rounded-full bg-blue-500"></span> System Actions
                                        </span>
                                    </div>
                                </div>
                                <div className="h-32 flex items-end gap-1.5">
                                    {Array.from({ length: 24 }).map((_, i) => {
                                        const hour = i;
                                        const count = state.auditLogs.filter(l => new Date(l.timestamp).getHours() === hour).length;
                                        const height = Math.min(100, (count * 20) + 5);
                                        return (
                                            <div key={i} className="flex-1 group relative">
                                                <div 
                                                    style={{ height: `${height}%` }} 
                                                    className={`w-full rounded-t-sm transition-all duration-500 ${count > 0 ? 'bg-primary/40 group-hover:bg-primary' : 'bg-gray-100'}`}
                                                ></div>
                                                <div className="absolute bottom-full left-1/2 -translate-x-1/2 mb-2 bg-gray-800 text-white text-[9px] px-1.5 py-0.5 rounded opacity-0 group-hover:opacity-100 transition-opacity whitespace-nowrap pointer-events-none z-20">
                                                    {hour}:00 - {count} logs
                                                </div>
                                            </div>
                                        );
                                    })}
                                </div>
                                <div className="flex justify-between mt-2 text-[9px] font-bold text-text-muted uppercase tracking-tighter">
                                    <span>00:00</span>
                                    <span>06:00</span>
                                    <span>12:00</span>
                                    <span>18:00</span>
                                    <span>23:59</span>
                                </div>
                            </div>
                            
                            <div className="bg-primary/5 rounded-2xl p-6 border border-primary/10 flex flex-col justify-between">
                                <div>
                                    <p className="text-[10px] font-black uppercase tracking-widest text-primary mb-1">Total Logs Indexed</p>
                                    <h2 className="text-3xl font-black text-primary">{state.auditLogs.length}</h2>
                                    <p className="text-[11px] font-bold text-primary/60 mt-2 leading-tight">System audit trail is immutable and cryptographically hashed for compliance.</p>
                                </div>
                                <button className="w-full mt-4 bg-white border border-primary/20 text-primary font-black text-[10px] uppercase tracking-widest py-3 rounded-xl hover:bg-primary hover:text-white transition-all">
                                    View Compliance Report
                                </button>
                            </div>
                        </div>

                        {/* Advanced Filters */}
                        <div className="bg-surface-light rounded-2xl p-2 border border-border-light shadow-sm flex flex-wrap gap-2 items-center">
                            <div className="flex-1 min-w-[200px] relative">
                                <span className="material-icons-outlined absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 text-sm">search</span>
                                <input 
                                    type="text" 
                                    placeholder="Deep search by user, action, or details..." 
                                    className="w-full pl-9 pr-4 py-2 text-xs bg-gray-50 border-transparent focus:bg-white focus:border-primary rounded-xl transition-all outline-none"
                                    value={logFilter.searchTerm}
                                    onChange={e => setLogFilter(f => ({ ...f, searchTerm: e.target.value }))}
                                />
                            </div>
                            <div className="w-[150px]">
                                <FormSelect
                                    className="h-10 rounded-xl text-xs"
                                    value={logFilter.module}
                                    onChange={e => setLogFilter(f => ({ ...f, module: e.target.value }))}
                                    options={[
                                        { value: 'all', label: 'Every Module' },
                                        ...auditModules.map(m => ({ value: m, label: m })),
                                    ]}
                                />
                            </div>
                            <div className="w-[150px]">
                                <FormSelect
                                    className="h-10 rounded-xl text-xs"
                                    value={logFilter.severity}
                                    onChange={e => setLogFilter(f => ({ ...f, severity: e.target.value }))}
                                    options={[
                                        { value: 'all', label: 'All Severities' },
                                        { value: 'info', label: 'Info' },
                                        { value: 'warning', label: 'Warning' },
                                        { value: 'critical', label: 'Critical' },
                                    ]}
                                />
                            </div>
                            {(logFilter.module !== 'all' || logFilter.severity !== 'all' || logFilter.searchTerm) && (
                                <button 
                                    onClick={() => setLogFilter({ module: 'all', severity: 'all', searchTerm: '' })}
                                    className="px-3 py-2 text-[10px] font-bold text-red-500 hover:bg-red-50 rounded-lg transition-colors"
                                >
                                    CLEAR FILTERS
                                </button>
                            )}
                        </div>

                        <div className="bg-white rounded-[24px] shadow-sm border border-border-light overflow-hidden flex flex-col">
                            <div className="overflow-x-auto max-h-[600px] no-scrollbar">
                                <table className="w-full text-left text-sm table-fixed min-w-[1000px]">
                                    <thead className="bg-gray-50 text-text-muted uppercase text-[10px] font-bold tracking-widest h-[48px] sticky top-0 z-20">
                                        <tr>
                                            <th className="px-6 py-3 w-[15%]">Timestamp</th>
                                            <th className="px-6 py-3 w-[15%]">User</th>
                                            <th className="px-6 py-3 w-[15%]">Activity</th>
                                            <th className="px-6 py-3 w-[10%]">Module</th>
                                            <th className="px-6 py-3 w-[45%]">Detailed Manifest</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-border-light text-[12px]">
                                        {filteredLogsSlice.map(log => (
                                            <tr key={log.id} className="hover:bg-gray-50 transition-colors">
                                                <td className="px-6 py-4 text-text-muted font-mono whitespace-nowrap">
                                                    {new Date(log.timestamp).toLocaleDateString()} {new Date(log.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false })}
                                                </td>
                                                <td className="px-6 py-4">
                                                    <div className="flex items-center gap-2">
                                                        <div className="w-6 h-6 rounded-full bg-gray-100 flex items-center justify-center text-[10px] font-bold text-gray-500">{log.userName[0]}</div>
                                                        <span className="font-bold text-text-main">{log.userName}</span>
                                                    </div>
                                                </td>
                                                <td className="px-6 py-4">
                                                    <span className={`px-2 py-1 rounded-md font-black uppercase text-[9px] tracking-wider ${
                                                        log.severity === 'critical' ? 'bg-red-50 text-red-600 border border-red-100' : 
                                                        log.severity === 'warning' ? 'bg-amber-50 text-amber-600 border border-amber-100' : 
                                                        'bg-blue-50 text-blue-600 border border-blue-100'
                                                     }`}>
                                                        {log.action}
                                                    </span>
                                                </td>
                                                <td className="px-6 py-4 text-text-muted font-bold capitalize">{log.module}</td>
                                                <td className="px-6 py-4 text-text-main leading-relaxed pr-8">{log.details}</td>
                                            </tr>
                                        ))}
                                        {filteredLogsSlice.length === 0 && (
                                            <tr>
                                                <td colSpan={5} className="px-5 py-24 text-center">
                                                    <div className="flex flex-col items-center opacity-30">
                                                        <span className="material-icons-outlined text-4xl mb-2">youtube_searched_for</span>
                                                        <p className="font-bold uppercase tracking-widest text-[11px]">No Matches Found</p>
                                                        <p className="text-[10px] mt-1">Try adjusting your filters or search term.</p>
                                                    </div>
                                                </td>
                                            </tr>
                                        )}
                                    </tbody>
                                </table>
                            </div>
                            <Pagination page={logsPage} total={filteredLogs.length} perPage={TABLE_PER_PAGE} onChange={setLogsPage} />
                        </div>
                    </div>
                )}

                {activeTab === 'security' && (
                    <div className="bg-surface-light rounded-xl shadow-sm border border-border-light p-6 space-y-6">
                        <div>
                            <h3 className="font-bold text-text-main text-lg">Security Center</h3>
                            <p className="text-xs text-text-muted mt-1">Configure authentication, session controls, and lockout behavior.</p>
                        </div>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                            <FormField label="Session Timeout (minutes)">
                                <FormInput type="number" value={String(securityForm.sessionTimeoutMinutes)} onChange={e => setSecurityForm(s => ({ ...s, sessionTimeoutMinutes: Math.max(5, Number(e.target.value) || 43_200) }))} />
                            </FormField>
                            <FormField label="Password Minimum Length">
                                <FormInput type="number" value={String(securityForm.passwordMinLength)} onChange={e => setSecurityForm(s => ({ ...s, passwordMinLength: Math.max(6, Number(e.target.value) || 8) }))} />
                            </FormField>
                            <FormField label="Failed Attempts Before Lockout">
                                <FormInput type="number" value={String(securityForm.lockoutAttempts)} onChange={e => setSecurityForm(s => ({ ...s, lockoutAttempts: Math.max(3, Number(e.target.value) || 5) }))} />
                            </FormField>
                            <FormField label="Max Active Devices Per User">
                                <FormInput type="number" value={String(securityForm.maxActiveSessions)} onChange={e => setSecurityForm(s => {
                                    const nextLimit = Math.max(1, Math.min(20, Number(e.target.value) || 3));
                                    return { ...s, maxActiveSessions: nextLimit, forceSingleSession: nextLimit === 1 };
                                })} />
                            </FormField>
                        </div>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                            {[
                                { key: 'ipAllowlistEnabled', label: 'Enable IP Allowlist' },
                            ].map(item => (
                                <button
                                    key={item.key}
                                    onClick={() => setSecurityForm(s => ({ ...s, [item.key]: !s[item.key as keyof typeof s] }))}
                                    className={`rounded-xl border p-3 text-left transition ${securityForm[item.key as keyof typeof securityForm] ? 'border-emerald-300 bg-emerald-50' : 'border-border-light bg-white'}`}
                                >
                                    <p className="text-sm font-semibold text-text-main">{item.label}</p>
                                    <p className="text-[11px] text-text-muted mt-1">{securityForm[item.key as keyof typeof securityForm] ? 'Enabled' : 'Disabled'}</p>
                                </button>
                            ))}
                        </div>
                        <FormField label="Allowed IP Addresses">
                            <FormTextarea
                                value={(securityForm.ipAllowlist || []).join('\n')}
                                onChange={e => setSecurityForm(s => ({
                                    ...s,
                                    ipAllowlist: e.target.value
                                        .split(/\r?\n|,/)
                                        .map(value => value.trim())
                                        .filter(Boolean)
                                }))}
                                placeholder={'One IP per line or comma separated\n127.0.0.1\n::1'}
                            />
                        </FormField>
                        <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-800">
                            The backend currently enforces session timeout, password length, lockout limits, max active devices per user, and IP allowlist rules.
                        </div>
                        <div className="flex justify-end">
                            <Button onClick={() => saveAdminPolicyConfig('Security policy updated')}>
                                Save Security Policy
                            </Button>
                        </div>
                    </div>
                )}

                {activeTab === 'integrations' && (
                    <div className="bg-surface-light rounded-xl shadow-sm border border-border-light p-6 space-y-6">
                        <div>
                            <h3 className="font-bold text-text-main text-lg">Integration Hub</h3>
                            <p className="text-xs text-text-muted mt-1">Manage communication channels, LIS, and webhook connectivity.</p>
                        </div>
                        <FormRow cols={2}>
                            <FormField label="Payment Gateway">
                                <FormSelect
                                    value={integrationForm.paymentGateway}
                                    onChange={e => setIntegrationForm(f => ({ ...f, paymentGateway: e.target.value as 'none' | 'razorpay' | 'stripe' }))}
                                    options={[{ value: 'none', label: 'None' }, { value: 'razorpay', label: 'Razorpay' }, { value: 'stripe', label: 'Stripe' }]}
                                />
                            </FormField>
                            <FormField label="LIS Endpoint URL">
                                <FormInput value={integrationForm.lisEndpoint} onChange={e => setIntegrationForm(f => ({ ...f, lisEndpoint: e.target.value }))} placeholder="https://lis.example.com/api/v1" />
                            </FormField>
                        </FormRow>
                        <FormField label="Webhook URL">
                            <FormInput value={integrationForm.webhookUrl} onChange={e => setIntegrationForm(f => ({ ...f, webhookUrl: e.target.value }))} placeholder="https://example.com/webhooks/hospital-events" />
                        </FormField>
                        <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
                            {[
                                { key: 'smsEnabled', label: 'SMS' },
                                { key: 'emailEnabled', label: 'Email' },
                                { key: 'whatsappEnabled', label: 'WhatsApp' },
                                { key: 'labLisEnabled', label: 'Lab LIS' },
                            ].map(item => (
                                <button
                                    key={item.key}
                                    onClick={() => setIntegrationForm(f => ({ ...f, [item.key]: !f[item.key as keyof typeof f] }))}
                                    className={`rounded-xl border p-3 text-sm font-semibold transition ${integrationForm[item.key as keyof typeof integrationForm] ? 'border-emerald-300 bg-emerald-50 text-emerald-700' : 'border-border-light bg-white text-text-main'}`}
                                >
                                    {item.label}: {integrationForm[item.key as keyof typeof integrationForm] ? 'On' : 'Off'}
                                </button>
                            ))}
                        </div>
                        <div className="flex justify-end">
                            <Button onClick={() => saveAdminPolicyConfig('Integration settings updated')}>
                                Save Integrations
                            </Button>
                        </div>
                    </div>
                )}

                {activeTab === 'hospital' && (
                    <div className="bg-surface-light rounded-xl shadow-sm border border-border-light p-6 lg:p-7 space-y-6">
                        <div>
                            <h3 className="font-bold text-text-main mb-2">Hospital Configuration</h3>
                            <p className="text-xs text-text-muted">Keep identity, branding, and billing defaults clearly separated with enough breathing room.</p>
                        </div>

                        <div className="rounded-2xl border border-border-light bg-white p-5 lg:p-6">
                            <div className="space-y-5">
                                <FormField label="Hospital Name">
                                    <FormInput value={hConfig.name} onChange={e => setHConfig(c => ({ ...c, name: e.target.value }))} />
                                </FormField>
                                <FormRow cols={2}>
                                    <FormField label="Hospital Code">
                                        <FormInput value={hConfig.hospitalCode} onChange={e => setHConfig(c => ({ ...c, hospitalCode: e.target.value }))} />
                                    </FormField>
                                    <FormField label="Primary Contact Number">
                                        <FormInput value={hConfig.contact} onChange={e => setHConfig(c => ({ ...c, contact: e.target.value }))} icon="call" />
                                    </FormField>
                                </FormRow>
                                <div className="rounded-xl border border-amber-100 bg-amber-50 px-4 py-3">
                                    <p className="text-[10px] font-bold uppercase tracking-widest text-amber-700">Hospital code impact</p>
                                    <p className="mt-1 text-xs text-amber-900">
                                        This code drives new UHIDs. Lab order and surgery IDs now stay on compact fixed formats, so existing records keep their IDs and new lab or surgery entries stay within 8 characters after you save.
                                    </p>
                                </div>
                                <FormField label="Address">
                                    <FormInput value={hConfig.address} onChange={e => setHConfig(c => ({ ...c, address: e.target.value }))} />
                                </FormField>
                                <FormRow cols={3}>
                                    <FormField label="Phone">
                                        <FormInput value={hConfig.phone} onChange={e => setHConfig(c => ({ ...c, phone: e.target.value }))} icon="phone" />
                                    </FormField>
                                    <FormField label="Email">
                                        <FormInput value={hConfig.email} onChange={e => setHConfig(c => ({ ...c, email: e.target.value }))} icon="email" />
                                    </FormField>
                                    <FormField label="GSTIN">
                                        <FormInput value={hConfig.gstin} onChange={e => setHConfig(c => ({ ...c, gstin: e.target.value }))} />
                                    </FormField>
                                </FormRow>
                                <FormField label="System Language">
                                    <FormSelect options={[{ value: 'en', label: 'English (US)' }, { value: 'hi', label: 'Hindi' }, { value: 'kn', label: 'Kannada' }, { value: 'te', label: 'Telugu' }, { value: 'ta', label: 'Tamil' }]} />
                                </FormField>
                                <div className="rounded-xl border border-sky-100 bg-sky-50 px-4 py-3">
                                    <p className="text-[10px] font-bold uppercase tracking-widest text-sky-700">Display names</p>
                                    <p className="mt-1 text-xs text-sky-900">
                                        These names are used by billing filters, printable invoices, pharmacy receipts, lab reports, and template labels.
                                    </p>
                                </div>
                                <FormRow cols={3}>
                                    <FormField label="Pharmacy Display Name">
                                        <FormInput
                                            value={hConfig.serviceLabels?.pharmacy || ''}
                                            onChange={e => setHConfig(c => ({ ...c, serviceLabels: { ...resolveServiceLabels(c), pharmacy: e.target.value } }))}
                                            placeholder="Pharmacy"
                                        />
                                    </FormField>
                                    <FormField label="Labs Display Name">
                                        <FormInput
                                            value={hConfig.serviceLabels?.labs || ''}
                                            onChange={e => setHConfig(c => ({ ...c, serviceLabels: { ...resolveServiceLabels(c), labs: e.target.value } }))}
                                            placeholder="Labs & Diagnostics"
                                        />
                                    </FormField>
                                    <FormField label="Consultation Display Name">
                                        <FormInput
                                            value={hConfig.serviceLabels?.consultation || ''}
                                            onChange={e => setHConfig(c => ({ ...c, serviceLabels: { ...resolveServiceLabels(c), consultation: e.target.value } }))}
                                            placeholder="Consultation"
                                        />
                                    </FormField>
                                </FormRow>
                                <FormRow cols={2}>
                                    <FormField label="Lab Report Print Title">
                                        <FormInput
                                            value={hConfig.serviceLabels?.labReport || ''}
                                            onChange={e => setHConfig(c => ({ ...c, serviceLabels: { ...resolveServiceLabels(c), labReport: e.target.value } }))}
                                            placeholder="Lab Report"
                                        />
                                    </FormField>
                                    <FormField label="Lab Template Label">
                                        <FormInput
                                            value={hConfig.serviceLabels?.labTemplate || ''}
                                            onChange={e => setHConfig(c => ({ ...c, serviceLabels: { ...resolveServiceLabels(c), labTemplate: e.target.value } }))}
                                            placeholder="Lab Report Template"
                                        />
                                    </FormField>
                                </FormRow>
                            </div>
                        </div>

                        <div className="rounded-2xl border border-border-light bg-white p-5 lg:p-6 space-y-4">
                            <div>
                                <h4 className="font-bold text-text-main text-sm">Generated ID Preview</h4>
                                <p className="text-xs text-text-muted mt-1">Live previews come from the backend sequence endpoint so the create flows and this admin screen stay aligned.</p>
                            </div>
                            <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
                                <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                                    <p className="text-[10px] font-bold uppercase tracking-widest text-slate-500">Current saved code</p>
                                    <p className="mt-1 text-lg font-black text-slate-900">{String(hospitalConfig.hospitalCode || 'SR').toUpperCase()}</p>
                                    <div className="mt-4 space-y-3 text-sm">
                                        <div className="flex items-center justify-between gap-3">
                                            <span className="text-slate-600">Next UHID</span>
                                            <span className="font-mono font-semibold text-slate-900">{currentIdPreviews.uhid || 'Loading...'}</span>
                                        </div>
                                        <div className="flex items-center justify-between gap-3">
                                            <span className="text-slate-600">Next Lab Order</span>
                                            <span className="font-mono font-semibold text-slate-900">{currentIdPreviews.labOrder || 'Loading...'}</span>
                                        </div>
                                        <div className="flex items-center justify-between gap-3">
                                            <span className="text-slate-600">Next Surgery</span>
                                            <span className="font-mono font-semibold text-slate-900">{currentIdPreviews.surgery || 'Loading...'}</span>
                                        </div>
                                    </div>
                                </div>
                                <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4">
                                    <p className="text-[10px] font-bold uppercase tracking-widest text-emerald-700">After saving code {normalizedDraftHospitalCode}</p>
                                    <p className="mt-1 text-lg font-black text-emerald-950">{normalizedDraftHospitalCode}</p>
                                    <div className="mt-4 space-y-3 text-sm">
                                        <div className="flex items-center justify-between gap-3">
                                            <span className="text-emerald-900/80">Next UHID</span>
                                            <span className="font-mono font-semibold text-emerald-950">{draftIdPreviews.uhid || 'Loading...'}</span>
                                        </div>
                                        <div className="flex items-center justify-between gap-3">
                                            <span className="text-emerald-900/80">Next Lab Order</span>
                                            <span className="font-mono font-semibold text-emerald-950">{draftIdPreviews.labOrder || 'Loading...'}</span>
                                        </div>
                                        <div className="flex items-center justify-between gap-3">
                                            <span className="text-emerald-900/80">Next Surgery</span>
                                            <span className="font-mono font-semibold text-emerald-950">{draftIdPreviews.surgery || 'Loading...'}</span>
                                        </div>
                                    </div>
                                </div>
                            </div>
                            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                                <div className="rounded-xl border border-border-light bg-slate-50 p-3">
                                    <p className="text-[10px] font-bold uppercase tracking-widest text-slate-500">Patient flow</p>
                                    <p className="mt-1 text-sm text-slate-800">Admin code save -&gt; patient registration preview -&gt; patient create -&gt; UHID stored on patient, appointments, labs, billing, and profile lookup.</p>
                                </div>
                                <div className="rounded-xl border border-border-light bg-slate-50 p-3">
                                    <p className="text-[10px] font-bold uppercase tracking-widest text-slate-500">Lab flow</p>
                                    <p className="mt-1 text-sm text-slate-800">Admin code save -&gt; lab order preview -&gt; lab order create -&gt; same generated value persists as both order ID and order number.</p>
                                </div>
                                <div className="rounded-xl border border-border-light bg-slate-50 p-3">
                                    <p className="text-[10px] font-bold uppercase tracking-widest text-slate-500">Surgery flow</p>
                                    <p className="mt-1 text-sm text-slate-800">Admin code save -&gt; surgery schedule preview -&gt; surgery create -&gt; generated surgery ID carries through OT queue, charges, and downstream notes.</p>
                                </div>
                            </div>
                        </div>

                        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 xl:gap-8">
                            <div className="rounded-2xl border border-border-light bg-white p-5 lg:p-6 space-y-4">
                                <h4 className="font-bold text-text-main text-sm mb-4 flex items-center gap-2">
                                    <span className="material-icons-outlined text-primary">image</span>
                                    Branding & Identity
                                </h4>
                                <div className="flex items-start gap-6">
                                    <div className="w-32 h-32 rounded-3xl bg-gray-50 border-2 border-dashed border-gray-200 flex items-center justify-center overflow-hidden relative group">
                                        {logoPreview ? (
                                            <img src={logoPreview} className="w-full h-full object-contain p-2" alt="Hospital Logo" />
                                        ) : (
                                            <span className="material-icons-outlined text-gray-300 text-4xl">add_photo_alternate</span>
                                        )}
                                        <label className="absolute inset-0 bg-primary/80 text-white flex flex-col items-center justify-center cursor-pointer opacity-0 group-hover:opacity-100 transition-opacity">
                                            <span className="material-icons-outlined">upload_file</span>
                                            <span className="text-[10px] font-bold">CHANGE LOGO</span>
                                            <input
                                                type="file"
                                                className="hidden"
                                                accept="image/*"
                                                onChange={async e => {
                                                    const file = e.target.files?.[0];
                                                    if (file) {
                                                        if (file.size > MAX_LOGO_UPLOAD_SIZE_BYTES) {
                                                            addToast(`Logo must be ${MAX_LOGO_UPLOAD_SIZE_LABEL} or smaller.`, 'error');
                                                        } else {
                                                            try {
                                                                setLogoPreview(await readFileAsDataUrl(file));
                                                            } catch {
                                                                addToast('Unable to read the selected logo file.', 'error');
                                                            }
                                                        }
                                                    }
                                                    e.target.value = '';
                                                }}
                                            />
                                        </label>
                                    </div>
                                    <div className="flex-1 space-y-2">
                                        <p className="text-xs text-text-muted">Upload hospital logo. Recommended size 512x512px (PNG/SVG). Maximum file size: {MAX_LOGO_UPLOAD_SIZE_LABEL}.</p>
                                        <button
                                            onClick={() => setLogoPreview('')}
                                            className="text-[10px] font-bold text-red-500 hover:underline"
                                        >
                                            REMOVE LOGO
                                        </button>
                                    </div>
                                </div>
                            </div>

                            <div className="rounded-2xl border border-border-light bg-white p-5 lg:p-6">
                                <h4 className="font-bold text-text-main text-sm mb-4 flex items-center gap-2">
                                    <span className="material-icons-outlined text-primary">palette</span>
                                    System Theme Colors
                                </h4>
                                <div className="space-y-4">
                                    <FormField label="Primary Brand Color">
                                        <div className="flex items-center gap-3">
                                            <input
                                                type="color"
                                                className="w-10 h-10 rounded-lg cursor-pointer border-none p-0"
                                                value={hConfig.primaryColor}
                                                onChange={e => setHConfig(c => ({ ...c, primaryColor: e.target.value }))}
                                            />
                                            <FormInput
                                                value={hConfig.primaryColor}
                                                onChange={e => setHConfig(c => ({ ...c, primaryColor: e.target.value }))}
                                                className="w-32"
                                            />
                                            <div className="flex gap-1">
                                                {['#2D9F6F', '#3B82F6', '#6366F1', '#EC4899', '#F59E0B'].map(color => (
                                                    <button
                                                        key={color}
                                                        onClick={() => setHConfig(c => ({ ...c, primaryColor: color }))}
                                                        className={`w-6 h-6 rounded-full border-2 ${hConfig.primaryColor === color ? 'border-primary' : 'border-transparent'}`}
                                                        style={{ backgroundColor: color }}
                                                    />
                                                ))}
                                            </div>
                                        </div>
                                    </FormField>

                                    <FormField label="Accent / Highlight Color">
                                        <div className="flex items-center gap-3">
                                            <input
                                                type="color"
                                                className="w-10 h-10 rounded-lg cursor-pointer border-none p-0"
                                                value={hConfig.accentColor}
                                                onChange={e => setHConfig(c => ({ ...c, accentColor: e.target.value }))}
                                            />
                                            <FormInput
                                                value={hConfig.accentColor}
                                                onChange={e => setHConfig(c => ({ ...c, accentColor: e.target.value }))}
                                                className="w-32"
                                            />
                                            <div className="flex gap-1">
                                                {['#E91E6D', '#F43F5E', '#8B5CF6', '#10B981', '#F97316'].map(color => (
                                                    <button
                                                        key={color}
                                                        onClick={() => setHConfig(c => ({ ...c, accentColor: color }))}
                                                        className={`w-6 h-6 rounded-full border-2 ${hConfig.accentColor === color ? 'border-primary' : 'border-transparent'}`}
                                                        style={{ backgroundColor: color }}
                                                    />
                                                ))}
                                            </div>
                                        </div>
                                    </FormField>

                                    <div className="border border-border-light rounded-xl p-4 bg-white/80">
                                        <h5 className="text-[11px] font-black uppercase tracking-widest text-text-muted mb-3">Gradient Bleed Controls</h5>
                                        <FormRow cols={2}>
                                            <FormField label="Gradient Visuals">
                                                <FormSelect
                                                    value={String(!(hConfig.disableGradients ?? false))}
                                                    onChange={e => setHConfig(c => ({ ...c, disableGradients: e.target.value !== 'true' }))}
                                                    options={[
                                                        { value: 'true', label: 'Enabled' },
                                                        { value: 'false', label: 'Disabled (flat brand surfaces)' },
                                                    ]}
                                                />
                                            </FormField>
                                            <FormField label="Sidebar Surface">
                                                <FormSelect
                                                    value={hConfig.sidebarDesign || 'gradient-bleed'}
                                                    onChange={e => setHConfig(c => ({ ...c, sidebarDesign: e.target.value as 'gradient-bleed' | 'solid' }))}
                                                    options={[
                                                        { value: 'gradient-bleed', label: 'Gradient Bleed' },
                                                        { value: 'solid', label: 'Solid / No Bleed' },
                                                    ]}
                                                />
                                            </FormField>
                                        </FormRow>
                                        <FormRow cols={2} className="mt-3">
                                            <FormField label="Sync With Brand Colors">
                                                <FormSelect
                                                    value={String(hConfig.gradientSyncWithBrand ?? false)}
                                                    onChange={e => setHConfig(c => ({ ...c, gradientSyncWithBrand: e.target.value === 'true' }))}
                                                    options={[
                                                        { value: 'true', label: 'Yes (Primary -> Accent)' },
                                                        { value: 'false', label: 'No (Use custom colors)' },
                                                    ]}
                                                />
                                            </FormField>
                                            <FormField label="Use Second Gradient Color">
                                                <FormSelect
                                                    value={String(hConfig.gradientUseSecondColor ?? true)}
                                                    onChange={e => setHConfig(c => ({ ...c, gradientUseSecondColor: e.target.value === 'true' }))}
                                                    options={[
                                                        { value: 'true', label: 'Enabled (2-color blend)' },
                                                        { value: 'false', label: 'Disabled (single-color bleed)' },
                                                    ]}
                                                    disabled={!!hConfig.disableGradients}
                                                />
                                            </FormField>
                                        </FormRow>

                                        <FormRow cols={2} className="mt-3">
                                            <FormField label="Gradient Start Color">
                                                <div className="flex items-center gap-3">
                                                    <input
                                                        type="color"
                                                        className="w-10 h-10 rounded-lg cursor-pointer border-none p-0"
                                                        value={hConfig.gradientStartColor}
                                                        disabled={!!hConfig.gradientSyncWithBrand || !!hConfig.disableGradients}
                                                        onChange={e => setHConfig(c => ({ ...c, gradientStartColor: e.target.value }))}
                                                    />
                                                    <FormInput
                                                        value={hConfig.gradientStartColor}
                                                        disabled={!!hConfig.gradientSyncWithBrand || !!hConfig.disableGradients}
                                                        onChange={e => setHConfig(c => ({ ...c, gradientStartColor: e.target.value }))}
                                                        className="w-32"
                                                    />
                                                </div>
                                            </FormField>
                                            <FormField label="Gradient End Color">
                                                <div className="flex items-center gap-3">
                                                    <input
                                                        type="color"
                                                        className="w-10 h-10 rounded-lg cursor-pointer border-none p-0"
                                                        value={hConfig.gradientEndColor}
                                                        disabled={!!hConfig.gradientSyncWithBrand || !(hConfig.gradientUseSecondColor ?? true) || !!hConfig.disableGradients}
                                                        onChange={e => setHConfig(c => ({ ...c, gradientEndColor: e.target.value }))}
                                                    />
                                                    <FormInput
                                                        value={hConfig.gradientEndColor}
                                                        disabled={!!hConfig.gradientSyncWithBrand || !(hConfig.gradientUseSecondColor ?? true) || !!hConfig.disableGradients}
                                                        onChange={e => setHConfig(c => ({ ...c, gradientEndColor: e.target.value }))}
                                                        className="w-32"
                                                    />
                                                </div>
                                            </FormField>
                                        </FormRow>
                                        <div
                                            className="mt-4 h-14 rounded-xl border border-border-light"
                                            style={{
                                                background: hConfig.disableGradients
                                                    ? (hConfig.primaryColor || '#10B981')
                                                    : `linear-gradient(120deg, ${
                                                        (hConfig.gradientSyncWithBrand ? hConfig.primaryColor : hConfig.gradientStartColor) || hConfig.primaryColor
                                                    }, ${
                                                        (hConfig.gradientUseSecondColor
                                                            ? (hConfig.gradientSyncWithBrand ? hConfig.accentColor : hConfig.gradientEndColor)
                                                            : (hConfig.gradientSyncWithBrand ? hConfig.primaryColor : hConfig.gradientStartColor)) || hConfig.accentColor
                                                    })`,
                                            }}
                                        />
                                    </div>

                                </div>
                            </div>
                        </div>

                        <div className="flex items-center gap-3 bg-gray-50 rounded-2xl border border-gray-100 p-5">
                            <Button onClick={handleSaveConfig} size="lg" className="font-black uppercase tracking-widest text-xs flex items-center gap-2 shadow-lg shadow-primary/20 hover:scale-[1.02]">
                                <span className="material-icons-outlined text-lg">save</span>Update Global Identity
                            </Button>
                            {configSaved && <span className="text-green-600 text-[11px] font-black uppercase tracking-widest flex items-center gap-1"><span className="material-icons-outlined text-base">verified</span>Changes Pulled Successfully</span>}
                        </div>
                    </div>
                )}

                {activeTab === 'tariff' && (
                    <div className="space-y-4">
                        <TariffMasterPanel />
                    </div>
                )}

                {activeTab === 'notifications' && (
                    <div className="bg-surface-light rounded-xl shadow-sm border border-border-light p-6 space-y-5">
                        <div>
                            <h3 className="font-bold text-text-main text-lg">Notification Templates</h3>
                            <p className="text-xs text-text-muted mt-1">Template tokens supported: {'{patientName}'}, {'{time}'}, {'{doctor}'}, {'{amount}'}, {'{invoiceId}'}.</p>
                        </div>
                        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                            <FormField label="Appointment Reminder Template">
                                <FormTextarea rows={4} value={notificationForm.appointmentReminder} onChange={e => setNotificationForm(f => ({ ...f, appointmentReminder: e.target.value }))} />
                            </FormField>
                            <FormField label="Lab Result Ready Template">
                                <FormTextarea rows={4} value={notificationForm.labReady} onChange={e => setNotificationForm(f => ({ ...f, labReady: e.target.value }))} />
                            </FormField>
                            <FormField label="Surgery Status Template">
                                <FormTextarea rows={4} value={notificationForm.surgeryUpdate} onChange={e => setNotificationForm(f => ({ ...f, surgeryUpdate: e.target.value }))} />
                            </FormField>
                            <FormField label="Payment Receipt Template">
                                <FormTextarea rows={4} value={notificationForm.paymentReceipt} onChange={e => setNotificationForm(f => ({ ...f, paymentReceipt: e.target.value }))} />
                            </FormField>
                        </div>
                        <div className="rounded-xl border border-border-light bg-white p-4">
                            <p className="text-xs font-bold text-text-main mb-2">Preview</p>
                            <p className="text-xs text-text-muted whitespace-pre-line">{notificationForm.appointmentReminder}</p>
                        </div>
                        <div className="flex justify-end">
                            <Button onClick={() => saveAdminPolicyConfig('Notification templates updated')}>
                                Save Templates
                            </Button>
                        </div>
                    </div>
                )}

                {activeTab === 'compliance' && (
                    <div className="bg-surface-light rounded-xl shadow-sm border border-border-light p-6 space-y-6">
                        <div>
                            <h3 className="font-bold text-text-main text-lg">Compliance & Privacy</h3>
                            <p className="text-xs text-text-muted mt-1">Control consent, PHI masking, and retention policies.</p>
                        </div>
                        <FormRow cols={2}>
                            <FormField label="Audit Retention (days)">
                                <FormInput type="number" value={String(complianceForm.auditRetentionDays)} onChange={e => setComplianceForm(f => ({ ...f, auditRetentionDays: Math.max(30, Number(e.target.value) || 365) }))} />
                            </FormField>
                        </FormRow>
                        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                            <button onClick={() => setComplianceForm(f => ({ ...f, consentRequiredAtCheckin: !f.consentRequiredAtCheckin }))} className={`rounded-xl border p-4 text-left ${complianceForm.consentRequiredAtCheckin ? 'border-emerald-300 bg-emerald-50' : 'border-border-light bg-white'}`}>
                                <p className="text-sm font-semibold text-text-main">Consent Required at Check-in</p>
                                <p className="text-xs text-text-muted mt-1">{complianceForm.consentRequiredAtCheckin ? 'Enabled' : 'Disabled'}</p>
                            </button>
                            <button onClick={() => setComplianceForm(f => ({ ...f, phiMaskingEnabled: !f.phiMaskingEnabled }))} className={`rounded-xl border p-4 text-left ${complianceForm.phiMaskingEnabled ? 'border-emerald-300 bg-emerald-50' : 'border-border-light bg-white'}`}>
                                <p className="text-sm font-semibold text-text-main">PHI Masking in Shared Views</p>
                                <p className="text-xs text-text-muted mt-1">{complianceForm.phiMaskingEnabled ? 'Enabled' : 'Disabled'}</p>
                            </button>
                            <button onClick={() => setComplianceForm(f => ({ ...f, allowDataExport: !f.allowDataExport }))} className={`rounded-xl border p-4 text-left ${complianceForm.allowDataExport ? 'border-emerald-300 bg-emerald-50' : 'border-border-light bg-white'}`}>
                                <p className="text-sm font-semibold text-text-main">Allow Data Export</p>
                                <p className="text-xs text-text-muted mt-1">{complianceForm.allowDataExport ? 'Enabled' : 'Disabled'}</p>
                            </button>
                        </div>
                        <div className="flex justify-end">
                            <Button onClick={() => saveAdminPolicyConfig('Compliance settings updated')}>
                                Save Compliance Settings
                            </Button>
                        </div>
                    </div>
                )}

                {activeTab === 'departments' && (
                    <div className="space-y-7">
                        <div className="bg-surface-light rounded-xl shadow-sm border border-border-light p-6 lg:p-7 space-y-6">
                            <div className="flex flex-wrap justify-between items-center gap-4">
                                <div>
                                    <h3 className="font-bold text-text-main text-lg">Hospital Departments</h3>
                                    <p className="text-xs text-text-muted">Manage clinical units, HOD assignments, and floor locations without crowding the layout.</p>
                                </div>
                                <Button onClick={() => { setEditingDept(null); setDeptForm({ type: 'Clinical', status: 'Active' }); setShowDeptForm(true); }} className="text-sm flex items-center gap-2 shadow-sm transition-all hover:scale-[1.02]">
                                    <span className="material-icons-outlined text-lg">add_business</span>Register Department
                                </Button>
                            </div>

                            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 xl:gap-7">
                            {departments.map(dept => {
                                const deptStaff = staff.filter(s => s.department === dept.name);
                                const hod = staff.find(s => s.id === dept.headId);
                                
                                return (
                                    <div key={dept.id} className={`bg-white rounded-[32px] p-6 border transition-all hover:shadow-xl group flex flex-col ${dept.status === 'Inactive' ? 'opacity-60 grayscale' : 'border-border-light'}`}>
                                        <div className="flex justify-between items-start mb-6">
                                            <div className={`p-4 rounded-3xl ${dept.color || 'bg-blue-50 text-blue-600 shadow-blue-500/5'} shadow-lg`}>
                                                <span className="material-icons-outlined text-2xl">
                                                    {dept.type === 'Clinical' ? 'local_hospital' : dept.type === 'Support' ? 'engineering' : 'business_center'}
                                                </span>
                                            </div>
                                            <div className="flex gap-2">
                                                <button onClick={() => { setEditingDept(dept); setDeptForm(dept); setShowDeptForm(true); }} className="w-9 h-9 flex items-center justify-center rounded-2xl bg-gray-50 text-gray-400 hover:bg-primary-light hover:text-primary transition-all">
                                                    <span className="material-icons-outlined text-sm">edit</span>
                                                </button>
                                                <button onClick={() => setDeleteDeptTarget(dept)} className="w-9 h-9 flex items-center justify-center rounded-2xl bg-gray-50 text-gray-400 hover:bg-red-50 hover:text-red-500 transition-all">
                                                    <span className="material-icons-outlined text-sm">delete</span>
                                                </button>
                                            </div>
                                        </div>

                                        <div className="flex-1">
                                            <div className="flex items-center gap-2 mb-1">
                                                <h4 className="font-black text-text-main text-lg tracking-tight">{dept.name}</h4>
                                                <span className={`px-2 py-0.5 rounded-full text-[9px] font-black uppercase tracking-widest ${
                                                    dept.type === 'Clinical' ? 'bg-rose-50 text-rose-600' : 
                                                    dept.type === 'Support' ? 'bg-emerald-50 text-emerald-600' : 
                                                    'bg-blue-50 text-blue-600'
                                                }`}>
                                                    {dept.type}
                                                </span>
                                            </div>
                                            <p className="text-xs font-bold text-text-muted flex items-center gap-1.5 mb-6">
                                                <span className="material-icons-outlined text-sm text-gray-300">location_on</span>
                                                {dept.floor || 'Unassigned Floor'}
                                            </p>

                                            <div className="bg-gray-50/50 rounded-2xl p-4 border border-gray-100/50 mb-6">
                                                <div className="flex justify-between items-center text-[10px] font-black text-text-muted uppercase tracking-widest mb-3">
                                                    <span>Head of Department</span>
                                                    <span className="text-primary">{deptStaff.length} Member{deptStaff.length !== 1 ? 's' : ''}</span>
                                                </div>
                                                <div className="flex items-center gap-3">
                                                    {hod ? (
                                                        <>
                                                            <div className="w-10 h-10 rounded-2xl bg-primary-light text-primary flex items-center justify-center text-xs font-black shadow-sm ring-2 ring-white overflow-hidden">
                                                                {hod.avatar ? (
                                                                    <img src={hod.avatar} className="w-full h-full object-cover" alt="" />
                                                                ) : (
                                                                    hod.name
                                                                        .split(' ')
                                                                        .filter(Boolean)
                                                                        .filter((_, index, parts) => index === 0 || index === parts.length - 1)
                                                                        .map(part => part[0])
                                                                        .join('')
                                                                        .slice(0, 2)
                                                                        .toUpperCase()
                                                                )}
                                                            </div>
                                                            <div>
                                                                <p className="text-sm font-black text-text-main">{hod.name}</p>
                                                                <p className="text-[10px] font-bold text-text-muted uppercase tracking-tight">{hod.role}</p>
                                                            </div>
                                                        </>
                                                    ) : (
                                                        <div className="flex items-center gap-3 opacity-40">
                                                            <div className="w-10 h-10 rounded-2xl bg-gray-200 flex items-center justify-center">
                                                                <span className="material-icons-outlined text-gray-400">person_off</span>
                                                            </div>
                                                            <p className="text-[10px] font-black uppercase tracking-widest text-text-muted">No HOD Assigned</p>
                                                        </div>
                                                    )}
                                                </div>
                                            </div>
                                        </div>

                                        <div className="flex items-center justify-between pt-4 border-t border-gray-50">
                                            <div className="flex -space-x-2">
                                                {deptStaff.slice(0, 4).map((s) => (
                                                    <div key={s.id} className="w-7 h-7 rounded-lg border-2 border-white bg-primary-light flex items-center justify-center text-[8px] font-black text-primary overflow-hidden">
                                                        {s.avatar ? <img src={s.avatar} className="w-full h-full object-cover" alt="" /> : s.name[0]}
                                                    </div>
                                                ))}
                                                {deptStaff.length > 4 && (
                                                    <div className="w-7 h-7 rounded-lg border-2 border-white bg-gray-200 flex items-center justify-center text-[8px] font-black text-gray-600">
                                                        +{deptStaff.length - 4}
                                                    </div>
                                                )}
                                            </div>
                                            <div className="flex items-center gap-1">
                                                <span className={`w-2 h-2 rounded-full ${dept.status === 'Active' ? 'bg-emerald-500 animate-pulse' : 'bg-gray-300'}`}></span>
                                                <span className="text-[10px] font-black uppercase tracking-widest text-text-muted">{dept.status}</span>
                                            </div>
                                        </div>
                                    </div>
                                );
                            })}
                            </div>
                        </div>
                    </div>
                )}

                {/* Data & Backup Tab */}
                {activeTab === 'data' && (
                    <div className="space-y-4">
                        {/* Backup */}
                        <div className="bg-surface-light rounded-xl shadow-sm border border-border-light p-6">
                            <h3 className="font-bold text-text-main mb-1">Backup Export</h3>
                            <p className="text-xs text-text-muted mb-4 truncate">Download a full backup snapshot of current server data.</p>
                            <div className="flex flex-wrap gap-3">
                                <Button onClick={downloadBackup} className="text-sm flex items-center gap-2">
                                    <span className="material-icons-outlined text-lg">download</span>Download Backup (JSON)
                                </Button>
                            </div>
                            <div className="mt-5 pt-5 border-t border-border-light grid grid-cols-1 md:grid-cols-4 gap-3 items-end">
                                <FormField label="Auto Backup">
                                    <FormSelect
                                        value={backupForm.autoBackupEnabled ? 'enabled' : 'disabled'}
                                        onChange={e => setBackupForm(f => ({ ...f, autoBackupEnabled: e.target.value === 'enabled' }))}
                                        options={[{ value: 'enabled', label: 'Enabled' }, { value: 'disabled', label: 'Disabled' }]}
                                    />
                                </FormField>
                                <FormField label="Frequency">
                                    <FormSelect
                                        value={backupForm.frequency}
                                        onChange={e => setBackupForm(f => ({ ...f, frequency: e.target.value as 'daily' | 'weekly' | 'monthly' }))}
                                        options={[{ value: 'daily', label: 'Daily' }, { value: 'weekly', label: 'Weekly' }, { value: 'monthly', label: 'Monthly' }]}
                                    />
                                </FormField>
                                <FormField label="Retention (days)">
                                    <FormInput type="number" value={String(backupForm.retentionDays)} onChange={e => setBackupForm(f => ({ ...f, retentionDays: Math.max(7, Number(e.target.value) || 30) }))} />
                                </FormField>
                                <Button onClick={() => saveAdminPolicyConfig('Backup policy updated')} className="h-10 text-sm">
                                    Save Policy
                                </Button>
                            </div>
                            <p className="mt-3 text-[11px] text-text-muted">
                                Last Backup: {backupForm.lastBackupAt ? new Date(backupForm.lastBackupAt).toLocaleString() : 'No backup recorded'}
                            </p>
                        </div>

                        {/* CSV Exports */}
                        <div className="bg-surface-light rounded-xl shadow-sm border border-border-light p-6">
                            <h3 className="font-bold text-text-main mb-1">Export Data (CSV)</h3>
                            <p className="text-xs text-text-muted mb-4 truncate">Download individual data tables as CSV for audits and reporting.</p>
                            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                                {[
                                    { label: 'Patients', icon: 'people', onClick: () => exportCSV('patients', ['UHID', 'Name', 'Age', 'Gender', 'Blood Group', 'Ward', 'Bed', 'Doctor', 'Diagnosis', 'Status'], patients.map(p => [p.uhid, p.name, String(p.age), p.gender, p.bloodGroup, p.ward, p.bed, p.doctor, p.diagnosis, p.status])) },
                                    { label: 'Staff', icon: 'badge', onClick: () => exportCSV('staff', ['ID', 'Name', 'Role', 'Department', 'Shift', 'Phone', 'Join Date', 'Status'], staff.map(s => [s.id, s.name, s.role, s.department, s.shift, s.phone, s.joinDate, s.status])) },
                                    { label: 'Pharmacy', icon: 'medication', onClick: () => exportCSV('pharmacy', ['ID', 'Name', 'Generic', 'Category', 'Stock', 'Unit', 'Reorder Level', 'Price', 'Expiry', 'Supplier', 'Batch'], drugs.map(d => [d.id, d.name, d.generic, d.category, String(d.stock), d.unit, String(d.reorderLevel), String(d.price), d.expiry, d.supplier, d.batchNo])) },
                                    { label: 'Admins', icon: 'admin_panel_settings', onClick: () => exportCSV('admins', ['ID', 'Name', 'Email', 'Role', 'Status', 'Joined'], admins.map(a => [a.id, a.name, a.email, a.role, a.status, a.joinDate])) },
                                ].map(item => (
                                    <button key={item.label} onClick={item.onClick}
                                        className="flex items-center gap-2 p-3 bg-gray-50 hover:bg-primary-light rounded-xl border border-border-light text-sm font-medium text-text-main hover:text-primary transition-colors">
                                        <span className="material-icons-outlined text-lg">{item.icon}</span>{item.label}
                                        <span className="material-icons-outlined text-sm ml-auto text-text-muted">download</span>
                                    </button>
                                ))}
                            </div>
                        </div>

                    </div>
                )}
            

            {/* Admin Add/Edit Modal */}
            <Modal
                open={showAdminForm}
                onClose={() => setShowAdminForm(false)}
                title={editingAdmin ? `Edit User: ${adminForm.name}` : 'Add User Admission'}
                size={editingAdmin ? 'md' : 'lg'}
                footer={editingAdmin ? (
                    <>
                        {((isSuperAdmin && editingAdmin.id !== currentUser?.id) || (currentUser?.role === 'Admin' && editingAdmin.role !== 'Super Admin' && editingAdmin.id !== currentUser?.id)) && (
                            <Button
                                onClick={(e) => { e.stopPropagation(); setShowAdminForm(false); setDeleteAdminTarget(editingAdmin); }}
                                variant="ghost"
                                size="sm"
                                className="mr-auto text-xs font-bold text-red-500 hover:bg-red-50 flex items-center gap-1.5"
                            >
                                <span className="material-icons-outlined text-base">delete_forever</span>
                                Delete User
                            </Button>
                        )}
                        <Button variant="secondary" onClick={() => setShowAdminForm(false)}>Cancel</Button>
                        <Button onClick={handleSaveAdmin} isLoading={savingAction === 'admin'} loadingLabel={editingAdmin ? 'Updating user' : 'Adding user'} className="shadow-lg shadow-primary/20">{editingAdmin ? 'Update Profile' : 'Add User'}</Button>
                    </>
                ) : undefined}
            >
                {editingAdmin ? (
                    <div className="space-y-5">
                        <div className="rounded-xl border border-border-light bg-slate-50 p-4">
                            <p className="text-xs font-semibold text-slate-600">Editing user account: <span className="font-bold text-slate-900">{editingAdmin.id}</span></p>
                            {editingAdmin.staffId && <p className="text-xs text-slate-500 mt-1">Linked Staff ID: {editingAdmin.staffId}</p>}
                            <p className="text-xs text-slate-500 mt-1">Login ID: {editingAdmin.username || editingAdmin.email}</p>
                        </div>
                        <div className="rounded-xl border border-border-light bg-white p-4 space-y-4">
                            <FormRow cols={2}>
                                <FormField label="Full Name" required error={errors.name}>
                                    <FormInput value={adminForm.name} onChange={e => updateAdminField('name', e.target.value)} onBlur={() => validate('name', adminForm.name)} error={!!errors.name} />
                                </FormField>
                                <FormField label="Username">
                                    <FormInput value={adminForm.username || ''} onChange={e => updateAdminField('username', e.target.value)} placeholder="username" />
                                </FormField>
                            </FormRow>
                            <FormRow cols={2}>
                                <FormField label="Email Address" required error={errors.email}>
                                    <FormInput type="email" value={adminForm.email} onChange={e => updateAdminField('email', e.target.value)} onBlur={() => validate('email', adminForm.email)} icon="email" error={!!errors.email} />
                                </FormField>
                                <FormField label="Department">
                                    <FormSelect
                                        value={adminForm.department || ''}
                                        onChange={e => updateAdminField('department', e.target.value)}
                                        options={[
                                            { value: '', label: 'Unassigned' },
                                            ...departments.map(d => ({ value: d.name, label: d.name }))
                                        ]}
                                    />
                                </FormField>
                            </FormRow>
                            <FormRow cols={3}>
                                <FormField label="Access Profile">
                                    <FormSelect
                                        value={adminForm.role}
                                        onChange={e => updateAdminField('role', e.target.value as AdminUser['role'])}
                                        options={editableRoleOptions.map(r => ({ value: r, label: getRoleDisplayLabel(r) }))}
                                    />
                                </FormField>
                                <FormField label="Account Status">
                                    <FormSelect value={adminForm.status} onChange={e => updateAdminField('status', e.target.value as AdminUser['status'])} options={[{ value: 'active', label: 'Active' }, { value: 'inactive', label: 'Inactive' }]} />
                                </FormField>
                            </FormRow>
                            {canViewCurrentPasswords && (
                                <div className="rounded-xl border border-violet-100 bg-violet-50/60 p-4">
                                    <div className="flex items-start justify-between gap-3">
                                        <div>
                                            <p className="text-xs font-black uppercase tracking-wider text-violet-700">Current Password</p>
                                            <p className="mt-1 text-xs text-violet-700/80">Super Admin can view the live password saved for this account.</p>
                                        </div>
                                        <Button variant="secondary" onClick={() => void copySecret('Current password', editingAdmin.password)} className="shrink-0">
                                            Copy
                                        </Button>
                                    </div>
                                    <div className="mt-3 rounded-lg border border-violet-200 bg-white px-3 py-2 font-mono text-sm font-semibold text-slate-900">
                                        {editingAdmin.password || 'No password stored yet. Reset or change the password once to sync it here.'}
                                    </div>
                                </div>
                            )}
                            <FormField label={canViewCurrentPasswords ? 'Change Password' : 'System Password'} error={errors.password}>
                                <FormInput type="text" value={adminForm.password} onChange={e => updateAdminField('password', e.target.value)} onBlur={() => validate('password', adminForm.password)} placeholder={canViewCurrentPasswords ? 'Enter a new password to replace the current one' : 'Leave blank to keep current password'} icon="lock" error={!!errors.password} />
                            </FormField>
                        </div>
                        <div className="rounded-xl border border-border-light bg-white p-4">
                            <h4 className="text-sm font-semibold text-text-main mb-3">Access Preview</h4>
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                                {Object.entries(state.globalPermissions?.[resolvePermissionProfile(adminForm.role)] || DEFAULT_ROLE_PERMISSIONS[resolvePermissionProfile(adminForm.role)]).map(([mod, level]) => (
                                    <div key={mod} className="flex items-center justify-between p-2.5 rounded-lg border border-border-light bg-slate-50">
                                        <span className="text-xs font-semibold text-text-main capitalize">{mod}</span>
                                        <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded-full bg-blue-100 text-blue-700">{level}</span>
                                    </div>
                                ))}
                            </div>
                        </div>
                    </div>
                ) : (
                    <AdminAdmissionWizard onCancel={() => setShowAdminForm(false)} onSuccess={() => setShowAdminForm(false)} />
                )}
            </Modal>
            <Modal
                open={!!passwordResetTarget}
                onClose={() => {
                    setPasswordResetTarget(null);
                    setPasswordResetForm({ password: '', confirmPassword: '' });
                }}
                title={passwordResetTarget ? `Reset Password: ${passwordResetTarget.name}` : 'Reset Password'}
                size="sm"
                footer={<><Button variant="secondary" onClick={() => { setPasswordResetTarget(null); setPasswordResetForm({ password: '', confirmPassword: '' }); }} disabled={savingAction === 'password'}>Cancel</Button><Button onClick={handleResetPassword} isLoading={savingAction === 'password'} loadingLabel="Applying reset">Apply Reset</Button></>}
            >
                <div className="space-y-4">
                    <div className="rounded-xl border border-border-light bg-slate-50 p-4 text-sm text-slate-600">
                        Set a temporary password for this user. They will be asked to change it after they log in with the reset password.
                    </div>
                    <FormField label="Temporary Password" required>
                        <FormInput type="password" value={passwordResetForm.password} onChange={e => setPasswordResetForm(current => ({ ...current, password: e.target.value }))} autoComplete="new-password" placeholder="Temporary password" icon="vpn_key" />
                    </FormField>
                    <FormField label="Confirm Temporary Password" required>
                        <FormInput type="password" value={passwordResetForm.confirmPassword} onChange={e => setPasswordResetForm(current => ({ ...current, confirmPassword: e.target.value }))} autoComplete="new-password" placeholder="Confirm temporary password" icon="verified_user" />
                    </FormField>
                    <div className="flex justify-end">
                        <button
                            type="button"
                            onClick={() => {
                                const generated = `Hitas@${Math.random().toString(36).slice(-6).toUpperCase()}`;
                                setPasswordResetForm({ password: generated, confirmPassword: generated });
                            }}
                            className="text-sm font-semibold text-primary hover:text-primary-dark"
                        >
                            Generate temporary password
                        </button>
                    </div>
                </div>
            </Modal>
            {/* Permissions Override Modal */}
            <Modal open={!!editingPermissionsUser} onClose={() => setEditingPermissionsUser(null)} title={`Override Permissions: ${editingPermissionsUser?.name}`} size="md"
                footer={<><Button variant="secondary" onClick={() => setEditingPermissionsUser(null)} disabled={savingAction === 'permissions'}>Cancel</Button><Button onClick={handleSavePermissions} isLoading={savingAction === 'permissions'} loadingLabel="Saving permissions">Save Permissions</Button></>}>
                <div className="space-y-6">
                    <p className="text-sm text-text-muted">Customize module access for this specific user. These settings will override their default access profile (<span className="font-semibold text-text-main">{editingPermissionsUser ? getRoleDisplayLabel(resolvePermissionProfile(editingPermissionsUser.role)) : ''}</span>).</p>
                    <div className="grid grid-cols-2 gap-x-8 gap-y-4">
                        {PERMISSION_MODULES.map(({ key: module, label, icon }) => {
                            const defaultPerm = editingPermissionsUser ? DEFAULT_ROLE_PERMISSIONS[resolvePermissionProfile(editingPermissionsUser.role)][module] : 'none';
                            const currentPerm = permissionsForm[module] !== undefined ? permissionsForm[module] : defaultPerm;
                            const isOverridden = permissionsForm[module] !== undefined && permissionsForm[module] !== defaultPerm;

                            return (
                                <div key={module} className="border-b border-border-light pb-3">
                                    <div className="flex items-center justify-between mb-2">
                                        <div className="flex flex-col">
                                            <span className="text-sm font-semibold text-text-main flex items-center gap-1.5">
                                                <span className="material-icons-outlined text-[15px] text-text-muted">{icon}</span>
                                                {label}
                                            </span>
                                            {isOverridden && <span className="text-[10px] font-bold text-amber-600">OVERRIDDEN</span>}
                                        </div>
                                    </div>
                                    <FormSelect
                                        value={currentPerm}
                                        onChange={(e) => setPermissionsForm(prev => ({ ...prev, [module]: e.target.value as PermissionLevel }))}
                                        options={[
                                            { value: 'none', label: 'None' },
                                            { value: 'view', label: 'View Only' },
                                            { value: 'order', label: 'Order Only (Add)' },
                                            { value: 'edit', label: 'View & Edit' },
                                            { value: 'full', label: 'Full Access (Delete)' }
                                        ]}
                                    />
                                    <div className="mt-1 flex justify-between items-center text-[10px]">
                                        <span className="text-gray-400">Default: <span className="font-medium">{defaultPerm}</span></span>
                                        {isOverridden && (
                                            <button onClick={() => {
                                                const next = { ...permissionsForm };
                                                delete next[module];
                                                setPermissionsForm(next);
                                            }} className="text-primary hover:underline font-medium">Reset to Default</button>
                                        )}
                                    </div>
                                </div>
                            );
                        })}
                    </div>
                </div>
            </Modal>

            <ConfirmDialog open={!!deleteAdminTarget} onClose={() => setDeleteAdminTarget(null)} onConfirm={() => { void (async () => { if (!deleteAdminTarget) return; try { await deleteUser(deleteAdminTarget.id); skipNextBackendStateSync(); dispatch({ type: 'DELETE_ADMIN', payload: deleteAdminTarget.id }); setDeleteAdminTarget(null); } catch (error) { addToast(error instanceof Error ? error.message : 'Unable to delete user.', 'error'); } })(); }} title="Delete User Completely" message={`Are you sure you want to permanently delete ${deleteAdminTarget?.name}? This will remove all their system access and role-based permissions.`} confirmLabel="Delete Completely" />
            <ConfirmDialog open={!!deleteDeptTarget} onClose={() => setDeleteDeptTarget(null)} onConfirm={() => { void (async () => { if (!deleteDeptTarget) return; try { await deleteDepartment(deleteDeptTarget.id); skipNextBackendStateSync(); dispatch({ type: 'DELETE_DEPARTMENT', payload: deleteDeptTarget.id }); setDeleteDeptTarget(null); } catch (error) { addToast(error instanceof Error ? error.message : 'Unable to delete department.', 'error'); } })(); }} title="Delete Department" message={`Are you sure you want to delete the "${deleteDeptTarget?.name}" department? This action will archive historical data linkage.`} confirmLabel="Delete Department" />

            {/* Global Role Permissions Modal */}
            <Modal open={!!editingRole} onClose={() => setEditingRole(null)} title={`Edit Default Permissions: ${editingRole}`} size="md"
                footer={<><Button variant="secondary" onClick={() => setEditingRole(null)} disabled={savingAction === 'role'}>Cancel</Button><Button isLoading={savingAction === 'role'} loadingLabel="Saving defaults" onClick={() => { void (async () => {
                    if (savingAction) return;
                    if (editingRole && currentUser) {
                        const permissionProfile = resolvePermissionProfile(editingRole);
                        try {
                            setSavingAction('role');
                            await updateGlobalPermissions(permissionProfile, rolePermissionsForm as unknown as Record<string, unknown>);
                            skipNextBackendStateSync();
                            dispatch({ type: 'UPDATE_GLOBAL_PERMISSIONS', payload: { role: permissionProfile, permissions: rolePermissionsForm as ModulePermissions } });
                            dispatch({ 
                                type: 'ADD_AUDIT_LOG', 
                                payload: {
                                    id: `LOG-${Date.now()}`,
                                    timestamp: new Date().toISOString(),
                                    userId: currentUser.id,
                                    userName: currentUser.name,
                                    action: 'Permission Update',
                                    module: 'RBAC',
                                    details: `Super Admin modified global default permissions for role: ${editingRole} (profile: ${permissionProfile})`,
                                    severity: 'warning'
                                }
                            });
                        } catch (error) {
                            addToast(error instanceof Error ? error.message : 'Unable to save default permissions.', 'error');
                            return;
                        } finally {
                            setSavingAction(null);
                        }
                    }
                    setEditingRole(null);
                })(); }}>Save Defaults</Button></>}>
                <div className="space-y-6">
                    <p className="text-sm text-text-muted">Set the default permission levels for the <span className="font-bold text-text-main">{editingRole}</span> role. Any user with this role will inherit these settings unless individually overridden.</p>
                    <div className="grid grid-cols-2 gap-x-8 gap-y-4">
                        {PERMISSION_MODULES.map(({ key: module, label }) => (
                            <div key={module} className="border-b border-border-light pb-2">
                                <span className="text-xs font-bold text-text-muted uppercase tracking-wider block mb-1.5">{label}</span>
                                <FormSelect
                                    value={rolePermissionsForm[module] || 'none'}
                                    onChange={(e) => setRolePermissionsForm(prev => ({ ...prev, [module]: e.target.value as PermissionLevel }))}
                                    options={[
                                        { value: 'none', label: 'None' },
                                        { value: 'view', label: 'View Only' },
                                        { value: 'order', label: 'Order Only (Add)' },
                                        { value: 'edit', label: 'View & Edit' },
                                        { value: 'full', label: 'Full Access' }
                                    ]}
                                />
                            </div>
                        ))}
                    </div>
                </div>
            </Modal>

            {/* Department Add/Edit Modal */}
            <Modal open={showDeptForm} onClose={() => { if (savingAction !== 'department') setShowDeptForm(false); }} title={editingDept ? 'Edit Department' : 'Register New Department'} size="sm"
                footer={<><Button variant="secondary" onClick={() => setShowDeptForm(false)} disabled={savingAction === 'department'}>Cancel</Button><Button onClick={handleSaveDept} isLoading={savingAction === 'department'} loadingLabel={editingDept ? 'Updating department' : 'Registering department'}>{editingDept ? 'Update' : 'Register'}</Button></>}>
                <div className="space-y-4">
                    <FormField label="Department Type">
                        <FormSelect value={deptForm.type} onChange={e => {
                            const newType = e.target.value as Department['type'];
                            setDeptForm(f => ({ ...f, type: newType, name: '' })); // Reset name when type changes to encourage using suggestions
                        }} options={[
                            { value: 'Clinical', label: 'Clinical' },
                            { value: 'Administrative', label: 'Administrative' },
                            { value: 'Support', label: 'Support' }
                        ]} />
                    </FormField>

                    <FormField label="Department Name" required>
                        <FormInput value={deptForm.name || ''} onChange={e => setDeptForm(f => ({ ...f, name: e.target.value }))} placeholder="e.g. Cardiology" />
                        <div className="mt-2 flex flex-wrap gap-1.5">
                            {SUGGESTED_DEPTS[deptForm.type || 'Clinical'].map(suggestion => (
                                <button
                                    key={suggestion}
                                    onClick={() => setDeptForm(f => ({ ...f, name: suggestion }))}
                                    className={`px-2 py-0.5 rounded-full text-[10px] font-bold transition-all border ${deptForm.name === suggestion ? 'bg-primary border-primary text-white scale-105' : 'bg-gray-50 border-gray-200 text-gray-500 hover:border-primary/40 hover:text-primary'}`}
                                >
                                    {suggestion}
                                </button>
                            ))}
                        </div>
                    </FormField>

                    <FormField label="Head of Department (HOD)">
                        <FormSelect value={deptForm.headId} onChange={e => setDeptForm(f => ({ ...f, headId: e.target.value }))} options={[
                            { value: '', label: 'None' },
                            ...staff.filter(s => {
                                if (deptForm.type === 'Clinical') return isDoctorScopedRole(s.role) || s.role === 'Head Nurse';
        if (deptForm.type === 'Administrative') return ['Admin', 'HR Manager', 'IT Manager', 'Receptionist', 'Front Desk'].includes(s.role);
                                if (deptForm.type === 'Support') return ['Biomedical Engineer', 'Ward In-charge', 'Admin'].includes(s.role);
                                return true;
                            }).map(s => ({ value: s.id, label: `${s.name} (${s.role})` }))
                        ]} />
                    </FormField>
                    
                    <FormField label="Location / Floor">
                        <FormInput value={deptForm.floor || ''} onChange={e => setDeptForm(f => ({ ...f, floor: e.target.value }))} icon="location_on" placeholder="e.g. Level 2, Wing B" />
                        <div className="mt-2 flex flex-wrap gap-1.5">
                            {COMMON_LOCATIONS.map(loc => (
                                <button
                                    key={loc}
                                    onClick={() => setDeptForm(f => ({ ...f, floor: loc }))}
                                    className={`px-2 py-0.5 rounded-full text-[10px] font-bold transition-all border ${deptForm.floor === loc ? 'bg-amber-100 border-amber-300 text-amber-700' : 'bg-gray-50 border-gray-200 text-gray-500 hover:border-amber-300 hover:text-amber-700'}`}
                                >
                                    {loc}
                                </button>
                            ))}
                        </div>
                    </FormField>

                    <FormField label="Phone Extension">
                        <FormInput value={deptForm.phoneExt || ''} onChange={e => setDeptForm(f => ({ ...f, phoneExt: e.target.value }))} icon="phone" placeholder="e.g. 102" />
                    </FormField>
                    <FormField label="Status">
                        <FormSelect value={deptForm.status} onChange={e => setDeptForm(f => ({ ...f, status: e.target.value as Department['status'] }))} options={[{ value: 'Active', label: 'Active' }, { value: 'Inactive', label: 'Inactive' }]} />
                    </FormField>
                </div>
            </Modal>
        </DashboardPageWrapper>
    );
}
