import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import DashboardPageWrapper from '../components/layout/DashboardPageWrapper';
import { useDataStore } from '../context/dataStore';
import { useToast } from '../components/ui/Toast';
import {
    createPlatformTenant,
    createPlatformTenantAdmin,
    deletePlatformTenant,
    getPlatformTenants,
    getPlatformUsers,
    logoutFromBackend,
    updatePlatformTenant,
    updatePlatformTenantAdmin,
    type PlatformTenantPayload
} from '../utils/api';

type TenantStatus = 'active' | 'suspended' | 'deleted';

interface PlatformAdminUser {
    id: string;
    name: string;
    username?: string;
    email: string;
    loginId?: string;
    password?: string;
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
    contactName: string;
    contactPhone: string;
    contactEmail: string;
    gstin: string;
    logo: string;
    modules: Record<string, boolean>;
    adminUsers: PlatformAdminUser[];
    usage: {
        users: number;
        patients: number;
        invoices: number;
        storageMb: number;
    };
}

const moduleOptions = [
    { key: 'hospital', label: 'Hospital' },
    { key: 'pharmacy', label: 'Pharmacy' },
    { key: 'labs', label: 'Labs' },
    { key: 'hr', label: 'HR' },
    { key: 'billing', label: 'Billing' },
    { key: 'finance', label: 'Finance' },
    { key: 'beds', label: 'Beds' },
    { key: 'surgeries', label: 'Surgeries' },
    { key: 'assets', label: 'Assets' },
];

