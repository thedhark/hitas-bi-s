import { createContext, useContext, useReducer, useEffect, useState, ReactNode } from 'react';
import { buildDefaultTemplates, type SurgeryTemplate } from '../data/surgeryTemplateCatalog';
import { buildDefaultLabTemplates, type LabTemplate } from '../data/labTemplateCatalog';
import { getBootstrapState } from '../utils/api';
import { DEFAULT_CONSULTATION_TARIFFS } from '../utils/consultationTariffs';
import { mergeLabTemplatesWithCatalog, syncTariffItemsWithLabTemplates } from '../utils/labTemplateSync';
import { DEFAULT_SERVICE_LABELS, resolveServiceLabels, type HospitalServiceLabels } from '../utils/serviceLabels';
import { subscribeToAuthSync } from '../utils/authSync';

// ─── Types ───────────────────────────────────────────────
export interface StaffMember {
    id: string;
    staffNo?: string;
    registrationNo?: string;
    name: string;
    designation?: string;
    preferredName?: string;
    gender?: 'Male' | 'Female' | 'Other';
    dateOfBirth?: string;
    role: string;
    department: string;
    shift: 'morning' | 'afternoon' | 'night' | 'off';
    shiftStart?: string;
    shiftEnd?: string;
    phone: string;
    secondaryPhone?: string;
    email?: string;
    joinDate: string;
    presentAddress?: string;
    permanentAddress?: string;
    emergencyContactName?: string;
    emergencyContactRelation?: string;
    emergencyContactPhone?: string;
    location?: string;
    employmentType?: 'Full-time' | 'Part-time' | 'Contract' | 'Intern';
    reportingManagerId?: string;
    probationStartDate?: string;
    probationEndDate?: string;
    notes?: string;
    salary?: number;
    status: 'on-duty' | 'off-duty' | 'on-leave' | 'resigned' | 'archived';
    currentStatus?: 'idle' | 'available' | 'in-surgery' | 'with-patient' | 'on-break' | 'emergency' | 'in-meeting' | 'training' | 'in-icu-round' | 'in-procedure' | 'on-rounds';
    rating: number;
    avatar?: string;
    compliance?: {
        panNumber?: string;
        aadhaarNumber?: string;
        uanNumber?: string;
        esiNumber?: string;
        licenseExpiryDate?: string;
    };
    salaryStructure?: SalaryStructure;
}

export interface StaffDocument {
    id: string;
    staffId: string;
    name: string;
    category: 'identity' | 'contract' | 'compliance' | 'certificate' | 'other';
    sizeLabel: string;
    mimeType?: string;
    fileDataUrl?: string;
    fileUrl?: string;
    uploadedOn: string;
}

export interface LabTemplateMeta {
    favorites: string[];
    recent: string[];
}

export interface SalaryStructure {
    base: number;
    hra: number;
    ta: number;
    otherAllowances: number;
    pf: number;
    tax: number;
    otherDeductions: number;
}





export interface PrescriptionItem {
    drugId: string;
    name: string;
    dosage: string;
    frequency: string;
    duration: string;
    instructions: string;
    qty?: number;
    rate?: number;
    hsnSac?: string;
    expiryDate?: string;
    gstRate?: number;
    cgstRate?: number;
    sgstRate?: number;
    taxAmount?: number;
    cgstAmount?: number;
    sgstAmount?: number;
}



export interface LeaveRequest {
    id: string;
    staffId: string;
    type: 'Sick' | 'Casual' | 'Annual' | 'Maternity' | 'Other';
    startDate: string;
    endDate: string;
    reason: string;
    status: 'Pending' | 'Approved' | 'Rejected';
    appliedOn: string;
}

export type AttendanceStatus = 'Present' | 'Late' | 'Absent' | 'On Leave' | 'Overtime' | 'Half Day' | 'Weekly Off';

export interface AttendanceRecord {
    staffId: string;
    date: string;
    checkIn: string;
    checkOut: string;
    status: AttendanceStatus;
    hours: string;
}

export type BedStatus = 'available' | 'occupied' | 'reserved' | 'maintenance';

export interface BedOccupancyRecord {
    id: string;
    patientUhid: string;
    patientName: string;
    admitDate: string;
    dischargeDate: string;
    diagnosis?: string;
    doctorName?: string;
    eventType?: 'occupancy-ended' | 'transfer-out' | 'reserved' | 'reservation-expired' | 'status-change';
    eventAt?: string;
    note?: string;
}

export interface Bed {
    id: string;
    number: string;
    status: BedStatus;
    patientName?: string;
    patientUhid?: string;
    admitDate?: string;
    doctorName?: string;
    reservationReason?: string;
    reservationExpiresAt?: string;
    history?: BedOccupancyRecord[];
}



export interface Ward {
    id: string;
    name: string;
    icon: string;
    floor: string;
    beds: Bed[];
}

export interface OperationTheatre {
    id: string;
    name: string;
    location?: string;
    status: 'active' | 'inactive' | 'maintenance';
    notes?: string;
}

export interface Patient {
    id: string;
    uhid: string;
    journeyId?: string;
    name: string;
    age: number;
    gender: 'M' | 'F';
    phone: string;
    email?: string;
    bloodGroup: string;
    ward: string;
    bed: string;
    admitDate: string;
    dischargeDate?: string;
    doctorStaffId?: string;
    doctorStaffIds?: string[];
    doctor: string;
    diagnosis: string;
    status: 'admitted' | 'discharged' | 'ot' | 'critical' | 'outpatient';
    vitals: { bp: string; pulse: string; temp: string; spo2: string };
    emergencyContactName?: string;
    emergencyContactPhone?: string;

    address?: string;
    medicalHistory?: string;
    allergies?: string;
    uploadedDocuments?: PatientUploadedDocument[];
    regDate?: string;
    regTime?: string;
}

export interface PatientUploadedDocument {
    id: string;
    name: string;
    category: 'lab-report' | 'radiology' | 'prescription' | 'discharge-summary' | 'invoice' | 'other';
    sizeLabel: string;
    mimeType?: string;
    fileDataUrl?: string;
    fileUrl?: string;
    uploadedOn: string;
    notes?: string;
}

export interface Drug {
    id: string;
    name: string;
    generic: string;
    category: string;
    hsnSac?: string;
    tags?: string[];
    gstRate?: number;
    cgstRate?: number;
    sgstRate?: number;
    stock: number;
    unit: string;
    reorderLevel: number;
    price: number; // M.R.P / Selling Price (Going Rate)
    incomingPrice?: number; // Cost Price / Wholesale Price (Coming Rate)
    expiry: string;
    supplier: string;
    batchNo: string;
}

export interface Appointment {
    id: string;
    patientId?: string;
    uhid: string;
    date: string;
    time: string;
    patient: string;
    doctorStaffId?: string;
    doctor: string;
    type: string;
    patientPhone?: string;
    patientEmail?: string;
    patientAge?: number;
    patientGender?: string;
    notes?: string;
    status: 'scheduled' | 'confirmed' | 'checked-in' | 'waiting' | 'in-progress' | 'completed' | 'cancelled' | 'no-show' | 'rescheduled';
    journeyId?: string;
    assignedNurseId?: string;
    statusReason?: string;
    statusUpdatedAt?: string;
    previousDate?: string;
    previousTime?: string;
}

export interface LabResult {
    id: string;
    patientUhid: string;
    testName: string;
    category: string;
    date: string;
    result: string;
    normalRange: string;
    status: 'Final' | 'Pending' | 'Abnormal';
}

export interface LabOrder {
    id: string;
    patientId?: string;
    patientUhid: string;
    doctorStaffId?: string;
    doctorId: string;
    appointmentId?: string;
    journeyId?: string;
    testName: string;
    category: string;
    date: string;
    orderedAt: string;
    urgency: 'routine' | 'urgent' | 'stat';
    status: 'ordered' | 'sample-collected' | 'processing' | 'completed' | 'delivered';
    price: number;
    billingStatus: 'pending' | 'billed' | 'waived';
    result?: string;
    resultDetails?: string;
    resultStructuredData?: string;
    resultStructuredEnteredAt?: string;
    resultStructuredEnteredBy?: string;
    orderNo?: string;
    accessionNo?: string;
    sampleCollectedBy?: string;
    sampleCollectedAt?: string;
    processingStartedAt?: string;
    resultVerifiedBy?: string;
    resultVerifiedAt?: string;
    deliveredBy?: string;
    deliveredAt?: string;
    specimenStatus?: 'ok' | 'rejected' | 'recollection-requested';
    specimenRejectionReason?: string;
    recollectionRequestedAt?: string;
    recollectionRequestedBy?: string;
    criticalResult?: boolean;
    criticalAlertStatus?: 'pending' | 'flagged' | 'acknowledged';
    criticalAlertNote?: string;
    criticalAlertBy?: string;
    criticalAlertAt?: string;
    resultEnteredAt?: string;
    provisionalDiagnosis?: string;
    clinicalNotes?: string;
    collectionStatus?: 'pending' | 'ipd' | 'home';
    expectedCollection?: string;
    fasting?: boolean;
    acceptedAt?: string;
    acceptedBy?: string;
    technicianNote?: string;
    sharedWithDoctor?: boolean;
    templateId?: string;
    templateName?: string;
    templateVersion?: number;
    templateSnapshot?: string;
    resultSharedAt?: string;
    resultSharedBy?: string;
    resultSharedStatus?: 'pending' | 'sent' | 'failed';
    resultSharedChannels?: Array<'doctor-dashboard' | 'sms' | 'email' | 'whatsapp' | 'lis'>;
    resultShareLog?: Array<{
        id: string;
        at: string;
        by: string;
        channels: Array<'doctor-dashboard' | 'sms' | 'email' | 'whatsapp' | 'lis'>;
        status: 'sent' | 'failed';
        note?: string;
    }>;
}

export interface PharmacyOrder {
    id: string;
    patientId?: string;
    patientUhid: string;
    doctorStaffId?: string;
    doctorId: string;
    appointmentId?: string;
    journeyId?: string;
    date: string;
    items: PrescriptionItem[];
    status: 'pending' | 'dispensed' | 'cancelled' | 'returned';
    billingStatus: 'unbilled' | 'billed';
    totalAmount: number;
}

export interface PharmacyReturn {
    id: string;
    originalOrderId: string;
    patientUhid: string;
    doctorId: string;
    date: string;
    items: PrescriptionItem[];
    reason: string;
    status: 'pending-approval' | 'approved' | 'completed' | 'rejected';
    returnMode: 'restock' | 'discard';
    createdBy: string;
    approvedBy?: string;
    totalCredit: number;
}

export interface PurchaseOrder {
    id: string;
    drugId: string;
    drugName: string;
    supplier: string;
    batchNo: string;
    quantity: number;
    costPrice: number;
    mrp: number;
    date: string;
    status: 'Received' | 'Pending';
    receivedBy: string;
    totalCost: number;
}

export interface Consultation {
    id: string;
    appointmentId: string;
    patientUhid: string;
    doctorId: string;
    journeyId?: string;
    date: string;
    chiefComplaint: string;
    vitals: {
        bp: string;
        pulse: string;
        temp: string;
        spo2: string;
    };
    soap: {
        subjective: string;
        objective: string;
        assessment: string;
        plan: string;
    };
    diagnosisCodes: string[];
    prescriptions: PrescriptionItem[];
    labOrderIds?: string[];
}

export interface InvoiceItem {
    id: string;
    description: string;
    amount: number;
    qty?: number;
    rate?: number;
    hsnSac?: string;
    expiryDate?: string;
    gstRate?: number;
    cgstRate?: number;
    sgstRate?: number;
    taxAmount?: number;
    cgstAmount?: number;
    sgstAmount?: number;
    sourceId?: string;
    sourceType: 'lab' | 'pharmacy' | 'room' | 'consultation' | 'surgery' | 'other';
}

export interface Invoice {
    id: string;
    patientUhid: string;
    journeyId?: string;
    date: string;
    items: InvoiceItem[];
    subtotal: number;
    tax: number;
    discount: number;
    total: number;
    status: 'draft' | 'pending' | 'settled';
    isLocked?: boolean;
    paymentMethod?: string;
    billedBy: string;
    gstRate?: number;
    recipientGstin?: string;
    recipientAddress?: string;
    deliveryAddress?: string;
    placeOfSupply?: string;
    reverseCharge?: boolean;
}

