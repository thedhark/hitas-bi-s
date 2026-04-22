import type { AdminUser, StaffMember } from '../context/dataStore';

export type AdmissionStep = 1 | 2 | 3;

export const ALL_ADMIN_ROLES: AdminUser['role'][] = [
    'Super Admin',
    'Admin',
    'Chief Medical Officer',
    'IT Manager',
    'HR Manager',
    'Finance Manager',
    'Finance Executive',
    'Senior Consultant',
    'Doctor',
    'Senior Doctor',
    'Junior Doctor',
    'Head Nurse',
    'Nurse',
    'Pharmacist',
    'Lab Technician',
    'Receptionist',
    'Ward In-charge',
    'Front Desk',
    'Biomedical Engineer',
    'Clinical',
    'Maintenance',
    'Human Resources',
    'Finance',
];

export interface AdmissionFormDraft {
    // Step 1: Identity
    fullName: string;
    preferredName: string;
    gender: 'Male' | 'Female' | 'Other' | '';
    dateOfBirth: string;
    avatar: string;
    primaryPhone: string;
    secondaryPhone: string;
    personalEmail: string;
    presentAddress: string;
    permanentAddress: string;
    emergencyContactName: string;
    emergencyContactRelation: string;
    emergencyContactPhone: string;
    // Step 2: Access
    accountEmail: string;
    username: string;
    role: AdminUser['role'];
    accountStatus: 'active' | 'inactive';
    mfaRequired: boolean;
    tempPassword: string;
    // Step 3: Employment
    staffNo: string;
    department: string;
    designation: string;
    reportingManagerId: string;
    employmentType: 'Full-time' | 'Part-time' | 'Contract' | 'Intern';
    joinDate: string;
    probationStartDate: string;
    probationEndDate: string;
    shift: 'morning' | 'afternoon' | 'night' | 'off';
    shiftStart: string;
    shiftEnd: string;
    location: string;
    staffStatus: 'on-duty' | 'off-duty' | 'on-leave';
    notes: string;
}

export const CLINICAL_ROLES: AdminUser['role'][] = [
    'Clinical',
    'Chief Medical Officer',
    'Senior Consultant',
    'Doctor',
    'Senior Doctor',
    'Junior Doctor',
    'Head Nurse',
    'Nurse',
    'Lab Technician',
];

export const CORE_PERMISSION_ROLES: AdminUser['role'][] = [
    'Super Admin',
    'Admin',
    'Clinical',
    'Maintenance',
    'Human Resources',
    'Finance',
];

export const getAllowedCreatableRoles = (actorRole?: AdminUser['role']) => {
    if (actorRole === 'Super Admin') return [...ALL_ADMIN_ROLES];
    if (actorRole === 'Admin') return ALL_ADMIN_ROLES.filter(role => role !== 'Super Admin');
    return [] as AdminUser['role'][];
};

export const canCreateUsers = (actorRole?: AdminUser['role']) => actorRole === 'Super Admin' || actorRole === 'Admin';

export const getActiveUserSeatUsage = (admins: AdminUser[], seatCount: number) => {
    const activeUsers = admins.filter(a => a.status !== 'archived').length;
    const normalizedSeatCount = Math.max(0, Number(seatCount) || 0);
    return {
        activeUsers,
        seatCount: normalizedSeatCount,
        remainingSeats: Math.max(0, normalizedSeatCount - activeUsers),
        isFull: activeUsers >= normalizedSeatCount && normalizedSeatCount > 0,
    };
};

export interface AdmissionValidationContext {
    existingAdmins: AdminUser[];
    existingStaffNumbers: string[];
    existingStaff?: StaffMember[];
    minimumAge?: number;
}

export interface AdmissionValidationResult {
    errors: Record<string, string>;
    firstInvalidStep: AdmissionStep | null;
}

const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const phonePattern = /^[\d\s+\-()]{7,15}$/;

const putError = (bucket: Record<string, string>, key: string, message: string) => {
    if (!bucket[key]) bucket[key] = message;
};

