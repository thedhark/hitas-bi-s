import { useState, useRef, useEffect, useMemo } from 'react';
import { useDataStore } from '../../context/dataStore';
import { useNavigate } from 'react-router-dom';
import { changeOwnPassword, logoutFromBackend } from '../../utils/api';
import Modal from '../ui/Modal';
import { FormField, FormInput } from '../ui/form';
import Button from '../ui/Button';
import { useToast } from '../ui/Toast';

interface HeaderProps {
    title: string;
    onMobileMenuToggle?: () => void;
    isSidebarCollapsed?: boolean;
    onSidebarToggle?: () => void;
}

export default function Header({ title, onMobileMenuToggle }: HeaderProps) {
    const [showProfile, setShowProfile] = useState(false);
    const [searchQuery, setSearchQuery] = useState('');
    const [showSearch, setShowSearch] = useState(false);
    const [showPasswordModal, setShowPasswordModal] = useState(false);
    const [isSavingPassword, setIsSavingPassword] = useState(false);
    const [passwordForm, setPasswordForm] = useState({
        currentPassword: '',
        newPassword: '',
        confirmPassword: ''
    });

    const profileRef = useRef<HTMLDivElement>(null);
    const searchRef = useRef<HTMLDivElement>(null);

    const { state, dispatch } = useDataStore();
    const navigate = useNavigate();
    const { addToast } = useToast();
    const currentUser = state.currentUser;

    const linkedStaff = useMemo(() => {
        if (!currentUser) return null;
        return state.staff.find(member =>
            member.id === currentUser.staffId ||
            member.id === currentUser.id ||
            member.name.trim().toLowerCase() === currentUser.name.trim().toLowerCase()
        ) || null;
    }, [currentUser, state.staff]);

    const profileAvatar = currentUser?.avatar || linkedStaff?.avatar || '';
    const profileInitials = (currentUser?.name || 'U')
        .split(' ')
        .filter(Boolean)
        .filter((_, index, parts) => index === 0 || index === parts.length - 1)
        .map(part => part[0])
        .join('')
        .slice(0, 2)
        .toUpperCase();

    useEffect(() => {
        const handler = (e: MouseEvent) => {
            const target = e.target as Node;
            if (profileRef.current && !profileRef.current.contains(target)) setShowProfile(false);
            if (searchRef.current && !searchRef.current.contains(target)) setShowSearch(false);
        };
        document.addEventListener('mousedown', handler);
        return () => document.removeEventListener('mousedown', handler);
    }, []);

    useEffect(() => {
        if (currentUser?.passwordSetRequired) {
            setShowPasswordModal(true);
        }
    }, [currentUser?.passwordSetRequired]);

    const handleLogout = async () => {
        try {
            await logoutFromBackend();
        } catch {
            // Keep local sign-out functional if backend is offline.
        }
        dispatch({ type: 'LOGOUT_USER' });
        navigate('/login', { replace: true });
    };

    const resetPasswordForm = () => {
        setPasswordForm({
            currentPassword: '',
            newPassword: '',
            confirmPassword: ''
        });
    };

    const handlePasswordChange = async () => {
        if (!currentUser) return;
        if (!passwordForm.currentPassword.trim()) {
            addToast('Current password is required.', 'error');
            return;
        }
        if (!passwordForm.newPassword.trim()) {
            addToast('New password is required.', 'error');
            return;
        }
        if (passwordForm.newPassword.trim() !== passwordForm.confirmPassword.trim()) {
            addToast('New password and confirmation do not match.', 'error');
            return;
        }

        setIsSavingPassword(true);
        try {
            const updatedUser = await changeOwnPassword(passwordForm.currentPassword, passwordForm.newPassword);
            dispatch({ type: 'LOGIN_USER', payload: updatedUser });
            addToast(currentUser.passwordSetRequired ? 'Password updated. Your account is ready to use.' : 'Password changed successfully.', 'success');
            setShowPasswordModal(false);
            resetPasswordForm();
        } catch (error) {
            addToast(error instanceof Error ? error.message : 'Unable to change password.', 'error');
        } finally {
            setIsSavingPassword(false);
        }
    };

    const searchItems = useMemo(() => [
        {
            type: 'Patient',
            icon: 'person',
            items: state.patients.map(p => ({
                id: `patient-${p.uhid}`,
                label: `${p.name} (${p.uhid})`,
                url: `/patients/${encodeURIComponent(p.uhid)}`
            }))
        },
        {
            type: 'Staff',
            icon: 'badge',
            items: state.staff.map(s => ({
                id: `staff-${s.id}`,
                label: `${s.name} - ${s.role}`,
                url: `/hr/${encodeURIComponent(s.id)}`
            }))
        },
        {
            type: 'Drug',
            icon: 'medication',
            items: state.drugs.map(d => ({
                id: `drug-${d.id}`,
                label: `${d.name} (${d.generic})`,
                url: `/pharmacy?tab=inventory&drugId=${encodeURIComponent(d.id)}`
            }))
        },
        {
            type: 'Appointment',
            icon: 'event',
            items: state.appointments.map(a => ({
                id: `appointment-${a.id}`,
                label: `Apt for ${a.patient} with ${a.doctor}`,
                url: `/consultation?appointmentId=${encodeURIComponent(a.id)}`
            }))
        }
    ], [state.patients, state.staff, state.drugs, state.appointments]);

    const filteredResults = useMemo(() => {
        if (!searchQuery.trim()) return [];
        const query = searchQuery.toLowerCase();
        return searchItems.map((cat: any) => ({
            ...cat,
            items: cat.items.filter((item: any) => item.label.toLowerCase().includes(query)),
        })).filter((cat: any) => cat.items.length > 0);
    }, [searchQuery, searchItems]);

    if (!currentUser) return null;

    return (
        <header
            className="flex items-center justify-between gap-2 md:gap-4 sticky z-40 bg-[var(--vanta-glass-bg)] border border-slate-200 transition-all mx-auto shadow-[var(--vanta-shadow-360)]"
            style={{
                height: 'var(--vanta-header-height, 76px)',
                width: 'calc(var(--vanta-header-width, 100%) - (var(--vanta-shell-gap, 10px) * 2))',
                marginTop: 'var(--vanta-shell-gap, 10px)',
                borderRadius: 'var(--vanta-header-radius, 20px)',
                paddingLeft: 'var(--vanta-header-px, 28px)',
                paddingRight: 'var(--vanta-header-px, 28px)',
                top: 'var(--vanta-shell-gap, 10px)'
            }}
        >
            <div className="flex items-center gap-3 md:gap-6 min-w-0">
                <button
                    onClick={onMobileMenuToggle}
                    className="ui-icon-button md:hidden w-10 h-10 flex items-center justify-center rounded-xl"
                >
                    <span className="material-icons-outlined">menu</span>
                </button>

                <div className="flex flex-col animate-in fade-in slide-in-from-left-4 duration-500">
                    <h1 className="text-lg md:text-xl font-black text-slate-900 tracking-tight leading-none group cursor-default truncate max-w-[44vw] md:max-w-none">
                        {title}
                    </h1>
                </div>
            </div>

            <div ref={searchRef} className="hidden md:block flex-1 px-3 lg:px-8 relative min-w-0" style={{ maxWidth: 'var(--vanta-header-search-max-width, 720px)' }}>
                <div className="relative group">
                    <div className="absolute inset-y-0 left-4 flex items-center pointer-events-none">
                        <span
                            className="material-icons-outlined text-slate-400 group-focus-within:text-[var(--color-primary)] transition-colors"
                            style={{ transform: 'scale(var(--vanta-icon-scale, 1.05))' }}
                        >
                            search
                        </span>
                    </div>
                    <input
                        type="text"
                        value={searchQuery}
                        onChange={(e) => { setSearchQuery(e.target.value); setShowSearch(true); }}
                        onFocus={() => setShowSearch(true)}
                        placeholder="Search system records (Ctrl+K)..."
                        className="w-full bg-slate-100 border border-slate-200 pl-12 pr-4 text-[15px] text-slate-900 placeholder:text-slate-400 focus:outline-none focus:bg-white focus:border-[var(--color-primary)] transition-all shadow-sm"
                        style={{ height: 'var(--vanta-search-height, 39px)', borderRadius: 'var(--vanta-search-radius, 18px)' }}
                    />
                </div>

                {showSearch && searchQuery.trim().length > 0 && (
                    <div
                        className="absolute top-full left-0 right-0 lg:left-8 lg:right-8 mt-4 bg-white border border-slate-200 shadow-[var(--vanta-shadow-premium)] overflow-hidden animate-in fade-in zoom-in-95 duration-200 z-50"
                        style={{ borderRadius: '24px' }}
                    >
                        <div className="p-2 max-h-[480px] overflow-y-auto hide-scrollbar">
                            {filteredResults.length > 0 ? (
                                filteredResults.map((cat: any) => (
                                    <div key={cat.type} className="mb-2 last:mb-0">
                                        <div className="px-5 py-2">
                                            <p className="text-[10px] font-bold text-slate-400 uppercase tracking-[0.2em]">{cat.type}s</p>
                                        </div>
                                        {cat.items.slice(0, 5).map((item: any) => (
                                            <button
                                                key={item.id}
                                                onClick={() => { setSearchQuery(''); setShowSearch(false); navigate(item.url); }}
                                                className="w-full text-left px-5 py-3 rounded-2xl text-[14px] font-semibold text-slate-700 hover:bg-[var(--color-primary)]/5 hover:text-[var(--color-primary)] flex items-center gap-3 transition-all"
                                            >
                                                <span className="material-icons-outlined text-slate-300 text-lg">{cat.icon}</span>
                                                <span className="flex-1 truncate">{item.label}</span>
                                            </button>
                                        ))}
                                    </div>
                                ))
                            ) : (
                                <div className="p-10 text-center">
                                    <p className="text-[12px] font-bold text-slate-400 uppercase tracking-widest">No Matches Found</p>
                                </div>
                            )}
                        </div>
                    </div>
                )}
            </div>

            <div className="flex items-center gap-2 md:gap-4 justify-end shrink-0">
                <div ref={profileRef} className="relative ml-2">
                    <button
                        onClick={(e) => { e.stopPropagation(); setShowProfile(prev => !prev); }}
                        className="flex items-center justify-center transition-transform hover:scale-105 active:scale-95 focus:outline-none"
                    >
                        <div className="relative flex-shrink-0">
                            {profileAvatar ? (
                                <img
                                    src={profileAvatar}
                                    className="rounded-full border border-slate-100 object-cover shadow-sm bg-white"
                                    style={{ width: 'var(--vanta-avatar-size, 44px)', height: 'var(--vanta-avatar-size, 44px)' }}
                                    alt={currentUser.name}
                                />
                            ) : (
                                <div
                                    className="rounded-full border border-slate-100 bg-primary-light text-primary shadow-sm flex items-center justify-center text-sm font-black"
                                    style={{ width: 'var(--vanta-avatar-size, 44px)', height: 'var(--vanta-avatar-size, 44px)' }}
                                >
                                    {profileInitials}
                                </div>
                            )}
                        </div>
                    </button>

                    {showProfile && (
                        <div
                            className="absolute right-0 top-full mt-4 w-[min(90vw,288px)] bg-white border border-slate-200 shadow-2xl overflow-hidden animate-in fade-in slide-in-from-top-4 duration-300 z-50"
                            style={{ borderRadius: '24px' }}
                        >
                            <div className="p-6 border-b border-slate-100 flex flex-col items-center text-center gap-3">
                                <div className="relative">
                                    {profileAvatar ? (
                                        <img
                                            src={profileAvatar}
                                            className="w-20 h-20 rounded-full border-4 border-slate-50 object-cover shadow-sm bg-white"
                                            alt={currentUser.name}
                                        />
                                    ) : (
                                        <div className="w-20 h-20 rounded-full border-4 border-slate-50 bg-primary-light text-primary shadow-sm flex items-center justify-center text-xl font-black">
                                            {profileInitials}
                                        </div>
                                    )}
                                </div>
                                <div>
                                    <h4 className="text-[17px] font-bold text-slate-900 tracking-tight leading-none mb-1">{currentUser.name}</h4>
                                    <p className="text-[12px] font-semibold text-slate-500 uppercase tracking-wider">{currentUser.role}</p>
                                    {currentUser.passwordSetRequired && (
                                        <p className="mt-2 inline-flex rounded-full bg-amber-100 px-2 py-1 text-[10px] font-black uppercase tracking-wide text-amber-700">
                                            Password reset required
                                        </p>
                                    )}
                                </div>
                            </div>

                            <div className="p-2 space-y-1">
                                <button
                                    onClick={() => {
                                        setShowProfile(false);
                                        setShowPasswordModal(true);
                                    }}
                                    className="w-full flex items-center gap-3 px-4 py-3 rounded-2xl text-[14px] font-bold text-slate-700 hover:bg-slate-50 transition-all group"
                                >
                                    <div className="ui-icon-shell ui-brand-icon-shell w-8 h-8 rounded-xl flex items-center justify-center transition-all">
                                        <span className="material-icons-outlined text-lg">password</span>
                                    </div>
                                    {currentUser.passwordSetRequired ? 'Set New Password' : 'Change Password'}
                                </button>
                                <button
                                    onClick={handleLogout}
                                    className="w-full flex items-center gap-3 px-4 py-3 rounded-2xl text-[14px] font-bold text-rose-600 hover:bg-rose-50 transition-all group"
                                >
                                    <div className="ui-icon-shell ui-brand-icon-shell w-8 h-8 rounded-xl flex items-center justify-center transition-all">
                                        <span className="material-icons-outlined text-lg">logout</span>
                                    </div>
                                    Log Out
                                </button>
                            </div>
                        </div>
                    )}
                </div>
            </div>

            <Modal
                open={showPasswordModal}
                onClose={() => {
                    if (isSavingPassword) return;
                    setShowPasswordModal(false);
                    resetPasswordForm();
                }}
                title={currentUser?.passwordSetRequired ? 'Set Your New Password' : 'Change Password'}
                size="sm"
                footer={(
                    <>
                        <Button variant="secondary" onClick={() => { setShowPasswordModal(false); resetPasswordForm(); }} disabled={isSavingPassword}>
                            Cancel
                        </Button>
                        <Button onClick={handlePasswordChange} disabled={isSavingPassword}>
                            {isSavingPassword ? 'Updating...' : 'Save Password'}
                        </Button>
                    </>
                )}
            >
                <div className="space-y-4">
                    <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm text-slate-600">
                        {currentUser?.passwordSetRequired
                            ? 'Your account is using a temporary password. Confirm it once, then set a new private password.'
                            : 'Use your current password to confirm your identity before saving a new one.'}
                    </div>
                    <FormField label="Current Password" required>
                        <FormInput
                            type="password"
                            value={passwordForm.currentPassword}
                            onChange={(event) => setPasswordForm((current) => ({ ...current, currentPassword: event.target.value }))}
                            autoComplete="current-password"
                            icon="lock"
                        />
                    </FormField>
                    <FormField label="New Password" required>
                        <FormInput
                            type="password"
                            value={passwordForm.newPassword}
                            onChange={(event) => setPasswordForm((current) => ({ ...current, newPassword: event.target.value }))}
                            autoComplete="new-password"
                            icon="vpn_key"
                        />
                    </FormField>
                    <FormField label="Confirm New Password" required>
                        <FormInput
                            type="password"
                            value={passwordForm.confirmPassword}
                            onChange={(event) => setPasswordForm((current) => ({ ...current, confirmPassword: event.target.value }))}
                            autoComplete="new-password"
                            icon="verified_user"
                        />
                    </FormField>
                </div>
            </Modal>
        </header>
    );
}