const blankTenant = {
    name: '',
    code: '',
    contactName: '',
    contactPhone: '',
    contactEmail: '',
    gstin: '',
    logo: '',
    seatLimit: 5,
    status: 'active' as TenantStatus,
    modules: Object.fromEntries(moduleOptions.map((module) => [module.key, true])) as Record<string, boolean>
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
    contactName: String(tenant.contactName || ''),
    contactPhone: String(tenant.contactPhone || ''),
    contactEmail: String(tenant.contactEmail || ''),
    gstin: String(tenant.gstin || ''),
    logo: String(tenant.logo || ''),
    modules: { ...blankTenant.modules, ...(tenant.modules || {}) },
    adminUsers: Array.isArray((tenant as PlatformTenant).adminUsers) ? (tenant as PlatformTenant).adminUsers : [],
    usage: {
        users: Number((tenant as PlatformTenant).usage?.users || 0),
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
    const [userStatusFilter, setUserStatusFilter] = useState<'all' | PlatformAdminUser['status']>('all');
    const [tenantStatusFilter, setTenantStatusFilter] = useState<'all' | TenantStatus>('all');
    const [visiblePasswords, setVisiblePasswords] = useState<Record<string, boolean>>({});
    const [isLoading, setIsLoading] = useState(true);
    const [isSaving, setIsSaving] = useState(false);

    const selectedTenant = tenants.find((tenant) => tenant.id === selectedTenantId) || tenants[0];

    const loadPlatform = async () => {
        setIsLoading(true);
        try {
            const [tenantPayload, userPayload] = await Promise.all([getPlatformTenants(), getPlatformUsers()]);
            const normalized = tenantPayload.tenants.map(normalizeTenant).filter((tenant) => tenant.status !== 'deleted');
            setTenants(normalized);
            setUsers((userPayload.users as unknown as PlatformAdminUser[]) || []);
            if (!selectedTenantId && normalized[0]) setSelectedTenantId(normalized[0].id);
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
            const matchesQuery = !query || `${user.name} ${user.email} ${user.loginId} ${user.password} ${user.tenantName} ${user.tenantCode} ${user.role}`.toLowerCase().includes(query);
            const matchesUserStatus = userStatusFilter === 'all' || user.status === userStatusFilter;
            const matchesTenantStatus = tenantStatusFilter === 'all' || (user.tenantStatus || 'active') === tenantStatusFilter;
            return matchesQuery && matchesUserStatus && matchesTenantStatus;
        });
    }, [searchTerm, tenantStatusFilter, userStatusFilter, users]);

    const selectedActiveSeats = selectedTenant?.adminUsers.filter((admin) => admin.status !== 'archived').length || 0;
    const activeUsersCount = users.filter((user) => user.status === 'active').length;
    const suspendedTenantUsersCount = users.filter((user) => user.tenantStatus === 'suspended').length;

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
            await loadPlatform();
            setSelectedTenantId(String(created.id || ''));
            setTenantForm(blankTenant);
            addToast('Hospital tenant created.', 'success');
        } catch (error) {
            addToast(error instanceof Error ? error.message : 'Unable to create tenant.', 'error');
        } finally {
            setIsSaving(false);
        }
    };

    const patchTenant = async (tenant: PlatformTenant, patch: PlatformTenantPayload) => {
        setIsSaving(true);
        try {
            await updatePlatformTenant(tenant.id, patch);
            await loadPlatform();
            addToast('Tenant updated.', 'success');
        } catch (error) {
            addToast(error instanceof Error ? error.message : 'Unable to update tenant.', 'error');
        } finally {
            setIsSaving(false);
        }
    };

    const removeTenant = async (tenant: PlatformTenant) => {
        setIsSaving(true);
        try {
            await deletePlatformTenant(tenant.id);
            await loadPlatform();
            addToast('Tenant deleted.', 'success');
        } catch (error) {
            addToast(error instanceof Error ? error.message : 'Unable to delete tenant.', 'error');
        } finally {
            setIsSaving(false);
        }
    };

    const addTenantAdmin = async () => {
        if (!selectedTenant) return;
        if (!adminForm.name.trim() || !adminForm.email.trim()) {
            addToast('Admin name and email are required.', 'error');
            return;
        }
        setIsSaving(true);
        try {
            await createPlatformTenantAdmin(selectedTenant.id, {
                ...adminForm,
                password: adminForm.password || 'ChangeMe123'
            });
            await loadPlatform();
            setAdminForm(blankAdmin);
            addToast('Tenant admin created.', 'success');
        } catch (error) {
            addToast(error instanceof Error ? error.message : 'Unable to create tenant admin.', 'error');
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

    return (
        <DashboardPageWrapper>
            <div className="h-screen overflow-y-auto overflow-x-hidden bg-slate-100 px-4 py-5 text-slate-900 md:px-8">
            <div className="mx-auto max-w-[1480px] space-y-6 pb-8">
                <header className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-200 bg-white px-5 py-4 shadow-sm">
                    <div className="flex min-w-0 items-center gap-4">
                        <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-slate-950 text-white">
                            <span className="material-icons-outlined text-3xl">admin_panel_settings</span>
                        </div>
                        <div className="min-w-0">
                            <p className="text-xs font-black uppercase tracking-[0.22em] text-slate-500">Hitas Platform</p>
                            <h1 className="mt-1 text-2xl font-black tracking-tight text-slate-950">App Super Admin</h1>
                            <p className="mt-1 text-sm font-semibold text-slate-500">Dedicated platform console for tenants, hospital admins, seats, and modules.</p>
                        </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-3">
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
                                <h2 className="text-lg font-black text-slate-900">Create Hospital Tenant</h2>
                                <p className="text-sm text-slate-500">Start a new isolated workspace shell.</p>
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
                            <TextInput label="Logo URL / data URL" value={tenantForm.logo} onChange={(value) => setTenantForm((form) => ({ ...form, logo: value }))} />
                            <NumberInput label="Seat limit" value={tenantForm.seatLimit} onChange={(value) => setTenantForm((form) => ({ ...form, seatLimit: value }))} />
                            <ModuleToggleGrid modules={tenantForm.modules} onChange={(key, value) => setTenantForm((form) => ({ ...form, modules: { ...form.modules, [key]: value } }))} />
                            <button
                                type="button"
                                onClick={saveTenant}
                                disabled={isSaving}
                                className="mt-2 flex h-11 items-center justify-center gap-2 rounded-xl bg-[var(--color-primary)] px-4 text-sm font-black text-white transition hover:brightness-95 disabled:opacity-60"
                            >
                                <span className="material-icons-outlined text-lg">add</span>
                                Create Tenant
                            </button>
                        </div>
                    </div>

                    <div className="space-y-6">
                        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                                <div>
                                    <h2 className="text-lg font-black text-slate-900">Tenant / Hospital Management</h2>
                                    <p className="text-sm text-slate-500">Edit status, seat limits, modules, and usage.</p>
                                </div>
                                {isLoading && <span className="text-sm font-bold text-slate-500">Loading...</span>}
                            </div>
                            <div className="grid gap-3">
                                {tenants.map((tenant) => (
                                    <button
                                        type="button"
                                        key={tenant.id}
                                        onClick={() => setSelectedTenantId(tenant.id)}
                                        className={`text-left rounded-2xl border p-4 transition ${selectedTenant?.id === tenant.id ? 'border-[var(--color-primary)] bg-[var(--color-primary-light)]' : 'border-slate-200 bg-white hover:border-slate-300'}`}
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
                                            <div className="grid grid-cols-3 gap-2 text-center">
                                                <TinyStat label="Seats" value={`${tenant.usage.users}/${tenant.seatLimit}`} />
                                                <TinyStat label="Patients" value={tenant.usage.patients} />
                                                <TinyStat label="Invoices" value={tenant.usage.invoices} />
                                            </div>
                                        </div>
                                    </button>
                                ))}
                            </div>
                        </div>

                        {selectedTenant && (
                            <div className="grid gap-6 lg:grid-cols-2">
                                <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                                    <h2 className="text-lg font-black text-slate-900">Tenant Controls</h2>
                                    <p className="mb-4 text-sm text-slate-500">{selectedTenant.name} platform settings.</p>
                                    <div className="grid gap-3">
                                        <TextInput label="Hospital name" value={selectedTenant.name} onChange={(value) => patchTenant(selectedTenant, { name: value })} defer />
                                        <TextInput label="Hospital code" value={selectedTenant.code} onChange={(value) => patchTenant(selectedTenant, { code: value.toUpperCase() })} defer />
                                        <TextInput label="Contact phone" value={selectedTenant.contactPhone} onChange={(value) => patchTenant(selectedTenant, { contactPhone: value })} defer />
                                        <TextInput label="GSTIN" value={selectedTenant.gstin} onChange={(value) => patchTenant(selectedTenant, { gstin: value.toUpperCase() })} defer />
                                        <NumberInput label="Seat limit" value={selectedTenant.seatLimit} onChange={(value) => patchTenant(selectedTenant, { seatLimit: value })} />
                                        <div className="rounded-xl border border-slate-200 p-3">
                                            <div className="mb-2 flex items-center justify-between">
                                                <span className="text-sm font-black text-slate-700">Modules</span>
                                                <span className="text-xs font-bold text-slate-500">{selectedActiveSeats} active seats</span>
                                            </div>
                                            <ModuleToggleGrid modules={selectedTenant.modules} onChange={(key, value) => patchTenant(selectedTenant, { modules: { [key]: value } })} />
                                        </div>
                                        <div className="grid grid-cols-3 gap-2">
                                            <ActionButton icon="check_circle" label="Activate" onClick={() => patchTenant(selectedTenant, { status: 'active' })} disabled={selectedTenant.status === 'active'} />
                                            <ActionButton icon="pause_circle" label="Suspend" onClick={() => patchTenant(selectedTenant, { status: 'suspended' })} disabled={selectedTenant.status === 'suspended'} />
                                            <ActionButton icon="delete" label="Delete" onClick={() => removeTenant(selectedTenant)} danger />
                                        </div>
                                    </div>
                                </div>

                                <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                                    <h2 className="text-lg font-black text-slate-900">Tenant Admin Management</h2>
                                    <p className="mb-4 text-sm text-slate-500">Create first admins, reset passwords, and disable compromised admins.</p>
                                    <div className="mb-4 grid gap-3 sm:grid-cols-2 2xl:grid-cols-3">
                                        <TextInput
                                            label="Admin name"
                                            name="tenantAdminName"
                                            autoComplete="name"
                                            value={adminForm.name}
                                            onChange={(value) => setAdminForm((form) => ({ ...form, name: value }))}
                                        />
                                        <TextInput
                                            label="Admin email"
                                            type="email"
                                            name="tenantAdminEmail"
                                            autoComplete="email"
                                            spellCheck={false}
                                            value={adminForm.email}
                                            onChange={(value) => setAdminForm((form) => ({ ...form, email: value }))}
                                        />
                                        <TextInput
                                            label="Temp password"
                                            type="password"
                                            name="tenantAdminPassword"
                                            autoComplete="new-password"
                                            spellCheck={false}
                                            value={adminForm.password}
                                            onChange={(value) => setAdminForm((form) => ({ ...form, password: value }))}
                                        />
                                    </div>
                                    <button
                                        type="button"
                                        onClick={addTenantAdmin}
                                        disabled={isSaving}
                                        className="mb-4 flex h-10 items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 text-sm font-black text-white transition hover:bg-slate-800 disabled:opacity-60"
                                    >
                                        <span className="material-icons-outlined text-lg">person_add</span>
                                        Create Tenant Admin
                                    </button>
                                    <div className="space-y-3">
                                        {selectedTenant.adminUsers.map((admin) => (
                                            <div key={admin.id} className="rounded-xl border border-slate-200 p-3">
                                                <div className="flex flex-wrap items-center justify-between gap-2">
                                                    <div className="min-w-0">
                                                        <p className="font-black text-slate-900">{admin.name}</p>
                                                        <p className="break-words text-sm text-slate-500">{admin.email}</p>
                                                    </div>
                                                    <span className={`rounded-lg px-2 py-1 text-xs font-black capitalize ${admin.status === 'active' ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-700'}`}>{admin.status}</span>
                                                </div>
                                                <div className="mt-3 grid gap-3 rounded-xl bg-slate-50 p-3 sm:grid-cols-2">
                                                    <div>
                                                        <p className="text-[11px] font-black uppercase tracking-wide text-slate-500">Login ID</p>
                                                        <p className="mt-1 break-all text-sm font-bold text-slate-800">{admin.username || admin.email}</p>
                                                    </div>
                                                    <div>
                                                        <p className="text-[11px] font-black uppercase tracking-wide text-slate-500">Current Password</p>
                                                        <p className="mt-1 break-all font-mono text-sm font-bold text-slate-800">{visiblePasswords[admin.id] ? (admin.password || 'Not available') : '••••••••'}</p>
                                                    </div>
                                                </div>
                                                <div className="mt-3 grid gap-2 lg:grid-cols-[minmax(0,1fr)_auto_auto]">
                                                    <input
                                                        value={passwordReset[admin.id] || ''}
                                                        onChange={(event) => setPasswordReset((state) => ({ ...state, [admin.id]: event.target.value }))}
                                                        placeholder="New temporary password"
                                                        type="password"
                                                        name={`passwordReset-${admin.id}`}
                                                        autoComplete="new-password"
                                                        spellCheck={false}
                                                        className="min-w-0 h-10 rounded-lg border border-slate-200 px-3 text-sm font-semibold outline-none focus:border-[var(--color-primary)]"
                                                    />
                                                    <ActionButton icon={visiblePasswords[admin.id] ? 'visibility_off' : 'visibility'} label={visiblePasswords[admin.id] ? 'Hide' : 'Show'} onClick={() => setVisiblePasswords((state) => ({ ...state, [admin.id]: !state[admin.id] }))} />
                                                    <ActionButton icon="key" label="Reset" onClick={() => patchAdmin(admin, { password: passwordReset[admin.id] || 'ChangeMe123' })} />
                                                </div>
                                                <div className="mt-2 grid gap-2 sm:grid-cols-4">
                                                    <ActionButton icon="content_copy" label="Copy Login" onClick={() => copyValue('Login ID', admin.username || admin.email)} />
                                                    <ActionButton icon="password" label="Copy Password" onClick={() => copyValue('Password', admin.password)} />
                                                    <ActionButton icon="check_circle" label="Activate" onClick={() => patchAdmin(admin, { status: 'active' })} disabled={admin.status === 'active'} />
                                                    <ActionButton icon="block" label="Disable" onClick={() => patchAdmin(admin, { status: 'archived' })} danger disabled={admin.status === 'archived'} />
                                                </div>
                                            </div>
                                        ))}
                                        {selectedTenant.adminUsers.length === 0 && (
                                            <div className="rounded-xl border border-dashed border-slate-300 p-6 text-center text-sm font-bold text-slate-500">
                                                No tenant admins yet.
                                            </div>
                                        )}
                                    </div>
                                </div>
                            </div>
                        )}
                    </div>
                </section>

                <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                    <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                        <div>
                            <h2 className="text-lg font-black text-slate-900">All Users Across Tenants</h2>
                            <p className="text-sm text-slate-500">Search tenant admins across every hospital, inspect credentials, and take tenant-aware actions fast.</p>
                        </div>
                        <div className="flex flex-wrap items-center gap-3">
                            <div className="rounded-xl bg-slate-100 px-4 py-2">
                                <p className="text-[11px] font-black uppercase tracking-wide text-slate-500">Visible Scope</p>
                                <p className="text-sm font-black text-slate-900">{filteredUsers.length} / {users.length} users</p>
                            </div>
                            <input
                                value={searchTerm}
                                onChange={(event) => setSearchTerm(event.target.value)}
                                placeholder="Search users, email, tenant, password"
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
                                setUserStatusFilter('all');
                                setTenantStatusFilter('all');
                            }}
                            className="mt-5 flex h-11 items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 text-sm font-black text-slate-700 transition hover:bg-slate-50"
                        >
                            <span className="material-icons-outlined text-lg">restart_alt</span>
                            Clear Filters
                        </button>
                    </div>
                    <div className="overflow-x-auto">
                        <table className="w-full min-w-[1280px] text-left text-sm">
                            <thead>
                                <tr className="border-b border-slate-200 text-xs font-black uppercase tracking-wide text-slate-500">
                                    <th className="py-3">User</th>
                                    <th className="py-3">Login ID</th>
                                    <th className="py-3">Password</th>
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
                                            <p className="font-black text-slate-900">{user.name}</p>
                                            <p className="text-slate-500">{user.email}</p>
                                            <p className="text-xs font-semibold text-slate-400">Joined {user.joinDate || 'Recently'}</p>
                                        </td>
                                        <td className="py-3">
                                            <p className="font-mono text-sm font-bold text-slate-800">{user.loginId || user.username || user.email}</p>
                                            <button type="button" onClick={() => copyValue('Login ID', user.loginId || user.username || user.email)} className="mt-1 text-xs font-black text-sky-600 transition hover:text-sky-700">
                                                Copy login ID
                                            </button>
                                        </td>
                                        <td className="py-3">
                                            <div className="space-y-2">
                                                <p className="font-mono text-sm font-bold text-slate-800">{visiblePasswords[user.id] ? (user.password || 'Not available') : '••••••••'}</p>
                                                <div className="flex flex-wrap gap-2">
                                                    <button
                                                        type="button"
                                                        onClick={() => setVisiblePasswords((state) => ({ ...state, [user.id]: !state[user.id] }))}
                                                        className="rounded-lg bg-slate-100 px-2 py-1 text-xs font-black text-slate-700 transition hover:bg-slate-200"
                                                    >
                                                        {visiblePasswords[user.id] ? 'Hide' : 'Show'}
                                                    </button>
                                                    <button
                                                        type="button"
                                                        onClick={() => copyValue('Password', user.password)}
                                                        className="rounded-lg bg-slate-100 px-2 py-1 text-xs font-black text-slate-700 transition hover:bg-slate-200"
                                                    >
                                                        Copy
                                                    </button>
                                                </div>
                                            </div>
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
                                                <div className="grid gap-2 md:grid-cols-2 xl:grid-cols-3">
                                                    <ActionButton icon="apartment" label="Open Tenant" onClick={() => jumpToTenant(user.tenantId)} />
                                                    <ActionButton icon="check_circle" label="Activate" onClick={() => patchAdmin(user, { status: 'active' })} disabled={user.status === 'active' || isSaving} />
                                                    <ActionButton icon="block" label="Disable" onClick={() => patchAdmin(user, { status: 'archived' })} danger disabled={user.status === 'archived' || isSaving} />
                                                </div>
                                                <div className="grid gap-2 md:grid-cols-[minmax(0,1fr)_auto]">
                                                    <input
                                                        value={passwordReset[user.id] || ''}
                                                        onChange={(event) => setPasswordReset((state) => ({ ...state, [user.id]: event.target.value }))}
                                                        placeholder="Reset password"
                                                        className="min-w-0 h-10 rounded-xl border border-slate-200 px-3 text-sm font-semibold outline-none focus:border-[var(--color-primary)]"
                                                    />
                                                    <div className="grid grid-cols-2 gap-2">
                                                        <ActionButton icon="auto_fix_high" label="Generate" onClick={() => setPasswordReset((state) => ({ ...state, [user.id]: generateTempPassword() }))} />
                                                        <ActionButton icon="key" label="Apply" onClick={() => patchAdmin(user, { password: passwordReset[user.id] || generateTempPassword() })} disabled={isSaving} />
                                                    </div>
                                                </div>
                                            </div>
                                        </td>
                                    </tr>
                                ))}
                                {filteredUsers.length === 0 && (
                                    <tr>
                                        <td colSpan={8} className="py-10 text-center text-sm font-bold text-slate-500">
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
        </DashboardPageWrapper>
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
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {moduleOptions.map((module) => (
                <label key={module.key} className="flex h-10 items-center justify-between gap-2 rounded-xl border border-slate-200 px-3 text-sm font-black text-slate-700">
                    <span>{module.label}</span>
                    <input
                        type="checkbox"
                        checked={modules[module.key] !== false}
                        onChange={(event) => onChange(module.key, event.target.checked)}
                        className="h-4 w-4 accent-[var(--color-primary)]"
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
