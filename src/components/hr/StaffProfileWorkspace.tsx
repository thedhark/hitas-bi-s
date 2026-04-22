import { useEffect, useMemo, useState } from 'react';
import { skipNextBackendStateSync, useDataStore, type StaffMember } from '../../context/dataStore';
import { FormInput, FormSelect } from '../ui/form';
import Pagination from '../ui/Pagination';
import { readFileAsDataUrl } from '../../utils/mediaFiles';
import { markAttendance as markAttendanceRequest, updateStaff as updateStaffRequest } from '../../utils/api';

export const currentStatusStyle: Record<string, { label: string; color: string; icon: string }> = {
    idle: { label: 'Idle', color: 'bg-slate-100 text-slate-700', icon: 'pause_circle' },
    available: { label: 'Available', color: 'bg-green-100 text-green-700', icon: 'check_circle' },
    'in-surgery': { label: 'In Surgery', color: 'bg-emerald-100 text-emerald-700', icon: 'healing' },
    'with-patient': { label: 'With Patient', color: 'bg-orange-100 text-orange-700', icon: 'person' },
    'on-break': { label: 'On Break', color: 'bg-yellow-100 text-yellow-700', icon: 'local_cafe' },
    emergency: { label: 'Emergency', color: 'bg-red-100 text-red-700', icon: 'emergency' },
    'in-meeting': { label: 'In Meeting', color: 'bg-purple-100 text-purple-700', icon: 'groups' },
    training: { label: 'Training', color: 'bg-lime-100 text-lime-700', icon: 'school' },
    'in-icu-round': { label: 'In ICU Round', color: 'bg-teal-100 text-teal-700', icon: 'monitor_heart' },
    'in-procedure': { label: 'In Procedure', color: 'bg-pink-100 text-pink-700', icon: 'medical_services' },
    'on-rounds': { label: 'On Rounds', color: 'bg-teal-100 text-teal-700', icon: 'playlist_add_check' },
};

const MS_PER_DAY = 24 * 60 * 60 * 1000;

const startOfDay = (value: string) => {
    const date = new Date(value);
    date.setHours(0, 0, 0, 0);
    return date;
};

const daysBetweenInclusive = (start: Date, end: Date) => {
    const startTime = start.getTime();
    const endTime = end.getTime();
    if (Number.isNaN(startTime) || Number.isNaN(endTime) || endTime < startTime) return 0;
    return Math.floor((endTime - startTime) / MS_PER_DAY) + 1;
};

