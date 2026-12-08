'use client'

/**
 * Prospects logement — la page qui manquait.
 *
 * `logement_leads` était alimentée par le site et l'application, plus un email
 * vers SIMAU, mais AUCUN écran ne l'affichait : les prospects n'apparaissaient
 * nulle part dans les panels. On les liste ici, avec leur avancement.
 *
 * Lecture via /api/logements/leads, protégée par requireLogementManager
 * (admins + agent nommément habilité). L'espace agent réutilise ce composant.
 */

import { useCallback, useEffect, useMemo, useState } from 'react'
import { motion } from 'framer-motion'
import {
    Users, CircleNotch as Loader2, Envelope as Mail, Phone, MapPin,
    CheckCircle as CheckCircle2, PaperPlaneTilt as Send, House as Home,
    MagnifyingGlass as Search, Globe,
} from '@phosphor-icons/react'

interface Lead {
    id: string
    logement_id: string | null
    logement_nom: string | null
    programme: string | null
    nom: string | null
    prenom: string | null
    email: string | null
    telephone: string | null
    pays_residence: string | null
    diaspora: boolean | null
    formule_souhaitee: string | null
    message: string | null
    statut: string
    transmis_simau: boolean
    created_at: string
}

const STATUTS: Array<{ v: string; l: string; cls: string }> = [
    { v: 'nouveau', l: 'Nouveau', cls: 'bg-panel-badge text-panel-muted border-panel-border-strong' },
    { v: 'transmis', l: 'Transmis à SIMAU', cls: 'bg-panel-badge text-panel-muted border-panel-border' },
    { v: 'traite', l: 'Traité', cls: 'bg-panel-accent-soft text-panel-accent border-panel-border-strong' },
]

const dateFr = (iso: string) =>
    new Date(iso).toLocaleString('fr-FR', { dateStyle: 'medium', timeStyle: 'short' })

