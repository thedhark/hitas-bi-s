import { API_BASE_URL } from '../config/env';
import type { Appointment, Consultation, Patient } from '../context/dataStore';
import { broadcastAuthSync } from './authSync';

const NETWORK_ERROR_MESSAGES = new Set([
    'Failed to fetch',
    'Load failed',
    'NetworkError when attempting to fetch resource.'
]);

function buildHeaders(headers?: HeadersInit) {
    return {
        ...(headers || {})
    };
}

function buildNetworkErrorMessage(target: string) {
    const normalizedBase = API_BASE_URL || '/api';
    const normalizedTarget = target.startsWith('http') ? target : `${window.location.origin}${target}`;
    return `Unable to reach the backend at ${normalizedBase}. Check that the API server is running and that ${normalizedTarget} is reachable.`;
}

function isFetchNetworkError(error: unknown) {
    if (!(error instanceof TypeError)) return false;
    const message = String(error.message || '').trim();
    return NETWORK_ERROR_MESSAGES.has(message) || /fetch/i.test(message);
}

async function apiFetch(input: RequestInfo | URL, init?: RequestInit) {
    const target = String(input);
    let response: Response;
    try {
        response = await window.fetch(input, {
            ...(init || {}),
            credentials: 'include',
            headers: buildHeaders(init?.headers)
        });
    } catch (error) {
        if (isFetchNetworkError(error)) {
            throw new Error(buildNetworkErrorMessage(target));
        }
        throw error;
    }
    if (
        response.status === 401 &&
        !target.includes('/auth/login') &&
        !target.includes('/bootstrap') &&
        !target.includes('/auth/me')
    ) {
        broadcastAuthSync('expired');
    }
    return response;
}

async function parseJsonSafe(response: Response) {
    const text = await response.text();
    if (!text) return {};
    try {
        return JSON.parse(text);
    } catch {
        return {};
    }
}

async function getJson<T>(path: string, fallback: T): Promise<T> {
    try {
        const response = await apiFetch(`${API_BASE_URL}${path}`, {
            headers: buildHeaders()
        });
        const data = await parseJsonSafe(response);
        if (!response.ok) {
            return fallback;
        }
        return data as T;
    } catch {
        return fallback;
    }
}

export async function loginWithBackend(email: string, password: string) {
    const response = await apiFetch(`${API_BASE_URL}/auth/login`, {
        method: 'POST',
        headers: buildHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ email, password })
    });
    const payload = await parseJsonSafe(response);
    if (!response.ok) {
        throw new Error(payload.message || 'Unable to log in.');
    }
    return payload.user;
}

export async function logoutFromBackend() {
    const response = await apiFetch(`${API_BASE_URL}/auth/logout`, {
        method: 'POST',
        headers: buildHeaders()
    });
    if (!response.ok) {
        throw new Error('Unable to log out.');
    }
}

export async function changeOwnPassword(currentPassword: string | undefined, newPassword: string) {
    const response = await apiFetch(`${API_BASE_URL}/auth/change-password`, {
        method: 'POST',
        headers: buildHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ currentPassword, newPassword })
    });
    const payload = await parseJsonSafe(response);
    if (!response.ok) {
        throw new Error(payload.message || 'Unable to change password.');
    }
    return payload.user;
}

export async function requestPasswordReset(email: string) {
    const response = await apiFetch(`${API_BASE_URL}/auth/forgot-password`, {
        method: 'POST',
        headers: buildHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ email })
    });
    const payload = await parseJsonSafe(response);
    if (!response.ok) {
        throw new Error(payload.message || 'Unable to request a password reset email.');
    }
    return payload as { message: string };
}

export async function resetPasswordWithBackend(email: string, otp: string, newPassword: string) {
    const response = await apiFetch(`${API_BASE_URL}/auth/reset-password`, {
        method: 'POST',
        headers: buildHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ email, otp, newPassword })
    });
    const payload = await parseJsonSafe(response);
    if (!response.ok) {
        throw new Error(payload.message || 'Unable to reset password.');
    }
    return payload as { message: string };
}

export async function getBootstrapState() {
    let response: Response;
    try {
        response = await apiFetch(`${API_BASE_URL}/bootstrap`, {
            headers: buildHeaders()
        });
    } catch {
        return { currentUser: null };
    }
    const payload = await parseJsonSafe(response);
    if (response.status === 401 || response.status === 403 || response.status >= 500) {
        return { currentUser: null };
    }
    if (!response.ok) {
        throw new Error(payload.message || 'Unable to load workspace state.');
    }
    return payload;
}

