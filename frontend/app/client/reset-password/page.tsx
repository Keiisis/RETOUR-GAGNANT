'use client'

import { useState, useEffect } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { supabase } from '@/lib/supabase'
import Link from 'next/link'
import { Envelope as Mail, Lock, CircleNotch as Loader2, ArrowRight, Eye, EyeSlash as EyeOff, WarningCircle as AlertCircle, CheckCircle as CheckCircle2, Key as KeyRound } from '@phosphor-icons/react';

export default function ResetPasswordPage() {
    const [step, setStep] = useState<'request' | 'reset' | 'done'>('request')
    const [email, setEmail] = useState('')
    const [password, setPassword] = useState('')
    const [confirm, setConfirm] = useState('')
    const [showPassword, setShowPassword] = useState(false)
    const [isLoading, setIsLoading] = useState(false)
    const [error, setError] = useState('')
    const [emailSent, setEmailSent] = useState(false)

    useEffect(() => {
        // Detect PASSWORD_RECOVERY event (user clicked link in email)
        const { data: { subscription } } = supabase.auth.onAuthStateChange((event) => {
            if (event === 'PASSWORD_RECOVERY') {
                setStep('reset')
            }
        })
        return () => subscription.unsubscribe()
    }, [])

    const handleRequestReset = async (e: React.FormEvent) => {
        e.preventDefault()
        setError('')
        setIsLoading(true)
        try {
            const origin = window.location.origin
            const { error } = await supabase.auth.resetPasswordForEmail(
                email.trim().toLowerCase(),
                { redirectTo: `${origin}/client/reset-password` }
            )
            if (error) throw new Error(error.message)
            setEmailSent(true)
        } catch (err) {
            setError(err instanceof Error ? err.message : 'Erreur lors de l\'envoi.')
        } finally {
            setIsLoading(false)
        }
    }

    const handleResetPassword = async (e: React.FormEvent) => {
        e.preventDefault()
        setError('')
        if (password !== confirm) {
            setError('Les mots de passe ne correspondent pas.')
            return
        }
        if (password.length < 8) {
            setError('Le mot de passe doit contenir au moins 8 caractères.')
            return
        }
        setIsLoading(true)
        try {
            const { error } = await supabase.auth.updateUser({ password })
            if (error) throw new Error(error.message)
            setStep('done')
            setTimeout(() => { window.location.href = '/client/login' }, 2500)
        } catch (err) {
            setError(err instanceof Error ? err.message : 'Erreur lors de la réinitialisation.')
        } finally {
            setIsLoading(false)
        }
    }

    return (
        <div className="min-h-screen bg-nexus-deep flex items-center justify-center p-4 relative overflow-hidden">
            <div className="absolute inset-0 pointer-events-none">
                <div className="absolute top-[-15%] right-[-10%] w-[600px] h-[600px] rounded-full opacity-50 bg-[radial-gradient(circle,rgba(59,130,246,0.12)_0%,transparent_70%)]" />
                <div className="absolute bottom-[-15%] left-[-10%] w-[500px] h-[500px] rounded-full opacity-40 bg-[radial-gradient(circle,rgba(99,102,241,0.1)_0%,transparent_70%)]" />
            </div>

            <motion.div
                initial={{ opacity: 0, y: 32, scale: 0.96 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                transition={{ duration: 0.7, ease: [0.16, 1, 0.3, 1] }}
                className="w-full max-w-[420px] relative z-10"
            >
                <div className="text-center mb-7">
                    <motion.div initial={{ scale: 0.6, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ delay: 0.2, type: 'spring', stiffness: 200 }}
                        className="inline-flex items-center justify-center w-[68px] h-[68px] rounded-2xl bg-panel-action p-[2px] mb-4 ">
                        <div className="w-full h-full bg-nexus-deep rounded-[14px] flex items-center justify-center">
                            <KeyRound size={28} className="text-[var(--panel-accent)]" />
                        </div>
                    </motion.div>
                    <h1 className="text-2xl font-medium text-panel-heading">Mot de passe <span className="text-[var(--panel-accent)]">Oublié</span></h1>
                    <p className="text-panel-muted mt-1.5   text-xs font-medium">Retour Gagnant Bénin · espace client</p>
                </div>

                <AnimatePresence mode="wait">
                    {step === 'done' ? (
                        <motion.div key="done" initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }}
                            className="bg-panel-surface border border-panel-border rounded-xl p-8 text-center shadow-[0_20px_60px_rgba(0,0,0,0.4)]">
                            <div className="w-16 h-16 rounded-full bg-[var(--panel-accent-soft)] border border-[var(--panel-accent)]/30 flex items-center justify-center mx-auto mb-4">
                                <CheckCircle2 size={32} className="text-[var(--panel-accent)]" />
                            </div>
                            <h2 className="text-xl font-medium text-panel-heading mb-2">Mot de passe mis à jour !</h2>
                            <p className="text-panel-muted text-sm mb-4">Vous allez être redirigé vers la connexion...</p>
                            <Loader2 className="animate-spin text-[var(--panel-accent)] mx-auto" size={20} />
                        </motion.div>

                    ) : step === 'reset' ? (
                        <motion.div key="reset" initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }}
                            className="bg-panel-surface border border-panel-border rounded-xl p-7 shadow-[0_20px_60px_rgba(0,0,0,0.4)]">
                            <p className="text-sm text-panel-muted mb-5">Choisissez votre nouveau mot de passe.</p>
                            <AnimatePresence>
                                {error && (
                                    <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} className="mb-4 overflow-hidden">
                                        <div className="flex items-start gap-2.5 p-3 rounded-xl bg-panel-surface border border-panel-border">
                                            <AlertCircle size={15} className="text-panel-retard flex-shrink-0 mt-0.5" />
                                            <p className="text-panel-retard text-[12px]">{error}</p>
                                        </div>
                                    </motion.div>
                                )}
                            </AnimatePresence>
                            <form onSubmit={handleResetPassword} className="space-y-4">
                                <div className="space-y-1.5">
                                    <label className="text-xs font-medium text-panel-muted  ">Nouveau mot de passe</label>
                                    <div className="relative">
                                        <Lock className="absolute left-3.5 top-1/2 -translate-y-1/2 text-panel-faint" size={15} />
                                        <input aria-label="Min. 8 caractères" type={showPassword ? 'text' : 'password'} required minLength={8} value={password} onChange={e => setPassword(e.target.value)}
                                            placeholder="Min. 8 caractères"
                                            className="w-full bg-panel-surface border border-panel-border focus:border-[var(--panel-accent)]/50 rounded-xl py-3 pl-11 pr-10 text-panel-heading placeholder:text-panel-faint focus:outline-none text-[13px] transition-colors" />
                                        <button type="button" onClick={() => setShowPassword(!showPassword)} className="absolute right-3 top-1/2 -translate-y-1/2 text-panel-faint hover:text-[var(--panel-accent)] transition-colors" tabIndex={-1}>
                                            {showPassword ? <EyeOff size={14} /> : <Eye size={14} />}
                                        </button>
                                    </div>
                                </div>
                                <div className="space-y-1.5">
                                    <label className="text-xs font-medium text-panel-muted  ">Confirmer</label>
                                    <input aria-label="Confirmer" type={showPassword ? 'text' : 'password'} required value={confirm} onChange={e => setConfirm(e.target.value)}
                                        placeholder="Répéter le mot de passe"
                                        className="w-full bg-panel-surface border border-panel-border focus:border-[var(--panel-accent)]/50 rounded-xl py-3 px-4 text-panel-heading placeholder:text-panel-faint focus:outline-none text-[13px] transition-colors" />
                                </div>
                                <motion.button type="submit" disabled={isLoading} whileHover={{ scale: 1.01 }} whileTap={{ scale: 0.98 }}
                                    className="w-full bg-panel-action text-panel-on-action font-medium h-12 rounded-xl flex items-center justify-center gap-2 disabled:opacity-50 group relative overflow-hidden  mt-2">
                                    <div className="absolute inset-0     -translate-x-full group-hover:translate-x-full transition-transform duration-700" />
                                    {isLoading ? <Loader2 className="animate-spin" size={18} /> : (
                                        <>
                                            <span className=" text-[12px]">Réinitialiser</span>
                                            <ArrowRight size={15} className=" transition-transform" />
                                        </>
                                    )}
                                </motion.button>
                            </form>
                        </motion.div>

                    ) : emailSent ? (
                        <motion.div key="sent" initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }}
                            className="bg-panel-surface border border-panel-border rounded-xl p-8 text-center shadow-[0_20px_60px_rgba(0,0,0,0.4)]">
                            <div className="w-16 h-16 rounded-full bg-[var(--panel-accent-soft)] border border-[var(--panel-accent)]/30 flex items-center justify-center mx-auto mb-4">
                                <Mail size={28} className="text-[var(--panel-accent)]" />
                            </div>
                            <h2 className="text-xl font-medium text-panel-heading mb-2">Email envoyé !</h2>
                            <p className="text-panel-muted text-sm mb-2">Vérifiez votre boîte mail.</p>
                            <p className="text-panel-muted text-xs mb-5">Cliquez sur le lien dans l’email pour définir votre nouveau mot de passe. Vérifiez aussi vos spams.</p>
                            <Link href="/client/login" className="inline-flex items-center gap-1.5 text-[var(--panel-accent)] text-sm font-medium hover:text-[var(--panel-accent)] transition-colors">
                                <ArrowRight size={14} /> Retour à la connexion
                            </Link>
                        </motion.div>

                    ) : (
                        <motion.div key="request" initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }}
                            className="bg-panel-surface border border-panel-border rounded-xl p-7 shadow-[0_20px_60px_rgba(0,0,0,0.4)]">
                            <p className="text-sm text-panel-muted mb-5">Saisissez votre adresse email pour recevoir un lien de réinitialisation.</p>
                            <AnimatePresence>
                                {error && (
                                    <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} className="mb-4 overflow-hidden">
                                        <div className="flex items-start gap-2.5 p-3 rounded-xl bg-panel-surface border border-panel-border">
                                            <AlertCircle size={15} className="text-panel-retard flex-shrink-0 mt-0.5" />
                                            <p className="text-panel-retard text-[12px]">{error}</p>
                                        </div>
                                    </motion.div>
                                )}
                            </AnimatePresence>
                            <form onSubmit={handleRequestReset} className="space-y-4">
                                <div className="space-y-1.5">
                                    <label className="text-xs font-medium text-panel-muted  ">Email</label>
                                    <div className="relative">
                                        <Mail className="absolute left-3.5 top-1/2 -translate-y-1/2 text-panel-faint" size={15} />
                                        <input aria-label="votre@email.com" type="email" required value={email} onChange={e => setEmail(e.target.value)}
                                            placeholder="votre@email.com" autoComplete="email"
                                            className="w-full bg-panel-surface border border-panel-border focus:border-[var(--panel-accent)]/50 rounded-xl py-3 pl-11 pr-4 text-panel-heading placeholder:text-panel-faint focus:outline-none text-[13px] transition-colors" />
                                    </div>
                                </div>
                                <motion.button type="submit" disabled={isLoading} whileHover={{ scale: 1.01 }} whileTap={{ scale: 0.98 }}
                                    className="w-full bg-panel-action text-panel-on-action font-medium h-12 rounded-xl flex items-center justify-center gap-2 disabled:opacity-50 group relative overflow-hidden  mt-2">
                                    <div className="absolute inset-0     -translate-x-full group-hover:translate-x-full transition-transform duration-700" />
                                    {isLoading ? <Loader2 className="animate-spin" size={18} /> : (
                                        <>
                                            <span className=" text-[12px]">Envoyer le lien</span>
                                            <ArrowRight size={15} className=" transition-transform" />
                                        </>
                                    )}
                                </motion.button>
                            </form>
                            <div className="mt-5 pt-5 border-t border-panel-border text-center">
                                <Link href="/client/login" className="inline-flex min-h-11 items-center text-[14px] text-panel-muted hover:text-[var(--panel-accent)] transition-colors">
                                    ← Retour à la connexion
                                </Link>
                            </div>
                        </motion.div>
                    )}
                </AnimatePresence>

                <p className="text-center mt-5 text-panel-faint text-xs">
                    © {new Date().getFullYear()} Retour Gagnant Bénin · Espace Client Sécurisé
                </p>
            </motion.div>
        </div>
    )
}