export interface LedgerTransaction {
    id: string;
    patientUhid: string;
    date: string;
    amount: number;
    type: 'payment' | 'refund' | 'deposit';
    paymentMethod: string;
    receiptId: string;
    notes?: string;
}

export interface InsuranceClaim {
    id: string;
    patientUhid: string;
    patientName: string;
    insurer: string;
    policyNumber: string;
    claimAmount: number;
    approvedAmount: number;
    paidAmount: number;
    status: 'submitted' | 'under-review' | 'approved' | 'partial' | 'rejected' | 'paid';
    serviceType: 'IPD' | 'OPD' | 'Pharmacy' | 'Labs';
    invoiceId?: string;
    linkedInvoiceIds?: string[];
    submittedOn: string;
    lastUpdatedOn: string;
    notes?: string;
}

export interface Surgery {
    id: string;
    patientId?: string;
    patientUhid: string;
    patientName?: string;
    procedure: string;
    surgeonStaffId?: string;
    surgeon: string;
    appointmentId?: string;
    journeyId?: string;
    anesthetist?: string;
    ot?: string;
    date: string;
    startTime: string;
    endTime: string;
    notes: string;
    status: 'Scheduled' | 'Pre-Op' | 'In-Progress' | 'Post-Op' | 'Completed' | 'Cancelled';
    type?: 'elective' | 'emergency';
    estimatedCost?: number;
    ward?: string;
    bed?: string;
}

export interface HospitalTask {
    id: string;
    staffId: string;
    assignedBy?: string; 
    createdAt?: string;  
    title: string;
    description: string;
    date: string;
    startTime: string;
    endTime: string;
    type: 'Task' | 'Reminder' | 'Meeting' | 'Event' | 'Message' | 'Clinical' | 'Administrative';
    status: 'Pending' | 'Completed' | 'In-Progress';
    priority: 'Low' | 'Medium' | 'High';
    visibility?: 'Global' | 'Department' | 'Individual' | 'Live Activity';
    department?: string;
    image?: string;
    audio?: string;
    audioDurationSec?: number;
    isDocument?: boolean;
    actionType?: string; // e.g., 'Verification', 'Review', 'Execution'
}

export interface Asset {
    id: string;
    name: string;
    category: 'Equipment' | 'Vehicle' | 'Furniture' | 'IT' | 'Other';
    model: string;
    serialNumber: string;
    purchaseDate: string;
    purchaseCost: number;
    status: 'Available' | 'In Use' | 'Maintenance' | 'Decommissioned';
    location: string;
    department: string;
    vendor?: string;
    tags?: string[];
    lastMaintenanceDate?: string;
    nextMaintenanceDate?: string;
    notes?: string;
}

export interface AuditLog {
    id: string;
    timestamp: string;
    userId: string;
    userName: string;
    action: string;
    module: string;
    details: string;
    severity: 'info' | 'warning' | 'critical';
}

export interface UnbilledCharge {
    id: string;
    patientId?: string;
    patientUhid: string;
    doctorId?: string;
    appointmentId?: string;
    journeyId?: string;
    department?: string;
    date: string;
    description: string;
    amount: number;
    sourceType: 'pharmacy' | 'lab' | 'consultation' | 'room' | 'surgery' | 'other';
    sourceId: string;
    status: 'pending' | 'settled' | 'transferred';
}

export type PermissionLevel = 'none' | 'view' | 'order' | 'edit' | 'full';

export type BusinessVertical = 'healthcare' | 'inventory' | 'hospitality';
export type HealthcareProduct = 'hospital' | 'pharmacy' | 'labs-diagnostics';

export interface WorkspaceSubscription {
    plan: 'explore' | 'pro';
    status: 'inactive' | 'pending' | 'active';
    businessLine: BusinessVertical;
    healthcareProducts: HealthcareProduct[];
    seatCount: number;
    bedCount: number;
    promoCode?: string;
    paymentLink?: string;
    createdAt: string;
    activatedAt?: string;
}

export interface ModulePermissions {
    dashboard: PermissionLevel;
    patients: PermissionLevel;
    appointments: PermissionLevel;
    billing: PermissionLevel;
    gstBilling?: PermissionLevel;
    pharmacy: PermissionLevel;
    services: PermissionLevel;
    labs: PermissionLevel;
    beds: PermissionLevel;
    surgeries: PermissionLevel;
    hr: PermissionLevel;
    settings: PermissionLevel;
    reports: PermissionLevel;
}

export interface AdminUser {
    id: string;
    name: string;
    username?: string;
    email: string;
    password?: string;
    staffId?: string; // Linked to Staff Member
    role: 'App Super Admin' | 'Super Admin' | 'Admin' | 'Consultancy' | 'Nursing' | 'Pharmacy' | 'Lab' | 'Clinical' | 'Maintenance' | 'Human Resources' | 'Chief Medical Officer' | 'IT Manager' | 'HR Manager' | 'Senior Consultant' | 'Doctor' | 'Senior Doctor' | 'Junior Doctor' | 'Head Nurse' | 'Nurse' | 'Pharmacist' | 'Lab Technician' | 'Receptionist' | 'Ward In-charge' | 'Front Desk' | 'Biomedical Engineer';
    status: 'active' | 'inactive' | 'archived';
    joinDate: string;
    avatar?: string;
    department?: string;
    onboardingState?: 'draft' | 'invited' | 'active';
    invitedAt?: string;
    passwordSetRequired?: boolean;
    moduleRights?: Partial<ModulePermissions>; // Super Admin custom overrides
    isPlatformAdmin?: boolean;
    tenantId?: string;
    tenantName?: string;
    tenantCode?: string;
    tenantStatus?: 'active' | 'suspended' | 'deleted';
}

export interface AccessRequest {
    id: string;
    requestedByUserId: string;
    requestedByName: string;
    targetUserId: string;
    targetUserName: string;
    requestedRole: AdminUser['role'];
    module: keyof ModulePermissions;
    requestedLevel: PermissionLevel;
    reason: string;
    status: 'pending' | 'approved' | 'rejected';
    requestedAt: string;
    reviewedByUserId?: string;
    reviewedByName?: string;
    reviewedAt?: string;
    reviewComment?: string;
}

export interface UserInvite {
    id: string;
    name: string;
    email: string;
    role: AdminUser['role'];
    department?: string;
    status: 'pending' | 'accepted' | 'expired' | 'cancelled';
    invitedAt: string;
    expiresAt: string;
    invitedByUserId: string;
    invitedByName: string;
    acceptedByUserId?: string;
    acceptedAt?: string;
}

export interface HospitalConfig {
    name: string;
    hospitalCode: string;
    subtitle: string;
    address: string;
    phone: string;
    email: string;
    gstin: string;
    logo: string | null;
    primaryColor: string;
    accentColor: string;
    gradientStartColor: string;
    gradientEndColor: string;
    gradientUseSecondColor: boolean;
    gradientSyncWithBrand: boolean;
    disableGradients?: boolean;
    sidebarDesign?: 'gradient-bleed' | 'solid';
    disableShadows?: boolean;
    contact: string;
    posCgstRate?: number;
    posSgstRate?: number;
    posGstRate?: number;
    serviceLabels?: HospitalServiceLabels;
    securityPolicy?: {
        sessionTimeoutMinutes: number;
        passwordMinLength: number;
        lockoutAttempts: number;
        forceSingleSession: boolean;
        maxActiveSessions: number;
        ipAllowlistEnabled: boolean;
        ipAllowlist?: string[];
    };
    integrationConfig?: {
        smsEnabled: boolean;
        emailEnabled: boolean;
        whatsappEnabled: boolean;
        labLisEnabled: boolean;
        lisEndpoint: string;
        paymentGateway: 'none' | 'razorpay' | 'stripe';
        webhookUrl: string;
    };
    workflowRules?: {
        autoAssignDoctor: boolean;
        autoAssignNurse: boolean;
        triageSlaMinutes: number;
        surgeryEscalationMinutes: number;
        billingEscalationMinutes: number;
    };
    notificationTemplates?: {
        appointmentReminder: string;
        labReady: string;
        surgeryUpdate: string;
        paymentReceipt: string;
    };
    complianceSettings?: {
        consentRequiredAtCheckin: boolean;
        phiMaskingEnabled: boolean;
        auditRetentionDays: number;
        allowDataExport: boolean;
    };
    backupPolicy?: {
        autoBackupEnabled: boolean;
        frequency: 'daily' | 'weekly' | 'monthly';
        retentionDays: number;
        lastBackupAt?: string;
    };
}

const DEFAULT_HOSPITAL_NAME = 'Healthcare Facility';
const DEFAULT_HOSPITAL_CODE = 'SR';
const DEFAULT_HOSPITAL_SUBTITLE = 'Hospital Workspace';
const LEGACY_HOSPITAL_NAME_DEFAULTS = new Set(['Healthcare Facility', 'Shishuraksha Hospital', 'Shishu Raksha']);
const LEGACY_HOSPITAL_CODE_DEFAULTS = new Set(['', 'HITAS', 'SR']);
const LEGACY_HOSPITAL_SUBTITLE_DEFAULTS = new Set(['', 'Hospital Workspace', 'Pediatric & Women Care']);

const normalizeBrandValue = (value: unknown) => String(value || '').trim();

const isLegacyHospitalDefault = (value: string, defaults: Set<string>) => defaults.has(normalizeBrandValue(value));

const hospitalConfigDefaults: HospitalConfig = {
    name: DEFAULT_HOSPITAL_NAME,
    hospitalCode: DEFAULT_HOSPITAL_CODE,
    subtitle: DEFAULT_HOSPITAL_SUBTITLE,
    address: '',
    phone: '',
    email: '',
    gstin: '',
    logo: null,
    primaryColor: '#10B981',
    accentColor: '#E91E6D',
    gradientStartColor: '#10B981',
    gradientEndColor: '#3B82F6',
    gradientUseSecondColor: true,
    gradientSyncWithBrand: false,
    disableGradients: false,
    sidebarDesign: 'gradient-bleed',
    disableShadows: true,
    contact: '',
    serviceLabels: DEFAULT_SERVICE_LABELS
};

export function resolveHospitalConfig(
    config?: Partial<HospitalConfig> | null,
    currentUser?: Partial<AdminUser> | null,
): HospitalConfig {
    const sourceConfig = config && typeof config === 'object' ? config : {};
    const tenantName = normalizeBrandValue(currentUser?.tenantName);
    const tenantCode = normalizeBrandValue(currentUser?.tenantCode).toUpperCase();
    const currentName = normalizeBrandValue(sourceConfig.name);
    const currentCode = normalizeBrandValue(sourceConfig.hospitalCode).toUpperCase();
    const currentSubtitle = normalizeBrandValue(sourceConfig.subtitle);

    const shouldUseTenantName = Boolean(tenantName) && (!currentName || isLegacyHospitalDefault(currentName, LEGACY_HOSPITAL_NAME_DEFAULTS));
    const shouldUseTenantCode = Boolean(tenantCode) && (!currentCode || isLegacyHospitalDefault(currentCode, LEGACY_HOSPITAL_CODE_DEFAULTS));
    const resolvedName = shouldUseTenantName ? tenantName : (currentName || DEFAULT_HOSPITAL_NAME);
    const resolvedCode = shouldUseTenantCode ? tenantCode : (currentCode || DEFAULT_HOSPITAL_CODE);
    const hasTenantContext = Boolean(tenantName || tenantCode);
    const resolvedSubtitle = hasTenantContext && isLegacyHospitalDefault(currentSubtitle, LEGACY_HOSPITAL_SUBTITLE_DEFAULTS)
        ? `Code ${resolvedCode}`
        : (currentSubtitle || DEFAULT_HOSPITAL_SUBTITLE);

    return {
        ...hospitalConfigDefaults,
        ...sourceConfig,
        name: resolvedName,
        hospitalCode: resolvedCode,
        subtitle: resolvedSubtitle,
        serviceLabels: resolveServiceLabels(sourceConfig),
    };
}

export function buildHospitalBackupFileName(
    config?: Partial<HospitalConfig> | null,
    currentUser?: Partial<AdminUser> | null,
    date = new Date(),
) {
    const resolvedConfig = resolveHospitalConfig(config, currentUser);
    const codeToken = normalizeBrandValue(resolvedConfig.hospitalCode);
    const nameToken = normalizeBrandValue(resolvedConfig.name).toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
    const token = (codeToken || nameToken || 'hospital').toLowerCase();
    return `${token}_backup_${date.toISOString().slice(0, 10)}.json`;
}

