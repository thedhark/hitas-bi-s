import type { AppointmentStatus } from './appointmentStatus';

export const TERMINAL_APPOINTMENT_STATUSES: AppointmentStatus[] = ['completed', 'cancelled', 'no-show'];

const APPOINTMENT_TRANSITIONS: Record<AppointmentStatus, AppointmentStatus[]> = {
    scheduled: ['confirmed', 'checked-in', 'rescheduled', 'cancelled', 'no-show'],
    confirmed: ['checked-in', 'waiting', 'rescheduled', 'cancelled', 'no-show'],
    'checked-in': ['waiting', 'in-progress', 'rescheduled', 'cancelled', 'no-show'],
    waiting: ['in-progress', 'cancelled', 'no-show'],
    'in-progress': ['completed'],
    completed: [],
    cancelled: [],
    'no-show': [],
    rescheduled: ['confirmed', 'checked-in', 'cancelled', 'no-show'],
};

export const isTerminalAppointmentStatus = (status: AppointmentStatus) => TERMINAL_APPOINTMENT_STATUSES.includes(status);

export const canTransitionAppointmentStatus = (from: AppointmentStatus, to: AppointmentStatus) => {
    if (from === to) return true;
    return APPOINTMENT_TRANSITIONS[from].includes(to);
};

export const isQueueEligibleStatus = (status: AppointmentStatus) =>
    ['scheduled', 'confirmed', 'checked-in', 'waiting', 'in-progress'].includes(status);

export const getQueuePriority = (status: AppointmentStatus) => {
    if (status === 'in-progress') return 0;
    if (status === 'waiting') return 1;
    if (status === 'checked-in') return 2;
    if (status === 'confirmed') return 3;
    if (status === 'scheduled') return 4;
    return 99;
};
