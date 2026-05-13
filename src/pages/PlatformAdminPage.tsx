import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import DashboardPageWrapper from '../components/layout/DashboardPageWrapper';
import ConfirmDialog from '../components/ui/ConfirmDialog';
import { ButtonBusyDots } from '../components/ui/Button';
import { skipNextBackendStateSync, useDataStore } from '../context/dataStore';
import { useToast } from '../components/ui/Toast';
import { DEFAULT_PLATFORM_MODULE_FLAGS, PLATFORM_MODULE_CATALOG } from '../config/platformModules';
import {
    bulkUpdatePlatformUsers,
    createPlatformTenant,
    createPlatformTenantAdmin,
    deletePlatformTenant,
    getPlatformTenants,
    getPlatformUsers,
    logoutFromBackend,
    updatePlatformTenant,
    updatePlatformTenantAdmin,
    type PlatformUserBulkAction,
    type PlatformTenantPayload
} from '../utils/api';
import { MAX_LOGO_UPLOAD_SIZE_BYTES, MAX_LOGO_UPLOAD_SIZE_LABEL, readFileAsDataUrl } from '../utils/mediaFiles';

type TenantStatus = 'active' | 'suspended' | 'deleted';

interface PlatformAdminUser {
    id: string;
    name: string;
    username?: string;
    email: string;
    password?: string;
    loginId?: string;
    role: string;
    status: 'active' | 'inactive' | 'archived';
    joinDate?: string;
    updatedAt?: string;
    tenantId?: string;
    tenantName?: string;
    tenantCode?: string;
    tenantStatus?: TenantStatus;
}

interface PlatformTenant extends PlatformTenantPayload {
    id: string;
    name: string;
    code: string;
    status: TenantStatus;
    seatLimit: number;
    bedLimit: number;
    contactName: string;
    contactPhone: string;
    contactEmail: string;
    gstin: string;
    logo: string;
    modules: Record<string, boolean>;
    adminUsers: PlatformAdminUser[];
    usage: {
        users: number;
        beds: number;
        patients: number;
        invoices: number;
        storageMb: number;
    };
}

const blankTenant = {
    name: '',
    code: '',
    contactName: '',
    contactPhone: '',
    contactEmail: '',
    gstin: '',
    logo: '',
    seatLimit: 5,
    bedLimit: 5,
    status: 'active' as TenantStatus,
    modules: { ...DEFAULT_PLATFORM_MODULE_FLAGS } as Record<string, boolean>
};

const blankAdmin = {
    name: '',
    email: '',
    password: '',
};

const normalizeTenant = (tenant: PlatformTenantPayload): PlatformTenant => ({
    id: String(tenant.id || ''),
    name: String(tenant.name || ''),
    code: String(tenant.code || ''),
    status: (tenant.status || 'active') as TenantStatus,
    seatLimit: Number(tenant.seatLimit || 5),
    bedLimit: Number(tenant.bedLimit || 5),
    contactName: String(tenant.contactName || ''),
    contactPhone: String(tenant.contactPhone || ''),
    contactEmail: String(tenant.contactEmail || ''),
    gstin: String(tenant.gstin || ''),
    logo: String(tenant.logo || ''),
    modules: { ...blankTenant.modules, ...(tenant.modules || {}) },
    adminUsers: Array.isArray((tenant as PlatformTenant).adminUsers) ? (tenant as PlatformTenant).adminUsers : [],
    usage: {
        users: Number((tenant as PlatformTenant).usage?.users || 0),
        beds: Number((tenant as PlatformTenant).usage?.beds || 0),
        patients: Number((tenant as PlatformTenant).usage?.patients || 0),
        invoices: Number((tenant as PlatformTenant).usage?.invoices || 0),
        storageMb: Number((tenant as PlatformTenant).usage?.storageMb || 0),
    }
});

const statusStyle: Record<TenantStatus, string> = {
    active: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    suspended: 'bg-amber-50 text-amber-700 border-amber-200',
    deleted: 'bg-rose-50 text-rose-700 border-rose-200',
};