export interface TariffItem {
    id: string;
    name: string;
    category: 'lab' | 'surgery' | 'room' | 'consultation' | 'other';
    type: 'fixed' | 'variable';
    billingLink?: 'lab' | 'pharmacy' | 'consultation' | 'room' | 'surgery' | 'other';
    serviceScope?: 'IPD' | 'OPD' | 'Emergency' | 'All';
    chargeUnit?: 'per_service' | 'per_day' | 'per_hour' | 'per_km' | 'package';
    resourceScope?: 'global' | 'department' | 'ward' | 'bed';
    linkedWardId?: string;
    linkedWardName?: string;
    linkedBedId?: string;
    linkedBedNumber?: string;
    basePrice: number;
    taxPercent: number;
    status: 'active' | 'inactive';
    department?: string;
    code?: string;
    loincCode?: string;
    snomedCode?: string;
    sampleType?: string;
    tatHours?: number;
    fastingRequired?: boolean;
    reportingUnit?: string;
    referenceRange?: string;
    referenceRanges?: Array<{ gender: 'All' | 'Male' | 'Female' | 'Pediatric' | 'Neonate'; minAge?: number; maxAge?: number; range?: string }>;
    linkedTemplateId?: string;
    linkedTemplateName?: string;
    linkedTemplateVersion?: number;
    priceCash?: number;
    packagePrice?: number;
    discountPercent?: number;
    markupPercent?: number;
    taxSlab?: '0' | '5' | '12' | '18' | '28';
    cgstRate?: number;
    sgstRate?: number;
    genderScope?: 'All' | 'Male' | 'Female' | 'Pediatric' | 'Neonate';
    ageMinYears?: number;
    ageMaxYears?: number;
    minHeightCm?: number;
    maxHeightCm?: number;
    minWeightKg?: number;
    maxWeightKg?: number;
    notes?: string;
}

export interface Department {
    id: string;
    name: string;
    type: 'Clinical' | 'Administrative' | 'Support';
    headId?: string; // Linked to Staff Record
    floor?: string;
    phoneExt?: string;
    status: 'Active' | 'Inactive';
    color?: string;
}

const APP_SUPER_ADMIN_PERMISSIONS: ModulePermissions = { dashboard: 'none', patients: 'none', appointments: 'none', billing: 'none', gstBilling: 'none', pharmacy: 'none', services: 'none', labs: 'none', beds: 'none', surgeries: 'none', hr: 'none', settings: 'full', reports: 'full' };
const FULL_ACCESS_PERMISSIONS: ModulePermissions = { dashboard: 'full', patients: 'full', appointments: 'full', billing: 'full', gstBilling: 'full', pharmacy: 'full', services: 'full', labs: 'full', beds: 'full', surgeries: 'full', hr: 'full', settings: 'full', reports: 'full' };
const CONSULTANCY_PERMISSIONS: ModulePermissions = { dashboard: 'none', patients: 'edit', appointments: 'edit', billing: 'none', gstBilling: 'none', pharmacy: 'order', services: 'order', labs: 'order', beds: 'view', surgeries: 'order', hr: 'none', settings: 'none', reports: 'view' };
const NURSING_PERMISSIONS: ModulePermissions = { dashboard: 'none', patients: 'edit', appointments: 'view', billing: 'none', gstBilling: 'none', pharmacy: 'view', services: 'view', labs: 'view', beds: 'edit', surgeries: 'view', hr: 'none', settings: 'none', reports: 'none' };
const PHARMACY_PERMISSIONS: ModulePermissions = { dashboard: 'none', patients: 'view', appointments: 'none', billing: 'none', gstBilling: 'none', pharmacy: 'full', services: 'none', labs: 'none', beds: 'none', surgeries: 'none', hr: 'none', settings: 'none', reports: 'none' };
const LAB_PERMISSIONS: ModulePermissions = { dashboard: 'none', patients: 'view', appointments: 'none', billing: 'none', gstBilling: 'none', pharmacy: 'none', services: 'full', labs: 'full', beds: 'none', surgeries: 'none', hr: 'none', settings: 'none', reports: 'none' };
const FRONT_DESK_PERMISSIONS: ModulePermissions = { dashboard: 'none', patients: 'edit', appointments: 'edit', billing: 'edit', gstBilling: 'edit', pharmacy: 'none', services: 'view', labs: 'view', beds: 'view', surgeries: 'none', hr: 'none', settings: 'none', reports: 'none' };
const HR_PERMISSIONS: ModulePermissions = { dashboard: 'view', patients: 'none', appointments: 'none', billing: 'none', gstBilling: 'none', pharmacy: 'none', services: 'none', labs: 'none', beds: 'none', surgeries: 'none', hr: 'full', settings: 'view', reports: 'view' };
const MAINTENANCE_PERMISSIONS: ModulePermissions = { dashboard: 'view', patients: 'none', appointments: 'none', billing: 'none', gstBilling: 'none', pharmacy: 'none', services: 'view', labs: 'view', beds: 'edit', surgeries: 'none', hr: 'none', settings: 'none', reports: 'view' };

export const CORE_PERMISSION_ROLES: AdminUser['role'][] = [
    'Super Admin',
    'Admin',
    'Consultancy',
    'Doctor',
    'Nursing',
    'Pharmacy',
    'Lab',
    'Front Desk',
    'Human Resources',
    'Maintenance',
];

export const ROLE_PERMISSION_PROFILE: Partial<Record<AdminUser['role'], AdminUser['role']>> = {
    'Chief Medical Officer': 'Consultancy',
    'Senior Consultant': 'Consultancy',
    'Doctor': 'Consultancy',
    'Senior Doctor': 'Consultancy',
    'Junior Doctor': 'Consultancy',
    'Clinical': 'Consultancy',
    'Head Nurse': 'Nursing',
    'Nurse': 'Nursing',
    'Ward In-charge': 'Nursing',
    'Pharmacist': 'Pharmacy',
    'Lab Technician': 'Lab',
    'Receptionist': 'Front Desk',
    'HR Manager': 'Human Resources',
    'Biomedical Engineer': 'Maintenance',
};

export const resolvePermissionProfile = (role?: AdminUser['role'] | string): AdminUser['role'] => {
    const normalized = String(role || 'Front Desk') as AdminUser['role'];
    return ROLE_PERMISSION_PROFILE[normalized] || normalized;
};

export const DEFAULT_ROLE_PERMISSIONS: Record<AdminUser['role'], ModulePermissions> = {
    'App Super Admin': APP_SUPER_ADMIN_PERMISSIONS,
    'Super Admin': FULL_ACCESS_PERMISSIONS,
    'Admin': FULL_ACCESS_PERMISSIONS,
    'Consultancy': CONSULTANCY_PERMISSIONS,
    'Nursing': NURSING_PERMISSIONS,
    'Pharmacy': PHARMACY_PERMISSIONS,
    'Lab': LAB_PERMISSIONS,
    'Front Desk': FRONT_DESK_PERMISSIONS,
    'Human Resources': HR_PERMISSIONS,
    'Maintenance': MAINTENANCE_PERMISSIONS,
    'Chief Medical Officer': CONSULTANCY_PERMISSIONS,
    'IT Manager': FULL_ACCESS_PERMISSIONS,
    'HR Manager': HR_PERMISSIONS,
    'Senior Consultant': CONSULTANCY_PERMISSIONS,
    'Doctor': CONSULTANCY_PERMISSIONS,
    'Senior Doctor': CONSULTANCY_PERMISSIONS,
    'Junior Doctor': CONSULTANCY_PERMISSIONS,
    'Head Nurse': NURSING_PERMISSIONS,
    'Nurse': NURSING_PERMISSIONS,
    'Pharmacist': PHARMACY_PERMISSIONS,
    'Lab Technician': LAB_PERMISSIONS,
    'Receptionist': FRONT_DESK_PERMISSIONS,
    'Ward In-charge': NURSING_PERMISSIONS,
    'Biomedical Engineer': MAINTENANCE_PERMISSIONS,
    'Clinical': CONSULTANCY_PERMISSIONS,
};

export interface AppState {
    currentUser: AdminUser | null;
    subscription: WorkspaceSubscription;
    staff: StaffMember[];
    wards: Ward[];
    operationTheatres: OperationTheatre[];
    patients: Patient[];
    drugs: Drug[];
    appointments: Appointment[];
    admins: AdminUser[];
    accessRequests: AccessRequest[];
    userInvites: UserInvite[];
    departments: Department[];
    hospitalConfig: HospitalConfig;
    leaveRequests: LeaveRequest[];
    labResults: LabResult[];
    labOrders: LabOrder[];
    pharmacyOrders: PharmacyOrder[];
    pharmacyReturns: PharmacyReturn[];
    purchaseOrders: PurchaseOrder[];
    consultations: Consultation[];
    invoices: Invoice[];
    surgeries: Surgery[];
    unbilledCharges: UnbilledCharge[];
    ledgerTransactions: LedgerTransaction[];
    hospitalAssets: Asset[];
    tasks: HospitalTask[];
    globalPermissions: Record<AdminUser['role'], ModulePermissions>;
    auditLogs: AuditLog[];
    attendance: AttendanceRecord[];
    staffDocuments: Record<string, StaffDocument[]>;
    salaryStructures: Record<string, SalaryStructure>;
    systemAlerts: any[];
    performanceTrendData: any[];
    tariffMaster: TariffItem[];
    surgeryTemplates: SurgeryTemplate[];
    surgeryTemplateMeta: {
        favorites: string[];
        recent: string[];
    };
    labTemplates: LabTemplate[];
    labTemplateMeta: LabTemplateMeta;
}

