import { useEffect, useMemo, useRef, useState } from 'react';
import {
    DEFAULT_ROLE_PERMISSIONS,
    genStaffNo,
    genId,
    type AdminUser,
    type Department,
    type ModulePermissions,
    type PermissionLevel,
    type StaffMember,
} from '../../context/dataStore';
import { useDataStore } from '../../context/dataStore';
import { createDepartment, createStaff, createUser, getNextGeneratedId } from '../../utils/api';
import { useToast } from '../ui/Toast';
import { FormField, FormInput, FormRow, FormSelect, FormTextarea } from '../ui/form';
import Button from '../ui/Button';
import {
    getActiveUserSeatUsage,
    getAllowedCreatableRoles,
    validateAdmissionDraft,
    type AdmissionFormDraft,
    type AdmissionStep,
} from '../../utils/adminAdmission';
import { readFileAsDataUrl } from '../../utils/mediaFiles';
import { getRoleDisplayLabel } from '../../utils/roles';

interface Props {
    onCancel: () => void;
    onSuccess: () => void;
}

const ADMISSION_DEPARTMENT_PRESETS: Array<Pick<Department, 'id' | 'name' | 'type' | 'floor'>> = [
    { id: 'preset-general-medicine', name: 'General Medicine', type: 'Clinical', floor: 'OPD Block' },
    { id: 'preset-general-surgery', name: 'General Surgery', type: 'Clinical', floor: 'Surgical Wing' },
    { id: 'preset-pediatrics', name: 'Pediatrics', type: 'Clinical', floor: 'Pediatric Wing' },
    { id: 'preset-obgyn', name: 'OBGYN', type: 'Clinical', floor: 'Women & Child Block' },
    { id: 'preset-orthopedics', name: 'Orthopedics', type: 'Clinical', floor: 'OPD Block' },
    { id: 'preset-cardiology', name: 'Cardiology', type: 'Clinical', floor: 'Cardiac Wing' },
    { id: 'preset-neurology', name: 'Neurology', type: 'Clinical', floor: 'Speciality Block' },
    { id: 'preset-pulmonology', name: 'Pulmonology', type: 'Clinical', floor: 'Speciality Block' },
    { id: 'preset-dermatology', name: 'Dermatology', type: 'Clinical', floor: 'OPD Block' },
    { id: 'preset-ent', name: 'ENT', type: 'Clinical', floor: 'OPD Block' },
    { id: 'preset-ophthalmology', name: 'Ophthalmology', type: 'Clinical', floor: 'OPD Block' },
    { id: 'preset-opd-triage', name: 'OPD Triage', type: 'Clinical', floor: 'OPD Block' },
    { id: 'preset-emergency', name: 'Emergency', type: 'Clinical', floor: 'Emergency Wing' },
    { id: 'preset-emergency-desk', name: 'Emergency Desk', type: 'Clinical', floor: 'Emergency Wing' },
    { id: 'preset-icu', name: 'ICU', type: 'Clinical', floor: 'Critical Care Unit' },
    { id: 'preset-nicu', name: 'NICU', type: 'Clinical', floor: 'Women & Child Block' },
    { id: 'preset-picu', name: 'PICU', type: 'Clinical', floor: 'Pediatric Wing' },
    { id: 'preset-day-care-unit', name: 'Day Care Unit', type: 'Clinical', floor: 'Day Care Center' },
    { id: 'preset-procedure-room', name: 'Procedure Room', type: 'Clinical', floor: 'Procedure Suite' },
    { id: 'preset-operation-theatre', name: 'Operation Theatre', type: 'Clinical', floor: 'Surgical Wing' },
    { id: 'preset-labour-room', name: 'Labour Room', type: 'Clinical', floor: 'Women & Child Block' },
    { id: 'preset-recovery', name: 'Recovery', type: 'Clinical', floor: 'Surgical Wing' },
    { id: 'preset-cath-lab', name: 'Cath Lab', type: 'Clinical', floor: 'Cardiac Wing' },
    { id: 'preset-endoscopy-suite', name: 'Endoscopy Suite', type: 'Clinical', floor: 'Diagnostics Block' },
    { id: 'preset-radiology', name: 'Radiology', type: 'Clinical', floor: 'Diagnostics Block' },
    { id: 'preset-laboratory', name: 'Laboratory', type: 'Clinical', floor: 'Diagnostics Block' },
    { id: 'preset-pathology', name: 'Pathology', type: 'Clinical', floor: 'Diagnostics Block' },
    { id: 'preset-physiotherapy', name: 'Physiotherapy', type: 'Clinical', floor: 'Rehab Unit' },
    { id: 'preset-dialysis-unit', name: 'Dialysis Unit', type: 'Clinical', floor: 'Renal Care Unit' },
    { id: 'preset-oncology', name: 'Oncology', type: 'Clinical', floor: 'Speciality Block' },
    { id: 'preset-psychiatry', name: 'Psychiatry', type: 'Clinical', floor: 'Speciality Block' },
    { id: 'preset-blood-bank', name: 'Blood Bank', type: 'Support', floor: 'Diagnostics Block' },
    { id: 'preset-cssd', name: 'CSSD', type: 'Support', floor: 'Sterile Services' },
    { id: 'preset-pharmacy', name: 'Pharmacy', type: 'Support', floor: 'Pharmacy Block' },
    { id: 'preset-biomedical', name: 'Biomedical Engineering', type: 'Support', floor: 'Service Block' },
    { id: 'preset-housekeeping', name: 'Housekeeping', type: 'Support', floor: 'Service Block' },
    { id: 'preset-maintenance', name: 'Maintenance', type: 'Support', floor: 'Service Block' },
    { id: 'preset-laundry', name: 'Laundry & Linen', type: 'Support', floor: 'Service Block' },
    { id: 'preset-procurement', name: 'Procurement & Stores', type: 'Support', floor: 'Store Room' },
    { id: 'preset-security', name: 'Security', type: 'Support', floor: 'Main Building' },
    { id: 'preset-medical-records', name: 'Medical Records', type: 'Support', floor: 'Admin Annex' },
    { id: 'preset-nutrition', name: 'Nutrition & Dietetics', type: 'Support', floor: 'Service Block' },
    { id: 'preset-telemedicine-desk', name: 'Telemedicine Desk', type: 'Administrative', floor: 'Admin Annex' },
    { id: 'preset-insurance-desk', name: 'Insurance Desk', type: 'Administrative', floor: 'Billing Office' },
    { id: 'preset-reception', name: 'Reception & Registration', type: 'Administrative', floor: 'Main Building' },
    { id: 'preset-billing', name: 'Billing', type: 'Administrative', floor: 'Billing Office' },
    { id: 'preset-hr', name: 'Human Resources', type: 'Administrative', floor: 'Admin Annex' },
    { id: 'preset-finance', name: 'Finance & Accounts', type: 'Administrative', floor: 'Admin Annex' },
    { id: 'preset-it', name: 'IT', type: 'Administrative', floor: 'Admin Annex' },
    { id: 'preset-quality', name: 'Quality & NABH', type: 'Administrative', floor: 'Admin Annex' },
    { id: 'preset-admin', name: 'Administration', type: 'Administrative', floor: 'Admin Annex' },
];

