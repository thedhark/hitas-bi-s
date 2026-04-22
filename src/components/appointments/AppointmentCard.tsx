import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useDataStore, type Appointment as StoreAppointment, genJourneyId, skipNextBackendStateSync } from '../../context/dataStore';
import { useToast } from '../ui/Toast';
import { APPOINTMENT_STATUS_LABELS, normalizeAppointmentStatus } from '../../utils/appointmentStatus';
import { canTransitionAppointmentStatus } from '../../utils/appointmentWorkflow';
import { getPatientWorkspacePath } from '../../utils/appointments';
import { updateAppointment as updateAppointmentRequest } from '../../utils/api';
import Modal from '../ui/Modal';
import ConfirmDialog from '../ui/ConfirmDialog';

interface Appointment {
    id: string;
    uhid?: string;
    date?: string;
    time: string;
    patient: string;
    type: string;
    status: 'scheduled' | 'confirmed' | 'checked-in' | 'waiting' | 'in-progress' | 'completed' | 'cancelled' | 'no-show' | 'rescheduled' | 'booked';
    doctor: string;
    assignedNurseId?: string;
    statusReason?: string;
    statusUpdatedAt?: string;
    previousDate?: string;
    previousTime?: string;
}

interface AppointmentCardProps {
    appointment: Appointment;
    onCall?: (id: string) => void;
}

const slotStyle: Record<string, { bg: string; border: string; text: string; label: string }> = {
    available: { bg: 'bg-green-50', border: 'border-green-200', text: 'text-green-700', label: 'Available' },
    booked: { bg: 'bg-blue-50', border: 'border-blue-200', text: 'text-blue-700', label: 'Booked' },
    scheduled: { bg: 'bg-blue-50', border: 'border-blue-200', text: 'text-blue-700', label: APPOINTMENT_STATUS_LABELS.scheduled },
    confirmed: { bg: 'bg-indigo-50', border: 'border-indigo-200', text: 'text-indigo-700', label: APPOINTMENT_STATUS_LABELS.confirmed },
    'checked-in': { bg: 'bg-cyan-50', border: 'border-cyan-200', text: 'text-cyan-700', label: APPOINTMENT_STATUS_LABELS['checked-in'] },
    waiting: { bg: 'bg-amber-50', border: 'border-amber-200', text: 'text-amber-700', label: APPOINTMENT_STATUS_LABELS.waiting },
    completed: { bg: 'bg-gray-50', border: 'border-gray-200', text: 'text-gray-500', label: 'Completed' },
    cancelled: { bg: 'bg-red-50', border: 'border-red-200', text: 'text-red-600', label: 'Cancelled' },
    'in-progress': { bg: 'bg-amber-50', border: 'border-amber-200', text: 'text-amber-700', label: 'In Progress' },
    'no-show': { bg: 'bg-rose-50', border: 'border-rose-200', text: 'text-rose-700', label: APPOINTMENT_STATUS_LABELS['no-show'] },
    rescheduled: { bg: 'bg-violet-50', border: 'border-violet-200', text: 'text-violet-700', label: APPOINTMENT_STATUS_LABELS.rescheduled },
};

