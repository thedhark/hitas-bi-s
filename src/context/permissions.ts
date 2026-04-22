import { usePermissions as useNewPermissions } from '../hooks/usePermissions';
import { type ModulePermissions } from './dataStore';

export type Module = keyof ModulePermissions | 'admin' | 'tax' | 'insights'; // Keep legacy keys just in case

export interface Permission {
    create: boolean;
    read: boolean;
    update: boolean;
    delete: boolean;
}

export function usePermissions(module: Module): Permission {
    const permissions = useNewPermissions();
    
    // Default fallback if not logged in
    const NONE: Permission = { create: false, read: false, update: false, delete: false };
    if (!permissions) return NONE;

    // Map legacy module keys if necessary
    let checkModule: keyof ModulePermissions = module as keyof ModulePermissions;
    if (module === 'admin') checkModule = 'settings';
    if (module === 'insights' || module === 'tax') checkModule = 'reports';

    const level = permissions[checkModule] || 'none';
    
    return {
        read: level === 'view' || level === 'order' || level === 'edit' || level === 'full',
        create: level === 'order' || level === 'edit' || level === 'full',
        update: level === 'edit' || level === 'full',
        delete: level === 'full',
    };
}

