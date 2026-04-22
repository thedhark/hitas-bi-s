import { useEffect, lazy, Suspense } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { useDataStore } from './context/dataStore';
import MainLayout from './components/layout/MainLayout';
import PageLoader from './components/ui/PageLoader';
import ProtectedRoute from './components/layout/ProtectedRoute';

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

const darkenHex = (hex: string, amount = 0.16) => {
    const safe = normalizeHexColor(hex, '#10B981');
    const { r, g, b } = hexToRgb(safe);
    const factor = 1 - Math.max(0, Math.min(1, amount));
    const out = [clampChannel(r * factor), clampChannel(g * factor), clampChannel(b * factor)];
    return `#${out.map((channel) => channel.toString(16).padStart(2, '0')).join('').toUpperCase()}`;
};

const PatientsPage = lazy(() => import('./pages/PatientsPage'));
const DashboardPage = lazy(() => import('./pages/DashboardPage'));
const PatientProfilePage = lazy(() => import('./pages/PatientProfilePage'));
const AppointmentsPage = lazy(() => import('./pages/AppointmentsPage'));
const ConsultationPage = lazy(() => import('./pages/ConsultationPage'));
const BillingPage = lazy(() => import('./pages/BillingPage'));
const PharmacyPage = lazy(() => import('./pages/PharmacyPage'));
const LabsPage = lazy(() => import('./pages/LabsPage'));
const LabTemplatesPage = lazy(() => import('./pages/LabTemplatesPage'));
const BedManagementPage = lazy(() => import('./pages/BedManagementPage'));
const BedManagementInsightsPage = lazy(() => import('./pages/BedManagementInsightsPage'));
const BedPatientDashboardPage = lazy(() => import('./pages/BedPatientDashboardPage'));
const SurgeriesPage = lazy(() => import('./pages/SurgeriesPage'));
const SurgeryTemplatesPage = lazy(() => import('./pages/SurgeryTemplatesPage'));
const AssetsPage = lazy(() => import('./pages/AssetsPage'));
const HrPage = lazy(() => import('./pages/HrPage'));
const LayoutConfigPage = lazy(() => import('./pages/LayoutConfigPage'));
const AdminSettingsPage = lazy(() => import('./pages/AdminSettingsPage'));
const PlatformAdminPage = lazy(() => import('./pages/PlatformAdminPage'));
const StaffProfilePage = lazy(() => import('./pages/StaffProfilePage'));
const LoginPage = lazy(() => import('./pages/LoginPage'));
const WorkspaceDashboardPage = lazy(() => import('./pages/WorkspaceDashboardPage'));
const IntelligencePage = lazy(() => import('./pages/IntelligencePage'));

function HomeRedirector() {
    const { state } = useDataStore();
    const role = state.currentUser?.role;

    if (!role) return <Navigate to="/login" replace />;

    switch (role) {
        case 'App Super Admin':
            return <Navigate to="/platform-admin" replace />;
        case 'Super Admin':
        case 'Admin':
        case 'IT Manager':
        case 'Finance Manager':
            return <Navigate to="/dashboard" replace />;
        case 'Chief Medical Officer':
        case 'Senior Consultant':
        case 'Doctor':
        case 'Senior Doctor':
        case 'Junior Doctor':
            return <Navigate to="/appointments" replace />;
        case 'Head Nurse':
        case 'Nurse':
        case 'Ward In-charge':
            return <Navigate to="/beds" replace />;
        case 'Pharmacist':
            return <Navigate to="/pharmacy" replace />;
        case 'Lab Technician':
            return <Navigate to="/labs" replace />;
        case 'Front Desk':
        case 'Receptionist':
            return <Navigate to="/appointments" replace />;
        case 'HR Manager':
            return <Navigate to="/hr" replace />;
        case 'Finance Executive':
            return <Navigate to="/billing" replace />;
        default:
            return <Navigate to="/workspace" replace />;
    }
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

        document.documentElement.style.setProperty('--brand-primary', primary);
        document.documentElement.style.setProperty('--brand-primary-dark', primaryDark);
        document.documentElement.style.setProperty('--brand-primary-light', primaryLight);
        document.documentElement.style.setProperty('--brand-accent', accent);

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
        const gradientEnd = useSecond ? gradientEndBase : gradientStart;
        const sidebarDesign = config.sidebarDesign || 'gradient-bleed';
        const noShadows = config.disableShadows ?? true;

        document.documentElement.style.setProperty('--color-gradient-start', gradientStart);
        document.documentElement.style.setProperty('--color-gradient-end', gradientEnd);
        document.documentElement.setAttribute('data-sidebar-design', sidebarDesign);
        document.documentElement.setAttribute('data-no-shadows', noShadows ? 'true' : 'false');
    }, [
        config.primaryColor,
        config.accentColor,
        config.gradientStartColor,
        config.gradientEndColor,
        config.gradientUseSecondColor,
        config.gradientSyncWithBrand,
        config.sidebarDesign,
        config.disableShadows
    ]);

    return (
        <BrowserRouter>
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
                            <Route path="workspace" element={<WorkspaceDashboardPage />} />

                            <Route
                                element={
                                    <ProtectedRoute
                                        requiredModule="dashboard"
                                        allowedRoles={['Super Admin', 'Admin', 'IT Manager', 'Finance Manager']}
                                    />
                                }
                            >
                                <Route path="dashboard" element={<DashboardPage />} />
                            </Route>

                            <Route element={<ProtectedRoute requiredModule="patients" />}>
                                <Route path="patients" element={<PatientsPage />} />
                                <Route path="patients/:uhid" element={<PatientProfilePage />} />
                            </Route>

                            <Route element={<ProtectedRoute requiredModule="appointments" />}>
                                <Route path="appointments" element={<AppointmentsPage />} />
                                <Route path="consultation" element={<ConsultationPage />} />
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

                            <Route element={<ProtectedRoute requiredModule="reports" />}>
                                <Route path="intelligence" element={<IntelligencePage />} />
                                <Route path="intelligence/:sectionParam" element={<IntelligencePage />} />
                            </Route>
                        </Route>
                    </Route>

                    <Route path="*" element={<Navigate to="/" replace />} />
                </Routes>
            </Suspense>
        </BrowserRouter>
    );
}

export default App;
