import type { AdminUser, AppState, ModulePermissions, StaffMember } from '../context/dataStore';
import { appointmentMatchesDoctorUser, doctorNameMatches } from './appointments';
import { toLocalIsoDate } from './dates';
import { getDrugInventoryMeta } from './inventoryStatus';
import { isDoctorScopedRole } from './roles';

export type HeaderNotificationTone = 'critical' | 'warning' | 'info';

export interface HeaderNotification {
    id: string;
    moduleKey:
        | 'security'
        | 'workspace'
        | 'appointments'
        | 'labs'
        | 'pharmacy'
        | 'billing'
        | 'beds'
        | 'surgeries'
        | 'hr'
        | 'settings';
    title: string;
    description: string;
    icon: string;
    tone: HeaderNotificationTone;
    href: string;
    count?: number;
}

type HeaderNotificationContext = {
    state: AppState;
    currentUser: AdminUser;
    permissions: ModulePermissions | null;
    linkedStaff?: StaffMember | null;
};

const DAY_MS = 1000 * 60 * 60 * 24;

const hasModuleAccess = (level?: string) => Boolean(level && level !== 'none');
const canManageSettings = (permissions: ModulePermissions | null) => hasModuleAccess(permissions?.settings);
const canViewHr = (permissions: ModulePermissions | null) => hasModuleAccess(permissions?.hr);

const parseDate = (value?: string | null) => {
    if (!value) return null;
    const parsed = new Date(value);
    return Number.isFinite(parsed.getTime()) ? parsed : null;
};

const daysUntil = (value?: string | null) => {
    const parsed = parseDate(value);
    if (!parsed) return null;
    const start = new Date(parsed.getFullYear(), parsed.getMonth(), parsed.getDate()).getTime();
    const today = new Date();
    const todayStart = new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime();
    return Math.round((start - todayStart) / DAY_MS);
};

const makeId = (prefix: string, tokens: Array<string | number | undefined | null>) =>
    `${prefix}:${tokens.filter(token => token !== undefined && token !== null && token !== '').join('|')}`;

const getNotificationPriority = (tone: HeaderNotificationTone) => {
    if (tone === 'critical') return 0;
    if (tone === 'warning') return 1;
    return 2;
};

const isPrivilegedUser = (user: AdminUser) =>
    user.role === 'Super Admin' || user.role === 'Admin' || user.role === 'App Super Admin' || user.role === 'IT Manager';

