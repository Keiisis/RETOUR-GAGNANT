'use client'

import { useState, useEffect } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { supabase } from '@/lib/supabase'
import { Calendar, Clock, Plus, CircleNotch as Loader2, CheckCircle as CheckCircle2, WarningCircle as AlertCircle, MapPin, VideoCamera as Video, Phone, X } from '@phosphor-icons/react';
import { RowSkeleton } from '@/components/panel/PanelStates'
import { annoncer, confirmer } from '@/components/panel/Retours'

interface Rdv {
    id: string
    date: string
    heure: string
    type: 'presentiel' | 'visio' | 'telephone'
    motif: string
    statut: 'en_attente' | 'confirme' | 'annule' | 'termine'
    notes?: string
    created_at: string
}

const TYPE_LABELS: Record<string, { label: string; icon: React.ReactNode; color: string }> = {
    presentiel: { label: 'Présentiel', icon: <MapPin size={12} />, color: 'text-[var(--panel-accent)] bg-[var(--panel-accent-soft)] border-[var(--panel-accent)]/20' },
    visio: { label: 'Visioconférence', icon: <Video size={12} />, color: 'text-[var(--panel-accent)] bg-[var(--panel-accent-soft)] border-[var(--panel-accent)]/20' },
    telephone: { label: 'Téléphone', icon: <Phone size={12} />, color: 'text-panel-accent bg-panel-accent-soft border-panel-border-strong' },
}

const STATUT_LABELS: Record<string, { label: string; color: string }> = {
    en_attente: { label: 'En attente', color: 'text-panel-accent bg-panel-badge border-panel-border-strong' },
    confirme: { label: 'Confirmé', color: 'text-panel-accent bg-panel-accent-soft border-panel-border-strong' },
    annule: { label: 'Annulé', color: 'text-panel-retard bg-panel-badge border-panel-border' },
    termine: { label: 'Terminé', color: 'text-panel-muted bg-panel-badge border-panel-border' },
}

const MOTIFS = [
    'Suivi de dossier nationalité',
    'Signature de documents',
    'Présentation de proposition de voyage',
    'Consultation investissement immobilier',
    'Renseignements généraux',
    'Autre',
]

