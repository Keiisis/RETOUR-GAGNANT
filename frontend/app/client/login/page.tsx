'use client'

import { useState, useEffect } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { supabase } from '@/lib/supabase'
import Link from 'next/link'
import { Envelope as Mail, Lock, CircleNotch as Loader2, ArrowRight, Eye, EyeSlash as EyeOff, WarningCircle as AlertCircle, CheckCircle as CheckCircle2, User, ArrowClockwise as RefreshCw } from '@phosphor-icons/react';
import AuthBackdrop, { BrandSeal } from '@/components/auth/AuthBackdrop'

export default function ClientLoginPage() {
    const [email, setEmail] = useState('')
    const [password, setPassword] = useState('')
    const [showPassword, setShowPassword] = useState(false)
    const [isLoading, setIsLoading] = useState(false)
    const [error, setError] = useState<'invalid_credentials' | 'email_not_confirmed' | 'generic' | null>(null)
    const [success, setSuccess] = useState(false)
    const [resendStatus, setResendStatus] = useState<'idle' | 'loading' | 'sent' | 'error'>('idle')

    useEffect(() => {
        if (typeof window !== 'undefined') {
            const params = new URLSearchParams(window.location.search)
            if (params.get('error') === 'no-profile') {
                setError('generic')
            }
            if (params.get('error') === 'confirmation_failed') {
                setError('email_not_confirmed')
            }
            const emailParam = params.get('email')
            if (emailParam) setEmail(decodeURIComponent(emailParam))
        }
    }, [])

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault()
        setIsLoading(true)
        setError(null)
        setResendStatus('idle')

        try {
            const { error: authError } = await supabase.auth.signInWithPassword({
                email: email.trim().toLowerCase(),
                password,
            })

            if (authError) {
                const msg = authError.message.toLowerCase()
                if (msg.includes('email not confirmed') || msg.includes('not confirmed')) {
                    setError('email_not_confirmed')
                } else if (msg.includes('invalid') || msg.includes('credentials') || msg.includes('password')) {
                    setError('invalid_credentials')
                } else {
                    setError('generic')
                }
                return
            }

            await supabase.auth.getSession()
            setSuccess(true)

            const from = new URLSearchParams(window.location.search).get('from')
            // Sécurité : ne rediriger que vers des routes internes /client/* (Open Redirect fix)
            const safeFrom = (from && /^\/(client|portail)\//.test(from)) ? from : '/client/dashboard'
            setTimeout(() => {
                window.location.href = safeFrom
            }, 900)
        } catch {
            setError('generic')
        } finally {
            if (!success) setIsLoading(false)
        }
    }

    const handleResendConfirmation = async () => {
        if (!email.trim()) {
            setError('invalid_credentials')
            return
        }
        setResendStatus('loading')
        try {
            const res = await fetch('/api/client/resend-confirmation', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ email: email.trim().toLowerCase() }),
            })
            if (!res.ok) throw new Error()
            setResendStatus('sent')
        } catch {
            setResendStatus('error')
        }
    }

    return (
        // Fond photo clair : jetons clairs, quel que soit le thème choisi dans l'espace client.
        <div data-panel="client" data-theme="light" className="min-h-screen flex items-center justify-center p-4 relative overflow-hidden">
            {/* La Porte du Retour : ce que vient accomplir la personne qui se connecte. */}
            <AuthBackdrop
                tone="parchment"
                image="/images/client-login-bg.webp"
                imageAlt=""
                focus="center 55%"
            />

            <motion.div
                initial={{ opacity: 0, y: 16 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
                className="w-full max-w-[420px] relative z-10"
            >
                {/* Sceau de marque + intitulé */}
                <div className="text-center mb-8">
                    <motion.div
                        initial={{ opacity: 0, scale: 0.85 }}
                        animate={{ opacity: 1, scale: 1 }}
                        transition={{ delay: 0.08, duration: 0.55, ease: [0.34, 1.4, 0.64, 1] }}
                        className="mb-5"
                    >
                        <BrandSeal inner="#F8F5EE">
                            <User size={30} strokeWidth={1.75} className="text-panel-accent" />
                        </BrandSeal>
                    </motion.div>
                    <h1 className="font-display text-[32px] leading-none text-panel-heading tracking-tight">Mon espace</h1>
                    <p className="text-panel-muted mt-2.5   text-xs font-semibold">
                        Retour Gagnant Bénin · Portail client
                    </p>
                </div>

                <motion.div
                    initial={{ opacity: 0, y: 12 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: 0.16, duration: 0.5 }}
                    className="bg-panel-surface border border-panel-border rounded-xl p-7 relative overflow-hidden"
                >
                    {/* Filet tricolore latéral : la carte se lit comme un document officiel */}
                    <span aria-hidden className="bg-panel-action absolute left-0 top-0 bottom-0 w-[3px]    " />
                    <AnimatePresence>
                        {success && (
                            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="absolute inset-0 z-20 flex items-center justify-center bg-panel-surface rounded-2xl">
                                <div className="flex flex-col items-center gap-3">
                                    <div className="w-14 h-14 rounded-full bg-panel-accent-soft border border-panel-border-strong flex items-center justify-center">
                                        <CheckCircle2 size={28} strokeWidth={1.75} className="text-panel-accent" />
                                    </div>
                                    <p className="text-sm font-medium text-panel-heading">Connexion réussie</p>
                                    <p className="text-xs text-panel-muted  ">Redirection…</p>
                                </div>
                            </motion.div>
                        )}
                    </AnimatePresence>

                    {/* Erreur email non confirmé */}
                    <AnimatePresence>
                        {error === 'email_not_confirmed' && (
                            <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} className="mb-5 overflow-hidden">
                                <div className="p-4 rounded-xl bg-panel-badge border border-panel-border-strong space-y-3">
                                    <div className="flex items-start gap-2.5">
                                        <AlertCircle size={15} className="text-panel-muted flex-shrink-0 mt-0.5" />
                                        <div>
                                            <p className="text-panel-muted text-[12px] font-medium mb-0.5">Email non confirmé</p>
                                            <p className="text-panel-muted text-xs leading-relaxed">
                                                Votre compte existe mais votre email n&apos;est pas encore vérifié. Vérifiez votre boîte mail (y compris les spams).
                                            </p>
                                        </div>
                                    </div>
                                    {resendStatus === 'idle' && (
                                        <button type="button" onClick={handleResendConfirmation}
                                            className="w-full flex items-center justify-center gap-2 py-2 rounded-lg bg-panel-badge hover:bg-panel-hover text-panel-muted text-xs font-medium transition-colors border border-panel-border-strong">
                                            <RefreshCw size={12} />
                                            Renvoyer l&apos;email de confirmation
                                        </button>
                                    )}
                                    {resendStatus === 'loading' && (
                                        <div className="flex items-center justify-center gap-2 py-2 text-panel-muted text-xs">
                                            <Loader2 size={12} className="animate-spin" />
                                            Envoi en cours…
                                        </div>
                                    )}
                                    {resendStatus === 'sent' && (
                                        <div className="flex items-center gap-2 py-2 text-panel-muted text-xs font-medium">
                                            <CheckCircle2 size={12} />
                                            Email envoyé. Vérifiez votre boîte mail.
                                        </div>
                                    )}
                                    {resendStatus === 'error' && (
                                        <p className="text-panel-muted text-xs text-center">Envoi impossible. Réessayez dans quelques minutes.</p>
                                    )}
                                </div>
                            </motion.div>
                        )}
                    </AnimatePresence>

                    {/* Erreurs classiques */}
                    <AnimatePresence>
                        {(error === 'invalid_credentials' || error === 'generic') && (
                            <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} className="mb-5 overflow-hidden">
                                <div className="flex items-start gap-2.5 p-3 rounded-xl bg-panel-badge border border-panel-border-strong">
                                    <AlertCircle size={15} className="text-panel-muted flex-shrink-0 mt-0.5" />
                                    <p className="text-panel-muted text-[12px]">
                                        {error === 'invalid_credentials'
                                            ? 'Identifiants incorrects. Vérifiez votre email et mot de passe.'
                                            : 'Une erreur est survenue. Veuillez réessayer.'}
                                    </p>
                                </div>
                            </motion.div>
                        )}
                    </AnimatePresence>

                    <form onSubmit={handleSubmit} className="space-y-5">
                        <div className="space-y-1.5">
                            <label htmlFor="client-email" className="block text-[14px] font-semibold text-panel-muted">E-mail</label>
                            <div className="relative">
                                <Mail className="absolute left-3.5 top-1/2 -translate-y-1/2 text-panel-muted" size={15} />
                                <input id="client-email" type="email" required value={email} onChange={e => setEmail(e.target.value)}
                                    placeholder="votre@email.com" autoComplete="username" inputMode="email" autoCapitalize="none" autoCorrect="off" spellCheck={false}
                                    className="w-full h-14 bg-panel-surface border border-panel-border focus:border-panel-accent focus:ring-2 focus:ring-panel-accent-soft rounded-xl pl-11 pr-4 text-panel-heading placeholder:text-panel-muted focus:outline-none text-base transition-colors" />
                            </div>
                        </div>

                        <div className="space-y-1.5">
                            <div className="flex items-center justify-between">
                                <label htmlFor="client-password" className="block text-[14px] font-semibold text-panel-muted">Mot de passe</label>
                                <Link href="/client/reset-password" className="inline-flex min-h-11 items-center text-[14px] text-panel-accent hover:text-panel-muted transition-colors font-semibold">
                                    Mot de passe oublié ?
                                </Link>
                            </div>
                            <div className="relative">
                                <Lock className="absolute left-3.5 top-1/2 -translate-y-1/2 text-panel-muted" size={15} />
                                <input id="client-password" type={showPassword ? 'text' : 'password'} required value={password} onChange={e => setPassword(e.target.value)}
                                    placeholder="••••••••" autoComplete="current-password"
                                    className="w-full h-14 bg-panel-surface border border-panel-border focus:border-panel-accent focus:ring-2 focus:ring-panel-accent-soft rounded-xl pl-11 pr-14 text-panel-heading placeholder:text-panel-muted focus:outline-none text-base transition-colors" />
                                <button type="button" onClick={() => setShowPassword(!showPassword)}
                                    aria-label={showPassword ? 'Masquer le mot de passe' : 'Afficher le mot de passe'}
                                    className="absolute right-1 top-1/2 -translate-y-1/2 grid h-12 w-12 place-items-center rounded-xl text-panel-muted hover:text-panel-accent transition-colors" tabIndex={-1}>
                                    {showPassword ? <EyeOff size={20} /> : <Eye size={20} />}
                                </button>
                            </div>
                        </div>

                        <button type="submit" disabled={isLoading || success}
                            className="w-full bg-panel-action hover:bg-panel-action-hover text-panel-on-action font-medium h-14 rounded-xl flex items-center justify-center gap-2 disabled:opacity-50 group     transition-colors">
                            {isLoading ? <Loader2 className="animate-spin" size={18} /> : (
                                <>
                                    <span className="text-[16px]">Se connecter</span>
                                    <ArrowRight size={15} className=" transition-transform" />
                                </>
                            )}
                        </button>
                    </form>

                    <div className="mt-6 pt-5 border-t border-panel-border text-center">
                        <p className="text-[12px] text-panel-muted">
                            Pas encore de compte ?{' '}
                            <Link href={`/client/register${typeof window !== 'undefined' ? window.location.search : ''}`} className="inline-flex min-h-11 items-center text-panel-accent font-medium hover:text-panel-muted transition-colors">
                                Créer mon compte
                            </Link>
                        </p>
                    </div>
                </motion.div>

                <p className="text-center mt-5 text-panel-muted text-xs">
                    © {new Date().getFullYear()} Retour Gagnant Bénin · Espace client sécurisé
                </p>
            </motion.div>
        </div>
    )
}