// ─── Actions ─────────────────────────────────────────────
type Action =
    | { type: 'ADD_STAFF'; payload: StaffMember }
    | { type: 'UPDATE_STAFF'; payload: StaffMember }
    | { type: 'DELETE_STAFF'; payload: string }
    | { type: 'ADD_STAFF_DOCUMENT'; payload: StaffDocument }
    | { type: 'DELETE_STAFF_DOCUMENT'; payload: { staffId: string; documentId: string } }
    | { type: 'ADD_WARD'; payload: Ward }
    | { type: 'DELETE_WARD'; payload: string }
    | { type: 'ADD_OPERATION_THEATRE'; payload: OperationTheatre }
    | { type: 'UPDATE_OPERATION_THEATRE'; payload: OperationTheatre }
    | { type: 'DELETE_OPERATION_THEATRE'; payload: string }
    | { type: 'ADD_BED'; payload: { wardId: string; bed: Bed } }
    | { type: 'UPDATE_BED'; payload: { wardId: string; bed: Bed; patientUhid?: string } }
    | { type: 'TRANSFER_BED'; payload: { fromWardId: string; fromBedId: string; toWardId: string; toBedId: string; patientUhid: string } }
    | { type: 'CLEAR_EXPIRED_BED_RESERVATIONS' }
    | { type: 'DELETE_BED'; payload: { wardId: string; bedId: string } }
    | { type: 'ADD_PATIENT'; payload: Patient }
    | { type: 'UPDATE_PATIENT'; payload: Patient }
    | { type: 'DELETE_PATIENT'; payload: string }
    | { type: 'ADD_TARIFF_ITEM'; payload: TariffItem }
    | { type: 'UPDATE_TARIFF_ITEM'; payload: TariffItem }
    | { type: 'DELETE_TARIFF_ITEM'; payload: string }
    | { type: 'ADD_DRUG'; payload: Drug }
    | { type: 'UPDATE_DRUG'; payload: Drug }
    | { type: 'DELETE_DRUG'; payload: string }
    | { type: 'ADD_APPOINTMENT'; payload: Appointment }
    | { type: 'UPDATE_APPOINTMENT'; payload: Appointment }
    | { type: 'DELETE_APPOINTMENT'; payload: string }
    | { type: 'RESTORE_STAFF'; payload: string }
    | { type: 'ADD_ADMIN'; payload: AdminUser }
    | { type: 'UPDATE_ADMIN'; payload: AdminUser }
    | { type: 'DELETE_ADMIN'; payload: string }
    | { type: 'RESTORE_ADMIN'; payload: string }
    | { type: 'ADD_ACCESS_REQUEST'; payload: AccessRequest }
    | { type: 'UPDATE_ACCESS_REQUEST'; payload: AccessRequest }
    | { type: 'ADD_USER_INVITE'; payload: UserInvite }
    | { type: 'UPDATE_USER_INVITE'; payload: UserInvite }
    | { type: 'ADD_DEPARTMENT'; payload: Department }
    | { type: 'UPDATE_DEPARTMENT'; payload: Department }
    | { type: 'DELETE_DEPARTMENT'; payload: string }
    | { type: 'UPDATE_HOSPITAL_CONFIG'; payload: HospitalConfig }
    | { type: 'UPDATE_SUBSCRIPTION'; payload: WorkspaceSubscription }
    | { type: 'LOGIN_USER'; payload: AdminUser }
    | { type: 'LOGOUT_USER' }
    | { type: 'LOAD_STATE'; payload: AppState; clearCurrentUserOnNull?: boolean }
    | { type: 'ADD_LEAVE_REQUEST'; payload: LeaveRequest }
    | { type: 'UPDATE_LEAVE_REQUEST'; payload: LeaveRequest }
    | { type: 'UPDATE_LEAVE_STATUS'; payload: { id: string; status: LeaveRequest['status'] } }
    | { type: 'UPDATE_SALARY_STRUCTURE'; payload: { staffId: string; structure: SalaryStructure } }
    | { type: 'ADD_LAB_RESULT'; payload: LabResult }
    | { type: 'ADD_LAB_ORDER'; payload: LabOrder }
    | { type: 'UPDATE_LAB_ORDER'; payload: LabOrder }
    | { type: 'DELETE_LAB_ORDER'; payload: string }
    | { type: 'ADD_PHARMACY_ORDER'; payload: PharmacyOrder }
    | { type: 'UPDATE_PHARMACY_ORDER'; payload: PharmacyOrder }
    | { type: 'ADD_PHARMACY_RETURN'; payload: PharmacyReturn }
    | { type: 'UPDATE_PHARMACY_RETURN'; payload: PharmacyReturn }
    | { type: 'ADD_PURCHASE_ORDER'; payload: PurchaseOrder }
    | { type: 'UPDATE_PURCHASE_ORDER'; payload: PurchaseOrder }
    | { type: 'ADD_CONSULTATION'; payload: Consultation }
    | { type: 'ADD_INVOICE'; payload: Invoice }
    | { type: 'UPDATE_INVOICE'; payload: Invoice }
    | { type: 'DELETE_INVOICE'; payload: string }
    | { type: 'ADD_SURGERY'; payload: Surgery }
    | { type: 'UPDATE_SURGERY'; payload: Surgery }
    | { type: 'ADD_ASSET'; payload: Asset }
    | { type: 'UPDATE_ASSET'; payload: Asset }
    | { type: 'DELETE_ASSET'; payload: string }
    | { type: 'ADD_UNBILLED_CHARGE'; payload: UnbilledCharge }
    | { type: 'UPDATE_UNBILLED_CHARGE'; payload: { id: string; status: UnbilledCharge['status'] } }
    | { type: 'SETTLE_UNBILLED_CHARGES'; payload: string[] }
    | { type: 'REMOVE_UNBILLED_CHARGE'; payload: { id?: string; sourceId?: string } }
    | { type: 'ADD_LEDGER_TRANSACTION'; payload: LedgerTransaction }
    | { type: 'ADD_TASK'; payload: HospitalTask }
    | { type: 'UPDATE_TASK'; payload: HospitalTask }
    | { type: 'DELETE_TASK'; payload: string }
    | { type: 'UPDATE_GLOBAL_PERMISSIONS'; payload: { role: AdminUser['role']; permissions: ModulePermissions } }
    | { type: 'MARK_ATTENDANCE'; payload: AttendanceRecord }
    | { type: 'ADD_AUDIT_LOG'; payload: AuditLog }
    | { type: 'ADD_SURGERY_TEMPLATE'; payload: SurgeryTemplate }
    | { type: 'UPDATE_SURGERY_TEMPLATE'; payload: SurgeryTemplate }
    | { type: 'DELETE_SURGERY_TEMPLATE'; payload: { id: string } }
    | { type: 'TOGGLE_SURGERY_TEMPLATE_FAVORITE'; payload: { templateId: string } }
    | { type: 'ADD_SURGERY_TEMPLATE_RECENT'; payload: { templateId: string } }
    | { type: 'REMOVE_SURGERY_TEMPLATE_META'; payload: { templateId: string } }
    | { type: 'ADD_LAB_TEMPLATE'; payload: LabTemplate }
    | { type: 'UPDATE_LAB_TEMPLATE'; payload: LabTemplate }
    | { type: 'DELETE_LAB_TEMPLATE'; payload: { id: string } }
    | { type: 'TOGGLE_LAB_TEMPLATE_FAVORITE'; payload: { templateId: string } }
    | { type: 'ADD_LAB_TEMPLATE_RECENT'; payload: { templateId: string } }
    | { type: 'REMOVE_LAB_TEMPLATE_META'; payload: { templateId: string } }
    | { type: 'DISCHARGE_PATIENT_WORKFLOW'; payload: { patientUhid: string; dischargeDate?: string } };

// ─── Reducer ─────────────────────────────────────────────
const IP_PATIENT_STATUSES: Patient['status'][] = ['admitted', 'critical', 'ot'];

const normalizeBedStatus = (status: unknown): BedStatus => {
    const value = String(status || '').trim().toLowerCase();
    if (value === 'occupied' || value === 'in use' || value === 'in-use' || value === 'inuse') return 'occupied';
    if (value === 'reserved' || value === 'reserve') return 'reserved';
    if (value === 'maintenance' || value === 'maintainance' || value === 'repair') return 'maintenance';
    return 'available';
};

const syncWardBedsWithPatients = (state: AppState): AppState => {
    const normalizedPatients = state.patients.map(patient => {
        const hasAssignedBed = Boolean(patient.ward && patient.bed);
        if (!hasAssignedBed || patient.status === 'discharged') return patient;
        if (patient.status === 'outpatient') return { ...patient, status: 'admitted' as const };
        return patient;
    });

    const activePatients = normalizedPatients.filter(
        p => IP_PATIENT_STATUSES.includes(p.status) && p.ward && p.bed
    );

    const byWardBed = new Map(activePatients.map(p => [`${p.ward}::${p.bed}`, p] as const));
    const byUhid = new Map(activePatients.map(p => [p.uhid, p] as const));

    const normalizedWards = state.wards.map(ward => {
        const beds = ward.beds.map(bed => {
            const normalizedStatus = normalizeBedStatus(bed.status);
            const mappedPatient =
                byWardBed.get(`${ward.name}::${bed.number}`) ||
                (bed.patientUhid ? byUhid.get(bed.patientUhid) : undefined);

            if (mappedPatient) {
                return {
                    ...bed,
                    status: 'occupied' as const,
                    patientUhid: mappedPatient.uhid,
                    patientName: mappedPatient.name,
                    admitDate: mappedPatient.admitDate || bed.admitDate,
                    doctorName: mappedPatient.doctor || bed.doctorName
                };
            }

            if (normalizedStatus === 'occupied' || normalizedStatus === 'available') {
                return {
                    ...bed,
                    status: 'available' as const,
                    patientUhid: undefined,
                    patientName: undefined,
                    admitDate: undefined,
                    doctorName: undefined
                };
            }

            return {
                ...bed,
                status: normalizedStatus
            };
        });

        return { ...ward, beds };
    });

    return {
        ...state,
        patients: normalizedPatients,
        wards: normalizedWards
    };
};

export function normalizeStateShape(rawState: Partial<AppState>): AppState {
    const currentUser = (rawState.currentUser || null) as AdminUser | null;
    const merged = {
        ...defaultState,
        ...rawState,
        subscription: {
            ...defaultState.subscription,
            ...(rawState.subscription || {}),
        },
        hospitalConfig: resolveHospitalConfig(rawState.hospitalConfig, currentUser),
        surgeryTemplateMeta: {
            ...defaultState.surgeryTemplateMeta,
            ...(rawState.surgeryTemplateMeta || {}),
        },
        labTemplateMeta: {
            ...defaultState.labTemplateMeta,
            ...(rawState.labTemplateMeta || {}),
        },
    } as AppState;

    const normalizedLabTemplates = mergeLabTemplatesWithCatalog(
        Array.isArray(merged.labTemplates) ? merged.labTemplates : defaultState.labTemplates
    );

    const normalizedTariffMaster = syncTariffItemsWithLabTemplates(
        mergeDefaultConsultationTariffs(Array.isArray(merged.tariffMaster) ? merged.tariffMaster : defaultState.tariffMaster),
        normalizedLabTemplates
    );

    const normalized = {
        ...merged,
        admins: Array.isArray(merged.admins) ? merged.admins : defaultState.admins,
        staff: Array.isArray(merged.staff) ? merged.staff : defaultState.staff,
        wards: Array.isArray(merged.wards) ? merged.wards : defaultState.wards,
        operationTheatres: Array.isArray(merged.operationTheatres) ? merged.operationTheatres : defaultState.operationTheatres,
        patients: Array.isArray(merged.patients) ? merged.patients : defaultState.patients,
        drugs: Array.isArray(merged.drugs) ? merged.drugs.map(drug => normalizeDrugRecord(drug as Partial<Drug> & Record<string, unknown>)) : defaultState.drugs,
        appointments: Array.isArray(merged.appointments) ? merged.appointments : defaultState.appointments,
        departments: Array.isArray(merged.departments) ? merged.departments : defaultState.departments,
        accessRequests: Array.isArray(merged.accessRequests) ? merged.accessRequests : defaultState.accessRequests,
        userInvites: Array.isArray(merged.userInvites) ? merged.userInvites : defaultState.userInvites,
        leaveRequests: Array.isArray(merged.leaveRequests) ? merged.leaveRequests : defaultState.leaveRequests,
        labResults: Array.isArray(merged.labResults) ? merged.labResults : defaultState.labResults,
        labOrders: Array.isArray(merged.labOrders) ? merged.labOrders.map(order => normalizeLabOrderRecord(order as Partial<LabOrder> & Record<string, unknown>)) : defaultState.labOrders,
        pharmacyOrders: Array.isArray(merged.pharmacyOrders) ? merged.pharmacyOrders : defaultState.pharmacyOrders,
        pharmacyReturns: Array.isArray(merged.pharmacyReturns) ? merged.pharmacyReturns : defaultState.pharmacyReturns,
        purchaseOrders: Array.isArray(merged.purchaseOrders) ? merged.purchaseOrders : defaultState.purchaseOrders,
        consultations: Array.isArray(merged.consultations) ? merged.consultations : defaultState.consultations,
        invoices: Array.isArray(merged.invoices) ? merged.invoices : defaultState.invoices,
        surgeries: Array.isArray(merged.surgeries) ? merged.surgeries.map(surgery => normalizeSurgeryRecord(surgery as Partial<Surgery> & Record<string, unknown>)) : defaultState.surgeries,
        unbilledCharges: Array.isArray(merged.unbilledCharges) ? merged.unbilledCharges : defaultState.unbilledCharges,
        ledgerTransactions: Array.isArray(merged.ledgerTransactions) ? merged.ledgerTransactions : defaultState.ledgerTransactions,
        hospitalAssets: Array.isArray(merged.hospitalAssets) ? merged.hospitalAssets : defaultState.hospitalAssets,
        tasks: Array.isArray(merged.tasks) ? merged.tasks : defaultState.tasks,
        auditLogs: Array.isArray(merged.auditLogs) ? merged.auditLogs : defaultState.auditLogs,
        attendance: Array.isArray(merged.attendance) ? merged.attendance : defaultState.attendance,
        systemAlerts: Array.isArray(merged.systemAlerts) ? merged.systemAlerts : defaultState.systemAlerts,
        performanceTrendData: Array.isArray(merged.performanceTrendData) ? merged.performanceTrendData : defaultState.performanceTrendData,
        tariffMaster: normalizedTariffMaster,
        surgeryTemplates: Array.isArray(merged.surgeryTemplates) ? merged.surgeryTemplates : defaultState.surgeryTemplates,
        labTemplates: normalizedLabTemplates,
        staffDocuments: merged.staffDocuments && typeof merged.staffDocuments === 'object' ? merged.staffDocuments : defaultState.staffDocuments,
        salaryStructures: merged.salaryStructures && typeof merged.salaryStructures === 'object' ? merged.salaryStructures : defaultState.salaryStructures,
        globalPermissions: merged.globalPermissions && typeof merged.globalPermissions === 'object'
            ? merged.globalPermissions
            : defaultState.globalPermissions,
    };

    normalized.subscription = {
        ...defaultState.subscription,
        ...merged.subscription,
        healthcareProducts: Array.isArray(merged.subscription?.healthcareProducts)
            ? merged.subscription.healthcareProducts
            : defaultState.subscription.healthcareProducts,
    };

    const existingDepartments = Array.isArray(normalized.departments) ? normalized.departments : [];
    const seenDepartmentNames = new Set<string>();
    const dedupedExistingDepartments = existingDepartments.filter((department) => {
        const key = department.name.trim().toLowerCase();
        if (!key || seenDepartmentNames.has(key)) return false;
        seenDepartmentNames.add(key);
        return true;
    });
    return syncWardBedsWithPatients({ ...normalized, departments: dedupedExistingDepartments });
}