export default function ClientRendezVousPage() {
    const [rdvs, setRdvs] = useState<Rdv[]>([])
    const [loading, setLoading] = useState(true)
    const [showForm, setShowForm] = useState(false)
    const [sending, setSending] = useState(false)
    const [sent, setSent] = useState(false)
    const [error, setError] = useState('')
    const [clientEmail, setClientEmail] = useState('')
    const [clientId, setClientId] = useState('')
    const [clientName, setClientName] = useState('')
    const [form, setForm] = useState({
        date: '',
        heure: '10:00',
        type: 'visio',
        motif: '',
        motifCustom: '',
        notes: '',
    })

    useEffect(() => {
        const load = async () => {
            const { data: { session } } = await supabase.auth.getSession()
            if (!session?.user) return
            const email = session.user.email || ''
            setClientEmail(email)
            setClientId(session.user.id)
            // Récupérer le nom depuis les métadonnées ou client_profiles
            const meta = session.user.user_metadata
            const name = meta?.full_name || meta?.name || email.split('@')[0]
            setClientName(name)

            const { data } = await supabase
                .from('rdv_requests')
                .select('*')
                .or(`client_id.eq.${session.user.id},client_email.eq.${email}`)
                .order('date', { ascending: true })

            setRdvs((data as Rdv[]) || [])
            setLoading(false)
        }
        load()
    }, [])

    // Annulation d'un RDV à venir. L'API vérifie côté serveur que le RDV
    // appartient bien au client et qu'il est encore annulable.
    const handleCancel = async (rdvId: string) => {
        if (!await confirmer('Annuler ce rendez-vous ?')) return
        try {
            const res = await fetch(`/api/rdv/${rdvId}`, {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ statut: 'annule' }),
            })
            const data = await res.json().catch(() => ({}))
            if (!res.ok) { annoncer(data.error || 'Annulation impossible'); return }
            setRdvs(prev => prev.map(r => r.id === rdvId ? { ...r, statut: 'annule' } : r))
        } catch {
            annoncer('Erreur réseau. Réessayez.')
        }
    }

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault()
        if (!form.date || !form.heure || !form.motif) return
        setSending(true)
        setError('')

        try {
            const motifFinal = form.motif === 'Autre' ? form.motifCustom : form.motif
            const { data: insertedRdv, error: insertErr } = await supabase
                .from('rdv_requests')
                .insert({
                    client_id: clientId,
                    client_email: clientEmail,
                    date: form.date,
                    heure: form.heure,
                    type: form.type,
                    motif: motifFinal,
                    notes: form.notes || null,
                    statut: 'en_attente',
                })
                .select('id')
                .single()

            if (insertErr) throw new Error(insertErr.message)

            // Fire-and-forget : email de confirmation
            fetch('/api/rdv/confirm-client', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    rdvId: insertedRdv?.id,
                    clientName,
                    clientEmail,
                    service: motifFinal,
                    date: form.date,
                    heure: form.heure,
                    type: form.type,
                }),
            }).catch(console.error);

            // Reload
            const { data } = await supabase
                .from('rdv_requests')
                .select('*')
                .or(`client_id.eq.${clientId},client_email.eq.${clientEmail}`)
                .order('date', { ascending: true })

            setRdvs((data as Rdv[]) || [])
            setForm({ date: '', heure: '10:00', type: 'visio', motif: '', motifCustom: '', notes: '' })
            setSent(true)
            setShowForm(false)
            setTimeout(() => setSent(false), 4000)
        } catch (err) {
            setError(err instanceof Error ? err.message : 'Erreur lors de la demande.')
        }
        setSending(false)
    }

    const upcoming = rdvs.filter(r => r.statut !== 'annule' && r.statut !== 'termine' && new Date(r.date) >= new Date())
    const past = rdvs.filter(r => r.statut === 'termine' || (r.statut !== 'annule' && new Date(r.date) < new Date()))

    return (
        <div className="space-y-6">
            <div className="flex items-start justify-between">
                <div>
                    <h1 className="text-[28px] leading-[34px] font-medium tracking-[-0.01em] text-panel-heading">Rendez-vous</h1>
                    <p className="text-panel-muted text-sm mt-1">Planifiez un échange avec votre agent.</p>
                </div>
                <motion.button
                    whileHover={{ scale: 1.02 }} whileTap={{ scale: 0.97 }}
                    onClick={() => setShowForm(true)}
                    className="flex items-center gap-2 bg-panel-action text-panel-on-action font-medium px-4 h-10 rounded-xl text-sm "
                >
                    <Plus size={15} /> Demander un RDV
                </motion.button>
            </div>

            <AnimatePresence>
                {sent && (
                    <motion.div initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}>
                        <div className="flex items-center gap-2 p-3 rounded-xl bg-panel-accent-soft border border-panel-border-strong">
                            <CheckCircle2 size={14} className="text-panel-accent" />
                            <p className="text-panel-accent text-sm font-medium">Demande de rendez-vous envoyée ! Votre agent vous confirmera sous 24h.</p>
                        </div>
                    </motion.div>
                )}
            </AnimatePresence>

            {/* Prochains RDVs */}
            <div>
                <h2 className="text-xs font-medium text-panel-muted   mb-3">À venir ({upcoming.length})</h2>
                {loading ? (
                    <RowSkeleton rows={3} />
                ) : upcoming.length === 0 ? (
                    <div className="bg-panel-surface border border-panel-border rounded-xl p-8 text-center">
                        <Calendar size={28} className="text-panel-muted mx-auto mb-2" />
                        <p className="text-[13px]" style={{ color: 'var(--panel-text-muted)' }}>
                            Aucun rendez-vous à venir. Votre conseiller peut vous recevoir en agence, en visio ou par téléphone.
                        </p>
                        <button onClick={() => setShowForm(true)}
                            className="mt-4 inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-[13px] font-medium text-panel-heading transition-colors  "
                            style={{ background: 'var(--panel-accent)' }}>
                            <Plus size={14} /> Planifier un rendez-vous
                        </button>
                    </div>
                ) : (
                    <div className="space-y-3">
                        {upcoming.map(rdv => <RdvCard key={rdv.id} rdv={rdv} onCancel={handleCancel} />)}
                    </div>
                )}
            </div>

            {/* Historique */}
            {past.length > 0 && (
                <div>
                    <h2 className="text-xs font-medium text-panel-muted   mb-3">Historique ({past.length})</h2>
                    <div className="space-y-3">
                        {past.map(rdv => <RdvCard key={rdv.id} rdv={rdv} />)}
                        {/* Les RDV passés/terminés ne sont plus annulables : pas de callback. */}
                    </div>
                </div>
            )}

            {/* Modal demande RDV */}
            <AnimatePresence>
                {showForm && (
                    <motion.div
                        initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
                        className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-4 bg-[var(--panel-overlay)] "
                        onClick={e => { if (e.target === e.currentTarget) setShowForm(false) }}
                    >
                        <motion.div
                            initial={{ opacity: 0, y: 40, scale: 0.96 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 40, scale: 0.96 }}
                            className="w-full max-w-md bg-panel-surface border border-panel-border rounded-xl p-6 shadow-[0_20px_60px_rgba(0,0,0,0.5)]"
                        >
                            <div className="flex items-center justify-between mb-5">
                                <h2 className="font-medium text-panel-heading text-base flex items-center gap-2">
                                    <Calendar size={16} className="text-[var(--panel-accent)]" /> Demander un rendez-vous
                                </h2>
                                <button aria-label="Fermer" onClick={() => setShowForm(false)} className="text-panel-faint hover:text-panel-heading transition-colors">
                                    <X size={18} />
                                </button>
                            </div>

                            <AnimatePresence>
                                {error && (
                                    <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} className="mb-4 overflow-hidden">
                                        <div className="flex items-start gap-2 p-3 rounded-xl bg-panel-surface border border-panel-border">
                                            <AlertCircle size={13} className="text-panel-retard flex-shrink-0 mt-0.5" />
                                            <p className="text-panel-retard text-[12px]">{error}</p>
                                        </div>
                                    </motion.div>
                                )}
                            </AnimatePresence>

                            <form onSubmit={handleSubmit} className="space-y-4">
                                <div className="grid grid-cols-2 gap-3">
                                    <div>
                                        <label className="text-xs font-medium text-panel-muted   block mb-1.5">Date *</label>
                                        <input aria-label="Date" type="date" required value={form.date} min={new Date().toISOString().split('T')[0]}
                                            onChange={e => setForm(f => ({ ...f, date: e.target.value }))}
                                            className="w-full bg-panel-surface border border-panel-border focus:border-[var(--panel-accent)]/40 rounded-xl py-2.5 px-3 text-panel-heading focus:outline-none text-sm transition-colors" />
                                    </div>
                                    <div>
                                        <label className="text-xs font-medium text-panel-muted   block mb-1.5">Heure *</label>
                                        <input aria-label="Heure" type="time" required value={form.heure}
                                            onChange={e => setForm(f => ({ ...f, heure: e.target.value }))}
                                            className="w-full bg-panel-surface border border-panel-border focus:border-[var(--panel-accent)]/40 rounded-xl py-2.5 px-3 text-panel-heading focus:outline-none text-sm transition-colors" />
                                    </div>
                                </div>

                                <div>
                                    <label className="text-xs font-medium text-panel-muted   block mb-1.5">Type de rendez-vous *</label>
                                    <div className="grid grid-cols-3 gap-2">
                                        {(['visio', 'telephone', 'presentiel'] as const).map(type => {
                                            const t = TYPE_LABELS[type]
                                            return (
                                                <button key={type} type="button"
                                                    onClick={() => setForm(f => ({ ...f, type }))}
                                                    className={`flex flex-col items-center gap-1.5 p-2.5 rounded-xl border text-xs font-medium transition-colors ${form.type === type ? `${t.color} border-current` : 'bg-panel-surface border-panel-border text-panel-muted hover:border-panel-border-strong'}`}
                                                >
                                                    {t.icon}{t.label}
                                                </button>
                                            )
                                        })}
                                    </div>
                                </div>

                                <div>
                                    <label className="text-xs font-medium text-panel-muted   block mb-1.5">Motif *</label>
                                    <select aria-label="Motif" required value={form.motif} onChange={e => setForm(f => ({ ...f, motif: e.target.value }))}
                                        className="w-full bg-panel-surface border border-panel-border focus:border-[var(--panel-accent)]/40 rounded-xl py-2.5 px-3 text-panel-heading focus:outline-none text-sm transition-colors">
                                        <option value="">Sélectionner...</option>
                                        {MOTIFS.map(m => <option key={m} value={m}>{m}</option>)}
                                    </select>
                                </div>

                                {form.motif === 'Autre' && (
                                    <div>
                                        <label className="text-xs font-medium text-panel-muted   block mb-1.5">Précisez *</label>
                                        <input aria-label="Précisez" type="text" required value={form.motifCustom}
                                            onChange={e => setForm(f => ({ ...f, motifCustom: e.target.value }))}
                                            placeholder="Décrivez votre motif..."
                                            className="w-full bg-panel-surface border border-panel-border focus:border-[var(--panel-accent)]/40 rounded-xl py-2.5 px-3 text-panel-heading placeholder:text-panel-faint focus:outline-none text-sm transition-colors" />
                                    </div>
                                )}

                                <div>
                                    <label className="text-xs font-medium text-panel-muted   block mb-1.5">Notes (optionnel)</label>
                                    <textarea aria-label="Notes (optionnel)" rows={2} value={form.notes} onChange={e => setForm(f => ({ ...f, notes: e.target.value }))}
                                        placeholder="Informations complémentaires..."
                                        className="w-full bg-panel-surface border border-panel-border focus:border-[var(--panel-accent)]/40 rounded-xl py-2.5 px-3 text-panel-heading placeholder:text-panel-faint focus:outline-none text-sm resize-none transition-colors" />
                                </div>

                                <div className="flex gap-3 pt-1">
                                    <button type="button" onClick={() => setShowForm(false)}
                                        className="flex-1 h-10 rounded-xl border border-panel-border text-panel-muted text-sm font-medium hover:border-panel-border-strong transition-colors">
                                        Annuler
                                    </button>
                                    <motion.button type="submit" disabled={sending} whileHover={{ scale: 1.01 }} whileTap={{ scale: 0.98 }}
                                        className="flex-1 h-10 rounded-xl bg-panel-action text-panel-on-action font-medium text-sm flex items-center justify-center gap-2 disabled:opacity-50">
                                        {sending ? <Loader2 className="animate-spin" size={15} /> : <><Calendar size={13} /> Envoyer la demande</>}
                                    </motion.button>
                                </div>
                            </form>
                        </motion.div>
                    </motion.div>
                )}
            </AnimatePresence>
        </div>
    )
}