export default function StaffProfileWorkspace({ staff }: { staff: StaffMember }) {
    const { state, dispatch } = useDataStore();
    const [showStatusMenu, setShowStatusMenu] = useState(false);
    const [isEditingProfile, setIsEditingProfile] = useState(false);
    const [profileDraft, setProfileDraft] = useState({
        phone: staff.phone || '',
        email: staff.email || '',
        location: staff.location || '',
        employmentType: staff.employmentType || 'Full-time',
        shift: staff.shift,
        shiftStart: staff.shiftStart || '09:00',
        shiftEnd: staff.shiftEnd || '17:00',
        staffNo: staff.staffNo || '',
        registrationNo: staff.registrationNo || '',
    });
    const [attendanceWindow, setAttendanceWindow] = useState<'30' | '90' | 'all'>('90');
    const [attendancePage, setAttendancePage] = useState(1);

    const attendanceLogs = useMemo(
        () => state.attendance.filter(row => row.staffId === staff.id).sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime()),
        [state.attendance, staff.id]
    );
    const leaveLogs = useMemo(
        () => state.leaveRequests.filter(row => row.staffId === staff.id).sort((a, b) => b.appliedOn.localeCompare(a.appliedOn)),
        [state.leaveRequests, staff.id]
    );
    const filteredAttendanceLogs = useMemo(() => {
        if (attendanceWindow === 'all') return attendanceLogs;
        const days = attendanceWindow === '30' ? 30 : 90;
        const threshold = new Date();
        threshold.setHours(0, 0, 0, 0);
        threshold.setDate(threshold.getDate() - (days - 1));
        return attendanceLogs.filter(log => {
            const logDate = startOfDay(log.date);
            return !Number.isNaN(logDate.getTime()) && logDate >= threshold;
        });
    }, [attendanceLogs, attendanceWindow]);

    const attendancePerPage = 10;
    const attendancePageCount = Math.max(1, Math.ceil(filteredAttendanceLogs.length / attendancePerPage));
    const safeAttendancePage = Math.min(attendancePage, attendancePageCount);
    const pagedAttendanceLogs = filteredAttendanceLogs.slice((safeAttendancePage - 1) * attendancePerPage, safeAttendancePage * attendancePerPage);
    const presentDays = filteredAttendanceLogs.filter(log => ['Present', 'Late', 'Overtime', 'Half Day'].includes(log.status)).length;
    const absentDays = filteredAttendanceLogs.filter(log => log.status === 'Absent').length;
    const lateDays = filteredAttendanceLogs.filter(log => log.status === 'Late').length;
    const attendanceRate = filteredAttendanceLogs.length ? Math.round((presentDays / filteredAttendanceLogs.length) * 100) : 0;

    useEffect(() => {
        if (attendancePage > attendancePageCount) {
            setAttendancePage(attendancePageCount);
        }
    }, [attendancePage, attendancePageCount]);

    const approvedLeaveDays = useMemo(() => {
        const approvedLeaves = leaveLogs.filter(log => log.status === 'Approved');
        if (attendanceWindow === 'all') {
            return approvedLeaves.reduce((total, leave) => {
                const from = startOfDay(leave.startDate);
                const to = startOfDay(leave.endDate);
                return total + daysBetweenInclusive(from, to);
            }, 0);
        }

        const days = attendanceWindow === '30' ? 30 : 90;
        const windowStart = new Date();
        windowStart.setHours(0, 0, 0, 0);
        windowStart.setDate(windowStart.getDate() - (days - 1));
        const windowEnd = new Date();
        windowEnd.setHours(0, 0, 0, 0);

        return approvedLeaves.reduce((total, leave) => {
            const leaveStart = startOfDay(leave.startDate);
            const leaveEnd = startOfDay(leave.endDate);
            const overlapStart = leaveStart > windowStart ? leaveStart : windowStart;
            const overlapEnd = leaveEnd < windowEnd ? leaveEnd : windowEnd;
            return total + daysBetweenInclusive(overlapStart, overlapEnd);
        }, 0);
    }, [leaveLogs, attendanceWindow]);

    const cStatus = staff.currentStatus || 'available';
    const cStyle = currentStatusStyle[cStatus] || currentStatusStyle.available;
    const reportingManager = state.staff.find(member => member.id === staff.reportingManagerId);

    const markAttendance = async (status: 'Present' | 'Absent') => {
        const now = new Date();
        const isoDate = now.toISOString().split('T')[0];
        const time = now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false });
        const existing = state.attendance.find(log => log.staffId === staff.id && log.date === isoDate);
        const payload = {
            staffId: staff.id,
            date: isoDate,
            checkIn: status === 'Absent' ? '-' : (existing?.checkIn || time),
            checkOut: status === 'Absent' ? '-' : (existing?.checkOut || '-'),
            status,
            hours: existing?.hours || '-'
        };
        skipNextBackendStateSync();
        dispatch({ type: 'MARK_ATTENDANCE', payload });
        try {
            const savedAttendance = await markAttendanceRequest(payload as unknown as Record<string, unknown>);
            dispatch({ type: 'MARK_ATTENDANCE', payload: savedAttendance });
        } catch {
            // keep profile responsive even if sync fails
        }
    };

    const setCurrentStatus = async (nextStatus: NonNullable<StaffMember['currentStatus']>) => {
        try {
            const savedStaff = await updateStaffRequest(staff.id, { ...staff, currentStatus: nextStatus } as unknown as Record<string, unknown>);
            skipNextBackendStateSync();
            dispatch({ type: 'UPDATE_STAFF', payload: savedStaff });
            setShowStatusMenu(false);
        } catch {
            setShowStatusMenu(false);
        }
    };

    const saveProfileDraft = async () => {
        try {
            const savedStaff = await updateStaffRequest(staff.id, {
                ...staff,
                phone: profileDraft.phone,
                email: profileDraft.email,
                location: profileDraft.location,
                employmentType: profileDraft.employmentType as StaffMember['employmentType'],
                shift: profileDraft.shift as StaffMember['shift'],
                shiftStart: profileDraft.shiftStart,
                shiftEnd: profileDraft.shiftEnd,
                staffNo: profileDraft.staffNo,
                registrationNo: profileDraft.registrationNo,
            } as unknown as Record<string, unknown>);
            skipNextBackendStateSync();
            dispatch({
                type: 'UPDATE_STAFF',
                payload: savedStaff,
            });
            setIsEditingProfile(false);
        } catch {
            setIsEditingProfile(false);
        }
    };

    const onSelectAvatarFile = async (file?: File) => {
        if (!file) return;
        const avatarDataUrl = await readFileAsDataUrl(file);
        try {
            const savedStaff = await updateStaffRequest(staff.id, { ...staff, avatar: avatarDataUrl } as unknown as Record<string, unknown>);
            skipNextBackendStateSync();
            dispatch({ type: 'UPDATE_STAFF', payload: savedStaff });
        } catch {
            // keep UI quiet if avatar sync fails
        }
    };

    return (
        <div className="space-y-6">
            <section className="rounded-xl border border-border-light bg-white p-5">
                <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-5">
                    <div className="flex items-start gap-4">
                        <div className="h-16 w-16 rounded-2xl bg-primary-light text-primary flex items-center justify-center text-xl font-black">
                            {staff.avatar ? (
                                <img src={staff.avatar} alt={staff.name} className="h-full w-full object-cover rounded-2xl" />
                            ) : (
                                staff.name.split(' ').map(part => part[0]).slice(0, 2).join('')
                            )}
                        </div>
                        <div>
                            <div className="flex items-center gap-2">
                                <h1 className="text-2xl font-black text-text-main">{staff.name}</h1>
                            </div>
                            {staff.preferredName && <p className="text-sm text-text-main mt-2">Preferred name: <span className="font-semibold">{staff.preferredName}</span></p>}
                            <p className="text-sm text-text-muted mt-1">{staff.role} • {staff.department} • {staff.id}</p>
                            <p className="text-xs text-text-muted mt-2">Attendance actions are managed from HR Attendance workspace.</p>
                            <label className="inline-flex items-center gap-1.5 mt-2 text-xs font-semibold text-primary cursor-pointer hover:underline">
                                <span className="material-icons-outlined text-sm">upload</span>
                                Update Photo
                                <input type="file" accept="image/*" className="hidden" onChange={e => void onSelectAvatarFile(e.target.files?.[0])} />
                            </label>
                        </div>
                    </div>

                    <div className="flex flex-col items-end gap-3">
                        <div className="flex items-center gap-2">
                            <button
                                onClick={() => void markAttendance('Present')}
                                className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-700 hover:bg-emerald-100"
                            >
                                Mark Present
                            </button>
                            <button
                                onClick={() => void markAttendance('Absent')}
                                className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-100"
                            >
                                Mark Absent
                            </button>
                        </div>
                        <div className="relative">
                            <button
                                onClick={() => setShowStatusMenu(prev => !prev)}
                                className={`flex items-center gap-2 rounded-lg border border-border-light px-3 py-2 text-sm font-semibold ${cStyle.color}`}
                            >
                                <span className="material-icons-outlined text-base">{cStyle.icon}</span>
                                {cStyle.label}
                                <span className="material-icons-outlined text-sm">expand_more</span>
                            </button>
                            {showStatusMenu && (
                                <div className="absolute right-0 mt-2 w-52 rounded-xl border border-border-light bg-white shadow-lg z-20 p-2 space-y-1">
                                    {Object.entries(currentStatusStyle).map(([key, style]) => (
                                        <button
                                            key={key}
                                            onClick={() => setCurrentStatus(key as NonNullable<StaffMember['currentStatus']>)}
                                            className={`w-full flex items-center gap-2 rounded-lg px-3 py-2 text-left text-sm ${
                                                cStatus === key ? style.color : 'text-text-main hover:bg-slate-50'
                                            }`}
                                        >
                                            <span className="material-icons-outlined text-sm">{style.icon}</span>
                                            {style.label}
                                        </button>
                                    ))}
                                </div>
                            )}
                        </div>
                    </div>
                </div>
            </section>

            <section className="rounded-xl border border-border-light bg-white p-5">
                <h2 className="text-sm font-black uppercase tracking-[0.14em] text-text-muted">Personal Record</h2>
                <div className="mt-3 grid grid-cols-1 gap-3 text-sm md:grid-cols-2 lg:grid-cols-3">
                    <div className="rounded-lg border border-border-light p-3"><p className="text-xs text-text-muted">Legal Name</p><p className="font-semibold text-text-main">{staff.name || '--'}</p></div>
                    <div className="rounded-lg border border-border-light p-3"><p className="text-xs text-text-muted">Preferred Name</p><p className="font-semibold text-text-main">{staff.preferredName || '--'}</p></div>
                    <div className="rounded-lg border border-border-light p-3"><p className="text-xs text-text-muted">Designation</p><p className="font-semibold text-text-main">{staff.designation || '--'}</p></div>
                    <div className="rounded-lg border border-border-light p-3"><p className="text-xs text-text-muted">Gender</p><p className="font-semibold text-text-main">{staff.gender || '--'}</p></div>
                    <div className="rounded-lg border border-border-light p-3"><p className="text-xs text-text-muted">Date of Birth</p><p className="font-semibold text-text-main">{staff.dateOfBirth || '--'}</p></div>
                    <div className="rounded-lg border border-border-light p-3"><p className="text-xs text-text-muted">Secondary Phone</p><p className="font-semibold text-text-main">{staff.secondaryPhone || '--'}</p></div>
                </div>
            </section>

            <section className="rounded-xl border border-border-light bg-white p-5">
                <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3">
                    <h2 className="text-sm font-black uppercase tracking-[0.14em] text-text-muted">Summary</h2>
                    <div className="inline-flex rounded-lg border border-border-light overflow-hidden text-xs font-semibold">
                        <button
                            onClick={() => { setAttendanceWindow('30'); setAttendancePage(1); }}
                            className={`px-3 py-1.5 ${attendanceWindow === '30' ? 'bg-primary-light text-primary' : 'bg-white text-text-muted'}`}
                        >
                            30D
                        </button>
                        <button
                            onClick={() => { setAttendanceWindow('90'); setAttendancePage(1); }}
                            className={`px-3 py-1.5 border-l border-border-light ${attendanceWindow === '90' ? 'bg-primary-light text-primary' : 'bg-white text-text-muted'}`}
                        >
                            90D
                        </button>
                        <button
                            onClick={() => { setAttendanceWindow('all'); setAttendancePage(1); }}
                            className={`px-3 py-1.5 border-l border-border-light ${attendanceWindow === 'all' ? 'bg-primary-light text-primary' : 'bg-white text-text-muted'}`}
                        >
                            All
                        </button>
                    </div>
                </div>
                <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mt-3">
                    {[
                        { label: 'Attendance Rate', value: `${attendanceRate}%` },
                        { label: 'Present Days', value: presentDays },
                        { label: 'Absent Days', value: absentDays },
                        { label: 'Late Days', value: lateDays },
                        { label: 'Approved Leave Days', value: approvedLeaveDays },
                        { label: 'Leave Requests', value: leaveLogs.length },
                        { label: 'Attendance Entries', value: filteredAttendanceLogs.length },
                    ].map(item => (
                        <div key={item.label} className="rounded-lg border border-border-light p-3">
                            <p className="text-[10px] uppercase tracking-[0.14em] font-black text-text-muted">{item.label}</p>
                            <p className="mt-1 text-xl font-black text-text-main">{item.value}</p>
                        </div>
                    ))}
                </div>
            </section>

            <section className="rounded-xl border border-border-light bg-white p-5">
                <div className="flex items-center justify-between">
                    <h2 className="text-sm font-black uppercase tracking-[0.14em] text-text-muted">Employment & Contact</h2>
                    {!isEditingProfile ? (
                        <button onClick={() => setIsEditingProfile(true)} className="text-xs font-semibold text-primary hover:underline">
                            Edit Profile Fields
                        </button>
                    ) : (
                        <div className="flex gap-2">
                            <button
                                onClick={() => {
                                    setIsEditingProfile(false);
                                    setProfileDraft({
                                        phone: staff.phone || '',
                                        email: staff.email || '',
                                        location: staff.location || '',
                                        employmentType: staff.employmentType || 'Full-time',
                                        shift: staff.shift,
                                        shiftStart: staff.shiftStart || '09:00',
                                        shiftEnd: staff.shiftEnd || '17:00',
                                        staffNo: staff.staffNo || '',
                                        registrationNo: staff.registrationNo || '',
                                    });
                                }}
                                className="text-xs font-semibold text-text-muted hover:underline"
                            >
                                Cancel
                            </button>
                            <button onClick={saveProfileDraft} className="text-xs font-semibold text-primary hover:underline">
                                Save
                            </button>
                        </div>
                    )}
                </div>

                {!isEditingProfile ? (
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3 mt-3 text-sm">
                        <div className="rounded-lg border border-border-light p-3"><p className="text-xs text-text-muted">Department</p><p className="font-semibold text-text-main">{staff.department}</p></div>
                        <div className="rounded-lg border border-border-light p-3"><p className="text-xs text-text-muted">Reporting Manager</p><p className="font-semibold text-text-main">{reportingManager?.name || staff.reportingManagerId || '--'}</p></div>
                        <div className="rounded-lg border border-border-light p-3"><p className="text-xs text-text-muted">Shift</p><p className="font-semibold text-text-main uppercase">{staff.shift} ({staff.shiftStart || '--'} - {staff.shiftEnd || '--'})</p></div>
                        <div className="rounded-lg border border-border-light p-3"><p className="text-xs text-text-muted">Join Date</p><p className="font-semibold text-text-main">{staff.joinDate || '--'}</p></div>
                        <div className="rounded-lg border border-border-light p-3"><p className="text-xs text-text-muted">Phone</p><p className="font-semibold text-text-main">{staff.phone || '--'}</p></div>
                        <div className="rounded-lg border border-border-light p-3"><p className="text-xs text-text-muted">Email</p><p className="font-semibold text-text-main">{staff.email || '--'}</p></div>
                        <div className="rounded-lg border border-border-light p-3"><p className="text-xs text-text-muted">Location</p><p className="font-semibold text-text-main">{staff.location || '--'}</p></div>
                        <div className="rounded-lg border border-border-light p-3"><p className="text-xs text-text-muted">Employment Type</p><p className="font-semibold text-text-main">{staff.employmentType || '--'}</p></div>
                        <div className="rounded-lg border border-border-light p-3"><p className="text-xs text-text-muted">Staff No</p><p className="font-semibold text-text-main">{staff.staffNo || '--'}</p></div>
                        <div className="rounded-lg border border-border-light p-3"><p className="text-xs text-text-muted">Registration No</p><p className="font-semibold text-text-main">{staff.registrationNo || '--'}</p></div>
                        <div className="rounded-lg border border-border-light p-3"><p className="text-xs text-text-muted">Probation Start</p><p className="font-semibold text-text-main">{staff.probationStartDate || '--'}</p></div>
                        <div className="rounded-lg border border-border-light p-3"><p className="text-xs text-text-muted">Probation End</p><p className="font-semibold text-text-main">{staff.probationEndDate || '--'}</p></div>
                    </div>
                ) : (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3 mt-3 text-sm">
                        <FormInput placeholder="Phone" value={profileDraft.phone} onChange={e => setProfileDraft(prev => ({ ...prev, phone: e.target.value }))} />
                        <FormInput placeholder="Email" value={profileDraft.email} onChange={e => setProfileDraft(prev => ({ ...prev, email: e.target.value }))} />
                        <FormInput placeholder="Location" value={profileDraft.location} onChange={e => setProfileDraft(prev => ({ ...prev, location: e.target.value }))} />
                        <FormSelect
                            className="rounded-lg"
                            value={profileDraft.employmentType}
                            onChange={e => setProfileDraft(prev => ({ ...prev, employmentType: e.target.value as NonNullable<StaffMember['employmentType']> }))}
                            options={[
                                { value: 'Full-time', label: 'Full-time' },
                                { value: 'Part-time', label: 'Part-time' },
                                { value: 'Contract', label: 'Contract' },
                                { value: 'Intern', label: 'Intern' }
                            ]}
                        />
                        <FormSelect
                            className="rounded-lg"
                            value={profileDraft.shift}
                            onChange={e => setProfileDraft(prev => ({ ...prev, shift: e.target.value as StaffMember['shift'] }))}
                            options={[
                                { value: 'morning', label: 'Morning' },
                                { value: 'afternoon', label: 'Afternoon' },
                                { value: 'night', label: 'Night' },
                                { value: 'off', label: 'Off' }
                            ]}
                        />
                        <div className="grid grid-cols-2 gap-2">
                            <FormInput type="time" value={profileDraft.shiftStart} onChange={e => setProfileDraft(prev => ({ ...prev, shiftStart: e.target.value }))} />
                            <FormInput type="time" value={profileDraft.shiftEnd} onChange={e => setProfileDraft(prev => ({ ...prev, shiftEnd: e.target.value }))} />
                        </div>
                        <FormInput placeholder="Staff Number" value={profileDraft.staffNo} onChange={e => setProfileDraft(prev => ({ ...prev, staffNo: e.target.value }))} />
                        <FormInput placeholder="Registration Number" value={profileDraft.registrationNo} onChange={e => setProfileDraft(prev => ({ ...prev, registrationNo: e.target.value }))} />
                    </div>
                )}
            </section>

            <section className="rounded-xl border border-border-light bg-white p-5">
                <h2 className="text-sm font-black uppercase tracking-[0.14em] text-text-muted">Emergency & Address</h2>
                <div className="mt-3 grid grid-cols-1 gap-3 text-sm md:grid-cols-2 lg:grid-cols-3">
                    <div className="rounded-lg border border-border-light p-3"><p className="text-xs text-text-muted">Emergency Contact Name</p><p className="font-semibold text-text-main">{staff.emergencyContactName || '--'}</p></div>
                    <div className="rounded-lg border border-border-light p-3"><p className="text-xs text-text-muted">Emergency Contact Relation</p><p className="font-semibold text-text-main">{staff.emergencyContactRelation || '--'}</p></div>
                    <div className="rounded-lg border border-border-light p-3"><p className="text-xs text-text-muted">Emergency Contact Phone</p><p className="font-semibold text-text-main">{staff.emergencyContactPhone || '--'}</p></div>
                    <div className="rounded-lg border border-border-light p-3 md:col-span-2"><p className="text-xs text-text-muted">Present Address</p><p className="font-semibold text-text-main whitespace-pre-wrap">{staff.presentAddress || '--'}</p></div>
                    <div className="rounded-lg border border-border-light p-3 md:col-span-2"><p className="text-xs text-text-muted">Permanent Address</p><p className="font-semibold text-text-main whitespace-pre-wrap">{staff.permanentAddress || '--'}</p></div>
                </div>
            </section>

            {staff.notes && (
                <section className="rounded-xl border border-border-light bg-white p-5">
                    <h2 className="text-sm font-black uppercase tracking-[0.14em] text-text-muted">Notes</h2>
                    <p className="mt-3 whitespace-pre-wrap text-sm font-medium text-text-main">{staff.notes}</p>
                </section>
            )}

            <section className="rounded-xl border border-border-light bg-white overflow-hidden flex flex-col table-card-patients-match">
                <div className="h-[64px] px-5 border-b border-border-light flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
                    <div>
                        <h2 className="text-sm font-black uppercase tracking-[0.14em] text-text-muted">Attendance Timeline</h2>
                        <p className="mt-1 text-xs font-semibold text-text-muted">{filteredAttendanceLogs.length} entries in selected window</p>
                    </div>
                </div>
                <div className="overflow-x-auto table-scroll-patients-match">
                    <table className="table-unified w-full min-w-[760px] text-sm text-left table-fixed">
                        <thead className="bg-slate-50 text-[11px] uppercase tracking-[0.14em] text-text-muted h-[48px]">
                            <tr>
                                <th className="px-5 py-3 text-left">Date</th>
                                <th className="px-5 py-3 text-left">Status</th>
                                <th className="px-5 py-3 text-right">Hours</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-border-light">
                            {pagedAttendanceLogs.map(log => (
                                <tr key={`${log.staffId}-${log.date}`} className="h-[64px] hover:bg-slate-50/60">
                                    <td className="px-5 py-3 text-text-main font-bold">{log.date}</td>
                                    <td className="px-5 py-3">
                                        <span className="inline-flex rounded-md bg-slate-100 px-2 py-1 text-xs font-bold text-slate-700">{log.status}</span>
                                    </td>
                                    <td className="px-5 py-3 text-right text-text-main font-black">{log.hours}</td>
                                </tr>
                            ))}
                            {filteredAttendanceLogs.length === 0 && (
                                <tr>
                                    <td colSpan={3} className="h-[420px] px-3 py-8 text-center text-text-muted align-middle">
                                        No attendance records in selected window.
                                    </td>
                                </tr>
                            )}
                            {pagedAttendanceLogs.length > 0 && pagedAttendanceLogs.length < attendancePerPage && (
                                Array.from({ length: attendancePerPage - pagedAttendanceLogs.length }).map((_, index) => (
                                    <tr key={`attendance-timeline-empty-${index}`} className="h-[64px] border-0 border-transparent pointer-events-none">
                                        <td colSpan={3}></td>
                                    </tr>
                                ))
                            )}
                        </tbody>
                    </table>
                </div>
                <div className="h-[64px] flex items-center shrink-0">
                    <Pagination page={safeAttendancePage} total={filteredAttendanceLogs.length} perPage={attendancePerPage} onChange={setAttendancePage} />
                </div>
            </section>

            <section className="rounded-xl border border-border-light bg-white p-5">
                <h2 className="text-sm font-black uppercase tracking-[0.14em] text-text-muted">Activity</h2>
                <div className="space-y-2 mt-3">
                    {attendanceLogs.slice(0, 4).map(log => (
                        <div key={`${log.staffId}-${log.date}`} className="rounded-lg border border-border-light px-3 py-2">
                            <p className="text-sm font-semibold text-text-main">{log.date}</p>
                            <p className="text-xs text-text-muted">{log.status} • {log.hours}</p>
                        </div>
                    ))}
                    {leaveLogs.slice(0, 2).map(log => (
                        <div key={log.id} className="rounded-lg border border-border-light px-3 py-2">
                            <p className="text-sm font-semibold text-text-main">Leave Request</p>
                            <p className="text-xs text-text-muted">{log.type} • {log.startDate} to {log.endDate} • {log.status}</p>
                        </div>
                    ))}
                    {attendanceLogs.length === 0 && leaveLogs.length === 0 && <p className="text-sm text-text-muted">No activity records available.</p>}
                </div>
            </section>
        </div>
    );
}
