import { useState, useEffect, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { useDataStore, genId, genJourneyId, getPatientHistory, skipNextBackendStateSync, type Invoice, type LedgerTransaction, type Patient, type UnbilledCharge } from '../context/dataStore';
import { usePermissions } from '../context/permissions';
import Modal from '../components/ui/Modal';
import ConfirmDialog from '../components/ui/ConfirmDialog';
import EmptyState from '../components/ui/EmptyState';
import Pagination from '../components/ui/Pagination';
import PrintPreviewFrame from '../components/ui/PrintPreviewFrame';
import PrintableDischargeSummary, { type DischargeData } from '../components/ui/PrintableDischargeSummary';
import { ButtonBusyDots } from '../components/ui/Button';
import { FormField, FormInput, FormSelect, FormTextarea, FormSection, FormRow, FormSearchSelect } from '../components/ui/form';
import { useFormValidation } from '../hooks/useFormValidation';
import { useToast } from '../components/ui/Toast';
import { assignBed, createPatient, createPharmacyOrder, createUnbilledCharge, deletePatient as deletePatientRequest, getNextGeneratedId, releaseBed, updatePatient as updatePatientRequest } from '../utils/api';
import { getPatientWorkspacePath } from '../utils/appointments';
import { isDoctorRosterMember, isDoctorScopedRole } from '../utils/roles';
import { filterDoctorScopedHistory, patientMatchesDoctorUser } from '../utils/doctorScope';
import { downloadReactElementAsHtml, sanitizeDownloadName } from '../utils/downloads';

const statusBadge: Record<string, string> = {
    admitted: 'bg-blue-100 text-blue-700',
    critical: 'bg-red-100 text-red-700',
    outpatient: 'bg-green-100 text-green-700',
    discharged: 'bg-gray-100 text-gray-600',
    ot: 'bg-purple-100 text-purple-700',
};

const emptyPatient: Omit<Patient, 'id'> = {
    uhid: '', name: '', age: 0, gender: 'F', phone: '', bloodGroup: 'O+', ward: '', bed: '', admitDate: '', doctor: '', diagnosis: '', status: 'outpatient',
    vitals: { bp: '', pulse: '', temp: '', spo2: '' },
    email: '', emergencyContactName: '', emergencyContactPhone: '', address: '', medicalHistory: '', allergies: '', regDate: '', regTime: ''
};

type BabyDischargeDetails = {
    sex: string;
    weightKg: string;
    condition: string;
    feeding: string;
};

type DischargePreviewSectionType = 'textarea' | 'list' | 'table';
type DischargePreviewSectionKey = 'treatmentSummary' | 'medications' | 'followUp';

type DischargePreviewTable = {
    headers: string[];
    rows: string[][];
};

type DischargeFormState = {
    diagnosis: string;
    condition: string;
    dischargeDate: string;
    treatmentSummary: string;
    medications: string;
    followUp: string;
    previewTypes: Record<DischargePreviewSectionKey, DischargePreviewSectionType>;
    hasBabyDetails: boolean;
    babyDetails: BabyDischargeDetails;
};

const dischargePreviewTypeOptions = [
    { value: 'textarea', label: 'Paragraph' },
    { value: 'list', label: 'List' },
    { value: 'table', label: 'Table Grid' }
] as const;

const dischargePreviewSections: { key: DischargePreviewSectionKey; label: string }[] = [
    { key: 'treatmentSummary', label: 'Treatment Summary' },
    { key: 'medications', label: 'Medications at Discharge' },
    { key: 'followUp', label: 'Follow-up Instructions' }
];

const splitDischargeListItems = (value: string): string[] =>
    value
        .split(/\n/)
        .map(v => v.replace(/^((\d+[\.\)])|[\u2022\-])\s*/, '').trim())
        .filter(Boolean);

const parseDischargeTable = (value: string): DischargePreviewTable | null => {
    const lines = value
        .split(/\n/)
        .map(line => line.trim())
        .filter(Boolean);

    if (lines.length < 2) return null;

    const splitRow = (line: string): string[] => {
        if (line.includes('|')) {
            const cells = line.split('|').map(cell => cell.trim());
            if (cells[0] === '') cells.shift();
            if (cells[cells.length - 1] === '') cells.pop();
            return cells;
        }
        if (line.includes('\t')) {
            return line.split('\t').map(cell => cell.trim());
        }
        return line.split(',').map(cell => cell.trim());
    };

    const rows = lines
        .map(splitRow)
        .filter(row => row.some(cell => cell.length > 0));

    if (rows.length < 2) return null;

    const headers = rows[0].map((cell, idx) => cell || `Column ${idx + 1}`);
    const normalizedRows = rows.slice(1).map(row =>
        headers.map((_, idx) => row[idx] || '-')
    );

    return { headers, rows: normalizedRows };
};

const defaultBabyDischargeDetails: BabyDischargeDetails = {
    sex: '',
    weightKg: '',
    condition: '',
    feeding: ''
};

const defaultDischargeFormState = (): DischargeFormState => ({
    diagnosis: '',
    condition: 'Stable - Improved',
    dischargeDate: new Date().toISOString().split('T')[0],
    treatmentSummary: '',
    medications: '',
    followUp: '',
    previewTypes: {
        treatmentSummary: 'textarea',
        medications: 'list',
        followUp: 'textarea'
    },
    hasBabyDetails: false,
    babyDetails: { ...defaultBabyDischargeDetails }
});

