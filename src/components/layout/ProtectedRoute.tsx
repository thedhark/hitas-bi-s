import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { useDataStore, type AdminUser, type ModulePermissions } from '../../context/dataStore';
import { usePermissions } from '../../hooks/usePermissions';
import PageLoader from '../ui/PageLoader';

interface ProtectedRouteProps {
    allowedRoles?: AdminUser['role'][];
    requiredModule?: keyof ModulePermissions;
}

export default function ProtectedRoute({ allowedRoles, requiredModule }: ProtectedRouteProps) {
    const { state, isBootstrapping } = useDataStore();
    const { currentUser } = state;
    const permissions = usePermissions();
    const location = useLocation();

    if (isBootstrapping) {
        return <PageLoader />;
    }

    // 1. Not logged in -> Redirect to login page
    if (!currentUser) {
        return <Navigate to="/login" replace />;
    }

    if (currentUser.role === 'App Super Admin' && location.pathname !== '/platform-admin') {
        return <Navigate to="/platform-admin" replace />;
    }

    // 2. Logged in, but route restricted to specific roles -> Check role (Legacy/Fallback)
    if (allowedRoles && allowedRoles.length > 0) {
        if (!allowedRoles.includes(currentUser.role)) {
            return <Navigate to="/" replace />;
        }
    }

    // 3. Check specific RBAC Module Permission
    if (requiredModule && permissions) {
        const accessLevel = permissions[requiredModule];
        if (accessLevel === 'none') {
             return <Navigate to="/workspace" replace />;
        }
    }

    // 4. Authorized -> Render the nested routes
    return <Outlet />;
}