function mergeDefaultConsultationTariffs(tariffMaster: TariffItem[] = []) {
    const existingKeys = new Set(
        tariffMaster.map(item => String(item.code || item.id || item.name).trim().toLowerCase()).filter(Boolean)
    );
    const missingDefaults = DEFAULT_CONSULTATION_TARIFFS.filter(item => {
        const key = String(item.code || item.id || item.name).trim().toLowerCase();
        return !existingKeys.has(key);
    });
    return [...tariffMaster, ...missingDefaults];
}

function normalizeDrugRecord(rawDrug: Partial<Drug> & Record<string, unknown>): Drug {
    const normalizedTags = Array.isArray(rawDrug.tags)
        ? rawDrug.tags.map((tag) => String(tag || '').trim()).filter(Boolean)
        : typeof rawDrug.tags === 'string'
            ? String(rawDrug.tags)
                .split(',')
                .map((tag) => tag.trim())
                .filter(Boolean)
            : [];

    return {
        id: String(rawDrug.id || ''),
        name: String(rawDrug.name || '').trim(),
        generic: String(rawDrug.generic || rawDrug.name || '').trim(),
        category: String(rawDrug.category || '').trim(),
        hsnSac: String(rawDrug.hsnSac || rawDrug.hsn_sac || '').trim(),
        tags: normalizedTags,
        gstRate: Number(rawDrug.gstRate ?? rawDrug.gst_rate ?? 5),
        cgstRate: Number(rawDrug.cgstRate ?? rawDrug.cgst_rate ?? (Number(rawDrug.gstRate ?? rawDrug.gst_rate ?? 5) / 2)),
        sgstRate: Number(rawDrug.sgstRate ?? rawDrug.sgst_rate ?? (Number(rawDrug.gstRate ?? rawDrug.gst_rate ?? 5) / 2)),
        stock: Number(rawDrug.stock || 0),
        unit: String(rawDrug.unit || 'units').trim(),
        reorderLevel: Number(rawDrug.reorderLevel || 0),
        price: Number(rawDrug.price ?? rawDrug.mrp ?? 0),
        incomingPrice: Number(rawDrug.incomingPrice ?? 0),
        expiry: String(rawDrug.expiry || rawDrug.expiryDate || '').trim(),
        supplier: String(rawDrug.supplier || '').trim(),
        batchNo: String(rawDrug.batchNo || '').trim(),
    };
}

function normalizeLabOrderRecord(rawLabOrder: Partial<LabOrder> & Record<string, unknown>): LabOrder {
    const rawStatus = String(rawLabOrder.status || 'ordered').trim().toLowerCase();
    const normalizedStatus: LabOrder['status'] =
        rawStatus === 'sample-collected' || rawStatus === 'processing' || rawStatus === 'completed' || rawStatus === 'delivered'
            ? rawStatus
            : 'ordered';

    const rawUrgency = String(rawLabOrder.urgency || 'routine').trim().toLowerCase();
    const normalizedUrgency: LabOrder['urgency'] =
        rawUrgency === 'urgent' || rawUrgency === 'stat' ? rawUrgency : 'routine';

    const rawBillingStatus = String(rawLabOrder.billingStatus || 'pending').trim().toLowerCase();
    const normalizedBillingStatus: LabOrder['billingStatus'] =
        rawBillingStatus === 'billed' || rawBillingStatus === 'waived' ? rawBillingStatus : 'pending';

    return {
        id: String(rawLabOrder.id || ''),
        patientId: rawLabOrder.patientId ? String(rawLabOrder.patientId) : undefined,
        patientUhid: String(rawLabOrder.patientUhid || '').trim().toUpperCase(),
        doctorStaffId: rawLabOrder.doctorStaffId ? String(rawLabOrder.doctorStaffId) : undefined,
        doctorId: String(rawLabOrder.doctorId || rawLabOrder.doctorStaffId || rawLabOrder.doctor || '').trim(),
        appointmentId: rawLabOrder.appointmentId ? String(rawLabOrder.appointmentId) : undefined,
        journeyId: rawLabOrder.journeyId ? String(rawLabOrder.journeyId) : undefined,
        testName: String(rawLabOrder.testName || '').trim(),
        category: String(rawLabOrder.category || 'General').trim() || 'General',
        date: String(rawLabOrder.date || '').trim(),
        orderedAt: String(rawLabOrder.orderedAt || '').trim(),
        urgency: normalizedUrgency,
        status: normalizedStatus,
        price: Number(rawLabOrder.price || 0),
        billingStatus: normalizedBillingStatus,
        result: rawLabOrder.result ? String(rawLabOrder.result) : undefined,
        resultDetails: rawLabOrder.resultDetails ? String(rawLabOrder.resultDetails) : undefined,
        resultStructuredData: rawLabOrder.resultStructuredData ? String(rawLabOrder.resultStructuredData) : undefined,
        resultStructuredEnteredAt: rawLabOrder.resultStructuredEnteredAt ? String(rawLabOrder.resultStructuredEnteredAt) : undefined,
        resultStructuredEnteredBy: rawLabOrder.resultStructuredEnteredBy ? String(rawLabOrder.resultStructuredEnteredBy) : undefined,
        orderNo: rawLabOrder.orderNo ? String(rawLabOrder.orderNo) : undefined,
        accessionNo: rawLabOrder.accessionNo ? String(rawLabOrder.accessionNo) : undefined,
        sampleCollectedBy: rawLabOrder.sampleCollectedBy ? String(rawLabOrder.sampleCollectedBy) : undefined,
        sampleCollectedAt: rawLabOrder.sampleCollectedAt ? String(rawLabOrder.sampleCollectedAt) : undefined,
        processingStartedAt: rawLabOrder.processingStartedAt ? String(rawLabOrder.processingStartedAt) : undefined,
        resultVerifiedBy: rawLabOrder.resultVerifiedBy ? String(rawLabOrder.resultVerifiedBy) : undefined,
        resultVerifiedAt: rawLabOrder.resultVerifiedAt ? String(rawLabOrder.resultVerifiedAt) : undefined,
        deliveredBy: rawLabOrder.deliveredBy ? String(rawLabOrder.deliveredBy) : undefined,
        deliveredAt: rawLabOrder.deliveredAt ? String(rawLabOrder.deliveredAt) : undefined,
        specimenStatus: rawLabOrder.specimenStatus as LabOrder['specimenStatus'],
        specimenRejectionReason: rawLabOrder.specimenRejectionReason ? String(rawLabOrder.specimenRejectionReason) : undefined,
        recollectionRequestedAt: rawLabOrder.recollectionRequestedAt ? String(rawLabOrder.recollectionRequestedAt) : undefined,
        recollectionRequestedBy: rawLabOrder.recollectionRequestedBy ? String(rawLabOrder.recollectionRequestedBy) : undefined,
        criticalResult: Boolean(rawLabOrder.criticalResult),
        criticalAlertStatus: rawLabOrder.criticalAlertStatus as LabOrder['criticalAlertStatus'],
        criticalAlertNote: rawLabOrder.criticalAlertNote ? String(rawLabOrder.criticalAlertNote) : undefined,
        criticalAlertBy: rawLabOrder.criticalAlertBy ? String(rawLabOrder.criticalAlertBy) : undefined,
        criticalAlertAt: rawLabOrder.criticalAlertAt ? String(rawLabOrder.criticalAlertAt) : undefined,
        resultEnteredAt: rawLabOrder.resultEnteredAt ? String(rawLabOrder.resultEnteredAt) : undefined,
        provisionalDiagnosis: rawLabOrder.provisionalDiagnosis ? String(rawLabOrder.provisionalDiagnosis) : undefined,
        clinicalNotes: rawLabOrder.clinicalNotes ? String(rawLabOrder.clinicalNotes) : undefined,
        collectionStatus: rawLabOrder.collectionStatus as LabOrder['collectionStatus'],
        expectedCollection: rawLabOrder.expectedCollection ? String(rawLabOrder.expectedCollection) : undefined,
        fasting: Boolean(rawLabOrder.fasting),
        acceptedAt: rawLabOrder.acceptedAt ? String(rawLabOrder.acceptedAt) : undefined,
        acceptedBy: rawLabOrder.acceptedBy ? String(rawLabOrder.acceptedBy) : undefined,
        technicianNote: rawLabOrder.technicianNote ? String(rawLabOrder.technicianNote) : undefined,
        sharedWithDoctor: Boolean(rawLabOrder.sharedWithDoctor),
        templateId: rawLabOrder.templateId ? String(rawLabOrder.templateId) : undefined,
        templateName: rawLabOrder.templateName ? String(rawLabOrder.templateName) : undefined,
        templateVersion: rawLabOrder.templateVersion ? Number(rawLabOrder.templateVersion) : undefined,
        templateSnapshot: rawLabOrder.templateSnapshot ? String(rawLabOrder.templateSnapshot) : undefined,
        resultSharedAt: rawLabOrder.resultSharedAt ? String(rawLabOrder.resultSharedAt) : undefined,
        resultSharedBy: rawLabOrder.resultSharedBy ? String(rawLabOrder.resultSharedBy) : undefined,
        resultSharedStatus: rawLabOrder.resultSharedStatus as LabOrder['resultSharedStatus'],
        resultSharedChannels: Array.isArray(rawLabOrder.resultSharedChannels) ? rawLabOrder.resultSharedChannels as LabOrder['resultSharedChannels'] : undefined,
        resultShareLog: Array.isArray(rawLabOrder.resultShareLog) ? rawLabOrder.resultShareLog as LabOrder['resultShareLog'] : undefined,
    };
}

function normalizeSurgeryRecord(rawSurgery: Partial<Surgery> & Record<string, unknown>): Surgery {
    const rawStatus = String(rawSurgery.status || 'Scheduled').trim().toLowerCase();
    const normalizedStatus: Surgery['status'] =
        rawStatus === 'completed'
            ? 'Completed'
            : rawStatus === 'post-op'
                ? 'Post-Op'
                : rawStatus === 'in-progress'
                    ? 'In-Progress'
                    : rawStatus === 'pre-op'
                        ? 'Pre-Op'
                        : rawStatus === 'cancelled'
                            ? 'Cancelled'
                            : 'Scheduled';

    return {
        id: String(rawSurgery.id || ''),
        patientId: rawSurgery.patientId ? String(rawSurgery.patientId) : undefined,
        patientUhid: String(rawSurgery.patientUhid || '').trim().toUpperCase(),
        patientName: rawSurgery.patientName ? String(rawSurgery.patientName) : undefined,
        procedure: String(rawSurgery.procedure || '').trim(),
        surgeonStaffId: rawSurgery.surgeonStaffId ? String(rawSurgery.surgeonStaffId) : undefined,
        surgeon: String(rawSurgery.surgeon || '').trim(),
        appointmentId: rawSurgery.appointmentId ? String(rawSurgery.appointmentId) : undefined,
        journeyId: rawSurgery.journeyId ? String(rawSurgery.journeyId) : undefined,
        anesthetist: rawSurgery.anesthetist ? String(rawSurgery.anesthetist) : undefined,
        ot: rawSurgery.ot ? String(rawSurgery.ot) : undefined,
        date: String(rawSurgery.date || '').trim(),
        startTime: String(rawSurgery.startTime || rawSurgery.time || '09:00').trim(),
        endTime: String(rawSurgery.endTime || '').trim(),
        notes: String(rawSurgery.notes || '').trim(),
        status: normalizedStatus,
        type: rawSurgery.type === 'emergency' ? 'emergency' : 'elective',
        estimatedCost: Number(rawSurgery.estimatedCost || 0),
        ward: rawSurgery.ward ? String(rawSurgery.ward) : undefined,
        bed: rawSurgery.bed ? String(rawSurgery.bed) : undefined,
    };
}