export interface PlatformTenantPayload {
    id?: string;
    name?: string;
    code?: string;
    contactName?: string;
    contactPhone?: string;
    contactEmail?: string;
    gstin?: string;
    logo?: string;
    status?: 'active' | 'suspended' | 'deleted';
    seatLimit?: number;
    bedLimit?: number;
    modules?: Record<string, boolean>;
    usage?: Record<string, number>;
}

export async function getPlatformTenants() {
    return getJson<{ tenants: PlatformTenantPayload[] }>('/platform/tenants', { tenants: [] });
}

export async function createPlatformTenant(payload: PlatformTenantPayload) {
    const response = await apiFetch(`${API_BASE_URL}/platform/tenants`, {
        method: 'POST',
        headers: buildHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify(payload)
    });
    const data = await parseJsonSafe(response);
    if (!response.ok) {
        throw new Error(data.message || 'Unable to create tenant.');
    }
    return data.tenant as PlatformTenantPayload;
}

export async function updatePlatformTenant(tenantId: string, payload: PlatformTenantPayload) {
    const response = await apiFetch(`${API_BASE_URL}/platform/tenants/${encodeURIComponent(tenantId)}`, {
        method: 'PATCH',
        headers: buildHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify(payload)
    });
    const data = await parseJsonSafe(response);
    if (!response.ok) {
        throw new Error(data.message || 'Unable to update tenant.');
    }
    return data.tenant as PlatformTenantPayload;
}

export async function deletePlatformTenant(tenantId: string) {
    const response = await apiFetch(`${API_BASE_URL}/platform/tenants/${encodeURIComponent(tenantId)}`, {
        method: 'DELETE',
        headers: buildHeaders()
    });
    const data = await parseJsonSafe(response);
    if (!response.ok) {
        throw new Error(data.message || 'Unable to delete tenant.');
    }
    return data.tenant as PlatformTenantPayload;
}

export async function createPlatformTenantAdmin(tenantId: string, payload: Record<string, unknown>) {
    const response = await apiFetch(`${API_BASE_URL}/platform/tenants/${encodeURIComponent(tenantId)}/admins`, {
        method: 'POST',
        headers: buildHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify(payload)
    });
    const data = await parseJsonSafe(response);
    if (!response.ok) {
        throw new Error(data.message || 'Unable to create tenant admin.');
    }
    return data.tenant as PlatformTenantPayload;
}

export async function updatePlatformTenantAdmin(tenantId: string, adminId: string, payload: Record<string, unknown>) {
    const response = await apiFetch(`${API_BASE_URL}/platform/tenants/${encodeURIComponent(tenantId)}/admins/${encodeURIComponent(adminId)}`, {
        method: 'PATCH',
        headers: buildHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify(payload)
    });
    const data = await parseJsonSafe(response);
    if (!response.ok) {
        throw new Error(data.message || 'Unable to update tenant admin.');
    }
    return data.tenant as PlatformTenantPayload;
}

export async function getPlatformUsers() {
    return getJson<{ users: Array<Record<string, unknown>> }>('/platform/users', { users: [] });
}

export async function archivePlatformUsers(users: Array<{ tenantId: string; userId: string }>) {
    const response = await apiFetch(`${API_BASE_URL}/platform/users/archive`, {
        method: 'POST',
        headers: buildHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ users })
    });
    const data = await parseJsonSafe(response);
    if (!response.ok) {
        throw new Error(data.message || 'Unable to archive platform users.');
    }
    return data as { archivedCount: number };
}

export type PlatformUserBulkAction = 'activate' | 'suspend' | 'delete' | 'make-super-admin';

export async function bulkUpdatePlatformUsers(
    action: PlatformUserBulkAction,
    users: Array<{ tenantId: string; userId: string }>
) {
    const response = await apiFetch(`${API_BASE_URL}/platform/users/bulk`, {
        method: 'POST',
        headers: buildHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ action, users })
    });
    const data = await parseJsonSafe(response);
    if (!response.ok) {
        throw new Error(data.message || 'Unable to update platform users.');
    }
    return data as { updatedCount: number; action: PlatformUserBulkAction };
}

