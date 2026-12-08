'use client'

import { useState, useEffect, useMemo } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import Link from 'next/link'
import { Envelope as Mail, Lock, CircleNotch as Loader2, ArrowRight, Eye, EyeSlash as EyeOff, WarningCircle as AlertCircle, CheckCircle as CheckCircle2, Phone, ShieldCheck } from '@phosphor-icons/react';

// ── Critères de sécurité du mot de passe ──────────────────────────────────────
const PWD_CRITERIA = [
    { id: 'length',    label: '12 caractères minimum',    test: (p: string) => p.length >= 12 },
    { id: 'upper',     label: '1 lettre majuscule',        test: (p: string) => /[A-Z]/.test(p) },
    { id: 'digits',    label: '2 chiffres minimum',        test: (p: string) => (p.match(/\d/g) || []).length >= 2 },
    { id: 'special',   label: '1 caractère spécial (!@#$…)', test: (p: string) => /[^A-Za-z0-9]/.test(p) },
]

function PasswordStrength({ password }: { password: string }) {
    const results = useMemo(() => PWD_CRITERIA.map(c => ({ ...c, ok: c.test(password) })), [password])
    const score = results.filter(r => r.ok).length
    const bars = [
        { min: 0, color: 'bg-[var(--panel-danger)]' },
        { min: 1, color: 'bg-panel-action' },
        { min: 2, color: 'bg-panel-action' },
        { min: 3, color: 'bg-panel-action' },
        { min: 4, color: 'bg-panel-action' },
    ]
    const barColor = bars.slice().reverse().find(b => score >= b.min)?.color || 'bg-panel-alt'
    const label = ['', 'Très faible', 'Faible', 'Moyen', 'Fort', 'Excellent'][score]

    if (!password) return null

    return (
        <motion.div initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} className="mt-2 space-y-2">
            {/* Barre de progression */}
            <div className="flex gap-1 items-center">
                {[0, 1, 2, 3].map(i => (
                    <div key={i} className={`h-1 flex-1 rounded-full transition-colors duration-300 ${i < score ? barColor : 'bg-panel-active'}`} />
                ))}
                <span className={`text-xs font-medium ml-1.5 transition-colors duration-300 ${
                    score <= 1 ? 'text-panel-retard' : score === 2 ? 'text-panel-accent' : score === 3 ? 'text-[var(--panel-accent)]' : 'text-panel-accent'
                }`}>{label}</span>
            </div>
            {/* Critères */}
            <div className="grid grid-cols-2 gap-x-3 gap-y-1">
                {results.map(r => (
                    <motion.div key={r.id} className="flex items-center gap-1.5"
                        animate={{ opacity: r.ok ? 1 : 0.5 }}>
                        <div className={`w-3.5 h-3.5 rounded-full flex items-center justify-center flex-shrink-0 transition-colors duration-200 ${r.ok ? 'bg-panel-accent-soft border border-panel-border-strong' : 'bg-panel-badge border border-panel-border'}`}>
                            {r.ok && <CheckCircle2 size={9} className="text-panel-accent" />}
                        </div>
                        <span className={`text-xs font-medium transition-colors duration-200 ${r.ok ? 'text-panel-accent' : 'text-panel-muted'}`}>{r.label}</span>
                    </motion.div>
                ))}
            </div>
        </motion.div>
    )
}