export default function AppointmentCard({ appointment, onCall }: AppointmentCardProps) {
    const { state, dispatch } = useDataStore();
    const navigate = useNavigate();
    const { addToast } = useToast();
    const [showActionMenu, setShowActionMenu] = useState(false);
    const [showActionModal, setShowActionModal] = useState(false);
    const [showDangerConfirm, setShowDangerConfirm] = useState(false);
    const [actionReason, setActionReason] = useState('');
    const [pendingAction, setPendingAction] = useState<ActionKey | null>(null);

    const normalizedStatus = normalizeAppointmentStatus(appointment.status);
    const style = slotStyle[normalizedStatus] || slotStyle.booked;
    const assignedNurse = state.staff.find(member => member.id === appointment.assignedNurseId)?.name;

    const availableActions = useMemo(() => getActionsForStatus(normalizedStatus), [normalizedStatus]);

    const openConsultationWorkspace = (uhid?: string) => {
        const workspacePath = getPatientWorkspacePath(uhid, 'assessments');
        if (workspacePath) {
            navigate(workspacePath);
            return;
        }
        addToast('Patient portfolio is not available for this appointment yet.', 'error');
    };

    const handleActionClick = () => {
        if (normalizedStatus === 'completed' || normalizedStatus === 'cancelled' || normalizedStatus === 'no-show') {
             // For past appointments, we might want a "View Record" or similar
             openConsultationWorkspace(appointment.uhid);
             return;
        }

        if (appointment.id && !appointment.id.startsWith('APT-TMP-') && !appointment.id.startsWith('PAST-')) {
            openConsultationWorkspace(appointment.uhid);
        } else {
            const patientStub = state.patients.find(p => p.uhid === appointment.uhid) || state.patients.find(p => p.name === appointment.patient);
            const linkedDoctor = state.staff.find(member => member.role === 'Doctor' && member.name === appointment.doctor);
            const patientJourneyId = patientStub
                ? (patientStub.journeyId || genJourneyId(patientStub.uhid, state.hospitalConfig?.hospitalCode || 'SR'))
                : undefined;

            if (patientStub && !patientStub.journeyId && patientJourneyId) {
                dispatch({ type: 'UPDATE_PATIENT', payload: { ...patientStub, journeyId: patientJourneyId } });
            }

            const newId = `APT-TMP-${Date.now()}`;
            const newAppt = {
                id: newId,
                patientId: patientStub?.id,
                uhid: patientStub?.uhid || 'UNKNOWN',
                date: new Date().toISOString().split('T')[0],
                time: appointment.time,
                patient: appointment.patient || 'Unknown',
                doctorStaffId: linkedDoctor?.id,
                doctor: appointment.doctor,
                type: appointment.type || 'Consultation',
                status: 'in-progress' as const,
                journeyId: patientJourneyId,
            };
            dispatch({ type: 'ADD_APPOINTMENT', payload: newAppt });
            openConsultationWorkspace(newAppt.uhid);
        }
    };

    const handleCallClick = (e: React.MouseEvent) => {
        e.stopPropagation();
        if (onCall) {
            onCall(appointment.id);
        } else {
            addToast(`Calling patient ${appointment.patient}... Nurse notified.`, 'success');
        }
    };

    const openAction = (action: ActionKey) => {
        setShowActionMenu(false);
        setPendingAction(action);
        setActionReason('');

        if (action === 'cancel' || action === 'no-show') {
            setShowActionModal(true);
            return;
        }

        if (action === 'history') {
            if (!appointment.uhid) {
                addToast('Patient history is not available for this appointment yet.', 'error');
                return;
            }
            navigate(`/patients/${appointment.uhid}`);
            return;
        }

        if (action === 'call') {
            if (onCall) {
                onCall(appointment.id);
            } else {
                addToast(`Calling patient ${appointment.patient}... Nurse notified.`, 'success');
            }
            return;
        }

        setShowDangerConfirm(true);
    };

    const commitStatusUpdate = async (status: Exclude<Appointment['status'], 'booked'>, overrides?: Partial<StoreAppointment>) => {
        if (!canTransitionAppointmentStatus(normalizedStatus, status)) {
            addToast(`Invalid workflow step: ${APPOINTMENT_STATUS_LABELS[normalizedStatus]} -> ${APPOINTMENT_STATUS_LABELS[status]}.`, 'error');
            return false;
        }

        const baseAppointment: StoreAppointment = {
            id: appointment.id,
            uhid: appointment.uhid || 'UNKNOWN',
            date: appointment.date || new Date().toISOString().split('T')[0],
            time: appointment.time,
            patient: appointment.patient,
            doctor: appointment.doctor,
            type: appointment.type,
            status: normalizedStatus,
            assignedNurseId: appointment.assignedNurseId,
            statusReason: appointment.statusReason,
            statusUpdatedAt: appointment.statusUpdatedAt,
            previousDate: appointment.previousDate,
            previousTime: appointment.previousTime,
        };
        const nextAppointment = {
            ...baseAppointment,
            status,
            statusReason: actionReason.trim() || undefined,
            statusUpdatedAt: new Date().toISOString(),
            ...overrides,
        };

        try {
            const savedAppointment = await updateAppointmentRequest(appointment.id, nextAppointment);
            skipNextBackendStateSync();
            dispatch({
                type: 'UPDATE_APPOINTMENT',
                payload: savedAppointment,
            });
            return true;
        } catch (error) {
            addToast(error instanceof Error ? error.message : 'Unable to update appointment.', 'error');
            return false;
        }
    };

    const submitAction = async () => {
        if (!pendingAction) return;

        if ((pendingAction === 'cancel' || pendingAction === 'no-show') && !actionReason.trim()) {
            addToast('Please enter a reason before saving.', 'error');
            return;
        }

        if (pendingAction === 'cancel') {
            const saved = await commitStatusUpdate('cancelled');
            if (saved) {
                addToast(`Appointment for ${appointment.patient} cancelled.`, 'success');
                setShowActionModal(false);
                setPendingAction(null);
            }
            return;
        }

        if (pendingAction === 'no-show') {
            const saved = await commitStatusUpdate('no-show');
            if (saved) {
                addToast(`Marked ${appointment.patient} as no-show.`, 'success');
                setShowActionModal(false);
                setPendingAction(null);
            }
        }
    };

    const applyQuickAction = async () => {
        if (!pendingAction) return;
        let saved = false;

        if (pendingAction === 'confirm') {
            saved = await commitStatusUpdate('confirmed');
            if (saved) addToast(`Appointment confirmed for ${appointment.patient}.`, 'success');
        }

        if (pendingAction === 'check-in') {
            saved = await commitStatusUpdate('checked-in');
            if (saved) addToast(`${appointment.patient} checked in successfully.`, 'success');
        }

        if (pendingAction === 'waiting') {
            saved = await commitStatusUpdate('waiting');
            if (saved) addToast(`${appointment.patient} moved to waiting queue.`, 'success');
        }

        if (pendingAction === 'checkout') {
            saved = await commitStatusUpdate('completed');
            if (saved) addToast(`${appointment.patient} checked out successfully.`, 'success');
        }

        if (saved) {
            setPendingAction(null);
            setShowDangerConfirm(false);
        }
    };

    const pendingQuickAction = isQuickActionKey(pendingAction) ? pendingAction : null;

    return (
        <>
        <div className={`p-4 rounded-xl border ${style.bg} ${style.border} transition-all shadow-sm flex flex-col justify-center min-w-0 overflow-hidden h-fit hover:shadow-md cursor-pointer group relative`} onClick={handleActionClick}>
            <div className="flex items-center justify-between mb-2 gap-2 min-w-0">
                <span className={`text-sm font-bold ${style.text} flex items-center gap-1.5 truncate`}>
                    <span className="material-icons-outlined text-sm shrink-0">schedule</span>
                    <span className="truncate">{appointment.time}</span>
                </span>
                <div className="flex items-center gap-3">
                    <span className={`shrink-0 inline-flex items-center px-2 py-0.5 rounded text-[9px] font-bold uppercase tracking-wider ${style.text} bg-white border ${style.border} shadow-sm whitespace-nowrap`}>{style.label}</span>
                </div>
            </div>
            <div className="flex flex-col min-w-0">
                <div className="flex items-center justify-between gap-1">
                    <div className="min-w-0 flex-1">
                        <p className="text-sm font-bold text-text-main truncate">{appointment.patient}</p>
                        <div className="flex items-center gap-1.5 overflow-hidden">
                            {appointment.uhid && <span className="text-[10px] bg-gray-100 text-text-muted px-1.5 py-0.5 rounded font-mono shrink-0 font-bold uppercase tracking-tighter shadow-sm">{appointment.uhid}</span>}
                            <span className="text-[10px] text-text-muted truncate uppercase tracking-tighter font-medium">{appointment.type}</span>
                        </div>
                        <div className="mt-2 flex flex-wrap items-center gap-1.5">
                            {appointment.date && (
                                <span className="text-[10px] bg-white/80 text-text-muted px-2 py-0.5 rounded-full border border-white font-semibold">
                                    {appointment.date}
                                </span>
                            )}
                            <span className="text-[10px] bg-white/80 text-text-muted px-2 py-0.5 rounded-full border border-white font-semibold">
                                {appointment.doctor}
                            </span>
                            {assignedNurse && (
                                <span className="text-[10px] bg-white/80 text-text-muted px-2 py-0.5 rounded-full border border-white font-semibold">
                                    Nurse: {assignedNurse}
                                </span>
                            )}
                        </div>
                    </div>
                    <div className="flex items-center gap-2 opacity-0 group-hover:opacity-100 transition-opacity">
                        <button
                            onClick={handleCallClick}
                            className="w-9 h-9 rounded-lg bg-green-50 text-green-600 hover:bg-green-100 transition-all flex items-center justify-center shrink-0 border border-green-200"
                            title="Call Patient"
                        >
                            <span className="material-icons-outlined text-lg">phone_forwarded</span>
                        </button>

                        <button
                            onClick={(e) => { e.stopPropagation(); handleActionClick(); }}
                            className="w-9 h-9 rounded-lg bg-primary text-white hover:bg-primary-dark transition-all flex items-center justify-center shrink-0 shadow-sm active:scale-95 border border-primary/20"
                            title="Edit/Start Consultation"
                        >
                            <span className="material-icons-outlined text-lg">edit_note</span>
                        </button>

                        <button
                            onClick={(e) => {
                                e.stopPropagation();
                                setShowActionMenu(prev => !prev);
                            }}
                            className="w-9 h-9 rounded-lg bg-white text-text-muted hover:bg-gray-50 hover:text-text-main transition-all flex items-center justify-center shrink-0 border border-white/80 shadow-sm"
                            title="More Actions"
                        >
                            <span className="material-icons-outlined text-lg">more_horiz</span>
                        </button>
                    </div>
                </div>
                {availableActions.length > 0 && (
                    <div className="mt-3 flex flex-wrap gap-2">
                        {availableActions.slice(0, 3).map((action) => (
                            <button
                                key={action.key}
                                onClick={(e) => {
                                    e.stopPropagation();
                                    openAction(action.key);
                                }}
                                className={`px-2.5 py-1 rounded-full text-[10px] font-bold uppercase tracking-wide border transition-colors ${action.tone}`}
                            >
                                {action.label}
                            </button>
                        ))}
                    </div>
                )}
            </div>

            {showActionMenu && (
                <div
                    className="absolute right-4 top-14 z-20 min-w-[210px] rounded-xl border border-border-light bg-white shadow-xl py-2"
                    onClick={(e) => e.stopPropagation()}
                >
                    {availableActions.map((action) => (
                        <button
                            key={action.key}
                            onClick={() => openAction(action.key)}
                            className="w-full px-4 py-2.5 text-left hover:bg-gray-50 flex items-center justify-between gap-3"
                        >
                            <div>
                                <p className="text-sm font-semibold text-text-main">{action.label}</p>
                                <p className="text-[11px] text-text-muted">{action.description}</p>
                            </div>
                            <span className="material-icons-outlined text-base text-text-muted">{action.icon}</span>
                        </button>
                    ))}
                </div>
            )}
        </div>
        <Modal
            open={showActionModal}
            onClose={() => {
                setShowActionModal(false);
                setPendingAction(null);
            }}
            title={pendingAction === 'cancel' ? 'Cancel Appointment' : 'Mark No Show'}
            footer={
                <>
                    <button
                        onClick={() => {
                            setShowActionModal(false);
                            setPendingAction(null);
                        }}
                        className="px-4 py-2.5 rounded-lg border border-border-light text-sm font-semibold text-text-muted hover:bg-gray-50"
                    >
                        Close
                    </button>
                    <button
                        onClick={submitAction}
                        className={`px-5 py-2.5 rounded-lg text-sm font-semibold text-white ${pendingAction === 'cancel' || pendingAction === 'no-show' ? 'bg-red-600 hover:bg-red-700' : 'bg-primary hover:bg-primary-dark'}`}
                    >
                        Save Action
                    </button>
                </>
            }
        >
            <div className="space-y-4">
                {(pendingAction === 'cancel' || pendingAction === 'no-show') && (
                    <label className="block">
                        <span className="text-xs font-bold text-text-muted uppercase tracking-wider">
                            Reason
                        </span>
                        <textarea
                            value={actionReason}
                            onChange={(e) => setActionReason(e.target.value)}
                            rows={4}
                            placeholder={pendingAction === 'no-show' ? 'Patient did not arrive, unreachable by phone, etc.' : 'Cancelled by patient / doctor / front desk...'}
                            className="mt-2 w-full rounded-xl border border-border-light bg-white px-3 py-2.5 text-sm font-medium outline-none focus:border-primary resize-none"
                        />
                    </label>
                )}
            </div>
        </Modal>
        <ConfirmDialog
            open={showDangerConfirm}
            onClose={() => {
                setShowDangerConfirm(false);
                setPendingAction(null);
            }}
            onConfirm={applyQuickAction}
            title={pendingQuickAction ? QUICK_ACTION_COPY[pendingQuickAction].title : 'Update Appointment'}
            message={pendingQuickAction ? QUICK_ACTION_COPY[pendingQuickAction].message(appointment.patient) : 'Confirm this appointment update.'}
            confirmLabel={pendingQuickAction ? QUICK_ACTION_COPY[pendingQuickAction].confirmLabel : 'Confirm'}
            danger={false}
        />
        </>
    );
}

