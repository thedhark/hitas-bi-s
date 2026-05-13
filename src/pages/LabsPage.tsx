import { useState, useMemo, useEffect, useRef, type MouseEvent } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useDataStore, genBusinessCode, genId, skipNextBackendStateSync, type AdminUser, type LabOrder, type PatientUploadedDocument, type StaffMember, type TariffItem } from '../context/dataStore';
import Modal from '../components/ui/Modal';
import Pagination from '../components/ui/Pagination';
import EmptyState from '../components/ui/EmptyState';
import Button from '../components/ui/Button';
import PrintPreviewFrame from '../components/ui/PrintPreviewFrame';
import PrintableLabReport from '../components/ui/PrintableLabReport';
import { FormField, FormInput, FormCustomSelect, FormTextarea, FormSection, FormRow, FormSearchSelect } from '../components/ui/form';
import { useToast } from '../components/ui/Toast';
import { usePermissions } from '../context/permissions';
import { addPatientDocument, createLabOrder, createUnbilledCharge, getNextGeneratedId, updateLabOrder as updateLabOrderRequest } from '../utils/api';
import { bytesToSizeLabel, readFileAsDataUrl } from '../utils/mediaFiles';
import { LAB_TEMPLATE_CATALOG } from '../data/labTemplateCatalog';
import { toLocalIsoDate } from '../utils/dates';
import { buildLabReportTemplateSections, type LabReportTemplateSection } from '../utils/labReportTemplateContent';
import { buildLabTemplateFromTariffItem, findMatchingLabTemplate, normalizeLabText, syncLabTestOptionWithTemplate, type LabTestOption } from '../utils/labTemplateSync';
import {
    isLabOrderAccepted,
    isLabOrderBeingProcessed,
    isLabOrderHistoryItem,
    isLabOrderPending,
    isLabOrderQueueItem,
    isLabOrderReadyToDispatch,
    isLabOrderSampleReceived,
    isLabOrderTodayItem,
    isLabOrderVerified
} from '../utils/labWorkflow';
import { isDoctorScopedRole } from '../utils/roles';

// Test records are sourced directly from global store

// Past completed/delivered tests for history tab
// Past tests removed

const statusFlow: Record<string, { label: string; color: string; icon: string; step: number }> = {
    ordered: { label: 'Ordered', color: 'status-info', icon: 'receipt_long', step: 1 },
    'sample-collected': { label: 'Sample Collected', color: 'status-warning', icon: 'science', step: 2 },
    processing: { label: 'Processing', color: 'status-info', icon: 'hourglass_top', step: 3 },
    completed: { label: 'Completed', color: 'status-success', icon: 'check_circle', step: 4 },
    delivered: { label: 'Delivered', color: 'status-neutral', icon: 'done_all', step: 5 },
};
const fallbackStatusMeta = { label: 'Unknown', color: 'status-neutral', icon: 'help_outline', step: 1 };
const getStatusMeta = (status?: string) => statusFlow[String(status || '')] || fallbackStatusMeta;

const urgencyStyle: Record<string, string> = {
    routine: 'status-neutral',
    urgent: 'status-warning',
    stat: 'status-danger',
};
const getUrgencyStyle = (urgency?: string) => urgencyStyle[String(urgency || '').toLowerCase()] || urgencyStyle.routine;
const getUrgencyLabel = (urgency?: string) => {
    const key = String(urgency || 'routine').toLowerCase();
    if (key === 'stat') return 'stat';
    if (key === 'urgent') return 'urgent';
    return 'routine';
};
const hasLabResultContent = (order: LabOrder) =>
    !!String(order.result || '').trim() ||
    !!String(order.resultDetails || '').trim() ||
    !!String(order.resultStructuredData || '').trim();
const asIsoDateKey = (value?: string) => {
    const input = String(value || '').trim();
    if (!input) return '';
    if (/^\d{4}-\d{2}-\d{2}$/.test(input)) return input;
    const parsed = new Date(input);
    if (!Number.isFinite(parsed.getTime())) return '';
    return parsed.toISOString().split('T')[0];
};
const toMinutesFromOrder = (order: LabOrder) => {
    const orderedAt = `${order.date || ''} ${order.orderedAt || '00:00'}`.trim();
    const orderedMs = new Date(orderedAt).getTime();
    if (!Number.isFinite(orderedMs)) return 0;
    return Math.max(0, Math.round((Date.now() - orderedMs) / 60000));
};
const average = (values: number[]) => values.length ? values.reduce((sum, val) => sum + val, 0) / values.length : 0;
type SvcTab = 'dashboard' | 'today' | 'queue' | 'history';
const PER_PAGE = 10;
type LabWorkflowStage = 'collect-sample' | 'start-processing' | 'verify-result' | 'deliver-report';
type LabQualityAction = 'reject-sample' | 'request-recollection' | 'flag-critical' | 'ack-critical';
type ResultShareChannel = 'doctor-dashboard' | 'sms' | 'email' | 'whatsapp' | 'lis';
const RESULT_CHANNEL_LABELS: Record<ResultShareChannel, string> = {
  'doctor-dashboard': 'Doctor Insights',
    sms: 'SMS',
    email: 'Email',
    whatsapp: 'WhatsApp',
    lis: 'LIS'
};
type ResultFlag = 'normal' | 'low' | 'high' | 'critical' | 'abnormal' | 'pending';
type StructuredResultRow = {
    id: string;
    parameter: string;
    value: string;
    unit: string;
    referenceRange: string;
    flag: ResultFlag;
    notes: string;
};
type StructuredResultPayload = {
    schemaVersion: 1;
    orderId: string;
    patientUhid: string;
    templateId?: string;
    templateName?: string;
    rows: StructuredResultRow[];
    templateSections?: LabReportTemplateSection[];
    interpretation?: string;
    notes?: string;
    enteredAt: string;
    enteredBy: string;
};
type LabDoctorDirectoryEntry = {
    id: string;
    name: string;
    role?: string;
    staff?: StaffMember;
    admin?: AdminUser;
};