const ADMISSION_LOCATION_PRESETS = [
    { value: 'Main Building', label: 'Main Building' },
    { value: 'OPD Block', label: 'OPD Block' },
    { value: 'Emergency Wing', label: 'Emergency Wing' },
    { value: 'Diagnostics Block', label: 'Diagnostics Block' },
    { value: 'Procedure Suite', label: 'Procedure Suite' },
    { value: 'Day Care Center', label: 'Day Care Center' },
    { value: 'Cardiac Wing', label: 'Cardiac Wing' },
    { value: 'Surgical Wing', label: 'Surgical Wing' },
    { value: 'Women & Child Block', label: 'Women & Child Block' },
    { value: 'Pediatric Wing', label: 'Pediatric Wing' },
    { value: 'Critical Care Unit', label: 'Critical Care Unit' },
    { value: 'Speciality Block', label: 'Speciality Block' },
    { value: 'Rehab Unit', label: 'Rehab Unit' },
    { value: 'Renal Care Unit', label: 'Renal Care Unit' },
    { value: 'Pharmacy Block', label: 'Pharmacy Block' },
    { value: 'Sterile Services', label: 'Sterile Services' },
    { value: 'Service Block', label: 'Service Block' },
    { value: 'Store Room', label: 'Store Room' },
    { value: 'Admin Annex', label: 'Admin Annex' },
    { value: 'Billing Office', label: 'Billing Office' },
];