type ActionKey = 'confirm' | 'check-in' | 'waiting' | 'checkout' | 'no-show' | 'cancel' | 'history' | 'call';

const QUICK_ACTION_COPY: Record<Exclude<ActionKey, 'no-show' | 'cancel' | 'history' | 'call'>, {
    title: string;
    confirmLabel: string;
    message: (patient: string) => string;
}> = {
    confirm: {
        title: 'Confirm Appointment',
        confirmLabel: 'Confirm',
        message: (patient) => `Mark ${patient}'s appointment as confirmed?`,
    },
    'check-in': {
        title: 'Check In Patient',
        confirmLabel: 'Check In',
        message: (patient) => `Move ${patient} to checked-in status?`,
    },
    waiting: {
        title: 'Move To Waiting',
        confirmLabel: 'Move',
        message: (patient) => `Move ${patient} into the waiting queue?`,
    },
    checkout: {
        title: 'Check Out Appointment',
        confirmLabel: 'Complete',
        message: (patient) => `Complete consultation and check out ${patient}?`,
    },
};

type QuickActionKey = keyof typeof QUICK_ACTION_COPY;

function isQuickActionKey(action: ActionKey | null): action is QuickActionKey {
    return action === 'confirm' || action === 'check-in' || action === 'waiting' || action === 'checkout';
}