function RdvCard({ rdv, onCancel }: { rdv: Rdv; onCancel?: (id: string) => void }) {
    const type = TYPE_LABELS[rdv.type] || TYPE_LABELS.visio
    const statut = STATUT_LABELS[rdv.statut] || STATUT_LABELS.en_attente
    const dateObj = new Date(rdv.date)
    const isUpcoming = rdv.statut !== 'annule' && rdv.statut !== 'termine'
    // Annulable seulement si à venir ET si le parent a fourni le callback
    // (les RDV passés n'en reçoivent pas).
    const annulable = isUpcoming && !!onCancel

    return (
        <div className={`bg-panel-surface border rounded-xl p-4 transition-colors ${isUpcoming ? 'border-panel-border hover:border-[var(--panel-accent)]/20' : 'border-panel-border opacity-60'}`}>
            <div className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-3">
                    <div className={`w-10 h-10 rounded-xl flex flex-col items-center justify-center flex-shrink-0 ${isUpcoming ? 'bg-[var(--panel-accent-soft)] border border-[var(--panel-accent)]/20' : 'bg-panel-badge border border-panel-border'}`}>
                        <span className={`text-lg font-medium leading-none ${isUpcoming ? 'text-[var(--panel-accent)]' : 'text-panel-faint'}`}>
                            {dateObj.getDate()}
                        </span>
                        <span className={`text-xs font-medium uppercase ${isUpcoming ? 'text-[var(--panel-accent)]/70' : 'text-panel-muted'}`}>
                            {dateObj.toLocaleDateString('fr-FR', { month: 'short' })}
                        </span>
                    </div>
                    <div>
                        <p className="font-medium text-panel-heading text-sm">{rdv.motif}</p>
                        <div className="flex items-center gap-3 mt-1">
                            <span className="flex items-center gap-1 text-xs text-panel-muted">
                                <Clock size={10} /> {rdv.heure}
                            </span>
                            <span className={`flex items-center gap-1 text-xs font-medium px-2 py-0.5 rounded-full border ${type.color}`}>
                                {type.icon} {type.label}
                            </span>
                        </div>
                        {rdv.notes && <p className="text-xs text-panel-faint mt-1">{rdv.notes}</p>}
                    </div>
                </div>
                <div className="flex flex-col items-end gap-2 flex-shrink-0">
                    <span className={`text-xs font-medium px-2 py-0.5 rounded-full border ${statut.color}`}>
                        {statut.label}
                    </span>
                    {annulable && (
                        <button
                            type="button"
                            onClick={() => onCancel!(rdv.id)}
                            className="text-xs font-medium text-panel-retard hover:text-panel-retard transition-colors"
                        >
                            Annuler
                        </button>
                    )}
                </div>
            </div>
        </div>
    )
}