const dedupeByValue = <T extends { value: string; label: string }>(options: T[]) => {
    const seen = new Set<string>();
    return options.filter((option) => {
        const key = option.value.trim().toLowerCase();
        if (!key || seen.has(key)) return false;
        seen.add(key);
        return true;
    });
};

const emptyDraft = (): AdmissionFormDraft => ({
    fullName: '', preferredName: '', gender: '', dateOfBirth: '', avatar: '', primaryPhone: '', secondaryPhone: '', personalEmail: '', presentAddress: '', permanentAddress: '', emergencyContactName: '', emergencyContactRelation: '', emergencyContactPhone: '',
    staffNo: '', department: '', designation: '', reportingManagerId: '', employmentType: 'Full-time', joinDate: new Date().toISOString().slice(0, 10), probationStartDate: '', probationEndDate: '', shift: 'morning', shiftStart: '09:00', shiftEnd: '17:00', location: 'Main Building', staffStatus: 'on-duty', notes: '',
    accountEmail: '', username: '', role: 'Admin', accountStatus: 'active', tempPassword: '',
});

const inferDepartmentTypeFromRole = (role: AdminUser['role']): Department['type'] => {
    const normalizedRole = String(role || '').trim().toLowerCase();
    if ([
        'super admin',
        'admin',
        'human resources',
        'hr manager',
        'front desk',
        'receptionist',
        'it manager',
    ].includes(normalizedRole)) {
        return 'Administrative';
    }
    if ([
        'pharmacy',
        'pharmacist',
        'lab',
        'lab technician',
        'maintenance',
        'biomedical engineer',
    ].includes(normalizedRole)) {
        return 'Support';
    }
    return 'Clinical';
};

