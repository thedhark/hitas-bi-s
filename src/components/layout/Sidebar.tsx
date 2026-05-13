import { NavLink } from 'react-router-dom';
import { useEffect, useMemo, useState } from 'react';
import { resolveHospitalConfig, useDataStore, type ModulePermissions } from '../../context/dataStore';
import { usePermissions } from '../../hooks/usePermissions';
import { isWorkspaceAllowedRole } from '../../utils/roles';
import { resolveServiceLabels } from '../../utils/serviceLabels';

interface SidebarProps {
    isCollapsed: boolean;
    onToggle?: () => void;
    toggleDisabled?: boolean;
    isMobile?: boolean;
    onMobileClose?: () => void;
}

const mainNav: { label: string; icon: string; to: string; module?: keyof ModulePermissions }[] = [
  { label: 'Dashboard', icon: 'grid_view', to: '/dashboard', module: 'dashboard' },
    { label: 'My Workspace', icon: 'workspaces', to: '/workspace' },
    { label: 'Patients', icon: 'groups', to: '/patients', module: 'patients' },
    { label: 'Appointments', icon: 'event_available', to: '/appointments', module: 'appointments' },
    { label: 'Billing', icon: 'receipt_long', to: '/billing', module: 'billing' },
    { label: 'Pharmacy', icon: 'medication', to: '/pharmacy', module: 'pharmacy' },
    { label: 'Labs', icon: 'biotech', to: '/labs', module: 'labs' },
    { label: 'Bed Management', icon: 'hotel', to: '/beds', module: 'beds' },
    { label: 'Surgeries', icon: 'medical_services', to: '/surgeries', module: 'surgeries' },
    { label: 'Human Resources', icon: 'badge', to: '/hr', module: 'hr' },
    { label: 'Intelligence', icon: 'insights', to: '/intelligence', module: 'reports' },
    { label: 'Admin Settings', icon: 'settings_suggest', to: '/admin', module: 'settings' },
];

const INTELLIGENCE_ALLOWED_ROLES = new Set(['Super Admin', 'Admin']);