export default function LogementProspects() {
    const [leads, setLeads] = useState<Lead[]>([])
    const [loading, setLoading] = useState(true)
    const [error, setError] = useState('')
    const [filtre, setFiltre] = useState<string>('all')
    const [recherche, setRecherche] = useState('')
    const [busyId, setBusyId] = useState<string | null>(null)

    const charger = useCallback(async () => {
        setLoading(true); setError('')
        try {
            const res = await fetch('/api/logements/leads')
            const json = await res.json()
            if (!res.ok) throw new Error(json?.error || 'Chargement impossible.')
            setLeads(Array.isArray(json.leads) ? json.leads : [])
        } catch (e) {
            setError(e instanceof Error ? e.message : 'Chargement impossible.')
        } finally {
            setLoading(false)
        }
    }, [])

    useEffect(() => { charger() }, [charger])

    const changerStatut = async (id: string, statut: string) => {
        setBusyId(id)
        // Optimiste : l'utilisateur voit l'effet immédiatement.
        setLeads(prev => prev.map(l => (l.id === id
            ? { ...l, statut, transmis_simau: statut === 'transmis' ? true : l.transmis_simau }
            : l)))
        try {
            const res = await fetch('/api/logements/leads', {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ id, statut }),
            })
            if (!res.ok) throw new Error()
        } catch {
            await charger() // rollback par rechargement : l'état réel gagne
        } finally {
            setBusyId(null)
        }
    }

    const visibles = useMemo(() => {
        const q = recherche.trim().toLowerCase()
        return leads.filter(l => {
            if (filtre !== 'all' && l.statut !== filtre) return false
            if (!q) return true
            return [l.nom, l.prenom, l.email, l.telephone, l.logement_nom, l.pays_residence]
                .some(v => (v || '').toLowerCase().includes(q))
        })
    }, [leads, filtre, recherche])

    const compte = (v: string) => leads.filter(l => l.statut === v).length

    return (
        <div className="max-w-6xl mx-auto">
            {/* En-tête */}
            <div className="flex flex-wrap items-center justify-between gap-4 mb-8">
                <div className="flex items-center gap-3">
                    <div className="w-11 h-11 rounded-2xl bg-panel-accent-soft flex items-center justify-center text-panel-accent"><Users size={20} /></div>
                    <div>
                        <h1 className="text-[28px] leading-[34px] font-medium tracking-[-0.01em] text-panel-heading">Prospects logement</h1>
                        <p className="text-sm text-[var(--panel-text-muted)]">
                            {leads.length} demande{leads.length > 1 ? 's' : ''} · {compte('nouveau')} à traiter
                        </p>
                    </div>
                </div>
                <div className="flex items-center gap-2">
                    <div className="relative">
                        <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--panel-text-muted)]" />
                        <input aria-label="Nom, email, ville…"
                            value={recherche}
                            onChange={e => setRecherche(e.target.value)}
                            placeholder="Nom, email, ville…"
                            className="rounded-xl border border-[var(--panel-border)] bg-[var(--panel-surface)] py-2 pl-9 pr-3 text-sm text-[var(--panel-text-heading)] outline-none focus:border-panel-accent w-56"
                        />
                    </div>
                    {[{ v: 'all', l: 'Tous' }, ...STATUTS].map(f => (
                        <button
                            key={f.v}
                            onClick={() => setFiltre(f.v)}
                            className={`rounded-xl px-3 py-2 text-xs font-medium transition-colors ${filtre === f.v
                                ? 'bg-panel-action text-panel-on-action'
                                : 'bg-[var(--panel-surface-alt)] text-[var(--panel-text)] hover:bg-[var(--panel-surface-hover)]'}`}
                        >
                            {f.l}{f.v !== 'all' ? ` (${compte(f.v)})` : ''}
                        </button>
                    ))}
                </div>
            </div>

            {loading ? (
                <div className="flex justify-center py-24"><Loader2 className="w-8 h-8 animate-spin text-panel-accent" /></div>
            ) : error ? (
                <div className="rounded-xl border border-panel-border-strong bg-[var(--panel-danger)] p-6 text-center">
                    <p className="font-semibold text-panel-retard">{error}</p>
                    <button onClick={charger} className="mt-3 rounded-xl bg-[var(--panel-danger)] px-4 py-2 text-sm font-medium text-panel-on-action">Réessayer</button>
                </div>
            ) : visibles.length === 0 ? (
                <div className="py-24 text-center text-[var(--panel-text-muted)]">
                    <Home size={40} className="mx-auto mb-3 opacity-40" />
                    <p className="font-semibold text-[var(--panel-text-muted)]">
                        {leads.length === 0
                            ? 'Aucun prospect pour le moment.'
                            : 'Aucun prospect ne correspond à ce filtre.'}
                    </p>
                </div>
            ) : (
                <div className="space-y-3">
                    {visibles.map((l, i) => {
                        const st = STATUTS.find(s => s.v === l.statut) || STATUTS[0]
                        return (
                            <motion.div
                                key={l.id}
                                initial={{ opacity: 0, y: 8 }}
                                animate={{ opacity: 1, y: 0 }}
                                transition={{ delay: Math.min(i * 0.03, 0.3) }}
                                className="rounded-xl border border-[var(--panel-border)] bg-[var(--panel-surface)] p-5 shadow-[0_8px_24px_-16px_rgba(15,23,42,0.3)]"
                            >
                                <div className="flex flex-wrap items-start justify-between gap-3">
                                    <div className="min-w-0">
                                        <div className="flex items-center gap-2 flex-wrap">
                                            <h2 className="font-medium text-[var(--panel-text-heading)]">
                                                {[l.prenom, l.nom].filter(Boolean).join(' ') || 'Sans nom'}
                                            </h2>
                                            <span className={`rounded-full border px-2 py-0.5 text-xs font-medium   ${st.cls}`}>
                                                {st.l}
                                            </span>
                                            {l.diaspora && (
                                                <span className="inline-flex items-center gap-1 rounded-full border border-[var(--panel-border)] bg-[var(--panel-surface-alt)] px-2 py-0.5 text-xs font-medium text-[var(--panel-text)]">
                                                    <Globe size={10} /> Diaspora
                                                </span>
                                            )}
                                        </div>
                                        <p className="mt-1 text-xs text-[var(--panel-text-muted)]">{dateFr(l.created_at)}</p>
                                    </div>
                                    <div className="flex items-center gap-2">
                                        {STATUTS.map(s => (
                                            <button
                                                key={s.v}
                                                onClick={() => changerStatut(l.id, s.v)}
                                                disabled={busyId === l.id || l.statut === s.v}
                                                className={`rounded-xl px-3 py-1.5 text-xs font-medium transition-colors ${l.statut === s.v
                                                    ? 'bg-panel-action text-panel-on-action'
                                                    : 'bg-[var(--panel-surface-alt)] text-[var(--panel-text)] hover:bg-[var(--panel-surface-hover)] disabled:opacity-50'}`}
                                            >
                                                {s.v === 'transmis' ? <Send size={12} className="inline" /> : s.v === 'traite' ? <CheckCircle2 size={12} className="inline" /> : null} {s.l}
                                            </button>
                                        ))}
                                    </div>
                                </div>

                                <div className="mt-4 grid gap-2 sm:grid-cols-2">
                                    {l.logement_nom && (
                                        <p className="flex items-center gap-2 text-sm text-[var(--panel-text)]">
                                            <Home size={14} className="text-panel-accent" />
                                            <span className="font-semibold">{l.logement_nom}</span>
                                            {l.programme && <span className="text-xs text-[var(--panel-text-muted)]">({l.programme})</span>}
                                        </p>
                                    )}
                                    {l.formule_souhaitee && (
                                        <p className="text-sm text-[var(--panel-text)]">
                                            <span className="text-xs font-medium   text-[var(--panel-text-muted)]">Formule : </span>
                                            {l.formule_souhaitee}
                                        </p>
                                    )}
                                    {l.email && (
                                        <a href={`mailto:${l.email}`} className="flex items-center gap-2 text-sm text-[var(--panel-text)] hover:text-panel-accent">
                                            <Mail size={14} className="text-[var(--panel-text-muted)]" /> {l.email}
                                        </a>
                                    )}
                                    {l.telephone && (
                                        <a href={`tel:${l.telephone}`} className="flex items-center gap-2 text-sm text-[var(--panel-text)] hover:text-panel-accent">
                                            <Phone size={14} className="text-[var(--panel-text-muted)]" /> {l.telephone}
                                        </a>
                                    )}
                                    {l.pays_residence && (
                                        <p className="flex items-center gap-2 text-sm text-[var(--panel-text)]">
                                            <MapPin size={14} className="text-[var(--panel-text-muted)]" /> {l.pays_residence}
                                        </p>
                                    )}
                                </div>

                                {l.message && (
                                    <p className="mt-3 rounded-xl bg-[var(--panel-surface-alt)] p-3 text-sm text-[var(--panel-text)] whitespace-pre-wrap">{l.message}</p>
                                )}
                            </motion.div>
                        )
                    })}
                </div>
            )}
        </div>
    )
}