export default function AdminAdmissionWizard({ onCancel, onSuccess }: Props) {
    const { state, dispatch } = useDataStore();
    const { addToast } = useToast();
    const { admins, staff, departments, wards, currentUser, subscription } = state;
    const [step, setStep] = useState<AdmissionStep>(1);
    const [draft, setDraft] = useState<AdmissionFormDraft>(emptyDraft);
    const [errors, setErrors] = useState<Record<string, string>>({});
    const [overrideEnabled, setOverrideEnabled] = useState(false);
    const [permissionOverrides, setPermissionOverrides] = useState<Partial<ModulePermissions>>({});
    const [avatarUploading, setAvatarUploading] = useState(false);
    const [isSaving, setIsSaving] = useState(false);
    const lastSuggestedStaffNoRef = useRef('');

    const creatableRoles = useMemo(() => getAllowedCreatableRoles(currentUser?.role), [currentUser?.role]);
    const localNextStaffNo = useMemo(
        () => genStaffNo(staff, state.hospitalConfig?.hospitalCode || 'SR'),
        [staff, state.hospitalConfig?.hospitalCode]
    );
    const [nextStaffNo, setNextStaffNo] = useState(localNextStaffNo);
    const seats = useMemo(() => getActiveUserSeatUsage(admins, subscription?.seatCount || 0), [admins, subscription?.seatCount]);
    const roleOptions = useMemo(() => creatableRoles.map(role => ({ value: role, label: getRoleDisplayLabel(role) })), [creatableRoles]);
    const isNursingProfile = draft.role === 'Nursing' || draft.role === 'Head Nurse' || draft.role === 'Nurse' || draft.role === 'Ward In-charge';
    const departmentOptions = useMemo(() => {
        const mergedDepartments = [...departments, ...ADMISSION_DEPARTMENT_PRESETS].filter((department, index, collection) =>
            collection.findIndex(candidate => candidate.name.trim().toLowerCase() === department.name.trim().toLowerCase()) === index
        );
        const clinical = mergedDepartments.filter(department => department.type === 'Clinical');
        if (isNursingProfile) {
            return clinical.length ? clinical : mergedDepartments;
        }
        return mergedDepartments;
    }, [departments, isNursingProfile]);
    const locationOptions = useMemo(() => {
        const departmentFloors = [...departments, ...ADMISSION_DEPARTMENT_PRESETS]
            .map(department => department.floor)
            .filter((floor): floor is string => Boolean(floor))
            .map(floor => ({ value: floor, label: floor }));
        const wardOptions = wards.map(ward => ({
            value: ward.name,
            label: ward.floor ? `${ward.name} (${ward.floor})` : ward.name,
        }));
        if (isNursingProfile) {
            return dedupeByValue(wardOptions.length ? [...wardOptions, ...departmentFloors] : [...departmentFloors, ...ADMISSION_LOCATION_PRESETS]);
        }
        return dedupeByValue([...departmentFloors, ...ADMISSION_LOCATION_PRESETS]);
    }, [departments, isNursingProfile, wards]);
    const stepMeta: Array<{ id: AdmissionStep; title: string; subtitle: string }> = [
        { id: 1, title: 'Identity', subtitle: 'Personal and emergency details' },
        { id: 2, title: 'Access', subtitle: 'Login, role and permissions' },
        { id: 3, title: 'Employment', subtitle: 'Staff profile and shift data' },
    ];

    const patch = <K extends keyof AdmissionFormDraft>(key: K, value: AdmissionFormDraft[K]) => setDraft(prev => ({ ...prev, [key]: value }));

    useEffect(() => {
        setNextStaffNo(localNextStaffNo);
    }, [localNextStaffNo]);

    useEffect(() => {
        let disposed = false;

        void (async () => {
            try {
                const freshStaffNo = await getNextGeneratedId('staff');
                if (!disposed && freshStaffNo) {
                    setNextStaffNo(freshStaffNo);
                }
            } catch {
                // Keep the local fallback when the backend preview is unavailable.
            }
        })();

        return () => {
            disposed = true;
        };
    }, []);

    useEffect(() => {
        setDraft(prev => {
            const currentStaffNo = String(prev.staffNo || '').trim().toUpperCase();
            const lastSuggested = String(lastSuggestedStaffNoRef.current || '').trim().toUpperCase();
            const nextSuggested = String(nextStaffNo || '').trim().toUpperCase();
            if (!nextSuggested) return prev;
            if (!currentStaffNo || currentStaffNo === lastSuggested) {
                return { ...prev, staffNo: nextSuggested };
            }
            return prev;
        });
        lastSuggestedStaffNoRef.current = String(nextStaffNo || '').trim().toUpperCase();
    }, [nextStaffNo]);

    useEffect(() => {
        setDraft(prev => {
            const departmentStillValid = !prev.department || departmentOptions.some(option => option.name === prev.department);
            const locationStillValid = !prev.location || locationOptions.some(option => option.value === prev.location);
            return {
                ...prev,
                department: departmentStillValid ? prev.department : '',
                location: locationStillValid ? prev.location : (locationOptions[0]?.value || ''),
            };
        });
    }, [departmentOptions, locationOptions]);

    const validate = () => {
        const v = validateAdmissionDraft(draft, {
            existingAdmins: admins,
            existingStaffNumbers: staff.map(s => s.staffNo || '').filter(Boolean),
            existingStaff: staff,
            minimumAge: 18,
        });
        setErrors(v.errors);
        return v;
    };

    const readAndSetPhoto = async (file: File) => {
        setAvatarUploading(true);
        try {
            const dataUrl = await readFileAsDataUrl(file);
            patch('avatar', dataUrl);
        } catch {
            addToast('Failed to read photo file', 'error');
        } finally {
            setAvatarUploading(false);
        }
    };

    const nextStep = () => {
        const v = validate();
        if (v.firstInvalidStep && v.firstInvalidStep <= step) {
            setStep(v.firstInvalidStep);
            return;
        }
        setStep((step + 1) as AdmissionStep);
    };

    const save = async () => {
        const v = validate();
        if (v.firstInvalidStep) return setStep(v.firstInvalidStep);
        if (isSaving) return;
        if (seats.isFull) {
            dispatch({
                type: 'ADD_AUDIT_LOG',
                payload: {
                    id: genId('LOG'),
                    timestamp: new Date().toISOString(),
                    userId: currentUser?.id || 'SYSTEM',
                    userName: currentUser?.name || 'System',
                    action: 'ADMISSION_BLOCKED_SEAT_LIMIT',
                    module: 'Settings',
                    details: `Seat limit reached (${seats.activeUsers}/${seats.seatCount})`,
                    severity: 'warning',
                },
            });
            return addToast('Seat limit reached. Upgrade seats to add more users.', 'error');
        }

        const now = new Date().toISOString();
        const staffId = genId('ST');
        const adminId = genId('ADM');
        const normalizedDepartmentName = draft.department.trim();
        const existingDepartment = departments.find(
            department => department.name.trim().toLowerCase() === normalizedDepartmentName.toLowerCase()
        );
        const presetDepartment = ADMISSION_DEPARTMENT_PRESETS.find(
            department => department.name.trim().toLowerCase() === normalizedDepartmentName.toLowerCase()
        );

        let savedDepartment: Department | null = existingDepartment || null;

        setIsSaving(true);
        try {
            if (!savedDepartment && !presetDepartment && normalizedDepartmentName) {
                savedDepartment = await createDepartment({
                    id: genId('DEPT'),
                    name: normalizedDepartmentName,
                    type: inferDepartmentTypeFromRole(draft.role),
                    floor: draft.location.trim(),
                    status: 'Active',
                }) as Department;
                dispatch({ type: 'ADD_DEPARTMENT', payload: savedDepartment });
            }

            const resolvedDepartmentName = savedDepartment?.name || presetDepartment?.name || normalizedDepartmentName;
            const staffPayload: StaffMember = {
                id: staffId,
                staffNo: draft.staffNo.trim() || nextStaffNo,
                name: draft.fullName.trim(),
                designation: draft.designation.trim(),
                preferredName: draft.preferredName || undefined,
                gender: draft.gender || undefined,
                dateOfBirth: draft.dateOfBirth || undefined,
                role: draft.role,
                department: resolvedDepartmentName,
                shift: draft.shift,
                shiftStart: draft.shiftStart,
                shiftEnd: draft.shiftEnd,
                phone: draft.primaryPhone.trim(),
                secondaryPhone: draft.secondaryPhone || undefined,
                email: draft.personalEmail.trim(),
                joinDate: draft.joinDate,
                presentAddress: draft.presentAddress || undefined,
                permanentAddress: draft.permanentAddress || undefined,
                emergencyContactName: draft.emergencyContactName || undefined,
                emergencyContactRelation: draft.emergencyContactRelation || undefined,
                emergencyContactPhone: draft.emergencyContactPhone || undefined,
                location: draft.location || undefined,
                employmentType: draft.employmentType,
                probationStartDate: draft.probationStartDate || undefined,
                probationEndDate: draft.probationEndDate || undefined,
                notes: draft.notes || undefined,
                status: draft.staffStatus,
                rating: 4.0,
                avatar: draft.avatar || undefined,
                currentStatus: 'available',
            };

            const adminPayload: AdminUser = {
                id: adminId,
                name: draft.fullName.trim(),
                username: draft.username.trim(),
                email: draft.accountEmail.trim(),
                password: draft.tempPassword || undefined,
                staffId,
                role: draft.role,
                status: draft.accountStatus,
                joinDate: draft.joinDate,
                avatar: draft.avatar || undefined,
                department: resolvedDepartmentName || undefined,
                onboardingState: 'active',
                invitedAt: undefined,
                passwordSetRequired: true,
                moduleRights: overrideEnabled ? permissionOverrides : undefined,
            };
            const savedStaff = await createStaff(staffPayload as unknown as Record<string, unknown>);
            const savedAdmin = await createUser(adminPayload as unknown as Record<string, unknown>);

            dispatch({ type: 'ADD_STAFF', payload: savedStaff });
            dispatch({ type: 'ADD_ADMIN', payload: savedAdmin });
            dispatch({
                type: 'ADD_AUDIT_LOG',
                payload: {
                    id: genId('LOG'),
                    timestamp: now,
                    userId: currentUser?.id || 'SYSTEM',
                    userName: currentUser?.name || 'System',
                    action: 'ADD_USER_ADMISSION',
                    module: 'Settings',
                    details: `Added ${adminPayload.name} (${adminPayload.role}) with linked staff ${staffId}`,
                    severity: 'info',
                },
            });

            addToast(`${adminPayload.name} admission completed`, 'success');
            onSuccess();
        } catch (error) {
            addToast(error instanceof Error ? error.message : 'Unable to complete admission', 'error');
        } finally {
            setIsSaving(false);
        }
    };

    if (seats.isFull) {
        return (
            <div className="space-y-4">
                <div className="rounded-xl border border-amber-200 bg-amber-50 p-4">
                    <h4 className="font-bold text-amber-800">Seat Limit Reached</h4>
                    <p className="text-sm text-amber-700">Active users: {seats.activeUsers}/{seats.seatCount}</p>
                </div>
                <div className="flex justify-end"><Button variant="secondary" size="sm" onClick={onCancel}>Close</Button></div>
            </div>
        );
    }

    return (
        <div className="space-y-5">
            <div className="rounded-xl border border-border-light bg-slate-50 p-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                        <p className="text-[10px] font-black uppercase tracking-[0.14em] text-text-muted">Admission Flow</p>
                        <h3 className="text-lg font-black text-text-main mt-1">Add User and Staff Profile</h3>
                    </div>
                    <div className="rounded-full bg-blue-100 px-3 py-1 text-xs font-bold text-blue-700">
                        Step {step} of 3
                    </div>
                </div>
                <div className="mt-4 grid grid-cols-2 md:grid-cols-4 gap-2">
                    {stepMeta.map(item => (
                        <button
                            key={item.id}
                            type="button"
                            onClick={() => setStep(item.id)}
                            className={`rounded-lg border px-3 py-2 text-left transition-colors ${
                                step === item.id ? 'border-primary/40 bg-primary-light' : 'border-border-light bg-white hover:border-primary/25'
                            }`}
                        >
                            <p className="text-xs font-black text-text-main">{item.id}. {item.title}</p>
                            <p className="text-[11px] text-text-muted mt-1">{item.subtitle}</p>
                        </button>
                    ))}
                </div>
            </div>

            {step === 1 && (
                <div className="space-y-4 rounded-xl border border-border-light bg-white p-4">
                    <div>
                        <h4 className="text-sm font-black text-text-main">Identity and Contact</h4>
                        <p className="text-xs text-text-muted mt-1">Collect complete personal and emergency information.</p>
                    </div>
                    <FormRow cols={2}>
                        <FormField label="Full Name" required error={errors.fullName}>
                            <FormInput
                                value={draft.fullName}
                                onChange={e => patch('fullName', e.target.value)}
                                onBlur={() => {
                                    if (!draft.username.trim() && draft.fullName.trim()) {
                                        patch('username', draft.fullName.trim().toLowerCase().replace(/[^a-z0-9]+/g, '.').replace(/(^\.)|(\.$)/g, ''));
                                    }
                                }}
                                placeholder="Staff full legal name"
                                error={!!errors.fullName}
                            />
                        </FormField>
                        <FormField label="Preferred Name">
                            <FormInput value={draft.preferredName} onChange={e => patch('preferredName', e.target.value)} placeholder="Optional display name" />
                        </FormField>
                    </FormRow>
                    <FormRow cols={3}>
                        <FormField label="Gender" required error={errors.gender}>
                            <FormSelect value={draft.gender} onChange={e => patch('gender', e.target.value as AdmissionFormDraft['gender'])} options={[{ value: '', label: 'Select' }, { value: 'Male', label: 'Male' }, { value: 'Female', label: 'Female' }, { value: 'Other', label: 'Other' }]} />
                        </FormField>
                        <FormField label="Date of Birth" required error={errors.dateOfBirth}>
                            <FormInput type="date" value={draft.dateOfBirth} onChange={e => patch('dateOfBirth', e.target.value)} error={!!errors.dateOfBirth} />
                        </FormField>
                        <FormField label="Profile Photo">
                            <input type="file" accept="image/*" onChange={e => { const f = e.target.files?.[0]; if (f) void readAndSetPhoto(f); }} className="w-full text-sm border border-border-light rounded-lg px-3 py-2 bg-white" />
                            {avatarUploading && <p className="text-xs text-text-muted mt-1">Reading image...</p>}
                        </FormField>
                    </FormRow>
                    {draft.avatar && <img src={draft.avatar} alt="Avatar preview" className="h-14 w-14 rounded-full object-cover border border-border-light" />}
                    <FormRow cols={2}>
                        <FormField label="Primary Phone" required error={errors.primaryPhone}>
                            <FormInput value={draft.primaryPhone} onChange={e => patch('primaryPhone', e.target.value)} error={!!errors.primaryPhone} />
                        </FormField>
                        <FormField label="Secondary Phone">
                            <FormInput value={draft.secondaryPhone} onChange={e => patch('secondaryPhone', e.target.value)} />
                        </FormField>
                    </FormRow>
                    <FormRow cols={2}>
                        <FormField label="Personal Email" required error={errors.personalEmail}>
                            <FormInput value={draft.personalEmail} onChange={e => patch('personalEmail', e.target.value)} error={!!errors.personalEmail} />
                        </FormField>
                        <FormField label="Emergency Contact Phone" required error={errors.emergencyContactPhone}>
                            <FormInput value={draft.emergencyContactPhone} onChange={e => patch('emergencyContactPhone', e.target.value)} error={!!errors.emergencyContactPhone} />
                        </FormField>
                    </FormRow>
                    <FormRow cols={2}>
                        <FormField label="Emergency Contact Name" required error={errors.emergencyContactName}>
                            <FormInput value={draft.emergencyContactName} onChange={e => patch('emergencyContactName', e.target.value)} error={!!errors.emergencyContactName} />
                        </FormField>
                        <FormField label="Emergency Contact Relation">
                            <FormInput value={draft.emergencyContactRelation} onChange={e => patch('emergencyContactRelation', e.target.value)} placeholder="Example: Spouse, Parent" />
                        </FormField>
                    </FormRow>
                    <FormField label="Present Address" required error={errors.presentAddress}>
                        <FormTextarea rows={2} value={draft.presentAddress} onChange={e => patch('presentAddress', e.target.value)} />
                    </FormField>
                    <FormField label="Permanent Address">
                        <FormTextarea rows={2} value={draft.permanentAddress} onChange={e => patch('permanentAddress', e.target.value)} />
                    </FormField>
                </div>
            )}

            {step === 2 && (
                <div className="space-y-4 rounded-xl border border-border-light bg-white p-4">
                    <div>
                        <h4 className="text-sm font-black text-text-main">Account Access and Permissions</h4>
                        <p className="text-xs text-text-muted mt-1">Only the required account fields are shown here: login, role, status, and temporary password.</p>
                    </div>
                    <FormRow cols={2}>
                        <FormField label="Account Email" required error={errors.accountEmail}>
                            <FormInput
                                value={draft.accountEmail}
                                onChange={e => patch('accountEmail', e.target.value)}
                                onBlur={() => {
                                    if (!draft.accountEmail.trim() && draft.personalEmail.trim()) patch('accountEmail', draft.personalEmail.trim());
                                }}
                                error={!!errors.accountEmail}
                            />
                        </FormField>
                        <FormField label="Username" required error={errors.username}>
                            <FormInput value={draft.username} onChange={e => patch('username', e.target.value)} error={!!errors.username} />
                        </FormField>
                    </FormRow>
                    <FormRow cols={2}>
                        <FormField label="Access Profile">
                            <FormSelect value={draft.role} onChange={e => patch('role', e.target.value as AdminUser['role'])} options={roleOptions} />
                        </FormField>
                        <FormField label="Status">
                            <FormSelect value={draft.accountStatus} onChange={e => patch('accountStatus', e.target.value as AdmissionFormDraft['accountStatus'])} options={[{ value: 'active', label: 'Active' }, { value: 'inactive', label: 'Inactive' }]} />
                        </FormField>
                    </FormRow>
                    <FormField label="Temporary Password" required error={errors.tempPassword}>
                        <FormInput value={draft.tempPassword} onChange={e => patch('tempPassword', e.target.value)} error={!!errors.tempPassword} />
                    </FormField>
                    <div className="rounded-lg border border-border-light p-3 space-y-3">
                        <div className="flex items-center justify-between">
                            <p className="text-sm font-semibold text-text-main">Permission Overrides</p>
                            <button type="button" onClick={() => setOverrideEnabled(v => !v)} className="ui-switch" data-checked={overrideEnabled ? 'true' : 'false'} aria-pressed={overrideEnabled} aria-label="Toggle permission overrides" />
                        </div>
                        <p className="text-xs text-text-muted">If disabled, role defaults are used. If enabled, you can override each module.</p>
                        {overrideEnabled && (
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                                {Object.keys(DEFAULT_ROLE_PERMISSIONS[draft.role]).map(m => {
                                    const k = m as keyof ModulePermissions;
                                    const val = permissionOverrides[k] ?? DEFAULT_ROLE_PERMISSIONS[draft.role][k] ?? 'none';
                                    return (
                                        <FormSelect
                                            key={m}
                                            value={val}
                                            onChange={e => setPermissionOverrides(prev => ({ ...prev, [k]: e.target.value as PermissionLevel }))}
                                            options={[
                                                { value: 'none', label: `${m}: none` },
                                                { value: 'view', label: `${m}: view` },
                                                { value: 'order', label: `${m}: order` },
                                                { value: 'edit', label: `${m}: edit` },
                                                { value: 'full', label: `${m}: full` },
                                            ]}
                                        />
                                    );
                                })}
                            </div>
                        )}
                    </div>
                </div>
            )}

            {step === 3 && (
                <div className="space-y-4 rounded-xl border border-border-light bg-white p-4">
                    <div>
                        <h4 className="text-sm font-black text-text-main">Employment and Shift</h4>
                        <p className="text-xs text-text-muted mt-1">Define staff identity, department, designation, and daily assignment.</p>
                    </div>
                    <FormRow cols={3}>
                        <FormField label="Staff Number" required error={errors.staffNo}>
                            <FormInput
                                value={draft.staffNo}
                                maxLength={8}
                                onChange={e => patch('staffNo', e.target.value.toUpperCase().slice(0, 8))}
                                error={!!errors.staffNo}
                            />
                        </FormField>
                        <FormField label="Department" required error={errors.department}>
                            <FormSelect
                                value={draft.department}
                                onChange={e => patch('department', e.target.value)}
                                placeholder="Select department"
                                searchable
                                options={departmentOptions.map((department) => ({
                                    value: department.name,
                                    label: department.name,
                                }))}
                                error={!!errors.department}
                            />
                        </FormField>
                        <FormField label="Designation" required error={errors.designation}>
                            <FormInput
                                value={draft.designation}
                                onChange={e => patch('designation', e.target.value)}
                                placeholder="Type designation"
                                error={!!errors.designation}
                            />
                        </FormField>
                    </FormRow>
                    <FormRow cols={3}>
                        <FormField label="Join Date" required error={errors.joinDate}>
                            <FormInput type="date" value={draft.joinDate} onChange={e => patch('joinDate', e.target.value)} error={!!errors.joinDate} />
                        </FormField>
                        <FormField label="Shift Start" required error={errors.shiftStart}>
                            <FormInput type="time" value={draft.shiftStart} onChange={e => patch('shiftStart', e.target.value)} error={!!errors.shiftStart} />
                        </FormField>
                        <FormField label="Shift End" required error={errors.shiftEnd}>
                            <FormInput type="time" value={draft.shiftEnd} onChange={e => patch('shiftEnd', e.target.value)} error={!!errors.shiftEnd} />
                        </FormField>
                    </FormRow>
                    <FormRow cols={2}>
                        <FormField label="Employment Type">
                            <FormSelect value={draft.employmentType} onChange={e => patch('employmentType', e.target.value as AdmissionFormDraft['employmentType'])} options={[{ value: 'Full-time', label: 'Full-time' }, { value: 'Part-time', label: 'Part-time' }, { value: 'Contract', label: 'Contract' }, { value: 'Intern', label: 'Intern' }]} />
                        </FormField>
                        <FormField label="Shift">
                            <FormSelect value={draft.shift} onChange={e => patch('shift', e.target.value as AdmissionFormDraft['shift'])} options={[{ value: 'morning', label: 'Morning' }, { value: 'afternoon', label: 'Afternoon' }, { value: 'night', label: 'Night' }, { value: 'off', label: 'Off' }]} />
                        </FormField>
                    </FormRow>
                    <FormRow cols={1}>
                        <FormField label="Staff Status">
                            <FormSelect value={draft.staffStatus} onChange={e => patch('staffStatus', e.target.value as AdmissionFormDraft['staffStatus'])} options={[{ value: 'on-duty', label: 'On Duty' }, { value: 'off-duty', label: 'Off Duty' }, { value: 'on-leave', label: 'On Leave' }]} />
                        </FormField>
                    </FormRow>
                    <FormField label="Notes">
                        <FormTextarea rows={2} value={draft.notes} onChange={e => patch('notes', e.target.value)} />
                    </FormField>
                </div>
            )}

            {Object.keys(errors).length > 0 && (
                <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
                    Some required fields are missing or invalid. Please review highlighted fields before continuing.
                </div>
            )}

            <div className="flex justify-between border-t border-border-light pt-4">
                <Button variant="secondary" size="sm" onClick={onCancel}>Cancel</Button>
                <div className="flex gap-2">
                    {step > 1 && <Button variant="secondary" size="sm" onClick={() => setStep((step - 1) as AdmissionStep)}>Back</Button>}
                    {step < 3 ? <Button size="sm" onClick={nextStep}>Next</Button> : <Button size="sm" onClick={() => { void save(); }} isLoading={isSaving} loadingLabel="Completing admission">Complete Admission</Button>}
                </div>
            </div>
        </div>
    );
}
