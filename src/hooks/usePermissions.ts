import { useMemo } from 'react';
import { useDataStore, DEFAULT_ROLE_PERMISSIONS, resolvePermissionProfile, type ModulePermissions } from '../context/dataStore';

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
        if (!state.globalPermissions) return DEFAULT_ROLE_PERMISSIONS[permissionProfile] || DEFAULT_ROLE_PERMISSIONS[currentUser.role];

        // 1. Get Base Role Permissions from State (customizable by Super Admin)
        const basePermissions =
            state.globalPermissions[permissionProfile] ||
            state.globalPermissions[currentUser.role] ||
            DEFAULT_ROLE_PERMISSIONS[permissionProfile] ||
            DEFAULT_ROLE_PERMISSIONS[currentUser.role];

        // 2. If the user has custom moduleRights overrides, merge them
        if (currentUser.moduleRights) {
             return {
                 ...basePermissions,
                 ...currentUser.moduleRights
             };
        }

        return basePermissions;
    }, [currentUser, state.globalPermissions]);

    return permissions;
}
