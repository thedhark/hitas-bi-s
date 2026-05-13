import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { genId, skipNextBackendStateSync, type BedOccupancyRecord, useDataStore } from '../context/dataStore';
import { FormCustomSelect, FormField, FormInput, FormSearchSelect, FormSelect } from '../components/ui/form';
import { useToast } from '../components/ui/Toast';
import { calculateDispenseQty } from '../utils/pharmacy';
import { assignBed, createPharmacyOrder, createUnbilledCharge, dischargeBedPatient, releaseBed, reserveBed, transferBed, updatePatient as updatePatientRequest } from '../utils/api';
import { toLocalIsoDate } from '../utils/dates';
import { isDoctorRosterMember } from '../utils/roles';

export default function BedPatientDashboardPage() {
    const { wardId, bedId } = useParams();
    const navigate = useNavigate();
    const { state, dispatch } = useDataStore();
    const { addToast } = useToast();

    const { ward, bed, patient, meds } = useMemo(() => {
        const w = state.wards.find(x => x.id === wardId);
        const b = w?.beds.find(x => x.id === bedId);
        const p = b?.patientUhid
            ? state.patients.find(x => x.uhid === b.patientUhid)
            : b?.patientName
                ? state.patients.find(x => x.name === b.patientName)
                : undefined;
        const orders = p ? state.pharmacyOrders.filter(o => o.patientUhid === p.uhid) : [];
        const items = orders.flatMap(o => o.items || []);
        return { ward: w, bed: b, patient: p, meds: items };
    }, [state.wards, state.patients, state.pharmacyOrders, wardId, bedId]);

    if (!ward || !bed) {
        return (
            <div className="p-8">
                <button onClick={() => navigate('/beds')} className="text-sm font-bold text-primary hover:underline">
                    Back to Beds
                </button>
                <div className="mt-6 bg-white border border-slate-100 rounded-2xl p-6">
                    <h2 className="text-xl font-black text-slate-800">Bed not found</h2>
                    <p className="text-sm text-slate-500 mt-2">The bed you opened does not exist or was removed.</p>
                </div>
            </div>
        );
    }

    const isOccupied = bed.status === 'occupied' && !!patient;
    const [noteInput, setNoteInput] = useState('');
    const [showVitalsForm, setShowVitalsForm] = useState(false);
    const [vitalsForm, setVitalsForm] = useState({ bp: '', pulse: '', temp: '', spo2: '' });
    const [vitalsLog, setVitalsLog] = useState<Array<{ bp: string; pulse: string; temp: string; spo2: string; at: string }>>([]);
    const [medForm, setMedForm] = useState({ drugId: '', dosage: '', frequency: '', duration: '', instructions: '' });
    const [showMedForm, setShowMedForm] = useState(false);
    const [showNoteForm, setShowNoteForm] = useState(false);
    const [showTransferForm, setShowTransferForm] = useState(false);
    const [showReserveForm, setShowReserveForm] = useState(false);
    const [transferTarget, setTransferTarget] = useState({ wardId: '', bedId: '' });
    const [reserveForm, setReserveForm] = useState({ reason: '', expiresAt: '' });
    const [assignPatientUhid, setAssignPatientUhid] = useState('');
    const [dischargeWarning, setDischargeWarning] = useState<string | null>(null);
    const [showDischargeConfirm, setShowDischargeConfirm] = useState(false);
    const [showActionMenu, setShowActionMenu] = useState(false);
    const actionMenuRef = useRef<HTMLDivElement | null>(null);

    const bedNotes = useMemo(() => {
        if (!patient?.medicalHistory) return [];
        return patient.medicalHistory
            .split('\n')
            .map(line => line.trim())
            .filter(line => line.startsWith('[BED-NOTE] '))
            .map(line => line.replace('[BED-NOTE] ', ''))
            .reverse();
    }, [patient?.medicalHistory]);
    const frequencyOptions = useMemo(
        () => [
            { value: '1-0-0', label: 'Once Daily (Morning) - 1-0-0' },
            { value: '0-1-0', label: 'Once Daily (Afternoon) - 0-1-0' },
            { value: '0-0-1', label: 'Once Daily (Night) - 0-0-1' },
            { value: '1-0-1', label: 'Twice Daily - 1-0-1' },
            { value: '1-1-1', label: 'Thrice Daily - 1-1-1' },
            { value: '1-1-0', label: 'Morning + Afternoon - 1-1-0' },
            { value: '0-1-1', label: 'Afternoon + Night - 0-1-1' },
            { value: 'SOS', label: 'SOS / As Needed' },
        ],
        []
    );
    const drugSearchOptions = useMemo(
        () =>
            state.drugs.map((drug) => ({
                value: drug.id,
                label: `${drug.name} (${drug.generic}) • Stock ${drug.stock}`,
            })),
        [state.drugs]
    );

    const latestVitals = vitalsLog.length > 0 ? vitalsLog[0] : {
        bp: patient?.vitals?.bp || '-',
        pulse: patient?.vitals?.pulse || '-',
        temp: patient?.vitals?.temp || '-',
        spo2: patient?.vitals?.spo2 || '-',
    };
    const notes = bedNotes;
    const selectedTransferWard = state.wards.find(w => w.id === transferTarget.wardId);
    const transferWardBeds = selectedTransferWard?.beds.filter(b => b.status === 'available') || [];
    const assignablePatients = useMemo(() => {
        return state.patients.filter(p =>
            (p.status === 'admitted' || p.status === 'critical') &&
            (!p.bed || p.uhid === bed.patientUhid)
        );
    }, [state.patients, bed.patientUhid]);
    const bedTimeline = useMemo(() => {
        const statusLabel: Record<NonNullable<BedOccupancyRecord['eventType']>, string> = {
            'occupancy-ended': 'Occupancy Ended',
            'transfer-out': 'Transferred Out',
            'reserved': 'Reserved',
            'reservation-expired': 'Reservation Expired',
            'status-change': 'Status Updated',
        };
        return (bed.history || [])
            .map(record => {
                const keyDate = record.eventAt || record.dischargeDate;
                const parsed = keyDate ? new Date(keyDate) : new Date();
                return {
                    id: record.id,
                    label: record.eventType ? statusLabel[record.eventType] : 'Bed Event',
                    when: Number.isNaN(parsed.getTime()) ? keyDate : parsed.toLocaleString(),
                    details: record.note || `${record.patientName} (${record.patientUhid})`,
                    sortTime: Number.isNaN(parsed.getTime()) ? 0 : parsed.getTime(),
                };
            })
            .sort((a, b) => b.sortTime - a.sortTime)
            .slice(0, 10);
    }, [bed.history]);
    const closeOverlays = () => {
        setShowVitalsForm(false);
        setShowMedForm(false);
        setShowNoteForm(false);
        setShowTransferForm(false);
        setShowReserveForm(false);
        setDischargeWarning(null);
        setShowDischargeConfirm(false);
    };
    const backToBeds = () => {
        closeOverlays();
        setShowActionMenu(false);
        navigate('/beds');
    };

    const openReserveEditor = () => {
        setReserveForm({
            reason: bed.reservationReason || '',
            expiresAt: bed.reservationExpiresAt
                ? new Date(new Date(bed.reservationExpiresAt).getTime() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16)
                : ''
        });
        setShowReserveForm(true);
        setShowActionMenu(false);
    };

    useEffect(() => {
        const onKeyDown = (event: KeyboardEvent) => {
            const hasOpenOverlay = showVitalsForm || showMedForm || showNoteForm || showTransferForm || showReserveForm || showDischargeConfirm || !!dischargeWarning;
            if (event.key === 'Escape' && !hasOpenOverlay) {
                backToBeds();
            }
            if (event.key === 'Escape') {
                setShowActionMenu(false);
            }
        };
        window.addEventListener('keydown', onKeyDown);
        return () => window.removeEventListener('keydown', onKeyDown);
    }, [showVitalsForm, showMedForm, showNoteForm, showTransferForm, showReserveForm, showDischargeConfirm, dischargeWarning]);

    useEffect(() => {
        if (!showActionMenu) return;
        const handlePointerDown = (event: MouseEvent) => {
            if (actionMenuRef.current && !actionMenuRef.current.contains(event.target as Node)) {
                setShowActionMenu(false);
            }
        };
        window.addEventListener('mousedown', handlePointerDown);
        return () => window.removeEventListener('mousedown', handlePointerDown);
    }, [showActionMenu]);

    useEffect(() => {
        dispatch({ type: 'CLEAR_EXPIRED_BED_RESERVATIONS' });
        const timer = setInterval(() => {
            dispatch({ type: 'CLEAR_EXPIRED_BED_RESERVATIONS' });
        }, 60_000);
        return () => clearInterval(timer);
    }, [dispatch]);

    const appendPatientNote = async (note: string) => {
        if (!patient || !note.trim()) return;
        const existing = patient.medicalHistory ? `${patient.medicalHistory}\n` : '';
        try {
            const savedPatient = await updatePatientRequest(patient.id, {
                ...patient,
                medicalHistory: `${existing}[BED-NOTE] ${note.trim()}`
            });
            skipNextBackendStateSync();
            dispatch({
                type: 'UPDATE_PATIENT',
                payload: savedPatient
            });
        } catch {
            // Keep note-taking responsive even if sync fails.
        }
    };

    const handleDischarge = async () => {
        if (!patient) return;
        const totalUnbilled = state.unbilledCharges
            .filter(c => c.patientUhid === patient.uhid && c.status === 'pending')
            .reduce((sum, c) => sum + c.amount, 0);
        const totalInvoiceBalance = state.invoices
            .filter(i => i.patientUhid === patient.uhid && i.status !== 'settled')
            .reduce((sum, i) => sum + Math.max(0, i.total), 0);
        const ledgerRows = state.ledgerTransactions.filter(t => t.patientUhid === patient.uhid);
        const payments = ledgerRows.filter(t => t.type === 'payment' || t.type === 'deposit').reduce((sum, t) => sum + t.amount, 0);
        const refunds = ledgerRows.filter(t => t.type === 'refund').reduce((sum, t) => sum + t.amount, 0);
        const pendingAmount = Math.max(0, totalUnbilled + totalInvoiceBalance - (payments - refunds));

        if (pendingAmount > 0) {
            setDischargeWarning(`Patient has a pending balance of \u20B9${pendingAmount.toLocaleString()}. Discharge blocked until billing clearance.`);
            return;
        }

        setShowDischargeConfirm(true);
    };

    const confirmDischarge = async () => {
        if (!patient) return;
        try {
            const response = await dischargeBedPatient({ wardId: ward.id, bedId: bed.id, patientUhid: patient.uhid });
            skipNextBackendStateSync();
            dispatch({
                type: 'DISCHARGE_PATIENT_WORKFLOW',
                payload: {
                    patientUhid: patient.uhid,
                    dischargeDate: String((response.patient as { dischargeDate?: string })?.dischargeDate || toLocalIsoDate())
                }
            });
            setShowDischargeConfirm(false);
            backToBeds();
        } catch (error) {
            addToast(error instanceof Error ? error.message : 'Unable to discharge patient.', 'error');
        }
    };

    const handleTransfer = async () => {
        if (!patient || !transferTarget.wardId || !transferTarget.bedId) return;
        const targetWard = state.wards.find(w => w.id === transferTarget.wardId);
        const targetBed = targetWard?.beds.find(b => b.id === transferTarget.bedId);
        if (!targetWard || !targetBed || targetBed.status !== 'available') return;
        try {
            await transferBed({
                fromWardId: ward.id,
                fromBedId: bed.id,
                toWardId: transferTarget.wardId,
                toBedId: transferTarget.bedId,
                patientUhid: patient.uhid
            });
            skipNextBackendStateSync();
            dispatch({
                type: 'TRANSFER_BED',
                payload: {
                    fromWardId: ward.id,
                    fromBedId: bed.id,
                    toWardId: transferTarget.wardId,
                    toBedId: transferTarget.bedId,
                    patientUhid: patient.uhid
                }
            });
            setShowTransferForm(false);
            setTransferTarget({ wardId: '', bedId: '' });
            backToBeds();
        } catch (error) {
            addToast(error instanceof Error ? error.message : 'Unable to transfer patient.', 'error');
        }
    };

    const handleAssignPatientToBed = async () => {
        if (!assignPatientUhid || bed.status === 'maintenance') return;
        const selectedPatient = state.patients.find(p => p.uhid === assignPatientUhid);
        if (!selectedPatient) return;
        try {
            await assignBed({ wardId: ward.id, bedId: bed.id, patientUhid: selectedPatient.uhid });
            skipNextBackendStateSync();
            dispatch({
                type: 'UPDATE_BED',
                payload: {
                    wardId: ward.id,
                    bed: {
                        ...bed,
                        status: 'occupied',
                        patientName: selectedPatient.name,
                        patientUhid: selectedPatient.uhid,
                        admitDate: selectedPatient.admitDate || new Date().toISOString().split('T')[0],
                        doctorName: selectedPatient.doctor || bed.doctorName
                    },
                    patientUhid: selectedPatient.uhid
                }
            });
            setAssignPatientUhid('');
        } catch (error) {
            addToast(error instanceof Error ? error.message : 'Unable to assign patient to bed.', 'error');
        }
    };

    const markBedAvailable = async () => {
        try {
            await releaseBed({ wardId: ward.id, bedId: bed.id, patientUhid: bed.patientUhid, note: 'Bed marked available' });
            skipNextBackendStateSync();
            dispatch({
                type: 'UPDATE_BED',
                payload: {
                    wardId: ward.id,
                    bed: { ...bed, status: 'available', patientName: undefined, patientUhid: undefined, admitDate: undefined, doctorName: undefined },
                    patientUhid: bed.patientUhid
                }
            });
            backToBeds();
        } catch (error) {
            addToast(error instanceof Error ? error.message : 'Unable to mark bed available.', 'error');
        }
    };

    const handleReserveBed = async () => {
        if (!reserveForm.reason.trim() || !reserveForm.expiresAt || bed.status === 'occupied') return;
        const expiresAt = new Date(reserveForm.expiresAt);
        if (Number.isNaN(expiresAt.getTime()) || expiresAt.getTime() <= Date.now()) return;
        try {
            await reserveBed({
                wardId: ward.id,
                bedId: bed.id,
                reservationReason: reserveForm.reason.trim(),
                reservationExpiresAt: expiresAt.toISOString()
            });
            skipNextBackendStateSync();
            dispatch({
                type: 'UPDATE_BED',
                payload: {
                    wardId: ward.id,
                    bed: {
                        ...bed,
                        status: 'reserved',
                        reservationReason: reserveForm.reason.trim(),
                        reservationExpiresAt: expiresAt.toISOString(),
                    }
                }
            });
            setReserveForm({ reason: '', expiresAt: '' });
            setShowReserveForm(false);
        } catch (error) {
            addToast(error instanceof Error ? error.message : 'Unable to reserve bed.', 'error');
        }
    };
    const handleAddMedicationOrder = async () => {
        if (!patient) return;

        if (!medForm.drugId || !medForm.dosage.trim() || !medForm.frequency || !medForm.duration.trim()) {
            addToast('Medication, dosage, frequency and duration are required.', 'error');
            return;
        }

        const selectedDrug = state.drugs.find((drug) => drug.id === medForm.drugId);
        if (!selectedDrug) {
            addToast('Please select a valid medicine from inventory.', 'error');
            return;
        }

        if (selectedDrug.stock <= 0) {
            addToast(`${selectedDrug.name} is currently out of stock.`, 'error');
            return;
        }

        const orderId = genId('PHR', state.hospitalConfig.hospitalCode);
        const linkedDoctor = state.staff.find((member) => isDoctorRosterMember(member) && member.name === (patient.doctor || bed.doctorName));
        const prescribedQty = calculateDispenseQty(medForm.frequency, medForm.duration.trim());
        const totalAmount = (Number(selectedDrug.price) || 0) * prescribedQty;

        try {
            const savedOrder = await createPharmacyOrder({
                id: orderId,
                patientId: patient.id,
                patientUhid: patient.uhid,
                journeyId: patient.journeyId,
                doctorStaffId: linkedDoctor?.id,
                doctorId: linkedDoctor?.id || state.currentUser?.id || 'BEDSIDE',
                date: new Date().toISOString(),
                items: [
                    {
                        drugId: selectedDrug.id,
                        name: `${selectedDrug.name} (${selectedDrug.generic})`,
                        dosage: medForm.dosage.trim(),
                        frequency: medForm.frequency,
                        duration: medForm.duration.trim(),
                        instructions: medForm.instructions.trim() || 'Added from Bed Management',
                        qty: prescribedQty,
                    },
                ],
                status: 'pending',
                billingStatus: 'unbilled',
                totalAmount,
            });

            const savedCharge = await createUnbilledCharge({
                id: orderId,
                patientId: patient.id,
                patientUhid: patient.uhid,
                journeyId: patient.journeyId,
                date: new Date().toISOString().split('T')[0],
                description: `Pharmacy e-Prescription (${prescribedQty} ${selectedDrug.unit || 'units'})`,
                amount: totalAmount,
                sourceType: 'pharmacy',
                sourceId: orderId,
                status: 'pending',
            });

            skipNextBackendStateSync(2);
            dispatch({
                type: 'ADD_PHARMACY_ORDER',
                payload: savedOrder,
            });
            dispatch({
                type: 'ADD_UNBILLED_CHARGE',
                payload: savedCharge,
            });

            setMedForm({ drugId: '', dosage: '', frequency: '', duration: '', instructions: '' });
            setShowMedForm(false);
            addToast('Medication sent to pharmacy queue successfully.', 'success');
        } catch (error) {
            addToast(error instanceof Error ? error.message : 'Unable to send medication to pharmacy.', 'error');
        }
    };

    return (
        <div className="space-y-6">
            <div className="w-full space-y-6">
            <div className="relative overflow-hidden rounded-[26px] border border-slate-200 bg-gradient-to-br from-slate-50 via-white to-emerald-50/50 p-6 shadow-sm">
                <div className="absolute -right-24 -top-24 h-56 w-56 rounded-full bg-emerald-200/30 blur-3xl" />
                <div className="absolute -left-24 -bottom-24 h-56 w-56 rounded-full bg-indigo-200/30 blur-3xl" />
                <div className="relative z-10 flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
                    <div className="flex items-center gap-4">
                        <button onClick={backToBeds} className="text-xs font-black tracking-wider text-slate-700 bg-white/90 border border-slate-200 rounded-full px-4 py-2 hover:bg-white">
                            Back to Beds
                        </button>
                        <div>
                            <h1 className="text-3xl font-black text-slate-900 tracking-tight">Bed #{bed.number}</h1>
                            <p className="text-xs font-semibold text-slate-500 mt-1">Ward: {ward.name}</p>
                        </div>
                    </div>
                    <div className="flex items-center gap-2">
                        <span className={`px-3 py-1.5 rounded-full text-[11px] font-black uppercase tracking-wider border ${bed.status === 'occupied' ? 'bg-red-50 text-red-700 border-red-200' : bed.status === 'available' ? 'bg-green-50 text-green-700 border-green-200' : 'bg-amber-50 text-amber-700 border-amber-200'}`}>
                            {bed.status}
                        </span>
                        <button
                            onClick={() => window.print()}
                            className="px-3 py-2 text-xs font-bold bg-white border border-slate-200 rounded-lg hover:bg-gray-50 shadow-sm"
                        >
                            Print
                        </button>
                        <div className="relative" ref={actionMenuRef}>
                            <button
                                type="button"
                                onClick={() => setShowActionMenu(prev => !prev)}
                                className="flex h-10 w-10 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 shadow-sm hover:bg-slate-50"
                                aria-label="Open bed actions"
                                title="More actions"
                            >
                                <span className="material-icons-outlined text-xl">more_vert</span>
                            </button>
                            {showActionMenu && (
                                <div className="absolute right-0 top-12 z-20 w-56 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-[0_18px_45px_-24px_rgba(15,23,42,0.45)]">
                                    <div className="border-b border-slate-100 px-4 py-3">
                                        <p className="text-[10px] font-black uppercase tracking-[0.24em] text-slate-400">Building Actions</p>
                                    </div>
                                    <div className="p-2">
                                        <button
                                            onClick={backToBeds}
                                            className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm font-semibold text-slate-700 hover:bg-slate-50"
                                        >
                                            <span className="material-icons-outlined text-base">arrow_back</span>
                                            Back to Bed Board
                                        </button>
                                        {isOccupied ? (
                                            <>
                                                <button
                                                    onClick={() => {
                                                        setShowTransferForm(true);
                                                        setShowActionMenu(false);
                                                    }}
                                                    className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm font-semibold text-blue-700 hover:bg-blue-50"
                                                >
                                                    <span className="material-icons-outlined text-base">swap_horiz</span>
                                                    Transfer Patient
                                                </button>
                                                <button
                                                    onClick={() => {
                                                        setShowActionMenu(false);
                                                        void handleDischarge();
                                                    }}
                                                    className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm font-semibold text-red-700 hover:bg-red-50"
                                                >
                                                    <span className="material-icons-outlined text-base">logout</span>
                                                    Discharge Patient
                                                </button>
                                            </>
                                        ) : (
                                            <>
                                                {bed.status === 'occupied' ? (
                                                    <button
                                                        onClick={markBedAvailable}
                                                        className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm font-semibold text-emerald-700 hover:bg-emerald-50"
                                                    >
                                                        <span className="material-icons-outlined text-base">restart_alt</span>
                                                        Reset Bed to Available
                                                    </button>
                                                ) : (
                                                    <button
                                                        onClick={openReserveEditor}
                                                        className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm font-semibold text-amber-700 hover:bg-amber-50"
                                                    >
                                                        <span className="material-icons-outlined text-base">event_available</span>
                                                        {bed.status === 'reserved' ? 'Edit Reservation' : 'Reserve Bed'}
                                                    </button>
                                                )}
                                                {bed.status === 'reserved' && (
                                                    <button
                                                        onClick={markBedAvailable}
                                                        className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm font-semibold text-slate-700 hover:bg-slate-50"
                                                    >
                                                        <span className="material-icons-outlined text-base">event_busy</span>
                                                        Release Reservation
                                                    </button>
                                                )}
                                            </>
                                        )}
                                    </div>
                                </div>
                            )}
                        </div>
                    </div>
                </div>
            </div>

            {!isOccupied ? (
                <div className="bg-white border border-slate-100 rounded-2xl p-6">
                    <h2 className="text-lg font-black text-slate-800">Bed Assignment Required</h2>
                    <p className="text-sm text-slate-500 mt-2">
                        {bed.status === 'occupied'
                            ? 'This bed is marked occupied, but no linked patient record was found. You can safely reset it to available.'
                            : bed.status === 'reserved'
                                ? 'This bed is currently reserved. You can keep the reservation, release it, or directly assign a patient.'
                                : 'This bed is not currently occupied. Assign a patient to occupy this bed.'}
                    </p>
                    {bed.status === 'reserved' && (
                        <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3">
                            <p className="text-xs font-bold text-amber-800">
                                Reserved: {bed.reservationReason || 'No reason provided'}
                            </p>
                            <p className="text-xs text-amber-700 mt-1">
                                Expires: {bed.reservationExpiresAt ? new Date(bed.reservationExpiresAt).toLocaleString() : 'Not set'}
                            </p>
                        </div>
                    )}
                    <div className="mt-5 grid grid-cols-1 md:grid-cols-[1fr_auto] gap-3 items-center">
                        <FormCustomSelect
                            value={assignPatientUhid}
                            onChange={setAssignPatientUhid}
                            placeholder="Select admitted patient"
                            icon="person_search"
                            options={[
                                { value: '', label: 'Select admitted patient' },
                                ...assignablePatients.map(p => ({ value: p.uhid, label: `${p.name} (${p.uhid})` }))
                            ]}
                        />
                        <button
                            onClick={handleAssignPatientToBed}
                            disabled={!assignPatientUhid || bed.status === 'maintenance'}
                            className="px-4 py-2 text-xs font-bold bg-primary text-white rounded-lg hover:bg-primary-dark disabled:opacity-50 disabled:cursor-not-allowed"
                        >
                            Confirm Occupancy
                        </button>
                    </div>
                    <p className="mt-5 text-xs font-semibold text-slate-500">
                        Open the three-dot menu in the header to manage reserve, release, and bed board actions for this bed.
                    </p>
                </div>
            ) : (
                <div className="space-y-6">
                    <div className="grid grid-cols-1 xl:grid-cols-2 gap-6 items-stretch">
                    <div className="space-y-6 h-full">
                        <div className="bg-white border border-slate-100 rounded-2xl p-6 shadow-sm">
                            <h3 className="text-xs font-black text-slate-600 uppercase tracking-widest mb-4">Patient Profile</h3>
                            <div className="flex items-center gap-4">
                                <div className="h-16 w-16 rounded-2xl bg-gradient-to-br from-emerald-50 to-indigo-50 border border-slate-200 text-emerald-700 flex items-center justify-center font-black text-2xl">
                                    {patient?.name.charAt(0)}
                                </div>
                                <div>
                                    <p className="font-black text-slate-900 text-xl">{patient?.name}</p>
                                    <p className="text-xs font-semibold text-slate-500 mt-1">UHID: {patient?.uhid}</p>
                                </div>
                            </div>
                            <div className="mt-4 space-y-2 text-sm">
                                <div className="flex justify-between"><span className="text-slate-500">Admit Date</span><span className="font-bold text-slate-800">{bed.admitDate || '-'}</span></div>
                                <div className="flex justify-between"><span className="text-slate-500">Attending</span><span className="font-bold text-slate-800">{bed.doctorName || '-'}</span></div>
                                <div className="flex justify-between"><span className="text-slate-500">Diagnosis</span><span className="font-bold text-slate-800">{patient?.diagnosis || '-'}</span></div>
                            </div>
                            <p className="mt-5 text-xs font-semibold text-slate-500">
                                Use the three-dot menu in the header for patient transfer and discharge actions.
                            </p>
                        </div>

                        <div className="bg-white border border-slate-100 rounded-2xl p-6 shadow-sm">
                            <h3 className="text-xs font-black text-slate-600 uppercase tracking-widest mb-4">Current Vitals</h3>
                            <div className="grid grid-cols-2 gap-3">
                                <div className="bg-red-50 rounded-xl p-3 border border-red-100">
                                    <p className="text-[10px] font-bold text-red-600 uppercase">BP</p>
                                    <p className="text-2xl font-black text-red-900">{latestVitals.bp}</p>
                                    <p className="text-[10px] font-semibold text-red-600 mt-1 uppercase">mmHg</p>
                                </div>
                                <div className="bg-pink-50 rounded-xl p-3 border border-pink-100">
                                    <p className="text-[10px] font-bold text-pink-600 uppercase">Pulse</p>
                                    <p className="text-2xl font-black text-pink-900">{latestVitals.pulse}</p>
                                    <p className="text-[10px] font-semibold text-pink-600 mt-1 uppercase">bpm</p>
                                </div>
                                <div className="bg-orange-50 rounded-xl p-3 border border-orange-100">
                                    <p className="text-[10px] font-bold text-orange-600 uppercase">Temp</p>
                                    <p className="text-2xl font-black text-orange-900">{latestVitals.temp}</p>
                                    <p className="text-[10px] font-semibold text-orange-600 mt-1 uppercase">F</p>
                                </div>
                                <div className="bg-blue-50 rounded-xl p-3 border border-blue-100">
                                    <p className="text-[10px] font-bold text-blue-600 uppercase">SpO2</p>
                                    <p className="text-2xl font-black text-blue-900">{latestVitals.spo2}</p>
                                    <p className="text-[10px] font-semibold text-blue-600 mt-1 uppercase">%</p>
                                </div>
                            </div>
                            <button
                                onClick={() => setShowVitalsForm(true)}
                                className="w-full mt-4 py-2.5 bg-gray-50 border border-slate-100 text-slate-800 rounded-lg text-xs font-bold hover:bg-gray-100"
                            >
                                Record New Vitals
                            </button>
                        </div>
                    </div>

                    <div className="space-y-6 h-full flex flex-col">
                        <div className="bg-white border border-slate-100 rounded-2xl p-6 shadow-sm flex-1 flex flex-col">
                            <h3 className="text-xs font-black text-slate-600 uppercase tracking-widest mb-4">Treatment Plan and Medication</h3>
                            <div className="flex-1">
                                {meds.length > 0 ? (
                                    <div className="space-y-3">
                                        {meds.map((item: any, idx: number) => (
                                            <div key={`${item.name}-${idx}`} className="flex items-center justify-between p-3.5 bg-white rounded-xl border border-slate-100">
                                                <div>
                                                    <p className="font-bold text-slate-800">{item.name} {item.dosage}</p>
                                                    <p className="text-xs font-medium text-slate-500 mt-0.5">{item.frequency}, {item.duration}</p>
                                                </div>
                                                <span className="px-2.5 py-1 bg-blue-50 text-blue-700 rounded-full border border-blue-200 text-[10px] font-black uppercase tracking-wider">Active</span>
                                            </div>
                                        ))}
                                    </div>
                                ) : (
                                    <p className="text-sm text-slate-500 italic">No active medications ordered.</p>
                                )}
                            </div>
                            <button
                                onClick={() => setShowMedForm(true)}
                                className="mt-4 w-full px-4 py-2.5 text-xs font-bold bg-primary text-white rounded-lg hover:bg-primary-dark"
                            >
                                Add Medication
                            </button>
                        </div>
                    </div>
                    </div>

                    <div className="bg-white border border-slate-100 rounded-2xl p-6 shadow-sm">
                        <h3 className="text-xs font-black text-slate-600 uppercase tracking-widest mb-4">Doctor and Nursing Notes</h3>
                        <div className="min-h-[220px] max-h-[260px] overflow-y-auto bg-gray-50 rounded-xl border border-gray-100 p-4 text-sm text-slate-600 space-y-2">
                            {notes.length === 0 && <p className="italic text-slate-500">No recent digital notes available.</p>}
                            {notes.map((n, i) => (
                                <div key={`${n}-${i}`} className="bg-white border border-slate-100 rounded-lg px-3 py-2 text-sm">{n}</div>
                            ))}
                        </div>
                        <div className="mt-4 flex gap-3">
                            <button
                                onClick={() => setShowNoteForm(true)}
                                className="bg-primary text-white px-6 py-2.5 rounded-xl text-sm font-bold hover:bg-primary-dark active:scale-[0.97] transition-colors shadow-sm"
                            >
                                Add Note
                            </button>
                        </div>
                    </div>

                    <div className="bg-white border border-slate-100 rounded-2xl p-6 shadow-sm">
                        <h3 className="text-xs font-black text-slate-600 uppercase tracking-widest mb-4">Bed Event Timeline</h3>
                        <div className="space-y-3 max-h-[280px] overflow-y-auto pr-1">
                            {bedTimeline.length === 0 && (
                                <p className="text-sm italic text-slate-500">No bed events recorded yet.</p>
                            )}
                            {bedTimeline.map(item => (
                                <div key={item.id} className="rounded-xl border border-slate-100 bg-slate-50 px-4 py-3">
                                    <p className="text-xs font-black text-slate-700 uppercase tracking-wide">{item.label}</p>
                                    <p className="text-xs font-semibold text-slate-500 mt-1">{item.when}</p>
                                    <p className="text-sm text-slate-700 mt-1">{item.details}</p>
                                </div>
                            ))}
                        </div>
                    </div>
                </div>
            )}
            </div>

            {/* Vitals Popup */}
            {showVitalsForm && (
                <div className="fixed inset-0 z-50 flex items-center justify-center">
                    <div className="absolute inset-0 bg-slate-900/40" onClick={() => setShowVitalsForm(false)} />
                    <div className="relative bg-white rounded-2xl shadow-2xl w-full max-w-md p-6 border border-slate-100">
                        <h3 className="text-sm font-black text-slate-700 uppercase tracking-widest mb-4">Record New Vitals</h3>
                        <div className="grid grid-cols-2 gap-3">
                            <input className="bg-white border border-slate-200 rounded-lg px-3 py-2 text-xs" placeholder="BP" value={vitalsForm.bp} onChange={e => setVitalsForm(v => ({ ...v, bp: e.target.value }))} />
                            <input className="bg-white border border-slate-200 rounded-lg px-3 py-2 text-xs" placeholder="Pulse" value={vitalsForm.pulse} onChange={e => setVitalsForm(v => ({ ...v, pulse: e.target.value }))} />
                            <input className="bg-white border border-slate-200 rounded-lg px-3 py-2 text-xs" placeholder="Temp" value={vitalsForm.temp} onChange={e => setVitalsForm(v => ({ ...v, temp: e.target.value }))} />
                            <input className="bg-white border border-slate-200 rounded-lg px-3 py-2 text-xs" placeholder="SpO2" value={vitalsForm.spo2} onChange={e => setVitalsForm(v => ({ ...v, spo2: e.target.value }))} />
                        </div>
                        <div className="mt-5 flex gap-3 justify-end">
                            <button onClick={() => setShowVitalsForm(false)} className="px-4 py-2 text-xs font-bold bg-white border border-slate-200 rounded-lg hover:bg-gray-50">Cancel</button>
                            <button
                                onClick={async () => {
                                    if (!patient) return;
                                    const nextVitals = {
                                        bp: vitalsForm.bp || patient.vitals.bp,
                                        pulse: vitalsForm.pulse || patient.vitals.pulse,
                                        temp: vitalsForm.temp || patient.vitals.temp,
                                        spo2: vitalsForm.spo2 || patient.vitals.spo2,
                                    };
                                    try {
                                        const savedPatient = await updatePatientRequest(patient.id, {
                                            ...patient,
                                            vitals: nextVitals
                                        });
                                        skipNextBackendStateSync();
                                        dispatch({
                                            type: 'UPDATE_PATIENT',
                                            payload: savedPatient
                                        });
                                    } catch (error) {
                                        addToast(error instanceof Error ? error.message : 'Unable to sync vitals right now.', 'error');
                                        return;
                                    }
                                    const now = new Date().toLocaleString();
                                    setVitalsLog(v => [{ ...nextVitals, at: now }, ...v]);
                                    setVitalsForm({ bp: '', pulse: '', temp: '', spo2: '' });
                                    setShowVitalsForm(false);
                                }}
                                className="px-4 py-2 text-xs font-bold bg-primary text-white rounded-lg hover:bg-primary-dark"
                            >
                                Save
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* Medication Popup */}
            {showMedForm && (
                <div className="fixed inset-0 z-50 flex items-center justify-center">
                    <div className="absolute inset-0 bg-slate-900/40" onClick={() => setShowMedForm(false)} />
                    <div className="relative bg-white rounded-2xl shadow-2xl w-full max-w-lg p-6 border border-slate-100">
                        <h3 className="text-sm font-black text-slate-700 uppercase tracking-widest mb-4">Add Medication</h3>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                            <FormField label="Medication">
                                <FormSearchSelect
                                    value={medForm.drugId}
                                    onSelectValue={(value) => setMedForm((prev) => ({ ...prev, drugId: value }))}
                                    options={drugSearchOptions}
                                    placeholder="Search medicine..."
                                    allowCustom={false}
                                    icon="medication"
                                />
                            </FormField>
                            <FormField label="Dosage">
                                <FormInput
                                    placeholder="e.g. 500 mg"
                                    value={medForm.dosage}
                                    onChange={(e) => setMedForm((prev) => ({ ...prev, dosage: e.target.value }))}
                                />
                            </FormField>
                            <FormField label="Frequency">
                                <FormSelect
                                    value={medForm.frequency}
                                    onChange={(e) => setMedForm((prev) => ({ ...prev, frequency: e.target.value }))}
                                    options={frequencyOptions}
                                    placeholder="Select frequency..."
                                />
                            </FormField>
                            <FormField label="Duration">
                                <FormInput
                                    placeholder="e.g. 5 days"
                                    value={medForm.duration}
                                    onChange={(e) => setMedForm((prev) => ({ ...prev, duration: e.target.value }))}
                                />
                            </FormField>
                        </div>
                        <div className="mt-3">
                            <FormField label="Instructions">
                                <FormInput
                                    placeholder="After food"
                                    value={medForm.instructions}
                                    onChange={(e) => setMedForm((prev) => ({ ...prev, instructions: e.target.value }))}
                                />
                            </FormField>
                        </div>
                        <div className="mt-5 flex gap-3 justify-end">
                            <button onClick={() => setShowMedForm(false)} className="px-4 py-2 text-xs font-bold bg-white border border-slate-200 rounded-lg hover:bg-gray-50">Cancel</button>
                            <button onClick={handleAddMedicationOrder} className="px-4 py-2 text-xs font-bold bg-primary text-white rounded-lg hover:bg-primary-dark">
                                Add
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* Notes Popup */}
            {showNoteForm && (
                <div className="fixed inset-0 z-50 flex items-center justify-center">
                    <div className="absolute inset-0 bg-slate-900/40" onClick={() => setShowNoteForm(false)} />
                    <div className="relative bg-white rounded-2xl shadow-2xl w-full max-w-lg p-6 border border-slate-100">
                        <h3 className="text-sm font-black text-slate-700 uppercase tracking-widest mb-4">Add Clinical Note</h3>
                        <textarea
                            className="w-full min-h-[140px] bg-white border border-slate-200 rounded-lg px-3 py-2 text-sm"
                            placeholder="Write note..."
                            value={noteInput}
                            onChange={e => setNoteInput(e.target.value)}
                        />
                        <div className="mt-5 flex gap-3 justify-end">
                            <button onClick={() => setShowNoteForm(false)} className="px-4 py-2 text-xs font-bold bg-white border border-slate-200 rounded-lg hover:bg-gray-50">Cancel</button>
                            <button
                                onClick={() => {
                                    if (!noteInput.trim()) return;
                                    appendPatientNote(`${new Date().toLocaleString()} - ${noteInput.trim()}`);
                                    setNoteInput('');
                                    setShowNoteForm(false);
                                }}
                                className="px-4 py-2 text-xs font-bold bg-primary text-white rounded-lg hover:bg-primary-dark"
                            >
                                Add Note
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* Transfer Popup */}
            {showTransferForm && (
                <div className="fixed inset-0 z-50 flex items-center justify-center">
                    <div className="absolute inset-0 bg-slate-900/40" onClick={() => setShowTransferForm(false)} />
                    <div className="relative bg-white rounded-2xl shadow-2xl w-full max-w-lg p-6 border border-slate-100">
                        <h3 className="text-sm font-black text-slate-700 uppercase tracking-widest mb-4">Transfer Patient</h3>
                        <div className="space-y-3">
                            <p className="text-xs text-slate-500">
                                Transfer <span className="font-bold text-slate-800">{patient?.name}</span> from <span className="font-bold text-slate-800">{ward.name} / Bed #{bed.number}</span>.
                            </p>
                            <FormCustomSelect
                                value={transferTarget.wardId}
                                onChange={val => setTransferTarget({ wardId: val, bedId: '' })}
                                placeholder="Select target ward"
                                icon="apartment"
                                options={[{ value: '', label: 'Select target ward' }, ...state.wards.map(w => ({ value: w.id, label: w.name }))]}
                            />
                            <FormCustomSelect
                                value={transferTarget.bedId}
                                onChange={val => setTransferTarget({ ...transferTarget, bedId: val })}
                                disabled={!transferTarget.wardId}
                                placeholder="Select available bed"
                                icon="bed"
                                options={[{ value: '', label: 'Select available bed' }, ...transferWardBeds.map(bd => ({ value: bd.id, label: `Bed #${bd.number}` }))]}
                            />
                            {transferTarget.wardId && transferWardBeds.length === 0 && (
                                <p className="text-xs text-red-600">No available beds in selected ward.</p>
                            )}
                        </div>
                        <div className="mt-5 flex gap-3 justify-end">
                            <button onClick={() => setShowTransferForm(false)} className="px-4 py-2 text-xs font-bold bg-white border border-slate-200 rounded-lg hover:bg-gray-50">Cancel</button>
                            <button
                                onClick={handleTransfer}
                                disabled={!transferTarget.wardId || !transferTarget.bedId}
                                className="px-4 py-2 text-xs font-bold bg-primary text-white rounded-lg hover:bg-primary-dark disabled:opacity-50 disabled:cursor-not-allowed"
                            >
                                Confirm Transfer
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {showReserveForm && (
                <div className="fixed inset-0 z-50 flex items-center justify-center">
                    <div className="absolute inset-0 bg-slate-900/40" onClick={() => setShowReserveForm(false)} />
                    <div className="relative bg-white rounded-2xl shadow-2xl w-full max-w-lg p-6 border border-slate-100">
                        <h3 className="text-sm font-black text-slate-700 uppercase tracking-widest mb-4">Reserve Bed</h3>
                        <div className="space-y-3">
                            <p className="text-xs text-slate-500">Set a reservation reason and expiry for {ward.name} / Bed #{bed.number}.</p>
                            <input
                                className="w-full bg-white border border-slate-200 rounded-lg px-3 py-2 text-sm"
                                placeholder="Reservation reason"
                                value={reserveForm.reason}
                                onChange={e => setReserveForm(f => ({ ...f, reason: e.target.value }))}
                            />
                            <input
                                type="datetime-local"
                                className="w-full bg-white border border-slate-200 rounded-lg px-3 py-2 text-sm"
                                value={reserveForm.expiresAt}
                                onChange={e => setReserveForm(f => ({ ...f, expiresAt: e.target.value }))}
                            />
                        </div>
                        <div className="mt-5 flex gap-3 justify-end">
                            <button onClick={() => setShowReserveForm(false)} className="px-4 py-2 text-xs font-bold bg-white border border-slate-200 rounded-lg hover:bg-gray-50">Cancel</button>
                            <button
                                onClick={handleReserveBed}
                                disabled={!reserveForm.reason.trim() || !reserveForm.expiresAt}
                                className="px-4 py-2 text-xs font-bold bg-amber-600 text-white rounded-lg hover:bg-amber-700 disabled:opacity-50 disabled:cursor-not-allowed"
                            >
                                Save Reservation
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* Discharge Warning Popup */}
            {dischargeWarning && (
                <div className="fixed inset-0 z-50 flex items-center justify-center">
                    <div className="absolute inset-0 bg-slate-900/40" onClick={() => setDischargeWarning(null)} />
                    <div className="relative bg-white rounded-2xl shadow-2xl w-full max-w-md p-6 border border-slate-100">
                        <h3 className="text-sm font-black text-red-700 uppercase tracking-widest mb-3">Discharge Blocked</h3>
                        <p className="text-sm text-slate-700">{dischargeWarning}</p>
                        <div className="mt-5 flex justify-end">
                            <button onClick={() => setDischargeWarning(null)} className="px-4 py-2 text-xs font-bold bg-red-600 text-white rounded-lg hover:bg-red-700">Acknowledge</button>
                        </div>
                    </div>
                </div>
            )}

            {showDischargeConfirm && (
                <div className="fixed inset-0 z-50 flex items-center justify-center">
                    <div className="absolute inset-0 bg-slate-900/40" onClick={() => setShowDischargeConfirm(false)} />
                    <div className="relative bg-white rounded-2xl shadow-2xl w-full max-w-md p-6 border border-slate-100">
                        <h3 className="text-sm font-black text-red-700 uppercase tracking-widest mb-3">Confirm Discharge</h3>
                        <p className="text-sm text-slate-700">
                            Discharge <span className="font-bold text-slate-900">{patient?.name}</span> from {ward.name} / Bed #{bed.number}?
                        </p>
                        <p className="mt-2 text-xs text-slate-500">
                            This will mark the patient as discharged and release the bed.
                        </p>
                        <div className="mt-5 flex justify-end gap-3">
                            <button onClick={() => setShowDischargeConfirm(false)} className="px-4 py-2 text-xs font-bold bg-white border border-slate-200 rounded-lg hover:bg-gray-50">Cancel</button>
                            <button onClick={() => void confirmDischarge()} className="px-4 py-2 text-xs font-bold bg-red-600 text-white rounded-lg hover:bg-red-700">Confirm Discharge</button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}