export function appReducer(state: AppState, action: Action): AppState {
    switch (action.type) {
        // Auth
        case 'UPDATE_SUBSCRIPTION':
            return { ...state, subscription: action.payload };
        case 'LOGIN_USER':
            return normalizeStateShape({ ...state, currentUser: action.payload });
        case 'LOGOUT_USER':
            return { ...state, currentUser: null };

        // Staff
        case 'ADD_STAFF':
            return { ...state, staff: [...state.staff, action.payload] };
        case 'UPDATE_STAFF':
            return { ...state, staff: state.staff.map(s => s.id === action.payload.id ? action.payload : s) };
        case 'DELETE_STAFF':
            // Soft delete
            return { ...state, staff: state.staff.map(s => s.id === action.payload ? { ...s, status: 'archived' } : s) };
        case 'ADD_STAFF_DOCUMENT':
            return {
                ...state,
                staffDocuments: {
                    ...(state.staffDocuments || {}),
                    [action.payload.staffId]: [
                        action.payload,
                        ...((state.staffDocuments || {})[action.payload.staffId] || []),
                    ],
                },
            };
        case 'DELETE_STAFF_DOCUMENT':
            return {
                ...state,
                staffDocuments: {
                    ...(state.staffDocuments || {}),
                    [action.payload.staffId]: ((state.staffDocuments || {})[action.payload.staffId] || []).filter(
                        doc => doc.id !== action.payload.documentId
                    ),
                },
            };
        case 'RESTORE_STAFF':
            return { ...state, staff: state.staff.map(s => s.id === action.payload ? { ...s, status: 'off-duty' } : s) };
        case 'UPDATE_SALARY_STRUCTURE':
            return {
                ...state,
                salaryStructures: {
                    ...(state.salaryStructures || {}),
                    [action.payload.staffId]: action.payload.structure
                }
            };
        // Tariff Master
        case 'ADD_TARIFF_ITEM':
            return { ...state, tariffMaster: [...(state.tariffMaster || []), action.payload] };
        case 'UPDATE_TARIFF_ITEM':
            return { ...state, tariffMaster: (state.tariffMaster || []).map(t => t.id === action.payload.id ? action.payload : t) };
        case 'DELETE_TARIFF_ITEM':
            return { ...state, tariffMaster: (state.tariffMaster || []).filter(t => t.id !== action.payload) };

        // Leave Requests
        case 'ADD_LEAVE_REQUEST':
            return { ...state, leaveRequests: [action.payload, ...state.leaveRequests] };
        case 'UPDATE_LEAVE_REQUEST':
            return {
                ...state,
                leaveRequests: state.leaveRequests.map(lr =>
                    lr.id === action.payload.id ? action.payload : lr
                )
            };
        case 'UPDATE_LEAVE_STATUS':
            return {
                ...state,
                leaveRequests: state.leaveRequests.map(lr =>
                    lr.id === action.payload.id ? { ...lr, status: action.payload.status } : lr
                )
            };



        // Labs, Pharmacy & Billing
        case 'ADD_LAB_RESULT':
            return { ...state, labResults: [action.payload, ...state.labResults] };
        case 'ADD_LAB_ORDER':
            return { ...state, labOrders: [action.payload, ...state.labOrders] };
        case 'UPDATE_LAB_ORDER':
            return { ...state, labOrders: state.labOrders.map(o => o.id === action.payload.id ? action.payload : o) };
        case 'DELETE_LAB_ORDER':
            return { ...state, labOrders: state.labOrders.filter(o => o.id !== action.payload) };
        case 'ADD_PHARMACY_ORDER':
            return { ...state, pharmacyOrders: [action.payload, ...state.pharmacyOrders] };
        case 'UPDATE_PHARMACY_ORDER': {
            const currentOrder = state.pharmacyOrders.find(o => o.id === action.payload.id);
            const isNowDispensed = currentOrder?.status !== 'dispensed' && action.payload.status === 'dispensed';

            let updatedDrugs = state.drugs;
            if (isNowDispensed) {
                updatedDrugs = state.drugs.map(drug => {
                    const itemInOrder = action.payload.items.find(i => i.drugId === drug.id);
                    if (itemInOrder && itemInOrder.qty) {
                        return { ...drug, stock: Math.max(0, drug.stock - itemInOrder.qty) };
                    }
                    return drug;
                });
            }

            return { 
                ...state, 
                pharmacyOrders: state.pharmacyOrders.map(o => o.id === action.payload.id ? action.payload : o),
                drugs: updatedDrugs
            };
        }
        case 'ADD_PHARMACY_RETURN':
            return { ...state, pharmacyReturns: [action.payload, ...(state.pharmacyReturns || [])] };
        case 'UPDATE_PHARMACY_RETURN':
            return {
                ...state,
                pharmacyReturns: (state.pharmacyReturns || []).map(r => r.id === action.payload.id ? action.payload : r)
            };
        case 'ADD_PURCHASE_ORDER':
            return { ...state, purchaseOrders: [action.payload, ...state.purchaseOrders] };
        case 'UPDATE_PURCHASE_ORDER':
            return { ...state, purchaseOrders: state.purchaseOrders.map(o => o.id === action.payload.id ? action.payload : o) };
        case 'ADD_CONSULTATION':
            return { ...state, consultations: [action.payload, ...state.consultations] };
        case 'ADD_INVOICE':
            {
                const existingIndex = state.invoices.findIndex(i => i.id === action.payload.id);
                if (existingIndex >= 0) {
                    return {
                        ...state,
                        invoices: state.invoices.map(i => i.id === action.payload.id ? action.payload : i)
                    };
                }
                return { ...state, invoices: [action.payload, ...state.invoices] };
            }
        case 'UPDATE_INVOICE':
            return { ...state, invoices: state.invoices.map(i => i.id === action.payload.id ? action.payload : i) };
        case 'DELETE_INVOICE':
            return { ...state, invoices: state.invoices.filter(i => i.id !== action.payload) };
        case 'ADD_SURGERY':
            return { ...state, surgeries: [action.payload, ...state.surgeries] };
        case 'UPDATE_SURGERY':
            return { ...state, surgeries: state.surgeries.map(s => s.id === action.payload.id ? action.payload : s) };
        case 'ADD_ASSET':
            return { ...state, hospitalAssets: [action.payload, ...(state.hospitalAssets || [])] };
        case 'UPDATE_ASSET':
            return { ...state, hospitalAssets: (state.hospitalAssets || []).map(a => a.id === action.payload.id ? action.payload : a) };
        case 'DELETE_ASSET':
            return { ...state, hospitalAssets: (state.hospitalAssets || []).filter(a => a.id !== action.payload) };

        // Unbilled Charges (Central Billing Ledger)
        case 'ADD_UNBILLED_CHARGE': {
            const hasLockedInvoice = state.invoices.some(inv => inv.patientUhid === action.payload.patientUhid && inv.isLocked);
            if (hasLockedInvoice) {
                return state;
            }
            const existingIndex = state.unbilledCharges.findIndex(charge =>
                charge.sourceId === action.payload.sourceId
                && charge.patientUhid === action.payload.patientUhid
            );
            if (existingIndex >= 0) {
                return {
                    ...state,
                    unbilledCharges: state.unbilledCharges.map((charge, index) =>
                        index === existingIndex ? { ...charge, ...action.payload, id: charge.id } : charge
                    )
                };
            }
            return { ...state, unbilledCharges: [action.payload, ...state.unbilledCharges] };
        }
        case 'UPDATE_UNBILLED_CHARGE':
            return {
                ...state,
                unbilledCharges: state.unbilledCharges.map(c =>
                    c.id === action.payload.id ? { ...c, status: action.payload.status } : c
                )
            };
        case 'SETTLE_UNBILLED_CHARGES':
            return {
                ...state,
                unbilledCharges: state.unbilledCharges.map(c =>
                    action.payload.includes(c.id) ? { ...c, status: 'settled' } : c
                )
            };
        case 'REMOVE_UNBILLED_CHARGE':
            return {
                ...state,
                unbilledCharges: state.unbilledCharges.filter(c =>
                    action.payload.id ? c.id !== action.payload.id : c.sourceId !== action.payload.sourceId
                )
            };
        case 'ADD_LEDGER_TRANSACTION':
            return { ...state, ledgerTransactions: [action.payload, ...state.ledgerTransactions] };

        // Tasks
        case 'ADD_TASK':
            return { ...state, tasks: [action.payload, ...state.tasks] };
        case 'UPDATE_TASK':
            return { ...state, tasks: state.tasks.map(t => t.id === action.payload.id ? action.payload : t) };
        case 'DELETE_TASK':
            return { ...state, tasks: state.tasks.filter(t => t.id !== action.payload) };





        // Wards & Beds
        case 'ADD_WARD':
            return { ...state, wards: [...state.wards, action.payload] };
        case 'DELETE_WARD': {
            const wardToDelete = state.wards.find(w => w.id === action.payload);
            const hasOccupiedBeds = wardToDelete?.beds.some(b => b.status === 'occupied' || b.status === 'reserved');
            if (hasOccupiedBeds) {
                return state;
            }
            return { ...state, wards: state.wards.filter(w => w.id !== action.payload) };
        }
        case 'ADD_OPERATION_THEATRE':
            return { ...state, operationTheatres: [...state.operationTheatres, action.payload] };
        case 'UPDATE_OPERATION_THEATRE':
            return {
                ...state,
                operationTheatres: state.operationTheatres.map(ot => ot.id === action.payload.id ? action.payload : ot)
            };
        case 'DELETE_OPERATION_THEATRE':
            return {
                ...state,
                operationTheatres: state.operationTheatres.filter(ot => ot.id !== action.payload)
            };
        case 'ADD_BED':
            return {
                ...state,
                wards: state.wards.map(w =>
                    w.id === action.payload.wardId ? { ...w, beds: [...w.beds, action.payload.bed] } : w
                ),
            };
        case 'UPDATE_BED': {
            const currentWard = state.wards.find(w => w.id === action.payload.wardId);
            const currentBed = currentWard?.beds.find(b => b.id === action.payload.bed.id);
            const isBeingFreed = currentBed?.status === 'occupied' && action.payload.bed.status === 'available';
            const statusChanged = !!currentBed && currentBed.status !== action.payload.bed.status;

            let updatedBed = { ...action.payload.bed };
            if (updatedBed.status !== 'reserved') {
                updatedBed.reservationReason = undefined;
                updatedBed.reservationExpiresAt = undefined;
            }
            if (isBeingFreed && currentBed?.patientName) {
                const historyRecord: BedOccupancyRecord = {
                    id: 'BOH-' + Math.random().toString(36).substring(2, 9),
                    patientUhid: currentBed.patientUhid || 'UNKNOWN',
                    patientName: currentBed.patientName,
                    admitDate: currentBed.admitDate || new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }),
                    dischargeDate: new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }),
                    doctorName: currentBed.doctorName,
                    eventType: 'occupancy-ended',
                    eventAt: new Date().toISOString(),
                    note: 'Bed marked available'
                };
                updatedBed.history = [historyRecord, ...(currentBed.history || [])];
            } else if (statusChanged && currentBed && updatedBed.status === 'reserved') {
                const historyRecord: BedOccupancyRecord = {
                    id: 'BOR-' + Math.random().toString(36).substring(2, 9),
                    patientUhid: updatedBed.patientUhid || currentBed.patientUhid || 'RESERVED',
                    patientName: updatedBed.patientName || currentBed.patientName || 'Reservation',
                    admitDate: new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }),
                    dischargeDate: updatedBed.reservationExpiresAt
                        ? new Date(updatedBed.reservationExpiresAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
                        : '-',
                    doctorName: updatedBed.doctorName || currentBed.doctorName,
                    eventType: 'reserved',
                    eventAt: new Date().toISOString(),
                    note: updatedBed.reservationReason || 'Bed reserved'
                };
                updatedBed.history = [historyRecord, ...(currentBed.history || [])];
            } else {
                updatedBed.history = currentBed?.history || action.payload.bed.history || [];
            }

            return {
                ...state,
                wards: state.wards.map(w => w.id === action.payload.wardId
                    ? { ...w, beds: w.beds.map(b => b.id === action.payload.bed.id ? updatedBed : b) }
                    : w
                ),
                patients: action.payload.patientUhid
                    ? state.patients.map(p => p.uhid === action.payload.patientUhid
                        ? { ...p, ward: action.payload.bed.status === 'available' ? '' : (currentWard?.name || p.ward), bed: action.payload.bed.status === 'available' ? '' : action.payload.bed.number }
                        : p)
                    : state.patients
            };
        }
        case 'TRANSFER_BED': {
            const fromWard = state.wards.find(w => w.id === action.payload.fromWardId);
            const toWard = state.wards.find(w => w.id === action.payload.toWardId);
            const fromBed = fromWard?.beds.find(b => b.id === action.payload.fromBedId);
            const toBed = toWard?.beds.find(b => b.id === action.payload.toBedId);
            if (!fromWard || !toWard || !fromBed || !toBed || toBed.status !== 'available') {
                return state;
            }

            const transferHistory: BedOccupancyRecord = {
                id: 'BOT-' + Math.random().toString(36).substring(2, 9),
                patientUhid: action.payload.patientUhid,
                patientName: fromBed.patientName || 'UNKNOWN',
                admitDate: fromBed.admitDate || new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }),
                dischargeDate: new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }),
                doctorName: fromBed.doctorName,
                eventType: 'transfer-out',
                eventAt: new Date().toISOString(),
                note: `Transferred to ${toWard.name} / Bed ${toBed.number}`
            };

            const nextFromBed: Bed = {
                ...fromBed,
                status: 'available',
                patientName: undefined,
                patientUhid: undefined,
                admitDate: undefined,
                doctorName: undefined,
                reservationReason: undefined,
                reservationExpiresAt: undefined,
                history: [transferHistory, ...(fromBed.history || [])]
            };

            const transferInRecord: BedOccupancyRecord = {
                id: 'BIN-' + Math.random().toString(36).substring(2, 9),
                patientUhid: action.payload.patientUhid,
                patientName: fromBed.patientName || 'UNKNOWN',
                admitDate: fromBed.admitDate || new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }),
                dischargeDate: '-',
                doctorName: fromBed.doctorName,
                eventType: 'status-change',
                eventAt: new Date().toISOString(),
                note: `Transferred in from ${fromWard.name} / Bed ${fromBed.number}`
            };

            const nextToBed: Bed = {
                ...toBed,
                status: 'occupied',
                patientName: fromBed.patientName,
                patientUhid: action.payload.patientUhid,
                admitDate: fromBed.admitDate,
                doctorName: fromBed.doctorName,
                reservationReason: undefined,
                reservationExpiresAt: undefined,
                history: [transferInRecord, ...(toBed.history || [])]
            };

            return {
                ...state,
                wards: state.wards.map(w => {
                    if (w.id === fromWard.id) {
                        return { ...w, beds: w.beds.map(b => b.id === nextFromBed.id ? nextFromBed : b) };
                    }
                    if (w.id === toWard.id) {
                        return { ...w, beds: w.beds.map(b => b.id === nextToBed.id ? nextToBed : b) };
                    }
                    return w;
                }),
                patients: state.patients.map(p =>
                    p.uhid === action.payload.patientUhid
                        ? { ...p, ward: toWard.name, bed: nextToBed.number }
                        : p
                )
            };
        }
        case 'CLEAR_EXPIRED_BED_RESERVATIONS': {
            const now = Date.now();
            let changed = false;
            const wards = state.wards.map(ward => {
                const beds = ward.beds.map(bed => {
                    if (bed.status !== 'reserved' || !bed.reservationExpiresAt) return bed;
                    const expiresAt = new Date(bed.reservationExpiresAt).getTime();
                    if (Number.isNaN(expiresAt) || expiresAt > now) return bed;
                    changed = true;
                    const expiryRecord: BedOccupancyRecord = {
                        id: 'BRE-' + Math.random().toString(36).substring(2, 9),
                        patientUhid: bed.patientUhid || 'RESERVED',
                        patientName: bed.patientName || 'Reservation',
                        admitDate: new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }),
                        dischargeDate: new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }),
                        doctorName: bed.doctorName,
                        eventType: 'reservation-expired',
                        eventAt: new Date().toISOString(),
                        note: bed.reservationReason ? `Reservation expired: ${bed.reservationReason}` : 'Reservation expired'
                    };
                    const releasedBed: Bed = {
                        ...bed,
                        status: 'available',
                        patientName: undefined,
                        patientUhid: undefined,
                        admitDate: undefined,
                        doctorName: undefined,
                        reservationReason: undefined,
                        reservationExpiresAt: undefined,
                        history: [expiryRecord, ...(bed.history || [])]
                    };
                    return releasedBed;
                });
                return { ...ward, beds };
            });
            return changed ? { ...state, wards } : state;
        }
        case 'DELETE_BED':
            return {
                ...state,
                wards: state.wards.map(w =>
                    w.id === action.payload.wardId
                        ? { ...w, beds: w.beds.filter(b => b.id !== action.payload.bedId) }
                        : w
                )
            };

        // Patients
        case 'ADD_PATIENT':
            return { ...state, patients: [action.payload, ...state.patients] };
        case 'UPDATE_PATIENT':
            return { ...state, patients: state.patients.map(p => p.id === action.payload.id ? action.payload : p) };
        case 'DELETE_PATIENT':
            return { ...state, patients: state.patients.filter(p => p.id !== action.payload) };
            
        case 'DISCHARGE_PATIENT_WORKFLOW': {
            const { patientUhid, dischargeDate } = action.payload as { patientUhid: string; dischargeDate?: string };
            const updatedPatients = state.patients.map(p => p.uhid === patientUhid ? { ...p, status: 'discharged' as const, ward: '', bed: '', dischargeDate: dischargeDate || p.dischargeDate || new Date().toLocaleDateString('en-CA') } : p);
            const updatedWards = state.wards.map(w => {
                const updatedBeds = w.beds.map(b => {
                    if (b.patientUhid === patientUhid) {
                        const historyRecord: BedOccupancyRecord = { id: 'BOH-' + Math.random().toString(36).substring(2, 9), patientUhid: b.patientUhid, patientName: b.patientName || 'UNKNOWN', admitDate: b.admitDate || new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }), dischargeDate: new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }), doctorName: b.doctorName, eventType: 'occupancy-ended', eventAt: new Date().toISOString(), note: 'Patient Discharged (Workflow)' };
                        return { ...b, status: 'available' as const, patientName: undefined, patientUhid: undefined, admitDate: undefined, doctorName: undefined, reservationReason: undefined, reservationExpiresAt: undefined, history: [historyRecord, ...(b.history || [])] };
                    }
                    return b;
                });
                return { ...w, beds: updatedBeds };
            });
            return { ...state, patients: updatedPatients, wards: updatedWards };
        }

        // Drugs
        case 'ADD_DRUG':
            return { ...state, drugs: [action.payload, ...state.drugs] };
        case 'UPDATE_DRUG':
            return { ...state, drugs: state.drugs.map(d => d.id === action.payload.id ? action.payload : d) };
        case 'DELETE_DRUG':
            return { ...state, drugs: state.drugs.filter(d => d.id !== action.payload) };

        // Appointments
        case 'ADD_APPOINTMENT':
            return { ...state, appointments: [action.payload, ...state.appointments] };
        case 'UPDATE_APPOINTMENT':
            return { ...state, appointments: state.appointments.map(a => a.id === action.payload.id ? action.payload : a) };
        case 'DELETE_APPOINTMENT':
            return { ...state, appointments: state.appointments.filter(a => a.id !== action.payload) };

        // Admins & Departments
        case 'ADD_ADMIN':
            return { ...state, admins: [action.payload, ...state.admins] };
        case 'UPDATE_ADMIN':
            return { ...state, admins: state.admins.map(a => a.id === action.payload.id ? action.payload : a) };
        case 'DELETE_ADMIN':
            return { ...state, admins: state.admins.map(a => a.id === action.payload ? { ...a, status: 'archived' } : a) };
        case 'RESTORE_ADMIN':
            return { ...state, admins: state.admins.map(a => a.id === action.payload ? { ...a, status: 'inactive' } : a) };
        case 'ADD_ACCESS_REQUEST':
            return { ...state, accessRequests: [action.payload, ...(state.accessRequests || [])] };
        case 'UPDATE_ACCESS_REQUEST':
            return {
                ...state,
                accessRequests: (state.accessRequests || []).map(r => r.id === action.payload.id ? action.payload : r)
            };
        case 'ADD_USER_INVITE':
            return { ...state, userInvites: [action.payload, ...(state.userInvites || [])] };
        case 'UPDATE_USER_INVITE':
            return {
                ...state,
                userInvites: (state.userInvites || []).map(i => i.id === action.payload.id ? action.payload : i)
            };

        case 'ADD_DEPARTMENT':
            return { ...state, departments: [action.payload, ...state.departments] };
        case 'UPDATE_DEPARTMENT':
            return { ...state, departments: state.departments.map(d => d.id === action.payload.id ? action.payload : d) };
        case 'DELETE_DEPARTMENT':
            return { ...state, departments: state.departments.filter(d => d.id !== action.payload) };

        // Hospital Config
        case 'UPDATE_HOSPITAL_CONFIG':
            return { ...state, hospitalConfig: action.payload };

        // State Loading
        case 'LOAD_STATE': {
            const hasCurrentUser = Object.prototype.hasOwnProperty.call(action.payload, 'currentUser');
            const shouldClearCurrentUser = action.clearCurrentUserOnNull ?? false;
            return normalizeStateShape({
                ...action.payload,
                currentUser: hasCurrentUser
                    ? action.payload.currentUser ?? (shouldClearCurrentUser ? null : state.currentUser)
                    : state.currentUser
            });
        }

        case 'UPDATE_GLOBAL_PERMISSIONS':
            return {
                ...state,
                globalPermissions: {
                    ...state.globalPermissions,
                    [action.payload.role]: action.payload.permissions
                }
            };
        case 'ADD_AUDIT_LOG':
            return {
                ...state,
                auditLogs: [action.payload, ...state.auditLogs].slice(0, 500) // Keep last 500
            };
        case 'ADD_SURGERY_TEMPLATE':
            return { ...state, surgeryTemplates: [action.payload, ...(state.surgeryTemplates || [])] };
        case 'UPDATE_SURGERY_TEMPLATE':
            return {
                ...state,
                surgeryTemplates: (state.surgeryTemplates || []).map(t => t.id === action.payload.id ? action.payload : t)
            };
        case 'DELETE_SURGERY_TEMPLATE':
            return {
                ...state,
                surgeryTemplates: (state.surgeryTemplates || []).filter(t => t.id !== action.payload.id)
            };
        case 'TOGGLE_SURGERY_TEMPLATE_FAVORITE': {
            const templateId = action.payload.templateId.trim();
            if (!templateId) return state;
            const favorites = state.surgeryTemplateMeta?.favorites || [];
            const exists = favorites.includes(templateId);
            const nextFavorites = exists ? favorites.filter(p => p !== templateId) : [templateId, ...favorites];
            return {
                ...state,
                surgeryTemplateMeta: {
                    ...(state.surgeryTemplateMeta || { favorites: [], recent: [] }),
                    favorites: nextFavorites
                }
            };
        }
        case 'ADD_SURGERY_TEMPLATE_RECENT': {
            const templateId = action.payload.templateId.trim();
            if (!templateId) return state;
            const recent = state.surgeryTemplateMeta?.recent || [];
            const nextRecent = [templateId, ...recent.filter(p => p !== templateId)].slice(0, 8);
            return {
                ...state,
                surgeryTemplateMeta: {
                    ...(state.surgeryTemplateMeta || { favorites: [], recent: [] }),
                    recent: nextRecent
                }
            };
        }
        case 'REMOVE_SURGERY_TEMPLATE_META': {
            const templateId = action.payload.templateId.trim();
            if (!templateId) return state;
            return {
                ...state,
                surgeryTemplateMeta: {
                    favorites: (state.surgeryTemplateMeta?.favorites || []).filter(p => p !== templateId),
                    recent: (state.surgeryTemplateMeta?.recent || []).filter(p => p !== templateId)
                }
            };
        }
        case 'ADD_LAB_TEMPLATE':
            return { ...state, labTemplates: [action.payload, ...(state.labTemplates || [])] };
        case 'UPDATE_LAB_TEMPLATE':
            return { ...state, labTemplates: (state.labTemplates || []).map(t => t.id === action.payload.id ? action.payload : t) };
        case 'DELETE_LAB_TEMPLATE':
            return { ...state, labTemplates: (state.labTemplates || []).filter(t => t.id !== action.payload.id) };
        case 'TOGGLE_LAB_TEMPLATE_FAVORITE': {
            const templateId = action.payload.templateId.trim();
            if (!templateId) return state;
            const favorites = state.labTemplateMeta?.favorites || [];
            const exists = favorites.includes(templateId);
            const nextFavorites = exists ? favorites.filter(p => p !== templateId) : [templateId, ...favorites];
            return {
                ...state,
                labTemplateMeta: {
                    ...(state.labTemplateMeta || { favorites: [], recent: [] }),
                    favorites: nextFavorites
                }
            };
        }
        case 'ADD_LAB_TEMPLATE_RECENT': {
            const templateId = action.payload.templateId.trim();
            if (!templateId) return state;
            const recent = state.labTemplateMeta?.recent || [];
            const nextRecent = [templateId, ...recent.filter(p => p !== templateId)].slice(0, 8);
            return {
                ...state,
                labTemplateMeta: {
                    ...(state.labTemplateMeta || { favorites: [], recent: [] }),
                    recent: nextRecent
                }
            };
        }
        case 'REMOVE_LAB_TEMPLATE_META': {
            const templateId = action.payload.templateId.trim();
            if (!templateId) return state;
            return {
                ...state,
                labTemplateMeta: {
                    favorites: (state.labTemplateMeta?.favorites || []).filter(p => p !== templateId),
                    recent: (state.labTemplateMeta?.recent || []).filter(p => p !== templateId)
                }
            };
        }
        case 'MARK_ATTENDANCE':
            return {
                ...state,
                attendance: [
                    action.payload,
                    ...state.attendance.filter(r => !(r.staffId === action.payload.staffId && r.date === action.payload.date))
                ]
            };
        default:
            return state;
    }
}