export const validateAdmissionDraft = (
    draft: AdmissionFormDraft,
    ctx: AdmissionValidationContext
): AdmissionValidationResult => {
    const errors: Record<string, string> = {};
    const minimumAge = ctx.minimumAge ?? 18;

    // Step 1
    if (!draft.fullName.trim()) putError(errors, 'fullName', 'Full name is required');
    if (!draft.gender) putError(errors, 'gender', 'Gender is required');
    if (!draft.dateOfBirth) {
        putError(errors, 'dateOfBirth', 'Date of birth is required');
    } else {
        const dob = new Date(draft.dateOfBirth);
        const today = new Date();
        const age = today.getFullYear() - dob.getFullYear() - (today < new Date(today.getFullYear(), dob.getMonth(), dob.getDate()) ? 1 : 0);
        if (Number.isNaN(dob.getTime()) || age < minimumAge) {
            putError(errors, 'dateOfBirth', `Minimum age is ${minimumAge}`);
        }
    }
    if (!draft.primaryPhone.trim()) putError(errors, 'primaryPhone', 'Primary phone is required');
    if (draft.primaryPhone && !phonePattern.test(draft.primaryPhone.trim())) putError(errors, 'primaryPhone', 'Enter a valid phone number');
    if (!draft.personalEmail.trim()) putError(errors, 'personalEmail', 'Personal email is required');
    if (draft.personalEmail && !emailPattern.test(draft.personalEmail.trim())) putError(errors, 'personalEmail', 'Enter a valid email');
    if (draft.personalEmail && (ctx.existingStaff || []).some(staff => (staff.email || '').trim().toLowerCase() === draft.personalEmail.trim().toLowerCase())) {
        putError(errors, 'personalEmail', 'A staff profile with this email already exists');
    }
    if (draft.fullName.trim() && (ctx.existingStaff || []).some(staff =>
        (staff.name || '').trim().toLowerCase() === draft.fullName.trim().toLowerCase() &&
        (!draft.department || !staff.department || staff.department === draft.department)
    )) {
        putError(errors, 'fullName', 'A matching staff profile already exists');
    }
    if (!draft.presentAddress.trim()) putError(errors, 'presentAddress', 'Present address is required');
    if (!draft.emergencyContactName.trim()) putError(errors, 'emergencyContactName', 'Emergency contact name is required');
    if (!draft.emergencyContactPhone.trim()) putError(errors, 'emergencyContactPhone', 'Emergency contact phone is required');
    if (draft.emergencyContactPhone && !phonePattern.test(draft.emergencyContactPhone.trim())) putError(errors, 'emergencyContactPhone', 'Enter a valid phone number');

    // Step 2
    if (!draft.accountEmail.trim()) putError(errors, 'accountEmail', 'Account email is required');
    if (draft.accountEmail && !emailPattern.test(draft.accountEmail.trim())) putError(errors, 'accountEmail', 'Enter a valid email');
    if (!draft.username.trim()) putError(errors, 'username', 'Username is required');
    if (ctx.existingAdmins.some(a => (a.email || '').trim().toLowerCase() === draft.accountEmail.trim().toLowerCase())) {
        putError(errors, 'accountEmail', 'A user with this email already exists');
    }
    if (ctx.existingAdmins.some(a => (a.username || '').trim().toLowerCase() === draft.username.trim().toLowerCase())) {
        putError(errors, 'username', 'Username already exists');
    }
    if (!draft.tempPassword.trim()) putError(errors, 'tempPassword', 'Temporary password is required');

    // Step 3
    if (!draft.staffNo.trim()) putError(errors, 'staffNo', 'Staff number is required');
    if (ctx.existingStaffNumbers.some(code => code.trim().toLowerCase() === draft.staffNo.trim().toLowerCase())) {
        putError(errors, 'staffNo', 'Staff number already exists');
    }
    if (!draft.department.trim()) putError(errors, 'department', 'Department is required');
    if (!draft.designation.trim()) putError(errors, 'designation', 'Designation is required');
    if (!draft.joinDate) putError(errors, 'joinDate', 'Join date is required');
    if (!draft.shiftStart) putError(errors, 'shiftStart', 'Shift start is required');
    if (!draft.shiftEnd) putError(errors, 'shiftEnd', 'Shift end is required');
    if (draft.probationStartDate && draft.probationEndDate) {
        const start = new Date(draft.probationStartDate);
        const end = new Date(draft.probationEndDate);
        if (!Number.isNaN(start.getTime()) && !Number.isNaN(end.getTime()) && end < start) {
            putError(errors, 'probationEndDate', 'Probation end must be after probation start');
        }
    }

    let firstInvalidStep: AdmissionStep | null = null;
    const stepMap: Record<AdmissionStep, string[]> = {
        1: ['fullName', 'gender', 'dateOfBirth', 'primaryPhone', 'personalEmail', 'presentAddress', 'emergencyContactName', 'emergencyContactPhone'],
        2: ['accountEmail', 'username', 'tempPassword'],
        3: ['staffNo', 'department', 'designation', 'joinDate', 'shiftStart', 'shiftEnd', 'probationEndDate'],
    };
    ([1, 2, 3] as AdmissionStep[]).some(step => {
        const hasStepError = stepMap[step].some(field => errors[field]);
        if (hasStepError) {
            firstInvalidStep = step;
            return true;
        }
        return false;
    });

    return { errors, firstInvalidStep };
};