export default function ClientRegisterPage() {
    const [form, setForm] = useState({ nom: '', prenom: '', email: '', phone: '', password: '', confirm: '' })
    const [showPassword, setShowPassword] = useState(false)
    const [isLoading, setIsLoading] = useState(false)
    const [error, setError] = useState('')
    const [success, setSuccess] = useState(false)
    const [linkedDocs, setLinkedDocs] = useState(0)
    const [, setNeedsEmailConfirm] = useState(false)

    useEffect(() => {
        if (typeof window !== 'undefined') {
            const params = new URLSearchParams(window.location.search)
            const emailParam = params.get('email')
            if (emailParam) setForm(f => ({ ...f, email: decodeURIComponent(emailParam) }))
        }
    }, [])

    const update = (field: string, value: string) => setForm(f => ({ ...f, [field]: value }))

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault()
        setError('')

        if (form.password !== form.confirm) {
            setError('Les mots de passe ne correspondent pas.')
            return
        }
        const failedCriteria = PWD_CRITERIA.filter(c => !c.test(form.password))
        if (failedCriteria.length > 0) {
            setError(`Mot de passe insuffisant : ${failedCriteria.map(c => c.label).join(', ')}.`)
            return
        }

        setIsLoading(true)

        try {
            // Inscription et liaison centralisées côté serveur avec envoi d'email personnalisé
            const res = await fetch('/api/client/register', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    email: form.email.trim().toLowerCase(),
                    password: form.password,
                    nom: form.nom,
                    prenom: form.prenom,
                    phone: form.phone,
                }),
            })
            const json = await res.json()
            if (!res.ok) throw new Error(json.error || 'Erreur lors de la configuration du compte.')

            setLinkedDocs(json.linked?.documents || 0)
            setNeedsEmailConfirm(json.needsEmailConfirm !== false)
            setSuccess(true)
        } catch (err) {
            setError(err instanceof Error ? err.message : 'Erreur lors de l\'inscription.')
        } finally {
            setIsLoading(false)
        }
    }

    return (
        <div className="min-h-screen bg-panel-bg flex items-center justify-center p-4 relative overflow-hidden">

            <motion.div
                initial={{ opacity: 0, y: 32, scale: 0.96 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                transition={{ duration: 0.7, ease: [0.16, 1, 0.3, 1] }}
                className="w-full max-w-[460px] relative z-10"
            >
                <div className="text-center mb-7">
                    <h1 className="text-2xl font-medium text-panel-heading">Créer mon compte</h1>
                    <p className="text-panel-muted mt-1.5 text-sm">Retour Gagnant Bénin, espace client</p>
                </div>

                <AnimatePresence mode="wait">
                    {success ? (
                        <motion.div key="success" initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} className="bg-panel-surface border border-panel-border rounded-xl p-8 text-center shadow-[0_20px_60px_rgba(0,0,0,0.4)]">
                            <div className="w-16 h-16 rounded-full bg-[var(--panel-accent-soft)] border border-[var(--panel-accent)]/30 flex items-center justify-center mx-auto mb-4">
                                <Mail size={32} className="text-[var(--panel-accent)]" />
                            </div>
                            <h2 className="text-xl font-medium text-panel-heading mb-2">Vérifiez votre email !</h2>
                            <p className="text-panel-muted text-sm mb-4">
                                Un email de confirmation a été envoyé à<br />
                                <strong className="text-panel-heading">{form.email}</strong>
                            </p>
                            {linkedDocs > 0 && (
                                <div className="bg-[var(--panel-accent-soft)] border border-[var(--panel-accent)]/20 rounded-xl p-3 mb-4">
                                    <p className="text-[var(--panel-accent)] text-sm font-medium">
                                        {linkedDocs} document{linkedDocs > 1 ? 's' : ''} retrouvé{linkedDocs > 1 ? 's' : ''} et lié{linkedDocs > 1 ? 's' : ''} à votre compte.
                                    </p>
                                </div>
                            )}
                            <div className="bg-panel-surface border border-panel-border-strong rounded-xl p-4 mb-4">
                                <p className="text-panel-muted text-[12px] font-medium mb-1">Action requise</p>
                                <p className="text-panel-muted text-xs leading-relaxed">
                                    Cliquez sur le lien dans l’e-mail pour <strong className="text-panel-heading">activer votre compte</strong>. Le lien est valable 24h.
                                </p>
                            </div>
                            <p className="text-panel-faint text-xs">Vérifiez vos spams si vous ne voyez pas l’e-mail.</p>
                        </motion.div>
                    ) : (
                        <motion.div key="form" initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.3 }}
                            className="bg-panel-surface border border-panel-border rounded-xl p-7 shadow-[0_20px_60px_rgba(0,0,0,0.4)]">
                            <AnimatePresence>
                                {error && (
                                    <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} className="mb-5 overflow-hidden">
                                        <div className="flex items-start gap-2.5 p-3 rounded-xl bg-panel-surface border border-panel-border">
                                            <AlertCircle size={15} className="text-panel-retard flex-shrink-0 mt-0.5" />
                                            <p className="text-panel-retard text-[12px]">{error}</p>
                                        </div>
                                    </motion.div>
                                )}
                            </AnimatePresence>

                            <form onSubmit={handleSubmit} className="space-y-4">
                                <div className="grid grid-cols-2 gap-3">
                                    <div className="space-y-1.5">
                                        <label className="text-xs font-medium text-panel-muted  ">Nom</label>
                                        <input aria-label="Nom" type="text" required value={form.nom} onChange={e => update('nom', e.target.value)}
                                            placeholder="Dupont" className="w-full bg-panel-surface border border-panel-border focus:border-[var(--panel-accent)]/50 rounded-xl py-3 px-4 text-panel-heading placeholder:text-panel-faint focus:outline-none text-[13px] transition-colors" />
                                    </div>
                                    <div className="space-y-1.5">
                                        <label className="text-xs font-medium text-panel-muted  ">Prénom</label>
                                        <input aria-label="Prénom" type="text" value={form.prenom} onChange={e => update('prenom', e.target.value)}
                                            placeholder="Marie" className="w-full bg-panel-surface border border-panel-border focus:border-[var(--panel-accent)]/50 rounded-xl py-3 px-4 text-panel-heading placeholder:text-panel-faint focus:outline-none text-[13px] transition-colors" />
                                    </div>
                                </div>

                                <div className="space-y-1.5">
                                    <label className="text-xs font-medium text-panel-muted  ">Email</label>
                                    <div className="relative">
                                        <Mail className="absolute left-3.5 top-1/2 -translate-y-1/2 text-panel-faint" size={15} />
                                        <input aria-label="votre@email.com" type="email" required value={form.email} onChange={e => update('email', e.target.value)}
                                            placeholder="votre@email.com" autoComplete="email"
                                            className="w-full bg-panel-surface border border-panel-border focus:border-[var(--panel-accent)]/50 rounded-xl py-3 pl-11 pr-4 text-panel-heading placeholder:text-panel-faint focus:outline-none text-[13px] transition-colors" />
                                    </div>
                                </div>

                                <div className="space-y-1.5">
                                    <label className="text-xs font-medium text-panel-muted  ">Téléphone (optionnel)</label>
                                    <div className="relative">
                                        <Phone className="absolute left-3.5 top-1/2 -translate-y-1/2 text-panel-faint" size={15} />
                                        <input aria-label="+33 6 12 34 56 78" type="tel" value={form.phone} onChange={e => update('phone', e.target.value)}
                                            placeholder="+33 6 12 34 56 78"
                                            className="w-full bg-panel-surface border border-panel-border focus:border-[var(--panel-accent)]/50 rounded-xl py-3 pl-11 pr-4 text-panel-heading placeholder:text-panel-faint focus:outline-none text-[13px] transition-colors" />
                                    </div>
                                </div>

                                <div className="space-y-1.5">
                                    <label className="text-xs font-medium text-panel-muted   flex items-center gap-1.5">
                                        <ShieldCheck size={10} />Mot de passe
                                    </label>
                                    <div className="relative">
                                        <Lock className="absolute left-3.5 top-1/2 -translate-y-1/2 text-panel-faint" size={15} />
                                        <input aria-label="Min. 12 car., maj., chiffres, spécial" type={showPassword ? 'text' : 'password'} required minLength={12} value={form.password} onChange={e => update('password', e.target.value)}
                                            placeholder="Min. 12 car., maj., chiffres, spécial"
                                            className="w-full bg-panel-surface border border-panel-border focus:border-[var(--panel-accent)]/50 rounded-xl py-3 pl-11 pr-10 text-panel-heading placeholder:text-panel-faint focus:outline-none text-[13px] transition-colors" />
                                        <button type="button" onClick={() => setShowPassword(!showPassword)} aria-label={showPassword ? 'Masquer le mot de passe' : 'Afficher le mot de passe'} className="absolute right-1 top-1/2 -translate-y-1/2 grid h-11 w-11 place-items-center text-panel-faint hover:text-[var(--panel-accent)] transition-colors" tabIndex={-1}>
                                            {showPassword ? <EyeOff size={14} /> : <Eye size={14} />}
                                        </button>
                                    </div>
                                    <PasswordStrength password={form.password} />
                                </div>

                                <div className="space-y-1.5">
                                    <label className="text-xs font-medium text-panel-muted  ">Confirmer le mot de passe</label>
                                    <div className="relative">
                                        <Lock className="absolute left-3.5 top-1/2 -translate-y-1/2 text-panel-faint" size={15} />
                                        <input aria-label="Répéter le mot de passe" type={showPassword ? 'text' : 'password'} required value={form.confirm} onChange={e => update('confirm', e.target.value)}
                                            placeholder="Répéter le mot de passe"
                                            className={`w-full bg-panel-surface border rounded-xl py-3 pl-11 pr-4 text-panel-heading placeholder:text-panel-faint focus:outline-none text-[13px] transition-colors ${
                                                form.confirm && form.confirm !== form.password
                                                    ? 'border-panel-border focus:border-panel-border'
                                                    : form.confirm && form.confirm === form.password
                                                    ? 'border-panel-border-strong focus:border-panel-accent'
                                                    : 'border-panel-border focus:border-[var(--panel-accent)]/50'
                                            }`} />
                                        {form.confirm && (
                                            <div className="absolute right-3 top-1/2 -translate-y-1/2">
                                                {form.confirm === form.password
                                                    ? <CheckCircle2 size={14} className="text-panel-accent" />
                                                    : <AlertCircle size={14} className="text-panel-retard" />
                                                }
                                            </div>
                                        )}
                                    </div>
                                </div>

                                <motion.button type="submit" disabled={isLoading} whileHover={{ scale: 1.01 }} whileTap={{ scale: 0.98 }}
                                    className="w-full bg-panel-action text-panel-on-action font-medium h-12 rounded-xl flex items-center justify-center gap-2 disabled:opacity-50 group relative overflow-hidden  mt-2">
                                    <div className="absolute inset-0     -translate-x-full group-hover:translate-x-full transition-transform duration-700" />
                                    {isLoading ? <Loader2 className="animate-spin" size={18} /> : (
                                        <>
                                            <span className=" text-[12px]">Créer mon compte</span>
                                            <ArrowRight size={15} className=" transition-transform" />
                                        </>
                                    )}
                                </motion.button>
                            </form>

                            <div className="mt-5 pt-5 border-t border-panel-border text-center">
                                <p className="text-[12px] text-panel-muted">
                                    Déjà un compte ?{' '}
                                    <Link href="/client/login" className="inline-flex min-h-11 items-center text-[var(--panel-accent)] font-medium hover:text-[var(--panel-accent)] transition-colors">Se connecter</Link>
                                </p>
                            </div>
                        </motion.div>
                    )}
                </AnimatePresence>

                <p className="text-center mt-5 text-panel-faint text-xs">
                    © {new Date().getFullYear()} Retour Gagnant Bénin · Vos données sont protégées
                </p>
            </motion.div>
        </div>
    )
}