export default function Sidebar({ isCollapsed, onToggle, toggleDisabled, isMobile, onMobileClose }: SidebarProps) {
    const { state } = useDataStore();
    const currentUser = state.currentUser;
    const permissions = usePermissions();
    const hospitalConfig = resolveHospitalConfig(state.hospitalConfig, currentUser);
    const serviceLabels = resolveServiceLabels(hospitalConfig);
    const gradientsDisabled = hospitalConfig.disableGradients ?? false;

    const currentDesign = hospitalConfig.sidebarDesign || 'gradient-bleed';
    const linkBase =
        'group flex items-center text-sm font-semibold transition-colors duration-200 relative overflow-hidden focus:outline-none';
    const linkInactive = 'text-slate-500 hover:text-[var(--color-primary)] hover:bg-slate-50/80';
    const linkActive = currentDesign === 'gradient-bleed' && !gradientsDisabled
        ? 'text-white bg-gradient-to-r from-[var(--color-gradient-start)] to-[var(--color-gradient-end)] border-l-4 border-[var(--color-primary)]'
        : 'text-[var(--color-primary)] bg-[var(--color-primary-light)] shadow-[inset_0_1px_1px_rgba(255,255,255,0.6),0_2px_4px_rgba(0,0,0,0.02)] border-l-4 border-[var(--color-primary)]';
    const widthMotion = 'transition-[width] duration-320 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none';
    const labelMotion = 'transition-[opacity,transform,max-width,margin] duration-220 ease-[cubic-bezier(0.2,0.8,0.2,1)] motion-reduce:transition-none';
    const paddingMotion = 'transition-[padding] duration-320 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none';
    const TEXT_LEAD_MS = 180;
    const [shellCollapsed, setShellCollapsed] = useState(isCollapsed);
    const [textHidden, setTextHidden] = useState(isCollapsed);

    useEffect(() => {
        let timer: number | null = null;
        if (isCollapsed) {
            // Close: text first, then shell.
            setTextHidden(true);
            timer = window.setTimeout(() => setShellCollapsed(true), TEXT_LEAD_MS);
        } else {
            // Open: shell first, then text.
            setShellCollapsed(false);
            timer = window.setTimeout(() => setTextHidden(false), TEXT_LEAD_MS);
        }
        return () => {
            if (timer !== null) window.clearTimeout(timer);
        };
    }, [isCollapsed]);

    const filteredMainNav = useMemo(() => {
        if (!permissions) return [];
        return mainNav.filter((item) => {
            if (item.to === '/intelligence' && !INTELLIGENCE_ALLOWED_ROLES.has(currentUser?.role || '')) {
                return false;
            }
            if (item.to === '/workspace' && !isWorkspaceAllowedRole(currentUser?.role)) {
                return false;
            }
            return !item.module || permissions[item.module] !== 'none';
        }).map(item => {
            if (item.module === 'pharmacy') return { ...item, label: serviceLabels.pharmacy };
            if (item.module === 'labs') return { ...item, label: serviceLabels.labs };
            return item;
        });
    }, [currentUser?.role, permissions, serviceLabels.labs, serviceLabels.pharmacy]);
    const logoFrameClassName = shellCollapsed ? 'h-10 w-10 rounded-2xl' : 'h-11 w-14 rounded-[18px]';
    const logoImageClassName = shellCollapsed ? 'h-full w-full object-contain object-center p-1' : 'h-full w-full object-contain object-center px-2 py-1.5';

    const handleNavClick = (_event: React.MouseEvent<HTMLAnchorElement>, _targetPath: string) => {
        if (isMobile) {
            onMobileClose?.();
        }
    };

    if (!currentUser || !permissions) return null;

    return (
        <aside
            data-design={currentDesign}
            className={`bg-white border border-slate-200 flex flex-col relative shadow-[var(--vanta-shadow-360)] will-change-[width] ${isMobile ? 'flex w-full max-w-full' : `hidden md:flex ${widthMotion} ${shellCollapsed ? 'w-[var(--vanta-sidebar-collapsed)]' : 'w-[var(--vanta-sidebar-width)]'}`
                } overflow-visible`}
            style={{
                marginLeft: !isMobile ? 'var(--vanta-shell-gap, 10px)' : '0',
                marginTop: !isMobile ? 'var(--vanta-shell-gap, 10px)' : '0',
                marginBottom: !isMobile ? 'var(--vanta-shell-gap, 10px)' : '0',
                height: !isMobile ? 'calc(100vh - (var(--vanta-shell-gap, 10px) * 2))' : '100%',
                borderRadius: !isMobile
                    ? (currentDesign === 'gradient-bleed' && !gradientsDisabled
                        ? 'var(--vanta-sidebar-radius, 20px) var(--vanta-sidebar-right-curve, 34px) var(--vanta-sidebar-right-curve, 34px) var(--vanta-sidebar-radius, 20px)'
                        : 'var(--vanta-sidebar-radius, 20px)')
                    : '0',
            }}
        >
            <div className="flex h-full flex-col overflow-hidden">
            <div
                className="shrink-0 relative flex items-stretch overflow-hidden"
                style={{
                    height: 'var(--vanta-sidebar-brand-height, 88px)',
                    paddingLeft: '0',
                    paddingRight: '0'
                }}
            >
                <div
                    className={`min-w-0 flex-1 flex items-center overflow-hidden ${paddingMotion} ${shellCollapsed ? 'justify-center' : ''}`}
                    style={{
                        paddingLeft: shellCollapsed ? '0' : 'var(--vanta-sidebar-px, 28px)',
                        paddingRight: shellCollapsed
                            ? '0'
                            : (!isMobile && onToggle
                                ? 'calc((var(--vanta-sidebar-px, 28px) * 0.72) + 30px)'
                                : 'calc(var(--vanta-sidebar-px, 28px) * 0.72)')
                    }}
                >
                    <div className={`shrink-0 flex items-center justify-center relative transition-[width,height] duration-300 ${logoFrameClassName}`}>
                        {hospitalConfig.logo ? (
                            <div className={`bg-white border border-slate-100 flex items-center justify-center overflow-hidden shadow-sm relative z-10 transition-[width,height,border-radius] duration-300 ${logoFrameClassName}`}>
                                <img src={hospitalConfig.logo} className={logoImageClassName} alt={`${hospitalConfig.name} logo`} />
                            </div>
                        ) : (
                            <div className={`bg-white border border-slate-200 flex items-center justify-center shadow-sm relative z-10 transition-[width,height,border-radius] duration-300 ${logoFrameClassName}`}>
                                <div className="w-6 h-6 border-2 border-slate-400 rounded-full border-t-transparent animate-spin duration-1000" />
                                <div className="absolute w-2 h-2 bg-slate-500 rounded-full" />
                            </div>
                        )}
                    </div>
                    <div
                        className={`flex items-center overflow-hidden whitespace-nowrap ${labelMotion} ${textHidden ? 'max-w-0 opacity-0 ml-0 -translate-x-2' : 'max-w-[200px] opacity-100 ml-4 translate-x-0'
                            }`}
                    >
                        <span className="text-xl font-black text-slate-900 tracking-tight leading-none group cursor-default truncate w-full">
                            {hospitalConfig.name}
                        </span>
                    </div>
                </div>
                {!isMobile && onToggle && (
                    <button
                        onClick={onToggle}
                        disabled={toggleDisabled}
                        aria-label={isCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
                        className="ui-icon-button group absolute z-10 flex h-10 w-10 items-center justify-center rounded-full border border-slate-200 bg-white/95 text-slate-500 shadow-[0_0_0_4px_rgba(255,255,255,0.9),0_8px_18px_-10px_rgba(15,23,42,0.35)] transition-colors duration-200 active:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-60"
                        style={{
                            top: 'calc((var(--vanta-sidebar-px, 28px) * 0.9) + var(--vanta-sidebar-toggle-y, 0px))',
                            right: 'calc(0px + var(--vanta-sidebar-toggle-x, 0px))',
                            transform: 'translate(35%, 0)',
                        }}
                    >
                        <span
                            className={`material-icons-outlined text-[20px] transition-transform duration-300 ${isCollapsed ? 'rotate-180' : ''}`}
                        >
                            chevron_left
                        </span>
                        <span className="sr-only">
                            {isCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
                        </span>
                    </button>
                )}
            </div>

            <nav
                className={`flex-1 overflow-y-auto overflow-x-hidden hide-scrollbar pb-6 flex flex-col ${paddingMotion}`}
                style={{
                    paddingLeft: shellCollapsed ? '0' : 'calc(var(--vanta-sidebar-px,28px) * 0.75)',
                    paddingRight: shellCollapsed ? '0' : 'calc(var(--vanta-sidebar-px,28px) * 0.75)',
                    justifyContent: 'var(--vanta-sidebar-nav-justify, flex-start)'
                }}
            >
                <ul style={{ display: 'flex', flexDirection: 'column', gap: 'var(--vanta-sidebar-item-gap, 0px)' }}>
                    {filteredMainNav.map((item) => (
                        <li key={item.to}>
                            <NavLink
                                to={item.to}
                                end={item.to === '/'}
                                title={shellCollapsed ? item.label : undefined}
                                className={({ isActive }) =>
                                    `${linkBase} sidebar-link ${isActive ? `sidebar-link-active ${linkActive}` : linkInactive} ${shellCollapsed ? 'justify-center w-full' : 'w-full'}`
                                }
                                style={({ isActive }) => ({
                                    height: 'var(--vanta-sidebar-item-height, 54px)',
                                    borderRadius:
                                        isActive && currentDesign === 'gradient-bleed' && !gradientsDisabled
                                            ? 'var(--vanta-sidebar-item-active-left-radius, 0px) var(--vanta-sidebar-item-active-right-radius, 22px) var(--vanta-sidebar-item-active-right-radius, 22px) var(--vanta-sidebar-item-active-left-radius, 0px)'
                                            : 'var(--vanta-sidebar-item-radius, 14px)',
                                    paddingLeft: shellCollapsed ? '0' : 'var(--vanta-sidebar-px, 28px)',
                                    paddingRight: shellCollapsed ? '0' : 'var(--vanta-sidebar-px, 28px)',
                                })}
                                onClick={(event) => handleNavClick(event, item.to)}
                            >
                                <div className="ui-icon-shell ui-brand-icon-shell icon-container shrink-0 flex items-center justify-center transition-transform duration-200" style={{ width: 'var(--vanta-sidebar-icon-width, 44px)' }}>
                                    <span
                                        className="material-icons-outlined text-xl transition-transform group-hover:scale-110"
                                        style={{ transform: 'scale(var(--vanta-icon-scale, 1.05))' }}
                                    >
                                        {item.icon}
                                    </span>
                                </div>

                                <div
                                    className={`flex items-center overflow-hidden whitespace-nowrap ${labelMotion} ${textHidden ? 'max-w-0 opacity-0 ml-0 -translate-x-2' : 'max-w-[200px] opacity-100 ml-4 translate-x-0 flex-1'
                                        }`}
                                >
                                    <span className="truncate tracking-wide w-full">
                                        {item.label}
                                    </span>
                                </div>
                            </NavLink>
                        </li>
                    ))}
                </ul>

            </nav>
            </div>
        </aside>
    );
}
