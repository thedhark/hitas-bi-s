import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useDataStore } from '../context/dataStore';
import { loginWithBackend } from '../utils/api';

const LoginPage: React.FC = () => {
    const { dispatch, isBootstrapping } = useDataStore();
    const navigate = useNavigate();

    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [error, setError] = useState('');
    const [showPassword, setShowPassword] = useState(false);
    const [isSubmitting, setIsSubmitting] = useState(false);


    const handleLogin = async (e: React.FormEvent) => {
        e.preventDefault();
        setError('');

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
            navigate(backendUser?.role === 'App Super Admin' || backendUser?.isPlatformAdmin ? '/platform-admin' : '/', { replace: true });
        } catch {
            setError('Invalid email or password');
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

                        {error && (
                            <div className="mb-4 flex w-full items-center gap-3 rounded-xl border border-red-100 bg-red-50/80 px-4 py-3 text-red-600">
                                <span className="material-icons-outlined shrink-0 text-lg text-red-500">error</span>
                                <span className="text-sm font-medium">{error}</span>
                            </div>
                        )}

                        <form onSubmit={handleLogin} className="flex w-full flex-col">
                            <div className="mb-3">
                                <input
                                    type="email"
                                    value={email}
                                    onChange={(e) => { setEmail(e.target.value); if (error) setError(''); }}
                                    placeholder="Work email"
                                    required
                                    className="hitas-login-input"
                                />
                            </div>

                            <div className="relative mb-3">
                                <input
                                    type={showPassword ? 'text' : 'password'}
                                    value={password}
                                    onChange={(e) => { setPassword(e.target.value); if (error) setError(''); }}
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

                            <button type="submit" className="hitas-login-button" disabled={isSubmitting || isBootstrapping}>
                                {isBootstrapping ? 'Loading workspace...' : isSubmitting ? 'Logging in...' : 'Log in'}
                            </button>

                            <button
                                type="button"
                                className="mt-6 text-center text-[13px] font-semibold text-sky-600 transition-colors hover:text-sky-800"
                                onClick={() => setError('If you forgot your password, ask your tenant admin or Super Admin to reset it for you.')}
                            >
                                Forgot password?
                            </button>
                        </form>

                    </div>

                    <div className="mt-7 text-[15px] font-medium text-slate-500">Hitas Core</div>
                </section>
            </main>
        </div>
    );
};

export default LoginPage;
