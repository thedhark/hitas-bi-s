import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { skipNextBackendStateSync, useDataStore } from '../context/dataStore';
import { loginWithBackend, requestPasswordReset, resetPasswordWithBackend } from '../utils/api';
import { broadcastAuthSync } from '../utils/authSync';
import { ButtonBusyDots } from '../components/ui/Button';

const LoginPage: React.FC = () => {
    const { dispatch, isBootstrapping } = useDataStore();
    const navigate = useNavigate();

    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [forgotEmail, setForgotEmail] = useState('');
    const [resetOtp, setResetOtp] = useState('');
    const [newPassword, setNewPassword] = useState('');
    const [confirmPassword, setConfirmPassword] = useState('');
    const [error, setError] = useState('');
    const [message, setMessage] = useState('');
    const [showPassword, setShowPassword] = useState(false);
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [authMode, setAuthMode] = useState<'login' | 'request-reset' | 'reset-password'>('login');

    useEffect(() => {
        document.title = 'Hitas BI';
    }, []);

    const resetFeedback = () => {
        setError('');
        setMessage('');
    };

    const handleLogin = async (e: React.FormEvent) => {
        e.preventDefault();
        resetFeedback();

        if (isBootstrapping) {
            setError('Workspace is still loading. Please wait a moment and try again.');
            return;
        }

        const normalizedEmail = email.trim();
        const normalizedPassword = password.trim();

        if (!normalizedEmail || !normalizedPassword) {
            setError('Email and password are required.');
            return;
        }
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
            setError('Enter a valid email address.');
            return;
        }

        setIsSubmitting(true);
        await new Promise((resolve) => setTimeout(resolve, 350));
        try {
            const backendUser = await loginWithBackend(normalizedEmail, normalizedPassword);
            dispatch({ type: 'LOGIN_USER', payload: backendUser });
            skipNextBackendStateSync();
            broadcastAuthSync('login');
            navigate(backendUser?.role === 'App Super Admin' || backendUser?.isPlatformAdmin ? '/platform-admin' : '/', { replace: true });
        } catch (error) {
            setError(error instanceof Error ? error.message : 'Invalid email or password');
        } finally {
            setIsSubmitting(false);
        }
    };

    const handleForgotPasswordRequest = async (e: React.FormEvent) => {
        e.preventDefault();
        resetFeedback();

        const normalizedEmail = forgotEmail.trim().toLowerCase();
        if (!normalizedEmail) {
            setError('Email is required.');
            return;
        }
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
            setError('Enter a valid email address.');
            return;
        }

        setIsSubmitting(true);
        try {
            const payload = await requestPasswordReset(normalizedEmail);
            setResetOtp('');
            setNewPassword('');
            setConfirmPassword('');
            setAuthMode('reset-password');
            setMessage(payload.message || 'A password reset OTP has been sent to your email.');
        } catch (requestError) {
            setError(requestError instanceof Error ? requestError.message : 'Unable to request a password reset OTP.');
        } finally {
            setIsSubmitting(false);
        }
    };

    const handleResetPassword = async (e: React.FormEvent) => {
        e.preventDefault();
        resetFeedback();

        const normalizedPassword = newPassword.trim();
        const normalizedConfirmation = confirmPassword.trim();
        const normalizedOtp = resetOtp.trim();
        const normalizedEmail = forgotEmail.trim().toLowerCase();
        if (!normalizedEmail) {
            setError('Email is required.');
            return;
        }
        if (!normalizedOtp) {
            setError('OTP is required.');
            return;
        }
        if (!normalizedPassword) {
            setError('New password is required.');
            return;
        }
        if (normalizedPassword.length < 8) {
            setError('Password must be at least 8 characters long.');
            return;
        }
        if (normalizedPassword !== normalizedConfirmation) {
            setError('Passwords do not match.');
            return;
        }

        setIsSubmitting(true);
        try {
            const payload = await resetPasswordWithBackend(normalizedEmail, normalizedOtp, normalizedPassword);
            setMessage(payload.message || 'Your password has been reset. You can log in now.');
            setAuthMode('login');
            setResetOtp('');
            setNewPassword('');
            setConfirmPassword('');
            setPassword('');
            navigate('/login', { replace: true });
        } catch (requestError) {
            setError(requestError instanceof Error ? requestError.message : 'Unable to reset password.');
        } finally {
            setIsSubmitting(false);
        }
    };

    return (
        <div className="hitas-login-page relative min-h-screen w-full overflow-y-auto overflow-x-hidden bg-[#eef1f5] text-slate-800">
            <div className="hitas-login-background" aria-hidden="true">
                <div className="hitas-login-grid" />
            </div>

            <main className="relative z-10 mx-auto flex min-h-screen w-full max-w-[1050px] items-center justify-center gap-10 px-5 py-10 lg:gap-[60px]">
                <section className="flex flex-1 flex-col items-center text-center">
                    <h1 className="mb-7 max-w-[560px] text-[28px] font-normal leading-[1.3] tracking-normal text-slate-800 sm:text-[34px]">
                        See everyday insights through <br className="hidden sm:block" />
                        business intelligence.
                    </h1>

                    <div className="hitas-logo-wrapper" aria-hidden="true">
                        <div className="hitas-logo-scene">
                            <div className="hitas-logo-circle">
                                <div className="hitas-logo-bar hitas-logo-bar-left" />
                                <div className="hitas-logo-bar hitas-logo-bar-center" />
                                <div className="hitas-logo-bar hitas-logo-bar-right" />
                            </div>
                        </div>
                    </div>
                </section>

                <section className="flex w-full max-w-[380px] flex-col items-center">
                    <div className="hitas-auth-box w-full">
                        <h2 className="mb-8 text-[28px] font-medium tracking-normal text-slate-800">Hitas BI</h2>

                        {message && (
                            <div className="mb-4 flex w-full items-start gap-3 rounded-xl border border-sky-100 bg-sky-50/90 px-4 py-3 text-sky-700">
                                <span className="material-icons-outlined shrink-0 text-lg text-sky-500">info</span>
                                <span className="text-sm font-medium">{message}</span>
                            </div>
                        )}

                        {error && (
                            <div className="mb-4 flex w-full items-center gap-3 rounded-xl border border-red-100 bg-red-50/80 px-4 py-3 text-red-600">
                                <span className="material-icons-outlined shrink-0 text-lg text-red-500">error</span>
                                <span className="text-sm font-medium">{error}</span>
                            </div>
                        )}

                        {authMode === 'login' && (
                            <form onSubmit={handleLogin} className="flex w-full flex-col">
                                <div className="mb-3">
                                    <input
                                        type="email"
                                        value={email}
                                        onChange={(e) => { setEmail(e.target.value); if (error || message) resetFeedback(); }}
                                        placeholder="Work email"
                                        required
                                        className="hitas-login-input"
                                    />
                                </div>

                                <div className="relative mb-3">
                                    <input
                                        type={showPassword ? 'text' : 'password'}
                                        value={password}
                                        onChange={(e) => { setPassword(e.target.value); if (error || message) resetFeedback(); }}
                                        placeholder="Password"
                                        required
                                        className="hitas-login-input pr-12"
                                    />
                                    <button
                                        type="button"
                                        onClick={() => setShowPassword(!showPassword)}
                                        aria-label={showPassword ? 'Hide password' : 'Show password'}
                                        className="absolute right-3 top-1/2 grid h-8 w-8 -translate-y-1/2 place-items-center rounded-lg text-slate-400 transition-colors hover:text-sky-600"
                                    >
                                        <span className="material-icons-outlined text-xl leading-none">
                                            {showPassword ? 'visibility' : 'visibility_off'}
                                        </span>
                                    </button>
                                </div>

                                <button type="submit" className={`hitas-login-button inline-flex items-center justify-center gap-2 ${isSubmitting || isBootstrapping ? 'btn-busy' : ''}`} disabled={isSubmitting || isBootstrapping} aria-busy={isSubmitting || isBootstrapping || undefined}>
                                    {isBootstrapping ? 'Loading workspace' : isSubmitting ? 'Logging in' : 'Log in'}
                                    {(isSubmitting || isBootstrapping) && <ButtonBusyDots />}
                                </button>

                                <button
                                    type="button"
                                    className="mt-6 text-center text-[13px] font-semibold text-sky-600 transition-colors hover:text-sky-800"
                                    onClick={() => {
                                        resetFeedback();
                                        setForgotEmail(email.trim().toLowerCase());
                                        setAuthMode('request-reset');
                                    }}
                                >
                                    Forgot password?
                                </button>
                            </form>
                        )}

                        {authMode === 'request-reset' && (
                            <form onSubmit={handleForgotPasswordRequest} className="flex w-full flex-col">
                                <p className="mb-4 text-sm leading-6 text-slate-500">
                                    Super Admin accounts can receive a password reset OTP here. All other users should contact their admin for a password reset.
                                </p>

                                <div className="mb-3">
                                    <input
                                        type="email"
                                        value={forgotEmail}
                                        onChange={(e) => { setForgotEmail(e.target.value); if (error || message) resetFeedback(); }}
                                        placeholder="Super Admin email"
                                        required
                                        className="hitas-login-input"
                                    />
                                </div>

                                <button type="submit" className={`hitas-login-button inline-flex items-center justify-center gap-2 ${isSubmitting ? 'btn-busy' : ''}`} disabled={isSubmitting} aria-busy={isSubmitting || undefined}>
                                    {isSubmitting ? 'Sending OTP' : 'Send OTP'}
                                    {isSubmitting && <ButtonBusyDots />}
                                </button>

                                <button
                                    type="button"
                                    className="mt-6 text-center text-[13px] font-semibold text-slate-500 transition-colors hover:text-slate-700"
                                    onClick={() => {
                                        resetFeedback();
                                        setAuthMode('login');
                                    }}
                                >
                                    Back to login
                                </button>
                            </form>
                        )}

                        {authMode === 'reset-password' && (
                            <form onSubmit={handleResetPassword} className="flex w-full flex-col">
                                <p className="mb-4 text-sm leading-6 text-slate-500">
                                    Enter the OTP sent to <span className="font-semibold text-slate-700">{forgotEmail || 'your Super Admin account'}</span> and create a new password.
                                </p>

                                <div className="mb-3">
                                    <input
                                        type="text"
                                        inputMode="numeric"
                                        value={resetOtp}
                                        onChange={(e) => { setResetOtp(e.target.value.replace(/\D/g, '').slice(0, 6)); if (error || message) resetFeedback(); }}
                                        placeholder="6-digit OTP"
                                        required
                                        className="hitas-login-input"
                                    />
                                </div>

                                <div className="mb-3">
                                    <input
                                        type="password"
                                        value={newPassword}
                                        onChange={(e) => { setNewPassword(e.target.value); if (error || message) resetFeedback(); }}
                                        placeholder="New password"
                                        autoComplete="new-password"
                                        required
                                        className="hitas-login-input"
                                    />
                                </div>

                                <div className="mb-3">
                                    <input
                                        type="password"
                                        value={confirmPassword}
                                        onChange={(e) => { setConfirmPassword(e.target.value); if (error || message) resetFeedback(); }}
                                        placeholder="Confirm new password"
                                        autoComplete="new-password"
                                        required
                                        className="hitas-login-input"
                                    />
                                </div>

                                <button type="submit" className={`hitas-login-button inline-flex items-center justify-center gap-2 ${isSubmitting ? 'btn-busy' : ''}`} disabled={isSubmitting} aria-busy={isSubmitting || undefined}>
                                    {isSubmitting ? 'Updating password' : 'Reset password'}
                                    {isSubmitting && <ButtonBusyDots />}
                                </button>

                                <button
                                    type="button"
                                    className="mt-6 text-center text-[13px] font-semibold text-slate-500 transition-colors hover:text-slate-700"
                                    onClick={() => {
                                        resetFeedback();
                                        setResetOtp('');
                                        setNewPassword('');
                                        setConfirmPassword('');
                                        setAuthMode('request-reset');
                                    }}
                                >
                                    Resend OTP
                                </button>
                            </form>
                        )}

                    </div>

                    <div className="mt-7 text-[15px] font-medium text-slate-500">Hitas Core</div>
                </section>
            </main>
        </div>
    );
};

export default LoginPage;
