import { useEffect, lazy, Suspense } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { useDataStore } from './context/dataStore';
import MainLayout from './components/layout/MainLayout';
import PageLoader from './components/ui/PageLoader';
import ProtectedRoute from './components/layout/ProtectedRoute';
import { resolvePermissionProfile } from './context/dataStore';
import { WORKSPACE_ALLOWED_ROLES } from './utils/roles';

const LAZY_RETRY_KEY = 'hitas:lazy-import-retried';

const clampChannel = (value: number) => Math.max(0, Math.min(255, Math.round(value)));

const normalizeHexColor = (value: string, fallback: string) => {
    const trimmed = String(value || '').trim();
    const match = trimmed.match(/^#?([0-9a-f]{3}|[0-9a-f]{6})$/i);
    if (!match) return fallback;
    const raw = match[1];
    if (raw.length === 3) {
        return `#${raw.split('').map((char) => `${char}${char}`).join('').toUpperCase()}`;
    }
    return `#${raw.toUpperCase()}`;
};

const hexToRgb = (hex: string) => {
    const safe = normalizeHexColor(hex, '#10B981').slice(1);
    const parsed = Number.parseInt(safe, 16);
    return {
        r: (parsed >> 16) & 255,
        g: (parsed >> 8) & 255,
        b: parsed & 255
    };
};

const toRgba = (hex: string, alpha: number) => {
    const { r, g, b } = hexToRgb(hex);
    const safeAlpha = Math.max(0, Math.min(1, alpha));
    return `rgba(${r}, ${g}, ${b}, ${safeAlpha})`;
};

const toRgbValue = (hex: string) => {
    const { r, g, b } = hexToRgb(hex);
    return `${r} ${g} ${b}`;
};

const darkenHex = (hex: string, amount = 0.16) => {
    const safe = normalizeHexColor(hex, '#10B981');
    const { r, g, b } = hexToRgb(safe);
    const factor = 1 - Math.max(0, Math.min(1, amount));
    const out = [clampChannel(r * factor), clampChannel(g * factor), clampChannel(b * factor)];
    return `#${out.map((channel) => channel.toString(16).padStart(2, '0')).join('').toUpperCase()}`;
};

const lazyWithChunkRecovery = <TModule extends { default: React.ComponentType<any> }>(
    importer: () => Promise<TModule>
) =>
    lazy(async () => {
        try {
            const module = await importer();
            sessionStorage.removeItem(LAZY_RETRY_KEY);
            return module;
        } catch (error) {
            const message = error instanceof Error ? error.message : String(error ?? '');
            const isChunkLoadFailure = /Failed to fetch dynamically imported module|Importing a module script failed|Loading chunk/i.test(message);
            const alreadyRetried = sessionStorage.getItem(LAZY_RETRY_KEY) === 'true';

            if (isChunkLoadFailure && !alreadyRetried) {
                sessionStorage.setItem(LAZY_RETRY_KEY, 'true');
                window.location.reload();
                return new Promise<TModule>(() => {});
            }

            sessionStorage.removeItem(LAZY_RETRY_KEY);
            throw error;
        }
    });

const loadPatientsPage = () => import('./pages/PatientsPage');
const loadDashboardPage = () => import('./pages/DashboardPage');
const loadPatientProfilePage = () => import('./pages/PatientProfilePage');
const loadAppointmentsPage = () => import('./pages/AppointmentsPage');
const loadBillingPage = () => import('./pages/BillingPage');
const loadPharmacyPage = () => import('./pages/PharmacyPage');
const loadLabsPage = () => import('./pages/LabsPage');
const loadLabTemplatesPage = () => import('./pages/LabTemplatesPage');
const loadBedManagementPage = () => import('./pages/BedManagementPage');
const loadBedManagementInsightsPage = () => import('./pages/BedManagementInsightsPage');
const loadBedPatientDashboardPage = () => import('./pages/BedPatientDashboardPage');
const loadSurgeriesPage = () => import('./pages/SurgeriesPage');
const loadSurgeryTemplatesPage = () => import('./pages/SurgeryTemplatesPage');
const loadAssetsPage = () => import('./pages/AssetsPage');
const loadHrPage = () => import('./pages/HrPage');
const loadLayoutConfigPage = () => import('./pages/LayoutConfigPage');
const loadAdminSettingsPage = () => import('./pages/AdminSettingsPage');
const loadPlatformAdminPage = () => import('./pages/PlatformAdminPage');
const loadStaffProfilePage = () => import('./pages/StaffProfilePage');
const loadLoginPage = () => import('./pages/LoginPage');
const loadWorkspaceDashboardPage = () => import('./pages/WorkspaceDashboardPage');
const loadIntelligencePage = () => import('./pages/IntelligencePage');

const PatientsPage = lazyWithChunkRecovery(loadPatientsPage);
const DashboardPage = lazyWithChunkRecovery(loadDashboardPage);
const PatientProfilePage = lazyWithChunkRecovery(loadPatientProfilePage);
const AppointmentsPage = lazyWithChunkRecovery(loadAppointmentsPage);
const BillingPage = lazyWithChunkRecovery(loadBillingPage);
const PharmacyPage = lazyWithChunkRecovery(loadPharmacyPage);
const LabsPage = lazyWithChunkRecovery(loadLabsPage);
const LabTemplatesPage = lazyWithChunkRecovery(loadLabTemplatesPage);
const BedManagementPage = lazyWithChunkRecovery(loadBedManagementPage);
const BedManagementInsightsPage = lazyWithChunkRecovery(loadBedManagementInsightsPage);
const BedPatientDashboardPage = lazyWithChunkRecovery(loadBedPatientDashboardPage);
const SurgeriesPage = lazyWithChunkRecovery(loadSurgeriesPage);
const SurgeryTemplatesPage = lazyWithChunkRecovery(loadSurgeryTemplatesPage);
const AssetsPage = lazyWithChunkRecovery(loadAssetsPage);
const HrPage = lazyWithChunkRecovery(loadHrPage);
const LayoutConfigPage = lazyWithChunkRecovery(loadLayoutConfigPage);
const AdminSettingsPage = lazyWithChunkRecovery(loadAdminSettingsPage);
const PlatformAdminPage = lazyWithChunkRecovery(loadPlatformAdminPage);
const StaffProfilePage = lazyWithChunkRecovery(loadStaffProfilePage);
const LoginPage = lazyWithChunkRecovery(loadLoginPage);
const WorkspaceDashboardPage = lazyWithChunkRecovery(loadWorkspaceDashboardPage);
const IntelligencePage = lazyWithChunkRecovery(loadIntelligencePage);

const routePreloaders = [
    loadDashboardPage,
    loadWorkspaceDashboardPage,
    loadPatientsPage,
    loadPatientProfilePage,
    loadAppointmentsPage,
    loadBillingPage,
    loadPharmacyPage,
    loadLabsPage,
    loadLabTemplatesPage,
    loadBedManagementPage,
    loadBedManagementInsightsPage,
    loadBedPatientDashboardPage,
    loadSurgeriesPage,
    loadSurgeryTemplatesPage,
    loadHrPage,
    loadAdminSettingsPage,
    loadLayoutConfigPage,
    loadAssetsPage,
    loadIntelligencePage,
];

function HomeRedirector() {
    const { state } = useDataStore();
    const role = state.currentUser?.role;
    const permissionProfile = resolvePermissionProfile(role);

    if (!role) return <Navigate to="/login" replace />;

    switch (permissionProfile) {
        case 'App Super Admin':
            return <Navigate to="/platform-admin" replace />;
        case 'Super Admin':
        case 'Admin':
            return <Navigate to="/dashboard" replace />;
        case 'Consultancy':
            return <Navigate to="/appointments" replace />;
        case 'Nursing':
            return <Navigate to="/beds" replace />;
        case 'Pharmacy':
            return <Navigate to="/pharmacy" replace />;
        case 'Lab':
            return <Navigate to="/labs" replace />;
        case 'Front Desk':
            return <Navigate to="/appointments" replace />;
        case 'Human Resources':
            return <Navigate to="/hr" replace />;
        default:
            return <Navigate to="/workspace" replace />;
    }
}

function AppRoutes() {
    return (
        <Suspense fallback={<PageLoader />}>
            <Routes>
                <Route path="/login" element={<LoginPage />} />
                <Route element={<ProtectedRoute allowedRoles={['App Super Admin']} />}>
                    <Route path="/platform-admin" element={<PlatformAdminPage />} />
                </Route>

                <Route element={<MainLayout />}>
                    <Route element={<ProtectedRoute />}>
                        <Route index element={<HomeRedirector />} />
                        <Route path="profile" element={<StaffProfilePage />} />
                        <Route element={<ProtectedRoute allowedRoles={WORKSPACE_ALLOWED_ROLES} />}>
                            <Route path="workspace" element={<WorkspaceDashboardPage />} />
                        </Route>

                        <Route
                            element={
                                <ProtectedRoute
                                    requiredModule="dashboard"
                                    allowedRoles={['Super Admin', 'Admin', 'IT Manager']}
                                />
                            }
                        >
                            <Route path="dashboard" element={<DashboardPage />} />
                        </Route>

                        <Route element={<ProtectedRoute requiredModule="patients" />}>
                            <Route path="patients" element={<PatientsPage />} />
                        </Route>
                        <Route element={<ProtectedRoute />}>
                            <Route path="patients/:uhid" element={<PatientProfilePage />} />
                        </Route>

                        <Route element={<ProtectedRoute requiredModule="appointments" />}>
                            <Route path="appointments" element={<AppointmentsPage />} />
                        </Route>

                        <Route element={<ProtectedRoute requiredModule="billing" />}>
                            <Route path="billing" element={<BillingPage />} />
                        </Route>

                        <Route element={<ProtectedRoute requiredModule="pharmacy" />}>
                            <Route path="pharmacy" element={<PharmacyPage />} />
                        </Route>

                        <Route element={<ProtectedRoute requiredModule="labs" />}>
                            <Route path="labs" element={<LabsPage />} />
                            <Route path="labs/templates" element={<LabTemplatesPage />} />
                        </Route>

                        <Route element={<ProtectedRoute requiredModule="beds" />}>
                            <Route path="beds" element={<BedManagementPage />} />
                            <Route path="beds/insights" element={<BedManagementInsightsPage />} />
                            <Route path="beds/:wardId/:bedId" element={<BedPatientDashboardPage />} />
                        </Route>

                        <Route element={<ProtectedRoute requiredModule="surgeries" />}>
                            <Route path="surgeries" element={<SurgeriesPage />} />
                            <Route path="surgeries/templates" element={<SurgeryTemplatesPage />} />
                        </Route>

                        <Route element={<ProtectedRoute requiredModule="hr" />}>
                            <Route path="hr" element={<HrPage />} />
                            <Route path="hr/:id" element={<StaffProfilePage />} />
                        </Route>

                        <Route element={<ProtectedRoute requiredModule="settings" />}>
                            <Route path="admin" element={<AdminSettingsPage />} />
                            <Route path="layout-config" element={<LayoutConfigPage />} />
                            <Route path="assets" element={<AssetsPage />} />
                        </Route>

                        <Route element={<ProtectedRoute requiredModule="reports" allowedRoles={['Super Admin', 'Admin']} />}>
                            <Route path="intelligence" element={<IntelligencePage />} />
                            <Route path="intelligence/:sectionParam" element={<IntelligencePage />} />
                        </Route>
                    </Route>
                </Route>

                <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
        </Suspense>
    );
}

function App() {
    const { state } = useDataStore();
    const config = state.hospitalConfig;

    useEffect(() => {
        const primary = normalizeHexColor(config.primaryColor, '#10B981');
        const accent = normalizeHexColor(config.accentColor, '#E91E6D');
        const gradientStartDefault = '#10B981';
        const gradientEndDefault = '#3B82F6';
        const primaryDark = darkenHex(primary, 0.16);
        const primaryLight = toRgba(primary, 0.12);
        const accentLight = toRgba(accent, 0.12);
        const gradientsDisabled = config.disableGradients ?? false;

        document.documentElement.style.setProperty('--brand-primary', primary);
        document.documentElement.style.setProperty('--brand-primary-dark', primaryDark);
        document.documentElement.style.setProperty('--brand-primary-light', primaryLight);
        document.documentElement.style.setProperty('--brand-primary-rgb', toRgbValue(primary));
        document.documentElement.style.setProperty('--brand-accent', accent);
        document.documentElement.style.setProperty('--brand-accent-rgb', toRgbValue(accent));

        document.documentElement.style.setProperty('--color-primary', primary);
        document.documentElement.style.setProperty('--color-primary-dark', primaryDark);
        document.documentElement.style.setProperty('--color-primary-light', primaryLight);
        document.documentElement.style.setProperty('--color-secondary', accent);
        document.documentElement.style.setProperty('--color-accent', accent);
        document.documentElement.style.setProperty('--color-accent-light', accentLight);

        const syncGradient = config.gradientSyncWithBrand ?? false;
        const useSecond = config.gradientUseSecondColor ?? true;
        const gradientStart = normalizeHexColor(
            syncGradient ? primary : (config.gradientStartColor || gradientStartDefault),
            gradientStartDefault
        );
        const gradientEndBase = normalizeHexColor(
            syncGradient ? accent : (config.gradientEndColor || gradientEndDefault),
            gradientEndDefault
        );
        const gradientEnd = gradientsDisabled ? gradientStart : (useSecond ? gradientEndBase : gradientStart);
        const sidebarDesign = config.sidebarDesign || 'gradient-bleed';
        const noShadows = config.disableShadows ?? true;

        document.documentElement.style.setProperty('--color-gradient-start', gradientStart);
        document.documentElement.style.setProperty('--color-gradient-end', gradientEnd);
        document.documentElement.setAttribute('data-sidebar-design', sidebarDesign);
        document.documentElement.setAttribute('data-gradients', gradientsDisabled ? 'false' : 'true');
        document.documentElement.setAttribute('data-no-shadows', noShadows ? 'true' : 'false');
    }, [
        config.primaryColor,
        config.accentColor,
        config.gradientStartColor,
        config.gradientEndColor,
        config.gradientUseSecondColor,
        config.gradientSyncWithBrand,
        config.disableGradients,
        config.sidebarDesign,
        config.disableShadows
    ]);

    useEffect(() => {
        let cancelled = false;
        const preloadRoutes = () => {
            if (cancelled) return;
            routePreloaders.forEach((loader) => {
                void loader();
            });
        };

        const requestIdle = (window as Window & {
            requestIdleCallback?: (callback: () => void) => number;
            cancelIdleCallback?: (id: number) => void;
        }).requestIdleCallback;

        const cancelIdle = (window as Window & {
            requestIdleCallback?: (callback: () => void) => number;
            cancelIdleCallback?: (id: number) => void;
        }).cancelIdleCallback;

        const usedIdleCallback = typeof requestIdle === 'function';
        const handle = usedIdleCallback
            ? requestIdle(preloadRoutes)
            : window.setTimeout(preloadRoutes, 1200);

        return () => {
            cancelled = true;
            if (usedIdleCallback && typeof cancelIdle === 'function') {
                cancelIdle(handle);
                return;
            }
            window.clearTimeout(handle as number);
        };
    }, []);

    return (
        <BrowserRouter>
            <AppRoutes />
        </BrowserRouter>
    );
}

export default App;