export default function PatientsPage() {
    const { state, dispatch } = useDataStore();
    const { addToast } = useToast();
    const navigate = useNavigate();
    const { create: canCreate, update: canUpdate, delete: canDelete } = usePermissions('patients');
    const [actionMenuOpen, setActionMenuOpen] = useState<string | null>(null);
    const [actionMenuPosition, setActionMenuPosition] = useState<{ top: number; left: number } | null>(null);
    const patients = state.patients;
    const currentUser = state.currentUser;
    const canViewFinancialLedger = currentUser?.role === 'Admin' || currentUser?.role === 'Super Admin';
    const isDoctorScopedUser = isDoctorScopedRole(currentUser?.role);
    const doctors = state.staff.filter(isDoctorRosterMember);
    const wards = state.wards;

    const [search, setSearch] = useState('');
    const [showRegForm, setShowRegForm] = useState(false);
    const [editingPatient, setEditingPatient] = useState<Patient | null>(null);
    const [form, setForm] = useState(emptyPatient);
    const [isManualUHID, setIsManualUHID] = useState(false);
    const [nextUhidPreview, setNextUhidPreview] = useState('');
    const [deleteTarget, setDeleteTarget] = useState<Patient | null>(null);
    const [isSavingPatient, setIsSavingPatient] = useState(false);

    const visiblePatients = useMemo(() => {
        if (!currentUser) return patients;
        if (!currentUser.role || !['Consultancy', 'Clinical', 'Chief Medical Officer', 'Senior Consultant', 'Doctor', 'Senior Doctor', 'Junior Doctor'].includes(currentUser.role)) {
            return patients;
        }
        return patients.filter((patient) => patientMatchesDoctorUser(patient, currentUser, state.consultations || []));
    }, [currentUser, patients, state.consultations]);
    const [selectedPatientUhid, setSelectedPatientUhid] = useState<string | null>(null);
    const selectedPatient = useMemo(() => visiblePatients.find(p => p.uhid === selectedPatientUhid) || null, [visiblePatients, selectedPatientUhid]);
    const [activeProfileTab, setActiveProfileTab] = useState<'timeline' | 'emr' | 'labs' | 'prescriptions' | 'financial'>('timeline');

    const historyData = useMemo(() => {
        if (!selectedPatient) return { appointments: [], consultations: [], labResults: [], surgeries: [], pharmacyOrders: [], labOrders: [], unbilledCharges: [] };
        return filterDoctorScopedHistory(getPatientHistory(state, selectedPatient.uhid), currentUser);
    }, [currentUser, selectedPatient, state]);
    const financialData = {
        invoices: [] as Invoice[],
        ledgerTransactions: [] as LedgerTransaction[],
        pendingCharges: [] as UnbilledCharge[],
        totalSettled: 0,
        totalPending: 0
    };
    const [soapForm, setSoapForm] = useState({ subject: '', object: '', assessment: '', plan: '' });

    // Populate SOAP from latest consultation when historyData changes
    useEffect(() => {
        const latest = historyData.consultations[0];
        if (latest) {
            setSoapForm({
                subject: latest.soap.subjective,
                object: latest.soap.objective,
                assessment: latest.soap.assessment,
                plan: latest.soap.plan
            });
        } else {
            setSoapForm({ subject: '', object: '', assessment: '', plan: '' });
        }
    }, [historyData.consultations]);

    useEffect(() => {
        if (!canViewFinancialLedger && activeProfileTab === 'financial') {
            setActiveProfileTab('timeline');
        }
    }, [activeProfileTab, canViewFinancialLedger]);
    const [showDischarge, setShowDischarge] = useState<Patient | null>(null);
    const [page, setPage] = useState(1);
    const [patientType, setPatientType] = useState<'all' | 'ip' | 'op'>('all');
    const PER_PAGE = 10;

    // Prescription Form State
    const [showRxModal, setShowRxModal] = useState(false);
    const [prescriptions, setPrescriptions] = useState<any[]>([]); // Temp list for the new order
    const [rxDrug, setRxDrug] = useState('');
    const [rxDosage, setRxDosage] = useState('');
    const [rxFreq, setRxFreq] = useState('');
    const [rxDuration, setRxDuration] = useState('');
    const [rxInstr, setRxInstr] = useState('');
    const [isSubmittingPrescription, setIsSubmittingPrescription] = useState(false);

    const handleAddRx = () => {
        const drug = state.drugs.find(d => d.id === rxDrug);
        if (!drug) {
            addToast('Please select a valid medicine.', 'error');
            return;
        }

        setPrescriptions([...prescriptions, {
            drugId: drug.id,
            name: `${drug.name} (${drug.generic})`,
            dosage: rxDosage,
            frequency: rxFreq,
            duration: rxDuration,
            instructions: rxInstr
        }]);

        setRxDrug(''); setRxDosage(''); setRxFreq(''); setRxDuration(''); setRxInstr('');
    };

    const removeRx = (idx: number) => {
        const newRx = [...prescriptions];
        newRx.splice(idx, 1);
        setPrescriptions(newRx);
    };

    const submitPrescription = async () => {
        if (isSubmittingPrescription) return;
        if (!selectedPatient) {
            addToast('Select a patient before sending prescription.', 'error');
            return;
        }
        if (prescriptions.length === 0) {
            addToast('Add at least one medicine before finalizing.', 'error');
            return;
        }

        const orderId = `PHR-${Date.now()}`;
        const totalAmount = prescriptions.reduce((sum, p) => {
            const drug = state.drugs.find(d => d.id === p.drugId);
            return sum + (drug ? drug.price : 0);
        }, 0);

        const pharmacyOrder: any = {
            id: orderId,
            patientUhid: selectedPatient.uhid,
            doctorId: currentUser?.id || 'Direct',
            date: new Date().toISOString(),
            items: prescriptions,
            status: 'pending',
            billingStatus: 'unbilled',
            totalAmount
        };

        setIsSubmittingPrescription(true);
        try {
            const savedOrder = await createPharmacyOrder(pharmacyOrder);
            const savedCharge = await createUnbilledCharge({
                id: orderId,
                patientId: selectedPatient.id,
                patientUhid: selectedPatient.uhid,
                journeyId: selectedPatient.journeyId,
                date: new Date().toISOString().split('T')[0],
                description: `Stationary: Pharmacy Order (${orderId})`,
                amount: totalAmount,
                sourceType: 'pharmacy',
                sourceId: orderId,
                status: 'pending'
            });
            skipNextBackendStateSync(2);
            dispatch({ type: 'ADD_PHARMACY_ORDER', payload: savedOrder });
            dispatch({ type: 'ADD_UNBILLED_CHARGE', payload: savedCharge });
            addToast('Prescription submitted successfully', 'success');
            setPrescriptions([]);
            setShowRxModal(false);
        } catch (error) {
            addToast(error instanceof Error ? error.message : 'Unable to submit prescription.', 'error');
        } finally {
            setIsSubmittingPrescription(false);
        }
    };

    // Dynamic Timeline using getPatientHistory
    const patientTimeline = useMemo(() => {
        if (!selectedPatient) return [];

        const history = filterDoctorScopedHistory(getPatientHistory(state, selectedPatient.uhid), currentUser);

        const timeline = [
            ...history.appointments.map(a => ({
                id: a.id,
                date: a.date,
                type: 'Appointment',
                diagnosis: a.type,
                doctor: a.doctor,
                outcome: a.status === 'completed' ? 'Finished' : 'Upcoming',
                status: a.status,
                icon: 'event_note'
            })),
            ...history.consultations.map(c => ({
                id: c.id,
                appointmentId: c.appointmentId,
                date: c.date,
                type: 'Consultation',
                diagnosis: c.soap.assessment || 'Clinical Assessment',
                doctor: state.staff.find(s => s.id === c.doctorId)?.name || 'Dr.',
                outcome: 'Report Ready',
                status: 'completed',
                icon: 'edit_document'
            })),
            ...history.labResults.map(l => ({
                id: l.id,
                date: l.date,
                type: 'Laboratory Test',
                diagnosis: `${l.testName} (${l.result})`,
                doctor: 'Lab Technician',
                outcome: l.status,
                status: l.status === 'Final' ? 'completed' : 'pending',
                icon: 'biotech'
            })),
            ...history.surgeries.map(s => ({
                id: s.id,
                date: s.date,
                type: 'Surgical Procedure',
                diagnosis: s.procedure,
                doctor: s.surgeon,
                outcome: s.status,
                status: s.status === 'Completed' ? 'completed' : 'scheduled',
                icon: 'surgical_mask'
            })),
            ...history.pharmacyOrders.map(o => ({
                id: o.id,
                date: o.date,
                type: 'Pharmacy Dispense',
                diagnosis: o.items.map((i: any) => i.name).join(', '),
                doctor: state.staff.find(s => s.id === o.doctorId)?.name || 'Pharmacist',
                outcome: o.status === 'dispensed' ? 'Dispensed' : 'Pending',
                status: o.status === 'dispensed' ? 'completed' : 'pending',
                icon: 'medication'
            })),
            ...history.labOrders.map((o: any) => ({
                id: o.id,
                date: o.date,
                type: 'Lab Order',
                diagnosis: `${o.testName} (${o.category || 'Test'})`,
                doctor: state.staff.find(s => s.id === o.doctorId)?.name || 'Doctor',
                outcome: o.status === 'completed' ? 'Results Ready' : o.status === 'in-progress' ? 'Processing' : 'Ordered',
                status: o.status === 'completed' ? 'completed' : 'pending',
                icon: 'science'
            }))
        ];

        // Sort by date newest first
        return timeline.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
    }, [selectedPatient, state]);

    const filtered = visiblePatients.filter(p => {
        const matchSearch = p.name.toLowerCase().includes(search.toLowerCase()) || p.uhid.toLowerCase().includes(search.toLowerCase());

        const isIP = p.status === 'admitted' || p.status === 'critical' || p.status === 'ot';
        const isDischarged = p.status === 'discharged';
        const isOP = p.status === 'outpatient';
        const matchType = patientType === 'all'
            ? !isDischarged
            : patientType === 'ip'
                ? isIP
                : isOP;

        return matchSearch && matchType;
    });

    // Enforce newest on top by reversing, since ids/dates are generally appended
    const displayPatients = [...filtered].reverse().slice((page - 1) * PER_PAGE, page * PER_PAGE);

    useEffect(() => {
        setPage(1);
    }, [search, patientType]);
    const patientTableTitle = patientType === 'ip' ? 'In-Patients' : patientType === 'op' ? 'Out-Patients' : 'All Patients';
    const canRegisterDirectPatient = canCreate && !isDoctorScopedUser;

    const refreshPatientUhidPreview = async () => {
        try {
            const nextUhid = await getNextGeneratedId('uhid');
            setNextUhidPreview(nextUhid);
            return nextUhid;
        } catch (error) {
            addToast(error instanceof Error ? error.message : 'Unable to generate UHID.', 'error');
            return '';
        }
    };

    const openAdd = async () => {
        setEditingPatient(null);
        const now = new Date();
        const generatedUhid = await refreshPatientUhidPreview();
        setForm({
            ...emptyPatient,
            uhid: generatedUhid,
            regDate: now.toISOString().split('T')[0],
            regTime: now.toTimeString().split(' ')[0].slice(0, 5)
        });
        setIsManualUHID(false);
        setShowRegForm(true);
    };

    const openEdit = (p: Patient) => {
        setEditingPatient(p);
        setForm({
            uhid: p.uhid,
            name: p.name,
            age: p.age,
            gender: p.gender,
            phone: p.phone,
            email: p.email || '',
            bloodGroup: p.bloodGroup,
            ward: p.ward,
            bed: p.bed,
            admitDate: p.admitDate,
            doctor: p.doctor,
            diagnosis: p.diagnosis,
            status: p.status,
            vitals: p.vitals,
            emergencyContactName: p.emergencyContactName || '',
            emergencyContactPhone: p.emergencyContactPhone || '',
            address: p.address || '',
            medicalHistory: p.medicalHistory || '',
            allergies: p.allergies || '',
            regDate: p.regDate || '',
            regTime: p.regTime || ''
        });
        setNextUhidPreview(p.uhid);
        setShowRegForm(true);
    };

    const { errors, validateAll, clearError, clearAllErrors } = useFormValidation<typeof form>({
        name: { required: true, minLength: 2 },
        age: { required: true, min: 0, max: 120 },
        phone: { pattern: /^[\d\s+\-()]{7,15}$/, patternMessage: 'Enter a valid phone number' },
        diagnosis: { minLength: 3 },
    });

    const handleSave = async () => {
        if (isSavingPatient) return;
        if (!validateAll(form)) return;
        if (form.status !== 'outpatient' && (!form.ward || !form.bed || !form.admitDate)) {
            addToast('Ward, bed, and admit date are required for admitted/critical patients.', 'error');
            return;
        }

        // Determine old bed info (for edit case)
        const oldWard = editingPatient?.ward;
        const oldBed = editingPatient?.bed;
        let savedPatientRecord: Patient | null = null;

        setIsSavingPatient(true);
        try {
            if (editingPatient) {
                const savedPatient = await updatePatientRequest(editingPatient.id, {
                    ...editingPatient,
                    ...form,
                    journeyId: editingPatient.journeyId || genJourneyId(form.uhid, state.hospitalConfig?.hospitalCode || 'SR')
                });
                skipNextBackendStateSync();
                dispatch({
                    type: 'UPDATE_PATIENT',
                    payload: savedPatient
                });
                savedPatientRecord = savedPatient as Patient;
                addToast(`${form.name} updated successfully`, 'success');
            } else {
                const existingPatient = state.patients.find(p => p.uhid.toLowerCase() === form.uhid.toLowerCase());
                if (existingPatient) {
                    const savedPatient = await updatePatientRequest(existingPatient.id, {
                        ...existingPatient,
                        ...form,
                        journeyId: existingPatient.journeyId || genJourneyId(form.uhid, state.hospitalConfig?.hospitalCode || 'SR')
                    });
                    skipNextBackendStateSync();
                    dispatch({
                        type: 'UPDATE_PATIENT',
                        payload: savedPatient
                    });
                    savedPatientRecord = savedPatient as Patient;
                    addToast(`${form.name} (Existing) updated successfully`, 'success');
                } else {
                    const savedPatient = await createPatient({
                        id: genId('P'),
                        journeyId: genJourneyId(form.uhid, state.hospitalConfig?.hospitalCode || 'SR'),
                        ...form
                    });
                    skipNextBackendStateSync();
                    dispatch({
                        type: 'ADD_PATIENT',
                        payload: savedPatient as Patient
                    });
                    savedPatientRecord = savedPatient as Patient;
                    addToast(`${form.name} registered successfully`, 'success');
                    void refreshPatientUhidPreview();
                }
            }
        } catch (error) {
            addToast(error instanceof Error ? error.message : 'Unable to save patient record.', 'error');
            setIsSavingPatient(false);
            return;
        }

        // --- Bed Sync ---
        const nextWardName = form.status !== 'outpatient' ? form.ward : '';
        const nextBedNumber = form.status !== 'outpatient' ? form.bed : '';
        const shouldReleaseOldBed = !!(oldWard && oldBed && (oldWard !== nextWardName || oldBed !== nextBedNumber));
        const shouldAssignNewBed = !!(savedPatientRecord && nextWardName && nextBedNumber);

        if (shouldReleaseOldBed) {
            const oldWardObj = wards.find(w => w.name === oldWard);
            const oldBedObj = oldWardObj?.beds.find(b => b.number === oldBed);
            if (oldWardObj && oldBedObj) {
                try {
                    await releaseBed({
                        wardId: oldWardObj.id,
                        bedId: oldBedObj.id,
                        patientUhid: editingPatient?.uhid || form.uhid,
                        note: 'Released from patient registration flow'
                    });
                    skipNextBackendStateSync();
                } catch (error) {
                    addToast(error instanceof Error ? error.message : 'Unable to release the previous bed assignment.', 'error');
                    setIsSavingPatient(false);
                    return;
                }
                dispatch({
                    type: 'UPDATE_BED',
                    payload: {
                        wardId: oldWardObj.id,
                        bed: { ...oldBedObj, status: 'available', patientName: undefined, patientUhid: undefined, admitDate: undefined, doctorName: undefined },
                        patientUhid: editingPatient?.uhid || form.uhid
                    }
                });
            }
        }

        if (shouldAssignNewBed) {
            const wardObj = wards.find(w => w.name === nextWardName);
            const bedObj = wardObj?.beds.find(b => b.number === nextBedNumber);
            if (wardObj && bedObj) {
                try {
                    await assignBed({
                        wardId: wardObj.id,
                        bedId: bedObj.id,
                        patientUhid: savedPatientRecord.uhid
                    });
                    skipNextBackendStateSync();
                } catch (error) {
                    addToast(error instanceof Error ? error.message : 'Unable to persist the bed assignment.', 'error');
                    setIsSavingPatient(false);
                    return;
                }
                dispatch({
                    type: 'UPDATE_BED',
                    payload: {
                        wardId: wardObj.id,
                        bed: {
                            ...bedObj,
                            status: 'occupied',
                            patientName: savedPatientRecord.name,
                            patientUhid: savedPatientRecord.uhid,
                            admitDate: savedPatientRecord.admitDate || form.admitDate || new Date().toISOString().split('T')[0],
                            doctorName: savedPatientRecord.doctor || form.doctor
                        },
                        patientUhid: savedPatientRecord.uhid
                    }
                });
            }
        }

        clearAllErrors();
        setShowRegForm(false);
        setIsSavingPatient(false);
    };

    useEffect(() => {
        if (!showRegForm || editingPatient) return;
        if (nextUhidPreview) return;
        void refreshPatientUhidPreview();
    }, [showRegForm, editingPatient, nextUhidPreview]);

    const [dischargeForm, setDischargeForm] = useState<DischargeFormState>(defaultDischargeFormState());
    const [printDischargeData, setPrintDischargeData] = useState<DischargeData | null>(null);
    const updateDischargePreviewType = (key: DischargePreviewSectionKey, type: DischargePreviewSectionType) => {
        setDischargeForm(prev => ({
            ...prev,
            previewTypes: {
                ...prev.previewTypes,
                [key]: type
            }
        }));
    };

    const handleDischarge = (p: Patient) => {
        setDischargeForm({
            ...defaultDischargeFormState(),
            diagnosis: p.diagnosis || '',
            condition: 'Stable - Improved',
            dischargeDate: new Date().toISOString().split('T')[0],
            treatmentSummary: 'Patient was treated conservatively. Vitals stable throughout stay.',
            medications: '1. Tab Paracetamol 500mg - 1-0-1 x 5 days\n2. Tab Iron+Folic Acid - 0-0-1 x 30 days',
            followUp: 'Follow-up visit in 7 days. Return immediately if fever >101 F or bleeding.'
        });
        setShowDischarge(p);
    };

    const buildDischargePrintData = (currentPatient: Patient): DischargeData => {
        const history = getPatientHistory(state, currentPatient.uhid);
        return {
            patientName: currentPatient.name,
            uhid: currentPatient.uhid,
            wardBed: currentPatient.ward && currentPatient.bed ? `${currentPatient.ward} / Bed ${currentPatient.bed}` : 'Outpatient',
            doctor: currentPatient.doctor,
            admitDate: currentPatient.admitDate || currentPatient.admitDate || 'N/A',
            dischargeDate: dischargeForm.dischargeDate,
            diagnosis: dischargeForm.diagnosis,
            condition: dischargeForm.condition,
            treatmentSummary: dischargeForm.treatmentSummary,
            medications: dischargeForm.medications,
            followUp: dischargeForm.followUp,
            babyDetails: dischargeForm.hasBabyDetails ? dischargeForm.babyDetails : undefined,
            labs: history.labResults.map(l => ({ name: l.testName, date: l.date, result: l.result })),
            surgeries: history.surgeries.map(s => ({ procedure: s.procedure, date: s.date, notes: s.notes }))
        };
    };

    const handlePrintDischarge = () => {
        if (!showDischarge) return;
        setPrintDischargeData(buildDischargePrintData(showDischarge));
    };
    const handleDownloadDischarge = () => {
        if (!showDischarge) return;
        const dischargeData = buildDischargePrintData(showDischarge);
        downloadReactElementAsHtml(
            <div className="print-root mx-auto">
                <PrintableDischargeSummary data={dischargeData} autoClose={false} />
            </div>,
            {
                title: `Discharge Summary - ${showDischarge.name}`,
                fileName: `${sanitizeDownloadName(`${showDischarge.uhid}_discharge_summary_${dischargeForm.dischargeDate || new Date().toISOString().split('T')[0]}`)}.html`,
                bodyClassName: 'print-preview-active'
            }
        );
    };
    const handleShareDischargeWhatsapp = async () => {
        if (!showDischarge) return;
        const message = [
            `Discharge Summary`,
            `Patient: ${showDischarge.name}`,
            `UHID: ${showDischarge.uhid}`,
            `Doctor: ${showDischarge.doctor}`,
            `Diagnosis: ${dischargeForm.diagnosis || 'N/A'}`,
            `Condition: ${dischargeForm.condition || 'N/A'}`,
            `Discharge Date: ${dischargeForm.dischargeDate || 'N/A'}`,
            `Follow-up: ${dischargeForm.followUp || 'N/A'}`
        ].join('\n');

        const whatsappUrl = `https://wa.me/?text=${encodeURIComponent(message)}`;
        const opened = window.open(whatsappUrl, '_blank', 'noopener,noreferrer');
        if (opened) {
            addToast('Discharge summary opened in WhatsApp share.', 'success');
            return;
        }

        try {
            await navigator.clipboard.writeText(message);
            addToast('Popup blocked. Summary copied to clipboard.', 'info');
        } catch {
            addToast('Unable to open WhatsApp share.', 'error');
        }
    };

    const confirmDischarge = () => {
        if (showDischarge) {
            // Free the bed in Bed Management and sync patient
            dispatch({ type: 'DISCHARGE_PATIENT_WORKFLOW', payload: { patientUhid: showDischarge.uhid } });
            addToast(`${showDischarge.name} discharged successfully`, 'success');
            setShowDischarge(null);
        }
    };

    const handleUHIDLookup = (uhid: string) => {
        if (!isManualUHID || !uhid) return;
        const patient = state.patients.find(p => p.uhid.toLowerCase() === uhid.toLowerCase());
        if (patient) {
            setForm(f => ({
                ...f,
                name: patient.name,
                age: patient.age,
                gender: patient.gender,
                phone: patient.phone,
                email: patient.email || f.email,
                bloodGroup: patient.bloodGroup,
                diagnosis: patient.diagnosis || f.diagnosis,
                doctor: patient.doctor || f.doctor,
                status: patient.status === 'discharged' ? 'outpatient' : patient.status,
                emergencyContactName: patient.emergencyContactName || f.emergencyContactName,
                emergencyContactPhone: patient.emergencyContactPhone || f.emergencyContactPhone,
                address: patient.address || f.address,
                medicalHistory: patient.medicalHistory || f.medicalHistory,
                allergies: patient.allergies || f.allergies
            }));
            addToast(`Existing patient data found for ${uhid}`, 'info');
        }
    };

    const updateField = (field: string, value: any) => {
        setForm(f => {
            const next = { ...f, [field]: value };
            // If status changes to outpatient, clear admission specific fields
            if (field === 'status' && value === 'outpatient') {
                next.ward = '';
                next.bed = '';
                next.admitDate = '';
            }
            return next;
        });
        clearError(field);

        // Trigger lookup if UHID changed manually
        if (field === 'uhid' && isManualUHID) {
            handleUHIDLookup(value);
        }
    };

    if (printDischargeData) {
        return (
            <PrintPreviewFrame
                title="Discharge Summary Preview"
                onClose={() => setPrintDischargeData(null)}
                downloadFileName={`${sanitizeDownloadName(`${printDischargeData.uhid}_discharge_summary_${printDischargeData.dischargeDate || new Date().toISOString().split('T')[0]}`)}.html`}
            >
                <PrintableDischargeSummary data={printDischargeData} autoClose={false} />
            </PrintPreviewFrame>
        );
    }

    return (
        <>
            <div className="space-y-6 w-full">
                <div className="overflow-x-auto no-scrollbar">
                    <div className="ui-segmented-control min-w-max">
                        {([
                            { key: 'all' as const, label: 'All Patients', icon: 'groups' },
                            { key: 'ip' as const, label: 'In-Patient (IP)', icon: 'king_bed' },
                            { key: 'op' as const, label: 'Out-Patient (OP)', icon: 'hail' },
                        ]).map(opt => (
                            <button
                                key={opt.key}
                                onClick={() => setPatientType(opt.key)}
                                data-active={patientType === opt.key}
                                className="ui-segmented-button group"
                            >
                                <span className="material-icons-outlined text-[18px] transition-colors">{opt.icon}</span>
                                {opt.label}
                            </button>
                        ))}
                    </div>
                </div>

                <section className="mt-4 bg-surface-light rounded-xl shadow-sm border border-border-light overflow-hidden">
                    {/* Patient Table */}
                    <div className="bg-white overflow-hidden flex flex-col">
                        <div className="h-[64px] px-5 border-b border-border-light flex items-center justify-between gap-4">
                            <h3 className="font-bold text-text-main text-lg flex items-center gap-2">
                                <span className="material-icons-outlined text-primary">table_chart</span>
                                {patientTableTitle}
                                <span className="text-xs bg-blue-50 text-blue-700 font-medium px-2.5 py-1 rounded-full ml-2 whitespace-nowrap">{filtered.length} found</span>
                            </h3>
                            <div className="flex items-center gap-2">
                                <div className="relative group w-[250px] md:w-[280px]">
                                    <span className="material-icons-outlined absolute left-3.5 top-1/2 -translate-y-1/2 text-[20px] text-text-muted group-hover:text-primary group-focus-within:text-primary transition-colors">search</span>
                                    <input
                                        type="text"
                                        placeholder="Search by name or UHID..."
                                        className="h-10 w-full pl-11 pr-10 bg-white border border-border-light rounded-xl text-sm text-text-main focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary transition-all duration-200"
                                        value={search}
                                        onChange={(e) => setSearch(e.target.value)}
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
                                {canRegisterDirectPatient && (
                                    <button
                                        type="button"
                                        aria-label="Register New Patient"
                                        title="Register New Patient"
                                        onClick={openAdd}
                                        className="h-10 w-10 shrink-0 inline-flex items-center justify-center rounded-xl border border-border-light bg-white text-primary shadow-sm transition-colors duration-200 hover:bg-primary/5 hover:border-primary/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30"
                                    >
                                        <span className="material-icons-outlined text-[20px] leading-none">person_add</span>
                                    </button>
                                )}
                            </div>
                        </div>
                        <div className="overflow-x-auto overflow-y-hidden h-[698px] flex flex-col">
                            <table className="w-full text-left text-sm table-fixed min-w-[1000px]">
                            <thead className="bg-gray-50 text-text-muted uppercase text-xs font-semibold tracking-wider h-[48px]">
                                <tr>
                                    {[
                                        { label: 'S.No.', align: 'center' },
                                        { label: 'Patient Name', align: 'left' },
                                        { label: 'UHID', align: 'left' },
                                        { label: 'Ward / Bed', align: 'center' },
                                        { label: 'Doctor', align: 'left' },
                                        { label: 'Diagnosis', align: 'left' },
                                        { label: 'Status', align: 'center' },
                                        { label: 'Actions', align: 'center' }
                                    ].map((col, i) => (
                                        <th
                                            key={i}
                                            className={`px-5 py-3 text-${col.align} relative group/th select-none`}
                                        >
                                            {col.label}
                                        </th>
                                    ))}
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-border-light">
                                {displayPatients.map((p, i) => (
                                    <tr
                                        key={p.id} className="h-[64px] hover:bg-gray-50 transition-colors cursor-pointer group/row" onClick={() => navigate(`/patients/${p.uhid}`)}>
                                        <td className="px-5 py-3 text-text-muted font-medium truncate text-center">{(page - 1) * PER_PAGE + i + 1}</td>
                                        <td className="px-5 py-3 truncate">
                                            <div className="flex flex-grow min-w-0 flex-col">
                                                <p className="font-bold text-text-main group-hover/row:text-primary transition-colors truncate text-[13px] leading-tight mb-0.5">{p.name}</p>
                                                <div className="flex items-center gap-2 text-[10px] text-text-muted font-bold uppercase tracking-tight">
                                                    <span>{p.age}y</span>
                                                    <span className="opacity-40 font-normal">|</span>
                                                    <span>{p.gender}</span>
                                                    <span className="opacity-40 font-normal">|</span>
                                                    <span className="text-primary/70">{p.bloodGroup}</span>
                                                </div>
                                            </div>
                                        </td>
                                        <td className="px-5 py-3 font-bold text-primary truncate font-mono tracking-tighter">{p.uhid}</td>
                                        <td className="px-5 py-3 text-center">
                                            {p.ward && p.bed ? (
                                                <div className="flex flex-col items-center">
                                                    <p className="font-bold text-text-main text-[13px] leading-tight truncate max-w-full italic">{p.ward}</p>
                                                    <p className="text-[10px] text-text-muted font-black uppercase tracking-widest mt-0.5 bg-gray-100 px-1.5 py-0.5 rounded leading-none w-fit border border-gray-200">Bed {p.bed}</p>
                                                </div>
                                            ) : (
                                                <span className="text-text-muted opacity-40">—</span>
                                            )}
                                        </td>
                                        <td className="px-5 py-3 text-text-muted truncate">{p.doctor}</td>
                                        <td className="px-5 py-3 text-text-muted truncate">{p.diagnosis}</td>
                                        <td className="px-5 py-3 text-center">
                                            <span className={`inline-block px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider ${statusBadge[p.status] || 'bg-gray-100 text-gray-600'}`}>{p.status}</span>
                                        </td>
                                        <td className="px-5 py-3 text-center overflow-visible">
                                            <div className="relative inline-block">
                                                <button
                                                    onClick={(e) => {
                                                        e.stopPropagation();
                                                        if (actionMenuOpen === p.id) {
                                                            setActionMenuOpen(null);
                                                            setActionMenuPosition(null);
                                                            return;
                                                        }
                                                        const rect = e.currentTarget.getBoundingClientRect();
                                                        setActionMenuPosition({
                                                            top: Math.min(window.innerHeight - 220, rect.bottom + 6),
                                                            left: Math.max(12, rect.right - 188),
                                                        });
                                                        setActionMenuOpen(p.id);
                                                    }}
                                                    className="text-gray-400 hover:text-gray-700 p-1.5 rounded-lg hover:bg-gray-100 transition-colors"
                                                >
                                                    <span className="material-icons-outlined text-[20px]">more_vert</span>
                                                </button>
                                                {actionMenuOpen === p.id && (
                                                    <>
                                                        <div
                                                            className="fixed inset-0 z-[1200]"
                                                            onClick={(e) => {
                                                                e.stopPropagation();
                                                                setActionMenuOpen(null);
                                                                setActionMenuPosition(null);
                                                            }}
                                                        />
                                                        <div
                                                            className="fixed z-[1210] bg-white rounded-lg shadow-xl border border-border-light py-1 min-w-[180px]"
                                                            style={{ top: actionMenuPosition?.top ?? 0, left: actionMenuPosition?.left ?? 12 }}
                                                        >
                                                            <button onClick={(e) => { e.stopPropagation(); navigate(`/patients/${p.uhid}`); setActionMenuOpen(null); }} className="w-full flex items-center gap-2.5 px-4 py-2 text-[13px] text-gray-700 hover:bg-gray-50 transition-colors">
                                                                <span className="material-icons-outlined text-[16px] text-gray-400">visibility</span>View Profile
                                                            </button>
                                                            {canUpdate && (
                                                                <button onClick={(e) => { e.stopPropagation(); openEdit(p); setActionMenuOpen(null); }} className="w-full flex items-center gap-2.5 px-4 py-2 text-[13px] text-gray-700 hover:bg-gray-50 transition-colors">
                                                                    <span className="material-icons-outlined text-[16px] text-blue-500">edit</span>Edit Profile
                                                                </button>
                                                            )}
                                                            {canUpdate && (p.status === 'admitted' || p.status === 'critical') && (
                                                                <button onClick={(e) => { e.stopPropagation(); handleDischarge(p); setActionMenuOpen(null); }} className="w-full flex items-center gap-2.5 px-4 py-2 text-[13px] text-primary hover:bg-primary/10 transition-colors">
                                                                    <span className="material-icons-outlined text-[16px]">exit_to_app</span>Discharge
                                                                </button>
                                                            )}
                                                            {canDelete && (
                                                                <>
                                                                    <div className="border-t border-gray-100 my-1" />
                                                                    <button onClick={(e) => { e.stopPropagation(); setDeleteTarget(p); setActionMenuOpen(null); }} className="w-full flex items-center gap-2.5 px-4 py-2 text-[13px] text-red-600 hover:bg-red-50 transition-colors">
                                                                        <span className="material-icons-outlined text-[16px]">delete</span>Remove Patient
                                                                    </button>
                                                                </>
                                                            )}
                                                        </div>
                                                    </>
                                                )}
                                            </div>
                                        </td>
                                    </tr>
                                ))}
                                {displayPatients.length > 0 && displayPatients.length < PER_PAGE && (
                                    <tr className="flex-1 border-0 border-transparent"></tr>
                                )}
                                {displayPatients.length === 0 && (
                                    <tr>
                                        <td colSpan={8} className="h-[420px] px-6 py-8 text-center align-middle">
                                            <EmptyState
                                                variant="table"
                                                icon="folder_off"
                                                title="No Patients Found"
                                                description="There is no patient data available for this category or search filter."
                                            />
                                        </td>
                                    </tr>
                                )}
                            </tbody>
                            </table>
                        </div>
                        <Pagination page={page} total={filtered.length} perPage={PER_PAGE} onChange={setPage} />
                    </div>
                </section>
            </div>

            {/* ══ Comprehensive Patient Profile Modal ══ */}
            <Modal
                open={!!selectedPatientUhid}
                onClose={() => setSelectedPatientUhid(null)}
                title={`Patient Portfolio: ${selectedPatient?.name || ''}`}
                size="full"
            >
                {selectedPatient && (
                    <div className="flex flex-col h-[calc(100vh-140px)] -m-6 animate-in fade-in duration-300 overflow-hidden">
                        {/* Header Area */}
                        <div className="flex items-center justify-between px-8 py-5 bg-white border-b border-border-light shrink-0">
                            <div className="flex items-center gap-5">
                                <div className="h-14 w-14 rounded-2xl bg-primary text-white flex items-center justify-center text-xl font-black shadow-lg shadow-primary/20">
                                    {selectedPatient.name.split(' ').map(n => n[0]).join('').slice(0, 2).toUpperCase()}
                                </div>
                                <div className="space-y-0.5">
                                    <div className="flex items-center gap-3">
                                        <h3 className="font-black text-text-main text-2xl tracking-tighter leading-none">{selectedPatient.name}</h3>
                                        <span className={`px-2 py-0.5 rounded text-[10px] font-black uppercase tracking-wider ${statusBadge[selectedPatient.status] || 'bg-gray-100 text-gray-600'}`}>{selectedPatient.status}</span>
                                    </div>
                                    <div className="flex items-center gap-2">
                                        <span className="text-[11px] font-bold text-primary bg-primary-light px-2.5 py-1 rounded-lg uppercase tracking-wider">{selectedPatient.uhid}</span>
                                        <span className="text-text-muted text-[11px] font-bold flex items-center gap-1.5">
                                            <span className="material-icons-outlined text-sm">cake</span> {selectedPatient.age}y
                                            <span className="w-1 h-1 rounded-full bg-gray-300"></span>
                                            <span className={`material-icons-outlined text-sm ${selectedPatient.gender === 'M' ? 'text-blue-500' : 'text-pink-500'}`}>{selectedPatient.gender === 'M' ? 'male' : 'female'}</span> {selectedPatient.gender === 'M' ? 'Male' : 'Female'}
                                            <span className="w-1 h-1 rounded-full bg-gray-300"></span>
                                            <span className="material-icons-outlined text-sm text-red-500">water_drop</span> {selectedPatient.bloodGroup}
                                        </span>
                                    </div>
                                </div>
                            </div>
                            <div className="flex items-center gap-3">
                                <button className="p-2.5 rounded-xl hover:bg-gray-100 text-text-muted transition-colors"><span className="material-icons-outlined">print</span></button>
                                <button className="p-2.5 rounded-xl hover:bg-gray-100 text-text-muted transition-colors"><span className="material-icons-outlined">share</span></button>
                                <div className="h-10 w-[1px] bg-gray-100 mx-2"></div>
                                <button
                                    onClick={() => setSelectedPatientUhid(null)}
                                    className="h-10 w-10 flex items-center justify-center rounded-xl bg-gray-50 text-text-muted hover:bg-red-50 hover:text-red-500 transition-all active:scale-90"
                                >
                                    <span className="material-icons-outlined">close</span>
                                </button>
                            </div>
                        </div>

                        <div className="flex flex-1 min-h-0">
                            {/* Clinical Sidebar */}
                            <div className="w-88 bg-gray-50/50 border-r border-border-light overflow-y-auto p-6 space-y-8 h-full">
                                {/* Current Vitals */}
                                <div className="space-y-4">
                                    <h4 className="flex items-center justify-between text-[11px] font-black text-text-muted uppercase tracking-widest px-1">
                                        Real-time Vitals
                                        <span className="w-2 h-2 rounded-full bg-green-500 animate-pulse"></span>
                                    </h4>
                                    <div className="grid grid-cols-2 gap-3">
                                        {[
                                            { label: 'B.P', value: selectedPatient.vitals.bp, icon: 'favorite', color: 'text-red-500 bg-red-50' },
                                            { label: 'PULSE', value: selectedPatient.vitals.pulse + ' bpm', icon: 'monitor_heart', color: 'text-pink-500 bg-pink-50' },
                                            { label: 'TEMP', value: selectedPatient.vitals.temp + '°F', icon: 'thermostat', color: 'text-orange-500 bg-orange-50' },
                                            { label: 'SpO2', value: selectedPatient.vitals.spo2, icon: 'air', color: 'text-blue-500 bg-blue-50' },
                                        ].map(v => (
                                            <div key={v.label} className="p-3 rounded-2xl bg-white border border-border-light shadow-sm">
                                                <div className="flex items-center gap-2 mb-1.5">
                                                    <span className={`material-icons-outlined text-[12px] p-1 rounded-lg ${v.color}`}>{v.icon}</span>
                                                    <span className="text-[9px] font-black text-text-muted uppercase tracking-wider">{v.label}</span>
                                                </div>
                                                <p className="text-sm font-black text-text-main">{v.value}</p>
                                            </div>
                                        ))}
                                    </div>
                                </div>

                                {/* Clinical Risk / Allergies */}
                                <div className="space-y-4">
                                    <h4 className="text-[11px] font-black text-text-muted uppercase tracking-widest px-1">Clinical Alerts</h4>
                                    <div className="p-4 rounded-2xl bg-amber-50 border border-amber-200/50 space-y-3">
                                        <div className="flex items-center gap-3">
                                            <span className="material-icons-outlined text-amber-600 text-lg">warning</span>
                                            <span className="text-[10px] font-black text-amber-800 uppercase tracking-widest">Known Allergies</span>
                                        </div>
                                        <p className="text-xs font-bold text-amber-900/70 leading-relaxed italic">
                                            {selectedPatient.allergies || 'No allergies recorded.'}
                                        </p>
                                    </div>
                                    <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200/70 space-y-2">
                                        <span className="text-[10px] font-black text-slate-700 uppercase tracking-widest">Past Medical History</span>
                                        <p className="text-xs font-bold text-slate-700/80 leading-relaxed italic">
                                            {selectedPatient.medicalHistory || 'No medical history recorded.'}
                                        </p>
                                    </div>
                                </div>

                                {/* Primary Care Team */}
                                <div className="space-y-4">
                                    <h4 className="text-[11px] font-black text-text-muted uppercase tracking-widest px-1">Care Team</h4>
                                    <div className="p-4 rounded-2xl bg-white border border-border-light shadow-sm space-y-4">
                                        <div className="flex items-center gap-3">
                                            <div
                                                className="h-10 w-10 rounded-full flex items-center justify-center"
                                                style={{
                                                    backgroundColor: 'rgba(var(--brand-primary-rgb), 0.10)',
                                                    color: 'var(--color-primary)',
                                                }}
                                            >
                                                <span className="material-icons-outlined">medical_services</span>
                                            </div>
                                            <div>
                                                <p className="text-[10px] font-black text-text-muted uppercase tracking-wider leading-none mb-1 text-primary">Attending Doctor</p>
                                                <p className="text-sm font-black text-text-main">Dr. {selectedPatient.doctor}</p>
                                            </div>
                                        </div>
                                        {selectedPatient.ward && (
                                            <div className="flex items-center gap-3 pt-3 border-t border-gray-50">
                                                <div
                                                    className="h-10 w-10 rounded-full flex items-center justify-center"
                                                    style={{
                                                        backgroundColor: 'rgba(var(--brand-accent-rgb), 0.10)',
                                                        color: 'var(--color-accent)',
                                                    }}
                                                >
                                                    <span className="material-icons-outlined">meeting_room</span>
                                                </div>
                                                <div>
                                                    <p className="text-[10px] font-black text-text-muted uppercase tracking-wider leading-none mb-1" style={{ color: 'var(--color-accent)' }}>Location</p>
                                                    <p className="text-sm font-black text-text-main">{selectedPatient.ward} / Bed {selectedPatient.bed}</p>
                                                </div>
                                            </div>
                                        )}
                                    </div>
                                </div>

                                <div className="space-y-4">
                                    <h4 className="text-[11px] font-black text-text-muted uppercase tracking-widest px-1">Billing Entity</h4>
                                    <div
                                        className="p-4 rounded-2xl border shadow-sm"
                                        style={{
                                            background: `linear-gradient(to bottom right, rgba(var(--brand-primary-rgb), 0.08), white)`,
                                            borderColor: 'rgba(var(--brand-primary-rgb), 0.18)',
                                        }}
                                    >
                                        <div className="flex items-center gap-3 mb-3">
                                            <span className="material-icons-outlined text-lg" style={{ color: 'var(--color-primary)' }}>shield</span>
                                            <span className="text-[10px] font-black uppercase tracking-widest" style={{ color: 'var(--color-primary-dark)' }}>Coverage</span>
                                        </div>
                                    </div>
                                </div>
                            </div>

                            {/* Main Content Area */}
                            <div className="flex-1 flex flex-col h-full bg-white relative">
                                {/* Navigation Tabs */}
                                <div className="flex h-14 border-b border-border-light shrink-0 px-4 bg-white sticky top-0 z-20">
                                    {[
                                        { id: 'timeline', icon: 'timeline', label: 'Clinical Path' },
                                        { id: 'emr', icon: 'edit_document', label: 'Assessments' },
                                        { id: 'labs', icon: 'biotech', label: 'Investigations' },
                                        { id: 'prescriptions', icon: 'medication', label: 'Medications' },
                                    ].map(tab => (
                                        <button
                                            key={tab.id}
                                            onClick={() => setActiveProfileTab(tab.id as any)}
                                            className={`px-6 h-full flex items-center gap-2.5 text-xs font-black uppercase tracking-tighter transition-all border-b-2 ${activeProfileTab === tab.id ? 'border-primary text-primary bg-primary-light/10' : 'border-transparent text-text-muted hover:text-text-main hover:bg-gray-50'}`}
                                        >
                                            <span className="material-icons-outlined text-[18px]">{tab.icon}</span>
                                            {tab.label}
                                        </button>
                                    ))}
                                </div>

                                {/* Active View */}
                                <div className="flex-1 overflow-y-auto p-10 scroll-smooth">
                                    <div className="max-w-full h-full flex flex-col">
                                        <div className="grid grid-cols-1 xl:grid-cols-2 gap-4 mb-8">
                                            <div className="rounded-3xl border border-border-light bg-white p-5 shadow-sm">
                                                <h4 className="text-xs font-black uppercase tracking-widest text-text-muted mb-4">Patient Details</h4>
                                                <div className="grid grid-cols-2 gap-3 text-sm">
                                                    <div><p className="text-[10px] font-black uppercase tracking-wider text-text-muted">Phone</p><p className="font-semibold text-text-main">{selectedPatient.phone || '--'}</p></div>
                                                    <div><p className="text-[10px] font-black uppercase tracking-wider text-text-muted">Email</p><p className="font-semibold text-text-main break-all">{selectedPatient.email || '--'}</p></div>
                                                    <div><p className="text-[10px] font-black uppercase tracking-wider text-text-muted">Diagnosis</p><p className="font-semibold text-text-main">{selectedPatient.diagnosis || '--'}</p></div>
                                                    <div><p className="text-[10px] font-black uppercase tracking-wider text-text-muted">Registration</p><p className="font-semibold text-text-main">{selectedPatient.regDate || '--'}{selectedPatient.regTime ? `, ${selectedPatient.regTime}` : ''}</p></div>
                                                    <div className="col-span-2"><p className="text-[10px] font-black uppercase tracking-wider text-text-muted">Address</p><p className="font-semibold text-text-main">{selectedPatient.address || '--'}</p></div>
                                                </div>
                                            </div>
                                            <div className="rounded-3xl border border-border-light bg-white p-5 shadow-sm">
                                                <h4 className="text-xs font-black uppercase tracking-widest text-text-muted mb-4">Emergency & Admission</h4>
                                                <div className="grid grid-cols-2 gap-3 text-sm">
                                                    <div><p className="text-[10px] font-black uppercase tracking-wider text-text-muted">Emergency Contact</p><p className="font-semibold text-text-main">{selectedPatient.emergencyContactName || '--'}</p></div>
                                                    <div><p className="text-[10px] font-black uppercase tracking-wider text-text-muted">Emergency Phone</p><p className="font-semibold text-text-main">{selectedPatient.emergencyContactPhone || '--'}</p></div>
                                                    <div><p className="text-[10px] font-black uppercase tracking-wider text-text-muted">Ward</p><p className="font-semibold text-text-main">{selectedPatient.ward || '--'}</p></div>
                                                    <div><p className="text-[10px] font-black uppercase tracking-wider text-text-muted">Bed</p><p className="font-semibold text-text-main">{selectedPatient.bed || '--'}</p></div>
                                                    <div><p className="text-[10px] font-black uppercase tracking-wider text-text-muted">Admit Date</p><p className="font-semibold text-text-main">{selectedPatient.admitDate || '--'}</p></div>
                                                    <div><p className="text-[10px] font-black uppercase tracking-wider text-text-muted">Discharge Date</p><p className="font-semibold text-text-main">{selectedPatient.dischargeDate || '--'}</p></div>
                                                </div>
                                            </div>
                                        </div>

                                        {/* Tab Content: Timeline */}
                                        {activeProfileTab === 'timeline' && (
                                            <div className="animate-in slide-in-from-bottom-4 duration-500 h-full flex flex-col">
                                                <div className="flex items-center justify-between mb-8">
                                                    <h4 className="text-lg font-black text-text-main flex items-center gap-3">
                                                        <span className="w-8 h-8 rounded-xl bg-primary-light text-primary flex items-center justify-center">
                                                            <span className="material-icons-outlined text-[18px]">history</span>
                                                        </span>
                                                        Chronological Care Journey
                                                    </h4>
                                                    <div className="flex items-center gap-2">
                                                        <span className="px-3 py-1 rounded-full bg-gray-100 text-[10px] font-black text-text-muted border border-gray-200 uppercase tracking-widest">{patientTimeline.length} Care Events</span>
                                                    </div>
                                                </div>

                                                {patientTimeline.length > 0 ? (
                                                    <div className="relative pl-10 space-y-8 before:absolute before:inset-0 before:ml-4 before:h-full before:w-0.5 before:bg-gradient-to-b before:from-primary/30 before:via-primary/5 before:to-transparent">
                                                        {patientTimeline.map((v, i) => (
                                                            <div key={i} className="relative flex items-start group">
                                                                {/* Status Icon */}
                                                                <div className={`absolute -left-[5px] flex items-center justify-center w-[42px] h-[42px] rounded-2xl border-4 border-white shrink-0 shadow-md z-10 transition-all group-hover:scale-110 group-hover:-rotate-3 ${v.status === 'completed' ? 'bg-green-500 text-white' : 'bg-amber-400 text-white'} ring-1 ring-gray-100`}>
                                                                    <span className="material-icons-outlined text-[20px]">{v.icon || 'star'}</span>
                                                                </div>

                                                                {/* Event Card */}
                                                                <div className="flex-1 ml-6 bg-white rounded-[24px] border border-border-light shadow-sm hover:shadow-xl hover:border-primary/20 transition-all p-6 group-hover:-translate-y-1">
                                                                    <div className="flex items-center justify-between mb-4">
                                                                        <div className="flex items-center gap-3">
                                                                            <span className={`px-2.5 py-1 rounded-lg text-[10px] font-black uppercase tracking-widest ${v.type === 'Consultation' ? 'bg-blue-50 text-blue-700' : 'bg-green-50 text-green-700'}`}>{v.type}</span>
                                                                            <span className="text-gray-300">/</span>
                                                                            <time className="text-[11px] font-black text-text-muted flex items-center gap-1">
                                                                                <span className="material-icons-outlined text-sm">schedule</span> {v.date}
                                                                            </time>
                                                                        </div>
                                                                        <div className={`px-2 py-0.5 rounded-full text-[9px] font-black uppercase tracking-tighter ${v.status === 'completed' ? 'bg-green-50 text-green-600' : 'bg-amber-50 text-amber-600'}`}>
                                                                            {v.outcome}
                                                                        </div>
                                                                    </div>
                                                                    <h5 className="font-black text-text-main text-lg mb-2 tracking-tight">{v.diagnosis}</h5>
                                                                    <div className="flex items-center justify-between mt-6 pt-5 border-t border-gray-50 flex-wrap gap-4">
                                                                        <div className="flex items-center gap-2">
                                                                            <div className="h-8 w-8 rounded-full bg-gray-100 flex items-center justify-center">
                                                                                <span className="material-icons-outlined text-[16px] text-text-muted">person</span>
                                                                            </div>
                                                                            <span className="text-xs font-bold text-text-muted uppercase tracking-tight">{v.doctor}</span>
                                                                        </div>
                                                                        {v.type === 'Consultation' ? (
                                                                                 <button
                                                                                     onClick={() => {
                                                                                         setSelectedPatientUhid(null);
                                                                                         navigate(getPatientWorkspacePath(selectedPatientUhid || undefined, 'assessments') || '/appointments');
                                                                                     }}
                                                                                     className="px-4 py-2 bg-primary text-white text-[10px] font-black uppercase rounded-xl hover:bg-primary-dark transition-all flex items-center gap-2 shadow-lg shadow-primary/20"
                                                                                 >
                                                                                Review Detailed Notes
                                                                                <span className="material-icons-outlined text-sm">open_in_new</span>
                                                                            </button>
                                                                        ) : (
                                                                            <div className="text-[10px] font-black text-text-muted uppercase tracking-widest flex items-center gap-1.5 opacity-50">
                                                                                Care Event Logged
                                                                                <span className="material-icons-outlined text-sm">check_circle</span>
                                                                            </div>
                                                                        )}
                                                                    </div>
                                                                </div>
                                                            </div>
                                                        ))}
                                                    </div>
                                                ) : (
                                                    <div className="flex-1 flex flex-col items-center justify-center bg-gray-50/50 rounded-[32px] border border-dashed border-border-light p-12">
                                                        <div className="h-20 w-20 rounded-[24px] bg-white shadow-xl flex items-center justify-center mb-6 border border-gray-100">
                                                            <span className="material-icons-outlined text-4xl text-gray-200">history</span>
                                                        </div>
                                                        <h5 className="text-lg font-black text-text-main mb-2">Pristine Medical Path</h5>
                                                        <p className="text-sm text-text-muted font-bold uppercase tracking-widest text-center max-w-xs">This patient has no prior visits or clinical events recorded in our ecosystem yet.</p>
                                                    </div>
                                                )}
                                            </div>
                                        )}

                                        {/* Tab Content: EMR */}
                                        {activeProfileTab === 'emr' && (
                                            <div className="animate-in slide-in-from-bottom-4 duration-500 h-full flex flex-col">
                                                <div className="flex items-center justify-between mb-8">
                                                    <h4 className="text-lg font-black text-text-main flex items-center gap-3">
                                                        <span className="w-8 h-8 rounded-xl bg-emerald-100 text-emerald-600 flex items-center justify-center">
                                                            <span className="material-icons-outlined text-[18px]">medical_information</span>
                                                        </span>
                                                        Clinical Findings & SOAP Notes
                                                    </h4>
                                                    <button className="px-5 py-2.5 bg-primary text-white text-[10px] font-black uppercase rounded-2xl shadow-lg shadow-primary/20 hover:bg-primary-dark transition-all flex items-center gap-2">
                                                        <span className="material-icons-outlined text-sm">print</span>
                                                        Generate Full Report
                                                    </button>
                                                </div>

                                                <div className="flex items-center justify-between mb-8 px-1">
                                                    <h4 className="text-lg font-black text-text-main flex items-center gap-3">
                                                        <span className="w-8 h-8 rounded-xl bg-primary text-white flex items-center justify-center">
                                                            <span className="material-icons-outlined text-[18px]">edit_note</span>
                                                        </span>
                                                        Clinical Assessment (New Note)
                                                    </h4>
                                                    <div className="flex items-center gap-3">
                                                        <button 
                                                            onClick={() => setSoapForm({ subject: '', object: '', assessment: '', plan: '' })}
                                                            className="text-text-muted hover:text-text-main text-[10px] font-black uppercase tracking-widest px-3 py-2"
                                                        >
                                                            Clear Form
                                                        </button>
                                                        <button 
                                                            onClick={() => {
                                                                // Logic to save consultation would go here
                                                                addToast('Clinical assessment saved to history', 'success');
                                                            }}
                                                            className="bg-primary text-white px-5 py-2.5 rounded-xl text-[10px] font-black uppercase shadow-lg shadow-primary/20 hover:bg-primary-dark transition-all flex items-center gap-2"
                                                        >
                                                            <span className="material-icons-outlined text-sm">save</span> 
                                                            Save Assessment
                                                        </button>
                                                    </div>
                                                </div>

                                                <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                                                    {[
                                                        { label: 'Subjective', value: soapForm.subject, key: 'subject', color: 'text-blue-600', bg: 'bg-blue-50/30', border: 'border-blue-100', placeholder: 'Symptomatology, Chief Complaints...', prefix: 'S' },
                                                        { label: 'Objective', value: soapForm.object, key: 'object', color: 'text-purple-600', bg: 'bg-purple-50/30', border: 'border-purple-100', placeholder: 'Clinical Observations, Vitals, Findings...', prefix: 'O' },
                                                        { label: 'Assessment', value: soapForm.assessment, key: 'assessment', color: 'text-amber-600', bg: 'bg-amber-50/30', border: 'border-amber-100', placeholder: 'Differential Diagnosis, Impressions...', prefix: 'A' },
                                                        { label: 'Plan', value: soapForm.plan, key: 'plan', color: 'text-emerald-600', bg: 'bg-emerald-50/30', border: 'border-emerald-100', placeholder: 'Treatment Roadmap, Meds, Procedures...', prefix: 'P' },
                                                    ].map(s => (
                                                        <div key={s.label} className={`p-6 rounded-[32px] ${s.bg} border ${s.border} space-y-4 shadow-sm focus-within:ring-2 focus-within:ring-primary/20 transition-all group`}>
                                                            <div className="flex items-center gap-3">
                                                                <div className={`w-10 h-10 rounded-2xl ${s.bg.replace('/30', '')} ${s.color} flex items-center justify-center font-black text-xl shadow-sm group-focus-within:scale-110 transition-transform`}>
                                                                    {s.prefix}
                                                                </div>
                                                                <span className="text-[11px] font-black text-text-muted uppercase tracking-[0.2em]">{s.label} Analysis</span>
                                                            </div>
                                                            <textarea
                                                                value={s.value}
                                                                onChange={(e) => setSoapForm({ ...soapForm, [s.key]: e.target.value })}
                                                                className="w-full bg-transparent border-none focus:ring-0 text-sm font-bold text-text-main leading-relaxed min-h-[150px] resize-none placeholder:text-text-muted/30 placeholder:font-medium"
                                                                placeholder={s.placeholder}
                                                            />
                                                        </div>
                                                    ))}
                                                </div>

                                                <div className="mt-12 p-8 bg-gray-50/50 rounded-[40px] border border-dashed border-gray-200 flex flex-col items-center text-center">
                                                    <span className="material-icons-outlined text-gray-300 text-4xl mb-4">history_edu</span>
                                                    <p className="text-[11px] font-black text-text-muted uppercase tracking-[0.3em] leading-relaxed max-w-md">
                                                        You are drafting a NEW clinical assessment.<br />
                                                        Previous notes are preserved in the Clinical Path tab.
                                                    </p>
                                                </div>
                                            </div>
                                        )}

                                        {/* Tab Content: Labs */}
                                        {activeProfileTab === 'labs' && (
                                            <div className="animate-in slide-in-from-bottom-4 duration-500">
                                                <div className="flex items-center justify-between mb-8 px-1">
                                                    <h4 className="text-lg font-black text-text-main flex items-center gap-3">
                                                        <span className="w-8 h-8 rounded-xl bg-primary-light text-primary flex items-center justify-center">
                                                            <span className="material-icons-outlined text-[18px]">science</span>
                                                        </span>
                                                        Investigations & PACS
                                                    </h4>
                                                    <button className="text-primary text-[10px] font-black uppercase flex items-center gap-1.5 bg-primary-light px-4 py-2 rounded-xl hover:bg-primary hover:text-white transition-all">
                                                        <span className="material-icons-outlined text-sm">add_circle</span> Order New Test
                                                    </button>
                                                </div>

                                                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                                    {historyData.labResults.map((l, idx) => (
                                                        <div key={idx} className="group border border-border-light rounded-[28px] p-6 bg-white hover:border-primary/20 hover:shadow-2xl transition-all flex gap-5">
                                                            <div className="w-14 h-14 rounded-[20px] bg-primary-light text-primary flex items-center justify-center shrink-0 group-hover:bg-primary group-hover:text-white transition-all shadow-sm">
                                                                <span className="material-icons-outlined text-2xl">science</span>
                                                            </div>
                                                            <div className="flex-1 min-w-0">
                                                                <div className="flex items-center justify-between mb-1">
                                                                    <h5 className="font-black text-sm text-text-main truncate group-hover:text-primary transition-colors">{l.testName}</h5>
                                                                    <span className={`text-[9px] px-2 py-0.5 rounded-full font-black uppercase tracking-tighter ${l.status === 'Final' ? 'bg-green-100 text-green-700' : 'bg-amber-100 text-amber-700'}`}>{l.status}</span>
                                                                </div>
                                                                <p className="text-[10px] text-text-muted font-bold uppercase tracking-widest mb-3">{l.date} • {l.category}</p>
                                                                <div className="flex items-end justify-between">
                                                                    <div className="space-y-0.5">
                                                                        <span className="text-[8px] font-black text-text-muted uppercase tracking-widest block">REPORTED VALUE</span>
                                                                        <span className="text-lg font-black text-primary leading-none">{l.result}</span>
                                                                    </div>
                                                                    <button className="p-2 rounded-xl hover:bg-gray-100 text-gray-400 hover:text-primary transition-all"><span className="material-icons-outlined text-lg">download</span></button>
                                                                </div>
                                                            </div>
                                                        </div>
                                                    ))}
                                                    {historyData.labResults.length === 0 && (
                                                        <div className="col-span-1 md:col-span-2 py-20 flex flex-col items-center justify-center bg-gray-50/50 border border-dashed border-border-light rounded-[32px]">
                                                            <div className="h-16 w-16 bg-white rounded-2xl shadow-sm text-gray-200 flex items-center justify-center mb-6 border border-gray-100">
                                                                <span className="material-icons-outlined text-3xl">biotech</span>
                                                            </div>
                                                            <p className="text-xs text-text-muted font-black uppercase tracking-widest">No Diagnostic Orders or Results Matched</p>
                                                        </div>
                                                    )}
                                                </div>
                                            </div>
                                        )}

                                        {/* Financial / Prescriptions Placeholders - Keeping existing logic but restyling if needed */}
                                        {activeProfileTab === 'prescriptions' && (
                                            <div className="animate-in slide-in-from-bottom-4 duration-500">
                                                <div className="flex items-center justify-between mb-8 px-1">
                                                    <h4 className="text-lg font-black text-text-main flex items-center gap-3">
                                                        <span className="w-8 h-8 rounded-xl bg-blue-100 text-blue-600 flex items-center justify-center">
                                                            <span className="material-icons-outlined text-[18px]">medication</span>
                                                        </span>
                                                        Medication & Dispensary Records
                                                    </h4>
                                                    <button onClick={() => setShowRxModal(true)} className="px-5 py-2.5 bg-primary text-white text-[10px] font-black uppercase rounded-xl hover:bg-primary-dark transition-all flex items-center gap-2 shadow-lg shadow-primary/20">
                                                        <span className="material-icons-outlined text-sm">add</span> Direct Rx
                                                    </button>
                                                </div>

                                                <div className="space-y-6">
                                                    {historyData.pharmacyOrders.map((order, idx) => (
                                                        <div key={idx} className="border border-border-light rounded-[28px] overflow-hidden bg-white shadow-sm hover:shadow-xl transition-all border-l-[6px] border-l-blue-500/30">
                                                            <div className="bg-gray-50/80 px-6 py-4 flex items-center justify-between border-b border-gray-100">
                                                                <div className="flex items-center gap-4">
                                                                    <div className="flex flex-col">
                                                                        <span className="text-[10px] font-black text-blue-700 uppercase tracking-widest">{order.id}</span>
                                                                        <time className="text-[10px] font-bold text-text-muted mt-0.5">{order.date}</time>
                                                                    </div>
                                                                </div>
                                                                <span className={`text-[9px] px-3 py-1 rounded-full font-black uppercase tracking-tighter ${order.status === 'dispensed' ? 'bg-green-100 text-green-700' : 'bg-amber-100 text-amber-700'}`}>
                                                                    {order.status}
                                                                </span>
                                                            </div>
                                                            <div className="p-6">
                                                                <div className="grid grid-cols-4 text-[9px] font-black text-text-muted uppercase tracking-[0.15em] mb-4 border-b border-gray-50 pb-2">
                                                                    <div className="col-span-1">Medicine</div>
                                                                    <div>Dosage</div>
                                                                    <div>Freq</div>
                                                                    <div className="text-right">Dur</div>
                                                                </div>
                                                                <div className="space-y-4">
                                                                    {order.items.map((item: any, i: number) => (
                                                                        <div key={i} className="grid grid-cols-4 text-xs font-bold items-center group/med">
                                                                            <div className="col-span-1 text-text-main group-hover/med:text-blue-600 transition-colors">{item.name}</div>
                                                                            <div className="text-text-muted">{item.dosage}</div>
                                                                            <div><span className="bg-blue-50/50 text-blue-700 px-2 py-0.5 rounded-lg text-[10px] uppercase font-black">{item.frequency}</span></div>
                                                                            <div className="text-right text-text-muted italic">{item.duration}</div>
                                                                        </div>
                                                                    ))}
                                                                </div>
                                                            </div>
                                                        </div>
                                                    ))}
                                                    {historyData.pharmacyOrders.length === 0 && (
                                                        <div className="py-20 flex flex-col items-center justify-center bg-gray-50/50 border border-dashed border-border-light rounded-[32px]">
                                                            <div className="h-16 w-16 bg-white rounded-2xl shadow-sm text-gray-200 flex items-center justify-center mb-6 border border-gray-100">
                                                                <span className="material-icons-outlined text-3xl">vaccines</span>
                                                            </div>
                                                            <p className="text-xs text-text-muted font-black uppercase tracking-widest">Zero Outpatient Rx Data on File</p>
                                                        </div>
                                                    )}
                                                </div>
                                            </div>
                                        )}

                                        {/* Financial Ledger */}
                                        {canViewFinancialLedger && activeProfileTab === 'financial' && (
                                            <div className="animate-in slide-in-from-bottom-4 duration-500">
                                                <div className="flex items-center justify-between mb-8 px-1">
                                                    <h4 className="text-lg font-black text-text-main flex items-center gap-3">
                                                        <span className="w-8 h-8 rounded-xl bg-amber-100 text-amber-600 flex items-center justify-center">
                                                            <span className="material-icons-outlined text-[18px]">receipt_long</span>
                                                        </span>
                                                        Patient Financial Ledger
                                                    </h4>
                                                    <button onClick={() => navigate('/billing')} className="px-4 py-2 rounded-xl border border-amber-200 bg-amber-50 text-amber-700 text-[10px] font-black uppercase tracking-wider hover:bg-amber-100 transition-all">
                                                        Open Billing Module
                                                    </button>
                                                </div>
                                                <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-5">
                                                    <div className="bg-white border border-green-100 rounded-2xl p-4">
                                                        <p className="text-[10px] font-black uppercase tracking-widest text-green-600">Total Settled</p>
                                                        <p className="text-xl font-black text-text-main mt-2">₹{financialData.totalSettled.toLocaleString('en-IN')}</p>
                                                    </div>
                                                    <div className="bg-white border border-amber-100 rounded-2xl p-4">
                                                        <p className="text-[10px] font-black uppercase tracking-widest text-amber-600">Pending Charges</p>
                                                        <p className="text-xl font-black text-text-main mt-2">₹{financialData.totalPending.toLocaleString('en-IN')}</p>
                                                    </div>
                                                    <div className="bg-white border border-blue-100 rounded-2xl p-4">
                                                        <p className="text-[10px] font-black uppercase tracking-widest text-blue-600">Payments / Refunds</p>
                                                        <p className="text-xl font-black text-text-main mt-2">{financialData.ledgerTransactions.length}</p>
                                                    </div>
                                                </div>
                                                <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
                                                    <div className="bg-white border border-border-light rounded-2xl p-4">
                                                        <h5 className="text-xs font-black uppercase tracking-widest text-text-muted mb-3">Invoices</h5>
                                                        <div className="space-y-2 max-h-[280px] overflow-y-auto pr-1">
                                                            {financialData.invoices.length === 0 ? (
                                                                <p className="text-xs text-text-muted italic py-6 text-center">No invoices recorded yet.</p>
                                                            ) : financialData.invoices.map(inv => (
                                                                <div key={inv.id} className="border border-border-light rounded-xl p-3 flex items-center justify-between">
                                                                    <div>
                                                                        <p className="text-xs font-black text-text-main">{inv.id}</p>
                                                                        <p className="text-[10px] text-text-muted">{inv.date} • {inv.status.toUpperCase()}</p>
                                                                    </div>
                                                                    <p className="text-sm font-black text-text-main">₹{inv.total.toLocaleString('en-IN')}</p>
                                                                </div>
                                                            ))}
                                                        </div>
                                                    </div>
                                                    <div className="bg-white border border-border-light rounded-2xl p-4">
                                                        <h5 className="text-xs font-black uppercase tracking-widest text-text-muted mb-3">Pending & Ledger Activity</h5>
                                                        <div className="space-y-2 max-h-[280px] overflow-y-auto pr-1">
                                                            {financialData.pendingCharges.map(charge => (
                                                                <div key={charge.id} className="border border-amber-200 bg-amber-50/60 rounded-xl p-3 flex items-center justify-between">
                                                                    <div>
                                                                        <p className="text-xs font-black text-text-main">{charge.description}</p>
                                                                        <p className="text-[10px] text-text-muted">{charge.date} • {charge.sourceType}</p>
                                                                    </div>
                                                                    <p className="text-sm font-black text-amber-700">₹{charge.amount.toLocaleString('en-IN')}</p>
                                                                </div>
                                                            ))}
                                                            {financialData.ledgerTransactions.map(txn => (
                                                                <div key={txn.id} className="border border-border-light rounded-xl p-3 flex items-center justify-between">
                                                                    <div>
                                                                        <p className="text-xs font-black text-text-main">{txn.type.toUpperCase()} • {txn.paymentMethod}</p>
                                                                        <p className="text-[10px] text-text-muted">{txn.date} • {txn.receiptId}</p>
                                                                    </div>
                                                                    <p className="text-sm font-black text-text-main">₹{txn.amount.toLocaleString('en-IN')}</p>
                                                                </div>
                                                            ))}
                                                            {financialData.pendingCharges.length === 0 && financialData.ledgerTransactions.length === 0 && (
                                                                <p className="text-xs text-text-muted italic py-6 text-center">No pending charges or transactions.</p>
                                                            )}
                                                        </div>
                                                    </div>
                                                </div>
                                            </div>
                                        )}
                                    </div>
                                </div>
                            </div>
                        </div>
                    </div>
                )}
            </Modal>

            {/* ══ ADD PRESCRIPTION MODAL ══ */}
            <Modal
                open={showRxModal}
                onClose={() => { setShowRxModal(false); setPrescriptions([]); }}
                title="Direct Prescription"
                size="lg"
                footer={(
                    <div className="flex justify-end gap-3 w-full">
                        <button disabled={isSubmittingPrescription} onClick={() => { setShowRxModal(false); setPrescriptions([]); }} className="px-6 py-2.5 rounded-xl border border-border-light text-xs font-black uppercase text-text-muted hover:bg-gray-50 transition-all disabled:opacity-50 disabled:cursor-not-allowed">Discard</button>
                        <button
                            disabled={prescriptions.length === 0 || isSubmittingPrescription}
                            aria-busy={isSubmittingPrescription || undefined}
                            onClick={submitPrescription}
                            className={`inline-flex items-center justify-center gap-2 px-8 py-2.5 rounded-xl bg-primary text-white text-xs font-black uppercase shadow-lg shadow-primary/20 hover:shadow-primary/30 transition-all disabled:opacity-50 disabled:shadow-none ${isSubmittingPrescription ? 'btn-busy' : ''}`}
                        >
                            {isSubmittingPrescription ? 'Sending to pharmacy' : 'Finalize & Send to Pharmacy'}
                            {isSubmittingPrescription && <ButtonBusyDots />}
                        </button>
                    </div>
                )}
            >
                <div className="grid grid-cols-1 md:grid-cols-2 gap-8 min-h-[400px]">
                    {/* Form Side */}
                    <div className="space-y-6 border-r border-border-light pr-4">
                        <h4 className="text-[11px] font-black text-primary uppercase tracking-widest mb-4 flex items-center gap-2">
                            <span className="material-icons-outlined text-lg">add_circle</span> Add Medication
                        </h4>
                        <div className="space-y-4">
                            <FormField label="Medicine Name" required>
                                <FormSelect
                                    placeholder="Search medicine..."
                                    value={rxDrug}
                                    onChange={(e: React.ChangeEvent<HTMLSelectElement>) => setRxDrug(e.target.value)}
                                    options={state.drugs.map(d => ({ value: d.id, label: `${d.name} (${d.generic}) - stock: ${d.stock}` }))}
                                />
                            </FormField>
                            <FormRow cols={2}>
                                <FormField label="Dosage" required>
                                    <FormInput placeholder="e.g. 500mg" value={rxDosage} onChange={(e: React.ChangeEvent<HTMLInputElement>) => setRxDosage(e.target.value)} />
                                </FormField>
                                <FormField label="Frequency" required>
                                    <FormSelect
                                        placeholder="Freq..."
                                        value={rxFreq}
                                        onChange={(e: React.ChangeEvent<HTMLSelectElement>) => setRxFreq(e.target.value)}
                                        options={['1-0-1', '1-1-1', '0-0-1', '1-0-0', 'S.O.S (If needed)', 'Stat (Now)'].map(f => ({ value: f, label: f }))}
                                    />
                                </FormField>
                            </FormRow>
                            <FormRow cols={2}>
                                <FormField label="Duration" required>
                                    <FormInput placeholder="e.g. 5 Days" value={rxDuration} onChange={(e: React.ChangeEvent<HTMLInputElement>) => setRxDuration(e.target.value)} />
                                </FormField>
                                <FormField label="Instructions">
                                    <FormInput placeholder="After food, etc." value={rxInstr} onChange={(e: React.ChangeEvent<HTMLInputElement>) => setRxInstr(e.target.value)} />
                                </FormField>
                            </FormRow>
                            <button
                                onClick={handleAddRx}
                                disabled={!rxDrug || !rxDosage || !rxFreq}
                                className="w-full py-3 rounded-xl bg-gray-100 text-text-main text-[11px] font-black uppercase hover:bg-gray-200 transition-all flex items-center justify-center gap-2"
                            >
                                <span className="material-icons-outlined text-sm">add</span> Add to List
                            </button>
                        </div>
                    </div>

                    {/* Preview Side */}
                    <div className="flex flex-col">
                        <h4 className="text-[11px] font-black text-text-muted uppercase tracking-widest mb-4 flex items-center justify-between px-1">
                            Pending Order List
                            <span className="bg-primary text-white px-2 py-0.5 rounded-full text-[9px]">{prescriptions.length} items</span>
                        </h4>
                        <div className="flex-1 bg-gray-50/50 rounded-2xl border border-dashed border-border-light p-4 overflow-y-auto">
                            {prescriptions.length === 0 ? (
                                <div className="h-full flex flex-col items-center justify-center opacity-30">
                                    <span className="material-icons-outlined text-4xl mb-2">list_alt</span>
                                    <p className="text-[10px] font-black uppercase tracking-widest">No meds added</p>
                                </div>
                            ) : (
                                <div className="space-y-3">
                                    {prescriptions.map((rx, idx) => (
                                        <div key={idx} className="bg-white p-3 rounded-xl border border-border-light flex items-center justify-between group shadow-sm">
                                            <div>
                                                <p className="font-black text-text-main text-xs">{rx.name}</p>
                                                <p className="text-[9px] text-text-muted font-bold uppercase mt-0.5">{rx.dosage} • {rx.frequency} • {rx.duration}</p>
                                            </div>
                                            <button onClick={() => removeRx(idx)} className="p-1.5 text-text-muted hover:text-red-500 hover:bg-red-50 rounded-lg transition-all">
                                                <span className="material-icons-outlined text-sm">delete</span>
                                            </button>
                                        </div>
                                    ))}
                                </div>
                            )}
                        </div>
                    </div>
                </div>
            </Modal>

            {/* Add/Edit Modal */}
            <Modal open={showRegForm} onClose={() => { if (isSavingPatient) return; clearAllErrors(); setShowRegForm(false); }} title={editingPatient ? 'Edit Patient' : 'Register New Patient'} size="lg"
                footer={<><button disabled={isSavingPatient} onClick={() => { clearAllErrors(); setShowRegForm(false); }} className="px-4 py-2 rounded-lg border border-border-light text-sm font-medium text-text-muted hover:bg-gray-50 disabled:opacity-50 disabled:cursor-not-allowed">Cancel</button><button onClick={handleSave} disabled={isSavingPatient} aria-busy={isSavingPatient || undefined} className={`inline-flex items-center justify-center gap-2 px-6 py-2 rounded-lg bg-primary text-white text-sm font-semibold hover:bg-primary-dark disabled:opacity-70 disabled:cursor-not-allowed ${isSavingPatient ? 'btn-busy' : ''}`}>{isSavingPatient ? (editingPatient ? 'Updating patient' : 'Registering patient') : (editingPatient ? 'Update Patient' : 'Register Patient')}{isSavingPatient && <ButtonBusyDots />}</button></>}>
                <div className="space-y-6">
                    <FormSection title="Personal Information">
                        <FormRow cols={3}>
                            <FormField label="Patient Name" required error={errors.name}>
                                <FormInput value={form.name} onChange={e => updateField('name', e.target.value)} placeholder="Full Name" />
                            </FormField>
                            <FormField label="UHID">
                                <div className="flex gap-2">
                                    <div className="flex-1">
                                        <FormInput value={form.uhid} readOnly={!isManualUHID} onChange={e => updateField('uhid', e.target.value)} />
                                        <div className="mt-2 flex items-center justify-between gap-3 rounded-lg border border-blue-100 bg-blue-50 px-3 py-2">
                                            <div>
                                                <p className="text-[10px] font-bold uppercase tracking-widest text-blue-700">Next generated UHID</p>
                                                <p className="text-sm font-mono font-semibold text-blue-900">{nextUhidPreview || 'Loading...'}</p>
                                            </div>
                                            {!editingPatient && (
                                                <button
                                                    type="button"
                                                    onClick={() => void refreshPatientUhidPreview()}
                                                    className="rounded-md border border-blue-200 bg-white px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-blue-700 transition-colors hover:bg-blue-100"
                                                >
                                                    Refresh
                                                </button>
                                            )}
                                        </div>
                                    </div>
                                    <button type="button" onClick={() => setIsManualUHID(!isManualUHID)} className="px-3 py-2 bg-gray-100 hover:bg-gray-200 rounded text-xs font-bold transition-colors shadow-sm">{isManualUHID ? 'Lock' : 'Edit'}</button>
                                </div>
                            </FormField>
                            <FormField label="Age" required error={errors.age}>
                                <FormInput type="number" value={form.age} onChange={e => updateField('age', parseInt(e.target.value) || 0)} />
                            </FormField>
                        </FormRow>
                        <FormRow cols={3}>
                            <FormField label="Gender">
                                <FormSelect value={form.gender} onChange={e => updateField('gender', e.target.value)} options={[{ value: 'F', label: 'Female' }, { value: 'M', label: 'Male' }, { value: 'O', label: 'Other' }]} />
                            </FormField>
                            <FormField label="Phone" error={errors.phone}>
                                <FormInput value={form.phone} onChange={e => updateField('phone', e.target.value)} placeholder="Phone Number" />
                            </FormField>
                            <FormField label="Email">
                                <FormInput type="email" value={form.email || ''} onChange={e => updateField('email', e.target.value)} placeholder="patient@email.com" />
                            </FormField>
                        </FormRow>
                        <FormRow cols={2}>
                            <FormField label="Blood Group">
                                <FormSelect value={form.bloodGroup} onChange={e => updateField('bloodGroup', e.target.value)} options={['O+', 'O-', 'A+', 'A-', 'B+', 'B-', 'AB+', 'AB-'].map(b => ({ value: b, label: b }))} />
                            </FormField>
                            <FormField label="Address">
                                <FormTextarea value={form.address} onChange={e => updateField('address', e.target.value)} rows={2} placeholder="Permanent Address" />
                            </FormField>
                        </FormRow>
                    </FormSection>

                    <FormSection title="Clinical Workflow">
                        <FormRow cols={2}>
                            <FormField label="Patient Status">
                                <FormSelect value={form.status} onChange={e => updateField('status', e.target.value)} options={[{ value: 'outpatient', label: 'Outpatient' }, { value: 'admitted', label: 'Admitted' }, { value: 'critical', label: 'Critical' }, { value: 'discharged', label: 'Discharged' }]} />
                            </FormField>
                            <FormField label="Attending Doctor" helperText="Type a doctor name or choose from the suggestions">
                                <FormSearchSelect
                                    value={form.doctor}
                                    onSelectValue={value => updateField('doctor', value)}
                                    options={doctors.map(d => ({ value: d.name, label: d.name }))}
                                    placeholder="Type or search doctor"
                                    icon="badge"
                                />
                            </FormField>
                        </FormRow>
                        <FormRow cols={2}>
                            <FormField label="Registration Date">
                                <FormInput type="date" value={form.regDate} onChange={e => updateField('regDate', e.target.value)} />
                            </FormField>
                            <FormField label="Registration Time">
                                <FormInput type="time" value={form.regTime} onChange={e => updateField('regTime', e.target.value)} />
                            </FormField>
                        </FormRow>
                        {form.status !== 'outpatient' && (
                            <FormRow cols={3}>
                                <FormField label="Ward">
                                    <FormSelect value={form.ward} onChange={e => { updateField('ward', e.target.value); updateField('bed', ''); }} options={wards.map(w => ({ value: w.name, label: w.name }))} placeholder="Select Ward" />
                                </FormField>
                                <FormField label="Bed">
                                    <FormSelect value={form.bed} onChange={e => updateField('bed', e.target.value)} options={wards.find(w => w.name === form.ward)?.beds.filter(b => b.status === 'available' || b.number === form.bed).map(b => ({ value: b.number, label: b.number })) || []} disabled={!form.ward} placeholder="Select Bed" />
                                </FormField>
                                <FormField label="Admit Date">
                                    <FormInput type="date" value={form.admitDate} onChange={e => updateField('admitDate', e.target.value)} />
                                </FormField>
                            </FormRow>
                        )}
                        <FormField label="Primary Diagnosis / Complaint" error={errors.diagnosis}>
                            <FormInput value={form.diagnosis} onChange={e => updateField('diagnosis', e.target.value)} placeholder="Reason for visit" />
                        </FormField>
                    </FormSection>

                    <FormSection title="Additional Details">
                        <FormRow cols={2}>
                            <FormField label="Emergency Contact Name">
                                <FormInput value={form.emergencyContactName} onChange={e => updateField('emergencyContactName', e.target.value)} placeholder="Next of kin" />
                            </FormField>
                            <FormField label="Emergency Phone">
                                <FormInput value={form.emergencyContactPhone} onChange={e => updateField('emergencyContactPhone', e.target.value)} placeholder="Contact number" />
                            </FormField>
                        </FormRow>
                        <FormField label="Known Allergies">
                            <FormTextarea value={form.allergies || ''} onChange={e => updateField('allergies', e.target.value)} rows={2} placeholder="Drug, food, or environmental allergies" />
                        </FormField>
                        <FormField label="Past Medical History">
                            <FormTextarea value={form.medicalHistory} onChange={e => updateField('medicalHistory', e.target.value)} rows={2} placeholder="Any known allergies or chronic conditions" />
                        </FormField>
                    </FormSection>
                </div>
            </Modal>

            <ConfirmDialog
                open={!!deleteTarget}
                onClose={() => setDeleteTarget(null)}
                onConfirm={() => {
                    if (deleteTarget) {
                        void (async () => {
                            try {
                                await deletePatientRequest(deleteTarget.id);
                                skipNextBackendStateSync();
                                dispatch({ type: 'DELETE_PATIENT', payload: deleteTarget.id });
                                addToast(`${deleteTarget.name} deleted successfully`, 'success');
                                setDeleteTarget(null);
                            } catch (error) {
                                addToast(error instanceof Error ? error.message : 'Unable to delete patient.', 'error');
                            }
                        })();
                    }
                }}
                title="Delete Patient"
                message={`Are you sure you want to delete ${deleteTarget?.name}'s record?`}
                confirmLabel="Delete"
            />

            {/* ══ Discharge Summary Modal ══ */}
            <Modal open={!!showDischarge} onClose={() => setShowDischarge(null)} title="Patient Discharge Summary" size="lg"
                footer={<><button onClick={() => setShowDischarge(null)} className="px-4 py-2 rounded-lg border border-border-light text-sm font-medium text-text-muted hover:bg-gray-50">Cancel</button>
                    <button onClick={() => void handleShareDischargeWhatsapp()} className="px-4 py-2 rounded-lg border border-green-600 text-green-700 bg-green-50 text-sm font-medium hover:bg-green-100 flex items-center gap-1.5"><span className="material-icons-outlined text-lg">chat</span>WhatsApp</button>
                    <button onClick={handleDownloadDischarge} className="px-4 py-2 rounded-lg border border-primary/20 text-primary bg-primary-light text-sm font-medium hover:bg-primary/10 flex items-center gap-1.5"><span className="material-icons-outlined text-lg">download</span>Download</button>
                    <button onClick={handlePrintDischarge} className="px-4 py-2 rounded-lg border border-primary text-primary text-sm font-medium hover:bg-primary-light flex items-center gap-1.5"><span className="material-icons-outlined text-lg">print</span>Print</button>
                    <button onClick={confirmDischarge} className="px-6 py-2 rounded-lg bg-primary text-white text-sm font-semibold hover:bg-primary-dark flex items-center gap-1.5"><span className="material-icons-outlined text-lg">check</span>Confirm Discharge</button>
                </>}>
                {showDischarge && (
                    <div className="space-y-4">
                        <div className="bg-blue-50 border border-blue-200 rounded-xl p-4">
                            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                                <div><p className="text-[10px] text-blue-600">Patient</p><p className="text-sm font-semibold text-text-main truncate">{showDischarge.name}</p></div>
                                <div><p className="text-[10px] text-blue-600">UHID</p><p className="text-sm font-semibold text-text-main truncate">{showDischarge.uhid}</p></div>
                                <div><p className="text-[10px] text-blue-600">Ward / Bed</p><p className="text-sm font-semibold text-text-main truncate">{showDischarge.ward} / {showDischarge.bed}</p></div>
                                <div><p className="text-[10px] text-blue-600">Doctor</p><p className="text-sm font-semibold text-text-main truncate">{showDischarge.doctor}</p></div>
                            </div>
                        </div>
                        <FormRow cols={2}>
                            <FormField label="Primary Diagnosis" required>
                                <FormInput value={dischargeForm.diagnosis} onChange={e => setDischargeForm({ ...dischargeForm, diagnosis: e.target.value })} />
                            </FormField>
                            <FormField label="Condition at Discharge">
                                <FormSelect value={dischargeForm.condition} onChange={e => setDischargeForm({ ...dischargeForm, condition: e.target.value })} options={[{ value: 'Stable - Improved', label: 'Stable - Improved' }, { value: 'Stable', label: 'Stable' }, { value: 'Against Medical Advice (AMA)', label: 'Against Medical Advice (AMA)' }, { value: 'Referred to Higher Center', label: 'Referred to Higher Center' }]} />
                            </FormField>
                        </FormRow>
                        <FormRow cols={2}>
                            <FormField label="Admit Date">
                                <FormInput type="date" defaultValue={showDischarge.admitDate} readOnly className="bg-gray-50 cursor-not-allowed" />
                            </FormField>
                            <FormField label="Discharge Date">
                                <FormInput type="date" value={dischargeForm.dischargeDate} onChange={e => setDischargeForm({ ...dischargeForm, dischargeDate: e.target.value })} />
                            </FormField>
                        </FormRow>
                        <FormField label="Treatment Summary">
                            <div className="space-y-2">
                                <div className="flex justify-end">
                                    <div className="w-full sm:w-56">
                                        <FormSelect
                                            value={dischargeForm.previewTypes.treatmentSummary}
                                            onChange={e => updateDischargePreviewType('treatmentSummary', e.target.value as DischargePreviewSectionType)}
                                            options={dischargePreviewTypeOptions as unknown as { value: string; label: string }[]}
                                        />
                                    </div>
                                </div>
                                <FormTextarea rows={2} value={dischargeForm.treatmentSummary} onChange={e => setDischargeForm({ ...dischargeForm, treatmentSummary: e.target.value })} />
                            </div>
                        </FormField>
                        <FormField label="Medications at Discharge">
                            <div className="space-y-2">
                                <div className="flex justify-end">
                                    <div className="w-full sm:w-56">
                                        <FormSelect
                                            value={dischargeForm.previewTypes.medications}
                                            onChange={e => updateDischargePreviewType('medications', e.target.value as DischargePreviewSectionType)}
                                            options={dischargePreviewTypeOptions as unknown as { value: string; label: string }[]}
                                        />
                                    </div>
                                </div>
                                <FormTextarea rows={2} value={dischargeForm.medications} onChange={e => setDischargeForm({ ...dischargeForm, medications: e.target.value })} />
                            </div>
                        </FormField>
                        <FormField label="Follow-up Instructions">
                            <div className="space-y-2">
                                <div className="flex justify-end">
                                    <div className="w-full sm:w-56">
                                        <FormSelect
                                            value={dischargeForm.previewTypes.followUp}
                                            onChange={e => updateDischargePreviewType('followUp', e.target.value as DischargePreviewSectionType)}
                                            options={dischargePreviewTypeOptions as unknown as { value: string; label: string }[]}
                                        />
                                    </div>
                                </div>
                                <FormTextarea rows={2} value={dischargeForm.followUp} onChange={e => setDischargeForm({ ...dischargeForm, followUp: e.target.value })} />
                            </div>
                        </FormField>
                        <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-3">
                            <div className="flex items-center justify-between">
                                <p className="text-[10px] font-black uppercase tracking-widest text-slate-500">Discharge Summary Preview</p>
                                <p className="text-[10px] text-slate-400">Type-aware rendering</p>
                            </div>
                            <div className="space-y-3">
                                {dischargePreviewSections.map(section => {
                                    const value = dischargeForm[section.key];
                                    const previewType = dischargeForm.previewTypes[section.key];
                                    const listItems = splitDischargeListItems(value);
                                    const table = parseDischargeTable(value);

                                    return (
                                        <div key={section.key} className="rounded-lg border border-slate-200 bg-white p-3">
                                            <p className="text-xs uppercase tracking-widest text-slate-400">{section.label}</p>
                                            {previewType === 'list' ? (
                                                <ul className="mt-2 ml-5 list-disc text-sm text-slate-800">
                                                    {listItems.length > 0
                                                        ? listItems.map((item, idx) => (
                                                            <li key={`${section.key}-item-${idx}`} className="leading-relaxed">{item}</li>
                                                        ))
                                                        : <li className="text-slate-400">-</li>}
                                                </ul>
                                            ) : previewType === 'table' ? (
                                                table ? (
                                                    <div className="mt-2 overflow-x-auto">
                                                        <table className="table-unified min-w-full border border-slate-200 rounded-lg text-sm">
                                                            <thead className="bg-slate-100">
                                                                <tr>
                                                                    {table.headers.map((header, idx) => (
                                                                        <th key={`${section.key}-header-${idx}`} className="px-2 py-1.5 text-left text-[10px] uppercase tracking-widest text-slate-600 border-b border-slate-200">
                                                                            {header}
                                                                        </th>
                                                                    ))}
                                                                </tr>
                                                            </thead>
                                                            <tbody>
                                                                {table.rows.map((row, rowIdx) => (
                                                                    <tr key={`${section.key}-row-${rowIdx}`} className="border-b last:border-0 border-slate-100">
                                                                        {row.map((cell, cellIdx) => (
                                                                            <td key={`${section.key}-cell-${rowIdx}-${cellIdx}`} className="px-2 py-1.5 text-slate-800">
                                                                                {cell || '-'}
                                                                            </td>
                                                                        ))}
                                                                    </tr>
                                                                ))}
                                                            </tbody>
                                                        </table>
                                                    </div>
                                                ) : (
                                                    <p className="mt-2 text-sm text-slate-500">
                                                        Add 2+ lines using `|`, comma, or tab-separated values to preview as table.
                                                    </p>
                                                )
                                            ) : (
                                                <p className="mt-2 text-sm text-slate-800 leading-relaxed whitespace-pre-wrap">
                                                    {value || '-'}
                                                </p>
                                            )}
                                        </div>
                                    );
                                })}
                            </div>
                        </div>
                        <div className="flex items-center gap-3 p-3 bg-rose-50 rounded-xl border border-rose-200">
                            <input
                                id="includeBabyDetails"
                                type="checkbox"
                                checked={dischargeForm.hasBabyDetails}
                                onChange={e => setDischargeForm({
                                    ...dischargeForm,
                                    hasBabyDetails: e.target.checked,
                                    babyDetails: e.target.checked ? dischargeForm.babyDetails : { ...defaultBabyDischargeDetails }
                                })}
                                className="w-4 h-4 text-primary focus:ring-primary rounded"
                            />
                            <label htmlFor="includeBabyDetails" className="text-sm font-semibold text-rose-900">Include baby details</label>
                        </div>
                        {dischargeForm.hasBabyDetails && (
                            <div className="space-y-3 rounded-xl border border-rose-200 bg-rose-50/40 p-4">
                                <p className="text-sm font-semibold text-rose-900">Baby details</p>
                                <FormRow cols={2}>
                                    <FormField label="Baby Sex">
                                        <FormSelect
                                            value={dischargeForm.babyDetails.sex}
                                            onChange={e => setDischargeForm({
                                                ...dischargeForm,
                                                babyDetails: { ...dischargeForm.babyDetails, sex: e.target.value }
                                            })}
                                            options={[
                                                { value: '', label: 'Select' },
                                                { value: 'Male', label: 'Male' },
                                                { value: 'Female', label: 'Female' }
                                            ]}
                                        />
                                    </FormField>
                                    <FormField label="Birth Weight (kg)">
                                        <FormInput
                                            type="number"
                                            step="0.01"
                                            min="0"
                                            value={dischargeForm.babyDetails.weightKg}
                                            onChange={e => setDischargeForm({
                                                ...dischargeForm,
                                                babyDetails: { ...dischargeForm.babyDetails, weightKg: e.target.value }
                                            })}
                                            placeholder="e.g. 2.95"
                                        />
                                    </FormField>
                                </FormRow>
                                <FormRow cols={2}>
                                    <FormField label="Baby Condition">
                                        <FormInput
                                            value={dischargeForm.babyDetails.condition}
                                            onChange={e => setDischargeForm({
                                                ...dischargeForm,
                                                babyDetails: { ...dischargeForm.babyDetails, condition: e.target.value }
                                            })}
                                            placeholder="Stable / Observation"
                                        />
                                    </FormField>
                                    <FormField label="Feeding">
                                        <FormInput
                                            value={dischargeForm.babyDetails.feeding}
                                            onChange={e => setDischargeForm({
                                                ...dischargeForm,
                                                babyDetails: { ...dischargeForm.babyDetails, feeding: e.target.value }
                                            })}
                                            placeholder="Exclusive breastfeeding"
                                        />
                                    </FormField>
                                </FormRow>
                            </div>
                        )}
                        <div className="flex items-center gap-3 p-3 bg-amber-50 rounded-xl border border-amber-200">
                            <span className="material-icons-outlined text-amber-600">warning</span>
                            <div>
                                <p className="text-sm font-semibold text-amber-800">Pending Bills Check</p>
                                <p className="text-xs text-amber-600">Ensure all pending invoices are settled before confirming discharge.</p>
                            </div>
                        </div>
                    </div>
                )}
            </Modal>
        </>
    );
}


