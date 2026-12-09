'use client';

import { useTranslation, T } from '@/lib/translation';
import { useState } from 'react';
import { useLogin, useForgotPassword } from '@refinedev/core';
import { motion, AnimatePresence } from 'framer-motion';
import { ShieldCheck, Envelope as Mail, Lock, CircleNotch as Loader2, ArrowRight, ArrowLeft, CheckCircle as CheckCircle2 } from '@phosphor-icons/react';
import AuthBackdrop, { BrandSeal } from '@/components/auth/AuthBackdrop';

type View = 'login' | 'forgot' | 'forgot-sent';

export default function LoginPage() {
    const { t } = useTranslation();
    const [view, setView] = useState<View>('login');
    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [forgotEmail, setForgotEmail] = useState('');

    const { mutate: login, isPending: isLoading } = useLogin();
    const { mutate: forgotPassword, isPending: isSending } = useForgotPassword();

    const handleSubmit = (e: React.FormEvent) => {
        e.preventDefault();
        login({ email, password });
    };

    const handleForgot = (e: React.FormEvent) => {
        e.preventDefault();
        forgotPassword({ email: forgotEmail }, {
            onSuccess: () => setView('forgot-sent'),
        });
    };

    return (
        // Page hors de la coquille : elle porte ses propres jetons, en sombre comme sa photo de fond.
        <div data-panel="admin" data-theme="dark" className="min-h-screen flex items-center justify-center p-4 relative overflow-hidden">
            {/* L'arbre-réseau vu d'en haut : la vue d'ensemble, propre à l'administration. */}
            <AuthBackdrop
                tone="charcoal"
                image="/images/admin-login-bg.webp"
                imageAlt=""
                focus="center 45%"
            />

            <motion.div
                initial={{ opacity: 0, y: 16 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
                className="w-full max-w-md relative z-10"
            >
                {/* Logo / Header */}
                <div className="text-center mb-9">
                    <motion.div
                        initial={{ opacity: 0, scale: 0.85 }}
                        animate={{ opacity: 1, scale: 1 }}
                        transition={{ delay: 0.08, duration: 0.55, ease: [0.34, 1.4, 0.64, 1] }}
                        className="mb-5"
                    >
                        <BrandSeal inner="#0D1524" size={80}>
                            <ShieldCheck size={34} strokeWidth={1.6} className="text-panel-accent" />
                        </BrandSeal>
                    </motion.div>
                    <h1 className="font-display text-[32px] leading-none text-panel-heading tracking-tight"><T>Administration</T></h1>
                    <p className="text-panel-muted mt-2.5   text-xs font-semibold"><T>Accès réservé au système</T></p>
                </div>

                <AnimatePresence mode="wait">
                    {/* ═══════════ LOGIN VIEW ═══════════ */}
                    {view === 'login' && (
                        <motion.div
                            key="login"
                            initial={{ opacity: 0, x: -20 }}
                            animate={{ opacity: 1, x: 0 }}
                            exit={{ opacity: 0, x: 20 }}
                            className="bg-panel-surface  border border-[rgba(226,236,255,0.12)] rounded-xl p-8 shadow-[0_28px_70px_-30px_rgba(0,0,0,0.85)] relative overflow-hidden"
                        >
                            <span aria-hidden className="bg-panel-action absolute left-0 top-0 bottom-0 w-[3px]    " />
                            <form onSubmit={handleSubmit} className="space-y-6">
                                <div className="space-y-2">
                                    <label htmlFor="admin-email" className="block text-[14px] font-semibold text-panel-muted ml-1"><T>E-mail</T></label>
                                    <div className="relative group">
                                        <Mail className="absolute left-4 top-1/2 -translate-y-1/2 text-panel-muted group-focus-within:text-panel-accent transition-colors" size={18} />
                                        <input
                                            id="admin-email"
                                            type="email"
                                            required
                                            autoComplete="username"
                                            inputMode="email"
                                            autoCapitalize="none"
                                            autoCorrect="off"
                                            spellCheck={false}
                                            value={email}
                                            onChange={(e) => setEmail(e.target.value)}
                                            placeholder={t("admin@retourgagnant.bj")}
                                            className="w-full bg-panel-surface border border-[rgba(226,236,255,0.12)] rounded-xl py-4 pl-12 pr-4 text-panel-heading placeholder:text-panel-muted focus:outline-none focus:border-panel-accent focus:ring-2 focus:ring-panel-accent-soft transition-colors text-base md:text-sm"
                                        />
                                    </div>
                                </div>

                                <div className="space-y-2">
                                    <div className="flex justify-between items-center ml-1">
                                        <label htmlFor="admin-password" className="block text-[14px] font-semibold text-panel-muted"><T>Mot de passe</T></label>
                                        <button
                                            type="button"
                                            onClick={() => { setForgotEmail(email); setView('forgot'); }}
                                            className="inline-flex min-h-11 items-center text-[14px] text-panel-accent hover:text-panel-muted transition-colors font-semibold"
                                        >
                                            Oublié ?
                                        </button>
                                    </div>
                                    <div className="relative group">
                                        <Lock className="absolute left-4 top-1/2 -translate-y-1/2 text-panel-muted group-focus-within:text-panel-accent transition-colors" size={18} />
                                        <input
                                            id="admin-password"
                                            type="password"
                                            required
                                            autoComplete="current-password"
                                            value={password}
                                            onChange={(e) => setPassword(e.target.value)}
                                            placeholder="••••••••"
                                            className="w-full bg-panel-surface border border-[rgba(226,236,255,0.12)] rounded-xl py-4 pl-12 pr-4 text-panel-heading placeholder:text-panel-muted focus:outline-none focus:border-panel-accent focus:ring-2 focus:ring-panel-accent-soft transition-colors text-base md:text-sm"
                                        />
                                    </div>
                                </div>

                                <button
                                    type="submit"
                                    disabled={isLoading}
                                    className="w-full bg-panel-action hover:bg-panel-action-hover text-panel-on-action font-medium h-14 rounded-xl flex items-center justify-center gap-2    transition-colors disabled:opacity-50 disabled:cursor-not-allowed group"
                                >
                                    {isLoading ? (
                                        <Loader2 className="animate-spin" size={20} />
                                    ) : (
                                        <>
                                            <span className=""><T>S&apos;authentifier</T></span>
                                            <ArrowRight size={18} className=" transition-transform" />
                                        </>
                                    )}
                                </button>
                            </form>
                        </motion.div>
                    )}

                    {/* ═══════════ FORGOT PASSWORD VIEW ═══════════ */}
                    {view === 'forgot' && (
                        <motion.div
                            key="forgot"
                            initial={{ opacity: 0, x: 20 }}
                            animate={{ opacity: 1, x: 0 }}
                            exit={{ opacity: 0, x: -20 }}
                            className="bg-panel-surface  border border-[rgba(226,236,255,0.12)] rounded-xl p-8 shadow-[0_28px_70px_-30px_rgba(0,0,0,0.85)] relative overflow-hidden"
                        >
                            <span aria-hidden className="bg-panel-action absolute left-0 top-0 bottom-0 w-[3px]    " />
                            <button
                                type="button"
                                onClick={() => setView('login')}
                                className="flex items-center gap-2 text-panel-muted hover:text-panel-heading transition-colors text-xs font-medium   mb-6"
                            >
                                <ArrowLeft size={14} /> Retour
                            </button>

                            <h2 className="text-xl font-medium text-panel-heading mb-2"><T>Réinitialisation</T></h2>
                            <p className="text-panel-muted text-xs mb-6"><T>Entrez votre adresse email pour recevoir un lien de réinitialisation.</T></p>

                            <form onSubmit={handleForgot} className="space-y-6">
                                <div className="space-y-2">
                                    <label className="text-xs font-medium text-panel-muted   ml-1"><T>Email personnel</T></label>
                                    <div className="relative group">
                                        <Mail className="absolute left-4 top-1/2 -translate-y-1/2 text-panel-muted group-focus-within:text-panel-accent transition-colors" size={18} />
                                        <input
                                            type="email"
                                            required
                                            value={forgotEmail}
                                            onChange={(e) => setForgotEmail(e.target.value)}
                                            placeholder={t("admin@retourgagnant.bj")}
                                            className="w-full bg-panel-surface border border-[rgba(226,236,255,0.12)] rounded-xl py-4 pl-12 pr-4 text-panel-heading placeholder:text-panel-muted focus:outline-none focus:border-panel-accent focus:ring-2 focus:ring-panel-accent-soft transition-colors text-sm"
                                        />
                                    </div>
                                </div>

                                <button
                                    type="submit"
                                    disabled={isSending}
                                    className="w-full bg-panel-action text-panel-on-action font-medium h-14 rounded-xl flex items-center justify-center gap-2 hover:bg-panel-action-hover transition-colors transform  disabled:opacity-50 disabled:cursor-not-allowed"
                                >
                                    {isSending ? <Loader2 className="animate-spin" size={20} /> : <Mail size={18} />}
                                    ENVOYER LE LIEN
                                </button>
                            </form>
                        </motion.div>
                    )}

                    {/* ═══════════ CONFIRMATION VIEW ═══════════ */}
                    {view === 'forgot-sent' && (
                        <motion.div
                            key="sent"
                            initial={{ opacity: 0, scale: 0.95 }}
                            animate={{ opacity: 1, scale: 1 }}
                            className="bg-panel-surface  border border-panel-border-strong rounded-xl p-8 shadow-2xl text-center"
                        >
                            <div className="inline-flex items-center justify-center w-16 h-16 rounded-2xl bg-panel-accent-soft border border-panel-border-strong mb-6">
                                <CheckCircle2 size={32} className="text-panel-accent" />
                            </div>
                            <h2 className="text-xl font-medium text-panel-heading mb-2"><T>Lien envoyé !</T></h2>
                            <p className="text-panel-muted text-sm mb-6">
                                Un email de réinitialisation a été envoyé à <span className="text-panel-heading font-medium">{forgotEmail}</span>.
                                Vérifiez votre boîte de réception (et les spams).
                            </p>
                            <button
                                type="button"
                                onClick={() => setView('login')}
                                className="text-panel-accent hover:text-panel-accent text-xs font-medium   transition-colors"
                            >
                                ← Retour à la connexion
                            </button>
                        </motion.div>
                    )}
                </AnimatePresence>

                {/* Footer Link */}
                <p className="text-center mt-8 text-panel-muted text-xs">
                    &copy; {new Date().getFullYear()} Retour Gagnant Bénin. <br /> Accès strictement réservé au personnel autorisé.
                </p>
            </motion.div>
        </div>
    );
}