// ─── Default Data ────────────────────────────────────────
const nowIso = () => new Date().toISOString();

const defaultSubscription: WorkspaceSubscription = {
    plan: 'explore',
    status: 'inactive',
    businessLine: 'healthcare',
    healthcareProducts: ['hospital'],
    seatCount: 5,
    bedCount: 5,
    paymentLink: '',
    createdAt: nowIso()
};

const defaultHospitalConfig: HospitalConfig = hospitalConfigDefaults;

const defaultState: AppState = syncWardBedsWithPatients({
    currentUser: null,
    subscription: defaultSubscription,
    staff: [],
    wards: [],
    operationTheatres: [],
    patients: [],
    drugs: [],
    appointments: [],
    admins: [],
    accessRequests: [],
    userInvites: [],
    departments: [],
    hospitalConfig: defaultHospitalConfig,
    leaveRequests: [],
    labResults: [],
    labOrders: [],
    pharmacyOrders: [],
    pharmacyReturns: [],
    purchaseOrders: [],
    consultations: [],
    invoices: [],
    surgeries: [],
    unbilledCharges: [],
    ledgerTransactions: [],
    hospitalAssets: [],
    tasks: [],
    globalPermissions: DEFAULT_ROLE_PERMISSIONS,
    auditLogs: [],
    attendance: [],
    staffDocuments: {},
    salaryStructures: {},
    systemAlerts: [],
    performanceTrendData: [],
    tariffMaster: DEFAULT_CONSULTATION_TARIFFS,
    surgeryTemplates: buildDefaultTemplates(),
    surgeryTemplateMeta: { favorites: [], recent: [] },
    labTemplates: buildDefaultLabTemplates(),
    labTemplateMeta: { favorites: [], recent: [] }
});