export async function getBackendPreference<T>(key: string): Promise<T | undefined> {
    const response = await apiFetch(`${API_BASE_URL}/preferences/${encodeURIComponent(key)}`);
    const payload = await parseJsonSafe(response);
    if (!response.ok) {
        throw new Error(payload.message || 'Unable to load preference.');
    }
    return payload.value as T | undefined;
}

export async function setBackendPreference<T>(key: string, value: T) {
    const response = await apiFetch(`${API_BASE_URL}/preferences/${encodeURIComponent(key)}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ value })
    });
    const payload = await parseJsonSafe(response);
    if (!response.ok) {
        throw new Error(payload.message || 'Unable to save preference.');
    }
    return payload.value as T;
}

export async function getNextGeneratedId(
    kind: 'uhid' | 'lab-order' | 'surgery' | 'staff',
    options?: { hospitalCode?: string }
) {
    const params = new URLSearchParams();
    if (options?.hospitalCode?.trim()) {
        params.set('hospitalCode', options.hospitalCode.trim());
    }
    const response = await apiFetch(`${API_BASE_URL}/id-sequences/${encodeURIComponent(kind)}${params.size ? `?${params.toString()}` : ''}`);
    const data = await parseJsonSafe(response);
    if (!response.ok) {
        throw new Error(data.message || 'Unable to generate the next id.');
    }
    return String(data.value || '').trim();
}

export async function createPatient(payload: Record<string, unknown>) {
    const response = await apiFetch(`${API_BASE_URL}/patients`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
    });
    const data = await parseJsonSafe(response);
    if (!response.ok) {
        throw new Error(data.message || 'Unable to create patient.');
    }
    return data.patient;
}

export async function updatePatient(patientId: string, payload: Record<string, unknown>) {
    const response = await apiFetch(`${API_BASE_URL}/patients/${encodeURIComponent(patientId)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
    });
    const data = await parseJsonSafe(response);
    if (!response.ok) {
        throw new Error(data.message || 'Unable to update patient.');
    }
    return data.patient;
}

export async function getPatientDocuments(patientId: string) {
    const response = await apiFetch(`${API_BASE_URL}/patients/${encodeURIComponent(patientId)}/documents`);
    const data = await parseJsonSafe(response);
    if (!response.ok) {
        throw new Error(data.message || 'Unable to load patient documents.');
    }
    return (data.documents || []) as Array<Record<string, unknown>>;
}

export async function addPatientDocument(patientId: string, payload: Record<string, unknown>) {
    const response = await apiFetch(`${API_BASE_URL}/patients/${encodeURIComponent(patientId)}/documents`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
    });
    const data = await parseJsonSafe(response);
    if (!response.ok) {
        throw new Error(data.message || 'Unable to upload patient document.');
    }
    return data.document;
}

export async function deletePatientDocument(patientId: string, documentId: string) {
    const response = await apiFetch(`${API_BASE_URL}/patients/${encodeURIComponent(patientId)}/documents/${encodeURIComponent(documentId)}`, {
        method: 'DELETE'
    });
    const data = await parseJsonSafe(response);
    if (!response.ok) {
        throw new Error(data.message || 'Unable to delete patient document.');
    }
    return data;
}

export async function deletePatient(patientId: string) {
    const response = await apiFetch(`${API_BASE_URL}/patients/${encodeURIComponent(patientId)}`, {
        method: 'DELETE'
    });
    const data = await parseJsonSafe(response);
    if (!response.ok) {
        throw new Error(data.message || 'Unable to delete patient.');
    }
    return data.patient;
}

export async function createAppointment(payload: Record<string, unknown>) {
    const response = await apiFetch(`${API_BASE_URL}/appointments`, {
        method: 'POST',
        headers: buildHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify(payload)
    });
    const data = await parseJsonSafe(response);
    if (!response.ok) {
        throw new Error(data.message || 'Unable to create appointment.');
    }
    return data.appointment;
}

export async function updateAppointment(appointmentId: string, payload: Record<string, unknown>) {
    const response = await apiFetch(`${API_BASE_URL}/appointments/${encodeURIComponent(appointmentId)}`, {
        method: 'PATCH',
        headers: buildHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify(payload)
    });
    const data = await parseJsonSafe(response);
    if (!response.ok) {
        throw new Error(data.message || 'Unable to update appointment.');
    }
    return data.appointment;
}