export function buildHeaderNotifications({
    state,
    currentUser,
    permissions,
    linkedStaff,
}: HeaderNotificationContext): HeaderNotification[] {
    const notifications: HeaderNotification[] = [];
    const today = toLocalIsoDate();
    const userIds = [currentUser.id, currentUser.staffId].filter(Boolean);
    const isDoctorUser = isDoctorScopedRole(currentUser.role);
    const canSeeAllClinicalQueues = isPrivilegedUser(currentUser);

    if (currentUser.passwordSetRequired) {
        notifications.push({
            id: makeId('security-password-reset', [currentUser.id, currentUser.passwordSetRequired ? 'required' : 'ok']),
            moduleKey: 'security',
            title: 'Password setup required',
            description: 'Your account is still using a temporary password. Update it to secure access.',
            icon: 'password',
            tone: 'critical',
            href: '#password-setup',
        });
    }

    const myOverdueTasks = state.tasks.filter(task =>
        userIds.includes(task.staffId) &&
        task.status !== 'Completed' &&
        Boolean(task.date) &&
        task.date < today
    );
    if (myOverdueTasks.length > 0) {
        notifications.push({
            id: makeId('workspace-overdue-tasks', [currentUser.id, myOverdueTasks.length, ...myOverdueTasks.map(task => task.id)]),
            moduleKey: 'workspace',
            title: 'Overdue tasks need attention',
            description: `${myOverdueTasks.length} assigned task${myOverdueTasks.length > 1 ? 's are' : ' is'} overdue in your workspace.`,
            icon: 'assignment_late',
            tone: 'critical',
            href: '/workspace',
            count: myOverdueTasks.length,
        });
    }

    const myPriorityTasks = state.tasks.filter(task =>
        userIds.includes(task.staffId) &&
        task.status !== 'Completed' &&
        task.priority === 'High' &&
        task.date === today
    );
    if (myPriorityTasks.length > 0) {
        notifications.push({
            id: makeId('workspace-high-priority', [currentUser.id, myPriorityTasks.length, ...myPriorityTasks.map(task => task.id)]),
            moduleKey: 'workspace',
            title: 'High-priority tasks due today',
            description: `${myPriorityTasks.length} high-priority task${myPriorityTasks.length > 1 ? 's are' : ' is'} scheduled for today.`,
            icon: 'priority_high',
            tone: 'warning',
            href: '/workspace',
            count: myPriorityTasks.length,
        });
    }

    if (canManageSettings(permissions)) {
        const pendingAccessRequests = state.accessRequests.filter(request => request.status === 'pending');
        if (pendingAccessRequests.length > 0) {
            notifications.push({
                id: makeId('settings-access-requests', [pendingAccessRequests.length, ...pendingAccessRequests.map(request => request.id)]),
                moduleKey: 'settings',
                title: 'Pending access requests',
                description: `${pendingAccessRequests.length} permission request${pendingAccessRequests.length > 1 ? 's are' : ' is'} waiting for review.`,
                icon: 'admin_panel_settings',
                tone: 'warning',
                href: '/admin',
                count: pendingAccessRequests.length,
            });
        }

        const pendingInvites = state.userInvites.filter(invite => invite.status === 'pending');
        if (pendingInvites.length > 0) {
            notifications.push({
                id: makeId('settings-user-invites', [pendingInvites.length, ...pendingInvites.map(invite => invite.id)]),
                moduleKey: 'settings',
                title: 'Pending user invites',
                description: `${pendingInvites.length} user invite${pendingInvites.length > 1 ? 's are' : ' is'} still awaiting acceptance.`,
                icon: 'mail',
                tone: 'info',
                href: '/admin',
                count: pendingInvites.length,
            });
        }
    }

    const myRequestUpdates = state.accessRequests.filter(request =>
        request.requestedByUserId === currentUser.id && request.status !== 'pending'
    );
    if (myRequestUpdates.length > 0) {
        notifications.push({
            id: makeId('settings-my-access-updates', [currentUser.id, ...myRequestUpdates.map(request => `${request.id}-${request.status}`)]),
            moduleKey: 'settings',
            title: 'Access request updates',
            description: `${myRequestUpdates.length} of your access request${myRequestUpdates.length > 1 ? 's have' : ' has'} been reviewed.`,
            icon: 'fact_check',
            tone: 'info',
            href: '/admin',
            count: myRequestUpdates.length,
        });
    }

    if (canViewHr(permissions) && (isPrivilegedUser(currentUser) || currentUser.role === 'Human Resources' || currentUser.role === 'HR Manager')) {
        const pendingLeaves = state.leaveRequests.filter(request => request.status === 'Pending');
        if (pendingLeaves.length > 0) {
            notifications.push({
                id: makeId('hr-leave-approvals', [pendingLeaves.length, ...pendingLeaves.map(request => request.id)]),
                moduleKey: 'hr',
                title: 'Leave approvals pending',
                description: `${pendingLeaves.length} leave request${pendingLeaves.length > 1 ? 's are' : ' is'} waiting for HR review.`,
                icon: 'event_busy',
                tone: 'warning',
                href: '/hr',
                count: pendingLeaves.length,
            });
        }
    }

    if (hasModuleAccess(permissions?.appointments)) {
        const visibleAppointments = state.appointments.filter(appointment => {
            if (appointment.date !== today) return false;
            if (canSeeAllClinicalQueues) return true;
            if (isDoctorUser) return appointmentMatchesDoctorUser(appointment, currentUser);
            if (linkedStaff) return appointment.doctorStaffId === linkedStaff.id || doctorNameMatches(appointment.doctor, linkedStaff.name);
            return true;
        });
        const waitingAppointments = visibleAppointments.filter(appointment =>
            ['checked-in', 'waiting', 'in-progress'].includes(appointment.status)
        );
        if (waitingAppointments.length > 0) {
            notifications.push({
                id: makeId('appointments-live-queue', [currentUser.id, waitingAppointments.length, ...waitingAppointments.map(appointment => appointment.id)]),
                moduleKey: 'appointments',
                title: 'Patients are waiting',
                description: `${waitingAppointments.length} appointment${waitingAppointments.length > 1 ? 's are' : ' is'} active in today’s queue.`,
                icon: 'event_available',
                tone: 'warning',
                href: '/appointments',
                count: waitingAppointments.length,
            });
        }
    }

    if (hasModuleAccess(permissions?.labs)) {
        const visibleCriticalLabOrders = state.labOrders.filter(order => {
            if (!order.criticalResult || order.criticalAlertStatus === 'acknowledged') return false;
            if (canSeeAllClinicalQueues || currentUser.role === 'Lab' || currentUser.role === 'Lab Technician') return true;
            return userIds.includes(order.doctorStaffId || '') || userIds.includes(order.doctorId || '');
        });
        if (visibleCriticalLabOrders.length > 0) {
            notifications.push({
                id: makeId('labs-critical-results', [currentUser.id, visibleCriticalLabOrders.length, ...visibleCriticalLabOrders.map(order => order.id)]),
                moduleKey: 'labs',
                title: 'Critical lab results pending',
                description: `${visibleCriticalLabOrders.length} critical lab result${visibleCriticalLabOrders.length > 1 ? 's need' : ' needs'} acknowledgement or follow-up.`,
                icon: 'biotech',
                tone: 'critical',
                href: '/labs',
                count: visibleCriticalLabOrders.length,
            });
        }
    }

    if (hasModuleAccess(permissions?.pharmacy)) {
        const lowStockDrugs = state.drugs.filter(drug => {
            const meta = getDrugInventoryMeta(drug);
            return meta.outOfStock || meta.lowStock;
        });
        if (lowStockDrugs.length > 0) {
            const outOfStockCount = lowStockDrugs.filter(drug => getDrugInventoryMeta(drug).outOfStock).length;
            notifications.push({
                id: makeId('pharmacy-low-stock', [lowStockDrugs.length, outOfStockCount, ...lowStockDrugs.map(drug => drug.id)]),
                moduleKey: 'pharmacy',
                title: outOfStockCount > 0 ? 'Medicine stock is low' : 'Reorder threshold reached',
                description: outOfStockCount > 0
                    ? `${outOfStockCount} item${outOfStockCount > 1 ? 's are' : ' is'} out of stock and ${lowStockDrugs.length - outOfStockCount} more ${lowStockDrugs.length - outOfStockCount === 1 ? 'is' : 'are'} below reorder level.`
                    : `${lowStockDrugs.length} medicine item${lowStockDrugs.length > 1 ? 's are' : ' is'} below reorder level.`,
                icon: 'medication',
                tone: outOfStockCount > 0 ? 'critical' : 'warning',
                href: '/pharmacy',
                count: lowStockDrugs.length,
            });
        }
    }

    if (hasModuleAccess(permissions?.billing)) {
        const pendingCharges = state.unbilledCharges.filter(charge => charge.status === 'pending');
        if (pendingCharges.length > 0) {
            notifications.push({
                id: makeId('billing-unbilled-charges', [pendingCharges.length, ...pendingCharges.map(charge => charge.id)]),
                moduleKey: 'billing',
                title: 'Unbilled charges pending',
                description: `${pendingCharges.length} charge${pendingCharges.length > 1 ? 's are' : ' is'} still waiting to be billed.`,
                icon: 'receipt_long',
                tone: 'warning',
                href: '/billing',
                count: pendingCharges.length,
            });
        }
    }

    if (hasModuleAccess(permissions?.beds)) {
        const expiringReservations = state.wards.flatMap(ward =>
            ward.beds.filter(bed => {
                if (bed.status !== 'reserved' || !bed.reservationExpiresAt) return false;
                const remainingDays = daysUntil(bed.reservationExpiresAt);
                return remainingDays !== null && remainingDays <= 1;
            }).map(bed => ({ wardId: ward.id, bedId: bed.id }))
        );
        if (expiringReservations.length > 0) {
            notifications.push({
                id: makeId('beds-reservation-expiry', [expiringReservations.length, ...expiringReservations.map(item => `${item.wardId}-${item.bedId}`)]),
                moduleKey: 'beds',
                title: 'Bed reservations expiring soon',
                description: `${expiringReservations.length} reserved bed${expiringReservations.length > 1 ? 's expire' : ' expires'} within 24 hours.`,
                icon: 'hotel',
                tone: 'warning',
                href: '/beds',
                count: expiringReservations.length,
            });
        }
    }

    if (hasModuleAccess(permissions?.surgeries)) {
        const activeSurgeries = state.surgeries.filter(surgery => {
            if (!['Scheduled', 'In-Progress'].includes(surgery.status)) return false;
            if (surgery.date !== today) return false;
            if (canSeeAllClinicalQueues) return true;
            if (isDoctorUser) {
                return userIds.includes(surgery.surgeonStaffId || '') || doctorNameMatches(surgery.surgeon, currentUser.name);
            }
            return true;
        });
        if (activeSurgeries.length > 0) {
            notifications.push({
                id: makeId('surgeries-active', [currentUser.id, activeSurgeries.length, ...activeSurgeries.map(surgery => surgery.id)]),
                moduleKey: 'surgeries',
                title: 'Surgeries active today',
                description: `${activeSurgeries.length} surgery case${activeSurgeries.length > 1 ? 's are' : ' is'} scheduled or in progress today.`,
                icon: 'healing',
                tone: 'info',
                href: '/surgeries',
                count: activeSurgeries.length,
            });
        }
    }

    return notifications.sort((left, right) => getNotificationPriority(left.tone) - getNotificationPriority(right.tone));
}
