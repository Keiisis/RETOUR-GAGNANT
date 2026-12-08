'use client';

import { useTranslation, T } from '@/lib/translation';
import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { motion } from 'framer-motion';
import { ShieldCheck, Lock, CircleNotch as Loader2, CheckCircle as CheckCircle2, WarningCircle as AlertCircle, Eye, EyeSlash as EyeOff } from '@phosphor-icons/react';
import { supabase } from '@/lib/supabase';

export default function ResetPasswordPage() {
    const { t } = useTranslation();
    const router = useRouter();
    const [password, setPassword] = useState('');
    const [confirm, setConfirm] = useState('');
    const [showPwd, setShowPwd] = useState(false);
    const [loading, setLoading] = useState(false);
    const [status, setStatus] = useState<'idle' | 'success' | 'error'>('idle');
    const [errorMsg, setErrorMsg] = useState('');
    const [sessionReady, setSessionReady] = useState(false);

    useEffect(() => {
        // Supabase envoie le token dans le hash : #access_token=...&type=recovery
        // onAuthStateChange gère automatiquement la session depuis le hash
        const { data: { subscription } } = supabase.auth.onAuthStateChange((event) => {
            if (event === 'PASSWORD_RECOVERY') {
                setSessionReady(true);
            }
        });
        return () => subscription.unsubscribe();
    }, []);

    const handleReset = async (e: React.FormEvent) => {
        e.preventDefault();
        if (password !== confirm) {
            setErrorMsg('Les mots de passe ne correspondent pas.');
            setStatus('error');
            return;
        }
        if (password.length < 8) {
            setErrorMsg('Le mot de passe doit contenir au moins 8 caractères.');
            setStatus('error');
            return;
        }

        setLoading(true);
        setStatus('idle');

        const { error } = await supabase.auth.updateUser({ password });

        setLoading(false);

        if (error) {
            setErrorMsg(error.message);
            setStatus('error');
        } else {
            setStatus('success');
            setTimeout(() => router.push('/admin'), 3000);
        }
    };

    return (
        <div className="min-h-screen bg-panel-surface flex items-center justify-center p-4 relative overflow-hidden">
            <div className="absolute top-0 right-[-10%] w-[600px] h-[600px] bg-panel-badge rounded-full blur-[120px] pointer-events-none" />
            <div className="absolute bottom-[-10%] left-[-10%] w-[600px] h-[600px] bg-panel-accent-soft rounded-full blur-[120px] pointer-events-none" />

            <motion.div
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.6 }}
                className="w-full max-w-md relative z-10"
            >
                <div className="text-center mb-10">
                    <div className="inline-flex items-center justify-center w-20 h-20 rounded-2xl bg-panel-action p-0.5 mb-6 shadow-2xl">
                        <div className="w-full h-full bg-panel-surface rounded-[14px] flex items-center justify-center">
                            <ShieldCheck size={40} className="text-panel-on-action" />
                        </div>
                    </div>
                    <h1 className="text-3xl font-medium text-panel-heading font-heading"><T>Nouveau mot de passe</T></h1>
                    <p className="text-panel-muted mt-2   text-xs font-medium"><T>Réinitialisation sécurisée</T></p>
                </div>

                {status === 'success' ? (
                    <motion.div
                        initial={{ opacity: 0, scale: 0.95 }}
                        animate={{ opacity: 1, scale: 1 }}
                        className="bg-panel-surface  border border-panel-border-strong rounded-xl p-8 shadow-2xl text-center"
                    >
                        <div className="inline-flex items-center justify-center w-16 h-16 rounded-2xl bg-panel-accent-soft border border-panel-border-strong mb-6">
                            <CheckCircle2 size={32} className="text-panel-accent" />
                        </div>
                        <h2 className="text-xl font-medium text-panel-heading mb-2"><T>Mot de passe mis à jour !</T></h2>
                        <p className="text-panel-muted text-sm"><T>Redirection vers le dashboard dans quelques secondes...</T></p>
                    </motion.div>
                ) : (
                    <div className="bg-panel-surface  border border-panel-border rounded-xl p-8 shadow-2xl">
                        {!sessionReady && (
                            <div className="mb-6 p-4 rounded-xl bg-panel-surface border border-panel-border-strong text-panel-accent text-xs font-medium">
                                En attente de validation du lien... Si vous venez d&apos;arriver via email, patientez un instant.
                            </div>
                        )}

                        <form onSubmit={handleReset} className="space-y-6">
                            <div className="space-y-2">
                                <label className="text-xs font-medium text-panel-muted   ml-1"><T>Nouveau mot de passe</T></label>
                                <div className="relative group">
                                    <Lock className="absolute left-4 top-1/2 -translate-y-1/2 text-panel-muted group-focus-within:text-panel-accent transition-colors" size={18} />
                                    <input
                                        type={showPwd ? 'text' : 'password'}
                                        required
                                        minLength={8}
                                        value={password}
                                        onChange={(e) => setPassword(e.target.value)}
                                        placeholder={t("Minimum 8 caractères")}
                                        className="w-full bg-panel-surface border border-panel-border rounded-xl py-4 pl-12 pr-12 text-panel-heading placeholder:text-panel-faint focus:outline-none focus:border-panel-accent transition-colors text-sm"
                                    />
                                    <button
                                        type="button"
                                        onClick={() => setShowPwd((p) => !p)}
                                        aria-label={showPwd ? t('Masquer le mot de passe') : t('Afficher le mot de passe')}
                                        className="absolute right-4 top-1/2 -translate-y-1/2 text-panel-muted hover:text-panel-heading transition-colors"
                                    >
                                        {showPwd ? <EyeOff size={16} /> : <Eye size={16} />}
                                    </button>
                                </div>
                            </div>

                            <div className="space-y-2">
                                <label className="text-xs font-medium text-panel-muted   ml-1"><T>Confirmer le mot de passe</T></label>
                                <div className="relative group">
                                    <Lock className="absolute left-4 top-1/2 -translate-y-1/2 text-panel-muted group-focus-within:text-panel-accent transition-colors" size={18} />
                                    <input
                                        type={showPwd ? 'text' : 'password'}
                                        required
                                        value={confirm}
                                        onChange={(e) => setConfirm(e.target.value)}
                                        placeholder={t("Répétez le mot de passe")}
                                        className="w-full bg-panel-surface border border-panel-border rounded-xl py-4 pl-12 pr-4 text-panel-heading placeholder:text-panel-faint focus:outline-none focus:border-panel-accent transition-colors text-sm"
                                    />
                                </div>
                            </div>

                            {status === 'error' && (
                                <div className="flex items-center gap-3 p-4 rounded-xl bg-panel-surface border border-panel-border text-panel-retard text-xs">
                                    <AlertCircle size={16} className="shrink-0" />
                                    {errorMsg}
                                </div>
                            )}

                            <button
                                type="submit"
                                disabled={loading || !sessionReady}
                                className="w-full bg-panel-action text-panel-on-action font-medium h-14 rounded-xl flex items-center justify-center gap-2 hover:bg-panel-action-hover transition-colors transform  disabled:opacity-50 disabled:cursor-not-allowed"
                            >
                                {loading ? <Loader2 className="animate-spin" size={20} /> : <Lock size={18} />}
                                RÉINITIALISER
                            </button>
                        </form>
                    </div>
                )}

                <p className="text-center mt-8 text-panel-faint text-xs">
                    &copy; {new Date().getFullYear()} Retour Gagnant Bénin.
                </p>
            </motion.div>
        </div>
    );
}