export async function deleteAppointment(appointmentId: string) {
    const response = await apiFetch(`${API_BASE_URL}/appointments/${encodeURIComponent(appointmentId)}`, {
        method: 'DELETE'
    });
    const data = await parseJsonSafe(response);
    if (!response.ok) {
        throw new Error(data.message || 'Unable to delete appointment.');
    }
    return data.appointment;
}

export async function createUser(payload: Record<string, unknown>) {
    const response = await apiFetch(`${API_BASE_URL}/users`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
    });
    const data = await parseJsonSafe(response);
    if (!response.ok) {
        throw new Error(data.message || 'Unable to create user.');
    }
    return data.user;
}

export async function createStaff(payload: Record<string, unknown>) {
    const response = await apiFetch(`${API_BASE_URL}/staff`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
    });
    const data = await parseJsonSafe(response);
    if (!response.ok) {
        throw new Error(data.message || 'Unable to create staff member.');
    }
    return data.staff;
}

export async function createAsset(payload: Record<string, unknown>) {
    const response = await apiFetch(`${API_BASE_URL}/assets`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
    });
    const data = await parseJsonSafe(response);
    if (!response.ok) {
        throw new Error(data.message || 'Unable to create asset.');
    }
    return data.asset;
}

export async function updateAsset(assetId: string, payload: Record<string, unknown>) {
    const response = await apiFetch(`${API_BASE_URL}/assets/${encodeURIComponent(assetId)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
    });
    const data = await parseJsonSafe(response);
    if (!response.ok) {
        throw new Error(data.message || 'Unable to update asset.');
    }
    return data.asset;
}

export async function deleteAsset(assetId: string) {
    const response = await apiFetch(`${API_BASE_URL}/assets/${encodeURIComponent(assetId)}`, {
        method: 'DELETE'
    });
    const data = await parseJsonSafe(response);
    if (!response.ok) {
        throw new Error(data.message || 'Unable to delete asset.');
    }
    return data.asset;
}

export async function updateStaff(staffId: string, payload: Record<string, unknown>) {
    const response = await apiFetch(`${API_BASE_URL}/staff/${encodeURIComponent(staffId)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
    });
    const data = await parseJsonSafe(response);
    if (!response.ok) {
        throw new Error(data.message || 'Unable to update staff member.');
    }
    return data.staff;
}

export async function updateStaffAvatar(staffId: string, payload: Record<string, unknown>) {
    const response = await apiFetch(`${API_BASE_URL}/staff/${encodeURIComponent(staffId)}/avatar`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
    });
    const data = await parseJsonSafe(response);
    if (!response.ok) {
        throw new Error(data.message || 'Unable to update staff avatar.');
    }
    return data.staff;
}

export async function deleteStaff(staffId: string) {
    const response = await apiFetch(`${API_BASE_URL}/staff/${encodeURIComponent(staffId)}`, {
        method: 'DELETE'
    });
    const data = await parseJsonSafe(response);
    if (!response.ok) {
        throw new Error(data.message || 'Unable to delete staff member.');
    }
    return data.staff;
}

export async function updateSalaryStructure(staffId: string, payload: Record<string, unknown>) {
    const response = await apiFetch(`${API_BASE_URL}/staff/${encodeURIComponent(staffId)}/salary-structure`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
    });
    const data = await parseJsonSafe(response);
    if (!response.ok) {
        throw new Error(data.message || 'Unable to update salary structure.');
    }
    return data.structure;
}

export async function addStaffDocument(staffId: string, payload: Record<string, unknown>) {
    const response = await apiFetch(`${API_BASE_URL}/staff/${encodeURIComponent(staffId)}/documents`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
    });
    const data = await parseJsonSafe(response);
    if (!response.ok) {
        throw new Error(data.message || 'Unable to add staff document.');
    }
    return data.document;
}

export async function deleteStaffDocument(staffId: string, documentId: string) {
    const response = await apiFetch(`${API_BASE_URL}/staff/${encodeURIComponent(staffId)}/documents/${encodeURIComponent(documentId)}`, {
        method: 'DELETE'
    });
    const data = await parseJsonSafe(response);
    if (!response.ok) {
        throw new Error(data.message || 'Unable to delete staff document.');
    }
    return data;
}

export async function markAttendance(payload: Record<string, unknown>) {
    const response = await apiFetch(`${API_BASE_URL}/attendance`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
    });
    const data = await parseJsonSafe(response);
    if (!response.ok) {
        throw new Error(data.message || 'Unable to mark attendance.');
    }
    return data.attendance;
}

