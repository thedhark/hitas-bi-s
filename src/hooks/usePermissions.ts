import { useMemo } from 'react';
import { useDataStore, DEFAULT_ROLE_PERMISSIONS, resolvePermissionProfile, type ModulePermissions } from '../context/dataStore';

const hasOwnPermission = (permissions: Partial<ModulePermissions> | undefined, module: keyof ModulePermissions) =>
    !!permissions && Object.prototype.hasOwnProperty.call(permissions, module);

const normalizeAppointmentDerivedAccess = (
    permissions: ModulePermissions,
    overrides?: Partial<ModulePermissions>
) => {
    const normalizedPermissions = { ...permissions };
    const appointmentLevel = normalizedPermissions.appointments || 'none';
    if (appointmentLevel === 'edit' || appointmentLevel === 'full') {
        if (!hasOwnPermission(overrides, 'patients') && normalizedPermissions.patients === 'none') normalizedPermissions.patients = 'edit';
        if (!hasOwnPermission(overrides, 'labs') && normalizedPermissions.labs === 'none') normalizedPermissions.labs = 'order';
        if (!hasOwnPermission(overrides, 'pharmacy') && normalizedPermissions.pharmacy === 'none') normalizedPermissions.pharmacy = 'order';
        if (!hasOwnPermission(overrides, 'services') && normalizedPermissions.services === 'none') normalizedPermissions.services = 'order';
        if (!hasOwnPermission(overrides, 'surgeries') && normalizedPermissions.surgeries === 'none') normalizedPermissions.surgeries = 'order';
    }
    return normalizedPermissions;
};

/**
 * Hook to retrieve the active user's effective permissions.
 * Merges the base role permissions with any custom overrides assigned by a Super Admin.
 */
export function usePermissions(): ModulePermissions | null {
    const { state } = useDataStore();
    const currentUser = state.currentUser;

    const permissions = useMemo(() => {
        if (!currentUser) return null;
        const permissionProfile = resolvePermissionProfile(currentUser.role);

        // 1. Get Base Role Permissions from State (customizable by Super Admin)
        const basePermissions =
            state.globalPermissions?.[permissionProfile] ||
            state.globalPermissions?.[currentUser.role] ||
            DEFAULT_ROLE_PERMISSIONS[permissionProfile] ||
            DEFAULT_ROLE_PERMISSIONS[currentUser.role];

        // 2. If the user has custom moduleRights overrides, merge them
        if (currentUser.moduleRights) {
             const mergedPermissions = {
                 ...basePermissions,
                 ...currentUser.moduleRights
             };
             return normalizeAppointmentDerivedAccess(mergedPermissions, currentUser.moduleRights);
        }

        return normalizeAppointmentDerivedAccess(basePermissions);
    }, [currentUser, state.globalPermissions]);

    return permissions;
}
