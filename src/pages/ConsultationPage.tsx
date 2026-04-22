import { useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { genId, useDataStore, skipNextBackendStateSync } from '../context/dataStore';
import EmptyState from '../components/ui/EmptyState';
import { useToast } from '../components/ui/Toast';
import { createConsultation, createUnbilledCharge, updateAppointment as updateAppointmentRequest } from '../utils/api';
import { computeTariffCashRate, resolveConsultationTariff } from '../utils/consultationTariffs';

export default function ConsultationPage() {
    const { state, dispatch } = useDataStore();
    const [searchParams] = useSearchParams();
    const navigate = useNavigate();
    const { addToast } = useToast();

    const appointmentId = searchParams.get('appointmentId') || '';
    const appointment = useMemo(
        () => state.appointments.find((a) => a.id === appointmentId),
        [appointmentId, state.appointments]
    );
    const existingConsultation = useMemo(
        () => state.consultations.find((c) => c.appointmentId === appointmentId),
        [appointmentId, state.consultations]
    );

    const [chiefComplaint, setChiefComplaint] = useState(existingConsultation?.chiefComplaint || '');
    const [subjective, setSubjective] = useState(existingConsultation?.soap.subjective || '');
    const [objective, setObjective] = useState(existingConsultation?.soap.objective || '');
    const [assessment, setAssessment] = useState(existingConsultation?.soap.assessment || '');
    const [plan, setPlan] = useState(existingConsultation?.soap.plan || '');
    const consultationTariff = useMemo(
        () => resolveConsultationTariff(state.tariffMaster || [], appointment, state.staff || []),
        [appointment, state.staff, state.tariffMaster]
    );
    const consultationFee = computeTariffCashRate(consultationTariff);

    if (!appointmentId || !appointment) {
        return (
            <div className="bg-surface-light rounded-xl border border-border-light p-8">
                <EmptyState
                    icon="event_busy"
                    title="Consultation not found"
                    description="This appointment link is missing or no longer exists."
                />
                <div className="mt-6 flex justify-center">
                    <button
                        onClick={() => navigate('/appointments')}
                        className="px-5 py-2.5 bg-primary text-white rounded-lg text-sm font-semibold hover:bg-primary-dark"
                    >
                        Back To Appointments
                    </button>
                </div>
            </div>
        );
    }

    const updateAppointmentThroughWorkflow = async (targetStatus: 'in-progress' | 'completed') => {
        const currentStatus = String(appointment.status || '').toLowerCase();
        const workflowStepsByStatus: Record<string, Array<'checked-in' | 'in-progress' | 'completed'>> = {
            scheduled: targetStatus === 'completed' ? ['checked-in', 'in-progress', 'completed'] : ['checked-in', 'in-progress'],
            confirmed: targetStatus === 'completed' ? ['checked-in', 'in-progress', 'completed'] : ['checked-in', 'in-progress'],
            'checked-in': targetStatus === 'completed' ? ['in-progress', 'completed'] : ['in-progress'],
            waiting: targetStatus === 'completed' ? ['in-progress', 'completed'] : ['in-progress'],
            'in-progress': targetStatus === 'completed' ? ['completed'] : [],
            rescheduled: targetStatus === 'completed' ? ['checked-in', 'in-progress', 'completed'] : ['checked-in', 'in-progress'],
        };
        const workflowSteps = workflowStepsByStatus[currentStatus] || [targetStatus];
        let savedAppointment = appointment;
        for (const nextStatus of workflowSteps) {
            savedAppointment = await updateAppointmentRequest(savedAppointment.id, {
                ...savedAppointment,
                status: nextStatus,
                statusUpdatedAt: new Date().toISOString(),
            });
        }
        skipNextBackendStateSync();
        dispatch({
            type: 'UPDATE_APPOINTMENT',
            payload: savedAppointment,
        });
        return savedAppointment;
    };

    const markInProgress = async () => {
        if (appointment.status === 'in-progress') {
            addToast('Consultation is already in progress.', 'info');
            return;
        }
        try {
            await updateAppointmentThroughWorkflow('in-progress');
        } catch (error) {
            addToast(error instanceof Error ? error.message : 'Unable to start consultation.', 'error');
            return;
        }
        addToast('Appointment moved to in-progress.', 'success');
    };

    const completeConsultation = async () => {
        const todayIso = new Date().toISOString().split('T')[0];
        const doctorId = appointment.doctorStaffId || state.currentUser?.id || 'UNKNOWN';

        try {
            const savedConsultation = await createConsultation({
                id: existingConsultation?.id || `CONS-${Date.now()}`,
                appointmentId: appointment.id,
                patientUhid: appointment.uhid,
                doctorId,
                journeyId: appointment.journeyId,
                date: todayIso,
                chiefComplaint: chiefComplaint.trim(),
                vitals: {
                    bp: '120/80',
                    pulse: '78',
                    temp: '98.4',
                    spo2: '98%',
                },
                soap: {
                    subjective: subjective.trim(),
                    objective: objective.trim(),
                    assessment: assessment.trim(),
                    plan: plan.trim(),
                },
                diagnosisCodes: [],
                prescriptions: [],
                labOrderIds: existingConsultation?.labOrderIds || [],
            });
            skipNextBackendStateSync();
            dispatch({
                type: 'ADD_CONSULTATION',
                payload: savedConsultation,
            });

            const savedCharge = await createUnbilledCharge({
                id: genId('CHG', state.hospitalConfig?.hospitalCode || 'SR'),
                patientId: appointment.patientId,
                patientUhid: appointment.uhid,
                doctorId,
                appointmentId: appointment.id,
                journeyId: appointment.journeyId,
                department: consultationTariff.department || 'OPD',
                date: todayIso,
                description: `${consultationTariff.name} - ${appointment.patient}`,
                amount: consultationFee,
                sourceType: 'consultation',
                sourceId: `CONSULTATION-FEE-${appointment.id}`,
                status: 'pending',
            });
            skipNextBackendStateSync();
            dispatch({
                type: 'ADD_UNBILLED_CHARGE',
                payload: savedCharge,
            });
        } catch (error) {
            addToast(error instanceof Error ? error.message : 'Unable to save consultation fee.', 'error');
            return;
        }

        try {
            await updateAppointmentThroughWorkflow('completed');
        } catch (error) {
            addToast(error instanceof Error ? error.message : 'Unable to complete appointment.', 'error');
            return;
        }

        addToast('Consultation saved and appointment marked completed.', 'success');
        navigate('/appointments');
    };

    return (
        <div className="space-y-4">
            <div className="bg-surface-light rounded-xl border border-border-light p-5">
                <div className="flex items-center justify-between gap-4 flex-wrap">
                    <div>
                        <h2 className="text-lg font-bold text-text-main">Consultation Workspace</h2>
                        <p className="text-sm text-text-muted mt-1">
                            {appointment.patient} ({appointment.uhid}) • {appointment.doctor} • {appointment.date} {appointment.time}
                        </p>
                        <p className="text-xs text-text-muted mt-1">
                            Fee linked from Tariff Master: {consultationTariff.name} - Rs. {consultationFee.toLocaleString('en-IN')}
                        </p>
                    </div>
                    <div className="flex gap-2">
                        <button
                            onClick={markInProgress}
                            className="px-4 py-2 rounded-lg border border-amber-200 bg-amber-50 text-amber-700 text-sm font-semibold hover:bg-amber-100"
                        >
                            Mark In Progress
                        </button>
                        <button
                            onClick={completeConsultation}
                            className="px-4 py-2 rounded-lg bg-primary text-white text-sm font-semibold hover:bg-primary-dark"
                        >
                            Complete Consultation
                        </button>
                    </div>
                </div>
            </div>

            <div className="bg-surface-light rounded-xl border border-border-light p-5 space-y-4">
                <div>
                    <label className="text-xs font-bold uppercase tracking-wider text-text-muted">Chief Complaint</label>
                    <textarea
                        rows={3}
                        value={chiefComplaint}
                        onChange={(e) => setChiefComplaint(e.target.value)}
                        className="mt-2 w-full rounded-lg border border-border-light px-3 py-2 text-sm"
                        placeholder="Primary complaint and context..."
                    />
                </div>
                <div>
                    <label className="text-xs font-bold uppercase tracking-wider text-text-muted">Subjective</label>
                    <textarea
                        rows={3}
                        value={subjective}
                        onChange={(e) => setSubjective(e.target.value)}
                        className="mt-2 w-full rounded-lg border border-border-light px-3 py-2 text-sm"
                        placeholder="Patient-reported details..."
                    />
                </div>
                <div>
                    <label className="text-xs font-bold uppercase tracking-wider text-text-muted">Objective</label>
                    <textarea
                        rows={3}
                        value={objective}
                        onChange={(e) => setObjective(e.target.value)}
                        className="mt-2 w-full rounded-lg border border-border-light px-3 py-2 text-sm"
                        placeholder="Exam findings and observations..."
                    />
                </div>
                <div>
                    <label className="text-xs font-bold uppercase tracking-wider text-text-muted">Assessment</label>
                    <textarea
                        rows={3}
                        value={assessment}
                        onChange={(e) => setAssessment(e.target.value)}
                        className="mt-2 w-full rounded-lg border border-border-light px-3 py-2 text-sm"
                        placeholder="Clinical assessment..."
                    />
                </div>
                <div>
                    <label className="text-xs font-bold uppercase tracking-wider text-text-muted">Plan</label>
                    <textarea
                        rows={3}
                        value={plan}
                        onChange={(e) => setPlan(e.target.value)}
                        className="mt-2 w-full rounded-lg border border-border-light px-3 py-2 text-sm"
                        placeholder="Treatment and follow-up plan..."
                    />
                </div>
            </div>
        </div>
    );
}