export async function createLeaveRequest(payload: Record<string, unknown>) {
    const response = await apiFetch(`${API_BASE_URL}/leave-requests`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
    });
    const data = await parseJsonSafe(response);
    if (!response.ok) {
        throw new Error(data.message || 'Unable to create leave request.');
    }
    return data.leaveRequest;
}

export async function updateLeaveRequest(requestId: string, payload: Record<string, unknown>) {
    const response = await apiFetch(`${API_BASE_URL}/leave-requests/${encodeURIComponent(requestId)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
    });
    const data = await parseJsonSafe(response);
    if (!response.ok) {
        throw new Error(data.message || 'Unable to update leave request.');
    }
    return data.leaveRequest;
}

export async function updateUser(userId: string, payload: Record<string, unknown>) {
    const response = await apiFetch(`${API_BASE_URL}/users/${encodeURIComponent(userId)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
    });
    const data = await parseJsonSafe(response);
    if (!response.ok) {
        throw new Error(data.message || 'Unable to update user.');
    }
    return data.user;
}

export async function resetUserPassword(userId: string, newPassword: string) {
    const response = await apiFetch(`${API_BASE_URL}/users/${encodeURIComponent(userId)}/reset-password`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ newPassword })
    });
    const data = await parseJsonSafe(response);
    if (!response.ok) {
        throw new Error(data.message || 'Unable to reset user password.');
    }
    return data.user;
}

export async function deleteUser(userId: string) {
    const response = await apiFetch(`${API_BASE_URL}/users/${encodeURIComponent(userId)}`, {
        method: 'DELETE'
    });
    const data = await parseJsonSafe(response);
    if (!response.ok) {
        throw new Error(data.message || 'Unable to delete user.');
    }
    return data.user;
}

export async function createDepartment(payload: Record<string, unknown>) {
    const response = await apiFetch(`${API_BASE_URL}/departments`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
    });
    const data = await parseJsonSafe(response);
    if (!response.ok) {
        throw new Error(data.message || 'Unable to create department.');
    }
    return data.department;
}

export async function updateDepartment(departmentId: string, payload: Record<string, unknown>) {
    const response = await apiFetch(`${API_BASE_URL}/departments/${encodeURIComponent(departmentId)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
    });
    const data = await parseJsonSafe(response);
    if (!response.ok) {
        throw new Error(data.message || 'Unable to update department.');
    }
    return data.department;
}

export async function deleteDepartment(departmentId: string) {
    const response = await apiFetch(`${API_BASE_URL}/departments/${encodeURIComponent(departmentId)}`, {
        method: 'DELETE'
    });
    const data = await parseJsonSafe(response);
    if (!response.ok) {
        throw new Error(data.message || 'Unable to delete department.');
    }
    return data.department;
}

export async function createWard(payload: Record<string, unknown>) {
    const response = await apiFetch(`${API_BASE_URL}/wards`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
    });
    const data = await parseJsonSafe(response);
    if (!response.ok) {
        throw new Error(data.message || 'Unable to create ward.');
    }
    return data.ward;
}

export async function deleteWard(wardId: string) {
    const response = await apiFetch(`${API_BASE_URL}/wards/${encodeURIComponent(wardId)}`, {
        method: 'DELETE'
    });
    const data = await parseJsonSafe(response);
    if (!response.ok) {
        throw new Error(data.message || 'Unable to delete ward.');
    }
    return data.ward;
}

export async function createBed(wardId: string, payload: Record<string, unknown>) {
    const response = await apiFetch(`${API_BASE_URL}/wards/${encodeURIComponent(wardId)}/beds`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
    });
    const data = await parseJsonSafe(response);
    if (!response.ok) {
        throw new Error(data.message || 'Unable to create bed.');
    }
    return data as { bed: Record<string, unknown>; ward: Record<string, unknown>; };
}

export async function updateBed(wardId: string, bedId: string, payload: Record<string, unknown>) {
    const response = await apiFetch(`${API_BASE_URL}/wards/${encodeURIComponent(wardId)}/beds/${encodeURIComponent(bedId)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
    });
    const data = await parseJsonSafe(response);
    if (!response.ok) {
        throw new Error(data.message || 'Unable to update bed.');
    }
    return data as { bed: Record<string, unknown>; ward: Record<string, unknown>; };
}

