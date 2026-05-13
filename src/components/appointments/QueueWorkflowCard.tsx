import { useState } from 'react';
import { normalizeAppointmentStatus } from '../../utils/appointmentStatus';
import type { AppointmentStatus } from '../../utils/appointmentStatus';
import { canTransitionAppointmentStatus } from '../../utils/appointmentWorkflow';

type TransitionStatus = 'checked-in' | 'waiting' | 'in-progress' | 'no-show';

interface QueueWorkflowCardProps {
    appointmentId: string;
    patient: string;
    patientId?: string;
    visitTag?: 'First Visit' | 'Returning';
    time: string;
    type: string;
    status: string;
    waitMins: number;
    queueIndex?: number;
    isCalling?: boolean;
    onTransition: (appointmentId: string, status: TransitionStatus) => void;
    onOpenConsultation: (appointmentId: string) => void;
    onOpenLastRx?: (appointmentId: string) => void;
    onOpenPatientProfile?: (appointmentId: string) => void;
    onCallPatient?: (appointmentId: string) => void;
}

const statusTone: Record<AppointmentStatus, string> = {
    scheduled: 'bg-slate-100 text-slate-600',
    confirmed: 'bg-indigo-50 text-indigo-700',
    'checked-in': 'bg-cyan-50 text-cyan-700',
    waiting: 'bg-amber-50 text-amber-700',
    'in-progress': 'bg-primary/10 text-primary',
    completed: 'bg-emerald-50 text-emerald-700',
    cancelled: 'bg-red-50 text-red-700',
    'no-show': 'bg-rose-50 text-rose-700',
    rescheduled: 'bg-violet-50 text-violet-700',
};