export default function PlatformAdminPage() {
    const navigate = useNavigate();
    const { state, dispatch } = useDataStore();
    const { addToast } = useToast();
    const [tenants, setTenants] = useState<PlatformTenant[]>([]);
    const [users, setUsers] = useState<PlatformAdminUser[]>([]);
    const [selectedTenantId, setSelectedTenantId] = useState('');
    const [tenantForm, setTenantForm] = useState(blankTenant);
    const [adminForm, setAdminForm] = useState(blankAdmin);
    const [passwordReset, setPasswordReset] = useState<Record<string, string>>({});
    const [searchTerm, setSearchTerm] = useState('');
    const [userStatusFilter, setUserStatusFilter] = useState<'all' | PlatformAdminUser['status']>('active');
    const [tenantStatusFilter, setTenantStatusFilter] = useState<'all' | TenantStatus>('all');
    const [selectedUserKeys, setSelectedUserKeys] = useState<string[]>([]);
    const [bulkActionDialog, setBulkActionDialog] = useState<{ open: boolean; action: PlatformUserBulkAction | null }>({ open: false, action: null });
    const [deleteTenantDialog, setDeleteTenantDialog] = useState<{ open: boolean; tenant: PlatformTenant | null }>({ open: false, tenant: null });
    const [isLoading, setIsLoading] = useState(true);
    const [isSaving, setIsSaving] = useState(false);
    const tenantLogoInputRef = useRef<HTMLInputElement | null>(null);

    const selectedTenant = tenants.find((tenant) => tenant.id === selectedTenantId) || tenants[0];

    const loadPlatform = async () => {
        setIsLoading(true);
        try {
            const [tenantPayload, userPayload] = await Promise.all([getPlatformTenants(), getPlatformUsers()]);
            const normalized = tenantPayload.tenants.map(normalizeTenant).filter((tenant) => tenant.status !== 'deleted');
            setTenants(normalized);
            setUsers((userPayload.users as unknown as PlatformAdminUser[]) || []);
            setSelectedTenantId((current) => {
                if (current && normalized.some((tenant) => tenant.id === current)) return current;
                return normalized[0]?.id || '';
            });
        } catch (error) {
            addToast(error instanceof Error ? error.message : 'Unable to load platform admin data.', 'error');
        } finally {
            setIsLoading(false);
        }
    };

    useEffect(() => {
        loadPlatform();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    const filteredUsers = useMemo(() => {
        const query = searchTerm.trim().toLowerCase();
        return users.filter((user) => {
            const matchesQuery = !query || `${user.name} ${user.username || ''} ${user.email} ${user.tenantName} ${user.tenantCode} ${user.role}`.toLowerCase().includes(query);
            const matchesUserStatus = userStatusFilter === 'all' || user.status === userStatusFilter;
            const matchesTenantStatus = tenantStatusFilter === 'all' || (user.tenantStatus || 'active') === tenantStatusFilter;
            return matchesQuery && matchesUserStatus && matchesTenantStatus;
        });
    }, [searchTerm, tenantStatusFilter, userStatusFilter, users]);

    const activeUsersCount = users.filter((user) => user.status === 'active').length;
    const suspendedTenantUsersCount = users.filter((user) => user.tenantStatus === 'suspended').length;
    const selectedVisibleUsers = filteredUsers.filter((user) => selectedUserKeys.includes(`${user.tenantId}:${user.id}`) && user.tenantId);
    const allVisibleSelectableUsers = filteredUsers.filter((user) => user.tenantId);

    const getUserKey = (user: PlatformAdminUser) => `${user.tenantId}:${user.id}`;

    const bulkActionMeta: Record<PlatformUserBulkAction, { label: string; success: string; confirmLabel: string; message: string; danger?: boolean }> = {
        activate: {
            label: 'Activate Selected',
            success: 'users activated',
            confirmLabel: 'Activate Users',
            message: `This will activate ${selectedVisibleUsers.length} selected tenant users.`
        },
        suspend: {
            label: 'Suspend Selected',
            success: 'users suspended',
            confirmLabel: 'Suspend Users',
            message: `This will suspend ${selectedVisibleUsers.length} selected tenant users and revoke their active sessions.`
        },
        delete: {
            label: 'Archive Selected',
            success: 'users archived',
            confirmLabel: 'Archive Users',
            message: `This will archive ${selectedVisibleUsers.length} selected tenant users and revoke their active sessions.`,
            danger: true
        },
        'make-super-admin': {
            label: 'Make Super Admin',
            success: 'users promoted to super admin',
            confirmLabel: 'Promote Users',
            message: `This will promote ${selectedVisibleUsers.length} selected tenant users to the Super Admin role.`
        }
    };

    const copyValue = async (label: string, value?: string) => {
        if (!value) {
            addToast(`No ${label.toLowerCase()} available for this user.`, 'error');
            return;
        }
        try {
            await navigator.clipboard.writeText(value);
            addToast(`${label} copied.`, 'success');
        } catch {
            addToast(`Unable to copy ${label.toLowerCase()}.`, 'error');
        }
    };

    const generateTempPassword = () => `Hitas@${Math.random().toString(36).slice(-6).toUpperCase()}`;

    const handleTenantLogoSelected = async (file?: File) => {
        if (!file) return;
        if (file.size > MAX_LOGO_UPLOAD_SIZE_BYTES) {
            addToast(`Logo must be ${MAX_LOGO_UPLOAD_SIZE_LABEL} or smaller.`, 'error');
            return;
        }
        try {
            const dataUrl = await readFileAsDataUrl(file);
            setTenantForm((form) => ({
                ...form,
                logo: dataUrl
            }));
        } catch {
            addToast('Unable to read the selected logo file.', 'error');
        }
    };

    const jumpToTenant = (tenantId?: string) => {
        if (!tenantId) return;
        setSelectedTenantId(tenantId);
        window.scrollTo({ top: 0, behavior: 'smooth' });
    };

    const handleLogout = async () => {
        try {
            await logoutFromBackend();
        } catch {
            // Local logout still needs to work if the backend is unavailable.
        }
        dispatch({ type: 'LOGOUT_USER' });
        skipNextBackendStateSync();
        navigate('/login', { replace: true });
    };

    const saveTenant = async () => {
        if (!tenantForm.name.trim() || !tenantForm.code.trim()) {
            addToast('Hospital name and code are required.', 'error');
            return;
        }

        setIsSaving(true);
        try {
            const created = await createPlatformTenant(tenantForm);
            if (adminForm.name.trim() && adminForm.email.trim()) {
                await createPlatformTenantAdmin(String(created.id || ''), {
                    ...adminForm,
                    password: adminForm.password || 'ChangeMe123'
                });
            }
            await loadPlatform();
            setSelectedTenantId(String(created.id || ''));
            setTenantForm(blankTenant);
            setAdminForm(blankAdmin);
            addToast('Hospital created.', 'success');
        } catch (error) {
            addToast(error instanceof Error ? error.message : 'Unable to create hospital.', 'error');
        } finally {
            setIsSaving(false);
        }
    };

    const patchTenant = async (tenant: PlatformTenant, patch: PlatformTenantPayload) => {
        setIsSaving(true);
        try {
            await updatePlatformTenant(tenant.id, patch);
            await loadPlatform();
            addToast('Hospital updated.', 'success');
        } catch (error) {
            addToast(error instanceof Error ? error.message : 'Unable to update hospital.', 'error');
        } finally {
            setIsSaving(false);
        }
    };

    const removeTenant = async (tenant: PlatformTenant) => {
        setIsSaving(true);
        try {
            await deletePlatformTenant(tenant.id);
            setTenants((current) => {
                const nextTenants = current.filter((entry) => entry.id !== tenant.id);
                setSelectedTenantId((currentSelected) => currentSelected === tenant.id ? (nextTenants[0]?.id || '') : currentSelected);
                return nextTenants;
            });
            setUsers((current) => current.filter((user) => user.tenantId !== tenant.id));
            await loadPlatform();
            addToast('Hospital deleted.', 'success');
        } catch (error) {
            addToast(error instanceof Error ? error.message : 'Unable to delete hospital.', 'error');
        } finally {
            setIsSaving(false);
        }
    };

    const patchAdmin = async (admin: PlatformAdminUser, patch: Record<string, unknown>) => {
        const tenantId = admin.tenantId || selectedTenant?.id;
        if (!tenantId) return;
        setIsSaving(true);
        try {
            await updatePlatformTenantAdmin(tenantId, admin.id, patch);
            await loadPlatform();
            addToast('Tenant admin updated.', 'success');
        } catch (error) {
            addToast(error instanceof Error ? error.message : 'Unable to update tenant admin.', 'error');
        } finally {
            setIsSaving(false);
        }
    };

    const applyBulkUserAction = async () => {
        if (!bulkActionDialog.action || !selectedVisibleUsers.length) return;
        setIsSaving(true);
        try {
            const result = await bulkUpdatePlatformUsers(
                bulkActionDialog.action,
                selectedVisibleUsers.map((user) => ({
                    tenantId: String(user.tenantId || ''),
                    userId: user.id
                }))
            );
            await loadPlatform();
            setSelectedUserKeys([]);
            setBulkActionDialog({ open: false, action: null });
            addToast(`${result.updatedCount} ${bulkActionMeta[bulkActionDialog.action].success}.`, 'success');
        } catch (error) {
            addToast(error instanceof Error ? error.message : 'Unable to update selected users.', 'error');
        } finally {
            setIsSaving(false);
        }
    };

    return (
        <DashboardPageWrapper>
            <div className="h-screen overflow-y-auto overflow-x-hidden bg-slate-100 px-4 py-5 text-slate-900 md:px-8">
                <div className="mx-auto max-w-[1480px] space-y-6 pb-8">
                    <header className="overflow-hidden rounded-2xl border border-slate-200 bg-white px-5 py-5 shadow-sm">
                        <div className="grid gap-5 lg:grid-cols-[minmax(0,1.25fr)_360px] lg:items-center">
                            <div className="flex min-w-0 items-start gap-4">
                                <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-slate-950 text-white">
                                    <span className="material-icons-outlined text-3xl">admin_panel_settings</span>
                                </div>
                                <div className="min-w-0">
                                    <p className="text-xs font-black uppercase tracking-[0.22em] text-slate-500">Hitas Platform</p>
                                    <h1 className="mt-1 text-2xl font-black tracking-tight text-slate-950">Institution Super Admin</h1>
                                    <p className="mt-1 max-w-[720px] text-sm font-semibold text-slate-500">
                                        Create hospitals, manage tenant admins, and keep shared institution operations organized from one place.
                                    </p>
                                    <div className="mt-4 flex flex-wrap items-center gap-3">
                                        <div className="rounded-xl bg-slate-100 px-4 py-2 text-right">
                                            <p className="text-xs font-black uppercase tracking-wide text-slate-500">Signed in</p>
                                            <p className="text-sm font-black text-slate-900">{state.currentUser?.email || 'platform'}</p>
                                        </div>
                                        <button
                                            type="button"
                                            onClick={handleLogout}
                                            className="flex h-11 items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 text-sm font-black text-slate-700 transition hover:bg-slate-50"
                                        >
                                            <span className="material-icons-outlined text-lg">logout</span>
                                            Logout
                                        </button>
                                    </div>
                                </div>
                            </div>
                            <PlatformHeroCard />
                        </div>
                    </header>

                    <section className="grid gap-4 md:grid-cols-4">
                        <MetricCard label="Tenants" value={tenants.length} icon="domain" />
                        <MetricCard label="Active Tenants" value={tenants.filter((tenant) => tenant.status === 'active').length} icon="verified" />
                        <MetricCard label="Suspended" value={tenants.filter((tenant) => tenant.status === 'suspended').length} icon="pause_circle" />
                        <MetricCard label="Users" value={users.length} icon="group" />
                    </section>

                    <section className="grid gap-6 xl:grid-cols-[360px_minmax(0,1fr)]">
                        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                            <div className="mb-4 flex items-center justify-between gap-3">
                                <div>
                                    <h2 className="text-lg font-black text-slate-900">Create Hospital</h2>
                                    <p className="text-sm text-slate-500">One place for hospital setup, modules, and the first tenant admin.</p>
                                </div>
                                <span className="material-icons-outlined text-[var(--color-primary)]">add_business</span>
                            </div>
                            <div className="grid gap-3">
                                <TextInput label="Hospital name" value={tenantForm.name} onChange={(value) => setTenantForm((form) => ({ ...form, name: value }))} />
                                <TextInput label="Hospital code" value={tenantForm.code} onChange={(value) => setTenantForm((form) => ({ ...form, code: value.toUpperCase() }))} />
                                <TextInput label="Contact name" value={tenantForm.contactName} onChange={(value) => setTenantForm((form) => ({ ...form, contactName: value }))} />
                                <TextInput label="Contact phone" value={tenantForm.contactPhone} onChange={(value) => setTenantForm((form) => ({ ...form, contactPhone: value }))} />
                                <TextInput label="Contact email" value={tenantForm.contactEmail} onChange={(value) => setTenantForm((form) => ({ ...form, contactEmail: value }))} />
                                <TextInput label="GSTIN" value={tenantForm.gstin} onChange={(value) => setTenantForm((form) => ({ ...form, gstin: value.toUpperCase() }))} />
                                <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4">
                                    <div className="flex items-start gap-4">
                                        <div className="flex h-24 w-24 items-center justify-center overflow-hidden rounded-2xl border-2 border-dashed border-slate-200 bg-white">
                                            {tenantForm.logo ? (
                                                <img src={tenantForm.logo} alt="Hospital logo preview" className="h-full w-full object-contain p-2" />
                                            ) : (
                                                <span className="material-icons-outlined text-3xl text-slate-300">add_photo_alternate</span>
                                            )}
                                        </div>
                                        <div className="min-w-0 flex-1">
                                            <p className="text-sm font-black text-slate-900">Hospital Logo</p>
                                            <p className="mt-1 text-xs font-semibold text-slate-500">Upload the logo once. PNG, JPG, SVG, or WebP up to {MAX_LOGO_UPLOAD_SIZE_LABEL}.</p>
                                            <div className="mt-3 flex flex-wrap items-center gap-2">
                                                <button
                                                    type="button"
                                                    onClick={() => tenantLogoInputRef.current?.click()}
                                                    className="flex h-10 items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 text-sm font-black text-slate-700 transition hover:bg-slate-100"
                                                >
                                                    <span className="material-icons-outlined text-lg">upload</span>
                                                    Upload Logo
                                                </button>
                                                {tenantForm.logo && (
                                                    <button
                                                        type="button"
                                                        onClick={() => setTenantForm((form) => ({ ...form, logo: '' }))}
                                                        className="text-xs font-black uppercase tracking-wide text-rose-600 transition hover:text-rose-700"
                                                    >
                                                        Remove Logo
                                                    </button>
                                                )}
                                            </div>
                                            <input
                                                ref={tenantLogoInputRef}
                                                type="file"
                                                accept="image/*"
                                                className="hidden"
                                                onChange={(event) => {
                                                    handleTenantLogoSelected(event.target.files?.[0]);
                                                    event.target.value = '';
                                                }}
                                            />
                                        </div>
                                    </div>
                                </div>
                                <div className="grid gap-3 sm:grid-cols-2">
                                    <NumberInput label="Seat limit" value={tenantForm.seatLimit} onChange={(value) => setTenantForm((form) => ({ ...form, seatLimit: value }))} />
                                    <NumberInput label="Bed limit" value={tenantForm.bedLimit} onChange={(value) => setTenantForm((form) => ({ ...form, bedLimit: value }))} />
                                </div>
                                <ModuleToggleGrid modules={tenantForm.modules} onChange={(key, value) => setTenantForm((form) => ({ ...form, modules: { ...form.modules, [key]: value } }))} />

                                <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4">
                                    <div className="mb-3">
                                        <h3 className="text-sm font-black text-slate-900">Tenant Admin</h3>
                                        <p className="text-xs font-semibold text-slate-500">Optional while creating the hospital.</p>
                                    </div>
                                    <div className="grid gap-3">
                                        <TextInput label="Admin name" name="tenantAdminName" autoComplete="name" value={adminForm.name} onChange={(value) => setAdminForm((form) => ({ ...form, name: value }))} />
                                        <TextInput label="Admin email" type="email" name="tenantAdminEmail" autoComplete="email" spellCheck={false} value={adminForm.email} onChange={(value) => setAdminForm((form) => ({ ...form, email: value }))} />
                                        <TextInput label="Temp password" type="password" name="tenantAdminPassword" autoComplete="new-password" spellCheck={false} value={adminForm.password} onChange={(value) => setAdminForm((form) => ({ ...form, password: value }))} />
                                    </div>
                                </div>

                                <button
                                    type="button"
                                    onClick={saveTenant}
                                    disabled={isSaving}
                                    aria-busy={isSaving || undefined}
                                    className={`mt-2 flex h-11 items-center justify-center gap-2 rounded-xl bg-[var(--color-primary)] px-4 text-sm font-black text-white transition hover:brightness-95 disabled:opacity-60 ${isSaving ? 'btn-busy' : ''}`}
                                >
                                    {!isSaving && <span className="material-icons-outlined text-lg">add</span>}
                                    {isSaving ? 'Creating hospital' : 'Create Hospital'}
                                    {isSaving && <ButtonBusyDots />}
                                </button>
                            </div>
                        </div>

                        <div className="space-y-6">
                            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                                <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                                    <div>
                                        <h2 className="text-lg font-black text-slate-900">Hospital List</h2>
                                        <p className="text-sm text-slate-500">Simple hospital cards with direct status actions.</p>
                                    </div>
                                    {isLoading && <span className="inline-flex items-center gap-2 text-sm font-bold text-slate-500"><span className="btn-busy inline-flex" aria-hidden="true"></span>Loading hospitals<ButtonBusyDots /></span>}
                                </div>
                                <div className="grid gap-3">
                                    {tenants.map((tenant) => (
                                        <div
                                            key={tenant.id}
                                            className={`rounded-2xl border p-4 transition ${selectedTenant?.id === tenant.id ? 'border-[var(--color-primary)] bg-[var(--color-primary-light)]' : 'border-slate-200 bg-white hover:border-slate-300'}`}
                                        >
                                            <button
                                                type="button"
                                                onClick={() => setSelectedTenantId(tenant.id)}
                                                className="w-full text-left"
                                            >
                                                <div className="flex flex-wrap items-start justify-between gap-3">
                                                    <div className="min-w-0">
                                                        <div className="flex flex-wrap items-center gap-2">
                                                            <h3 className="text-base font-black text-slate-900">{tenant.name}</h3>
                                                            <span className="rounded-lg bg-slate-100 px-2 py-1 text-xs font-black text-slate-600">{tenant.code}</span>
                                                            <span className={`rounded-lg border px-2 py-1 text-xs font-black capitalize ${statusStyle[tenant.status]}`}>{tenant.status}</span>
                                                        </div>
                                                        <p className="mt-1 text-sm text-slate-500">{tenant.contactEmail || tenant.contactPhone || 'No contact added'}</p>
                                                    </div>
                                                    <div className="grid grid-cols-5 gap-2 text-center">
                                                        <TinyStat label="Seats" value={`${tenant.usage.users}/${tenant.seatLimit}`} />
                                                        <TinyStat label="Beds" value={`${tenant.usage.beds || 0}/${tenant.bedLimit}`} />
                                                        <TinyStat label="Patients" value={tenant.usage.patients} />
                                                        <TinyStat label="Invoices" value={tenant.usage.invoices} />
                                                        <TinyStat label="Modules" value={Object.values(tenant.modules || {}).filter(Boolean).length} />
                                                    </div>
                                                </div>
                                            </button>
                                            <div className="mt-3 grid grid-cols-3 gap-2">
                                                <ActionButton icon="check_circle" label="Activate" onClick={() => patchTenant(tenant, { status: 'active' })} disabled={tenant.status === 'active'} />
                                                <ActionButton icon="pause_circle" label="Suspend" onClick={() => patchTenant(tenant, { status: 'suspended' })} disabled={tenant.status === 'suspended'} />
                                                <ActionButton icon="delete" label="Delete" onClick={() => setDeleteTenantDialog({ open: true, tenant })} danger />
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            </div>

                            {selectedTenant ? (
                                <TenantProfileEditor
                                    tenant={selectedTenant}
                                    isSaving={isSaving}
                                    onSave={(patch) => patchTenant(selectedTenant, patch)}
                                    onDelete={() => setDeleteTenantDialog({ open: true, tenant: selectedTenant })}
                                />
                            ) : (
                                <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center shadow-sm">
                                    <span className="material-icons-outlined text-4xl text-slate-300">domain_disabled</span>
                                    <h2 className="mt-3 text-lg font-black text-slate-900">No hospitals selected</h2>
                                    <p className="mt-1 text-sm font-semibold text-slate-500">Create a hospital to edit tenant profile details, limits, contact information, and module access.</p>
                                </div>
                            )}
                        </div>
                    </section>

                    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                            <div>
                                <h2 className="text-lg font-black text-slate-900">All Users Across Tenants</h2>
                                <p className="text-sm text-slate-500">Search tenant admins across every hospital and take quick actions.</p>
                            </div>
                            <div className="flex flex-wrap items-center gap-3">
                                <div className="rounded-xl bg-slate-100 px-4 py-2">
                                    <p className="text-[11px] font-black uppercase tracking-wide text-slate-500">Visible Scope</p>
                                    <p className="text-sm font-black text-slate-900">{filteredUsers.length} / {users.length} users</p>
                                </div>
                                <input
                                    value={searchTerm}
                                    onChange={(event) => setSearchTerm(event.target.value)}
                                    placeholder="Search users, username, email, tenant, role"
                                    className="h-11 min-w-[260px] rounded-xl border border-slate-200 px-4 text-sm font-semibold outline-none focus:border-[var(--color-primary)]"
                                />
                            </div>
                        </div>
                        <div className="mb-4 grid gap-3 lg:grid-cols-[minmax(0,1fr)_180px_180px_auto]">
                            <div className="grid gap-3 sm:grid-cols-3">
                                <MetricRibbon label="Active users" value={activeUsersCount} tone="emerald" />
                                <MetricRibbon label="Archived users" value={users.filter((user) => user.status === 'archived').length} tone="rose" />
                                <MetricRibbon label="Users in suspended tenants" value={suspendedTenantUsersCount} tone="amber" />
                            </div>
                            <SelectInput label="User status" value={userStatusFilter} onChange={(value) => setUserStatusFilter(value as 'all' | PlatformAdminUser['status'])} options={[
                                { value: 'all', label: 'All users' },
                                { value: 'active', label: 'Active' },
                                { value: 'inactive', label: 'Inactive' },
                                { value: 'archived', label: 'Archived' }
                            ]} />
                            <SelectInput label="Tenant status" value={tenantStatusFilter} onChange={(value) => setTenantStatusFilter(value as 'all' | TenantStatus)} options={[
                                { value: 'all', label: 'All tenants' },
                                { value: 'active', label: 'Active' },
                                { value: 'suspended', label: 'Suspended' },
                                { value: 'deleted', label: 'Deleted' }
                            ]} />
                            <button
                                type="button"
                                onClick={() => {
                                    setSearchTerm('');
                                    setUserStatusFilter('active');
                                    setTenantStatusFilter('all');
                                }}
                                className="mt-5 flex h-11 items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 text-sm font-black text-slate-700 transition hover:bg-slate-50"
                            >
                                <span className="material-icons-outlined text-lg">restart_alt</span>
                                Clear Filters
                            </button>
                            <button
                                type="button"
                                onClick={() => setSelectedUserKeys(
                                    selectedVisibleUsers.length === allVisibleSelectableUsers.length
                                        ? []
                                        : allVisibleSelectableUsers.map(getUserKey)
                                )}
                                disabled={!allVisibleSelectableUsers.length || isSaving}
                                className="mt-5 flex h-11 items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 text-sm font-black text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
                            >
                                <span className="material-icons-outlined text-lg">{selectedVisibleUsers.length === allVisibleSelectableUsers.length ? 'deselect' : 'select_all'}</span>
                                {selectedVisibleUsers.length === allVisibleSelectableUsers.length ? 'Clear Selection' : 'Select Visible Users'}
                            </button>
                        </div>
                        <div className="mb-4 flex flex-wrap items-center gap-2 rounded-2xl border border-slate-200 bg-slate-50 p-3">
                            <div className="mr-2 rounded-xl bg-white px-3 py-2 text-sm font-black text-slate-900 shadow-sm">
                                {selectedVisibleUsers.length} selected
                            </div>
                            <ActionButton
                                icon="check_circle"
                                label={bulkActionMeta.activate.label}
                                onClick={() => setBulkActionDialog({ open: true, action: 'activate' })}
                                disabled={!selectedVisibleUsers.length || isSaving}
                            />
                            <ActionButton
                                icon="pause_circle"
                                label={bulkActionMeta.suspend.label}
                                onClick={() => setBulkActionDialog({ open: true, action: 'suspend' })}
                                disabled={!selectedVisibleUsers.length || isSaving}
                            />
                            <ActionButton
                                icon="shield"
                                label={bulkActionMeta['make-super-admin'].label}
                                onClick={() => setBulkActionDialog({ open: true, action: 'make-super-admin' })}
                                disabled={!selectedVisibleUsers.length || isSaving}
                            />
                            <ActionButton
                                icon="archive"
                                label={bulkActionMeta.delete.label}
                                onClick={() => setBulkActionDialog({ open: true, action: 'delete' })}
                                disabled={!selectedVisibleUsers.length || isSaving}
                                danger
                            />
                        </div>
                        <div className="overflow-x-auto">
                            <table className="w-full min-w-[1380px] text-left text-sm">
                                <thead>
                                    <tr className="border-b border-slate-200 text-xs font-black uppercase tracking-wide text-slate-500">
                                        <th className="py-3">
                                            <input
                                                type="checkbox"
                                                checked={allVisibleSelectableUsers.length > 0 && selectedVisibleUsers.length === allVisibleSelectableUsers.length}
                                                onChange={() => setSelectedUserKeys(
                                                    selectedVisibleUsers.length === allVisibleSelectableUsers.length
                                                        ? []
                                                        : allVisibleSelectableUsers.map(getUserKey)
                                                )}
                                                className="h-4 w-4 accent-[var(--color-primary)]"
                                            />
                                        </th>
                                        <th className="py-3">User</th>
                                        <th className="py-3">Username</th>
                                        <th className="py-3">Email</th>
                                        <th className="py-3">Tenant</th>
                                        <th className="py-3">Role</th>
                                        <th className="py-3">User Status</th>
                                        <th className="py-3">Tenant Status</th>
                                        <th className="py-3">Actions</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {filteredUsers.map((user) => (
                                        <tr key={`${user.tenantId}-${user.id}`} className="border-b border-slate-100">
                                            <td className="py-3">
                                                <input
                                                    type="checkbox"
                                                    checked={selectedUserKeys.includes(getUserKey(user))}
                                                    onChange={() => setSelectedUserKeys((current) => (
                                                        current.includes(getUserKey(user))
                                                            ? current.filter((key) => key !== getUserKey(user))
                                                            : [...current, getUserKey(user)]
                                                    ))}
                                                    className="h-4 w-4 accent-[var(--color-primary)]"
                                                />
                                            </td>
                                            <td className="py-3">
                                                <p className="font-black text-slate-900">{user.name}</p>
                                                <p className="text-xs font-semibold text-slate-400">Joined {user.joinDate || 'Recently'}</p>
                                            </td>
                                            <td className="py-3">
                                                <p className="font-mono text-sm font-bold text-slate-800">{user.username || '-'}</p>
                                                <button type="button" onClick={() => copyValue('Username', user.username)} className="mt-1 text-xs font-black text-primary transition hover:text-primary-dark">
                                                    Copy username
                                                </button>
                                            </td>
                                            <td className="py-3">
                                                <p className="font-mono text-sm font-bold text-slate-800">{user.email}</p>
                                                <button type="button" onClick={() => copyValue('Email', user.email)} className="mt-1 text-xs font-black text-primary transition hover:text-primary-dark">
                                                    Copy email
                                                </button>
                                            </td>
                                            <td className="py-3 font-bold text-slate-700">{user.tenantName} <span className="text-slate-400">({user.tenantCode})</span></td>
                                            <td className="py-3 text-slate-600">{user.role}</td>
                                            <td className="py-3">
                                                <span className="rounded-lg bg-slate-100 px-2 py-1 text-xs font-black capitalize text-slate-700">{user.status}</span>
                                            </td>
                                            <td className="py-3">
                                                <span className={`rounded-lg border px-2 py-1 text-xs font-black capitalize ${statusStyle[user.tenantStatus || 'active']}`}>{user.tenantStatus || 'active'}</span>
                                            </td>
                                            <td className="py-3">
                                                <div className="grid gap-2">
                                                    <div className="grid gap-2 md:grid-cols-2 xl:grid-cols-5">
                                                        <ActionButton icon="apartment" label="Open Tenant" onClick={() => jumpToTenant(user.tenantId)} />
                                                        <ActionButton icon="check_circle" label="Activate" onClick={() => patchAdmin(user, { status: 'active' })} disabled={user.status === 'active' || isSaving} />
                                                        <ActionButton icon="pause_circle" label="Suspend" onClick={() => patchAdmin(user, { status: 'inactive' })} disabled={user.status === 'inactive' || isSaving} />
                                                        <ActionButton icon="shield" label="Super Admin" onClick={() => patchAdmin(user, { role: 'Super Admin' })} disabled={user.role === 'Super Admin' || isSaving} />
                                                        <ActionButton icon="archive" label="Archive" onClick={() => patchAdmin(user, { status: 'archived' })} danger disabled={user.status === 'archived' || isSaving} />
                                                    </div>
                                                    <div className="grid gap-2 md:grid-cols-[minmax(0,1fr)_auto]">
                                                        <input
                                                            value={user.password || ''}
                                                            readOnly
                                                            placeholder="Current password unavailable"
                                                            className="min-w-0 h-10 rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm font-semibold outline-none"
                                                        />
                                                        <ActionButton icon="content_copy" label="Copy Password" onClick={() => copyValue('Current password', user.password)} />
                                                    </div>
                                                    <div className="grid gap-2 md:grid-cols-[minmax(0,1fr)_auto]">
                                                        <input
                                                            value={passwordReset[user.id] || ''}
                                                            onChange={(event) => setPasswordReset((current) => ({ ...current, [user.id]: event.target.value }))}
                                                            placeholder="Reset password"
                                                            className="min-w-0 h-10 rounded-xl border border-slate-200 px-3 text-sm font-semibold outline-none focus:border-[var(--color-primary)]"
                                                        />
                                                        <div className="grid grid-cols-2 gap-2">
                                                            <ActionButton icon="auto_fix_high" label="Generate" onClick={() => setPasswordReset((current) => ({ ...current, [user.id]: generateTempPassword() }))} />
                                                            <ActionButton icon="key" label="Apply" onClick={() => patchAdmin(user, { password: passwordReset[user.id] || generateTempPassword() })} disabled={isSaving} />
                                                        </div>
                                                    </div>
                                                </div>
                                            </td>
                                        </tr>
                                    ))}
                                    {filteredUsers.length === 0 && (
                                        <tr>
                                            <td colSpan={9} className="py-10 text-center text-sm font-bold text-slate-500">
                                                No tenant users matched the current search and filters.
                                            </td>
                                        </tr>
                                    )}
                                </tbody>
                            </table>
                        </div>
                    </section>
                </div>
            </div>
            <ConfirmDialog
                open={bulkActionDialog.open}
                onClose={() => !isSaving && setBulkActionDialog({ open: false, action: null })}
                onConfirm={applyBulkUserAction}
                title={bulkActionDialog.action ? `${bulkActionMeta[bulkActionDialog.action].label}?` : 'Apply action?'}
                message={bulkActionDialog.action ? bulkActionMeta[bulkActionDialog.action].message : 'Apply this bulk action to the selected users?'}
                confirmLabel={bulkActionDialog.action ? bulkActionMeta[bulkActionDialog.action].confirmLabel : 'Confirm'}
                danger={bulkActionDialog.action ? Boolean(bulkActionMeta[bulkActionDialog.action].danger) : false}
                confirmDisabled={isSaving}
            />
            <ConfirmDialog
                open={deleteTenantDialog.open}
                onClose={() => !isSaving && setDeleteTenantDialog({ open: false, tenant: null })}
                onConfirm={async () => {
                    if (!deleteTenantDialog.tenant) return;
                    await removeTenant(deleteTenantDialog.tenant);
                    setDeleteTenantDialog({ open: false, tenant: null });
                }}
                title="Delete hospital?"
                message={deleteTenantDialog.tenant ? `This will delete ${deleteTenantDialog.tenant.name}, remove active access, archive tenant admins, and remove tenant-scoped records/files. Profile edits are not affected for other hospitals.` : 'Delete this hospital?'}
                confirmLabel="Delete Hospital"
                danger
                confirmDisabled={isSaving}
            />
        </DashboardPageWrapper>
    );
}

function TenantProfileEditor({
    tenant,
    isSaving,
    onSave,
    onDelete,
}: {
    tenant: PlatformTenant;
    isSaving: boolean;
    onSave: (patch: PlatformTenantPayload) => void;
    onDelete: () => void;
}) {
    const { addToast } = useToast();
    const profileLogoInputRef = useRef<HTMLInputElement | null>(null);
    const [draft, setDraft] = useState({
        name: tenant.name,
        code: tenant.code,
        contactName: tenant.contactName,
        contactPhone: tenant.contactPhone,
        contactEmail: tenant.contactEmail,
        gstin: tenant.gstin,
        logo: tenant.logo,
        seatLimit: tenant.seatLimit,
        bedLimit: tenant.bedLimit,
        status: tenant.status,
        modules: { ...blankTenant.modules, ...(tenant.modules || {}) }
    });

    useEffect(() => {
        setDraft({
            name: tenant.name,
            code: tenant.code,
            contactName: tenant.contactName,
            contactPhone: tenant.contactPhone,
            contactEmail: tenant.contactEmail,
            gstin: tenant.gstin,
            logo: tenant.logo,
            seatLimit: tenant.seatLimit,
            bedLimit: tenant.bedLimit,
            status: tenant.status,
            modules: { ...blankTenant.modules, ...(tenant.modules || {}) }
        });
    }, [tenant]);

    const isDirty = JSON.stringify({
        name: tenant.name,
        code: tenant.code,
        contactName: tenant.contactName,
        contactPhone: tenant.contactPhone,
        contactEmail: tenant.contactEmail,
        gstin: tenant.gstin,
        logo: tenant.logo,
        seatLimit: tenant.seatLimit,
        bedLimit: tenant.bedLimit,
        status: tenant.status,
        modules: { ...blankTenant.modules, ...(tenant.modules || {}) }
    }) !== JSON.stringify(draft);

    const updateDraft = <K extends keyof typeof draft,>(key: K, value: (typeof draft)[K]) => {
        setDraft((current) => ({ ...current, [key]: value }));
    };

    const handleProfileLogoSelected = async (file?: File) => {
        if (!file) return;
        if (file.size > MAX_LOGO_UPLOAD_SIZE_BYTES) {
            addToast(`Logo must be ${MAX_LOGO_UPLOAD_SIZE_LABEL} or smaller.`, 'error');
            return;
        }
        try {
            const dataUrl = await readFileAsDataUrl(file);
            updateDraft('logo', dataUrl);
        } catch {
            addToast('Unable to read the selected logo file.', 'error');
        }
    };

    const saveProfile = () => {
        if (!draft.name.trim() || !draft.code.trim()) {
            addToast('Hospital name and code are required.', 'error');
            return;
        }
        onSave({
            name: draft.name.trim(),
            code: draft.code.trim().toUpperCase(),
            contactName: draft.contactName.trim(),
            contactPhone: draft.contactPhone.trim(),
            contactEmail: draft.contactEmail.trim().toLowerCase(),
            gstin: draft.gstin.trim().toUpperCase(),
            logo: draft.logo,
            seatLimit: draft.seatLimit,
            bedLimit: draft.bedLimit,
            status: draft.status,
            modules: draft.modules
        });
    };

    return (
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                    <p className="text-xs font-black uppercase tracking-[0.18em] text-slate-500">Selected Hospital Profile</p>
                    <h2 className="mt-1 text-xl font-black text-slate-950">{tenant.name}</h2>
                    <p className="mt-1 text-sm font-semibold text-slate-500">Edit collected tenant details, contact numbers, limits, status, and enabled modules.</p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                    <button
                        type="button"
                        onClick={() => setDraft({
                            name: tenant.name,
                            code: tenant.code,
                            contactName: tenant.contactName,
                            contactPhone: tenant.contactPhone,
                            contactEmail: tenant.contactEmail,
                            gstin: tenant.gstin,
                            logo: tenant.logo,
                            seatLimit: tenant.seatLimit,
                            bedLimit: tenant.bedLimit,
                            status: tenant.status,
                            modules: { ...blankTenant.modules, ...(tenant.modules || {}) }
                        })}
                        disabled={!isDirty || isSaving}
                        className="flex h-10 items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-3 text-sm font-black text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                        <span className="material-icons-outlined text-lg">undo</span>
                        Reset
                    </button>
                    <button
                        type="button"
                        onClick={saveProfile}
                        disabled={!isDirty || isSaving}
                        className="flex h-10 items-center justify-center gap-2 rounded-xl bg-[var(--color-primary)] px-4 text-sm font-black text-white transition hover:brightness-95 disabled:cursor-not-allowed disabled:opacity-60"
                    >
                        <span className="material-icons-outlined text-lg">save</span>
                        Save Profile
                    </button>
                </div>
            </div>

            <div className="grid gap-5 2xl:grid-cols-[minmax(0,1fr)_320px]">
                <div className="grid gap-4">
                    <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
                        <TextInput label="Hospital name" value={draft.name} onChange={(value) => updateDraft('name', value)} />
                        <TextInput label="Hospital code" value={draft.code} onChange={(value) => updateDraft('code', value.toUpperCase())} />
                        <SelectInput label="Status" value={draft.status} onChange={(value) => updateDraft('status', value as TenantStatus)} options={[
                            { value: 'active', label: 'Active' },
                            { value: 'suspended', label: 'Suspended' }
                        ]} />
                        <TextInput label="Contact name" value={draft.contactName} onChange={(value) => updateDraft('contactName', value)} />
                        <TextInput label="Hospital number" type="tel" value={draft.contactPhone} onChange={(value) => updateDraft('contactPhone', value)} />
                        <TextInput label="Contact email" type="email" value={draft.contactEmail} onChange={(value) => updateDraft('contactEmail', value)} />
                        <TextInput label="GSTIN" value={draft.gstin} onChange={(value) => updateDraft('gstin', value.toUpperCase())} />
                        <NumberInput label="Seat limit" value={draft.seatLimit} onChange={(value) => updateDraft('seatLimit', value)} />
                        <NumberInput label="Bed limit" value={draft.bedLimit} onChange={(value) => updateDraft('bedLimit', value)} />
                    </div>

                    <div className="grid gap-3 rounded-2xl border border-slate-200 bg-slate-50 p-4">
                        <div className="flex flex-wrap items-center justify-between gap-3">
                            <div>
                                <h3 className="text-sm font-black text-slate-900">Module Access</h3>
                                <p className="text-xs font-semibold text-slate-500">Toggle modules for this hospital without changing other profile data.</p>
                            </div>
                            <span className="rounded-xl bg-white px-3 py-2 text-xs font-black text-slate-700 shadow-sm">
                                {Object.values(draft.modules).filter(Boolean).length} enabled
                            </span>
                        </div>
                        <ModuleToggleGrid modules={draft.modules} onChange={(key, value) => updateDraft('modules', { ...draft.modules, [key]: value })} />
                    </div>
                </div>

                <aside className="grid gap-4 content-start">
                    <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4">
                        <div className="flex items-center gap-4">
                            <div className="flex h-20 w-20 shrink-0 items-center justify-center overflow-hidden rounded-2xl border border-slate-200 bg-white">
                                {draft.logo ? (
                                    <img src={draft.logo} alt={`${draft.name || 'Hospital'} logo`} className="h-full w-full object-contain p-2" />
                                ) : (
                                    <span className="material-icons-outlined text-3xl text-slate-300">local_hospital</span>
                                )}
                            </div>
                            <div className="min-w-0">
                                <p className="text-sm font-black text-slate-900">Logo</p>
                                <p className="mt-1 text-xs font-semibold text-slate-500">Updates the hospital profile logo.</p>
                            </div>
                        </div>
                        <div className="mt-4 grid grid-cols-2 gap-2">
                            <button
                                type="button"
                                onClick={() => profileLogoInputRef.current?.click()}
                                className="flex h-10 items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-3 text-sm font-black text-slate-700 transition hover:bg-slate-100"
                            >
                                <span className="material-icons-outlined text-lg">upload</span>
                                Upload
                            </button>
                            <button
                                type="button"
                                onClick={() => updateDraft('logo', '')}
                                disabled={!draft.logo}
                                className="flex h-10 items-center justify-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 text-sm font-black text-rose-700 transition hover:bg-rose-100 disabled:cursor-not-allowed disabled:opacity-50"
                            >
                                <span className="material-icons-outlined text-lg">delete</span>
                                Remove
                            </button>
                        </div>
                        <input
                            ref={profileLogoInputRef}
                            type="file"
                            accept="image/*"
                            className="hidden"
                            onChange={(event) => {
                                handleProfileLogoSelected(event.target.files?.[0]);
                                event.target.value = '';
                            }}
                        />
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                        <TinyStat label="Seats used" value={`${tenant.usage.users}/${draft.seatLimit}`} />
                        <TinyStat label="Beds used" value={`${tenant.usage.beds || 0}/${draft.bedLimit}`} />
                        <TinyStat label="Patients" value={tenant.usage.patients} />
                        <TinyStat label="Invoices" value={tenant.usage.invoices} />
                    </div>

                    <button
                        type="button"
                        onClick={onDelete}
                        disabled={isSaving}
                        className="flex h-11 items-center justify-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 text-sm font-black text-rose-700 transition hover:bg-rose-100 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                        <span className="material-icons-outlined text-lg">delete_forever</span>
                        Delete Hospital
                    </button>
                </aside>
            </div>
        </section>
    );
}

function PlatformHeroCard() {
    return (
        <div className="relative h-[200px] overflow-hidden rounded-2xl border border-slate-200 bg-[radial-gradient(circle_at_top_left,_rgba(99,102,241,0.18),_transparent_38%),linear-gradient(135deg,_#eef2ff_0%,_#f8fafc_42%,_#e0f2fe_100%)]">
            <div className="absolute left-5 top-5 h-16 w-16 rounded-2xl border border-white/70 bg-white/75 shadow-sm backdrop-blur">
                <div className="grid h-full w-full place-items-center text-slate-700">
                    <span className="material-icons-outlined text-[28px]">domain</span>
                </div>
            </div>
            <div className="absolute right-5 top-5 rounded-full border border-white/70 bg-white/80 px-3 py-1 text-[11px] font-black uppercase tracking-[0.18em] text-indigo-700 shadow-sm">
                Multi Tenant
            </div>
            <div className="absolute inset-x-5 bottom-5 grid gap-3">
                <div className="grid grid-cols-3 gap-3">
                    <div className="rounded-2xl border border-white/70 bg-white/80 px-3 py-3 shadow-sm backdrop-blur">
                        <p className="text-[10px] font-black uppercase tracking-[0.18em] text-slate-500">Tenants</p>
                        <p className="mt-1 text-lg font-black text-slate-900">Hospitals</p>
                    </div>
                    <div className="rounded-2xl border border-white/70 bg-white/80 px-3 py-3 shadow-sm backdrop-blur">
                        <p className="text-[10px] font-black uppercase tracking-[0.18em] text-slate-500">Admins</p>
                        <p className="mt-1 text-lg font-black text-slate-900">Role Setup</p>
                    </div>
                    <div className="rounded-2xl border border-white/70 bg-white/80 px-3 py-3 shadow-sm backdrop-blur">
                        <p className="text-[10px] font-black uppercase tracking-[0.18em] text-slate-500">Modules</p>
                        <p className="mt-1 text-lg font-black text-slate-900">Access Control</p>
                    </div>
                </div>
            </div>
        </div>
    );
}

function MetricRibbon({ label, value, tone }: { label: string; value: number; tone: 'emerald' | 'rose' | 'amber' }) {
    const toneClasses = {
        emerald: 'bg-emerald-50 text-emerald-700',
        rose: 'bg-rose-50 text-rose-700',
        amber: 'bg-amber-50 text-amber-700',
    };

    return (
        <div className={`rounded-xl px-4 py-3 ${toneClasses[tone]}`}>
            <p className="text-[11px] font-black uppercase tracking-wide">{label}</p>
            <p className="mt-1 text-xl font-black">{value}</p>
        </div>
    );
}

function MetricCard({ label, value, icon }: { label: string; value: number; icon: string }) {
    return (
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="flex items-center justify-between">
                <div>
                    <p className="text-sm font-bold text-slate-500">{label}</p>
                    <p className="mt-1 text-3xl font-black text-slate-900">{value}</p>
                </div>
                <span className="material-icons-outlined text-3xl text-[var(--color-primary)]">{icon}</span>
            </div>
        </div>
    );
}

function TinyStat({ label, value }: { label: string; value: string | number }) {
    return (
        <div className="rounded-xl bg-slate-50 px-3 py-2">
            <p className="text-xs font-bold text-slate-500">{label}</p>
            <p className="text-sm font-black text-slate-900">{value}</p>
        </div>
    );
}

function TextInput({
    label,
    value,
    onChange,
    defer,
    type = 'text',
    name,
    autoComplete,
    spellCheck,
}: {
    label: string;
    value: string;
    onChange: (value: string) => void;
    defer?: boolean;
    type?: 'text' | 'email' | 'password' | 'tel' | 'url';
    name?: string;
    autoComplete?: string;
    spellCheck?: boolean;
}) {
    const [draft, setDraft] = useState(value);

    useEffect(() => {
        setDraft(value);
    }, [value]);

    return (
        <label className="grid min-w-0 gap-1">
            <span className="text-xs font-black uppercase tracking-wide text-slate-500">{label}</span>
            <input
                type={type}
                name={name}
                autoComplete={autoComplete}
                spellCheck={spellCheck}
                value={defer ? draft : value}
                onChange={(event) => defer ? setDraft(event.target.value) : onChange(event.target.value)}
                onBlur={() => defer && draft !== value && onChange(draft)}
                className="min-w-0 h-11 w-full rounded-xl border border-slate-200 px-3 text-sm font-semibold outline-none focus:border-[var(--color-primary)]"
            />
        </label>
    );
}

function NumberInput({ label, value, onChange }: { label: string; value: number; onChange: (value: number) => void }) {
    return (
        <label className="grid min-w-0 gap-1">
            <span className="text-xs font-black uppercase tracking-wide text-slate-500">{label}</span>
            <input
                type="number"
                name={label.toLowerCase().replace(/\s+/g, '-')}
                autoComplete="off"
                min={1}
                value={value}
                onChange={(event) => onChange(Math.max(1, Number(event.target.value || 1)))}
                className="min-w-0 h-11 w-full rounded-xl border border-slate-200 px-3 text-sm font-semibold outline-none focus:border-[var(--color-primary)]"
            />
        </label>
    );
}

function SelectInput({
    label,
    value,
    onChange,
    options
}: {
    label: string;
    value: string;
    onChange: (value: string) => void;
    options: Array<{ value: string; label: string }>;
}) {
    return (
        <label className="grid min-w-0 gap-1">
            <span className="text-xs font-black uppercase tracking-wide text-slate-500">{label}</span>
            <select
                value={value}
                onChange={(event) => onChange(event.target.value)}
                className="min-w-0 h-11 rounded-xl border border-slate-200 bg-white px-3 text-sm font-semibold outline-none focus:border-[var(--color-primary)]"
            >
                {options.map((option) => (
                    <option key={option.value} value={option.value}>{option.label}</option>
                ))}
            </select>
        </label>
    );
}

function ModuleToggleGrid({ modules, onChange }: { modules: Record<string, boolean>; onChange: (key: string, value: boolean) => void }) {
    return (
        <div className="grid grid-cols-1 gap-2 md:grid-cols-2 2xl:grid-cols-3">
            {PLATFORM_MODULE_CATALOG.map((module) => (
                <label key={module.key} className="flex min-h-14 items-start justify-between gap-3 rounded-xl border border-slate-200 px-3 py-3 text-sm text-slate-700">
                    <div className="min-w-0">
                        <div className="flex items-center gap-2">
                            <span className="material-icons-outlined text-[18px] text-[var(--color-primary)]">{module.icon}</span>
                            <span className="font-black">{module.label}</span>
                        </div>
                    </div>
                    <input
                        type="checkbox"
                        checked={modules[module.key] !== false}
                        onChange={(event) => onChange(module.key, event.target.checked)}
                        className="mt-1 h-4 w-4 shrink-0 accent-[var(--color-primary)]"
                    />
                </label>
            ))}
        </div>
    );
}

function ActionButton({ icon, label, onClick, disabled, danger }: { icon: string; label: string; onClick: () => void; disabled?: boolean; danger?: boolean }) {
    return (
        <button
            type="button"
            onClick={onClick}
            disabled={disabled}
            className={`min-w-0 flex h-10 items-center justify-center gap-2 rounded-xl border px-3 text-sm font-black transition disabled:cursor-not-allowed disabled:opacity-50 ${danger ? 'border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100' : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'}`}
        >
            <span className="material-icons-outlined text-lg">{icon}</span>
            {label}
        </button>
    );
}