export async function assignBed(payload: Record<string, unknown>) {
    const response = await apiFetch(`${API_BASE_URL}/beds/assign`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
    });
    const data = await parseJsonSafe(response);
    if (!response.ok) {
        throw new Error(data.message || 'Unable to assign bed.');
    }
    return data as { ward: Record<string, unknown>; bed: Record<string, unknown>; patient: Record<string, unknown>; };
}

export async function reserveBed(payload: Record<string, unknown>) {
    const response = await apiFetch(`${API_BASE_URL}/beds/reserve`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
    });
    const data = await parseJsonSafe(response);
    if (!response.ok) {
        throw new Error(data.message || 'Unable to reserve bed.');
    }
    return data as { ward: Record<string, unknown>; bed: Record<string, unknown>; };
}

export async function releaseBed(payload: Record<string, unknown>) {
    const response = await apiFetch(`${API_BASE_URL}/beds/release`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
    });
    const data = await parseJsonSafe(response);
    if (!response.ok) {
        throw new Error(data.message || 'Unable to release bed.');
    }
    return data as { ward: Record<string, unknown>; bed: Record<string, unknown>; patientUhid: string | null; };
}

export async function transferBed(payload: Record<string, unknown>) {
    const response = await apiFetch(`${API_BASE_URL}/beds/transfer`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
    });
    const data = await parseJsonSafe(response);
    if (!response.ok) {
        throw new Error(data.message || 'Unable to transfer bed.');
    }
    return data as { fromWard: Record<string, unknown>; toWard: Record<string, unknown>; patient: Record<string, unknown> | null; };
}

export async function dischargeBedPatient(payload: Record<string, unknown>) {
    const response = await apiFetch(`${API_BASE_URL}/beds/discharge`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
    });
    const data = await parseJsonSafe(response);
    if (!response.ok) {
        throw new Error(data.message || 'Unable to discharge patient.');
    }
    return data as { ward: Record<string, unknown>; bed: Record<string, unknown>; patient: Record<string, unknown>; };
}

export async function updateHospitalConfig(payload: Record<string, unknown>) {
    const response = await apiFetch(`${API_BASE_URL}/hospital-config`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
    });
    const data = await parseJsonSafe(response);
    if (!response.ok) {
        throw new Error(data.message || 'Unable to update hospital configuration.');
    }
    return data.hospitalConfig;
}

export async function createAccessRequest(payload: Record<string, unknown>) {
    const response = await apiFetch(`${API_BASE_URL}/access-requests`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
    });
    const data = await parseJsonSafe(response);
    if (!response.ok) {
        throw new Error(data.message || 'Unable to create access request.');
    }
    return data.accessRequest;
}

export async function updateAccessRequest(requestId: string, payload: Record<string, unknown>) {
    const response = await apiFetch(`${API_BASE_URL}/access-requests/${encodeURIComponent(requestId)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
    });
    const data = await parseJsonSafe(response);
    if (!response.ok) {
        throw new Error(data.message || 'Unable to update access request.');
    }
    return data.accessRequest;
}

export async function createUserInvite(payload: Record<string, unknown>) {
    const response = await apiFetch(`${API_BASE_URL}/user-invites`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
    });
    const data = await parseJsonSafe(response);
    if (!response.ok) {
        throw new Error(data.message || 'Unable to create user invite.');
    }
    return data.userInvite;
}

export async function updateUserInvite(inviteId: string, payload: Record<string, unknown>) {
    const response = await apiFetch(`${API_BASE_URL}/user-invites/${encodeURIComponent(inviteId)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
    });
    const data = await parseJsonSafe(response);
    if (!response.ok) {
        throw new Error(data.message || 'Unable to update user invite.');
    }
    return data.userInvite;
}

export async function updateGlobalPermissions(role: string, permissions: Record<string, unknown>) {
    const response = await apiFetch(`${API_BASE_URL}/global-permissions`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ role, permissions })
    });
    const data = await parseJsonSafe(response);
    if (!response.ok) {
        throw new Error(data.message || 'Unable to update global permissions.');
    }
    return data.globalPermissions;
}

export async function saveTariffItem(payload: Record<string, unknown>) {
    const response = await apiFetch(`${API_BASE_URL}/tariff-master`, {
        method: 'POST',
        headers: buildHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify(payload)
    });
    const data = await parseJsonSafe(response);
    if (!response.ok) {
        throw new Error(data.message || 'Unable to save tariff item.');
    }
    return data.tariffItem;
}

