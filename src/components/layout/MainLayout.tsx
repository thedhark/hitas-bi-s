import { useEffect, useRef, useState } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import Sidebar from './Sidebar';
import Header from './Header';
import { resolveHospitalConfig, useDataStore } from '../../context/dataStore';
import { resolveServiceLabels } from '../../utils/serviceLabels';

const pageTitles: Record<string, string> = {
  '/': 'Dashboard',
    '/dashboard': 'Dashboard',
    '/workspace': 'My Workspace',
    '/patients': 'Patients',
    '/appointments': 'Appointments',
    '/billing': 'Billing',
    '/pharmacy': 'Pharmacy',
    '/labs': 'Labs',
    '/labs/templates': 'Lab Templates',
    '/beds': 'Bed Management',
    '/beds/insights': 'Bed Insights',
    '/surgeries': 'Surgeries',
    '/surgeries/templates': 'Surgery Templates',
    '/hr': 'Human Resources',
    '/intelligence': 'Intelligence',
    '/admin': 'Admin Settings',
    '/layout-config': 'Layout Configuration',
    '/assets': 'Asset Registry',
    '/audit': 'Audit Log',
};

const resolvePageTitle = (pathname: string, fallbackTitle: string, serviceLabels = resolveServiceLabels()) => {
    if (pathname === '/pharmacy') return serviceLabels.pharmacy;
    if (pathname === '/labs') return serviceLabels.labs;
    if (pathname === '/labs/templates') return serviceLabels.labTemplate;
    const direct = pageTitles[pathname];
    if (direct) return direct;
    if (pathname.startsWith('/patients/')) return 'Patient Portfolio';
    if (pathname.startsWith('/hr/')) return 'Staff Profile';
    if (pathname.startsWith('/beds/')) return 'Bed Dashboard';
    if (pathname.startsWith('/intelligence/')) return 'Intelligence';
    return fallbackTitle;
};

export default function MainLayout() {
    const { state } = useDataStore();
    const [isCollapsed, setIsCollapsed] = useState(false);
    const [mobileOpen, setMobileOpen] = useState(false);
    const [isSidebarAnimating, setIsSidebarAnimating] = useState(false);
    const location = useLocation();
    const mainScrollRef = useRef<HTMLElement | null>(null);
    const shellPanelHeight = 'calc(100vh - var(--vanta-header-height, 64px) - (var(--vanta-shell-gap, 10px) * 3))';
    const SIDEBAR_TOTAL_MS = 520;
    const routeContentKey = `${location.pathname}${location.search}`;

    const handleSidebarToggle = () => {
        if (isSidebarAnimating) return;
        setIsSidebarAnimating(true);
        setIsCollapsed((prev) => !prev);
        window.setTimeout(
            () => {
                setIsSidebarAnimating(false);
            },
            SIDEBAR_TOTAL_MS
        );
    };

    const hospitalConfig = resolveHospitalConfig(state.hospitalConfig, state.currentUser);
    const serviceLabels = resolveServiceLabels(hospitalConfig);
    const title = resolvePageTitle(location.pathname, hospitalConfig.name || 'Hospital Workspace', serviceLabels);

    useEffect(() => {
        const mediaQuery = window.matchMedia('(min-width: 768px)');
        const handleDesktopMode = (event: MediaQueryListEvent | MediaQueryList) => {
            if (event.matches) {
                setMobileOpen(false);
            }
        };

        handleDesktopMode(mediaQuery);
        const listener = (event: MediaQueryListEvent) => handleDesktopMode(event);
        mediaQuery.addEventListener('change', listener);

        return () => mediaQuery.removeEventListener('change', listener);
    }, []);

    useEffect(() => {
        document.title = 'Hitas BI';
    }, [location.pathname, location.search]);

    useEffect(() => {
        if (mainScrollRef.current) {
            mainScrollRef.current.scrollTo({ top: 0, left: 0, behavior: 'auto' });
        }
    }, [location.pathname, location.search]);

    return (
        <div className="flex h-screen overflow-hidden print:h-auto print:overflow-visible bg-bg-light">
            <div className="print:hidden h-full z-10 shrink-0">
                <Sidebar
                    isCollapsed={isCollapsed}
                    onToggle={handleSidebarToggle}
                    toggleDisabled={isSidebarAnimating}
                />
            </div>

            {mobileOpen && (
                <div className="fixed inset-0 z-40 md:hidden print:hidden">
                    <div className="absolute inset-0 bg-black/50 backdrop-blur-sm" onClick={() => setMobileOpen(false)}></div>
                    <aside
                        className="absolute left-0 top-0 bottom-0 bg-surface-light shadow-2xl z-50 animate-slide-in"
                        style={{ width: 'var(--vanta-mobile-sidebar-width, min(84vw, 320px))' }}
                    >
                        <Sidebar
                            isCollapsed={false}
                            isMobile
                            onMobileClose={() => setMobileOpen(false)}
                        />
                    </aside>
                </div>
            )}

            <main
                ref={mainScrollRef}
                className="flex-1 overflow-y-scroll overflow-x-hidden print:overflow-visible bg-bg-light"
            >
                <div className={`print:hidden ${mobileOpen ? 'hidden md:block' : 'block'}`}>
                    <Header
                        title={title}
                        onMobileMenuToggle={() => setMobileOpen(true)}
                        isSidebarCollapsed={isCollapsed}
                        onSidebarToggle={handleSidebarToggle}
                    />
                </div>

                <div
                    className="flex-1 flex flex-col min-h-[calc(100vh-var(--vanta-header-height,76px)-(var(--vanta-header-margin,14px)*3))] page-container"
                    style={{
                        marginTop: 'var(--vanta-shell-gap, 10px)',
                        ['--vanta-shell-panel-height' as any]: shellPanelHeight
                    }}
                >
                    <div
                        key={routeContentKey}
                        className="flex-1 mx-auto"
                        style={{ width: 'calc(100% - (var(--vanta-shell-gap, 10px) * 2))' }}
                    >
                        <Outlet />
                    </div>


                </div>
            </main>
        </div>
    );
}