export default function QueueWorkflowCard({
    appointmentId,
    patient,
    patientId,
    visitTag,
    time,
    type,
    status,
    waitMins,
    queueIndex,
    isCalling = false,
    onTransition,
    onOpenConsultation,
    onOpenLastRx,
    onOpenPatientProfile,
    onCallPatient,
}: QueueWorkflowCardProps) {
    const [showMenu, setShowMenu] = useState(false);
    const normalized = normalizeAppointmentStatus(status);
    const canCheckIn = normalized === 'scheduled' || normalized === 'confirmed' || normalized === 'rescheduled';
    const canMoveToWaiting = canTransitionAppointmentStatus(normalized, 'waiting');
    const canStartConsultation = canTransitionAppointmentStatus(normalized, 'in-progress');
    const canMarkNoShow = canTransitionAppointmentStatus(normalized, 'no-show');
    const showCallShortcut = ['scheduled', 'confirmed', 'checked-in', 'waiting', 'rescheduled'].includes(normalized);
    const showClipboardShortcut = Boolean(onOpenLastRx);
    const showPrimaryActionAsBusy = isCalling && showCallShortcut;

    const primaryAction = canStartConsultation
        ? {
            label: 'Start Consultation',
            icon: 'play_circle',
            run: () => {
                onTransition(appointmentId, 'in-progress');
                onOpenConsultation(appointmentId);
            }
        }
        : canMoveToWaiting
            ? { label: 'Move To Waiting', icon: 'hourglass_top', run: () => onTransition(appointmentId, 'waiting') }
            : canCheckIn
                ? { label: 'Check In', icon: 'how_to_reg', run: () => onTransition(appointmentId, 'checked-in') }
                : null;

    return (
        <div className={`group rounded-[30px] border border-slate-200 bg-white p-6 shadow-[0_12px_32px_rgba(15,23,42,0.06)] transition-all hover:-translate-y-0.5 hover:shadow-[0_18px_40px_rgba(15,23,42,0.08)] flex flex-col gap-5 ${isCalling ? 'ring-2 ring-primary/30' : ''}`}>
            <div className="flex items-start justify-between gap-4 min-w-0">
                <div className="flex items-center gap-4 min-w-0 flex-1">
                    <div className={`h-16 w-16 rounded-[18px] flex items-center justify-center text-[1.75rem] font-black shrink-0 ${
                        normalized === 'waiting' ? 'bg-amber-50 text-amber-700' :
                        normalized === 'checked-in' ? 'bg-cyan-50 text-cyan-700' :
                        normalized === 'in-progress' ? 'bg-emerald-50 text-emerald-700' :
                        'bg-slate-100 text-slate-800'
                    }`}>
                        #{queueIndex ?? 1}
                    </div>
                    <div className="min-w-0">
                        <p className="text-[1.85rem] leading-none font-black text-slate-900 truncate">{patient}</p>
                        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5 mt-2 min-w-0">
                            <span className="text-[0.8rem] font-black text-slate-700 uppercase tracking-[0.08em]">{time}</span>
                            <span className="h-1.5 w-1.5 rounded-full bg-slate-300"></span>
                            <span className="text-[0.8rem] font-bold text-slate-500 uppercase tracking-[0.08em] truncate leading-none">{type}</span>
                            <span className="h-1.5 w-1.5 rounded-full bg-slate-300"></span>
                            <span className="text-[0.8rem] font-bold text-slate-500 uppercase tracking-[0.08em] truncate leading-none">{patientId || 'UNASSIGNED'}</span>
                            <span className="h-1.5 w-1.5 rounded-full bg-slate-300"></span>
                            <span className="text-[0.8rem] font-bold text-slate-500 uppercase tracking-[0.08em] truncate leading-none">{visitTag || 'Returning'}</span>
                        </div>
                    </div>
                </div>
                <span className={`shrink-0 text-[0.7rem] px-3.5 py-2 rounded-full font-black uppercase tracking-[0.2em] ${statusTone[normalized]}`}>
                    {normalized.replace('-', ' ')}
                </span>
            </div>

            <div className="flex items-center gap-3 mt-auto">
                {primaryAction ? (
                    <button
                        onClick={primaryAction.run}
                        className={`flex-1 h-14 rounded-[18px] font-black text-sm uppercase tracking-[0.18em] flex items-center justify-center gap-2.5 transition-all ${
                            showPrimaryActionAsBusy ? 'bg-primary text-white' : 'bg-slate-900 text-white hover:bg-slate-800 active:scale-[0.99]'
                        }`}
                    >
                        {showPrimaryActionAsBusy ? (
                            <>
                                <span className="material-icons text-lg animate-spin">sync</span>
                                Calling...
                            </>
                        ) : (
                            <>
                                <span className="material-icons-outlined text-lg">{primaryAction.icon}</span>
                                {primaryAction.label}
                            </>
                        )}
                    </button>
                ) : (
                    <button
                        onClick={() => onOpenConsultation(appointmentId)}
                        className="flex-1 h-14 rounded-[18px] font-black text-sm uppercase tracking-[0.18em] flex items-center justify-center gap-2.5 transition-all bg-slate-100 text-slate-700 hover:bg-slate-200"
                    >
                        <span className="material-icons-outlined text-lg">open_in_new</span>
                        Open Portfolio
                    </button>
                )}
                <div className="flex gap-2.5">
                    {showCallShortcut && onCallPatient && (
                        <button onClick={() => onCallPatient(appointmentId)} className="h-14 w-14 rounded-[18px] border border-slate-200 bg-white hover:bg-primary/10 hover:text-primary flex items-center justify-center transition-colors" title="Call Patient">
                            <span className="material-icons-outlined">phone_forwarded</span>
                        </button>
                    )}
                    {showClipboardShortcut && onOpenLastRx && (
                        <button onClick={() => onOpenLastRx(appointmentId)} className="h-14 w-14 rounded-[18px] border border-slate-200 bg-white hover:bg-indigo-50 hover:text-indigo-700 flex items-center justify-center transition-colors" title="Last Rx">
                            <span className="material-icons-outlined">inventory_2</span>
                        </button>
                    )}
                    <div className="relative">
                        <button
                            onClick={() => setShowMenu((prev) => !prev)}
                            className="h-14 w-14 rounded-[18px] border border-slate-200 bg-white hover:bg-slate-50 hover:text-slate-700 flex items-center justify-center transition-colors"
                            title="More Options"
                        >
                            <span className="material-icons-outlined">more_horiz</span>
                        </button>
                        {showMenu && (
                            <div className="absolute right-0 top-[60px] z-20 min-w-[220px] rounded-[18px] border border-slate-200 bg-white shadow-xl py-1.5">
                                {canMarkNoShow && (
                                    <button
                                        onClick={() => {
                                            onTransition(appointmentId, 'no-show');
                                            setShowMenu(false);
                                        }}
                                        className="w-full px-4 py-2.5 text-left text-xs font-bold text-rose-700 hover:bg-rose-50 flex items-center gap-2"
                                    >
                                        <span className="material-icons-outlined text-base">person_off</span>
                                        No Show
                                    </button>
                                )}
                                {onOpenPatientProfile && (
                                    <button
                                        onClick={() => {
                                            onOpenPatientProfile(appointmentId);
                                            setShowMenu(false);
                                        }}
                                        className="w-full px-4 py-2.5 text-left text-xs font-bold text-slate-700 hover:bg-slate-50 flex items-center gap-2"
                                    >
                                        <span className="material-icons-outlined text-base">folder_open</span>
                                        Patient Portfolio
                                    </button>
                                )}
                            </div>
                        )}
                    </div>
                </div>
            </div>

            <div className="flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-slate-200 pt-4">
                <div className="flex items-center gap-1.5 min-w-0">
                    <span className="material-icons-outlined text-[14px] text-text-muted">hourglass_empty</span>
                    <span className="text-[0.8rem] font-black text-slate-500 uppercase tracking-[0.08em]">Waiting {waitMins}m</span>
                </div>
            </div>
        </div>
    );
}