export async function deleteTariffItem(tariffItemId: string) {
    const response = await apiFetch(`${API_BASE_URL}/tariff-master/${encodeURIComponent(tariffItemId)}`, {
        method: 'DELETE',
        headers: buildHeaders()
    });
    const data = await parseJsonSafe(response);
    if (!response.ok) {
        throw new Error(data.message || 'Unable to delete tariff item.');
    }
    return data.tariffItem;
}

export async function createConsultation(payload: Record<string, unknown>) {
    const response = await apiFetch(`${API_BASE_URL}/consultations`, {
        method: 'POST',
        headers: buildHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify(payload)
    });
    const data = await parseJsonSafe(response);
    if (!response.ok) {
        throw new Error(data.message || 'Unable to save consultation.');
    }
    return data as {
        consultation: Consultation;
        patient?: Patient;
        appointment?: Appointment | null;
    };
}

export async function createLabOrder(payload: Record<string, unknown>) {
    const response = await apiFetch(`${API_BASE_URL}/lab-orders`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
    });
    const data = await parseJsonSafe(response);
    if (!response.ok) {
        throw new Error(data.message || 'Unable to create lab order.');
    }
    return data.labOrder;
}

export async function updateLabOrder(labOrderId: string, payload: Record<string, unknown>) {
    const response = await apiFetch(`${API_BASE_URL}/lab-orders/${encodeURIComponent(labOrderId)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
    });
    const data = await parseJsonSafe(response);
    if (!response.ok) {
        throw new Error(data.message || 'Unable to update lab order.');
    }
    return data.labOrder;
}

export async function createUnbilledCharge(payload: Record<string, unknown>) {
    const response = await apiFetch(`${API_BASE_URL}/unbilled-charges`, {
        method: 'POST',
        headers: buildHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify(payload)
    });
    const data = await parseJsonSafe(response);
    if (!response.ok) {
        throw new Error(data.message || 'Unable to save unbilled charge.');
    }
    return data.charge;
}

export async function createDrug(payload: Record<string, unknown>) {
    const response = await apiFetch(`${API_BASE_URL}/drugs`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
    });
    const data = await parseJsonSafe(response);
    if (!response.ok) {
        throw new Error(data.message || 'Unable to create drug.');
    }
    return data.drug;
}

export async function updateDrug(drugId: string, payload: Record<string, unknown>) {
    const response = await apiFetch(`${API_BASE_URL}/drugs/${encodeURIComponent(drugId)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
    });
    const data = await parseJsonSafe(response);
    if (!response.ok) {
        throw new Error(data.message || 'Unable to update drug.');
    }
    return data.drug;
}

export async function createPharmacyOrder(payload: Record<string, unknown>) {
    const response = await apiFetch(`${API_BASE_URL}/pharmacy-orders`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
    });
    const data = await parseJsonSafe(response);
    if (!response.ok) {
        throw new Error(data.message || 'Unable to create pharmacy order.');
    }
    return data.pharmacyOrder;
}

export async function updatePharmacyOrder(pharmacyOrderId: string, payload: Record<string, unknown>) {
    const response = await apiFetch(`${API_BASE_URL}/pharmacy-orders/${encodeURIComponent(pharmacyOrderId)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
    });
    const data = await parseJsonSafe(response);
    if (!response.ok) {
        throw new Error(data.message || 'Unable to update pharmacy order.');
    }
    return data.pharmacyOrder;
}

export async function createPurchaseOrder(payload: Record<string, unknown>) {
    const response = await apiFetch(`${API_BASE_URL}/purchase-orders`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
    });
    const data = await parseJsonSafe(response);
    if (!response.ok) {
        throw new Error(data.message || 'Unable to create purchase order.');
    }
    return data.purchaseOrder;
}

export async function createSurgery(payload: Record<string, unknown>) {
    const response = await apiFetch(`${API_BASE_URL}/surgeries`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
    });
    const data = await parseJsonSafe(response);
    if (!response.ok) {
        throw new Error(data.message || 'Unable to create surgery.');
    }
    return data.surgery;
}

export async function updateSurgery(surgeryId: string, payload: Record<string, unknown>) {
    const response = await apiFetch(`${API_BASE_URL}/surgeries/${encodeURIComponent(surgeryId)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
    });
    const data = await parseJsonSafe(response);
    if (!response.ok) {
        throw new Error(data.message || 'Unable to update surgery.');
    }
    return data.surgery;
}

