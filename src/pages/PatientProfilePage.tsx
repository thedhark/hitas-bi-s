import { useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { FormField, FormInput, FormRow, FormSearchSelect, FormSelect, FormTextarea } from '../components/ui/form';
import EmptyState from '../components/ui/EmptyState';
import PrintPreviewFrame from '../components/ui/PrintPreviewFrame';
import { useToast } from '../components/ui/Toast';
import Modal from '../components/ui/Modal';
import PrintableLabReport from '../components/ui/PrintableLabReport';
import { addPatientDocument, createConsultation, createLabOrder, createPharmacyOrder, createUnbilledCharge, getPatientDocuments, updateAppointment } from '../utils/api';
import { bytesToSizeLabel, readFileAsDataUrl } from '../utils/mediaFiles';
import { genId, getPatientHistory, skipNextBackendStateSync, useDataStore, type LabOrder, type Patient, type PatientUploadedDocument } from '../context/dataStore';
import ClinicalWorkspaceHeader from '../components/common/ClinicalWorkspaceHeader';
import ClinicalWorkspaceTabs from '../components/common/ClinicalWorkspaceTabs';
import { LAB_TEMPLATE_CATALOG } from '../data/labTemplateCatalog';
import { getLabOrderLifecycleLabel, isLabOrderHistoryItem, isLabOrderPending, isLabOrderVerified } from '../utils/labWorkflow';
import { calculateDispenseQty } from '../utils/pharmacy';
import { toLocalIsoDate } from '../utils/dates';
import { downloadUrlAsFile } from '../utils/downloads';

type ProfileTab = 'clinical-path' | 'assessments' | 'investigations' | 'medications' | 'documents' | 'ledger';
type HistoryMode = 'current' | 'full';

interface RxItem {
    drugId: string;
    dosage: string;
    frequency: string;
    duration: string;
    instructions: string;
}

interface PatientDocumentRecord {
    id: string;
    title: string;
    date: string;
    status: string;
    summary: string;
    icon: string;
    tab?: ProfileTab;
    sourceType: 'generated' | 'lab-order' | 'uploaded';
    labOrderId?: string;
    uploadedDocument?: PatientUploadedDocument;
}

interface StructuredLabResultRow {
    id: string;
    parameter: string;
    value: string;
    unit: string;
    referenceRange: string;
    flag: string;
    notes: string;
}

type PatientProfileRouteState = {
    uploadDocument?: {
        category?: PatientUploadedDocument['category'];
        name?: string;
        notes?: string;
    };
};

const tabs: Array<{ id: ProfileTab; label: string; icon: string }> = [
    { id: 'clinical-path', label: 'Clinical Path', icon: 'timeline' },
    { id: 'assessments', label: 'Assessments', icon: 'fact_check' },
    { id: 'investigations', label: 'Investigations', icon: 'science' },
    { id: 'medications', label: 'Medications', icon: 'medication' },
    { id: 'documents', label: 'Documents', icon: 'folder' },
    { id: 'ledger', label: 'Ledger', icon: 'account_balance_wallet' },
];

const FINANCIAL_LEDGER_ROLES = new Set(['Admin', 'Super Admin']);

const frequencyOptions = [
    { value: '1-0-0', label: 'Once Daily (Morning) - 1-0-0' },
    { value: '0-1-0', label: 'Once Daily (Afternoon) - 0-1-0' },
    { value: '0-0-1', label: 'Once Daily (Night) - 0-0-1' },
    { value: '1-0-1', label: 'Twice Daily - 1-0-1' },
    { value: '1-1-1', label: 'Thrice Daily - 1-1-1' },
    { value: '1-1-0', label: 'Morning + Afternoon - 1-1-0' },
    { value: '0-1-1', label: 'Afternoon + Night - 0-1-1' },
    { value: '1-0-0-1', label: 'Every 12 Hours - 1-0-0-1' },
    { value: 'SOS', label: 'SOS / As Needed' },
];

const formatPatientAge = (age?: number) => (typeof age === 'number' && age > 0 ? `${age}y` : 'Age -');

export default function PatientProfilePage() {
    const { uhid } = useParams<{ uhid: string }>();
    const navigate = useNavigate();
    const location = useLocation();
    const [searchParams] = useSearchParams();
    const { state, dispatch } = useDataStore();
    const { addToast } = useToast();
    const canViewFinancialLedger = FINANCIAL_LEDGER_ROLES.has(state.currentUser?.role || '');

    const patient = useMemo(() => {
        const matchedPatient = state.patients.find((p) => p.uhid === uhid);
        if (matchedPatient) return matchedPatient;
        const fallbackAppointment = state.appointments
            .filter((appointment) => appointment.uhid === uhid)
            .sort((left, right) => {
                const leftTime = new Date(`${left.date || ''} ${left.time || ''}`).getTime();
                const rightTime = new Date(`${right.date || ''} ${right.time || ''}`).getTime();
                return (Number.isFinite(rightTime) ? rightTime : 0) - (Number.isFinite(leftTime) ? leftTime : 0);
            })[0];
        if (!fallbackAppointment || !uhid) return null;
        const fallbackPatient: Patient = {
            id: fallbackAppointment.patientId || `APT-PATIENT-${uhid}`,
            uhid,
            journeyId: fallbackAppointment.journeyId,
            name: fallbackAppointment.patient || 'Unknown Patient',
            age: 0,
            gender: 'F',
            phone: fallbackAppointment.patientPhone || '',
            email: fallbackAppointment.patientEmail || '',
            bloodGroup: '',
            ward: '',
            bed: '',
            admitDate: fallbackAppointment.date || toLocalIsoDate(),
            doctorStaffId: fallbackAppointment.doctorStaffId,
            doctorStaffIds: fallbackAppointment.doctorStaffId ? [fallbackAppointment.doctorStaffId] : [],
            doctor: fallbackAppointment.doctor || '',
            diagnosis: fallbackAppointment.type || 'Consultation',
            status: 'outpatient',
            vitals: { bp: '', pulse: '', temp: '', spo2: '' },
            uploadedDocuments: [],
        };
        return fallbackPatient;
    }, [state.appointments, state.patients, uhid]);
    const history = useMemo(() => (uhid ? getPatientHistory(state, uhid) : null), [state, uhid]);
    const resolveTabFromQuery = (value: string | null): ProfileTab => {
        const validTabs: ProfileTab[] = canViewFinancialLedger
            ? ['clinical-path', 'assessments', 'investigations', 'medications', 'documents', 'ledger']
            : ['clinical-path', 'assessments', 'investigations', 'medications', 'documents'];
        return validTabs.includes(value as ProfileTab) ? (value as ProfileTab) : 'clinical-path';
    };

    const [activeTab, setActiveTab] = useState<ProfileTab>(() => resolveTabFromQuery(searchParams.get('tab')));
    const [historyMode, setHistoryMode] = useState<HistoryMode>('current');

    useEffect(() => {
        const nextTab = resolveTabFromQuery(searchParams.get('tab'));
        setActiveTab(nextTab);
    }, [canViewFinancialLedger, searchParams]);

    useEffect(() => {
        if (!canViewFinancialLedger && activeTab === 'ledger') {
            setActiveTab('clinical-path');
        }
    }, [activeTab, canViewFinancialLedger]);

    const [soapForm, setSoapForm] = useState({ subjective: '', objective: '', assessment: '', plan: '' });
    const [labForm, setLabForm] = useState({ testName: '', category: '', urgency: 'routine' as 'routine' | 'urgent' | 'stat', price: 0 });
    const [rxDraft, setRxDraft] = useState<RxItem>({ drugId: '', dosage: '', frequency: '', duration: '', instructions: '' });
    const [rxItems, setRxItems] = useState<RxItem[]>([]);
    const [selectedLabOrder, setSelectedLabOrder] = useState<LabOrder | null>(null);
    const [printLabOrder, setPrintLabOrder] = useState<LabOrder | null>(null);
    const [selectedDocument, setSelectedDocument] = useState<PatientUploadedDocument | null>(null);
    const [storedDocuments, setStoredDocuments] = useState<PatientUploadedDocument[]>([]);
    const [documentDraft, setDocumentDraft] = useState<{ name: string; category: PatientUploadedDocument['category']; sizeLabel: string; mimeType?: string; fileDataUrl?: string; notes: string }>({
        name: '',
        category: 'lab-report',
        sizeLabel: '',
        mimeType: '',
        fileDataUrl: '',
        notes: '',
    });
    const [documentUploadHint, setDocumentUploadHint] = useState('');

    useEffect(() => {
        const routeState = (location.state || {}) as PatientProfileRouteState;
        const uploadDocument = routeState.uploadDocument;
        if (!uploadDocument) return;
        setActiveTab('documents');
        setDocumentDraft((prev) => ({
            ...prev,
            name: uploadDocument.name || prev.name,
            category: uploadDocument.category || 'lab-report',
            notes: uploadDocument.notes || prev.notes,
        }));
        setDocumentUploadHint('Lab record context loaded. Choose the PDF, image, or document file and upload it into this patient portfolio.');
        navigate(`${location.pathname}${location.search}`, { replace: true, state: null });
    }, [location.pathname, location.search, location.state, navigate]);
    const latestConsultation = useMemo(() => {
        const consultations = history?.consultations || [];
        return [...consultations].sort((left, right) => {
            const leftTime = new Date(String(left.date || '')).getTime();
            const rightTime = new Date(String(right.date || '')).getTime();
            return (Number.isFinite(rightTime) ? rightTime : 0) - (Number.isFinite(leftTime) ? leftTime : 0);
        })[0] || null;
    }, [history?.consultations]);

    useEffect(() => {
        if (!latestConsultation) {
            setSoapForm({ subjective: '', objective: '', assessment: '', plan: '' });
            return;
        }
        setSoapForm({
            subjective: String(latestConsultation.soap?.subjective || latestConsultation.chiefComplaint || ''),
            objective: String(latestConsultation.soap?.objective || ''),
            assessment: String(latestConsultation.soap?.assessment || ''),
            plan: String(latestConsultation.soap?.plan || ''),
        });
    }, [latestConsultation?.id]);

    const parseDate = (value?: string) => {
        if (!value) return null;
        const dt = new Date(value);
        return Number.isNaN(dt.getTime()) ? null : dt;
    };

    const formatDate = (value?: string) => {
        const dt = parseDate(value);
        if (!dt) return value || '-';
        return dt.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
    };

    const now = new Date();
    const currentCutoff = new Date(now);
    currentCutoff.setDate(currentCutoff.getDate() - 120);

    const isCurrentItem = (dateValue?: string) => {
        const dt = parseDate(dateValue);
        if (!dt) return true;
        return dt >= currentCutoff;
    };

    if (!patient || !history) {
        return (
            <div className="p-8">
                <EmptyState icon="person_off" title="Patient Not Found" description="The selected patient profile could not be loaded." />
                <div className="mt-4">
                    <button onClick={() => navigate('/patients')} className="px-4 py-2 rounded-lg bg-primary text-white text-sm font-semibold hover:bg-primary-dark">
                        Back To Patients
                    </button>
                </div>
            </div>
        );
    }

    const initials = patient.name.split(' ').map((p) => p[0]).slice(0, 2).join('').toUpperCase();
    const statusLabel = patient.status.toUpperCase();

    const timelineEvents = useMemo(() => {
        const events = [
            ...history.appointments.map((a) => ({
                id: `apt-${a.id}`,
                kind: 'Consultation Visit',
                icon: 'event_available',
                accent: 'from-blue-500 to-indigo-500',
                title: a.type || 'Appointment',
                subtitle: `${formatDate(a.date)} | ${a.time || '-'} | ${a.doctor || '-'}`,
                date: a.date,
            })),
            ...history.consultations.map((c) => ({
                id: `con-${c.id}`,
                kind: 'Clinical Note',
                icon: 'description',
                accent: 'from-emerald-500 to-teal-500',
                title: 'SOAP Updated',
                subtitle: `${formatDate(c.date)} | Clinical assessment committed`,
                date: c.date,
            })),
            ...history.labOrders.map((l) => ({
                id: `lab-${l.id}`,
                kind: 'Investigation',
                icon: 'science',
                accent: 'from-cyan-500 to-sky-500',
                title: l.testName || 'Lab Order',
                subtitle: `${formatDate(l.date)} | ${String(l.status || 'ordered').replace(/-/g, ' ')}`,
                date: l.date,
            })),
            ...history.pharmacyOrders.map((m) => ({
                id: `rx-${m.id}`,
                kind: 'Medication Order',
                icon: 'medication',
                accent: 'from-emerald-500 to-lime-500',
                title: `${m.items?.length || 0} medicine item(s)`,
                subtitle: `${formatDate(m.date)} | ${String(m.status || 'pending').replace(/-/g, ' ')}`,
                date: m.date,
            })),
            ...history.surgeries.map((s) => ({
                id: `sur-${s.id}`,
                kind: 'Surgery',
                icon: 'medical_services',
                accent: 'from-rose-500 to-orange-500',
                title: s.type || 'Surgery',
                subtitle: `${formatDate(s.date)} | ${String(s.status || 'scheduled').replace(/-/g, ' ')}`,
                date: s.date,
            })),
        ];

        const filtered = historyMode === 'full' ? events : events.filter((e) => isCurrentItem(e.date));
        return filtered.sort((a, b) => {
            const aTime = parseDate(a.date)?.getTime() || 0;
            const bTime = parseDate(b.date)?.getTime() || 0;
            return bTime - aTime;
        });
    }, [history.appointments, history.consultations, history.labOrders, history.pharmacyOrders, history.surgeries, historyMode]);

    const labOrdersView = useMemo(() => {
        if (historyMode === 'full') return history.labOrders;
        return history.labOrders.filter((l) => {
            const active = !['completed', 'cancelled', 'delivered'].includes(String(l.status).toLowerCase());
            return active || isCurrentItem(l.date);
        });
    }, [history.labOrders, historyMode]);

    const medsHistoryView = useMemo(() => {
        if (historyMode === 'full') return history.pharmacyOrders;
        return history.pharmacyOrders.filter((m) => {
            const active = ['pending', 'queued', 'unbilled'].includes(String(m.status).toLowerCase()) || String(m.billingStatus).toLowerCase() !== 'billed';
            return active || isCurrentItem(m.date);
        });
    }, [history.pharmacyOrders, historyMode]);

    const ledgerView = useMemo(() => {
        if (historyMode === 'full') return history.unbilledCharges;
        return history.unbilledCharges.filter((c) => c.status === 'pending' || isCurrentItem(c.date));
    }, [history.unbilledCharges, historyMode]);

    const patientInvoices = useMemo(
        () => state.invoices.filter((invoice) => invoice.patientUhid === (patient?.uhid || '')),
        [state.invoices, patient?.uhid]
    );
    const uploadedDocuments = useMemo(
        () => [...storedDocuments, ...(patient.uploadedDocuments || [])],
        [patient.uploadedDocuments, storedDocuments]
    );
    const normalizePatientDocument = (document: Record<string, unknown>): PatientUploadedDocument => ({
        id: String(document.id || ''),
        name: String(document.name || 'Document'),
        category: (document.category || 'other') as PatientUploadedDocument['category'],
        sizeLabel: String(document.sizeLabel || ''),
        mimeType: document.mimeType ? String(document.mimeType) : undefined,
        fileDataUrl: document.fileDataUrl ? String(document.fileDataUrl) : undefined,
        fileUrl: document.fileUrl ? String(document.fileUrl) : undefined,
        uploadedOn: String(document.uploadedOn || ''),
        notes: document.notes ? String(document.notes) : undefined,
    });

    useEffect(() => {
        let cancelled = false;
        if (!patient?.id) {
            setStoredDocuments([]);
            return;
        }

        const loadDocuments = async () => {
            try {
                const documents = await getPatientDocuments(patient.id);
                if (!cancelled) {
                    setStoredDocuments(documents.map((document) => normalizePatientDocument(document)));
                }
            } catch {
                if (!cancelled) {
                    setStoredDocuments([]);
                }
            }
        };

        loadDocuments();
        return () => {
            cancelled = true;
        };
    }, [patient?.id]);

    const docTiles = useMemo(() => {
        const tiles = [
            {
                id: 'soap',
                title: 'Clinical SOAP Notes',
                icon: 'description',
                accent: 'from-blue-500 to-indigo-500',
                count: history.consultations.length,
                description: 'Assessment narratives and physician plans',
            },
            {
                id: 'labs',
                title: 'Lab Reports',
                icon: 'science',
                accent: 'from-teal-500 to-cyan-500',
                count: history.labOrders.filter(isLabOrderHistoryItem).length,
                description: 'Verified or published investigation reports',
            },
            {
                id: 'rx',
                title: 'e-Prescriptions',
                icon: 'medication',
                accent: 'from-emerald-500 to-lime-500',
                count: history.pharmacyOrders.length,
                description: 'Medication orders shared to pharmacy',
            },
        ];

        if (canViewFinancialLedger) {
            tiles.push({
                id: 'billing',
                title: 'Financial Documents',
                icon: 'receipt_long',
                accent: 'from-amber-500 to-orange-500',
                count: history.unbilledCharges.length + patientInvoices.length,
                description: 'Ledger references, billing links, and invoice documents',
            });
        }

        return tiles;
    }, [canViewFinancialLedger, history.consultations.length, history.labOrders, history.pharmacyOrders.length, history.unbilledCharges.length, patientInvoices.length]);

    const patientDocuments = useMemo(() => {
        const docs: PatientDocumentRecord[] = [];

        history.consultations.forEach((item) => {
            docs.push({
                id: `DOC-CON-${item.id}`,
                title: 'Clinical SOAP Note',
                date: item.date,
                status: 'Committed',
                summary: item.soap?.assessment || item.chiefComplaint || 'Clinical note recorded',
                icon: 'description',
                tab: 'assessments',
                sourceType: 'generated',
            });
        });

        history.labOrders.filter(isLabOrderHistoryItem).forEach((item) => {
            docs.push({
                id: `DOC-LAB-${item.id}`,
                title: `Lab Report - ${item.testName}`,
                date: item.date,
                status: isLabOrderVerified(item) ? 'VERIFIED' : 'PUBLISHED',
                summary: item.result || item.resultDetails || item.category,
                icon: 'science',
                sourceType: 'lab-order',
                labOrderId: item.id,
            });
        });

        history.pharmacyOrders.forEach((item) => {
            docs.push({
                id: `DOC-RX-${item.id}`,
                title: 'e-Prescription',
                date: item.date,
                status: String(item.status || 'pending').toUpperCase(),
                summary: `${item.items.length} medicine item(s)`,
                icon: 'medication',
                tab: 'medications',
                sourceType: 'generated',
            });
        });

        if (canViewFinancialLedger) {
            history.unbilledCharges.forEach((item) => {
                docs.push({
                    id: `DOC-LED-${item.id}`,
                    title: 'Ledger Entry',
                    date: item.date,
                    status: String(item.status || 'pending').toUpperCase(),
                    summary: `${item.description} - Rs ${Number(item.amount || 0).toFixed(2)}`,
                    icon: 'receipt_long',
                    tab: 'ledger',
                    sourceType: 'generated',
                });
            });

            patientInvoices.forEach((item) => {
                docs.push({
                    id: `DOC-INV-${item.id}`,
                    title: `Invoice ${item.id}`,
                    date: item.date,
                    status: String(item.status || 'draft').toUpperCase(),
                    summary: `Total Rs ${Number(item.total || 0).toFixed(2)}`,
                    icon: 'request_quote',
                    tab: 'ledger',
                    sourceType: 'generated',
                });
            });
        }

        uploadedDocuments.forEach((item) => {
            docs.push({
                id: item.id,
                title: item.name,
                date: item.uploadedOn,
                status: 'UPLOADED',
                summary: item.notes || item.category,
                icon: item.mimeType?.startsWith('image/') ? 'image' : item.mimeType === 'application/pdf' ? 'picture_as_pdf' : 'attach_file',
                sourceType: 'uploaded',
                uploadedDocument: item,
            });
        });

        return docs.sort((a, b) => (parseDate(b.date)?.getTime() || 0) - (parseDate(a.date)?.getTime() || 0));
    }, [canViewFinancialLedger, history.consultations, history.labOrders, history.pharmacyOrders, history.unbilledCharges, patientInvoices, uploadedDocuments]);

    const activeAppointment = useMemo(() => {
        const activeStatuses = new Set(['scheduled', 'confirmed', 'checked-in', 'waiting', 'in-progress', 'rescheduled']);
        return [...history.appointments]
            .filter((appointment) => activeStatuses.has(String(appointment.status || '').toLowerCase()))
            .sort((a, b) => {
                const aTime = parseDate(a.date)?.getTime() || 0;
                const bTime = parseDate(b.date)?.getTime() || 0;
                return bTime - aTime;
            })[0] || null;
    }, [history.appointments]);
    const shouldShowClinicalPathFooterAction = Boolean(
        activeAppointment && ['investigations', 'medications', 'documents'].includes(activeTab)
    );

    const labTemplateOptions = useMemo(() => {
        const activeStateTemplates = (state.labTemplates || []).filter((t) => t.status !== 'retired');
        const templatesByKey = new Map<string, { testName: string; category: string }>();
        [...activeStateTemplates, ...LAB_TEMPLATE_CATALOG].forEach((t) => {
            const testName = String(t.testName || '').trim();
            const category = String(t.category || '').trim();
            if (!testName || !category) return;
            const key = `${testName.toLowerCase()}::${category.toLowerCase()}`;
            if (!templatesByKey.has(key)) templatesByKey.set(key, { testName, category });
        });
        const templates = Array.from(templatesByKey.values());
        const uniqueTestNames = Array.from(new Set(templates.map((t) => t.testName).filter(Boolean))).sort((a, b) => a.localeCompare(b));
        const uniqueCategories = Array.from(new Set(templates.map((t) => t.category).filter(Boolean))).sort((a, b) => a.localeCompare(b));

        return {
            templates,
            tests: uniqueTestNames.map((name) => ({ value: name, label: name })),
            categories: uniqueCategories.map((category) => ({ value: category, label: category })),
        };
    }, [state.labTemplates]);

    const filteredLabTestOptions = useMemo(() => {
        if (!labForm.category) return labTemplateOptions.tests;
        const allowedTestNames = new Set(
            labTemplateOptions.templates
                .filter((t) => t.category === labForm.category)
                .map((t) => t.testName)
                .filter(Boolean)
        );
        return labTemplateOptions.tests.filter((opt) => allowedTestNames.has(opt.value));
    }, [labForm.category, labTemplateOptions.tests, labTemplateOptions.templates]);

    const handleAddLabOrder = async () => {
        if (!labForm.testName.trim()) {
            addToast('Test name is required', 'error');
            return;
        }
        const selectedTemplate = (state.labTemplates || []).find((t) => t.testName === labForm.testName && t.status !== 'retired');
        const finalCategory = (labForm.category || selectedTemplate?.category || '').trim();
        if (!finalCategory) {
            addToast('Category is required', 'error');
            return;
        }
        const orderId = genId('LBO', state.hospitalConfig.hospitalCode);
        const currentDoctorId = state.currentUser?.staffId || state.currentUser?.id || 'SYSTEM';
        try {
            const savedOrder = await createLabOrder({
                id: orderId,
                patientId: patient.id,
                patientUhid: patient.uhid,
                journeyId: patient.journeyId,
                doctorStaffId: state.currentUser?.staffId || state.currentUser?.id || undefined,
                doctorId: currentDoctorId,
                testName: labForm.testName,
                category: finalCategory,
                date: toLocalIsoDate(),
                orderedAt: new Date().toISOString(),
                urgency: labForm.urgency,
                status: 'ordered',
                price: Number(labForm.price) || 0,
                billingStatus: 'pending',
            });
            let savedCharge: any = null;
            try {
                savedCharge = await createUnbilledCharge({
                    id: orderId,
                    patientId: patient.id,
                    patientUhid: patient.uhid,
                    journeyId: patient.journeyId,
                    doctorId: currentDoctorId,
                    date: toLocalIsoDate(),
                    description: `Lab Order: ${labForm.testName}`,
                    amount: Number(labForm.price) || 0,
                    sourceType: 'lab',
                    sourceId: orderId,
                    status: 'pending',
                });
            } catch (billingError) {
                addToast(billingError instanceof Error ? billingError.message : 'Investigation ordered, but billing entry could not be created.', 'info');
            }
            skipNextBackendStateSync(savedCharge ? 2 : 1);
            dispatch({
                type: 'ADD_LAB_ORDER',
                payload: savedOrder,
            });
            if (savedCharge) {
                dispatch({
                    type: 'ADD_UNBILLED_CHARGE',
                    payload: savedCharge,
                });
            }
            setLabForm({ testName: '', category: '', urgency: 'routine', price: 0 });
            addToast('Investigation ordered', 'success');
        } catch (error) {
            addToast(error instanceof Error ? error.message : 'Unable to order investigation.', 'error');
        }
    };

    const handleAddRx = () => {
        if (!rxDraft.drugId || !rxDraft.dosage || !rxDraft.frequency) {
            addToast('Drug, dosage and frequency are required', 'error');
            return;
        }
        setRxItems((prev) => [...prev, rxDraft]);
        setRxDraft({ drugId: '', dosage: '', frequency: '', duration: '', instructions: '' });
    };

    const handleSubmitRx = async () => {
        if (rxItems.length === 0) {
            addToast('Add at least one medication', 'error');
            return;
        }
        const orderId = genId('PHR', state.hospitalConfig.hospitalCode);
        const currentDoctorId = state.currentUser?.staffId || state.currentUser?.id || 'SYSTEM';
        const items = rxItems.map((r) => {
            const drug = state.drugs.find((d) => d.id === r.drugId);
            const qty = calculateDispenseQty(r.frequency, r.duration || '');
            return {
                drugId: r.drugId,
                name: drug ? `${drug.name} (${drug.generic})` : 'Unknown Medicine',
                dosage: r.dosage,
                frequency: r.frequency,
                duration: r.duration || 'As advised',
                instructions: r.instructions || '',
                qty,
            };
        });
        const totalAmount = items.reduce((sum, i) => {
            const d = state.drugs.find((drug) => drug.id === i.drugId);
            return sum + ((d?.price || 0) * Math.max(1, Number(i.qty || 0)));
        }, 0);

        try {
            const savedOrder = await createPharmacyOrder({
                id: orderId,
                patientId: patient.id,
                patientUhid: patient.uhid,
                journeyId: patient.journeyId,
                doctorStaffId: state.currentUser?.staffId || state.currentUser?.id || undefined,
                doctorId: currentDoctorId,
                date: toLocalIsoDate(),
                items,
                status: 'pending',
                billingStatus: 'unbilled',
                totalAmount,
            });
            let savedCharge: any = null;
            try {
                savedCharge = await createUnbilledCharge({
                    id: orderId,
                    patientId: patient.id,
                    patientUhid: patient.uhid,
                    journeyId: patient.journeyId,
                    doctorId: currentDoctorId,
                    date: toLocalIsoDate(),
                    description: `Pharmacy e-Prescription (${items.length} items)`,
                    amount: totalAmount,
                    sourceType: 'pharmacy',
                    sourceId: orderId,
                    status: 'pending',
                });
            } catch (billingError) {
                addToast(billingError instanceof Error ? billingError.message : 'Prescription sent, but billing entry could not be created.', 'info');
            }
            skipNextBackendStateSync(savedCharge ? 2 : 1);
            dispatch({
                type: 'ADD_PHARMACY_ORDER',
                payload: savedOrder,
            });
            if (savedCharge) {
                dispatch({
                    type: 'ADD_UNBILLED_CHARGE',
                    payload: savedCharge,
                });
            }
            setRxItems([]);
            addToast('e-Prescription sent to pharmacy', 'success');
        } catch (error) {
            addToast(error instanceof Error ? error.message : 'Unable to send e-Prescription.', 'error');
        }
    };

    const handleCommitAssessment = async () => {
        const hasAnyInput = Object.values(soapForm).some((value) => value.trim().length > 0);
        if (!hasAnyInput) {
            addToast('Enter at least one SOAP section before commit', 'error');
            return false;
        }

        const latestAppointment = [...history.appointments]
            .sort((a, b) => {
                const leftStamp = new Date(`${a.date || ''} ${a.time || '00:00'}`).getTime();
                const rightStamp = new Date(`${b.date || ''} ${b.time || '00:00'}`).getTime();
                return (Number.isFinite(rightStamp) ? rightStamp : 0) - (Number.isFinite(leftStamp) ? leftStamp : 0);
            })[0];

        try {
            const savedRecord = await createConsultation({
                id: genId('CON', state.hospitalConfig.hospitalCode),
                appointmentId: latestAppointment?.id || 'DIRECT',
                patientId: patient.id,
                patientUhid: patient.uhid,
                patientName: patient.name,
                patientPhone: patient.phone,
                patientEmail: patient.email,
                patientAge: patient.age,
                patientGender: patient.gender,
                patientBloodGroup: patient.bloodGroup,
                patientDiagnosis: patient.diagnosis,
                doctorId: state.currentUser?.staffId || state.currentUser?.id || 'SYSTEM',
                journeyId: patient.journeyId,
                date: new Date().toISOString(),
                chiefComplaint: soapForm.subjective || 'Clinical follow-up',
                vitals: { ...patient.vitals },
                soap: { ...soapForm },
                diagnosisCodes: [],
                prescriptions: [],
            });
            skipNextBackendStateSync();
            dispatch({
                type: 'ADD_CONSULTATION',
                payload: savedRecord.consultation,
            });
            if (savedRecord.patient) {
                dispatch({
                    type: 'UPDATE_PATIENT',
                    payload: savedRecord.patient,
                });
            }
            if (savedRecord.appointment) {
                dispatch({
                    type: 'UPDATE_APPOINTMENT',
                    payload: savedRecord.appointment,
                });
            }
            setSoapForm({ subjective: '', objective: '', assessment: '', plan: '' });
            addToast('Assessment note committed', 'success');
            return true;
        } catch (error) {
            addToast(error instanceof Error ? error.message : 'Unable to save consultation.', 'error');
            return false;
        }
    };

    const handleCompleteVisit = async () => {
        if (!activeAppointment) {
            addToast('No active appointment found for this patient.', 'error');
            return;
        }

        const hasDraftAssessment = Object.values(soapForm).some((value) => value.trim().length > 0);
        if (hasDraftAssessment) {
            const assessmentSaved = await handleCommitAssessment();
            if (!assessmentSaved) return;
        }

        try {
            const status = String(activeAppointment.status || '').toLowerCase();
            const workflowStepsByStatus: Record<string, Array<'checked-in' | 'in-progress' | 'completed'>> = {
                scheduled: ['checked-in', 'in-progress', 'completed'],
                confirmed: ['checked-in', 'in-progress', 'completed'],
                'checked-in': ['in-progress', 'completed'],
                waiting: ['in-progress', 'completed'],
                'in-progress': ['completed'],
                rescheduled: ['checked-in', 'in-progress', 'completed'],
            };
            const workflowSteps = workflowStepsByStatus[status] || ['completed'];
            let savedAppointment = activeAppointment;
            for (const nextStatus of workflowSteps) {
                savedAppointment = await updateAppointment(savedAppointment.id, {
                    ...savedAppointment,
                    status: nextStatus,
                    statusReason: nextStatus === 'completed' ? 'Completed from patient portfolio.' : savedAppointment.statusReason,
                    statusUpdatedAt: new Date().toISOString(),
                });
            }
            skipNextBackendStateSync();
            dispatch({
                type: 'UPDATE_APPOINTMENT',
                payload: savedAppointment,
            });
            addToast('Visit completed and moved to past appointments.', 'success');
        } catch (error) {
            addToast(error instanceof Error ? error.message : 'Unable to complete appointment.', 'error');
        }
    };

    const parseStructuredResultRows = (order?: LabOrder | null): StructuredLabResultRow[] => {
        if (!order?.resultStructuredData) return [];
        try {
            const parsed = JSON.parse(order.resultStructuredData) as { rows?: StructuredLabResultRow[] };
            return Array.isArray(parsed.rows) ? parsed.rows : [];
        } catch {
            return [];
        }
    };

    const selectedDocumentUrl = selectedDocument?.fileUrl || selectedDocument?.fileDataUrl || '';
    const resolveLabDoctorName = (order: LabOrder) =>
        (state.staff || []).find(s => s.id === order.doctorStaffId || s.id === order.doctorId)?.name || order.doctorId || 'Doctor';
    const handleDownloadLabReport = (order: LabOrder) => {
        setPrintLabOrder(order);
    };
    const handleDownloadUploadedDocument = (document: PatientUploadedDocument) => {
        const fileUrl = document.fileUrl || document.fileDataUrl;
        if (!fileUrl) {
            addToast('This document does not have a downloadable file attached.', 'error');
            return;
        }
        downloadUrlAsFile(fileUrl, document.name, document.mimeType);
    };

    const handleOpenPatientDocument = (doc: PatientDocumentRecord) => {
        if (doc.sourceType === 'lab-order' && doc.labOrderId) {
            const order = history.labOrders.find((item) => item.id === doc.labOrderId) || null;
            setSelectedLabOrder(order);
            return;
        }
        if (doc.sourceType === 'uploaded' && doc.uploadedDocument) {
            setSelectedDocument(doc.uploadedDocument);
            return;
        }
        if (doc.tab) setActiveTab(doc.tab);
    };

    const handleSelectDocumentFile = async (file?: File) => {
        if (!file) return;
        try {
            const fileDataUrl = await readFileAsDataUrl(file);
            setDocumentDraft((prev) => ({
                ...prev,
                name: file.name,
                sizeLabel: bytesToSizeLabel(file.size),
                fileDataUrl,
                mimeType: file.type || 'application/octet-stream',
            }));
        } catch {
            addToast('Failed to read document file', 'error');
        }
    };

    const handleUploadDocument = async () => {
        if (!documentDraft.name.trim() || !documentDraft.fileDataUrl) {
            addToast('Choose a document before uploading', 'error');
            return;
        }
        const nextDocument: PatientUploadedDocument = {
            id: genId('PDOC', state.hospitalConfig.hospitalCode),
            name: documentDraft.name.trim(),
            category: documentDraft.category,
            sizeLabel: documentDraft.sizeLabel || '0 B',
            mimeType: documentDraft.mimeType || 'application/octet-stream',
            fileDataUrl: documentDraft.fileDataUrl,
            uploadedOn: new Date().toISOString(),
            notes: documentDraft.notes.trim() || undefined,
        };

        try {
            const savedDocument = await addPatientDocument(patient.id, nextDocument as unknown as Record<string, unknown>);
            setStoredDocuments((current) => [normalizePatientDocument(savedDocument as Record<string, unknown>), ...current]);
            setDocumentDraft({
                name: '',
                category: 'lab-report',
                sizeLabel: '',
                mimeType: '',
                fileDataUrl: '',
                notes: '',
            });
            addToast('Document uploaded', 'success');
        } catch (error) {
            addToast(error instanceof Error ? error.message : 'Unable to upload document.', 'error');
        }
    };

    if (printLabOrder) {
        return (
            <PrintPreviewFrame
                title="Lab Report Preview"
                onClose={() => setPrintLabOrder(null)}
                onDownloadPdf={() => window.print()}
            >
                <PrintableLabReport
                    order={printLabOrder}
                    patient={patient}
                    doctorName={resolveLabDoctorName(printLabOrder)}
                />
            </PrintPreviewFrame>
        );
    }

    return (
        <div className="space-y-4 pb-8">
            <ClinicalWorkspaceHeader
                avatarText={initials}
                title={patient.name}
                statusLabel={statusLabel}
                metaItems={[
                    `Patient ID: ${patient.uhid}`,
                    formatPatientAge(patient.age),
                    patient.gender,
                    patient.bloodGroup,
                    `Ward ${patient.ward || '-'}`,
                    `Bed ${patient.bed || '-'}`,
                    patient.doctor || '-',
                ]}
                actions={
                    <>
                        <div className="h-10 rounded-xl border border-border-light bg-white p-1 flex items-center gap-1">
                            <button
                                onClick={() => setHistoryMode('current')}
                                className={`h-8 px-3 rounded-lg text-[11px] font-black uppercase tracking-wider ${historyMode === 'current' ? 'bg-primary text-white' : 'text-text-muted hover:bg-gray-50'}`}
                            >
                                Current
                            </button>
                            <button
                                onClick={() => setHistoryMode('full')}
                                className={`h-8 px-3 rounded-lg text-[11px] font-black uppercase tracking-wider ${historyMode === 'full' ? 'bg-primary text-white' : 'text-text-muted hover:bg-gray-50'}`}
                            >
                                Full History
                            </button>
                        </div>
                        <button onClick={() => navigate('/patients')} className="h-10 px-4 rounded-xl border border-border-light text-text-muted hover:bg-gray-50 flex items-center gap-2">
                            <span className="material-icons-outlined text-sm">arrow_back</span>
                            Back
                        </button>
                    </>
                }
            />
            <ClinicalWorkspaceTabs tabs={canViewFinancialLedger ? tabs : tabs.filter((tab) => tab.id !== 'ledger')} activeTab={activeTab} onChange={setActiveTab} />

            <div className="bg-surface-light rounded-2xl border border-border-light shadow-sm p-5 min-h-[70vh] overflow-visible">
                <div className="grid grid-cols-1 xl:grid-cols-3 gap-4 mb-5">
                    <div className="rounded-2xl border border-border-light bg-white p-4 shadow-sm xl:col-span-2">
                        <h3 className="text-xs font-black uppercase tracking-widest text-text-muted mb-3">Patient Summary</h3>
                        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-sm">
                            <div><p className="text-[10px] font-black uppercase tracking-wider text-text-muted">Phone</p><p className="font-semibold text-text-main">{patient.phone || '--'}</p></div>
                            <div><p className="text-[10px] font-black uppercase tracking-wider text-text-muted">Email</p><p className="font-semibold text-text-main break-all">{patient.email || '--'}</p></div>
                            <div><p className="text-[10px] font-black uppercase tracking-wider text-text-muted">Diagnosis</p><p className="font-semibold text-text-main">{patient.diagnosis || '--'}</p></div>
                            <div><p className="text-[10px] font-black uppercase tracking-wider text-text-muted">Registration</p><p className="font-semibold text-text-main">{patient.regDate || '--'}{patient.regTime ? `, ${patient.regTime}` : ''}</p></div>
                            <div><p className="text-[10px] font-black uppercase tracking-wider text-text-muted">Emergency Contact</p><p className="font-semibold text-text-main">{patient.emergencyContactName || '--'}</p></div>
                            <div><p className="text-[10px] font-black uppercase tracking-wider text-text-muted">Emergency Phone</p><p className="font-semibold text-text-main">{patient.emergencyContactPhone || '--'}</p></div>
                            <div className="md:col-span-3"><p className="text-[10px] font-black uppercase tracking-wider text-text-muted">Address</p><p className="font-semibold text-text-main">{patient.address || '--'}</p></div>
                        </div>
                    </div>
                    <div className="rounded-2xl border border-border-light bg-white p-4 shadow-sm">
                        <h3 className="text-xs font-black uppercase tracking-widest text-text-muted mb-3">Clinical Notes</h3>
                        <div className="space-y-3 text-sm">
                            <div><p className="text-[10px] font-black uppercase tracking-wider text-text-muted">Allergies</p><p className="font-semibold text-text-main">{patient.allergies || '--'}</p></div>
                            <div><p className="text-[10px] font-black uppercase tracking-wider text-text-muted">Medical History</p><p className="font-semibold text-text-main">{patient.medicalHistory || '--'}</p></div>
                            <div><p className="text-[10px] font-black uppercase tracking-wider text-text-muted">Admission</p><p className="font-semibold text-text-main">{patient.admitDate || '--'}{patient.ward ? ` | ${patient.ward}` : ''}{patient.bed ? ` / Bed ${patient.bed}` : ''}</p></div>
                        </div>
                    </div>
                </div>

                {activeTab === 'clinical-path' && (
                    <div className="space-y-5">
                        <div className="flex items-center justify-between">
                            <h3 className="text-xl font-black text-text-main">Clinical Path Timeline</h3>
                            <span className="px-3 py-1 rounded-full text-[11px] font-black bg-indigo-100 text-indigo-700">{historyMode === 'current' ? 'Current Journey' : 'Complete Journey'}</span>
                        </div>
                        {timelineEvents.length === 0 ? (
                            <EmptyState icon="timeline" title="No Path Events Yet" description="Appointments and consultations will build the patient journey here." />
                        ) : (
                            <div className="relative pl-4">
                                <div className="absolute left-[9px] top-1 bottom-1 w-[2px] bg-gradient-to-b from-blue-300 via-indigo-300 to-emerald-300 rounded-full"></div>
                                <div className="space-y-4">
                                    {timelineEvents.map((event) => (
                                        <div key={event.id} className="relative pl-6">
                                            <div className="rounded-2xl border border-border-light bg-white p-4 shadow-sm hover:shadow-md transition-shadow">
                                                <div className="flex items-start justify-between gap-3">
                                                    <div className="flex items-start gap-3">
                                                        <div className={`h-11 w-11 rounded-xl bg-gradient-to-br ${event.accent} text-white flex items-center justify-center shadow-md`}>
                                                            <span className="material-icons-outlined text-[20px]">{event.icon}</span>
                                                        </div>
                                                        <div>
                                                            <p className="text-[11px] font-black uppercase tracking-wider text-text-muted">{event.kind}</p>
                                                            <p className="text-base font-black text-text-main mt-1">{event.title}</p>
                                                            <p className="text-xs text-text-muted mt-1">{event.subtitle}</p>
                                                        </div>
                                                    </div>
                                                    <span className="px-2.5 py-1 rounded-lg text-[10px] font-black bg-slate-100 text-slate-700">{formatDate(event.date)}</span>
                                                </div>
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            </div>
                        )}
                    </div>
                )}

                {activeTab === 'assessments' && (
                    <div className="space-y-5">
                        <div className="flex items-center justify-between gap-3 flex-wrap">
                            <h3 className="text-xl font-black text-text-main">Clinical SOAP Documentation</h3>
                            <div className="flex items-center gap-2">
                                <button type="button" onClick={handleCommitAssessment} className="ui-btn ui-btn-accent px-5 py-2.5 text-xs font-black uppercase tracking-wider shadow-md">Commit Note</button>
                                {activeAppointment && (
                                    <button type="button" onClick={handleCompleteVisit} className="ui-btn ui-btn-primary px-5 py-2.5 text-xs font-black uppercase tracking-wider shadow-md">
                                        Complete Visit
                                    </button>
                                )}
                            </div>
                        </div>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                            <div className="rounded-2xl border border-blue-100 bg-gradient-to-br from-blue-50 to-white p-4 min-h-[320px]">
                                <FormField label="Subjective Narrative">
                                    <FormTextarea className="min-h-[230px]" rows={8} value={soapForm.subjective} onChange={(e) => setSoapForm((p) => ({ ...p, subjective: e.target.value }))} placeholder="Chief complaints and symptom story..." />
                                </FormField>
                            </div>
                            <div className="rounded-2xl border border-indigo-100 bg-gradient-to-br from-indigo-50 to-white p-4 min-h-[320px]">
                                <FormField label="Objective Narrative">
                                    <FormTextarea className="min-h-[230px]" rows={8} value={soapForm.objective} onChange={(e) => setSoapForm((p) => ({ ...p, objective: e.target.value }))} placeholder="Vitals, findings, exam observations..." />
                                </FormField>
                            </div>
                            <div className="rounded-2xl border border-emerald-100 bg-gradient-to-br from-emerald-50 to-white p-4 min-h-[320px]">
                                <FormField label="Assessment">
                                    <FormTextarea className="min-h-[230px]" rows={8} value={soapForm.assessment} onChange={(e) => setSoapForm((p) => ({ ...p, assessment: e.target.value }))} placeholder="Working diagnosis and clinical impression..." />
                                </FormField>
                            </div>
                            <div className="rounded-2xl border border-amber-100 bg-gradient-to-br from-amber-50 to-white p-4 min-h-[320px]">
                                <FormField label="Plan">
                                    <FormTextarea className="min-h-[230px]" rows={8} value={soapForm.plan} onChange={(e) => setSoapForm((p) => ({ ...p, plan: e.target.value }))} placeholder="Treatment plan, medication, investigations, follow-up..." />
                                </FormField>
                            </div>
                        </div>
                    </div>
                )}

                {activeTab === 'investigations' && (
                    <div className="space-y-5">
                        <div className="flex items-center justify-between">
                            <h3 className="text-xl font-black text-text-main">Investigations</h3>
                            <span className="px-3 py-1 rounded-full text-[11px] font-black bg-cyan-100 text-cyan-700">{labOrdersView.length} visible</span>
                        </div>
                        <div className="rounded-2xl border border-cyan-100 bg-gradient-to-br from-cyan-50 to-white p-4">
                            <FormRow cols={4}>
                                <FormField label="Test Name">
                                    <FormSearchSelect
                                        value={labForm.testName}
                                        options={filteredLabTestOptions}
                                        onSelectValue={(value) => {
                                            const matchedTemplate = labTemplateOptions.templates.find((t) => t.testName === value);
                                            setLabForm((p) => ({
                                                ...p,
                                                testName: value,
                                                category: matchedTemplate?.category || p.category,
                                            }));
                                        }}
                                        placeholder="Search lab test..."
                                        allowCustom={false}
                                    />
                                </FormField>
                                <FormField label="Category">
                                    <FormSearchSelect
                                        value={labForm.category}
                                        options={labTemplateOptions.categories}
                                        onSelectValue={(value) =>
                                            setLabForm((p) => ({
                                                ...p,
                                                category: value,
                                                testName:
                                                    p.testName &&
                                                    labTemplateOptions.templates.some((t) => t.category === value && t.testName === p.testName)
                                                        ? p.testName
                                                        : '',
                                            }))
                                        }
                                        placeholder="Search category..."
                                        allowCustom={false}
                                    />
                                </FormField>
                                <FormField label="Urgency">
                                    <FormSelect value={labForm.urgency} onChange={(e) => setLabForm((p) => ({ ...p, urgency: e.target.value as 'routine' | 'urgent' | 'stat' }))} options={[{ value: 'routine', label: 'Routine' }, { value: 'urgent', label: 'Urgent' }, { value: 'stat', label: 'STAT' }]} />
                                </FormField>
                                <FormField label="Price">
                                    <FormInput type="number" value={labForm.price} onChange={(e) => setLabForm((p) => ({ ...p, price: Number(e.target.value) || 0 }))} />
                                </FormField>
                            </FormRow>
                            <div className="mt-3">
                                <button type="button" onClick={handleAddLabOrder} className="ui-btn ui-btn-primary px-5 py-2.5 text-xs font-black uppercase tracking-wider shadow-md shadow-primary/20">Order & Send To Lab</button>
                            </div>
                        </div>
                        <div className="space-y-3">
                            {labOrdersView.length === 0 && <EmptyState icon="science" title="No Investigations Yet" description="Order and route investigations to lab from the panel above." />}
                            {labOrdersView.map((l) => (
                                <button
                                    key={l.id}
                                    type="button"
                                    onClick={() => setSelectedLabOrder(l)}
                                    className="w-full p-4 rounded-2xl border border-border-light bg-white shadow-sm text-left hover:shadow-md hover:border-cyan-200 transition-all"
                                >
                                    <div className="flex items-start justify-between gap-3">
                                        <div>
                                            <p className="text-sm font-black text-text-main">{l.testName}</p>
                                            <p className="text-xs text-text-muted mt-1">{formatDate(l.date)} | {getLabOrderLifecycleLabel(l)}</p>
                                            <p className="text-xs text-text-muted mt-2">{l.result || l.resultDetails || l.category || 'Click to view details and results'}</p>
                                        </div>
                                        <div className="flex items-center gap-2">
                                            <span className={`px-2.5 py-1 rounded-lg text-[10px] font-black ${l.urgency === 'stat' ? 'bg-red-100 text-red-700' : l.urgency === 'urgent' ? 'bg-amber-100 text-amber-700' : 'bg-blue-100 text-blue-700'}`}>{l.urgency.toUpperCase()}</span>
                                            <span className={`px-2.5 py-1 rounded-lg text-[10px] font-black uppercase ${isLabOrderHistoryItem(l) ? 'bg-emerald-100 text-emerald-700' : isLabOrderPending(l) ? 'bg-amber-100 text-amber-700' : 'bg-slate-100 text-slate-700'}`}>{isLabOrderHistoryItem(l) ? 'Published' : String(l.status)}</span>
                                            <span className="px-2.5 py-1 rounded-lg text-[10px] font-black bg-cyan-50 text-cyan-700 uppercase">Details</span>
                                        </div>
                                    </div>
                                </button>
                            ))}
                        </div>
                    </div>
                )}

                {activeTab === 'medications' && (
                    <div className="space-y-5">
                        <div className="flex items-center justify-between">
                            <h3 className="text-xl font-black text-text-main">Medication & e-Prescription</h3>
                            <button type="button" onClick={handleSubmitRx} className="ui-btn ui-btn-accent px-5 py-2.5 text-xs font-black uppercase tracking-wider shadow-md">Send To Pharmacy</button>
                        </div>
                        <div className="rounded-2xl border border-emerald-100 bg-gradient-to-br from-emerald-50 to-white p-4">
                            <FormRow cols={4}>
                                <FormField label="Medicine">
                                    <FormSelect value={rxDraft.drugId} onChange={(e) => setRxDraft((p) => ({ ...p, drugId: e.target.value }))} options={state.drugs.map((d) => ({ value: d.id, label: `${d.name} (${d.generic})` }))} />
                                </FormField>
                                <FormField label="Dosage">
                                    <FormInput value={rxDraft.dosage} onChange={(e) => setRxDraft((p) => ({ ...p, dosage: e.target.value }))} placeholder="500 mg" />
                                </FormField>
                                <FormField label="Frequency">
                                    <FormSelect
                                        value={rxDraft.frequency}
                                        onChange={(e) => setRxDraft((p) => ({ ...p, frequency: e.target.value }))}
                                        options={frequencyOptions}
                                        placeholder="Select frequency..."
                                    />
                                </FormField>
                                <FormField label="Duration">
                                    <FormInput value={rxDraft.duration} onChange={(e) => setRxDraft((p) => ({ ...p, duration: e.target.value }))} placeholder="5 days" />
                                </FormField>
                            </FormRow>
                            <div className="mt-3">
                                <FormField label="Instructions">
                                    <FormInput value={rxDraft.instructions} onChange={(e) => setRxDraft((p) => ({ ...p, instructions: e.target.value }))} placeholder="After food" />
                                </FormField>
                            </div>
                            <div className="mt-3">
                                <button type="button" onClick={handleAddRx} className="ui-btn ui-btn-secondary px-5 py-2.5 text-xs font-black uppercase tracking-wider border border-primary/30 text-primary hover:bg-primary-light">Add Medication</button>
                            </div>
                        </div>
                        <div className="space-y-3">
                            {rxItems.length === 0 && <p className="text-xs text-text-muted">No draft medications yet.</p>}
                            {rxItems.map((r, idx) => {
                                const drug = state.drugs.find((d) => d.id === r.drugId);
                                return (
                                    <div key={`${r.drugId}-${idx}`} className="p-4 rounded-2xl border border-border-light bg-white shadow-sm flex items-center justify-between">
                                        <div>
                                            <p className="text-sm font-black text-text-main">{drug?.name || 'Unknown medicine'}</p>
                                            <p className="text-xs text-text-muted mt-1">{r.dosage} | {r.frequency} | {r.duration || 'As advised'}</p>
                                        </div>
                                        <button type="button" onClick={() => setRxItems((prev) => prev.filter((_, i) => i !== idx))} className="text-red-500 hover:bg-red-50 rounded p-1.5">
                                            <span className="material-icons-outlined text-sm">delete</span>
                                        </button>
                                    </div>
                                );
                            })}
                            {medsHistoryView.length > 0 && (
                                <div className="mt-5">
                                    <p className="text-xs font-black uppercase tracking-wider text-text-muted mb-2">Pharmacy History</p>
                                    <div className="space-y-2">
                                        {medsHistoryView.map((m) => (
                                            <div key={m.id} className="p-3 rounded-xl border border-border-light bg-white/70 flex items-center justify-between">
                                                <div>
                                                    <p className="text-sm font-bold text-text-main">{formatDate(m.date)}</p>
                                                    <p className="text-xs text-text-muted">{m.items.length} items | {String(m.status).toUpperCase()}</p>
                                                </div>
                                                <span className="text-sm font-black text-text-main">Rs {Number(m.totalAmount || 0).toFixed(2)}</span>
                                            </div>
                                        ))}
                                    </div>
                                </div>
                            )}
                        </div>
                    </div>
                )}

                {activeTab === 'documents' && (
                    <div className="space-y-5">
                        <h3 className="text-xl font-black text-text-main">Documents</h3>
                        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
                            {docTiles.map((doc) => (
                                <div key={doc.id} className="rounded-2xl border border-border-light bg-white shadow-sm overflow-hidden">
                                    <div className={`h-2 bg-gradient-to-r ${doc.accent}`}></div>
                                    <div className="p-4">
                                        <div className="flex items-center justify-between">
                                            <span className="material-icons-outlined text-text-muted">{doc.icon}</span>
                                            <span className="text-xl font-black text-text-main">{doc.count}</span>
                                        </div>
                                        <p className="text-sm font-black text-text-main mt-3">{doc.title}</p>
                                        <p className="text-xs text-text-muted mt-1">{doc.description}</p>
                                    </div>
                                </div>
                            ))}
                        </div>
                        <div className="rounded-2xl border border-cyan-100 bg-gradient-to-br from-cyan-50 to-white p-4">
                            <div className="flex items-center justify-between gap-3 mb-4">
                                <div>
                                    <p className="text-sm font-black text-text-main">Upload External Reports</p>
                                    <p className="text-xs text-text-muted mt-1">Store X-ray, scan, lab PDF, referral note, or other patient documents here.</p>
                                    {documentUploadHint && <p className="text-xs font-semibold text-cyan-700 mt-2">{documentUploadHint}</p>}
                                </div>
                                <span className="px-3 py-1 rounded-full text-[11px] font-black bg-white text-cyan-700 border border-cyan-100">{uploadedDocuments.length} uploaded</span>
                            </div>
                            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
                                <FormField label="Choose File">
                                    <label className="h-12 px-4 rounded-xl border border-dashed border-cyan-200 bg-white flex items-center justify-between gap-3 cursor-pointer hover:border-cyan-300">
                                        <span className="truncate text-sm text-text-main">{documentDraft.fileDataUrl ? documentDraft.name : 'Select image or PDF'}</span>
                                        <span className="material-icons-outlined text-cyan-700">upload_file</span>
                                        <input type="file" accept="image/*,.pdf,application/pdf,.doc,.docx" className="hidden" onChange={(e) => void handleSelectDocumentFile(e.target.files?.[0])} />
                                    </label>
                                </FormField>
                                <FormField label="Category">
                                    <FormSelect
                                        value={documentDraft.category}
                                        onChange={(e) => setDocumentDraft((prev) => ({ ...prev, category: e.target.value as PatientUploadedDocument['category'] }))}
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
                                    <FormInput value={documentDraft.name} onChange={(e) => setDocumentDraft((prev) => ({ ...prev, name: e.target.value }))} placeholder="Chest X-Ray Report" />
                                </FormField>
                                <FormField label="Notes">
                                    <FormInput value={documentDraft.notes} onChange={(e) => setDocumentDraft((prev) => ({ ...prev, notes: e.target.value }))} placeholder="Optional clinical note" />
                                </FormField>
                            </div>
                            <div className="mt-4 flex items-center justify-between gap-3">
                                <p className="text-xs text-text-muted">{documentDraft.sizeLabel ? `File size: ${documentDraft.sizeLabel}` : 'PDF, image, and office documents are supported.'}</p>
                                <button onClick={handleUploadDocument} className="ui-btn ui-btn-primary px-5 py-2.5 text-xs font-black uppercase tracking-wider shadow-md shadow-primary/20">
                                    Upload Document
                                </button>
                            </div>
                        </div>
                        <div className="p-4 rounded-2xl border border-border-light bg-white">
                            {patientDocuments.length === 0 ? (
                                <p className="text-sm text-text-muted">No patient documents yet. New assessments, investigation reports, prescriptions, and billing records will appear here.</p>
                            ) : (
                                <div className="space-y-3">
                                    {patientDocuments.map((doc) => (
                                        <div key={doc.id} className="p-3 rounded-xl border border-border-light bg-slate-50 flex items-center justify-between gap-3">
                                            <div className="min-w-0">
                                                <p className="text-sm font-black text-text-main flex items-center gap-2">
                                                    <span className="material-icons-outlined text-base text-text-muted">{doc.icon}</span>
                                                    <span className="truncate">{doc.title}</span>
                                                </p>
                                                <p className="text-xs text-text-muted mt-1">{formatDate(doc.date)} | {doc.status}</p>
                                                <p className="text-xs text-text-muted mt-1 truncate">{doc.summary}</p>
                                            </div>
                                            <div className="flex items-center gap-2">
                                                {(doc.sourceType === 'uploaded' || doc.sourceType === 'lab-order') && (
                                                    <button
                                                        onClick={() => {
                                                            if (doc.sourceType === 'uploaded' && doc.uploadedDocument) {
                                                                handleDownloadUploadedDocument(doc.uploadedDocument);
                                                                return;
                                                            }
                                                            if (doc.sourceType === 'lab-order' && doc.labOrderId) {
                                                                const order = history.labOrders.find((item) => item.id === doc.labOrderId);
                                                                if (order) handleDownloadLabReport(order);
                                                            }
                                                        }}
                                                        className="px-3 py-1.5 rounded-lg border border-emerald-200 bg-emerald-50 text-xs font-black uppercase tracking-wider text-emerald-700 hover:bg-emerald-100 whitespace-nowrap"
                                                    >
                                                        Download
                                                    </button>
                                                )}
                                                <button
                                                    onClick={() => handleOpenPatientDocument(doc)}
                                                    className="px-3 py-1.5 rounded-lg border border-border-light text-xs font-black uppercase tracking-wider text-text-main hover:bg-white whitespace-nowrap"
                                                >
                                                    {doc.sourceType === 'uploaded' ? 'Preview' : doc.sourceType === 'lab-order' ? 'View Report' : 'Open'}
                                                </button>
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            )}
                        </div>
                    </div>
                )}

                {canViewFinancialLedger && activeTab === 'ledger' && (
                    <div className="space-y-5">
                        <h3 className="text-xl font-black text-text-main">Financial Ledger</h3>
                        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                            <div className="rounded-2xl border border-amber-100 bg-amber-50 p-4">
                                <p className="text-[11px] uppercase tracking-wider text-amber-700 font-black">Pending Lines</p>
                                <p className="text-2xl font-black text-text-main mt-1">{ledgerView.filter((c) => c.status === 'pending').length}</p>
                            </div>
                            <div className="rounded-2xl border border-blue-100 bg-blue-50 p-4">
                                <p className="text-[11px] uppercase tracking-wider text-blue-700 font-black">Visible Entries</p>
                                <p className="text-2xl font-black text-text-main mt-1">{ledgerView.length}</p>
                            </div>
                            <div className="rounded-2xl border border-emerald-100 bg-emerald-50 p-4">
                                <p className="text-[11px] uppercase tracking-wider text-emerald-700 font-black">Total Amount</p>
                                <p className="text-2xl font-black text-text-main mt-1">Rs {ledgerView.reduce((sum, c) => sum + Number(c.amount || 0), 0).toFixed(2)}</p>
                            </div>
                        </div>
                        <div className="space-y-3">
                            {ledgerView.length === 0 && <EmptyState icon="account_balance_wallet" title="No Ledger Items" description="No pending charges for this patient." />}
                            {ledgerView.map((c) => (
                                <div key={c.id} className="p-4 rounded-2xl border border-border-light bg-white shadow-sm flex items-center justify-between">
                                    <div>
                                        <p className="text-sm font-black text-text-main">{c.description}</p>
                                        <p className="text-xs text-text-muted mt-1">{formatDate(c.date)} | {c.sourceType.toUpperCase()} | {String(c.status).toUpperCase()}</p>
                                    </div>
                                    <p className="text-base font-black text-text-main">Rs {c.amount.toFixed(2)}</p>
                                </div>
                            ))}
                        </div>
                    </div>
                )}

                {shouldShowClinicalPathFooterAction && (
                    <div className="pt-2">
                        <div className="flex justify-end">
                            <div className="flex items-center gap-3 rounded-2xl border border-primary/15 bg-white px-4 py-3 shadow-sm">
                                <p className="text-xs font-bold uppercase tracking-wider text-text-muted">Visit Action</p>
                                <button
                                    type="button"
                                    onClick={handleCompleteVisit}
                                    className="ui-btn ui-btn-primary px-5 py-2.5 text-xs font-black uppercase tracking-wider shadow-md"
                                >
                                    Complete Visit
                                </button>
                            </div>
                        </div>
                    </div>
                )}
            </div>

            <Modal open={!!selectedLabOrder} onClose={() => setSelectedLabOrder(null)} title={selectedLabOrder ? `Lab Report - ${selectedLabOrder.testName}` : 'Lab Report'} size="full">
                {selectedLabOrder && (
                    <div className="space-y-4">
                        <div className="flex justify-end gap-2 print:hidden">
                            <button
                                onClick={() => handleDownloadLabReport(selectedLabOrder)}
                                className="px-4 py-2 rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-700 text-sm font-semibold hover:bg-emerald-100 flex items-center gap-2"
                            >
                                <span className="material-icons-outlined text-lg">picture_as_pdf</span>
                                Download PDF
                            </button>
                            <button
                                onClick={() => setPrintLabOrder(selectedLabOrder)}
                                className="px-4 py-2 rounded-lg bg-primary text-white text-sm font-semibold hover:bg-primary-dark flex items-center gap-2"
                            >
                                <span className="material-icons-outlined text-lg">print</span>
                                Print Report
                            </button>
                        </div>
                        <PrintableLabReport
                            order={selectedLabOrder}
                            patient={patient}
                            doctorName={resolveLabDoctorName(selectedLabOrder)}
                        />

                        {!isLabOrderHistoryItem(selectedLabOrder) && !selectedLabOrder.result && !String(selectedLabOrder.resultDetails || '').trim() && parseStructuredResultRows(selectedLabOrder).length === 0 && (
                            <div className="rounded-2xl border border-amber-100 bg-amber-50 p-4 print:hidden">
                                <p className="text-sm font-semibold text-amber-800">This investigation has been routed to the lab, but no final result has been published yet.</p>
                            </div>
                        )}
                    </div>
                )}
            </Modal>

            <Modal open={!!selectedDocument} onClose={() => setSelectedDocument(null)} title={selectedDocument ? selectedDocument.name : 'Document Preview'} size="full">
                {selectedDocument && (
                    <div className="space-y-4">
                        <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
                            <div className="rounded-xl border border-border-light bg-slate-50 p-3">
                                <p className="text-xs text-text-muted">Category</p>
                                <p className="text-sm font-black text-text-main mt-1 capitalize">{selectedDocument.category.replace(/-/g, ' ')}</p>
                            </div>
                            <div className="rounded-xl border border-border-light bg-slate-50 p-3">
                                <p className="text-xs text-text-muted">Uploaded</p>
                                <p className="text-sm font-black text-text-main mt-1">{formatDate(selectedDocument.uploadedOn)}</p>
                            </div>
                            <div className="rounded-xl border border-border-light bg-slate-50 p-3">
                                <p className="text-xs text-text-muted">Type</p>
                                <p className="text-sm font-black text-text-main mt-1">{selectedDocument.mimeType || 'Unknown'}</p>
                            </div>
                            <div className="rounded-xl border border-border-light bg-slate-50 p-3">
                                <p className="text-xs text-text-muted">Size</p>
                                <p className="text-sm font-black text-text-main mt-1">{selectedDocument.sizeLabel}</p>
                            </div>
                        </div>

                        {selectedDocument.notes && (
                            <div className="rounded-xl border border-border-light bg-slate-50 p-3">
                                <p className="text-xs font-black uppercase tracking-wider text-text-muted">Notes</p>
                                <p className="text-sm text-text-main mt-2">{selectedDocument.notes}</p>
                            </div>
                        )}

                        {selectedDocumentUrl && selectedDocument.mimeType?.startsWith('image/') && (
                            <div className="rounded-2xl border border-border-light bg-slate-50 p-4 flex justify-center">
                                <img src={selectedDocumentUrl} alt={selectedDocument.name} className="max-h-[72vh] w-auto rounded-xl border border-border-light bg-white" />
                            </div>
                        )}

                        {selectedDocumentUrl && selectedDocument.mimeType === 'application/pdf' && (
                            <div className="rounded-2xl border border-border-light bg-slate-50 overflow-hidden">
                                <iframe title={selectedDocument.name} src={selectedDocumentUrl} className="w-full h-[75vh] bg-white" />
                            </div>
                        )}

                        {selectedDocumentUrl && !selectedDocument.mimeType?.startsWith('image/') && selectedDocument.mimeType !== 'application/pdf' && (
                            <div className="rounded-2xl border border-border-light bg-slate-50 p-5">
                                <p className="text-sm text-text-main">Preview is not available for this file type inside the app, but the file is stored and can still be opened in a new tab.</p>
                            </div>
                        )}

                        {selectedDocumentUrl && (
                            <div className="flex justify-end gap-2">
                                <button
                                    type="button"
                                    onClick={() => handleDownloadUploadedDocument(selectedDocument)}
                                    className="px-4 py-2 rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-700 text-sm font-semibold hover:bg-emerald-100"
                                >
                                    Download
                                </button>
                                <a href={selectedDocumentUrl} target="_blank" rel="noreferrer" className="px-4 py-2 rounded-lg bg-primary text-white text-sm font-semibold hover:bg-primary-dark">
                                    Open In New Tab
                                </a>
                            </div>
                        )}
                    </div>
                )}
            </Modal>
        </div>
    );
}