const getActionsForStatus = (status: ReturnType<typeof normalizeAppointmentStatus>) => {
    const commonHistory = { key: 'history' as const, label: 'History', icon: 'folder_open', description: 'Open patient history', tone: 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50' };
    const call = { key: 'call' as const, label: 'Call', icon: 'phone_forwarded', description: 'Notify patient and nurse', tone: 'bg-green-50 text-green-700 border-green-200 hover:bg-green-100' };
    const confirm = { key: 'confirm' as const, label: 'Confirm', icon: 'task_alt', description: 'Mark booking as confirmed', tone: 'bg-indigo-50 text-indigo-700 border-indigo-200 hover:bg-indigo-100' };
    const checkIn = { key: 'check-in' as const, label: 'Check In', icon: 'how_to_reg', description: 'Patient has arrived at reception', tone: 'bg-cyan-50 text-cyan-700 border-cyan-200 hover:bg-cyan-100' };
    const waiting = { key: 'waiting' as const, label: 'Waiting', icon: 'hourglass_top', description: 'Move patient to doctor queue', tone: 'bg-amber-50 text-amber-700 border-amber-200 hover:bg-amber-100' };
    const checkout = { key: 'checkout' as const, label: 'Check Out', icon: 'task_alt', description: 'Mark appointment as completed', tone: 'bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100' };
    const noShow = { key: 'no-show' as const, label: 'No Show', icon: 'person_off', description: 'Mark patient as absent with reason', tone: 'bg-rose-50 text-rose-700 border-rose-200 hover:bg-rose-100' };
    const cancel = { key: 'cancel' as const, label: 'Cancel', icon: 'cancel', description: 'Cancel the appointment with reason', tone: 'bg-red-50 text-red-700 border-red-200 hover:bg-red-100' };

    switch (status) {
        case 'scheduled':
            return [confirm, checkIn, noShow, cancel, call, commonHistory];
        case 'confirmed':
            return [checkIn, waiting, noShow, cancel, call, commonHistory];
        case 'checked-in':
            return [waiting, noShow, cancel, call, commonHistory];
        case 'waiting':
            return [call, noShow, commonHistory];
        case 'in-progress':
            return [checkout, commonHistory];
        case 'rescheduled':
            return [confirm, checkIn, cancel, commonHistory];
        case 'completed':
        case 'cancelled':
        case 'no-show':
            return [commonHistory];
        default:
            return [checkIn, cancel, commonHistory];
    }
};