export default function LabsPage() {
    const { state, dispatch } = useDataStore();
    const navigate = useNavigate();
    const location = useLocation();
    const { create: canCreate, update: canUpdate } = usePermissions('labs');
    const showAddTest = false;
    const [search, setSearch] = useState('');
    const [statusFilter] = useState('all');
    const [selectedTest, setSelectedTest] = useState<LabOrder | null>(null);
    const [printTarget, setPrintTarget] = useState<LabOrder | null>(null);
    const [showOrder, setShowOrder] = useState(false);
    const [activeTab, setActiveTab] = useState<SvcTab>('dashboard');
    const [actionMenuOpen, setActionMenuOpen] = useState<string | null>(null);
    const [actionMenuPosition, setActionMenuPosition] = useState({ top: 0, left: 0, openUp: false });
    const [todayPage, setTodayPage] = useState(1);
    const [queuePage, setQueuePage] = useState(1);
    const [historyPage, setHistoryPage] = useState(1);
    const [isCreatingLabOrders, setIsCreatingLabOrders] = useState(false);
    const { addToast } = useToast();

    // Lab Order Form State
    const [orderFormUHID, setOrderFormUHID] = useState('');
    const [orderFormPatientName, setOrderFormPatientName] = useState('');
    const [orderFormPatientMeta, setOrderFormPatientMeta] = useState('');
    const [orderFormPhone, setOrderFormPhone] = useState('');
    const [orderFormDoctor, setOrderFormDoctor] = useState('');
    const [orderFormDiagnosis, setOrderFormDiagnosis] = useState('');
    const [orderFormTests, setOrderFormTests] = useState<any[]>([]);
    const [orderFormNotes, setOrderFormNotes] = useState('');
    const [orderFormUrgency, setOrderFormUrgency] = useState<'routine' | 'urgent' | 'stat'>('routine');
    const [selectedDept, setSelectedDept] = useState('all');
    const [testSearch, setTestSearch] = useState('');
    const [orderFormCollectionStatus, setOrderFormCollectionStatus] = useState('pending');
    const [orderFormExpectedCollection, setOrderFormExpectedCollection] = useState('');
    const [orderFormFasting, setOrderFormFasting] = useState(false);
    const [nextLabOrderPreview, setNextLabOrderPreview] = useState('');
    const [showTestForm, setShowTestForm] = useState(false);
    const [testForm, setTestForm] = useState<Partial<TariffItem>>({ category: 'lab', type: 'fixed', status: 'active' });
    const [testRefRanges, setTestRefRanges] = useState<Array<{ gender: 'All' | 'Male' | 'Female' | 'Pediatric' | 'Neonate'; minAge?: number; maxAge?: number; range?: string }>>([
        { gender: 'All', minAge: undefined, maxAge: undefined, range: '' },
    ]);
    const [workflowTarget, setWorkflowTarget] = useState<LabOrder | null>(null);
    const [forcedWorkflowStage, setForcedWorkflowStage] = useState<LabWorkflowStage | null>(null);
    const [workflowForm, setWorkflowForm] = useState({
        collectorName: '',
        accessionNo: '',
        verifierName: '',
        deliveredBy: '',
        templateId: '',
        resultSummary: '',
        resultDetails: ''
    });
    const [resultRows, setResultRows] = useState<StructuredResultRow[]>([]);
    const [qualityTarget, setQualityTarget] = useState<LabOrder | null>(null);
    const [qualityAction, setQualityAction] = useState<LabQualityAction | null>(null);
    const [qualityNote, setQualityNote] = useState('');
    const [shareTarget, setShareTarget] = useState<LabOrder | null>(null);
    const [shareNote, setShareNote] = useState('');
    const [shareChannels, setShareChannels] = useState<Record<ResultShareChannel, boolean>>({
        'doctor-dashboard': true,
        sms: false,
        email: false,
        whatsapp: false,
        lis: false
    });
    const [uploadTarget, setUploadTarget] = useState<LabOrder | null>(null);
    const [isUploadingLabDocument, setIsUploadingLabDocument] = useState(false);
    const [uploadDraft, setUploadDraft] = useState<{
        name: string;
        category: PatientUploadedDocument['category'];
        sizeLabel: string;
        mimeType?: string;
        fileDataUrl?: string;
        notes: string;
    }>({
        name: '',
        category: 'lab-report',
        sizeLabel: '',
        mimeType: '',
        fileDataUrl: '',
        notes: '',
    });
    const detailsPanelRef = useRef<HTMLDivElement | null>(null);

    const getActorName = () => state.currentUser?.name || state.currentUser?.id || 'Lab User';
    const doctorDirectory = useMemo<LabDoctorDirectoryEntry[]>(() => {
        const byKey = new Map<string, LabDoctorDirectoryEntry>();
        const addDoctor = (entry: LabDoctorDirectoryEntry) => {
            const id = String(entry.id || '').trim();
            const name = String(entry.name || '').trim();
            if (!id || !name) return;
            const keys = [
                id.toLowerCase(),
                name.toLowerCase(),
            ];
            if (entry.admin?.staffId) keys.push(String(entry.admin.staffId).trim().toLowerCase());
            if (keys.some(key => byKey.has(key))) return;
            const saved = { ...entry, id, name };
            keys.forEach(key => byKey.set(key, saved));
        };

        (state.staff || [])
            .filter(member => member.status !== 'archived' && (isDoctorScopedRole(member.role) || String(member.name || '').trim().startsWith('Dr.')))
            .forEach(member => addDoctor({
                id: member.id,
                name: member.name,
                role: member.role,
                staff: member
            }));

        (state.admins || [])
            .filter(user => user.status === 'active' && isDoctorScopedRole(user.role))
            .forEach(user => addDoctor({
                id: user.staffId || user.id,
                name: user.name,
                role: user.role,
                admin: user
            }));

        return Array.from(new Set(byKey.values()))
            .sort((a, b) => a.name.localeCompare(b.name));
    }, [state.staff, state.admins]);

    const findDoctorDirectoryEntry = (doctorRef: string) => {
        const normalizedRef = String(doctorRef || '').trim().toLowerCase();
        if (!normalizedRef || normalizedRef === 'external' || normalizedRef === 'direct') return null;
        return doctorDirectory.find(entry =>
            entry.id.toLowerCase() === normalizedRef ||
            entry.name.toLowerCase() === normalizedRef ||
            String(entry.admin?.id || '').trim().toLowerCase() === normalizedRef ||
            String(entry.admin?.staffId || '').trim().toLowerCase() === normalizedRef ||
            String(entry.staff?.id || '').trim().toLowerCase() === normalizedRef
        ) || null;
    };
    const refreshLabOrderPreview = async () => {
        try {
            const nextId = await getNextGeneratedId('lab-order');
            setNextLabOrderPreview(nextId);
            return nextId;
        } catch (error) {
            addToast(error instanceof Error ? error.message : 'Unable to generate lab order id.', 'error');
            return '';
        }
    };
    const buildAccessionNo = (order: LabOrder) => {
        const source = (order.orderNo || order.id || 'LAB').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(-8);
        const stamp = new Date().toISOString().replace(/\D/g, '').slice(8, 14);
        return `ACC-${source || 'LAB'}-${stamp}`;
    };
    const toggleActionMenu = (event: MouseEvent<HTMLButtonElement>, orderId: string, openUp: boolean) => {
        event.stopPropagation();
        if (actionMenuOpen === orderId) {
            setActionMenuOpen(null);
            return;
        }
        const rect = event.currentTarget.getBoundingClientRect();
        const menuWidth = 220;
        const viewportPadding = 8;
        const left = Math.min(
            Math.max(viewportPadding, rect.right - menuWidth),
            window.innerWidth - menuWidth - viewportPadding
        );
        setActionMenuPosition({
            top: openUp ? rect.top : rect.bottom,
            left,
            openUp
        });
        setActionMenuOpen(orderId);
    };
    const openTestDetails = (order: LabOrder) => {
        setSelectedTest(current => current?.id === order.id ? { ...current, ...order } : order);
        setActionMenuOpen(null);
    };
    const resolveDoctorStaff = (order: LabOrder) => {
        if (order.doctorStaffId) {
            const byStaffId = findDoctorDirectoryEntry(order.doctorStaffId);
            if (byStaffId) return byStaffId;
        }
        const doctorRef = String(order.doctorId || '').trim();
        if (!doctorRef || doctorRef.toLowerCase() === 'external' || doctorRef.toLowerCase() === 'direct') return null;
        return findDoctorDirectoryEntry(doctorRef);
    };
    const resolveReportPatient = (order: LabOrder) =>
        (state.patients || []).find(p => p.uhid === order.patientUhid) || null;
    const handleDownloadLabReportPdf = (order: LabOrder) => {
        setPrintTarget(order);
    };
    const upsertDoctorNotificationTask = (
        order: LabOrder,
        taskSuffix: string,
        title: string,
        description: string,
        priority: 'Low' | 'Medium' | 'High' = 'Medium'
    ) => {
        const doctor = resolveDoctorStaff(order);
        if (!doctor) return;
        const now = new Date();
        const taskId = `LAB-DOC-${taskSuffix}-${order.id}`;
        const payload = {
            id: taskId,
            staffId: doctor.id,
            assignedBy: state.currentUser?.id || 'system',
            createdAt: now.toISOString(),
            title,
            description: `${description} [LAB:${order.id}]`,
            date: toLocalIsoDate(now),
            startTime: now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false }),
            endTime: '',
            type: 'Task' as const,
            actionType: 'Lab Follow-up',
            status: 'Pending' as const,
            priority,
            visibility: 'Individual' as const
        };
        const existingTask = (state.tasks || []).find(t => t.id === taskId);
        if (existingTask) {
            dispatch({ type: 'UPDATE_TASK', payload: { ...existingTask, ...payload, status: existingTask.status === 'Completed' ? 'Pending' : existingTask.status } });
            return;
        }
        dispatch({ type: 'ADD_TASK', payload });
    };
    const createResultRow = (seed?: Partial<StructuredResultRow>): StructuredResultRow => ({
        id: seed?.id || genId('LRP', state.hospitalConfig?.hospitalCode || 'SR'),
        parameter: String(seed?.parameter || ''),
        value: String(seed?.value || ''),
        unit: String(seed?.unit || ''),
        referenceRange: String(seed?.referenceRange || ''),
        flag: (seed?.flag || 'pending') as ResultFlag,
        notes: String(seed?.notes || '')
    });
    const parseStructuredPayload = (raw?: string): StructuredResultPayload | null => {
        if (!raw) return null;
        try {
            const parsed = JSON.parse(raw) as Partial<StructuredResultPayload>;
            const rows = Array.isArray(parsed.rows)
                ? parsed.rows.map(row => createResultRow(row)).filter(row => row.parameter || row.value || row.referenceRange || row.unit || row.notes)
                : [];
            const templateSections = Array.isArray(parsed.templateSections)
                ? parsed.templateSections as LabReportTemplateSection[]
                : [];
            if (rows.length === 0 && templateSections.length === 0) return null;
            return {
                schemaVersion: 1,
                orderId: String(parsed.orderId || ''),
                patientUhid: String(parsed.patientUhid || ''),
                templateId: parsed.templateId || undefined,
                templateName: parsed.templateName || undefined,
                rows,
                templateSections,
                interpretation: String(parsed.interpretation || ''),
                notes: String(parsed.notes || ''),
                enteredAt: String(parsed.enteredAt || ''),
                enteredBy: String(parsed.enteredBy || '')
            };
        } catch {
            return null;
        }
    };
    const getTemplateById = (templateId?: string) => {
        if (!templateId) return null;
        return (state.labTemplates || []).find(t => t.id === templateId) || null;
    };
    const parseReferenceRange = (raw: string) => {
        const match = String(raw || '').replace(/\s/g, '').match(/^(-?\d+(?:\.\d+)?)\s*-\s*(-?\d+(?:\.\d+)?)$/);
        if (!match) return null;
        const min = Number(match[1]);
        const max = Number(match[2]);
        if (!Number.isFinite(min) || !Number.isFinite(max) || min > max) return null;
        return { min, max };
    };
    const suggestFlag = (value: string, range: string): ResultFlag => {
        const numericValue = Number(value);
        const parsedRange = parseReferenceRange(range);
        if (!Number.isFinite(numericValue) || !parsedRange) return 'pending';
        if (numericValue < parsedRange.min) return 'low';
        if (numericValue > parsedRange.max) return 'high';
        return 'normal';
    };
    const findTemplateForTest = (testName: string, category?: string) => {
        return findMatchingLabTemplate({ testName, category }, state.labTemplates || []);
    };
    const buildRowsFromTemplate = (template: NonNullable<ReturnType<typeof findTemplateForTest>> | null): StructuredResultRow[] => {
        if (!template) return [];
        const rows: StructuredResultRow[] = [];
        (template.sections || []).forEach(section => {
            if (section.type !== 'table') return;
            const columns = section.table?.columns || [];
            const dataRows = section.table?.rows || [];
            if (columns.length === 0 || dataRows.length === 0) return;
            const normalizedColumns = columns.map(col => normalizeLabText(col));
            const findColumn = (pattern: RegExp) => normalizedColumns.findIndex(col => pattern.test(col));
            const parameterIdx = findColumn(/parameter|test|analyte|investigation|name/);
            const valueIdx = findColumn(/value|result|reading/);
            const unitIdx = findColumn(/unit/);
            const rangeIdx = findColumn(/range|reference|normal/);
            const flagIdx = findColumn(/flag|status/);
            const noteIdx = findColumn(/remark|note|comment/);
            dataRows.forEach(rawRow => {
                const row = [...rawRow];
                const parameter = parameterIdx >= 0 ? row[parameterIdx] || '' : row[0] || '';
                const value = valueIdx >= 0 ? row[valueIdx] || '' : row[1] || '';
                const unit = unitIdx >= 0 ? row[unitIdx] || '' : row[2] || '';
                const referenceRange = rangeIdx >= 0 ? row[rangeIdx] || '' : row[3] || '';
                const notes = noteIdx >= 0 ? row[noteIdx] || '' : '';
                const flagRaw = (flagIdx >= 0 ? row[flagIdx] : '').toLowerCase();
                const flag = (['normal', 'low', 'high', 'critical', 'abnormal', 'pending'].includes(flagRaw)
                    ? flagRaw
                    : suggestFlag(value, referenceRange)) as ResultFlag;
                if (!parameter && !value && !unit && !referenceRange && !notes) return;
                rows.push(createResultRow({ parameter, value, unit, referenceRange, flag, notes }));
            });
        });
        return rows;
    };
    const loadWorkflowTemplate = (order: LabOrder, templateId?: string, silent = false) => {
        const linkedTemplate =
            getTemplateById(templateId) ||
            getTemplateById(order.templateId) ||
            findTemplateForTest(order.testName, order.category);
        if (!linkedTemplate) {
            if (!silent) addToast('No matching lab template found for this order', 'error');
            return null;
        }
        const draftRows = buildRowsFromTemplate(linkedTemplate);
        if (draftRows.length > 0) {
            setResultRows(draftRows);
        }
        setWorkflowForm(prev => ({
            ...prev,
            templateId: linkedTemplate.id
        }));
        setWorkflowTarget(prev => prev && prev.id === order.id ? ({
            ...prev,
            templateId: linkedTemplate.id,
            templateName: linkedTemplate.testName,
            templateVersion: linkedTemplate.version,
            templateSnapshot: serializeTemplateSnapshot(linkedTemplate)
        }) : prev);
        if (!silent) addToast(`Linked template: ${linkedTemplate.testName}`, 'success');
        return linkedTemplate;
    };
    const buildResultMarkdown = (rows: StructuredResultRow[], interpretation: string, notes: string) => {
        const header = '| Parameter | Result | Unit | Reference Range | Flag | Notes |';
        const separator = '| --- | --- | --- | --- | --- | --- |';
        const body = rows.map(row => `| ${row.parameter || ''} | ${row.value || ''} | ${row.unit || ''} | ${row.referenceRange || ''} | ${row.flag || 'pending'} | ${row.notes || ''} |`).join('\n');
        const blocks = [header, separator, body];
        if (interpretation.trim()) blocks.push(`\nInterpretation: ${interpretation.trim()}`);
        if (notes.trim()) blocks.push(`\nAdditional Notes: ${notes.trim()}`);
        return blocks.join('\n').trim();
    };
    const serializeTemplateSnapshot = (template: NonNullable<ReturnType<typeof findTemplateForTest>>) =>
        (template.sections || [])
            .map((section) => {
                if (section.type === 'table') {
                    const header = section.table?.columns?.length ? section.table.columns.join(' | ') : '';
                    const body = (section.table?.rows || [])
                        .map(row => row.join(' | '))
                        .join('\n');
                    return `${section.label}:\n${header ? `${header}\n` : ''}${body}`.trim();
                }
                return `${section.label}: ${section.value || ''}`.trim();
            })
            .join('\n\n');
    const parseTemplateSnapshotSections = (snapshot?: string) =>
        String(snapshot || '')
            .split(/\n\s*\n/)
            .map(section => section.trim())
            .filter(Boolean);
    const getAutoShareChannels = (): ResultShareChannel[] => {
        const config = state.hospitalConfig?.integrationConfig;
        const channels: ResultShareChannel[] = ['doctor-dashboard'];
        if (config?.smsEnabled) channels.push('sms');
        if (config?.emailEnabled) channels.push('email');
        if (config?.whatsappEnabled) channels.push('whatsapp');
        if (config?.labLisEnabled) channels.push('lis');
        return channels;
    };
    const buildTemplateDrivenResultDraft = (order: LabOrder) => {
        const template = order.templateId
            ? (state.labTemplates || []).find(t => t.id === order.templateId) || findTemplateForTest(order.testName, order.category)
            : findTemplateForTest(order.testName, order.category);
        if (!template) return null;
        const patient = (state.patients || []).find(p => p.uhid === order.patientUhid);
        const doctor = resolveDoctorStaff(order);
        const replaceTokens = (value: string) =>
            String(value || '').replace(/\{\{(.*?)\}\}/g, (_, token) => {
                const key = String(token || '').trim().toLowerCase();
                if (key === 'patient_name') return patient?.name || '';
                if (key === 'patient_uhid') return order.patientUhid || '';
                if (key === 'ordering_physician') return doctor?.name || '';
                if (key === 'collection_date') return order.date || '';
                if (key === 'collection_time') return order.orderedAt || '';
                if (key === 'diagnosis') return order.provisionalDiagnosis || '';
                return '';
            });
        const blocks = (template.sections || []).map(section => {
            if (section.type === 'table') {
                const columns = section.table?.columns || [];
                const rows = section.table?.rows || [];
                const header = columns.length ? `| ${columns.map(c => replaceTokens(c)).join(' | ')} |` : '';
                const divider = columns.length ? `| ${columns.map(() => '---').join(' | ')} |` : '';
                const body = rows.map(row => `| ${row.map(cell => replaceTokens(cell || '')).join(' | ')} |`).join('\n');
                return `${section.label}:\n${[header, divider, body].filter(Boolean).join('\n')}`.trim();
            }
            return `${section.label}: ${replaceTokens(section.value || '')}`.trim();
        });
        return {
            template,
            report: blocks.filter(Boolean).join('\n\n')
        };
    };
    const buildReportTemplateContext = (order: LabOrder, template?: NonNullable<ReturnType<typeof findTemplateForTest>> | null) => {
        const patient = (state.patients || []).find(p => p.uhid === order.patientUhid || p.id === order.patientId);
        const doctor = resolveDoctorStaff(order);
        return {
            patient_name: patient?.name || '',
            patient_uhid: order.patientUhid || '',
            patient_age: patient?.age ? String(patient.age) : '',
            patient_gender: patient?.gender || '',
            ordering_physician: doctor?.name || order.doctorId || '',
            lab_technician: workflowForm.verifierName || getActorName(),
            sample_type: template?.sections?.find(section => normalizeLabText(section.label) === 'sample type')?.value || '',
            collection_date: order.date || '',
            collection_time: order.orderedAt || '',
            diagnosis: order.provisionalDiagnosis || ''
        };
    };
    const queueResultShare = async (
        order: LabOrder,
        channels: ResultShareChannel[],
        options?: { silent?: boolean; note?: string }
    ) => {
        const uniqueChannels = Array.from(new Set(channels));
        if (!String(order.result || '').trim()) {
            if (!options?.silent) addToast('Enter result before sending', 'error');
            return order;
        }
        if (uniqueChannels.length === 0) {
            if (!options?.silent) addToast('Select at least one delivery channel', 'error');
            return order;
        }
        const actor = getActorName();
        const nowIso = new Date().toISOString();
        const event = {
            id: genId('RSH', state.hospitalConfig?.hospitalCode || 'SR'),
            at: nowIso,
            by: actor,
            channels: uniqueChannels,
            status: 'sent' as const,
            note: options?.note
        };
        const updatedOrder: LabOrder = {
            ...order,
            resultSharedAt: nowIso,
            resultSharedBy: actor,
            resultSharedStatus: 'sent',
            resultSharedChannels: uniqueChannels,
            sharedWithDoctor: uniqueChannels.includes('doctor-dashboard') ? false : order.sharedWithDoctor,
            resultShareLog: [event, ...(order.resultShareLog || [])]
        };
        const savedOrder = await persistUpdatedOrder(updatedOrder);
        if (uniqueChannels.includes('doctor-dashboard')) {
            upsertDoctorNotificationTask(
                savedOrder,
                'result-shared',
                `Result Shared: ${savedOrder.testName}`,
        `Result shared to doctor insights for ${savedOrder.patientUhid}.`,
                savedOrder.criticalResult ? 'High' : 'Medium'
            );
        }
        if (!options?.silent) {
            addToast(`Result sent via ${uniqueChannels.map(channel => RESULT_CHANNEL_LABELS[channel]).join(', ')}`, 'success');
        }
        return savedOrder;
    };
    const getWorkflowStage = (order: LabOrder): LabWorkflowStage | null => {
        if (order.status === 'ordered') return 'collect-sample';
        if (order.status === 'sample-collected') return 'start-processing';
        if (order.status === 'processing') return 'verify-result';
        if (order.status === 'completed') return 'deliver-report';
        return null;
    };
    const getWorkflowStepCopy = (stage: LabWorkflowStage | null) => {
        if (stage === 'collect-sample') return {
            title: 'Collect sample',
            description: 'Enter collector name and sample ID.',
            button: 'Next: Collect Sample'
        };
        if (stage === 'start-processing') return {
            title: 'Start processing',
            description: 'Confirm the sample is ready for testing.',
            button: 'Next: Start Processing'
        };
        if (stage === 'verify-result') return {
            title: 'Fill and verify result',
            description: 'Enter editable parameter values and publish.',
            button: 'Next: Fill Results'
        };
        if (stage === 'deliver-report') return {
            title: 'Deliver report',
            description: 'Share the completed report with doctor/patient.',
            button: 'Next: Deliver Report'
        };
        return {
            title: 'Workflow complete',
            description: 'This report has no pending workflow step.',
            button: 'Workflow Complete'
        };
    };
    const persistUpdatedOrder = async (updated: LabOrder) => {
        const savedOrder = await updateLabOrderRequest(updated.id, updated as unknown as Record<string, unknown>);
        skipNextBackendStateSync();
        dispatch({ type: 'UPDATE_LAB_ORDER', payload: savedOrder });
        if (selectedTest?.id === savedOrder.id) setSelectedTest(savedOrder);
        return savedOrder;
    };
    const saveLabOrderThroughDelivery = async (sourceOrder: LabOrder, finalOrder: LabOrder) => {
        const statusPath: LabOrder['status'][] = ['ordered', 'sample-collected', 'processing', 'completed', 'delivered'];
        const currentIndex = statusPath.indexOf(String(sourceOrder.status || 'ordered') as LabOrder['status']);
        const startIndex = currentIndex >= 0 ? currentIndex : 0;
        let savedOrder: LabOrder = sourceOrder;
        for (let index = startIndex + 1; index < statusPath.length; index += 1) {
            const status = statusPath[index];
            const payload: LabOrder = {
                ...(status === 'completed' || status === 'delivered' ? finalOrder : savedOrder),
                id: savedOrder.id,
                status,
                sampleCollectedAt: savedOrder.sampleCollectedAt || finalOrder.sampleCollectedAt,
                sampleCollectedBy: savedOrder.sampleCollectedBy || finalOrder.sampleCollectedBy,
                accessionNo: savedOrder.accessionNo || finalOrder.accessionNo,
                processingStartedAt: savedOrder.processingStartedAt || finalOrder.processingStartedAt
            };
            savedOrder = await persistUpdatedOrder(payload);
        }
        if (sourceOrder.status === 'delivered') {
            savedOrder = await persistUpdatedOrder(finalOrder);
        }
        return savedOrder;
    };
    const completeAndDeliverOrder = async (order: LabOrder, options?: { result?: string; details?: string; silent?: boolean }) => {
        if (!canUpdate) {
            addToast('You have view-only access for scheduled test actions', 'error');
            return null;
        }
        const nowIso = new Date().toISOString();
        const actor = getActorName();
        const completedOrder: LabOrder = {
            ...order,
            status: 'completed',
            sampleCollectedAt: order.sampleCollectedAt || nowIso,
            sampleCollectedBy: order.sampleCollectedBy || actor,
            accessionNo: order.accessionNo || buildAccessionNo(order),
            processingStartedAt: order.processingStartedAt || nowIso,
            result: String(options?.result || order.result || '').trim() || `${order.testName} result completed`,
            resultDetails: String(options?.details || order.resultDetails || '').trim() || undefined,
            resultEnteredAt: order.resultEnteredAt || nowIso,
            resultVerifiedBy: order.resultVerifiedBy || actor,
            resultVerifiedAt: order.resultVerifiedAt || nowIso,
            sharedWithDoctor: false
        };
        const deliveredOrder: LabOrder = {
            ...completedOrder,
            status: 'delivered',
            deliveredBy: completedOrder.deliveredBy || actor,
            deliveredAt: completedOrder.deliveredAt || nowIso,
            sharedWithDoctor: false
        };
        const savedDeliveredOrder = await saveLabOrderThroughDelivery(order, deliveredOrder);
        const savedOrder = await queueResultShare(
            savedDeliveredOrder,
            getAutoShareChannels(),
            { silent: true, note: 'Auto-shared after workflow delivery' }
        );
        upsertDoctorNotificationTask(
            savedOrder,
            'delivered',
            `Lab Report Delivered: ${savedOrder.testName}`,
            `Delivered report for ${savedOrder.patientUhid}. Please review and acknowledge.`,
            savedOrder.urgency === 'stat' ? 'High' : 'Medium'
        );
        setSelectedTest(savedOrder);
        setActiveTab('history');
        if (!options?.silent) addToast('Workflow completed and moved to Past Services', 'success');
        return savedOrder;
    };
    const openWorkflowModal = (order: LabOrder, forcedStage?: LabWorkflowStage) => {
        if (!canUpdate) {
            addToast('You have view-only access for scheduled test actions', 'error');
            return;
        }
        const stage = forcedStage || getWorkflowStage(order);
        if (!stage) {
            addToast('No pending workflow step for this order', 'info');
            return;
        }
        const linkedTemplate =
            getTemplateById(order.templateId) ||
            findTemplateForTest(order.testName, order.category);
        const structured = parseStructuredPayload(order.resultStructuredData);
        const rows =
            structured?.rows?.length
                ? structured.rows
                : stage === 'verify-result'
                    ? buildRowsFromTemplate(linkedTemplate)
                    : [];

        setWorkflowForm({
            collectorName: order.sampleCollectedBy || getActorName(),
            accessionNo: order.accessionNo || buildAccessionNo(order),
            verifierName: order.resultVerifiedBy || getActorName(),
            deliveredBy: order.deliveredBy || getActorName(),
            templateId: linkedTemplate?.id || order.templateId || '',
            resultSummary: String(order.result || ''),
            resultDetails: structured?.interpretation || String(order.resultDetails || '')
        });
        setResultRows(rows.length ? rows : stage === 'verify-result' ? [createResultRow()] : []);
        setWorkflowTarget(order);
        setForcedWorkflowStage(forcedStage || null);
        setActionMenuOpen(null);
    };
    const openFillResultsModal = (order: LabOrder) => {
        if (!canUpdate) {
            addToast('You have view-only access for scheduled test actions', 'error');
            return;
        }
        const template = order.templateId
            ? getTemplateById(order.templateId) || findTemplateForTest(order.testName, order.category)
            : findTemplateForTest(order.testName, order.category);
        navigate('/labs/templates', {
            state: {
                orderId: order.id,
                patientUhid: order.patientUhid,
                templateId: order.templateId || template?.id || ''
            }
        });
        addToast(template ? `Opening ${template.testName} in Lab Templates` : 'Opening Lab Templates so you can select/map one.', template ? 'success' : 'info');
    };
    const resetUploadDraft = () => {
        setUploadDraft({
            name: '',
            category: 'lab-report',
            sizeLabel: '',
            mimeType: '',
            fileDataUrl: '',
            notes: '',
        });
    };

    const buildUploadNotes = (order: LabOrder) =>
        `Lab order ${order.orderNo || order.id}${order.templateName ? ` | Template: ${order.templateName}` : ''}`;

    const openLabRecordUpload = (order: LabOrder) => {
        if (!canUpdate) {
            addToast('You have view-only access for lab uploads', 'error');
            return;
        }
        const linkedPatient = (state.patients || []).find(p =>
            p.uhid === order.patientUhid || (order.patientId && p.id === order.patientId)
        );
        if (!linkedPatient && !order.patientId) {
            addToast('Patient portfolio is not linked to this lab order.', 'error');
            return;
        }
        setUploadTarget(order);
        setUploadDraft({
            name: `${order.testName || 'Lab'} Report`,
            category: 'lab-report',
            sizeLabel: '',
            mimeType: '',
            fileDataUrl: '',
            notes: buildUploadNotes(order),
        });
    };

    const closeLabRecordUpload = () => {
        if (isUploadingLabDocument) return;
        setUploadTarget(null);
        resetUploadDraft();
    };

    const handleSelectLabDocumentFile = async (file?: File) => {
        if (!file) return;
        try {
            const fileDataUrl = await readFileAsDataUrl(file);
            setUploadDraft(prev => ({
                ...prev,
                name: file.name,
                sizeLabel: bytesToSizeLabel(file.size),
                fileDataUrl,
                mimeType: file.type || 'application/octet-stream',
            }));
        } catch {
            addToast('Failed to read lab record file', 'error');
        }
    };

    const normalizeUploadedDocument = (document: Record<string, unknown>): PatientUploadedDocument => ({
        id: String(document.id || genId('PDOC', state.hospitalConfig.hospitalCode)),
        name: String(document.name || 'Uploaded Document'),
        category: (document.category || 'lab-report') as PatientUploadedDocument['category'],
        sizeLabel: String(document.sizeLabel || '0 B'),
        mimeType: document.mimeType ? String(document.mimeType) : undefined,
        fileDataUrl: document.fileDataUrl ? String(document.fileDataUrl) : undefined,
        fileUrl: document.fileUrl ? String(document.fileUrl) : undefined,
        uploadedOn: String(document.uploadedOn || new Date().toISOString()),
        notes: document.notes ? String(document.notes) : undefined,
    });

    const handleUploadLabRecord = async () => {
        if (!uploadTarget) return;
        if (!uploadDraft.name.trim() || !uploadDraft.fileDataUrl) {
            addToast('Choose a lab record before uploading', 'error');
            return;
        }
        const linkedPatient = (state.patients || []).find(p =>
            p.uhid === uploadTarget.patientUhid || (uploadTarget.patientId && p.id === uploadTarget.patientId)
        );
        const patientId = linkedPatient?.id || uploadTarget.patientId;
        if (!patientId) {
            addToast('Patient portfolio is not linked to this lab order.', 'error');
            return;
        }
        const nextDocument: PatientUploadedDocument = {
            id: genId('PDOC', state.hospitalConfig.hospitalCode),
            name: uploadDraft.name.trim(),
            category: uploadDraft.category,
            sizeLabel: uploadDraft.sizeLabel || '0 B',
            mimeType: uploadDraft.mimeType || 'application/octet-stream',
            fileDataUrl: uploadDraft.fileDataUrl,
            uploadedOn: new Date().toISOString(),
            notes: uploadDraft.notes.trim() || undefined,
        };

        setIsUploadingLabDocument(true);
        try {
            const savedDocument = normalizeUploadedDocument(await addPatientDocument(patientId, nextDocument as unknown as Record<string, unknown>) as Record<string, unknown>);
            if (linkedPatient) {
                skipNextBackendStateSync();
                dispatch({
                    type: 'UPDATE_PATIENT',
                    payload: {
                        ...linkedPatient,
                        uploadedDocuments: [savedDocument, ...(linkedPatient.uploadedDocuments || [])],
                    },
                });
            }
            setUploadTarget(null);
            resetUploadDraft();
            const sharedOrder = await completeAndDeliverOrder({
                ...uploadTarget,
                result: String(uploadTarget.result || '').trim() || `Uploaded result: ${savedDocument.name}`,
                resultDetails: String(uploadTarget.resultDetails || '').trim() || `Uploaded lab result document: ${savedDocument.name}`
            }, { silent: true });
            if (sharedOrder) addToast('Lab result uploaded, delivered, and moved to Past Services', 'success');
        } catch (error) {
            addToast(error instanceof Error ? error.message : 'Unable to upload lab record.', 'error');
        } finally {
            setIsUploadingLabDocument(false);
        }
    };
    const submitWorkflowModal = async () => {
        if (!workflowTarget) return;
        const nowIso = new Date().toISOString();
        const stage = forcedWorkflowStage || getWorkflowStage(workflowTarget);
        if (!stage) {
            setWorkflowTarget(null);
            setForcedWorkflowStage(null);
            return;
        }
        if (stage === 'collect-sample') {
            const collector = workflowForm.collectorName.trim();
            const accessionNo = workflowForm.accessionNo.trim() || buildAccessionNo(workflowTarget);
            if (!collector) {
                addToast('Sample collector name is required', 'error');
                return;
            }
            await persistUpdatedOrder({
                ...workflowTarget,
                status: 'sample-collected',
                accessionNo,
                sampleCollectedBy: collector,
                sampleCollectedAt: nowIso
            });
            addToast('Sample collected and accession recorded', 'success');
        } else if (stage === 'start-processing') {
            if (!workflowTarget.sampleCollectedAt || !workflowTarget.sampleCollectedBy || !workflowTarget.accessionNo) {
                addToast('Sample collection details are incomplete', 'error');
                return;
            }
            await persistUpdatedOrder({
                ...workflowTarget,
                status: 'processing',
                processingStartedAt: nowIso
            });
            addToast('Order moved to processing', 'success');
        } else if (stage === 'verify-result') {
            const summary = workflowForm.resultSummary.trim();
            const interpretation = workflowForm.resultDetails.trim();
            const rowsForSave = resultRows
                .map(row => {
                    const parameter = row.parameter.trim();
                    const value = row.value.trim();
                    const unit = row.unit.trim();
                    const referenceRange = row.referenceRange.trim();
                    const notes = row.notes.trim();
                    const suggested = suggestFlag(value, referenceRange);
                    const normalizedFlag = row.flag === 'pending' ? suggested : row.flag;
                    return createResultRow({
                        ...row,
                        parameter,
                        value,
                        unit,
                        referenceRange,
                        notes,
                        flag: normalizedFlag
                    });
                })
                .filter(row => row.parameter || row.value || row.referenceRange || row.unit || row.notes);
            const existingSummary = String(workflowTarget.result || '').trim();
            const existingDetails = String(workflowTarget.resultDetails || '').trim();
            const effectiveSummary = summary || existingSummary;
            const hasStructuredValues = rowsForSave.some(row => row.parameter && row.value);
            if (!effectiveSummary && !hasStructuredValues && !existingDetails) {
                addToast('Enter at least one parameter value before verification', 'error');
                return;
            }
            const verifier = workflowForm.verifierName.trim();
            if (!verifier) {
                addToast('Verifier name is required', 'error');
                return;
            }
            const linkedTemplate =
                getTemplateById(workflowForm.templateId) ||
                getTemplateById(workflowTarget.templateId) ||
                findTemplateForTest(workflowTarget.testName, workflowTarget.category);
            const abnormalCount = rowsForSave.filter(row => ['low', 'high', 'critical', 'abnormal'].includes(row.flag)).length;
            const computedSummary = effectiveSummary || (rowsForSave.length
                ? `${rowsForSave.length} parameter(s) reported${abnormalCount ? `, ${abnormalCount} abnormal` : ', within range'}`
                : 'Result verified');
            const markdownDetails = rowsForSave.length
                ? buildResultMarkdown(rowsForSave, interpretation, '')
                : existingDetails;
            const payload: StructuredResultPayload = {
                schemaVersion: 1,
                orderId: workflowTarget.id,
                patientUhid: workflowTarget.patientUhid,
                templateId: linkedTemplate?.id || workflowTarget.templateId || undefined,
                templateName: linkedTemplate?.testName || workflowTarget.templateName || undefined,
                rows: rowsForSave,
                templateSections: linkedTemplate
                    ? buildLabReportTemplateSections(linkedTemplate, buildReportTemplateContext(workflowTarget, linkedTemplate))
                    : undefined,
                interpretation,
                notes: '',
                enteredAt: nowIso,
                enteredBy: verifier
            };
            const completedOrder: LabOrder = {
                ...workflowTarget,
                status: 'completed',
                templateId: linkedTemplate?.id || workflowTarget.templateId,
                templateName: linkedTemplate?.testName || workflowTarget.templateName,
                templateVersion: linkedTemplate?.version || workflowTarget.templateVersion,
                templateSnapshot: linkedTemplate ? serializeTemplateSnapshot(linkedTemplate) : workflowTarget.templateSnapshot,
                result: computedSummary || 'Result entered in detailed report',
                resultDetails: markdownDetails || undefined,
                resultStructuredData: JSON.stringify(payload),
                resultStructuredEnteredAt: nowIso,
                resultStructuredEnteredBy: verifier,
                resultEnteredAt: workflowTarget.resultEnteredAt || nowIso,
                resultVerifiedBy: verifier,
                resultVerifiedAt: nowIso,
                sharedWithDoctor: false
            };
            const savedCompletedOrder = workflowTarget.status === 'completed' || workflowTarget.status === 'delivered'
                ? completedOrder
                : await persistUpdatedOrder(completedOrder);
            const deliveredOrder: LabOrder = {
                ...savedCompletedOrder,
                status: 'delivered',
                deliveredBy: verifier,
                deliveredAt: nowIso,
                sharedWithDoctor: false
            };
            const savedOrder = await queueResultShare(
                deliveredOrder,
                getAutoShareChannels(),
                { silent: true, note: 'Auto-shared after result publish' }
            );
            upsertDoctorNotificationTask(
                savedOrder,
                'delivered',
                `Lab Report Delivered: ${savedOrder.testName}`,
                `Published and delivered report for ${savedOrder.patientUhid}. Please review and acknowledge.`,
                savedOrder.urgency === 'stat' ? 'High' : 'Medium'
            );
            setSelectedTest(savedOrder);
            setActiveTab('history');
            addToast('Result published, delivered, and shared', 'success');
        } else if (stage === 'deliver-report') {
            const structured = parseStructuredPayload(workflowTarget.resultStructuredData);
            const hasStructuredContent = !!structured?.rows?.some(row => row.parameter && row.value);
            const hasResultContent = !!String(workflowTarget.result || '').trim() || !!String(workflowTarget.resultDetails || '').trim() || hasStructuredContent;
            if (!hasResultContent || !workflowTarget.resultVerifiedAt) {
                addToast('Verified result is required before delivery', 'error');
                return;
            }
            const deliveredBy = workflowForm.deliveredBy.trim();
            if (!deliveredBy) {
                addToast('Delivery staff name is required', 'error');
                return;
            }
            const updatedOrder: LabOrder = {
                ...workflowTarget,
                status: 'delivered',
                deliveredBy,
                deliveredAt: nowIso,
                sharedWithDoctor: false
            };
            const autoChannels = getAutoShareChannels();
            const deliveredOrder = await queueResultShare(
                updatedOrder,
                autoChannels,
                { silent: true, note: 'Auto-shared after report delivery' }
            );
            upsertDoctorNotificationTask(
                deliveredOrder,
                'delivered',
                `Lab Report Delivered: ${deliveredOrder.testName}`,
                `Delivered report for ${deliveredOrder.patientUhid}. Please review and acknowledge.`,
                deliveredOrder.urgency === 'stat' ? 'High' : 'Medium'
            );
            addToast(`Report delivered and shared via ${autoChannels.map(channel => RESULT_CHANNEL_LABELS[channel]).join(', ')}`, 'success');
        }
        setWorkflowTarget(null);
        setResultRows([]);
        setForcedWorkflowStage(null);
    };

    const openQualityModal = (order: LabOrder, action: LabQualityAction) => {
        setQualityTarget(order);
        setQualityAction(action);
        setQualityNote('');
    };

    const submitQualityAction = async () => {
        if (!qualityTarget || !qualityAction) return;
        const nowIso = new Date().toISOString();
        const actor = getActorName();
        const note = qualityNote.trim();

        if ((qualityAction === 'reject-sample' || qualityAction === 'request-recollection' || qualityAction === 'flag-critical') && !note) {
            addToast('Please provide a reason/note', 'error');
            return;
        }

        let updated: LabOrder = { ...qualityTarget };

        if (qualityAction === 'reject-sample') {
            updated = {
                ...qualityTarget,
                status: 'ordered',
                specimenStatus: 'rejected',
                specimenRejectionReason: note,
                recollectionRequestedAt: nowIso,
                recollectionRequestedBy: actor,
                accessionNo: '',
                sampleCollectedAt: '',
                sampleCollectedBy: '',
                processingStartedAt: '',
                result: '',
                resultEnteredAt: '',
                resultVerifiedAt: '',
                resultVerifiedBy: '',
                deliveredAt: '',
                deliveredBy: ''
            };
            addToast('Sample rejected. Order moved back to ordered for recollection.', 'success');
        } else if (qualityAction === 'request-recollection') {
            updated = {
                ...qualityTarget,
                status: 'ordered',
                specimenStatus: 'recollection-requested',
                specimenRejectionReason: note,
                recollectionRequestedAt: nowIso,
                recollectionRequestedBy: actor,
                accessionNo: '',
                sampleCollectedAt: '',
                sampleCollectedBy: '',
                processingStartedAt: '',
                result: '',
                resultEnteredAt: '',
                resultVerifiedAt: '',
                resultVerifiedBy: '',
                deliveredAt: '',
                deliveredBy: ''
            };
            addToast('Recollection requested. Workflow reset to ordered.', 'success');
        } else if (qualityAction === 'flag-critical') {
            if (!String(qualityTarget.result || '').trim()) {
                addToast('Cannot flag critical alert without a result', 'error');
                return;
            }
            updated = {
                ...qualityTarget,
                criticalResult: true,
                criticalAlertStatus: 'pending',
                criticalAlertAt: nowIso,
                criticalAlertBy: actor,
                criticalAlertNote: note
            };
            upsertDoctorNotificationTask(
                updated,
                'critical',
                `Critical Lab Alert: ${updated.testName}`,
                `Critical result flagged for ${updated.patientUhid}. Immediate clinical review required.`,
                'High'
            );
            addToast('Critical result flagged for urgent follow-up.', 'success');
        } else if (qualityAction === 'ack-critical') {
            updated = {
                ...qualityTarget,
                criticalAlertStatus: 'acknowledged',
                criticalAlertBy: actor,
                criticalAlertAt: nowIso,
                criticalAlertNote: note || qualityTarget.criticalAlertNote || 'Acknowledged'
            };
            addToast('Critical alert acknowledged.', 'success');
        }

        await persistUpdatedOrder(updated);
        setQualityTarget(null);
        setQualityAction(null);
        setQualityNote('');
    };
    const openShareModal = (order: LabOrder) => {
        const defaults = getAutoShareChannels();
        setShareTarget(order);
        setShareNote('');
        setShareChannels({
            'doctor-dashboard': defaults.includes('doctor-dashboard'),
            sms: defaults.includes('sms'),
            email: defaults.includes('email'),
            whatsapp: defaults.includes('whatsapp'),
            lis: defaults.includes('lis')
        });
    };
    const submitShareModal = async () => {
        if (!shareTarget) return;
        const selected = (Object.keys(shareChannels) as ResultShareChannel[]).filter(channel => shareChannels[channel]);
        const updated = await queueResultShare(shareTarget, selected, { note: shareNote.trim() || undefined });
        setShareTarget(null);
        setShareNote('');
        if (updated.id === selectedTest?.id) setSelectedTest(updated);
    };
    const applyTemplateDraftToOrder = async (order: LabOrder) => {
        const draft = buildTemplateDrivenResultDraft(order);
        if (!draft) {
            addToast('No matching template found for this test', 'error');
            return null;
        }
        const structuredRows = buildRowsFromTemplate(draft.template);
        const actor = getActorName();
        const nowIso = new Date().toISOString();
        const templateSections = buildLabReportTemplateSections(draft.template, buildReportTemplateContext(order, draft.template));
        const payload: StructuredResultPayload | null = structuredRows.length || templateSections.length ? {
            schemaVersion: 1,
            orderId: order.id,
            patientUhid: order.patientUhid,
            templateId: draft.template.id,
            templateName: draft.template.testName,
            rows: structuredRows,
            templateSections,
            interpretation: '',
            notes: '',
            enteredAt: nowIso,
            enteredBy: actor
        } : null;
        const summary =
            draft.template.sections
                .map(section => String(section.value || '').trim())
                .find(Boolean) ||
            'Template draft generated. Update values before verification.';
        const updated: LabOrder = {
            ...order,
            templateId: draft.template.id,
            templateName: draft.template.testName,
            templateVersion: draft.template.version,
            templateSnapshot: serializeTemplateSnapshot(draft.template),
            resultDetails: structuredRows.length ? buildResultMarkdown(structuredRows, '', '') : draft.report,
            result: String(order.result || '').trim() || summary,
            resultStructuredData: payload ? JSON.stringify(payload) : order.resultStructuredData,
            resultStructuredEnteredAt: payload ? nowIso : order.resultStructuredEnteredAt,
            resultStructuredEnteredBy: payload ? actor : order.resultStructuredEnteredBy,
            resultEnteredAt: nowIso
        };
        const savedOrder = await persistUpdatedOrder(updated);
        if (workflowTarget?.id === savedOrder.id) {
            setWorkflowTarget(savedOrder);
            if (structuredRows.length) setResultRows(structuredRows);
            setWorkflowForm(prev => ({
                ...prev,
                templateId: draft.template.id,
                resultSummary: String(savedOrder.result || ''),
                resultDetails: ''
            }));
        }
        addToast(structuredRows.length ? 'Template parameters loaded into result table' : 'Template draft applied to result', 'success');
        return savedOrder;
    };
    const upsertResultRow = (rowId: string, patch: Partial<StructuredResultRow>) => {
        setResultRows(prev => prev.map(row => {
            if (row.id !== rowId) return row;
            const nextRow = { ...row, ...patch };
            if (patch.value !== undefined || patch.referenceRange !== undefined) {
                const autoFlag = suggestFlag(nextRow.value, nextRow.referenceRange);
                if (row.flag === 'pending' || row.flag === 'normal' || row.flag === 'low' || row.flag === 'high') {
                    nextRow.flag = autoFlag;
                }
            }
            return nextRow;
        }));
    };
    const addResultRow = () => setResultRows(prev => [...prev, createResultRow()]);
    const removeResultRow = (rowId: string) => setResultRows(prev => prev.length > 1 ? prev.filter(row => row.id !== rowId) : prev);
    const LOINC_OPTIONS = [
        { value: '718-7', label: '718-7 Hemoglobin [Mass/volume] in Blood' },
        { value: '4548-4', label: '4548-4 Hemoglobin A1c/Hemoglobin.total in Blood' },
        { value: '6690-2', label: '6690-2 Leukocytes [#/volume] in Blood' },
        { value: '789-8', label: '789-8 Erythrocytes [#/volume] in Blood' },
        { value: '26515-7', label: '26515-7 Platelets [#/volume] in Blood' },
        { value: '2951-2', label: '2951-2 Sodium [Moles/volume] in Serum' },
        { value: '2823-3', label: '2823-3 Potassium [Moles/volume] in Serum' },
        { value: '1975-2', label: '1975-2 Bilirubin.total [Mass/volume] in Serum' },
        { value: '3094-0', label: '3094-0 Urea nitrogen [Mass/volume] in Serum' },
        { value: '2160-0', label: '2160-0 Creatinine [Mass/volume] in Serum' },
    ];
    const SNOMED_OPTIONS = [
        { value: '104101004', label: '104101004 Hematology test (procedure)' },
        { value: '167422003', label: '167422003 Biochemistry test (procedure)' },
        { value: '1042002', label: '1042002 Blood glucose measurement' },
        { value: '31389004', label: '31389004 Serum cholesterol measurement' },
        { value: '121883007', label: '121883007 Thyroid function test' },
        { value: '365760004', label: '365760004 Urinalysis' },
        { value: '102599005', label: '102599005 Microbiology test' },
    ];

    const computeTariffRate = (item: TariffItem) => {
        const profileRate = Number(item.priceCash ?? item.basePrice ?? 0);
        const markupMultiplier = 1 + (Number(item.markupPercent || 0) / 100);
        const discountMultiplier = 1 - (Number(item.discountPercent || 0) / 100);
        return Number(Math.max(0, profileRate * markupMultiplier * discountMultiplier).toFixed(2));
    };

    const availableTests = useMemo(() => {
        const byKey = new Map<string, LabTestOption>();
        const makeKey = (name: string, category: string) => `${normalizeLabText(name)}::${normalizeLabText(category)}`;
        const addOption = (option: LabTestOption) => {
            const name = String(option.name || '').trim();
            if (!name) return;
            const category = String(option.category || 'General').trim() || 'General';
            const key = makeKey(name, category);
            const synced = syncLabTestOptionWithTemplate({ ...option, name, category }, state.labTemplates || []);
            const existing = byKey.get(key);
            if (!existing) {
                byKey.set(key, synced);
                return;
            }
            byKey.set(key, {
                ...existing,
                ...synced,
                price: existing.price > 0 ? existing.price : synced.price,
                sample: existing.sample !== 'Standard' ? existing.sample : synced.sample,
                templateId: existing.templateId || synced.templateId,
                templateName: existing.templateName || synced.templateName,
                templateVersion: existing.templateVersion || synced.templateVersion
            });
        };

        (state.tariffMaster || [])
            .filter(t => t.category === 'lab' && t.status === 'active')
            .forEach(t => addOption({
                id: t.id,
                name: t.name,
                price: computeTariffRate(t),
                category: t.department || 'General',
                sample: t.sampleType || 'Standard',
                templateId: t.linkedTemplateId,
                templateName: t.linkedTemplateName,
                templateVersion: t.linkedTemplateVersion
            }));

        const templateSuggestions = [
            ...(state.labTemplates || []).filter(template => template.status !== 'retired'),
            ...LAB_TEMPLATE_CATALOG.map((item, index) => ({
                id: `CAT-${index + 1}`,
                testName: item.testName,
                category: item.category,
                sections: item.sections
            }))
        ];

        templateSuggestions.forEach(template => {
            const sampleSection = (template.sections || []).find(section => /sample/i.test(section.label));
            const templateVersion = 'version' in template && typeof template.version === 'number'
                ? template.version
                : undefined;
            addOption({
                id: `TPL-${template.id || template.testName}`,
                name: template.testName,
                price: 0,
                category: template.category || 'General',
                sample: sampleSection?.value || 'Standard',
                templateId: template.id,
                templateName: template.testName,
                templateVersion
            });
        });

        return Array.from(byKey.values()).sort((a, b) => a.name.localeCompare(b.name));
    }, [state.tariffMaster, state.labTemplates]);

    const handleAddTest = (t: any) => {
        if (orderFormTests.find(item => item.id === t.id)) return;
        setOrderFormTests([...orderFormTests, t]);
        setTestSearch('');
    };

    const handleAddTypedTest = () => {
        const name = testSearch.trim();
        if (!name) {
            addToast('Type a test name first', 'error');
            return;
        }
        const id = `MANUAL-LAB-${name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || Date.now()}`;
        if (orderFormTests.some(item => String(item.name || '').trim().toLowerCase() === name.toLowerCase())) {
            setTestSearch('');
            return;
        }
        const manualOption = syncLabTestOptionWithTemplate({
            id,
            name,
            price: 0,
            category: selectedDept === 'all' ? 'General' : selectedDept,
            sample: 'Standard'
        }, state.labTemplates || []);
        handleAddTest(manualOption);
    };

    const removeTest = (id: string) => {
        setOrderFormTests(orderFormTests.filter(t => t.id !== id));
    };

    const handlePatientSelect = (uhid: string) => {
        const typedValue = String(uhid || '').trim();
        setOrderFormUHID(typedValue);
        const normalizedValue = typedValue.toLowerCase();
        const patient = (state.patients || []).find(p =>
            p.uhid.toLowerCase() === normalizedValue ||
            p.name.toLowerCase() === normalizedValue
        );
        if (patient) {
            setOrderFormUHID(patient.uhid);
            setOrderFormPatientName(patient.name);
            const ageLabel = patient.age > 0 ? `${patient.age} Yrs` : 'Age -';
            setOrderFormPatientMeta(`${ageLabel} / ${patient.gender === 'F' ? 'Female' : patient.gender === 'M' ? 'Male' : 'Other'}`);
            setOrderFormPhone(patient.phone);
            if (patient.doctor) {
                const mappedDoctor = findDoctorDirectoryEntry(patient.doctor);
                setOrderFormDoctor(mappedDoctor?.id || patient.doctor);
            }
        } else {
            setOrderFormPatientName(typedValue);
            setOrderFormPatientMeta('');
        }
    };

    const handleSaveTest = () => {
        const basePrice = Number(testForm.basePrice);
        const taxPercent = Number(testForm.taxPercent || 0);
        const tatHours = Number(testForm.tatHours || 0);
        const priceCash = Number(testForm.priceCash ?? testForm.basePrice ?? 0);
        const packagePrice = Number(testForm.packagePrice || 0);
        const hasInvalidRange = testRefRanges.some(row => {
            if (row.minAge !== undefined && row.minAge < 0) return true;
            if (row.maxAge !== undefined && row.maxAge < 0) return true;
            if (row.minAge !== undefined && row.maxAge !== undefined && row.minAge > row.maxAge) return true;
            return false;
        });

        if (!testForm.name?.trim()) {
            addToast('Please add test name', 'error');
            return;
        }
        if (!Number.isFinite(basePrice) || basePrice < 0) {
            addToast('Base price cannot be negative', 'error');
            return;
        }
        if (!Number.isFinite(taxPercent) || taxPercent < 0 || taxPercent > 100) {
            addToast('Tax must be between 0 and 100', 'error');
            return;
        }
        if (!Number.isFinite(tatHours) || tatHours < 0) {
            addToast('TAT hours cannot be negative', 'error');
            return;
        }
        if (
            priceCash < 0 ||
            packagePrice < 0 ||
            Number(testForm.discountPercent || 0) < 0 ||
            Number(testForm.markupPercent || 0) < 0
        ) {
            addToast('Pricing fields cannot be negative', 'error');
            return;
        }
        if (hasInvalidRange) {
            addToast('Reference ranges must have valid age brackets', 'error');
            return;
        }
        const matchedTemplate = findMatchingLabTemplate(
            {
                testName: testForm.name,
                category: testForm.department || 'General'
            },
            state.labTemplates || []
        );
        const syncedTemplate = matchedTemplate || buildLabTemplateFromTariffItem(
            {
                ...testForm,
                department: testForm.department || 'General',
                referenceRange: testForm.referenceRange || '',
                reportingUnit: testForm.reportingUnit || ''
            },
            getActorName()
        );
        if (!matchedTemplate) {
            dispatch({
                type: 'ADD_LAB_TEMPLATE',
                payload: syncedTemplate
            });
        }
        dispatch({
            type: 'ADD_TARIFF_ITEM',
            payload: {
                id: genBusinessCode(
                    (state.tariffMaster || []).map(item => item.id),
                    'TRF',
                    state.hospitalConfig.hospitalCode,
                    { digits: 6 }
                ),
                category: 'lab',
                type: 'fixed',
                taxPercent,
                taxSlab: testForm.taxSlab || '0',
                status: testForm.status || 'active',
                department: testForm.department || 'General',
                name: testForm.name,
                basePrice,
                code: testForm.code || '',
                loincCode: testForm.loincCode || '',
                snomedCode: testForm.snomedCode || '',
                sampleType: testForm.sampleType || 'Standard',
                tatHours,
                fastingRequired: !!testForm.fastingRequired,
                reportingUnit: testForm.reportingUnit || '',
                referenceRange: testForm.referenceRange || '',
                referenceRanges: testRefRanges,
                linkedTemplateId: syncedTemplate.id,
                linkedTemplateName: syncedTemplate.testName,
                linkedTemplateVersion: syncedTemplate.version,
                priceCash,
                packagePrice,
                discountPercent: Number(testForm.discountPercent) || 0,
                markupPercent: Number(testForm.markupPercent) || 0,
                notes: testForm.notes || '',
            } as TariffItem
        });
        addToast(matchedTemplate ? 'Lab test added and linked to template' : 'Lab test added and draft template created', 'success');
        setShowTestForm(false);
        setTestForm({ category: 'lab', type: 'fixed', status: 'active' });
        setTestRefRanges([{ gender: 'All', minAge: undefined, maxAge: undefined, range: '' }]);
    };

    const canSubmitLabOrder = () => {
        const requiresExpectedCollection = orderFormCollectionStatus !== 'pending';
        if (orderFormTests.length === 0) {
            addToast('Please add at least one test', 'error');
            return false;
        }
        if (requiresExpectedCollection && !orderFormExpectedCollection) {
            addToast('Expected collection time is required for this collection mode', 'error');
            return false;
        }
        return true;
    };

    const handleCreateLabOrders = async () => {
        if (isCreatingLabOrders) return;
        if (!canSubmitLabOrder()) return;
        const normalizedPatientRef = String(orderFormUHID || orderFormPatientName).trim().toLowerCase();
        const selectedPatient = (state.patients || []).find(p =>
            p.uhid.toLowerCase() === normalizedPatientRef ||
            p.name.toLowerCase() === normalizedPatientRef
        );
        const resolvedPatientRef = selectedPatient?.uhid || orderFormUHID.trim() || orderFormPatientName.trim() || `LAB-WALKIN-${Date.now()}`;
        const referringDoctor = findDoctorDirectoryEntry(orderFormDoctor);
        const resolvedDoctorId = referringDoctor?.id || orderFormDoctor.trim() || 'Direct';
        const savedOrders: LabOrder[] = [];
        const savedCharges: any[] = [];
        setIsCreatingLabOrders(true);
        try {
            for (const t of orderFormTests) {
                const matchedTemplate = findMatchingLabTemplate(
                    {
                        testName: t.name,
                        category: t.category,
                        templateId: t.templateId
                    },
                    state.labTemplates || []
                );
                const orderPrice = Number(t.price || 0);
                const shouldCreateCharge = orderPrice > 0;
                const savedOrder = await createLabOrder({
                    patientId: selectedPatient?.id,
                    journeyId: selectedPatient?.journeyId,
                    patientUhid: resolvedPatientRef,
                    doctorStaffId: referringDoctor?.staff?.id || referringDoctor?.admin?.staffId || referringDoctor?.id,
                    doctorId: resolvedDoctorId,
                    testName: t.name,
                    category: t.category || 'General',
                    status: 'ordered',
                    urgency: orderFormUrgency,
                    price: orderPrice,
                    billingStatus: shouldCreateCharge ? 'pending' : 'waived',
                    collectionStatus: orderFormCollectionStatus as any,
                    expectedCollection: orderFormExpectedCollection,
                    fasting: orderFormFasting,
                    provisionalDiagnosis: orderFormDiagnosis.trim() || undefined,
                    clinicalNotes: orderFormNotes,
                    patientMeta: orderFormPatientMeta.trim() || undefined,
                    templateId: matchedTemplate?.id,
                    templateName: matchedTemplate?.testName,
                    templateVersion: matchedTemplate?.version,
                    templateSnapshot: matchedTemplate ? serializeTemplateSnapshot(matchedTemplate) : undefined,
                    date: toLocalIsoDate(),
                    orderedAt: new Date().toISOString()
                });
                savedOrders.push(savedOrder);

                if (shouldCreateCharge) {
                    const savedCharge = await createUnbilledCharge({
                        id: genId('CHG'),
                        patientId: selectedPatient?.id,
                        patientUhid: resolvedPatientRef,
                        journeyId: selectedPatient?.journeyId,
                        doctorId: referringDoctor?.staff?.id || referringDoctor?.admin?.staffId || referringDoctor?.id,
                        date: savedOrder.date,
                        description: `Lab Order: ${savedOrder.testName} | Lab Order ID: ${savedOrder.orderNo || savedOrder.id}`,
                        amount: orderPrice,
                        sourceType: 'lab',
                        sourceId: savedOrder.id,
                        status: 'pending'
                    });
                    savedCharges.push(savedCharge);
                }
            }
            if (savedOrders.length > 0) {
                skipNextBackendStateSync(savedOrders.length + savedCharges.length);
                savedOrders.forEach(order => {
                    dispatch({
                        type: 'ADD_LAB_ORDER',
                        payload: order
                    });
                });
                savedCharges.forEach(charge => {
                    dispatch({
                        type: 'ADD_UNBILLED_CHARGE',
                        payload: charge
                    });
                });
            }
            addToast(`${orderFormTests.length} Lab orders created`, 'success');
            void refreshLabOrderPreview();
            setShowOrder(false);
            setOrderFormUHID('');
            setOrderFormPatientName('');
            setOrderFormPatientMeta('');
            setOrderFormPhone('');
            setOrderFormDoctor('');
            setOrderFormDiagnosis('');
            setOrderFormTests([]);
            setOrderFormNotes('');
            setOrderFormCollectionStatus('pending');
            setOrderFormExpectedCollection('');
            setOrderFormFasting(false);
        } catch (error) {
            addToast(error instanceof Error ? error.message : 'Unable to create lab orders.', 'error');
        } finally {
            setIsCreatingLabOrders(false);
        }
    };

    useEffect(() => {
        if (!showOrder) return;
        void refreshLabOrderPreview();
    }, [showOrder]);

    // Developer Layout Controls
    const LAB_WIDTH_TOTAL = 92;
    const LAB_WIDTH_MIN = 7;
    const normalizeLabWidths = (values: number[]) => {
        const safe = values.map(v => Math.max(LAB_WIDTH_MIN, Number(v) || LAB_WIDTH_MIN));
        const sum = safe.reduce((a, b) => a + b, 0) || LAB_WIDTH_TOTAL;
        return safe.map(v => (v / sum) * LAB_WIDTH_TOTAL);
    };
    const isDevMode = false;
    const labWidthTemplates: Record<SvcTab, number[]> = {
        dashboard: [16.2, 16.2, 12.6, 10.8, 9.0, 9.0, 9.0, 9.0],
        today: [16.2, 16.2, 12.6, 10.8, 9.0, 9.0, 9.0, 9.0],
        queue: [16.2, 16.2, 15.0, 11.0, 9.0, 12.0, 12.6],
        history: [16.2, 16.2, 12.6, 10.8, 9.0, 9.0, 9.0, 9.0]
    };
    const labSlNoTemplates: Record<SvcTab, number> = {
        dashboard: 8.0,
        today: 8.0,
        queue: 8.0,
        history: 8.0
    };
    const [columnWidths, setColumnWidths] = useState<number[]>(() => normalizeLabWidths(labWidthTemplates.today));
    const [slNoWidth, setSlNoWidth] = useState<number>(() => labSlNoTemplates.today);
    const widthPct = (v: any) => `${(Number(v) || 0).toFixed(2)}%`;
    const getQueueSlaSnapshot = (order: LabOrder) => {
        const dt = new Date(`${order.date} ${order.orderedAt || '00:00'}`);
        const mins = Number.isFinite(dt.getTime()) ? Math.max(0, Math.round((Date.now() - dt.getTime()) / 60000)) : 0;
        const target = order.urgency === 'stat' ? 30 : order.urgency === 'urgent' ? 60 : 120;
        const ratio = target > 0 ? mins / target : 0;
        if (ratio >= 1) return { label: `SLA Breach (${mins}m)`, tone: 'status-danger' };
        if (ratio >= 0.75) return { label: `Near SLA (${mins}m)`, tone: 'status-warning' };
        return { label: `On Track (${mins}m)`, tone: 'status-success' };
    };
    useEffect(() => {
        setColumnWidths(normalizeLabWidths(labWidthTemplates[activeTab]));
        setSlNoWidth(labSlNoTemplates[activeTab]);
    }, [activeTab]);


    const filtered = (state.labOrders || []).filter(t => {
        const patient = (state.patients || []).find(p => p.uhid === t.patientUhid);
        const searchKey = (search || '').toLowerCase();
        const matchSearch = String(t?.testName || '').toLowerCase().includes(searchKey) ||
            String(patient?.name || '').toLowerCase().includes(searchKey) ||
            String(t?.patientUhid || '').toLowerCase().includes(searchKey);
        const matchStatus = statusFilter === 'all' || t.status === statusFilter;
        return matchSearch && matchStatus;
    });

    const parseLabOrderSortMs = (order: LabOrder) => {
        const combined = `${order.date || ''} ${order.orderedAt || ''}`.trim();
        const parsed = new Date(combined).getTime();
        if (Number.isFinite(parsed)) return parsed;
        const fallback = new Date(order.date || '').getTime();
        return Number.isFinite(fallback) ? fallback : 0;
    };
    const sortedFiltered = [...filtered].sort((a, b) => parseLabOrderSortMs(b) - parseLabOrderSortMs(a));
    const activeOrders = sortedFiltered.filter(isLabOrderTodayItem);
    const queueOrders = sortedFiltered.filter(isLabOrderQueueItem);
    const historyOrders = sortedFiltered.filter(isLabOrderHistoryItem);
    const todaySlice = activeOrders.slice((todayPage - 1) * PER_PAGE, todayPage * PER_PAGE);
    const queueSlice = queueOrders.slice((queuePage - 1) * PER_PAGE, queuePage * PER_PAGE);
    const historySlice = historyOrders.slice((historyPage - 1) * PER_PAGE, historyPage * PER_PAGE);
    const workflowStage = workflowTarget ? (forcedWorkflowStage || getWorkflowStage(workflowTarget)) : null;
    const selectedNextStage = selectedTest ? getWorkflowStage(selectedTest) : null;
    const selectedNextStepCopy = getWorkflowStepCopy(selectedNextStage);
    const selectedPatientName = selectedTest ? (state.patients || []).find(p => p.uhid === selectedTest.patientUhid)?.name || 'Unknown' : '';
    const selectedDoctorName = selectedTest ? resolveDoctorStaff(selectedTest)?.name || (selectedTest.doctorId || 'External') : '';
    useEffect(() => {
        if (!selectedTest) return;
        const timeoutId = window.setTimeout(() => {
            detailsPanelRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }, 0);
        return () => window.clearTimeout(timeoutId);
    }, [selectedTest]);
    useEffect(() => {
        const routeState = (location.state || {}) as { orderId?: string; activeTab?: SvcTab };
        if (routeState.activeTab) setActiveTab(routeState.activeTab);
        if (!routeState.orderId) return;
        const order = (state.labOrders || []).find(candidate => candidate.id === routeState.orderId);
        if (!order) return;
        setSelectedTest(order);
        navigate(location.pathname, { replace: true, state: {} });
    }, [location.pathname, location.state, navigate, state.labOrders]);
    const labTemplateOptions = (state.labTemplates || [])
        .map(template => ({
            value: template.id,
            label: `${template.testName} (${template.category})`
        }))
        .sort((a, b) => a.label.localeCompare(b.label));
    const todayIso = toLocalIsoDate();
    const allOrders = state.labOrders || [];
    const todayOrders = allOrders.filter(o => asIsoDateKey(o.date) === todayIso);
    const todayQueueOrders = todayOrders.filter(isLabOrderQueueItem);
    const todayPending = todayOrders.filter(isLabOrderPending).length;
    const urgentPriorityCount = todayOrders.filter(o => (o.urgency === 'urgent' || o.urgency === 'stat') && isLabOrderPending(o)).length;
    const approvalRequiredCount = todayOrders.filter(o => String(o.result || '').trim() && !isLabOrderVerified(o)).length;
    const sampleReceived = todayOrders.filter(isLabOrderSampleReceived).length;
    const sampleInQueue = todayQueueOrders.length;
    const sampleCollectedCount = todayOrders.filter(o => String(o.status || '').toLowerCase() === 'sample-collected').length;
    const sampleProcessing = todayOrders.filter(isLabOrderBeingProcessed).length;
    const sampleCompleted = todayOrders.filter(isLabOrderReadyToDispatch).length;
    const sampleDelivered = todayOrders.filter(o => String(o.status || '').toLowerCase() === 'delivered').length;
    const sampleTotal = todayOrders.length;
    const avgWaitMinutes = Math.round(average(todayQueueOrders.map(o => toMinutesFromOrder(o))));
    const readyToDispatchCount = sampleCompleted;
    const dispatchedCount = sampleDelivered;
    const riskQueueCount = todayOrders.filter(o => o.urgency === 'stat' || o.urgency === 'urgent').length;
    const criticalPendingCount = todayOrders.filter((o: any) => o?.criticalResult && o?.criticalAlertStatus !== 'acknowledged').length;
    const sampleRecollectRejectedCount = todayOrders.filter((o: any) =>
        o?.specimenStatus === 'recollection-requested' || o?.specimenStatus === 'rejected'
    ).length;
    const walkInsCount = todayOrders.filter(o => !o.patientId).length;
    const scheduledCount = todayOrders.filter(o => !!o.expectedCollection).length;
    const confirmedCount = todayOrders.filter(isLabOrderAccepted).length;
    const visitsTodayCount = walkInsCount + scheduledCount;
    const unbilledCompletedCount = todayOrders.filter(o => isLabOrderHistoryItem(o) && o.billingStatus !== 'billed').length;
    const verificationReadyCount = todayOrders.filter(o =>
        isLabOrderHistoryItem(o) || !!String(o.result || '').trim() || !!String(o.resultDetails || '').trim()
    ).length;
    const verifiedResultsCount = todayOrders.filter(isLabOrderVerified).length;
    const pendingVerificationCount = Math.max(0, verificationReadyCount - verifiedResultsCount);
    if (printTarget) {
        const reportPatient = resolveReportPatient(printTarget);
        const reportDoctor = resolveDoctorStaff(printTarget);
        return (
            <PrintPreviewFrame
                title="Lab Report Preview"
                onClose={() => setPrintTarget(null)}
                onDownloadPdf={() => window.print()}
            >
                <PrintableLabReport
                    order={printTarget}
                    patient={reportPatient}
                    doctorName={reportDoctor?.name || printTarget.doctorId}
                />
            </PrintPreviewFrame>
        );
    }

    return (
        <div className="space-y-4 h-full flex flex-col pb-24">
            <div className="space-y-4 w-full">
                <section>
                {/* Tabs + Actions */}
                <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
                    <div className="overflow-x-auto pb-1 min-w-0 xl:flex-1">
                        <div className="ui-segmented-control min-w-max">
                            {([
              { key: 'dashboard' as SvcTab, label: 'Insights', icon: 'insights' },
                                { key: 'today' as SvcTab, label: "Today's Tests", icon: 'today' },
                                { key: 'queue' as SvcTab, label: 'Scheduled Tests', icon: 'pending_actions' },
                                { key: 'history' as SvcTab, label: 'Past Services', icon: 'history' }
                            ]).map(t => (
                                <button key={t.key} onClick={() => setActiveTab(t.key)}
                                    data-active={activeTab === t.key}
                                    className="ui-segmented-button group">
                                    <span className="material-icons-outlined text-[18px] transition-colors">{t.icon}</span>{t.label}
                                </button>
                            ))}
                        </div>
                    </div>
                    <div className="flex flex-wrap items-center justify-start gap-2 xl:justify-end xl:pl-4">
                            {showAddTest && (
                                <button
                                    onClick={() => { setShowTestForm(true); setTestForm({ category: 'lab', type: 'fixed', status: 'active' }); }}
                                    type="button"
                                    aria-label="Add Lab Test"
                                    title="Add Lab Test"
                                    className="ui-btn ui-btn-accent h-10 px-4 whitespace-nowrap"
                                >
                                    <span className="material-icons-outlined text-sm">add</span>
                                    <span className="text-sm font-semibold">Add Lab Test</span>
                                </button>
                            )}
                            <button
                                onClick={() => navigate('/labs/templates')}
                                className="ui-btn ui-btn-secondary h-10 px-4"
                            >
                                <span className="material-icons-outlined text-lg">article</span>
                                Lab Templates
                            </button>
                            {canCreate && (
                                <button
                                    onClick={() => setShowOrder(true)}
                                    type="button"
                                    aria-label="New Lab Order"
                                    title="New Lab Order"
                                    className="ui-btn ui-btn-accent h-10 px-4 whitespace-nowrap"
                                >
                                    <span className="material-icons-outlined text-lg">add_circle</span>
                                    <span className="text-sm font-semibold">Create Lab Order</span>
                                </button>
                            )}
                        </div>
                </div>

                {activeTab === 'dashboard' && (
                    <div className="mt-4 h-[800px]">
                        <div className="h-full overflow-y-auto">
                            <div className="grid grid-cols-1 xl:grid-cols-12 xl:grid-rows-[312px_auto] gap-3 xl:gap-y-2 items-stretch">
                                <article className="xl:col-span-6 rounded-xl border border-slate-200 bg-white p-4 shadow-[0_12px_30px_-28px_rgba(15,23,42,0.65)] h-[312px] flex flex-col">
                                    <div className="flex items-start justify-between gap-4">
                                        <div>
                                            <div className="flex items-end gap-3">
                                                <h2 className="text-4xl font-black leading-none text-slate-900">{sampleTotal}</h2>
                                                <p className="text-sm font-bold uppercase tracking-wide text-slate-500 pb-1">Today&apos;s Tests</p>
                                            </div>
                                            <div className="mt-2 flex flex-wrap items-center gap-1.5">
                                                <span className="rounded-full bg-blue-50 px-3 py-1 text-xs font-black uppercase tracking-wide text-blue-700">Lab Workflow</span>
                                                <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-black uppercase tracking-wide text-slate-700">{urgentPriorityCount} urgent or stat</span>
                                            </div>
                                        </div>
                                        <div className="h-10 w-10 rounded-xl bg-slate-100 flex items-center justify-center text-blue-600">
                                            <span className="material-icons-outlined">monitor_heart</span>
                                        </div>
                                    </div>
                                    <div className="mt-2 grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm border-y border-slate-100 py-2">
                                        <div className="space-y-1.5">
                                            <div className="flex items-center justify-between"><span className="text-slate-600">Today Pending</span><strong className="text-slate-900 text-xl">{todayPending}</strong></div>
                                            <div className="flex items-center justify-between"><span className="text-slate-600">Sample Recollect / Rejected</span><strong className="text-slate-900 text-xl">{sampleRecollectRejectedCount}</strong></div>
                                        </div>
                                        <div className="space-y-1.5">
                                            <div className="flex items-center justify-between"><span className="text-slate-600">Urgent Priority</span><strong className="text-red-600 text-xl">{urgentPriorityCount}</strong></div>
                                            <div className="flex items-center justify-between"><span className="text-slate-600">Pending Approval</span><strong className="text-slate-900 text-xl">{approvalRequiredCount}</strong></div>
                                        </div>
                                    </div>

                                    <div className="mt-1.5 grid grid-cols-2 lg:grid-cols-4 gap-1.5">
                                        <div className="rounded-lg border border-slate-100 bg-slate-50 px-3 py-1.5 min-h-[66px] flex flex-col justify-between"><p className="text-[10px] font-bold uppercase tracking-wide text-slate-500">Ordered</p><p className="text-base font-black text-slate-800">{sampleInQueue}</p></div>
                                        <div className="rounded-lg border border-slate-100 bg-slate-50 px-3 py-1.5 min-h-[66px] flex flex-col justify-between"><p className="text-[10px] font-bold uppercase tracking-wide text-slate-500">Collected</p><p className="text-base font-black text-slate-800">{sampleCollectedCount}</p></div>
                                        <div className="rounded-lg border border-slate-100 bg-slate-50 px-3 py-1.5 min-h-[66px] flex flex-col justify-between"><p className="text-[10px] font-bold uppercase tracking-wide text-slate-500">Processing</p><p className="text-base font-black text-slate-800">{sampleProcessing}</p></div>
                                        <div className="rounded-lg border border-slate-100 bg-slate-50 px-3 py-1.5 min-h-[66px] flex flex-col justify-between"><p className="text-[10px] font-bold uppercase tracking-wide text-slate-500">Delivered</p><p className="text-base font-black text-slate-800">{sampleDelivered}</p></div>
                                    </div>

                                    <div className="mt-2 border-t border-slate-100 pt-3 text-xs">
                                        <div className="flex items-center justify-between">
                                            <p className="font-bold text-slate-700">Average queue age</p>
                                            <p className="font-black text-slate-900">{avgWaitMinutes}m</p>
                                        </div>
                                        <div className="mt-1 flex items-center justify-between">
                                            <p className="font-semibold text-slate-500">Received into workflow</p>
                                            <p className="font-semibold text-slate-700">{sampleReceived}</p>
                                        </div>
                                    </div>
                                </article>

                                <article className="xl:col-span-6 rounded-xl border border-slate-200 bg-white p-4 shadow-[0_12px_30px_-28px_rgba(15,23,42,0.65)] h-[312px] flex flex-col">
                                    <div className="flex items-start justify-between gap-4">
                                        <div>
                                            <div className="flex items-end gap-3">
                                                <h2 className="text-4xl font-black leading-none text-slate-900">{verificationReadyCount}</h2>
                                                <p className="text-sm font-bold uppercase tracking-wide text-slate-500 pb-1">Results Ready</p>
                                            </div>
                                            <div className="mt-2 flex flex-wrap items-center gap-1.5">
                                                <span className="rounded-full bg-orange-50 px-3 py-1 text-xs font-black uppercase tracking-wide text-orange-600">{criticalPendingCount} critical pending</span>
                                                <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-black uppercase tracking-wide text-slate-700">{unbilledCompletedCount} unbilled complete</span>
                                            </div>
                                        </div>
                                        <div className="h-10 w-10 rounded-xl bg-slate-100 flex items-center justify-center text-rose-500">
                                            <span className="material-icons-outlined">assignment_turned_in</span>
                                        </div>
                                    </div>
                                    <div className="mt-1.5 space-y-1 text-sm border-y border-slate-100 py-2">
                                        <div className="flex items-center justify-between"><span className="text-slate-600">Awaiting Verification</span><strong className="text-slate-900 text-2xl leading-none">{pendingVerificationCount}</strong></div>
                                        <div className="flex items-center justify-between"><span className="text-slate-600">Verified Results</span><strong className="text-slate-900 text-2xl leading-none">{verifiedResultsCount}</strong></div>
                                        <div className="flex items-center justify-between"><span className="text-slate-600">Ready Dispatch</span><strong className="text-slate-900 text-2xl leading-none">{readyToDispatchCount}</strong></div>
                                        <div className="flex items-center justify-between"><span className="text-slate-600">Delivered</span><strong className="text-slate-900 text-2xl leading-none">{dispatchedCount}</strong></div>
                                        <div className="flex items-center justify-between"><span className="text-slate-600">Unbilled Completed</span><strong className="text-slate-900 text-2xl leading-none">{unbilledCompletedCount}</strong></div>
                                    </div>
                                    <div className="mt-2 border-t border-slate-100 pt-3 text-xs">
                                        <div className="flex items-center justify-between">
                                            <p className="font-bold text-slate-700">Verification-ready records</p>
                                            <p className="font-black text-slate-900">{verificationReadyCount}</p>
                                        </div>
                                        <div className="mt-1 flex items-center justify-between">
                                            <p className="font-semibold text-slate-500">Critical alerts awaiting acknowledgement</p>
                                            <p className="font-semibold text-slate-700">{criticalPendingCount}</p>
                                        </div>
                                    </div>
                                </article>

                                <div className="xl:col-span-12 grid grid-cols-1 lg:grid-cols-3 gap-3">
                                    <article className="rounded-xl border border-slate-200 bg-white p-4 h-full flex flex-col">
                                        <div className="flex items-center justify-between">
                                            <h4 className="text-4xl font-black text-slate-900 leading-none">{sampleTotal}</h4>
                                            <span className="material-icons-outlined text-blue-500">labs</span>
                                        </div>
                                        <p className="mt-1 text-2xl font-black text-slate-800">Samples</p>
                                        <div className="mt-3 inline-flex rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-black uppercase tracking-wide text-emerald-700">{riskQueueCount} Priority Queue</div>
                                        <div className="mt-3 space-y-2 text-sm flex-1">
                                            <div className="flex items-center justify-between"><span className="text-slate-600">Received</span><strong className="text-slate-900 text-xl">{sampleReceived}</strong></div>
                                            <div className="flex items-center justify-between"><span className="text-slate-600">In Queue</span><strong className="text-slate-900 text-xl">{sampleInQueue}</strong></div>
                                            <div className="flex items-center justify-between"><span className="text-slate-600">Processing</span><strong className="text-slate-900 text-xl">{sampleProcessing}</strong></div>
                                            <div className="flex items-center justify-between"><span className="text-slate-600">Ready Dispatch</span><strong className="text-slate-900 text-xl">{readyToDispatchCount}</strong></div>
                                        </div>
                                    </article>

                                    <article className="rounded-xl border border-slate-200 bg-white p-4 h-full flex flex-col">
                                        <div className="flex items-center justify-between">
                                            <h4 className="text-4xl font-black text-slate-900 leading-none">{queueOrders.length}</h4>
                                            <span className="material-icons-outlined text-blue-500">event_available</span>
                                        </div>
                                        <p className="mt-1 text-2xl font-black text-slate-800">Bookings</p>
                                        <div className="mt-3 inline-flex rounded-full bg-blue-50 px-2.5 py-0.5 text-[11px] font-black uppercase tracking-wide text-blue-700">{visitsTodayCount} Visits Today</div>
                                        <div className="mt-3 space-y-2 text-sm flex-1">
                                            <div className="flex items-center justify-between"><span className="text-slate-600">Walk-ins</span><strong className="text-slate-900 text-xl">{walkInsCount}</strong></div>
                                            <div className="flex items-center justify-between"><span className="text-slate-600">Scheduled</span><strong className="text-slate-900 text-xl">{scheduledCount}</strong></div>
                                            <div className="flex items-center justify-between"><span className="text-slate-600">Confirmed</span><strong className="text-slate-900 text-xl">{confirmedCount}</strong></div>
                                            <div className="flex items-center justify-between"><span className="text-slate-600">Delivered</span><strong className="text-slate-900 text-xl">{dispatchedCount}</strong></div>
                                        </div>
                                    </article>

                                    <article className="rounded-xl border border-slate-200 bg-white p-4 h-full flex flex-col">
                                        <div className="flex items-center justify-between">
                                            <h4 className="text-4xl font-black text-slate-900 leading-none">{verificationReadyCount}</h4>
                                            <span className="material-icons-outlined text-blue-500">fact_check</span>
                                        </div>
                                        <p className="mt-1 text-2xl font-black text-slate-800">Results & Billing</p>
                                        <div className="mt-3 inline-flex rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-black uppercase tracking-wide text-slate-700">{approvalRequiredCount} pending verify</div>
                                        <div className="mt-3 space-y-2 text-sm flex-1">
                                            <div className="flex items-center justify-between"><span className="text-slate-600">Ready Dispatch</span><strong className="text-slate-900 text-xl">{readyToDispatchCount}</strong></div>
                                            <div className="flex items-center justify-between"><span className="text-slate-600">Verified</span><strong className="text-slate-900 text-xl">{verifiedResultsCount}</strong></div>
                                            <div className="flex items-center justify-between"><span className="text-slate-600">Critical Pending</span><strong className="text-slate-900 text-xl">{criticalPendingCount}</strong></div>
                                            <div className="flex items-center justify-between"><span className="text-slate-600">Unbilled Completed</span><strong className="text-slate-900 text-xl">{unbilledCompletedCount}</strong></div>
                                        </div>
                                    </article>
                                </div>
                            </div>
                        </div>
                    </div>
                )}

                {/* TAB: Today's Tests */}
                {activeTab === 'today' && (
                    <div className="bg-surface-light rounded-xl shadow-sm border border-border-light overflow-hidden flex flex-col mt-4">
                        <div className="h-[64px] px-5 border-b border-border-light flex justify-between items-center">
                            <h3 className="font-bold text-text-main text-lg flex items-center gap-2">
                                <span className="material-icons-outlined text-primary">science</span>
                                Today's Tests
                                <span className="text-xs bg-blue-50 status-text-info font-medium px-2.5 py-1 rounded-full ml-2">{activeOrders.length} found</span>
                            </h3>
                            <div className="relative group w-[250px] md:w-[280px]">
                                <span className="material-icons-outlined absolute left-3.5 top-1/2 -translate-y-1/2 text-[20px] text-text-muted group-hover:text-primary group-focus-within:text-primary transition-colors">search</span>
                                <input
                                    type="text"
                                    value={search}
                                    onChange={(e) => setSearch(e.target.value)}
                                    placeholder="Search lab..."
                                    className="h-10 w-full pl-11 pr-10 bg-white border border-border-light rounded-xl text-sm text-text-main focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary transition-all duration-200"
                                />
                                {search && (
                                    <button
                                        type="button"
                                        aria-label="Clear search"
                                        onClick={() => setSearch('')}
                                        className="absolute right-2 top-1/2 -translate-y-1/2 h-7 w-7 rounded-md text-text-muted hover:text-primary hover:bg-primary/10 transition-colors"
                                    >
                                        <span className="material-icons-outlined text-[16px] leading-none">close</span>
                                    </button>
                                )}
                            </div>
                        </div>
                        <div className="overflow-x-auto overflow-y-visible h-[698px] flex flex-col">
                            <table className="table-unified table-billing-edge w-full text-left text-sm table-fixed min-w-[1000px]">
                                <thead className="bg-gray-50 text-text-muted uppercase text-xs font-semibold tracking-wider h-[48px]">
                                    <tr>
                                        <th
                                            style={{ width: widthPct(slNoWidth) }}
                                            className={`px-5 py-3 text-center slno-header relative group/th select-none`}
                                        >
                                            SL No
                                            {isDevMode && (
                                                <>
                                                    <div className="absolute top-1 left-1/2 -translate-x-1/2 bg-amber-600 text-white text-[10px] px-1.5 rounded font-mono font-bold z-50 shadow-none pointer-events-none whitespace-nowrap min-w-max">
                                                        {slNoWidth.toFixed(1)}%
                                                    </div>
                                                    <div className="absolute right-0 top-0 h-full w-1.5 bg-amber-400 opacity-20 group-hover/th:opacity-100 transition-opacity" />
                                                </>
                                            )}
                                        </th>
                                        {[
                                            { label: 'Test / Lab', align: 'left' },
                                            { label: 'Order No', align: 'left' },
                                            { label: 'Patient', align: 'left' },
                                            { label: 'Doctor', align: 'left' },
                                            { label: 'Date', align: 'left' },
                                            { label: 'Urgency', align: 'center' },
                                            { label: 'Status', align: 'center' },
                                            { label: 'Action', align: 'center' }
                                        ].map((col, i) => (
                                            <th
                                                key={i}
                                                style={{ width: widthPct(columnWidths[i]) }}
                                                className={`px-5 py-3 text-${col.align} relative group/th select-none`}
                                            >
                                                {col.label}
                                                {isDevMode && (
                                                    <>
                                                        <div className="absolute top-1 left-1/2 -translate-x-1/2 bg-amber-600 text-white text-[10px] px-1.5 rounded font-mono font-bold z-50 shadow-none pointer-events-none whitespace-nowrap min-w-max">
                                                            {(columnWidths[i] || 0).toFixed(1)}%
                                                        </div>
                                                        <div className="absolute right-0 top-0 h-full w-1.5 bg-amber-400 opacity-20 group-hover/th:opacity-100 transition-opacity" />
                                                    </>
                                                )}
                                            </th>
                                        ))}
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-border-light">
                                    {todaySlice.map((t, rowIndex) => {
                                        const patient = (state.patients || []).find(p => p.uhid === t.patientUhid);
                                        const doctor = resolveDoctorStaff(t);
                                        return (
                                            <tr key={t.id} className="h-[64px] hover:bg-gray-50 transition-colors">
                                                <td style={{ width: widthPct(slNoWidth) }} className="px-5 py-3 slno-cell">
                                                    {(todayPage - 1) * PER_PAGE + rowIndex + 1}
                                                </td>
                                                <td style={{ width: widthPct(columnWidths[0]) }} className="px-5 py-3 truncate">
                                                    <p className="font-medium text-text-main truncate">{t.testName}</p>
                                                    <p className="text-xs text-text-muted truncate">{t.category}</p>
                                                    <div className="mt-1 flex items-center gap-1">
                                                        {t.specimenStatus === 'rejected' && <span className="px-1.5 py-0.5 rounded text-[9px] font-bold status-warning border border-orange-200">SAMPLE REJECTED</span>}
                                                        {t.specimenStatus === 'recollection-requested' && <span className="px-1.5 py-0.5 rounded text-[9px] font-bold status-warning border border-amber-200">RECOLLECTION</span>}
                                                        {t.criticalResult && t.criticalAlertStatus === 'pending' && <span className="px-1.5 py-0.5 rounded text-[9px] font-bold status-danger border border-red-200">CRITICAL</span>}
                                                        {t.criticalResult && t.criticalAlertStatus === 'acknowledged' && <span className="px-1.5 py-0.5 rounded text-[9px] font-bold status-danger border border-rose-200">CRITICAL ACK</span>}
                                                    </div>
                                                </td>
                                                <td style={{ width: widthPct(columnWidths[1]) }} className="px-5 py-3 font-mono text-xs font-bold text-primary truncate">{t.orderNo || t.id}</td>
                                                <td style={{ width: widthPct(columnWidths[2]) }} className="px-5 py-3 truncate">
                                                    <p className="text-sm text-text-main truncate">{patient?.name || 'Unknown'}</p>
                                                    <p className="text-xs text-text-muted truncate">UHID: {t.patientUhid}</p>
                                                </td>
                                                <td style={{ width: widthPct(columnWidths[3]) }} className="px-5 py-3 text-text-muted text-xs truncate">{doctor?.name || 'External'}</td>
                                                <td style={{ width: widthPct(columnWidths[4]) }} className="px-5 py-3 truncate">
                                                    <p className="text-sm text-text-main truncate">{t.date}</p>
                                                    <p className="text-[11px] text-text-muted truncate">{t.orderedAt}</p>
                                                </td>
                                                <td style={{ width: widthPct(columnWidths[5]) }} className="px-5 py-3 text-center truncate">
                                                    <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[10px] font-medium uppercase border ${getUrgencyStyle(t.urgency).replace('bg-', 'border-').split(' ')[0]} ${getUrgencyStyle(t.urgency)}`}>
                                                        {getUrgencyLabel(t.urgency)}
                                                    </span>
                                                </td>
                                                <td style={{ width: widthPct(columnWidths[6]) }} className="px-5 py-3 text-center truncate">
                                                        <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[10px] font-medium ${getStatusMeta(t.status).color}`}>
                                                            {getStatusMeta(t.status).label}
                                                        </span>
                                                </td>
                                                <td style={{ width: widthPct(columnWidths[7]) }} className="px-5 py-3 text-center overflow-visible">
                                                    <div className="relative inline-block text-left">
                                                        <button onClick={(e) => toggleActionMenu(e, t.id, rowIndex >= Math.max(todaySlice.length - 3, 0))} className="text-gray-400 hover:text-gray-700 p-1.5 rounded-lg hover:bg-gray-100 transition-colors">
                                                            <span className="material-icons-outlined text-[20px]">more_vert</span>
                                                        </button>
                                                        {actionMenuOpen === t.id && (
                                                            <>
                                                                <div className="fixed inset-0 z-[6000]" onClick={(e) => { e.stopPropagation(); setActionMenuOpen(null); }} />
                                                                <div
                                                                    className="fixed z-[6100] bg-white rounded-lg shadow-xl border border-border-light py-1 min-w-[220px]"
                                                                    style={{
                                                                        left: `${actionMenuPosition.left}px`,
                                                                        top: `${actionMenuPosition.top}px`,
                                                                        transform: actionMenuPosition.openUp ? 'translateY(calc(-100% - 6px))' : 'translateY(6px)'
                                                                    }}
                                                                >
                                                                    <button onClick={(e) => { e.stopPropagation(); openTestDetails(t); }} className="w-full flex items-center gap-2.5 px-4 py-2 text-[13px] text-gray-700 hover:bg-gray-50 transition-colors">
                                                                        <span className="material-icons-outlined text-[16px] text-gray-400">visibility</span>View Details
                                                                    </button>
                                                                    {!!String(t.result || '').trim() && (
                                                                        <button
                                                                            onClick={(e) => {
                                                                                e.stopPropagation();
                                                                                openTestDetails(t);
                                                                                setActionMenuOpen(null);
                                                                            }}
                                                                            className="w-full flex items-center gap-2.5 px-4 py-2 text-[13px] status-text-danger hover:bg-red-50 transition-colors"
                                                                        >
                                                                            <span className="material-icons-outlined text-[16px] status-text-danger">notification_important</span>Flag Critical Result
                                                                        </button>
                                                                    )}
                                                                    <div className="border-t border-gray-100 my-1" />
                                                                    <button onClick={(e) => {
                                                                        e.stopPropagation();
                                                                        dispatch({ type: 'DELETE_LAB_ORDER', payload: t.id });
                                                                        dispatch({ type: 'REMOVE_UNBILLED_CHARGE', payload: { sourceId: t.id } });
                                                                        addToast('Order cancelled and charge removed', 'info');
                                                                        setActionMenuOpen(null);
                                                                    }} className="w-full flex items-center gap-2.5 px-4 py-2 text-[13px] status-text-danger hover:bg-red-50 transition-colors">
                                                                        <span className="material-icons-outlined text-[16px]">cancel</span>Cancel Order
                                                                    </button>
                                                                </div>
                                                            </>
                                                        )}
                                                    </div>
                                                </td>
                                            </tr>
                                        );
                                    })}
                                    {todaySlice.length > 0 && todaySlice.length <= 9 && <tr className="flex-1 border-0 border-transparent"></tr>}
                                    {todaySlice.length === 0 && (
                                        <tr>
                                                <td colSpan={9} className="h-[420px] px-6 py-8 text-center align-middle">
                                                <EmptyState
                                                    variant="table"
                                                    icon="science"
                                                    title="No Tests For Today"
                                                    description="There are no active lab tests scheduled for today."
                                                />
                                            </td>
                                        </tr>
                                    )}
                                </tbody>
                            </table>
                        </div>
                        <Pagination page={todayPage} total={activeOrders.length} perPage={PER_PAGE} onChange={setTodayPage} />
                    </div>
                )}

                {/* --- TAB: Scheduled Tests --- */}
                {activeTab === 'queue' && (
                    <div className="bg-surface-light rounded-xl shadow-sm border border-border-light overflow-hidden flex flex-col mt-4">
                        <div className="h-[64px] px-5 border-b border-border-light flex justify-between items-center">
                            <h3 className="font-bold text-text-main text-lg flex items-center gap-2">
                                <span className="material-icons-outlined text-primary">pending_actions</span>
                                Scheduled Tests
                                <span className="text-xs bg-amber-50 status-text-warning font-medium px-2.5 py-1 rounded-full ml-2">{queueOrders.length} found</span>
                            </h3>
                            <div className="flex items-center gap-3">
                                <div className="relative group w-[250px] md:w-[280px]">
                                    <span className="material-icons-outlined absolute left-3.5 top-1/2 -translate-y-1/2 text-[20px] text-text-muted group-hover:text-primary group-focus-within:text-primary transition-colors">search</span>
                                    <input
                                        type="text"
                                        value={search}
                                        onChange={(e) => setSearch(e.target.value)}
                                        placeholder="Search queue..."
                                        className="h-10 w-full pl-11 pr-10 bg-white border border-border-light rounded-xl text-sm text-text-main focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary transition-all duration-200"
                                    />
                                    {search && (
                                        <button
                                            type="button"
                                            aria-label="Clear search"
                                            onClick={() => setSearch('')}
                                            className="absolute right-2 top-1/2 -translate-y-1/2 h-7 w-7 rounded-md text-text-muted hover:text-primary hover:bg-primary/10 transition-colors"
                                        >
                                            <span className="material-icons-outlined text-[16px] leading-none">close</span>
                                        </button>
                                    )}
                                </div>
                                <span className="text-xs status-info font-medium px-2.5 py-1 rounded-full border border-blue-200">
                                    {queueOrders.filter(o => getQueueSlaSnapshot(o).tone === 'status-danger').length} breach
                                </span>
                            </div>
                        </div>
                        <div className="overflow-x-auto overflow-y-visible h-[698px] flex flex-col">
                            <table className="table-unified table-billing-edge w-full text-left text-sm table-fixed min-w-[980px]">
                                <thead className="bg-gray-50 text-text-muted uppercase text-xs font-semibold tracking-wider h-[48px]">
                                    <tr>
                                        <th
                                            style={{ width: widthPct(slNoWidth) }}
                                            className={`px-5 py-3 text-center slno-header relative group/th select-none`}
                                        >
                                            SL No
                                            {isDevMode && (
                                                <>
                                                    <div className="absolute top-1 left-1/2 -translate-x-1/2 bg-amber-600 text-white text-[10px] px-1.5 rounded font-mono font-bold z-50 shadow-none pointer-events-none whitespace-nowrap min-w-max">
                                                        {slNoWidth.toFixed(1)}%
                                                    </div>
                                                    <div className="absolute right-0 top-0 h-full w-1.5 bg-amber-400 opacity-20 group-hover/th:opacity-100 transition-opacity" />
                                                </>
                                            )}
                                        </th>
                                        {[ 
                                            { label: 'Order No', align: 'left' },
                                            { label: 'Patient', align: 'left' },
                                            { label: 'Test / Lab', align: 'left' },
                                            { label: 'Ordered', align: 'left' },
                                            { label: 'Urgency', align: 'center' },
                                            { label: 'SLA', align: 'center' },
                                            { label: 'Action', align: 'center' }
                                        ].map((col, i) => (
                                            <th
                                                key={i}
                                                style={{ width: widthPct(columnWidths[i]) }}
                                                className={`px-5 py-3 text-${col.align} relative group/th select-none`}
                                            >
                                                {col.label}
                                                {isDevMode && (
                                                    <>
                                                        <div className="absolute top-1 left-1/2 -translate-x-1/2 bg-amber-600 text-white text-[10px] px-1.5 rounded font-mono font-bold z-50 shadow-none pointer-events-none whitespace-nowrap min-w-max">
                                                            {(columnWidths[i] || 0).toFixed(1)}%
                                                        </div>
                                                        <div className="absolute right-0 top-0 h-full w-1.5 bg-amber-400 opacity-20 group-hover/th:opacity-100 transition-opacity" />
                                                    </>
                                                )}
                                            </th>
                                        ))}
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-border-light">
                                    {queueSlice.map((t, rowIndex) => {
                                        const patient = (state.patients || []).find(p => p.uhid === t.patientUhid);
                                        const sla = getQueueSlaSnapshot(t);
                                        return (
                                            <tr key={t.id} className="h-[64px] hover:bg-gray-50 transition-colors">
                                            <td style={{ width: widthPct(slNoWidth) }} className="px-5 py-3 slno-cell">
                                                {(queuePage - 1) * PER_PAGE + rowIndex + 1}
                                            </td>
                                                <td style={{ width: widthPct(columnWidths[0]) }} className="px-5 py-3 font-mono text-xs font-bold text-primary truncate">{t.orderNo || t.id}</td>
                                                <td style={{ width: widthPct(columnWidths[1]) }} className="px-5 py-3 truncate">
                                                    <p className="text-sm text-text-main truncate">{patient?.name || 'Unknown'}</p>
                                                    <p className="text-xs text-text-muted truncate">UHID: {t.patientUhid}</p>
                                                </td>
                                                <td style={{ width: widthPct(columnWidths[2]) }} className="px-5 py-3 truncate">
                                                    <p className="font-medium text-text-main truncate">{t.testName}</p>
                                                    <p className="text-xs text-text-muted truncate">{t.category}</p>
                                                </td>
                                                <td style={{ width: widthPct(columnWidths[3]) }} className="px-5 py-3 text-text-muted text-xs">
                                                    <p>{t.date}</p>
                                                    <p className="text-[11px]">{t.orderedAt}</p>
                                                </td>
                                                <td style={{ width: widthPct(columnWidths[4]) }} className="px-5 py-3 text-center">
                                                    <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[10px] font-medium uppercase border ${getUrgencyStyle(t.urgency).replace('bg-', 'border-').split(' ')[0]} ${getUrgencyStyle(t.urgency)}`}>
                                                        {getUrgencyLabel(t.urgency)}
                                                    </span>
                                                </td>
                                                <td style={{ width: widthPct(columnWidths[5]) }} className="px-5 py-3 text-center">
                                                    <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase border ${sla.tone}`}>
                                                        {sla.label}
                                                    </span>
                                                </td>
                                                <td style={{ width: widthPct(columnWidths[6]) }} className="px-5 py-3 text-center">
                                                    {canUpdate ? (
                                                        <div className="flex items-center justify-center gap-2">
                                                            {t.status === 'ordered' && !t.acceptedAt && (
                                                                <>
                                                                    <button
                                                                        onClick={() => {
                                                                            const updated = { ...t, acceptedAt: new Date().toISOString(), acceptedBy: getActorName() };
                                                                            persistUpdatedOrder(updated as any);
                                                                            addToast('Order accepted', 'success');
                                                                        }}
                                                                        className="px-2 py-1.5 rounded-lg bg-emerald-600 text-white text-[10px] font-bold hover:bg-emerald-700 shadow-sm transition-all active:scale-95"
                                                                    >
                                                                        ACCEPT
                                                                    </button>
                                                                </>
                                                            )}
                                                            {(t.status !== 'ordered' || t.acceptedAt) && (
                                                                <button
                                                                    onClick={() => openFillResultsModal(t)}
                                                                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-primary text-white text-[11px] font-semibold hover:bg-primary-dark transition-colors shadow-sm"
                                                                >
                                                                    <span className="material-icons-outlined text-[14px]">edit_note</span>
                                                                    Fill Results
                                                                </button>
                                                            )}
                                                        </div>
                                                    ) : (
                                                        <span className="inline-flex items-center px-3 py-1.5 rounded-lg text-[10px] font-bold uppercase tracking-wider bg-slate-100 text-slate-500 border border-slate-200">
                                                            View Only
                                                        </span>
                                                    )}
                                                </td>
                                            </tr>
                                        );
                                    })}
                                    {queueSlice.length === 0 && (
                                        <tr>
                                                <td colSpan={8} className="h-[420px] px-6 py-8 text-center align-middle">
                                                <EmptyState
                                                    variant="table"
                                                    icon="pending_actions"
                                                    title="No Scheduled Tests"
                                                    description="There are no pending scheduled lab tests waiting to be processed."
                                                />
                                            </td>
                                        </tr>
                                    )}
                                </tbody>
                            </table>
                        </div>
                        <Pagination page={queuePage} total={queueOrders.length} perPage={PER_PAGE} onChange={setQueuePage} />
                    </div>
                )}

                {/* TAB: Past Services */}
                {activeTab === 'history' && (
                    <div className="bg-surface-light rounded-xl shadow-sm border border-border-light overflow-hidden flex flex-col mt-4">
                        <div className="h-[64px] px-5 border-b border-border-light flex justify-between items-center">
                            <h3 className="font-bold text-text-main text-lg flex items-center gap-2">
                                <span className="material-icons-outlined text-primary">history</span>
                                Past Services
                                <span className="text-xs bg-blue-50 status-text-info font-medium px-2.5 py-1 rounded-full ml-2">{historyOrders.length} found</span>
                            </h3>
                            <div className="flex flex-wrap gap-2 items-center justify-end">
                                <div className="relative group w-[250px] md:w-[280px]">
                                    <span className="material-icons-outlined absolute left-3.5 top-1/2 -translate-y-1/2 text-[20px] text-text-muted group-hover:text-primary group-focus-within:text-primary transition-colors">search</span>
                                    <input
                                        type="text"
                                        value={search}
                                        onChange={(e) => setSearch(e.target.value)}
                                        placeholder="Search lab..."
                                        className="h-10 w-full pl-11 pr-10 bg-white border border-border-light rounded-xl text-sm text-text-main focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary transition-all duration-200"
                                    />
                                    {search && (
                                        <button
                                            type="button"
                                            aria-label="Clear search"
                                            onClick={() => setSearch('')}
                                            className="absolute right-2 top-1/2 -translate-y-1/2 h-7 w-7 rounded-md text-text-muted hover:text-primary hover:bg-primary/10 transition-colors"
                                        >
                                            <span className="material-icons-outlined text-[16px] leading-none">close</span>
                                        </button>
                                    )}
                                </div>
                            </div>
                        </div>
                        <div className="overflow-x-auto overflow-y-visible h-[698px] flex flex-col">
                            <table className="table-unified table-billing-edge w-full text-left text-sm table-fixed min-w-[1000px]">
                                <thead className="bg-gray-50 text-text-muted uppercase text-xs font-semibold tracking-wider h-[48px]">
                                    <tr>
                                        <th
                                            style={{ width: widthPct(slNoWidth) }}
                                            className={`px-5 py-3 text-center slno-header relative group/th select-none`}
                                        >
                                            SL No
                                            {isDevMode && (
                                                <>
                                                    <div className="absolute top-1 left-1/2 -translate-x-1/2 bg-amber-600 text-white text-[10px] px-1.5 rounded font-mono font-bold z-50 shadow-none pointer-events-none whitespace-nowrap min-w-max">
                                                        {slNoWidth.toFixed(1)}%
                                                    </div>
                                                    <div className="absolute right-0 top-0 h-full w-1.5 bg-amber-400 opacity-20 group-hover/th:opacity-100 transition-opacity" />
                                                </>
                                            )}
                                        </th>
                                        {[
                                            { label: 'Test / Lab', align: 'left' },
                                            { label: 'Order No', align: 'left' },
                                            { label: 'Patient', align: 'left' },
                                            { label: 'Doctor', align: 'left' },
                                            { label: 'Date', align: 'left' },
                                            { label: 'Urgency', align: 'center' },
                                            { label: 'Status', align: 'center' },
                                            { label: 'Action', align: 'center' }
                                        ].map((col, i) => (
                                            <th
                                                key={i}
                                                style={{ width: widthPct(columnWidths[i]) }}
                                                className={`px-5 py-3 text-${col.align} relative group/th select-none`}
                                            >
                                                {col.label}
                                                {isDevMode && (
                                                    <>
                                                        <div className="absolute top-1 left-1/2 -translate-x-1/2 bg-amber-600 text-white text-[10px] px-1.5 rounded font-mono font-bold z-50 shadow-none pointer-events-none whitespace-nowrap min-w-max">
                                                            {(columnWidths[i] || 0).toFixed(1)}%
                                                        </div>
                                                        <div className="absolute right-0 top-0 h-full w-1.5 bg-amber-400 opacity-20 group-hover/th:opacity-100 transition-opacity" />
                                                    </>
                                                )}
                                            </th>
                                        ))}
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-border-light">
                                    {historySlice.map((t, rowIndex) => {
                                        const patient = (state.patients || []).find(p => p.uhid === t.patientUhid);
                                    const doctor = resolveDoctorStaff(t);
                                        return (
                                            <tr key={t.id} className="h-[64px] hover:bg-gray-50 transition-colors">
                                                <td style={{ width: widthPct(slNoWidth) }} className="px-5 py-3 slno-cell">
                                                    {(historyPage - 1) * PER_PAGE + rowIndex + 1}
                                                </td>
                                                <td style={{ width: widthPct(columnWidths[0]) }} className="px-5 py-3 truncate">
                                                    <p className="text-text-main font-medium truncate">{t.testName}</p>
                                                    <p className="text-xs text-text-muted truncate">{t.category}</p>
                                                    <div className="mt-1 flex items-center gap-1">
                                                        {t.specimenStatus === 'rejected' && <span className="px-1.5 py-0.5 rounded text-[9px] font-bold status-warning border border-orange-200">SAMPLE REJECTED</span>}
                                                        {t.specimenStatus === 'recollection-requested' && <span className="px-1.5 py-0.5 rounded text-[9px] font-bold status-warning border border-amber-200">RECOLLECTION</span>}
                                                        {t.criticalResult && t.criticalAlertStatus === 'pending' && <span className="px-1.5 py-0.5 rounded text-[9px] font-bold status-danger border border-red-200">CRITICAL</span>}
                                                        {t.criticalResult && t.criticalAlertStatus === 'acknowledged' && <span className="px-1.5 py-0.5 rounded text-[9px] font-bold status-danger border border-rose-200">CRITICAL ACK</span>}
                                                    </div>
                                                </td>
                                                <td style={{ width: widthPct(columnWidths[1]) }} className="px-5 py-3 font-mono text-xs font-bold text-primary truncate">{t.orderNo || t.id}</td>
                                                <td style={{ width: widthPct(columnWidths[2]) }} className="px-5 py-3 truncate">
                                                    <p className="text-text-main truncate">{patient?.name}</p>
                                                    <p className="text-[11px] text-text-muted truncate">UHID: {t.patientUhid}</p>
                                                </td>
                                                <td style={{ width: widthPct(columnWidths[3]) }} className="px-5 py-3 text-text-muted text-xs truncate">{doctor?.name}</td>
                                                <td style={{ width: widthPct(columnWidths[4]) }} className="px-5 py-3 truncate">
                                                    <p className="text-sm text-text-main truncate">{t.date}</p>
                                                    <p className="text-[11px] text-text-muted truncate">{t.orderedAt}</p>
                                                </td>
                                                <td style={{ width: widthPct(columnWidths[5]) }} className="px-5 py-3 text-center truncate">
                                                    <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[10px] font-medium uppercase border ${getUrgencyStyle(t.urgency).replace('bg-', 'border-').split(' ')[0]} ${getUrgencyStyle(t.urgency)}`}>
                                                        {getUrgencyLabel(t.urgency)}
                                                    </span>
                                                </td>
                                                <td style={{ width: widthPct(columnWidths[6]) }} className="px-5 py-3 text-center truncate">
                                                        <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[10px] font-medium ${getStatusMeta(t.status).color}`}>
                                                            {getStatusMeta(t.status).label}
                                                        </span>
                                                </td>
                                                <td style={{ width: widthPct(columnWidths[7]) }} className="px-5 py-3 text-center overflow-visible">
                                                    <div className="relative inline-block text-left">
                                                        <button onClick={(e) => toggleActionMenu(e, t.id, rowIndex >= Math.max(historySlice.length - 3, 0))} className="text-gray-400 hover:text-gray-700 p-1.5 rounded-lg hover:bg-gray-100 transition-colors">
                                                            <span className="material-icons-outlined text-[20px]">more_vert</span>
                                                        </button>
                                                        {actionMenuOpen === t.id && (
                                                            <>
                                                                <div className="fixed inset-0 z-[6000]" onClick={(e) => { e.stopPropagation(); setActionMenuOpen(null); }} />
                                                                <div
                                                                    className="fixed z-[6100] bg-white rounded-lg shadow-xl border border-border-light py-1 min-w-[220px]"
                                                                    style={{
                                                                        left: `${actionMenuPosition.left}px`,
                                                                        top: `${actionMenuPosition.top}px`,
                                                                        transform: actionMenuPosition.openUp ? 'translateY(calc(-100% - 6px))' : 'translateY(6px)'
                                                                    }}
                                                                >
                                                                    <button onClick={(e) => { e.stopPropagation(); openTestDetails(t); }} className="w-full flex items-center gap-2.5 px-4 py-2 text-[13px] text-gray-700 hover:bg-gray-50 transition-colors">
                                                                        <span className="material-icons-outlined text-[16px] text-gray-400">visibility</span>View Details
                                                                    </button>
                                                                    <button onClick={(e) => { e.stopPropagation(); setPrintTarget(t); setActionMenuOpen(null); }} className="w-full flex items-center gap-2.5 px-4 py-2 text-[13px] text-gray-700 hover:bg-gray-50 transition-colors">
                                                                        <span className="material-icons-outlined text-[16px] text-gray-400">description</span>Print Report
                                                                    </button>
                                                                    <button onClick={(e) => { e.stopPropagation(); handleDownloadLabReportPdf(t); setActionMenuOpen(null); }} className="w-full flex items-center gap-2.5 px-4 py-2 text-[13px] text-primary hover:bg-primary-light transition-colors">
                                                                        <span className="material-icons-outlined text-[16px] text-primary">picture_as_pdf</span>Download PDF
                                                                    </button>
                                                                    <button onClick={(e) => { e.stopPropagation(); setActionMenuOpen(null); }} className="w-full flex items-center gap-2.5 px-4 py-2 text-[13px] text-gray-700 hover:bg-gray-50 transition-colors">
                                                                        <span className="material-icons-outlined text-[16px] text-gray-400">payments</span>Reprint Receipt
                                                                    </button>
                                                                </div>
                                                            </>
                                                        )}
                                                    </div>
                                                </td>
                                            </tr>
                                        );
                                    })}
                                    {historySlice.length > 0 && historySlice.length <= 9 && <tr className="flex-1 border-0 border-transparent"></tr>}
                                    {historySlice.length === 0 && (
                                        <tr>
                                                <td colSpan={9} className="h-[420px] px-6 py-8 text-center align-middle">
                                                <EmptyState
                                                    variant="table"
                                                    icon="history"
                                                    title="No History"
                                                    description="No past records found for the selected period."
                                                />
                                            </td>
                                        </tr>
                                    )}
                                </tbody>
                            </table>
                        </div>
                        <Pagination page={historyPage} total={historyOrders.length} perPage={PER_PAGE} onChange={setHistoryPage} />
                    </div>
                )}

                </section>

                {/* Test Detail with Workflow */}
                {selectedTest && (
            <div ref={detailsPanelRef} className="bg-surface-light rounded-xl shadow-none border border-border-light p-5 relative">
                        <button onClick={() => setSelectedTest(null)} className="absolute top-4 right-4 p-1 rounded-full hover:bg-gray-100 text-text-muted"><span className="material-icons-outlined">close</span></button>
                        <div className="pr-10">
                            <p className="text-xs font-semibold uppercase tracking-wide text-primary">Lab order</p>
                            <h3 className="mt-1 text-xl font-bold text-text-main">{selectedTest.testName}</h3>
                            <p className="mt-1 text-sm text-text-muted">
                                {selectedPatientName} · {selectedDoctorName} · Ordered {selectedTest.orderedAt || selectedTest.date}
                            </p>
                        </div>
                        <div className="mt-4 grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_320px] gap-4">
                            <div className="rounded-lg border border-border-light bg-white p-4">
                                <div className="flex items-start justify-between gap-4">
                                    <div>
                                        <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Current step</p>
                                        <p className="mt-1 text-lg font-bold text-text-main">{selectedNextStepCopy.title}</p>
                                        <p className="mt-1 text-sm text-text-muted">{selectedNextStepCopy.description}</p>
                                    </div>
                                    <span className={`shrink-0 rounded-full px-3 py-1 text-xs font-semibold ${getStatusMeta(selectedTest.status).color}`}>
                                        {getStatusMeta(selectedTest.status).label}
                                    </span>
                                </div>
                                <div className="mt-4 grid grid-cols-2 sm:grid-cols-4 gap-2">
                                    {Object.entries(statusFlow).map(([key, s]) => {
                                        const current = getStatusMeta(selectedTest.status).step;
                                        const active = s.step <= current;
                                        const isNext = s.step === current + 1;
                                        return (
                                            <div key={key} className={`rounded-lg border p-3 ${active ? 'border-primary/30 bg-primary-light' : isNext ? 'border-amber-200 bg-amber-50' : 'border-slate-200 bg-slate-50'}`}>
                                                <div className={`h-7 w-7 rounded-full flex items-center justify-center text-xs font-bold ${active ? 'bg-primary text-white' : isNext ? 'bg-amber-500 text-white' : 'bg-slate-200 text-slate-500'}`}>
                                                    {active ? <span className="material-icons-outlined text-sm">check</span> : s.step}
                                                </div>
                                                <p className="mt-2 text-xs font-semibold text-text-main">{s.label}</p>
                                            </div>
                                        );
                                    })}
                                </div>
                                <div className="mt-4 flex flex-wrap gap-2">
                                    {selectedNextStage === 'verify-result' ? (
                                        <>
                                            <button
                                                type="button"
                                                onClick={() => openFillResultsModal(selectedTest)}
                                                className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2.5 text-sm font-semibold text-white hover:bg-primary-dark"
                                            >
                                                <span className="material-icons-outlined text-lg">edit_note</span>Fill Results
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() => openLabRecordUpload(selectedTest)}
                                                className="inline-flex items-center gap-2 rounded-lg border border-cyan-200 bg-cyan-50 px-4 py-2.5 text-sm font-semibold text-cyan-700 hover:bg-cyan-100"
                                            >
                                                <span className="material-icons-outlined text-lg">upload_file</span>Upload Results
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() => void completeAndDeliverOrder(selectedTest)}
                                                className="inline-flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm font-semibold text-emerald-700 hover:bg-emerald-100"
                                            >
                                                <span className="material-icons-outlined text-lg">done_all</span>Complete & Deliver
                                            </button>
                                        </>
                                    ) : (
                                        <button
                                            type="button"
                                            disabled={!selectedNextStage}
                                            onClick={() => openWorkflowModal(selectedTest)}
                                            className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2.5 text-sm font-semibold text-white hover:bg-primary-dark disabled:cursor-not-allowed disabled:bg-slate-300"
                                        >
                                            <span className="material-icons-outlined text-lg">arrow_forward</span>{selectedNextStepCopy.button}
                                        </button>
                                    )}
                                </div>
                            </div>
                            <div className="rounded-lg border border-border-light bg-gray-50 p-4">
                                <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Quick details</p>
                                <div className="mt-3 space-y-3 text-sm">
                                    <div>
                                        <p className="text-xs text-text-muted">Accession</p>
                                        <p className="font-semibold text-text-main">{selectedTest.accessionNo || 'Not assigned'}</p>
                                    </div>
                                    <div>
                                        <p className="text-xs text-text-muted">Template</p>
                                        <p className="font-semibold text-text-main">{selectedTest.templateName || 'No template linked'}</p>
                                    </div>
                                </div>
                            </div>
                        </div>
                        {selectedTest.criticalResult && (
                            <div className={`mt-4 rounded-lg border p-4 ${selectedTest.criticalAlertStatus === 'acknowledged' ? 'bg-rose-50 border-rose-200' : 'bg-red-50 border-red-200'}`}>
                                <div className="flex items-center justify-between gap-3">
                                    <div>
                                        <p className={`text-xs font-bold uppercase ${selectedTest.criticalAlertStatus === 'acknowledged' ? 'text-rose-700' : 'status-text-danger'}`}>
                                            Critical Result {selectedTest.criticalAlertStatus === 'acknowledged' ? '(Acknowledged)' : '(Pending)'}
                                        </p>
                                        <p className={`text-sm mt-1 ${selectedTest.criticalAlertStatus === 'acknowledged' ? 'text-rose-800' : 'text-red-800'}`}>
                                            {selectedTest.criticalAlertNote || 'Critical value requires urgent clinical follow-up.'}
                                        </p>
                                        <p className="text-[11px] text-slate-600 mt-1">
                                            {selectedTest.criticalAlertBy || 'Unknown'}{selectedTest.criticalAlertAt ? `  |  ${new Date(selectedTest.criticalAlertAt).toLocaleString()}` : ''}
                                        </p>
                                    </div>
                                    {selectedTest.criticalAlertStatus !== 'acknowledged' && (
                                        <button onClick={() => openQualityModal(selectedTest, 'ack-critical')} className="px-3 py-2 rounded-lg bg-rose-600 text-white text-xs font-semibold hover:bg-rose-700">
                                            Acknowledge
                                        </button>
                                    )}
                                </div>
                            </div>
                        )}
                        <div className="mt-4 flex flex-wrap justify-end gap-3">
                            {!!String(selectedTest.result || '').trim() && !selectedTest.criticalResult && (
                                <button onClick={() => openQualityModal(selectedTest, 'flag-critical')} className="px-5 py-2.5 bg-red-600 text-white text-sm font-semibold rounded-lg hover:bg-red-700 flex items-center gap-2 transition-all">
                                    <span className="material-icons-outlined text-lg">notification_important</span>Flag Critical
                                </button>
                            )}
                            {hasLabResultContent(selectedTest) && (
                                <button
                                    onClick={() => openShareModal(selectedTest)}
                                    className="px-5 py-2.5 bg-emerald-600 text-white text-sm font-semibold rounded-lg hover:bg-emerald-700 flex items-center gap-2 transition-all"
                                >
                                    <span className="material-icons-outlined text-lg">send</span>Send Result
                                </button>
                            )}
                            {hasLabResultContent(selectedTest) && (
                                <>
                                    <button onClick={() => setPrintTarget(selectedTest)} className="px-5 py-2.5 bg-white border border-border-light text-text-main text-sm font-semibold rounded-lg hover:bg-gray-50 flex items-center gap-2 transition-all">
                                        <span className="material-icons-outlined text-lg">print</span>Print Report
                                    </button>
                                    <button onClick={() => handleDownloadLabReportPdf(selectedTest)} className="px-5 py-2.5 bg-primary-light border border-primary/20 text-primary text-sm font-semibold rounded-lg hover:bg-primary/10 flex items-center gap-2 transition-all">
                                        <span className="material-icons-outlined text-lg">picture_as_pdf</span>Download PDF
                                    </button>
                                </>
                            )}
                        </div>
                    </div>
                )}
            </div>

            {/* Workflow Action Modal */}
            <Modal
                open={!!workflowTarget}
                onClose={() => { setWorkflowTarget(null); setResultRows([]); setForcedWorkflowStage(null); }}
                title={
                    workflowStage === 'collect-sample' ? 'Collect Sample' :
                    workflowStage === 'start-processing' ? 'Start Processing' :
                    workflowStage === 'verify-result' ? 'Verify Result' :
                    workflowStage === 'deliver-report' ? 'Deliver Report' : 'Lab Workflow'
                }
                size="md"
                footer={
                    <>
                        <Button variant="secondary" onClick={() => { setWorkflowTarget(null); setResultRows([]); setForcedWorkflowStage(null); }}>Cancel</Button>
                        <Button onClick={submitWorkflowModal}>{workflowStage === 'verify-result' ? 'Save & Publish' : 'Confirm'}</Button>
                    </>
                }
            >
                {workflowTarget && (
                    <div className="space-y-4">
                        <div className="rounded-lg border border-border-light bg-gray-50 p-3 text-sm">
                            <p className="font-semibold text-text-main">{workflowTarget.testName}</p>
                    <p className="text-xs text-text-muted">Order: {workflowTarget.orderNo || workflowTarget.id}  |  Status: {getStatusMeta(workflowTarget.status).label}</p>
                        </div>
                        {workflowStage === 'collect-sample' && (
                            <FormRow cols={2}>
                                <FormField label="Collector Name" required>
                                    <FormInput value={workflowForm.collectorName} onChange={e => setWorkflowForm(prev => ({ ...prev, collectorName: e.target.value }))} placeholder="Enter collector name" />
                                </FormField>
                                <FormField label="Accession Number (Sample ID)" required>
                                    <FormInput value={workflowForm.accessionNo} onChange={e => setWorkflowForm(prev => ({ ...prev, accessionNo: e.target.value.toUpperCase() }))} placeholder="Auto-filled sample ID (editable)" />
                                </FormField>
                            </FormRow>
                        )}
                        {workflowStage === 'start-processing' && (
                            <div className="rounded-lg border border-blue-200 bg-blue-50 p-3 text-sm text-blue-800">
                                Confirm sample metadata and move this order to processing.
                            </div>
                        )}
                        {workflowStage === 'verify-result' && (
                            <>
                                <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">
                                    Enter parameter-wise values for this patient/order. These values are saved directly against this lab order.
                                </div>
                                <FormField label="Linked Lab Template">
                                    <FormCustomSelect
                                        value={workflowForm.templateId}
                                        onChange={(val) => {
                                            const nextTemplateId = String(val || '');
                                            setWorkflowForm(prev => ({ ...prev, templateId: nextTemplateId }));
                                            if (workflowTarget && nextTemplateId) loadWorkflowTemplate(workflowTarget, nextTemplateId, true);
                                        }}
                                        options={labTemplateOptions}
                                    />
                                </FormField>
                                <div className="rounded-lg border border-slate-200 bg-white overflow-hidden">
                                    <div className="overflow-x-auto">
                                        <table className="min-w-[980px] w-full text-xs">
                                            <thead className="bg-slate-50 text-slate-700 uppercase tracking-wide">
                                                <tr>
                                                    <th className="text-left px-3 py-2 font-semibold">Parameter</th>
                                                    <th className="text-left px-3 py-2 font-semibold">Value</th>
                                                    <th className="text-left px-3 py-2 font-semibold">Unit</th>
                                                    <th className="text-left px-3 py-2 font-semibold">Reference Range</th>
                                                    <th className="text-left px-3 py-2 font-semibold">Flag</th>
                                                    <th className="text-left px-3 py-2 font-semibold">Notes</th>
                                                    <th className="text-left px-3 py-2 font-semibold">Action</th>
                                                </tr>
                                            </thead>
                                            <tbody>
                                                {resultRows.map(row => (
                                                    <tr key={row.id} className="border-t border-slate-100">
                                                        <td className="px-3 py-2">
                                                            <input
                                                                value={row.parameter}
                                                                onChange={e => upsertResultRow(row.id, { parameter: e.target.value })}
                                                                placeholder="e.g. Hemoglobin"
                                                                className="w-full rounded border border-slate-300 px-2 py-1.5 text-xs outline-none focus:ring-1 focus:ring-primary"
                                                            />
                                                        </td>
                                                        <td className="px-3 py-2">
                                                            <input
                                                                value={row.value}
                                                                onChange={e => upsertResultRow(row.id, { value: e.target.value })}
                                                                placeholder="e.g. 13.8"
                                                                className="w-full rounded border border-slate-300 px-2 py-1.5 text-xs outline-none focus:ring-1 focus:ring-primary"
                                                            />
                                                        </td>
                                                        <td className="px-3 py-2">
                                                            <input
                                                                value={row.unit}
                                                                onChange={e => upsertResultRow(row.id, { unit: e.target.value })}
                                                                placeholder="g/dL"
                                                                className="w-full rounded border border-slate-300 px-2 py-1.5 text-xs outline-none focus:ring-1 focus:ring-primary"
                                                            />
                                                        </td>
                                                        <td className="px-3 py-2">
                                                            <input
                                                                value={row.referenceRange}
                                                                onChange={e => upsertResultRow(row.id, { referenceRange: e.target.value })}
                                                                placeholder="12-16"
                                                                className="w-full rounded border border-slate-300 px-2 py-1.5 text-xs outline-none focus:ring-1 focus:ring-primary"
                                                            />
                                                        </td>
                                                        <td className="px-3 py-2">
                                                            <select
                                                                value={row.flag}
                                                                onChange={e => upsertResultRow(row.id, { flag: e.target.value as ResultFlag })}
                                                                className="w-full rounded border border-slate-300 px-2 py-1.5 text-xs outline-none focus:ring-1 focus:ring-primary"
                                                            >
                                                                <option value="pending">Pending</option>
                                                                <option value="normal">Normal</option>
                                                                <option value="low">Low</option>
                                                                <option value="high">High</option>
                                                                <option value="abnormal">Abnormal</option>
                                                                <option value="critical">Critical</option>
                                                            </select>
                                                        </td>
                                                        <td className="px-3 py-2">
                                                            <input
                                                                value={row.notes}
                                                                onChange={e => upsertResultRow(row.id, { notes: e.target.value })}
                                                                placeholder="Optional note"
                                                                className="w-full rounded border border-slate-300 px-2 py-1.5 text-xs outline-none focus:ring-1 focus:ring-primary"
                                                            />
                                                        </td>
                                                        <td className="px-3 py-2">
                                                            <button
                                                                type="button"
                                                                onClick={() => removeResultRow(row.id)}
                                                                className="rounded border border-rose-200 bg-rose-50 px-2 py-1 text-[11px] font-semibold text-rose-700 hover:bg-rose-100"
                                                            >
                                                                Remove
                                                            </button>
                                                        </td>
                                                    </tr>
                                                ))}
                                            </tbody>
                                        </table>
                                    </div>
                                    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 bg-slate-50 px-3 py-2">
                                        <button
                                            type="button"
                                            onClick={addResultRow}
                                            className="rounded border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                                        >
                                            Add Parameter
                                        </button>
                                        <div className="flex items-center gap-2">
                                            <Button variant="secondary" onClick={() => workflowTarget && loadWorkflowTemplate(workflowTarget, workflowForm.templateId || undefined)}>
                                                Load Template Parameters
                                            </Button>
                                            <Button
                                                variant="secondary"
                                                onClick={() => workflowTarget && navigate('/labs/templates', {
                                                    state: {
                                                        orderId: workflowTarget.id,
                                                        patientUhid: workflowTarget.patientUhid,
                                                        templateId: workflowForm.templateId || workflowTarget.templateId || ''
                                                    }
                                                })}
                                            >
                                                Open Lab Templates
                                            </Button>
                                        </div>
                                    </div>
                                </div>
                                <FormField label="Result Summary">
                                    <FormInput
                                        value={workflowForm.resultSummary}
                                        onChange={e => setWorkflowForm(prev => ({ ...prev, resultSummary: e.target.value }))}
                                        placeholder="Auto-generated if left empty (you can still type your own summary)"
                                    />
                                </FormField>
                                <FormField label="Interpretation">
                                    <FormTextarea
                                        rows={4}
                                        value={workflowForm.resultDetails}
                                        onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) => setWorkflowForm(prev => ({ ...prev, resultDetails: e.target.value }))}
                                        placeholder="Clinical interpretation / remarks"
                                    />
                                </FormField>
                                <FormField label="Verifier Name" required>
                                    <FormInput value={workflowForm.verifierName} onChange={e => setWorkflowForm(prev => ({ ...prev, verifierName: e.target.value }))} placeholder="Enter verifier name" />
                                </FormField>
                            </>
                        )}
                        {workflowStage === 'deliver-report' && (
                            <FormField label="Delivered By" required>
                                <FormInput value={workflowForm.deliveredBy} onChange={e => setWorkflowForm(prev => ({ ...prev, deliveredBy: e.target.value }))} placeholder="Enter delivery staff name" />
                            </FormField>
                        )}
                    </div>
                )}
            </Modal>

            {/* Quality Action Modal */}
            <Modal
                open={!!qualityTarget && !!qualityAction}
                onClose={() => { setQualityTarget(null); setQualityAction(null); setQualityNote(''); }}
                title={
                    qualityAction === 'reject-sample' ? 'Reject Sample' :
                    qualityAction === 'request-recollection' ? 'Request Recollection' :
                    qualityAction === 'flag-critical' ? 'Flag Critical Result' :
                    qualityAction === 'ack-critical' ? 'Acknowledge Critical Alert' :
                    'Quality Action'
                }
                size="md"
                footer={
                    <>
                        <Button variant="secondary" onClick={() => { setQualityTarget(null); setQualityAction(null); setQualityNote(''); }}>Cancel</Button>
                        <Button onClick={submitQualityAction}>Confirm</Button>
                    </>
                }
            >
                {qualityTarget && qualityAction && (
                    <div className="space-y-4">
                        <div className="rounded-lg border border-border-light bg-gray-50 p-3 text-sm">
                            <p className="font-semibold text-text-main">{qualityTarget.testName}</p>
                    <p className="text-xs text-text-muted">Order: {qualityTarget.orderNo || qualityTarget.id} | Current: {getStatusMeta(qualityTarget.status).label}</p>
                        </div>
                        <FormField
                            label={
                                qualityAction === 'ack-critical' ? 'Acknowledgement Note (Optional)' :
                                qualityAction === 'flag-critical' ? 'Critical Alert Note' :
                                qualityAction === 'request-recollection' ? 'Recollection Reason' :
                                'Sample Rejection Reason'
                            }
                            required={qualityAction !== 'ack-critical'}
                        >
                            <FormTextarea
                                rows={3}
                                value={qualityNote}
                                onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) => setQualityNote(e.target.value)}
                                placeholder={
                                    qualityAction === 'flag-critical' ? 'Describe critical value and escalation context...' :
                                    qualityAction === 'ack-critical' ? 'Add acknowledgement comments...' :
                                    'Provide reason...'
                                }
                            />
                        </FormField>
                    </div>
                )}
            </Modal>
            <Modal
                open={!!shareTarget}
                onClose={() => { setShareTarget(null); setShareNote(''); }}
                title="Send Lab Result"
                size="md"
                footer={
                    <>
                        <Button variant="secondary" onClick={() => { setShareTarget(null); setShareNote(''); }}>Cancel</Button>
                        <Button onClick={submitShareModal}>Send</Button>
                    </>
                }
            >
                {shareTarget && (
                    <div className="space-y-4">
                        <div className="rounded-lg border border-border-light bg-gray-50 p-3 text-sm">
                            <p className="font-semibold text-text-main">{shareTarget.testName}</p>
                            <p className="text-xs text-text-muted mt-1">UHID: {shareTarget.patientUhid} | Order: {shareTarget.orderNo || shareTarget.id}</p>
                        </div>
                        <div>
                            <p className="text-xs font-semibold text-text-muted uppercase tracking-wide mb-2">Delivery Channels</p>
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                {(Object.keys(RESULT_CHANNEL_LABELS) as ResultShareChannel[]).map(channel => {
                                    const config = state.hospitalConfig?.integrationConfig;
                                    const disabled =
                                        channel === 'sms' ? !config?.smsEnabled :
                                        channel === 'email' ? !config?.emailEnabled :
                                        channel === 'whatsapp' ? !config?.whatsappEnabled :
                                        channel === 'lis' ? !config?.labLisEnabled :
                                        false;
                                    return (
                                        <label key={channel} className={`flex items-center gap-2 border rounded-lg px-3 py-2 text-sm ${disabled ? 'bg-gray-100 text-gray-400 border-gray-200' : 'bg-white border-border-light cursor-pointer'}`}>
                                            <input
                                                type="checkbox"
                                                checked={!!shareChannels[channel]}
                                                disabled={disabled}
                                                onChange={(e) => setShareChannels(prev => ({ ...prev, [channel]: e.target.checked }))}
                                            />
                                            <span>{RESULT_CHANNEL_LABELS[channel]}</span>
                                        </label>
                                    );
                                })}
                            </div>
                        </div>
                        <FormField label="Share Note (Optional)">
                            <FormTextarea
                                rows={2}
                                value={shareNote}
                                onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) => setShareNote(e.target.value)}
                                placeholder="Optional note for result share log"
                            />
                        </FormField>
                    </div>
                )}
            </Modal>
            <Modal
                open={!!uploadTarget}
                onClose={closeLabRecordUpload}
                title="Upload Lab Record"
                size="md"
                footer={
                    <>
                        <Button variant="secondary" onClick={closeLabRecordUpload} disabled={isUploadingLabDocument}>Cancel</Button>
                        <Button
                            onClick={handleUploadLabRecord}
                            disabled={!uploadDraft.fileDataUrl || !uploadDraft.name.trim()}
                            isLoading={isUploadingLabDocument}
                            loadingLabel="Uploading lab record"
                        >
                            Upload From Labs
                        </Button>
                    </>
                }
            >
                {uploadTarget && (
                    <div className="space-y-4">
                        <div className="rounded-xl border border-cyan-100 bg-cyan-50 p-4">
                            <p className="text-sm font-black text-text-main">{uploadTarget.testName || 'Lab Record'}</p>
                            <p className="mt-1 text-xs text-text-muted">UHID: {uploadTarget.patientUhid || '-'} | Order: {uploadTarget.orderNo || uploadTarget.id}</p>
                            <p className="mt-2 text-xs font-semibold text-cyan-700">This uploads into the patient portfolio without leaving the Labs module.</p>
                        </div>
                        <FormField label="Choose File">
                            <label className="flex h-12 cursor-pointer items-center justify-between gap-3 rounded-xl border border-dashed border-cyan-200 bg-white px-4 hover:border-cyan-300">
                                <span className="truncate text-sm text-text-main">{uploadDraft.fileDataUrl ? uploadDraft.name : 'Select PDF, image, or document'}</span>
                                <span className="material-icons-outlined text-cyan-700">upload_file</span>
                                <input
                                    type="file"
                                    accept="image/*,.pdf,application/pdf,.doc,.docx"
                                    className="hidden"
                                    onChange={(e) => void handleSelectLabDocumentFile(e.target.files?.[0])}
                                />
                            </label>
                        </FormField>
                        <FormRow cols={2}>
                            <FormField label="Category">
                                <FormCustomSelect
                                    value={uploadDraft.category}
                                    onChange={value => setUploadDraft(prev => ({ ...prev, category: value as PatientUploadedDocument['category'] }))}
                                    searchable={false}
                                    options={[
                                        { value: 'lab-report', label: 'Lab Report' },
                                        { value: 'radiology', label: 'Radiology / X-Ray' },
                                        { value: 'prescription', label: 'Prescription' },
                                        { value: 'discharge-summary', label: 'Discharge Summary' },
                                        { value: 'invoice', label: 'Invoice' },
                                        { value: 'other', label: 'Other' },
                                    ]}
                                />
                            </FormField>
                            <FormField label="Document Name">
                                <FormInput
                                    value={uploadDraft.name}
                                    onChange={e => setUploadDraft(prev => ({ ...prev, name: e.target.value }))}
                                    placeholder="CBC Report"
                                />
                            </FormField>
                        </FormRow>
                        <FormField label="Notes">
                            <FormTextarea
                                rows={2}
                                value={uploadDraft.notes}
                                onChange={e => setUploadDraft(prev => ({ ...prev, notes: e.target.value }))}
                                placeholder="Optional note for this upload"
                            />
                        </FormField>
                        <p className="text-xs text-text-muted">{uploadDraft.sizeLabel ? `File size: ${uploadDraft.sizeLabel}` : 'PDF, image, and office documents are supported.'}</p>
                    </div>
                )}
            </Modal>
            {/* NEW LAB ORDER MODAL */}
            <Modal open={showOrder} onClose={() => setShowOrder(false)} title="Create New Lab Order" size="lg"
                footer={<><Button variant="secondary" onClick={() => setShowOrder(false)}>Cancel</Button><Button
                    disabled={orderFormTests.length === 0 || isCreatingLabOrders}
                    isLoading={isCreatingLabOrders}
                    loadingLabel="Creating lab order"
                                    onClick={handleCreateLabOrders} className="flex items-center gap-2 focus:ring-2 focus:ring-primary focus:ring-offset-2 disabled:opacity-50 disabled:cursor-not-allowed">
                    <span className="material-icons-outlined text-lg">science</span>Create Lab Order
                </Button></>}>
                <div className="space-y-5">
                    <div className="mx-auto w-full max-w-5xl space-y-5">
                        <div className="flex items-center justify-between gap-3 rounded-xl border border-cyan-100 bg-cyan-50 px-4 py-3">
                            <div>
                                <p className="text-[10px] font-bold uppercase tracking-widest text-cyan-700">Next lab order ID</p>
                                <p className="text-sm font-mono font-semibold text-cyan-950">{nextLabOrderPreview || 'Loading...'}</p>
                                <p className="text-[11px] text-cyan-800/80">Generated in the backend as a compact 8-character lab ID.</p>
                            </div>
                            <Button variant="secondary" onClick={() => void refreshLabOrderPreview()}>Refresh ID</Button>
                        </div>
                        <FormSection title="Patient Details" icon="person">
                            <FormRow cols={2}>
                                <FormField label="Search Patient / UHID" helperText="Search is optional, you can also type manually">
                                    <FormSearchSelect
                                        placeholder="Type name or UHID..."
                                        value={orderFormUHID}
                                        onSelectValue={handlePatientSelect}
                                        options={(state.patients || []).map(p => ({ value: p.uhid, label: `${p.name} (${p.uhid})` }))}
                                        icon="person_search"
                                    />
                                </FormField>
                                <FormField label="Patient Name" helperText="Manual entry is allowed">
                                    <FormInput value={orderFormPatientName} onChange={e => setOrderFormPatientName(e.target.value)} />
                                </FormField>
                                <FormField label="Age / Gender">
                                    <FormInput
                                        value={orderFormPatientMeta}
                                        onChange={e => setOrderFormPatientMeta(e.target.value)}
                                        placeholder="e.g. 42 Yrs / Male"
                                    />
                                </FormField>
                                <FormField label="Mobile">
                                    <FormInput value={orderFormPhone} onChange={e => setOrderFormPhone(e.target.value)} icon="phone" />
                                </FormField>
                            </FormRow>
                        </FormSection>

                        <FormSection title="Clinical Information" icon="medical_information">
                            <FormRow cols={2}>
                                <FormField label="Referring Doctor" helperText="Type a name or choose from the list">
                                    <FormSearchSelect
                                        value={orderFormDoctor}
                                        onSelectValue={val => setOrderFormDoctor(val)}
                                        placeholder="Type or search doctor..."
                                        options={[
                                            ...doctorDirectory.map(d => ({
                                                value: d.id,
                                                label: d.role ? `${d.name} (${d.role})` : d.name
                                            })),
                                            { value: 'External', label: 'External Referral' }
                                        ]}
                                        icon="badge"
                                    />
                                </FormField>
                                <FormField label="Provisional Diagnosis (ICD-10)">
                                    <FormInput value={orderFormDiagnosis} onChange={e => setOrderFormDiagnosis(e.target.value)} placeholder="e.g. O24.4 - Gestational diabetes mellitus" />
                                </FormField>
                            </FormRow>
                            <div className="mt-4">
                                <FormField label="Clinical Notes & History">
                                    <FormTextarea rows={2} value={orderFormNotes} onChange={e => setOrderFormNotes(e.target.value)} placeholder="Relevant clinical history, current medications, reason for test..." />
                                </FormField>
                            </div>
                        </FormSection>

                        <FormSection title="Test Selection" icon="biotech">
                            <div className="flex items-center justify-between mb-4">
                                <div className="flex gap-2">
                                    <button
                                        onClick={() => setOrderFormUrgency(orderFormUrgency === 'stat' ? 'routine' : 'stat')}
                                        className={`flex items-center gap-2 px-3 py-1 rounded-full border transition-all text-xs font-bold ${orderFormUrgency === 'stat' ? 'bg-red-100 border-red-200 status-text-danger shadow-inner' : 'bg-gray-50 border-gray-200 text-gray-500 hover:bg-gray-100'}`}
                                    >
                                        <span className="material-icons-outlined text-sm">{orderFormUrgency === 'stat' ? 'priority_high' : 'low_priority'}</span>
                                        {orderFormUrgency === 'stat' ? 'STAT (Urgent Order)' : 'Routine Order'}
                                    </button>
                                </div>
                            </div>

                            <FormRow cols={2}>
                                <FormField label="Department">
                                    <FormCustomSelect value={selectedDept} onChange={val => setSelectedDept(val)} options={[{ value: 'all', label: 'All Departments' }, { value: 'Hematology', label: 'Hematology' }, { value: 'Biochemistry', label: 'Biochemistry' }, { value: 'Microbiology', label: 'Microbiology' }, { value: 'Pathology', label: 'Pathology' }]} />
                                </FormField>
                                <div className="relative">
                                    <FormField label="Search & Add Tests">
                                        <div className="relative">
                                            <FormInput
                                                placeholder="Search by test name (e.g. CBC, KFT)..."
                                                icon="search"
                                                value={testSearch}
                                                onChange={e => setTestSearch(e.target.value)}
                                            />
                                            {testSearch && (
                                                <div className="absolute z-50 w-full mt-1 bg-white border border-border-light rounded-lg shadow-none max-h-48 overflow-y-auto">
                                        {availableTests.filter(t => {
                                            const name = String(t?.name || '').toLowerCase();
                                            const query = String(testSearch || '').toLowerCase();
                                            return (selectedDept === 'all' || t.category === selectedDept) && name.includes(query);
                                        }).map(t => (
                                                        <button
                                                            key={t.id}
                                                            onClick={() => handleAddTest(t)}
                                                            className="w-full text-left px-4 py-2 hover:bg-gray-50 flex justify-between items-center text-sm"
                                                        >
                                                            <span>{t.name} <span className="text-[10px] text-text-muted ml-2">{t.category}</span></span>
                                                            <span className="text-[10px] font-bold uppercase tracking-wider text-text-muted">{t.sample}</span>
                                                        </button>
                                                    ))}
                                                    <button
                                                        type="button"
                                                        onClick={handleAddTypedTest}
                                                        className="w-full text-left px-4 py-2 hover:bg-primary-light flex justify-between items-center text-sm border-t border-border-light"
                                                    >
                                                        <span>Add "{testSearch.trim()}" as a custom test</span>
                                                        <span className="material-icons-outlined text-base text-primary">add_circle</span>
                                                    </button>
                                                </div>
                                            )}
                                        </div>
                                    </FormField>
                                </div>
                            </FormRow>

                            {/* Added Tests List */}
                            <div className="border border-border-light rounded-lg overflow-hidden mt-4 bg-white">
                                <table className="table-unified w-full text-left text-sm">
                                    <thead className="bg-gray-50 text-text-muted text-xs uppercase font-semibold">
                                        <tr>
                                            <th className="px-4 py-2">Selected Test</th>
                                            <th className="px-4 py-2 text-center">Sample</th>
                                            <th className="px-4 py-2 text-center w-20">Remove</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-border-light">
                                        {orderFormTests.map(t => (
                                            <tr key={t.id} className="hover:bg-gray-50">
                                                <td className="px-4 py-2 font-medium">{t.name}</td>
                                                <td className="px-4 py-2 text-center text-xs">
                                                    <span className="status-info px-2 py-0.5 rounded-full">{t.sample}</span>
                                                </td>
                                                <td className="px-4 py-2 text-center">
                                                    <button type="button" onClick={() => removeTest(t.id)} className="status-text-danger hover:bg-red-50 p-1 rounded">
                                                        <span className="material-icons-outlined text-sm">close</span>
                                                    </button>
                                                </td>
                                            </tr>
                                        ))}
                                        {orderFormTests.length === 0 && (
                                            <tr>
                                                <td colSpan={3} className="px-4 py-5 text-center text-xs text-text-muted">No tests selected.</td>
                                            </tr>
                                        )}
                                    </tbody>
                                </table>
                            </div>
                        </FormSection>
                    </div>
                </div>
            </Modal>

            {/* TEST CATALOG MODAL */}
            <Modal
                open={showTestForm}
                onClose={() => setShowTestForm(false)}
                title="Add Lab Test"
                size="lg"
                footer={
                    <>
                        <Button variant="secondary" onClick={() => setShowTestForm(false)}>Cancel</Button>
                        <Button onClick={handleSaveTest}>
                            Save Test
                        </Button>
                    </>
                }
            >
            <div className="space-y-4">
                    <FormSection title="Catalog & Coding" icon="biotech">
                        <FormRow cols={3}>
                            <FormField label="Department">
                                <FormInput value={testForm.department || ''} onChange={e => setTestForm(f => ({ ...f, department: e.target.value }))} placeholder="General / Pathology" />
                            </FormField>
                            <FormField label="Test Code">
                                <FormInput value={testForm.code || ''} onChange={e => setTestForm(f => ({ ...f, code: e.target.value }))} placeholder="Internal Code" />
                            </FormField>
                            <FormField label="Status">
                                <FormCustomSelect
                                    value={testForm.status || 'active'}
                                    onChange={val => setTestForm(f => ({ ...f, status: val as TariffItem['status'] }))}
                                    options={[
                                        { value: 'active', label: 'Active' },
                                        { value: 'inactive', label: 'Inactive' },
                                    ]}
                                />
                            </FormField>
                        </FormRow>
                        <FormRow cols={2}>
                            <FormField label="LOINC Code">
                                <FormCustomSelect
                                    value={testForm.loincCode || ''}
                                    onChange={val => setTestForm(f => ({ ...f, loincCode: val as string }))}
                                    options={[{ value: '', label: 'Select LOINC' }, ...LOINC_OPTIONS]}
                                />
                            </FormField>
                            <FormField label="SNOMED Code">
                                <FormCustomSelect
                                    value={testForm.snomedCode || ''}
                                    onChange={val => setTestForm(f => ({ ...f, snomedCode: val as string }))}
                                    options={[{ value: '', label: 'Select SNOMED' }, ...SNOMED_OPTIONS]}
                                />
                            </FormField>
                        </FormRow>
                    </FormSection>

                    <FormSection title="Clinical Details" icon="science">
                        <FormRow cols={3}>
                            <FormField label="Sample Type">
                                <FormInput value={testForm.sampleType || ''} onChange={e => setTestForm(f => ({ ...f, sampleType: e.target.value }))} placeholder="Blood / Serum / Urine" />
                            </FormField>
                            <FormField label="TAT (hrs)">
                                <FormInput type="number" value={testForm.tatHours || 0} onChange={e => setTestForm(f => ({ ...f, tatHours: parseFloat(e.target.value) || 0 }))} />
                            </FormField>
                            <FormField label="Reporting Unit">
                                <FormInput value={testForm.reportingUnit || ''} onChange={e => setTestForm(f => ({ ...f, reportingUnit: e.target.value }))} placeholder="mg/dL, IU/L" />
                            </FormField>
                        </FormRow>
                        <FormRow cols={2}>
                            <FormField label="Reference Range">
                                <FormInput value={testForm.referenceRange || ''} onChange={e => setTestForm(f => ({ ...f, referenceRange: e.target.value }))} placeholder="e.g., 4.0 - 11.0 x10^3/uL" />
                            </FormField>
                            <FormField label="Fasting Required">
                                <FormCustomSelect
                                    value={testForm.fastingRequired ? 'yes' : 'no'}
                                    onChange={val => setTestForm(f => ({ ...f, fastingRequired: val === 'yes' }))}
                                    options={[
                                        { value: 'no', label: 'No' },
                                        { value: 'yes', label: 'Yes' },
                                    ]}
                                />
                            </FormField>
                        </FormRow>
                        <div className="mt-4 rounded-lg border border-border-light bg-white">
                            <div className="flex items-center justify-between px-4 py-3 border-b border-border-light">
                                <p className="text-xs font-bold uppercase tracking-widest text-text-muted">Reference Ranges by Gender/Age</p>
                                <button
                                    onClick={() => setTestRefRanges([...testRefRanges, { gender: 'All', minAge: undefined, maxAge: undefined, range: '' }])}
                                    className="text-xs font-semibold text-primary hover:underline"
                                >
                                    + Add Range
                                </button>
                            </div>
                            <div className="p-4 space-y-3">
                                {testRefRanges.map((row, idx) => (
                                    <div key={`ref-${idx}`} className="grid grid-cols-1 md:grid-cols-5 gap-3 items-center">
                                        <FormCustomSelect
                                            value={row.gender}
                                            onChange={val => {
                                                const next = [...testRefRanges];
                                                next[idx].gender = val as any;
                                                setTestRefRanges(next);
                                            }}
                                            options={[
                                                { value: 'All', label: 'All' },
                                                { value: 'Male', label: 'Male' },
                                                { value: 'Female', label: 'Female' },
                                                { value: 'Pediatric', label: 'Pediatric' },
                                                { value: 'Neonate', label: 'Neonate' },
                                            ]}
                                        />
                                        <FormInput
                                            type="number"
                                            placeholder="Min Age"
                                            value={row.minAge ?? ''}
                                            onChange={e => {
                                                const next = [...testRefRanges];
                                                next[idx].minAge = e.target.value === '' ? undefined : Number(e.target.value);
                                                setTestRefRanges(next);
                                            }}
                                        />
                                        <FormInput
                                            type="number"
                                            placeholder="Max Age"
                                            value={row.maxAge ?? ''}
                                            onChange={e => {
                                                const next = [...testRefRanges];
                                                next[idx].maxAge = e.target.value === '' ? undefined : Number(e.target.value);
                                                setTestRefRanges(next);
                                            }}
                                        />
                                        <FormInput
                                            placeholder="Range"
                                            value={row.range || ''}
                                            onChange={e => {
                                                const next = [...testRefRanges];
                                                next[idx].range = e.target.value;
                                                setTestRefRanges(next);
                                            }}
                                        />
                                        <button
                                            onClick={() => setTestRefRanges(testRefRanges.filter((_, i) => i !== idx))}
                                            className="text-xs font-semibold text-rose-600 hover:underline"
                                        >
                                            Remove
                                        </button>
                                    </div>
                                ))}
                            </div>
                        </div>
                    </FormSection>

                    <FormSection title="Pricing & Billing" icon="payments">
                        <FormRow cols={3}>
                            <FormField label="Base Price" helperText="Can be 0 for pending pricing">
                                <FormInput type="number" value={testForm.basePrice || 0} onChange={e => setTestForm(f => ({ ...f, basePrice: parseFloat(e.target.value) || 0 }))} />
                            </FormField>
                            <FormField label="Tax (%)">
                                <FormInput type="number" value={testForm.taxPercent || 0} onChange={e => setTestForm(f => ({ ...f, taxPercent: parseFloat(e.target.value) || 0 }))} />
                            </FormField>
                            <FormField label="Final Price">
                                <FormInput readOnly value={(Number(testForm.basePrice || 0) * (1 + Number(testForm.taxPercent || 0) / 100)).toFixed(2)} />
                            </FormField>
                        </FormRow>
                        <FormRow cols={3}>
                            <FormField label="Cash Price">
                                <FormInput type="number" value={testForm.priceCash || 0} onChange={e => setTestForm(f => ({ ...f, priceCash: parseFloat(e.target.value) || 0 }))} />
                            </FormField>
                            <FormField label="Package Price">
                                <FormInput type="number" value={testForm.packagePrice || 0} onChange={e => setTestForm(f => ({ ...f, packagePrice: parseFloat(e.target.value) || 0 }))} />
                            </FormField>
                        </FormRow>
                        <FormRow cols={3}>
                            <FormField label="Discount (%)">
                                <FormInput type="number" value={testForm.discountPercent || 0} onChange={e => setTestForm(f => ({ ...f, discountPercent: parseFloat(e.target.value) || 0 }))} />
                            </FormField>
                            <FormField label="Markup (%)">
                                <FormInput type="number" value={testForm.markupPercent || 0} onChange={e => setTestForm(f => ({ ...f, markupPercent: parseFloat(e.target.value) || 0 }))} />
                            </FormField>
                            <FormField label="Tax Slab">
                                <FormCustomSelect
                                    value={testForm.taxSlab || '0'}
                                    onChange={val => setTestForm(f => ({ ...f, taxSlab: val as TariffItem['taxSlab'] }))}
                                    options={[
                                        { value: '0', label: '0%' },
                                        { value: '5', label: '5%' },
                                        { value: '12', label: '12%' },
                                        { value: '18', label: '18%' },
                                        { value: '28', label: '28%' },
                                    ]}
                                />
                            </FormField>
                        </FormRow>
                        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                            {[
                                { label: 'Final Cash', value: (Number(testForm.priceCash || testForm.basePrice || 0) * (1 + Number(testForm.taxPercent || 0) / 100)).toFixed(2) },
                                { label: 'Final Package', value: (Number(testForm.packagePrice || 0) * (1 + Number(testForm.taxPercent || 0) / 100)).toFixed(2) },
                            ].map(s => (
                                <div key={s.label} className="rounded-lg border border-border-light bg-gray-50 px-4 py-3">
                                    <p className="text-[10px] uppercase tracking-widest text-text-muted font-bold">{s.label}</p>
                                    <p className="text-lg font-black text-text-main mt-1">{s.value}</p>
                                </div>
                            ))}
                        </div>
                        <FormField label="Notes">
                            <FormTextarea rows={2} value={testForm.notes || ''} onChange={e => setTestForm(f => ({ ...f, notes: e.target.value }))} placeholder="Sample handling, special instructions, equipment details..." />
                        </FormField>
                    </FormSection>
                </div>
            </Modal>
        </div>
    );
}