// ─── Context ─────────────────────────────────────────────

interface DataContextType {
    state: AppState;
    dispatch: React.Dispatch<Action>;
    isBootstrapping: boolean;
}

const DataContext = createContext<DataContextType | null>(null);

let pendingBackendStateSyncSkips = 0;

export function skipNextBackendStateSync(count = 1) {
    pendingBackendStateSyncSkips += Math.max(0, Math.floor(count));
}

function consumePendingBackendStateSyncSkip() {
    if (pendingBackendStateSyncSkips <= 0) return false;
    pendingBackendStateSyncSkips -= 1;
    return true;
}

export function DataProvider({ children }: { children: ReactNode }) {
    const [state, dispatch] = useReducer(appReducer, normalizeStateShape(defaultState));
    const [isBootstrapping, setIsBootstrapping] = useState(true);

    // 1. Initial Load from Backend
    useEffect(() => {
        let isDisposed = false;

        const fetchInitialState = async () => {
            try {
                const data = await getBootstrapState();
                if (isDisposed) return;
                dispatch({ type: 'LOAD_STATE', payload: data as AppState });
            } catch (err) {
                console.error('Backend bootstrap failed. Domain state is required for persistent data.', err);
            } finally {
                if (isDisposed) return;
                setIsBootstrapping(false);
            }
        };

        fetchInitialState();
        return () => {
            isDisposed = true;
        };
    }, []);

    useEffect(() => {
        if (isBootstrapping) return undefined;

        let cancelled = false;

        const syncAuthState = async (reason?: 'login' | 'logout' | 'expired' | 'refresh') => {
            try {
                const data = await getBootstrapState();
                if (cancelled) return;
                dispatch({
                    type: 'LOAD_STATE',
                    payload: data as AppState,
                    clearCurrentUserOnNull: reason !== 'login' && reason !== 'refresh'
                });
            } catch (error) {
                if (cancelled) return;
                console.error('Auth sync failed.', error);
            }
        };

        const unsubscribe = subscribeToAuthSync((reason) => {
            if (consumePendingBackendStateSyncSkip()) {
                return;
            }
            void syncAuthState(reason);
        });

        const handleVisibility = () => {
            if (document.visibilityState === 'visible') {
                void syncAuthState();
            }
        };

        const handleFocus = () => {
            void syncAuthState();
        };

        const intervalId = window.setInterval(() => {
            if (document.visibilityState === 'visible' && state.currentUser) {
                void syncAuthState();
            }
        }, 60_000);

        document.addEventListener('visibilitychange', handleVisibility);
        window.addEventListener('focus', handleFocus);

        return () => {
            cancelled = true;
            unsubscribe();
            window.clearInterval(intervalId);
            document.removeEventListener('visibilitychange', handleVisibility);
            window.removeEventListener('focus', handleFocus);
        };
    }, [isBootstrapping, state.currentUser]);

    return (
        <DataContext.Provider value={{ state, dispatch, isBootstrapping }}>
            {children}
        </DataContext.Provider>
    );
}

export function useDataStore() {
    const context = useContext(DataContext);
    if (!context) {
        throw new Error('useDataStore must be used within a DataProvider');
    }
    return context;
}

type BusinessCodeOptions = {
    digits?: number;
    period?: 'none' | 'year';
};

const normalizeCodePrefix = (value: string, fallback: string) => {
    const cleaned = String(value || '')
        .trim()
        .toUpperCase()
        .replace(/[^A-Z0-9]/g, '');
    return cleaned || fallback;
};

const getCurrentYearToken = () => new Date().getFullYear().toString();

export function genBusinessCode(
    existingCodes: Array<string | undefined | null> = [],
    prefix: string,
    hospitalCode: string = 'SR',
    options: BusinessCodeOptions = {}
) {
    const normalizedPrefix = normalizeCodePrefix(prefix, 'ID');
    const normalizedHospitalCode = normalizeCodePrefix(hospitalCode, 'SR');
    const digits = options.digits ?? 4;
    const period = options.period ?? 'none';
    const yearToken = period === 'year' ? getCurrentYearToken() : '';

    const matchingSequenceNumbers = existingCodes
        .map(code => String(code || '').trim().toUpperCase())
        .map(code => {
            const parts = code.split('-');
            if (parts.length < 3) return null;
            if (parts[0] !== normalizedHospitalCode || parts[1] !== normalizedPrefix) return null;

            const numericPart = parts[2] === yearToken && parts[3] ? parts[3] : parts[2];
            if (period === 'year' && parts[2] !== yearToken) return null;

            const parsed = Number.parseInt(numericPart, 10);
            return Number.isFinite(parsed) ? parsed : null;
        })
        .filter((value): value is number => value !== null);

    const nextSequence = (matchingSequenceNumbers.length ? Math.max(...matchingSequenceNumbers) : 0) + 1;
    const paddedSequence = String(nextSequence).padStart(digits, '0');

    return period === 'year'
        ? `${normalizedHospitalCode}-${normalizedPrefix}-${yearToken}-${paddedSequence}`
        : `${normalizedHospitalCode}-${normalizedPrefix}-${paddedSequence}`;
}

export const genId = (prefix: string, hospitalCode: string = 'SR') =>
    `${normalizeCodePrefix(hospitalCode, 'SR')}-${normalizeCodePrefix(prefix, 'ID')}-${Math.random().toString(36).slice(2, 8).toUpperCase()}`;

export const genUHID = (patients: Patient[] = [], hospitalCode: string = 'SR') => {
    const codePrefix = normalizeCodePrefix(hospitalCode, 'SR').slice(0, 2) || 'SR';
    const matchingSequences = patients
        .map(patient => String(patient.uhid || '').trim().toUpperCase())
        .map(code => {
            const compactCode = code.replace(/[^A-Z0-9]/g, '');
            const match = compactCode.match(new RegExp(`^${codePrefix}(?:\\d{2})?(\\d{6})$`));
            if (match) {
                const parsed = Number.parseInt(match[1], 10);
                return Number.isFinite(parsed) ? parsed : null;
            }
            return null;
        })
        .filter((value): value is number => value !== null);

    const nextSequence = Math.max(0, ...(matchingSequences.length > 0 ? matchingSequences : [0])) + 1;
    return `${codePrefix}${String(nextSequence).padStart(6, '0')}`;
};

export const genJourneyId = (uhid: string, hospitalCode: string = 'SR') => {
    const normalizedHospitalCode = normalizeCodePrefix(hospitalCode, 'SR');
    const patientToken = normalizeCodePrefix(uhid, 'UH').slice(-6) || 'UH';
    const timestampToken = Date.now().toString(36).slice(-6).toUpperCase();
    return `${normalizedHospitalCode}-JRNY-${patientToken}-${timestampToken}`;
};

export const genInvoiceId = (invoices: Invoice[] = [], hospitalCode: string = 'SR') => {
    void hospitalCode;
    const matchingSequences = invoices
        .map(invoice => String(invoice.id || '').trim().toUpperCase())
        .map(code => {
            const compactMatch = code.match(/^INV(\d{5,})$/);
            if (compactMatch) {
                const parsed = Number.parseInt(compactMatch[1], 10);
                return Number.isFinite(parsed) ? parsed : null;
            }
            const legacyMatch = code.match(/INV(?:-\d{4})?-(\d{5,})$/);
            if (legacyMatch) {
                const parsed = Number.parseInt(legacyMatch[1], 10);
                return Number.isFinite(parsed) ? parsed : null;
            }
            return null;
        })
        .filter((value): value is number => value !== null);

    const nextSequence = (matchingSequences.length ? Math.max(...matchingSequences) : 0) + 1;
    return `INV${String(nextSequence).padStart(5, '0')}`;
};

export const genStaffNo = (existingStaff: StaffMember[] = [], hospitalCode: string = 'SR') => {
    void hospitalCode;
    const matchingSequences = existingStaff
        .map(member => String(member.staffNo || '').trim().toUpperCase())
        .map(code => {
            const compactCode = code.replace(/[^A-Z0-9]/g, '');
            const compactMatch = compactCode.match(/^ET0*(\d+)$/);
            if (compactMatch) return Number.parseInt(compactMatch[1], 10);

            return null;
        })
        .filter((value): value is number => value !== null && Number.isFinite(value));

    const nextSequence = Math.max(0, ...(matchingSequences.length ? matchingSequences : [0])) + 1;
    return `ET${nextSequence}`;
};

export const getPatientByUHID = (state: AppState, uhid: string) => {
    return state.patients.find(p => p.uhid === uhid);
};

export const getPatientHistory = (state: AppState, uhid: string) => {
    return {
        appointments: state.appointments.filter(a => a.uhid === uhid),
        labResults: state.labResults.filter(l => l.patientUhid === uhid),
        consultations: (state.consultations || []).filter(c => c.patientUhid === uhid),
        surgeries: state.surgeries.filter(s => s.patientUhid === uhid),
        pharmacyOrders: state.pharmacyOrders.filter(o => o.patientUhid === uhid),
        pharmacyReturns: (state.pharmacyReturns || []).filter(r => r.patientUhid === uhid),
        labOrders: state.labOrders.filter(o => o.patientUhid === uhid),
        unbilledCharges: state.unbilledCharges.filter(c => c.patientUhid === uhid),
    };
};


