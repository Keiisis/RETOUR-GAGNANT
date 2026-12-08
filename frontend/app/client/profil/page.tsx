'use client'

import { useState, useEffect } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { supabase } from '@/lib/supabase'
import { User, Envelope as Mail, Phone, MapPin, Lock, CircleNotch as Loader2, CheckCircle as CheckCircle2, WarningCircle as AlertCircle, FloppyDisk as Save, SignOut as LogOut, Shield, Eye, EyeSlash as EyeOff } from '@phosphor-icons/react';
import { useRouter } from 'next/navigation'

interface Profile {
    id: string
    email: string
    nom: string
    prenom: string
    phone: string
    adresse: string
    ville: string
    pays: string
    created_at: string
}

export default function ClientProfilPage() {
    const router = useRouter()
    const [profile, setProfile] = useState<Profile | null>(null)
    const [loading, setLoading] = useState(true)
    const [saving, setSaving] = useState(false)
    const [savingPwd, setSavingPwd] = useState(false)
    const [saveSuccess, setSaveSuccess] = useState(false)
    const [pwdSuccess, setPwdSuccess] = useState(false)
    const [error, setError] = useState('')
    const [pwdError, setPwdError] = useState('')
    const [loggingOut, setLoggingOut] = useState(false)

    const [form, setForm] = useState({
        nom: '', prenom: '', phone: '', adresse: '', ville: '', pays: 'France',
    })
    const [pwdForm, setPwdForm] = useState({ current: '', new: '', confirm: '' })
    const [showPwd, setShowPwd] = useState({ current: false, new: false, confirm: false })

    useEffect(() => {
        const load = async () => {
            const { data: { session } } = await supabase.auth.getSession()
            if (!session?.user) return

            const { data } = await supabase
                .from('client_profiles')
                .select('*')
                .eq('id', session.user.id)
                .single()

            if (data) {
                setProfile({ ...data, email: session.user.email || '' })
                setForm({
                    nom: data.nom || '',
                    prenom: data.prenom || '',
                    phone: data.phone || '',
                    adresse: data.adresse || '',
                    ville: data.ville || '',
                    pays: data.pays || 'France',
                })
            }
            setLoading(false)
        }
        load()
    }, [])

    const handleSave = async (e: React.FormEvent) => {
        e.preventDefault()
        setSaving(true)
        setError('')
        try {
            const res = await fetch('/api/client/profile', {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(form),
            })
            const json = await res.json()
            if (!res.ok) throw new Error(json.error || 'Erreur de mise à jour.')
            setProfile(p => p ? { ...p, ...form } : p)
            setSaveSuccess(true)
            setTimeout(() => setSaveSuccess(false), 3000)
        } catch (err) {
            setError(err instanceof Error ? err.message : 'Erreur.')
        }
        setSaving(false)
    }

    const handlePasswordChange = async (e: React.FormEvent) => {
        e.preventDefault()
        setPwdError('')
        if (!pwdForm.current) { setPwdError('Veuillez saisir votre mot de passe actuel.'); return }
        if (pwdForm.new !== pwdForm.confirm) { setPwdError('Les nouveaux mots de passe ne correspondent pas.'); return }
        if (pwdForm.new.length < 8) { setPwdError('Le nouveau mot de passe doit faire au moins 8 caractères.'); return }
        if (pwdForm.current === pwdForm.new) { setPwdError('Le nouveau mot de passe doit être différent de l\'actuel.'); return }

        setSavingPwd(true)
        try {
            // Vérifie le mot de passe actuel via signInWithPassword
            const { error: verifyError } = await supabase.auth.signInWithPassword({
                email: profile?.email || '',
                password: pwdForm.current,
            })
            if (verifyError) throw new Error('Mot de passe actuel incorrect.')

            // Change le mot de passe
            const { error: authError } = await supabase.auth.updateUser({ password: pwdForm.new })
            if (authError) throw new Error(authError.message)

            setPwdForm({ current: '', new: '', confirm: '' })
            setPwdSuccess(true)
            setTimeout(() => setPwdSuccess(false), 3000)
        } catch (err) {
            setPwdError(err instanceof Error ? err.message : 'Erreur.')
        }
        setSavingPwd(false)
    }

    const handleLogout = async () => {
        setLoggingOut(true)
        await supabase.auth.signOut()
        router.push('/client/login')
    }

    if (loading) {
        return (
            <div className="flex items-center justify-center min-h-[60vh]">
                <div className="w-8 h-8 border-2 border-[var(--panel-accent)]/30 border-t-blue-500 rounded-full animate-spin" />
            </div>
        )
    }

    return (
        <div className="space-y-6 max-w-2xl">
            <div>
                <h1 className="text-[28px] leading-[34px] font-medium tracking-[-0.01em] text-panel-heading">Mon profil</h1>
                <p className="text-panel-muted text-sm mt-1">Gérez vos informations personnelles et votre sécurité.</p>
            </div>

            {/* Avatar & info résumée */}
            <div className="bg-panel-surface border border-panel-border rounded-xl p-5 flex items-center gap-4">
                <div className="w-16 h-16 rounded-2xl bg-panel-action flex items-center justify-center text-panel-on-action font-medium text-2xl flex-shrink-0">
                    {(form.prenom?.[0] || profile?.email?.[0] || 'C').toUpperCase()}
                </div>
                <div className="min-w-0">
                    <p className="font-medium text-panel-heading text-lg">
                        {form.prenom || form.nom ? `${form.prenom} ${form.nom}`.trim() : 'Client'}
                    </p>
                    <p className="text-panel-muted text-sm flex items-center gap-1.5">
                        <Mail size={12} /> {profile?.email}
                    </p>
                    <p className="text-xs text-panel-muted mt-0.5">
                        Membre depuis {(() => {
                            if (!profile?.created_at) return '-';
                            const d = new Date(profile.created_at);
                            return isNaN(d.getTime()) ? '-' : d.toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' });
                        })()}
                    </p>
                </div>
            </div>

            {/* Formulaire profil */}
            <div className="bg-panel-surface border border-panel-border rounded-xl p-5">
                <h2 className="font-medium text-panel-heading text-sm mb-4 flex items-center gap-2">
                    <User size={14} className="text-[var(--panel-accent)]" /> Informations personnelles
                </h2>

                <AnimatePresence>
                    {error && (
                        <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} className="mb-4 overflow-hidden">
                            <div className="flex items-start gap-2 p-3 rounded-xl bg-panel-surface border border-panel-border">
                                <AlertCircle size={13} className="text-panel-retard flex-shrink-0 mt-0.5" />
                                <p className="text-panel-retard text-[12px]">{error}</p>
                            </div>
                        </motion.div>
                    )}
                    {saveSuccess && (
                        <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} className="mb-4 overflow-hidden">
                            <div className="flex items-center gap-2 p-3 rounded-xl bg-panel-accent-soft border border-panel-border-strong">
                                <CheckCircle2 size={13} className="text-panel-accent" />
                                <p className="text-panel-accent text-[12px] font-medium">Profil mis à jour avec succès !</p>
                            </div>
                        </motion.div>
                    )}
                </AnimatePresence>

                <form onSubmit={handleSave} className="space-y-4">
                    <div className="grid grid-cols-2 gap-3">
                        <div>
                            <label htmlFor="clientPrenom" className="text-xs font-medium text-panel-muted   block mb-1.5">Prénom</label>
                            <input id="clientPrenom" type="text" value={form.prenom} onChange={e => setForm(f => ({ ...f, prenom: e.target.value }))}
                                placeholder="Votre prénom"
                                className="w-full bg-panel-surface border border-panel-border focus:border-[var(--panel-accent)]/40 rounded-xl py-2.5 px-3 text-panel-heading placeholder:text-panel-faint focus:outline-none text-sm transition-colors" />
                        </div>
                        <div>
                            <label htmlFor="clientNom" className="text-xs font-medium text-panel-muted   block mb-1.5">Nom</label>
                            <input id="clientNom" type="text" value={form.nom} onChange={e => setForm(f => ({ ...f, nom: e.target.value }))}
                                placeholder="Votre nom"
                                className="w-full bg-panel-surface border border-panel-border focus:border-[var(--panel-accent)]/40 rounded-xl py-2.5 px-3 text-panel-heading placeholder:text-panel-faint focus:outline-none text-sm transition-colors" />
                        </div>
                    </div>

                    <div>
                        <label htmlFor="clientEmail" className="text-xs font-medium text-panel-muted   block mb-1.5">Email</label>
                        <div className="relative">
                            <Mail className="absolute left-3 top-1/2 -translate-y-1/2 text-panel-faint" size={14} />
                            <input id="clientEmail" type="email" value={profile?.email || ''} disabled
                                className="w-full bg-panel-surface border border-panel-border rounded-xl py-2.5 pl-9 pr-3 text-panel-muted text-sm cursor-not-allowed" />
                        </div>
                        <p className="text-xs text-panel-muted mt-1">L’email ne peut pas être modifié.</p>
                    </div>

                    <div>
                        <label htmlFor="clientPhone" className="text-xs font-medium text-panel-muted   block mb-1.5">Téléphone</label>
                        <div className="relative">
                            <Phone className="absolute left-3 top-1/2 -translate-y-1/2 text-panel-faint" size={14} />
                            <input id="clientPhone" type="tel" value={form.phone} onChange={e => setForm(f => ({ ...f, phone: e.target.value }))}
                                placeholder="+33 6 00 00 00 00"
                                className="w-full bg-panel-surface border border-panel-border focus:border-[var(--panel-accent)]/40 rounded-xl py-2.5 pl-9 pr-3 text-panel-heading placeholder:text-panel-faint focus:outline-none text-sm transition-colors" />
                        </div>
                    </div>

                    <div>
                        <label htmlFor="clientAdresse" className="text-xs font-medium text-panel-muted   block mb-1.5">Adresse</label>
                        <div className="relative">
                            <MapPin className="absolute left-3 top-3 text-panel-faint" size={14} />
                            <input id="clientAdresse" type="text" value={form.adresse} onChange={e => setForm(f => ({ ...f, adresse: e.target.value }))}
                                placeholder="Votre adresse"
                                className="w-full bg-panel-surface border border-panel-border focus:border-[var(--panel-accent)]/40 rounded-xl py-2.5 pl-9 pr-3 text-panel-heading placeholder:text-panel-faint focus:outline-none text-sm transition-colors" />
                        </div>
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                        <div>
                            <label htmlFor="clientVille" className="text-xs font-medium text-panel-muted   block mb-1.5">Ville</label>
                            <input id="clientVille" type="text" value={form.ville} onChange={e => setForm(f => ({ ...f, ville: e.target.value }))}
                                placeholder="Paris"
                                className="w-full bg-panel-surface border border-panel-border focus:border-[var(--panel-accent)]/40 rounded-xl py-2.5 px-3 text-panel-heading placeholder:text-panel-faint focus:outline-none text-sm transition-colors" />
                        </div>
                        <div>
                            <label htmlFor="clientPays" className="text-xs font-medium text-panel-muted   block mb-1.5">Pays</label>
                            <input id="clientPays" type="text" value={form.pays} onChange={e => setForm(f => ({ ...f, pays: e.target.value }))}
                                placeholder="France"
                                className="w-full bg-panel-surface border border-panel-border focus:border-[var(--panel-accent)]/40 rounded-xl py-2.5 px-3 text-panel-heading placeholder:text-panel-faint focus:outline-none text-sm transition-colors" />
                        </div>
                    </div>

                    <motion.button type="submit" disabled={saving} whileHover={{ scale: 1.01 }} whileTap={{ scale: 0.98 }}
                        className="w-full bg-panel-action text-panel-on-action font-medium h-11 rounded-xl flex items-center justify-center gap-2 disabled:opacity-50 transition-colors">
                        {saving ? <Loader2 className="animate-spin" size={16} /> : <><Save size={14} /> Enregistrer les modifications</>}
                    </motion.button>
                </form>
            </div>

            {/* Sécurité */}
            <div className="bg-panel-surface border border-panel-border rounded-xl p-5">
                <h2 className="font-medium text-panel-heading text-sm mb-4 flex items-center gap-2">
                    <Shield size={14} className="text-[var(--panel-accent)]" /> Sécurité
                </h2>

                <AnimatePresence>
                    {pwdError && (
                        <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} className="mb-4 overflow-hidden">
                            <div className="flex items-start gap-2 p-3 rounded-xl bg-panel-surface border border-panel-border">
                                <AlertCircle size={13} className="text-panel-retard flex-shrink-0 mt-0.5" />
                                <p className="text-panel-retard text-[12px]">{pwdError}</p>
                            </div>
                        </motion.div>
                    )}
                    {pwdSuccess && (
                        <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} className="mb-4 overflow-hidden">
                            <div className="flex items-center gap-2 p-3 rounded-xl bg-panel-accent-soft border border-panel-border-strong">
                                <CheckCircle2 size={13} className="text-panel-accent" />
                                <p className="text-panel-accent text-[12px] font-medium">Mot de passe modifié avec succès !</p>
                            </div>
                        </motion.div>
                    )}
                </AnimatePresence>

                <form onSubmit={handlePasswordChange} className="space-y-3">
                    {(['current', 'new', 'confirm'] as const).map(field => (
                        <div key={field}>
                            <label htmlFor={`pwd-${field}`} className="text-xs font-medium text-panel-muted   block mb-1.5">
                                {field === 'current' ? 'Mot de passe actuel' : field === 'new' ? 'Nouveau mot de passe' : 'Confirmer le nouveau'}
                            </label>
                            <div className="relative">
                                <Lock className="absolute left-3 top-1/2 -translate-y-1/2 text-panel-faint" size={14} />
                                <input
                                    id={`pwd-${field}`}
                                    type={showPwd[field] ? 'text' : 'password'}
                                    required
                                    value={pwdForm[field]}
                                    onChange={e => setPwdForm(f => ({ ...f, [field]: e.target.value }))}
                                    placeholder="••••••••"
                                    minLength={field === 'new' ? 8 : undefined}
                                    className="w-full bg-panel-surface border border-panel-border focus:border-[var(--panel-accent)]/40 rounded-xl py-2.5 pl-9 pr-10 text-panel-heading placeholder:text-panel-faint focus:outline-none text-sm transition-colors"
                                />
                                <button type="button" onClick={() => setShowPwd(s => ({ ...s, [field]: !s[field] }))}
                                    title={showPwd[field] ? "Masquer le mot de passe" : "Afficher le mot de passe"}
                                    aria-label={showPwd[field] ? "Masquer le mot de passe" : "Afficher le mot de passe"}
                                    className="absolute right-3 top-1/2 -translate-y-1/2 text-panel-faint hover:text-[var(--panel-accent)] transition-colors" tabIndex={-1}>
                                    {showPwd[field] ? <EyeOff size={13} /> : <Eye size={13} />}
                                </button>
                            </div>
                        </div>
                    ))}

                    <motion.button type="submit" disabled={savingPwd} whileHover={{ scale: 1.01 }} whileTap={{ scale: 0.98 }}
                        className="w-full bg-panel-badge border border-panel-border hover:border-[var(--panel-accent)]/30 text-panel-heading font-medium h-10 rounded-xl flex items-center justify-center gap-2 disabled:opacity-50 transition-colors text-sm">
                        {savingPwd ? <Loader2 className="animate-spin" size={15} /> : <><Lock size={13} /> Modifier le mot de passe</>}
                    </motion.button>
                </form>
            </div>

            {/* Déconnexion */}
            <div className="bg-panel-surface border border-panel-border rounded-xl p-5">
                <h2 className="font-medium text-panel-heading text-sm mb-3 flex items-center gap-2">
                    <LogOut size={14} className="text-panel-retard" /> Déconnexion
                </h2>
                <p className="text-panel-muted text-sm mb-4">Vous serez redirigé vers la page de connexion.</p>
                <motion.button
                    whileHover={{ scale: 1.01 }} whileTap={{ scale: 0.98 }}
                    onClick={handleLogout} disabled={loggingOut}
                    className="flex items-center gap-2 bg-panel-surface border border-panel-border hover:bg-panel-hover text-panel-retard font-medium px-5 h-10 rounded-xl text-sm transition-colors disabled:opacity-50"
                >
                    {loggingOut ? <Loader2 className="animate-spin" size={14} /> : <><LogOut size={14} /> Se déconnecter</>}
                </motion.button>
            </div>
        </div>
    )
}