export async function deleteUnbilledChargeBySource(sourceId: string) {
    const response = await apiFetch(`${API_BASE_URL}/unbilled-charges/by-source/${encodeURIComponent(sourceId)}`, {
        method: 'DELETE'
    });
    const data = await parseJsonSafe(response);
    if (!response.ok) {
        throw new Error(data.message || 'Unable to remove unbilled charge.');
    }
    return data.removed;
}

export async function createInvoice(payload: Record<string, unknown>) {
    const response = await apiFetch(`${API_BASE_URL}/invoices`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
    });
    const data = await parseJsonSafe(response);
    if (!response.ok) {
        throw new Error(data.message || 'Unable to create invoice.');
    }
    return data.invoice;
}

export async function updateInvoice(invoiceId: string, payload: Record<string, unknown>) {
    const response = await apiFetch(`${API_BASE_URL}/invoices/${encodeURIComponent(invoiceId)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
    });
    const data = await parseJsonSafe(response);
    if (!response.ok) {
        throw new Error(data.message || 'Unable to update invoice.');
    }
    return data.invoice;
}

export async function deleteInvoice(invoiceId: string) {
    const response = await apiFetch(`${API_BASE_URL}/invoices/${encodeURIComponent(invoiceId)}`, {
        method: 'DELETE'
    });
    const data = await parseJsonSafe(response);
    if (!response.ok) {
        throw new Error(data.message || 'Unable to delete invoice.');
    }
    return {
        invoice: data.invoice,
        reopenedChargeIds: Array.isArray(data.reopenedChargeIds) ? data.reopenedChargeIds as string[] : []
    };
}

export async function settleUnbilledCharges(ids: string[]) {
    const response = await apiFetch(`${API_BASE_URL}/unbilled-charges/settle`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ids })
    });
    const data = await parseJsonSafe(response);
    if (!response.ok) {
        throw new Error(data.message || 'Unable to settle unbilled charges.');
    }
    return data.ids as string[];
}

export async function deleteUnbilledCharge(chargeId: string) {
    const response = await apiFetch(`${API_BASE_URL}/unbilled-charges/${encodeURIComponent(chargeId)}`, {
        method: 'DELETE'
    });
    const data = await parseJsonSafe(response);
    if (!response.ok) {
        throw new Error(data.message || 'Unable to delete unbilled charge.');
    }
    return data.charge;
}

export async function getDashboardAnalytics() {
    const response = await apiFetch(`${API_BASE_URL}/analytics/dashboard`);
    const data = await parseJsonSafe(response);
    if (!response.ok) {
        throw new Error(data.message || 'Unable to load dashboard analytics.');
    }
    return data as {
        generatedAt: string;
        totals: {
            patients: number;
            appointmentsToday: number;
            labOrders: number;
            labPending: number;
            pharmacyAlerts: number;
            revenueToday: number;
            unbilledChargesTotal: number;
            activeDepartments: number;
            appointmentsTotal: number;
            surgeriesTotal: number;
            revenueTotal: number;
        };
    };
}

export async function getAppointmentsAnalytics() {
    const response = await apiFetch(`${API_BASE_URL}/analytics/appointments`);
    const data = await parseJsonSafe(response);
    if (!response.ok) {
        throw new Error(data.message || 'Unable to load appointments analytics.');
    }
    return data as { generatedAt: string; totals: Record<string, number>; };
}

export async function getLabsAnalytics() {
    const response = await apiFetch(`${API_BASE_URL}/analytics/labs`);
    const data = await parseJsonSafe(response);
    if (!response.ok) {
        throw new Error(data.message || 'Unable to load labs analytics.');
    }
    return data as { generatedAt: string; totals: Record<string, number>; };
}

export async function getPharmacyAnalytics() {
    const response = await apiFetch(`${API_BASE_URL}/analytics/pharmacy`);
    const data = await parseJsonSafe(response);
    if (!response.ok) {
        throw new Error(data.message || 'Unable to load pharmacy analytics.');
    }
    return data as { generatedAt: string; totals: Record<string, number>; };
}

export async function getSurgeriesAnalytics() {
    const response = await apiFetch(`${API_BASE_URL}/analytics/surgeries`);
    const data = await parseJsonSafe(response);
    if (!response.ok) {
        throw new Error(data.message || 'Unable to load surgeries analytics.');
    }
    return data as { generatedAt: string; totals: Record<string, number>; };
}
