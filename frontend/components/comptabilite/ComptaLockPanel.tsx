'use client'

import { useState } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { Lock, LockOpen as Unlock, ShieldCheck, Warning as AlertTriangle, CheckCircle as CheckCircle2, X } from '@phosphor-icons/react';
import { confirmer } from '@/components/panel/Retours'

export interface ClotureRow {
    id: string
    periode: string
    date_cloture: string
    cloture_par_nom: string | null
    total_encaisse: number
    total_depenses: number
    total_tva: number
    benefice_net: number
    total_commissions?: number | null
    benefice_net_final?: number | null
    nb_documents: number
    nb_paiements: number
    nb_depenses: number
    notes: string | null
    hash_integrite: string | null
    status?: string | null              // 'closed' | 'reopened'
    reopened_at?: string | null
    reopened_par_nom?: string | null
    reopen_count?: number | null
}

interface Props {
    /** Période actuellement sélectionnée (ex: '2026-04') */
    currentPeriod: string
    /** true si c'est un mois précis (format YYYY-MM), false sinon */
    isMonthPeriod: boolean
    /** Libellé lisible de la période */
    periodLabel: string
    /** Liste des clôtures mensuelles (de l'API /api/admin/comptabilite) */
    clotures: ClotureRow[]
    /** Totaux calculés pour la période (affichés dans le modal de confirmation) */
    snapshot: {
        totalEncaisse: number
        totalDepenses: number
        beneficeNet: number
        nbDocuments: number
        nbPaiements: number
        nbDepenses: number
    }
    /** Callback appelé après clôture/réouverture réussie (pour refetch) */
    onChange: () => void
    /** Formateur de montants */
    fmt: (n: number) => string
}

export default function ComptaLockPanel({
    currentPeriod, isMonthPeriod, periodLabel, clotures, snapshot, onChange, fmt,
}: Props) {
    const [showConfirm, setShowConfirm] = useState(false)
    const [notes, setNotes] = useState('')
    const [saving, setSaving] = useState(false)
    const [error, setError] = useState<string | null>(null)

    const cloture = clotures.find(c => c.periode === currentPeriod)
    const isReopened = !!cloture && (cloture.status ?? 'closed') === 'reopened'
    const isLocked = !!cloture && !isReopened
    const canClose = isMonthPeriod && !isLocked         // inclut la re-clôture d'une période rouverte
    const canReopen = isMonthPeriod && isLocked

    const doClose = async () => {
        setSaving(true); setError(null)
        try {
            const res = await fetch('/api/admin/comptabilite/cloture', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ periode: currentPeriod, notes: notes || null }),
            })
            const body = await res.json()
            if (!res.ok) throw new Error(body.error || 'Erreur lors de la clôture')
            setShowConfirm(false)
            setNotes('')
            onChange()
        } catch (e) {
            setError(e instanceof Error ? e.message : 'Erreur inconnue')
        } finally {
            setSaving(false)
        }
    }

    const doReopen = async () => {
        if (!await confirmer(`Rouvrir la période ${periodLabel} ?\n\nLe verrou est levé et les modifications redeviennent possibles. Le snapshot et le hash d'origine sont conservés ; la réouverture est tracée dans le journal d'audit.`)) return
        setSaving(true); setError(null)
        try {
            const res = await fetch(`/api/admin/comptabilite/cloture?periode=${currentPeriod}`, { method: 'DELETE' })
            const body = await res.json()
            if (!res.ok) throw new Error(body.error || 'Erreur lors de la réouverture')
            onChange()
        } catch (e) {
            setError(e instanceof Error ? e.message : 'Erreur inconnue')
        } finally {
            setSaving(false)
        }
    }

    if (!isMonthPeriod && !isLocked) return null

    return (
        <>
            {/* Bandeau verrou si période clôturée */}
            {isLocked && cloture && (
                <div className="    border border-panel-border-strong rounded-xl p-5 flex flex-col md:flex-row items-start md:items-center gap-4">
                    <div className="flex items-center gap-3">
                        <div className="w-11 h-11 rounded-xl bg-panel-accent-soft flex items-center justify-center shrink-0">
                            <ShieldCheck className="w-6 h-6 text-panel-heading" />
                        </div>
                        <div>
                            <p className="text-xs font-medium   text-panel-accent">Période clôturée & verrouillée</p>
                            <p className="text-panel-heading font-medium mt-0.5">{periodLabel}</p>
                            <p className="text-xs text-panel-muted mt-0.5">
                                Clôturée le {new Date(cloture.date_cloture).toLocaleString('fr-FR')}
                                {cloture.cloture_par_nom ? ` par ${cloture.cloture_par_nom}` : ''}
                                {' · '}Hash {cloture.hash_integrite?.slice(0, 10)}…
                            </p>
                        </div>
                    </div>
                    <div className="flex-1 grid grid-cols-3 md:grid-cols-5 gap-3 text-xs">
                        <div><p className="text-panel-muted">Encaissé</p><p className="text-panel-heading font-medium text-xs">{fmt(cloture.total_encaisse)}</p></div>
                        <div><p className="text-panel-muted">Dépenses</p><p className="text-panel-retard font-medium text-xs">{fmt(cloture.total_depenses)}</p></div>
                        <div><p className="text-panel-muted">Bénéfice net</p><p className={`font-medium text-xs ${cloture.benefice_net >= 0 ? 'text-panel-accent' : 'text-panel-retard'}`}>{fmt(cloture.benefice_net)}</p></div>
                        {cloture.total_commissions != null && (
                            <div><p className="text-panel-muted">Commissions</p><p className="text-panel-accent font-medium text-xs">− {fmt(cloture.total_commissions)}</p></div>
                        )}
                        {cloture.benefice_net_final != null && (
                            <div><p className="text-panel-muted">Net final</p><p className={`font-medium text-xs ${cloture.benefice_net_final >= 0 ? 'text-panel-accent' : 'text-panel-retard'}`}>{fmt(cloture.benefice_net_final)}</p></div>
                        )}
                    </div>
                    {canReopen && (
                        <button
                            type="button"
                            onClick={doReopen}
                            disabled={saving}
                            className="flex items-center gap-2 bg-panel-surface border border-panel-border text-panel-text hover:bg-panel-hover font-medium text-xs px-4 py-2.5 rounded-xl transition-colors disabled:opacity-50"
                        >
                            <Unlock size={12} /> Rouvrir
                        </button>
                    )}
                </div>
            )}

            {/* Bandeau période ROUVERTE (verrou levé, en attente de reclôture) */}
            {isReopened && cloture && (
                <div className="    border border-panel-border rounded-xl p-5 flex flex-col md:flex-row items-start md:items-center gap-4 mb-3">
                    <div className="flex items-center gap-3">
                        <div className="w-11 h-11 rounded-xl bg-panel-badge flex items-center justify-center shrink-0">
                            <Unlock className="w-6 h-6 text-panel-retard" />
                        </div>
                        <div>
                            <p className="text-xs font-medium   text-panel-retard">Période rouverte : verrou levé</p>
                            <p className="text-panel-heading font-medium mt-0.5">{periodLabel}</p>
                            <p className="text-xs text-panel-muted mt-0.5">
                                Rouverte{cloture.reopened_at ? ` le ${new Date(cloture.reopened_at).toLocaleString('fr-FR')}` : ''}
                                {cloture.reopened_par_nom ? ` par ${cloture.reopened_par_nom}` : ''}
                                {cloture.reopen_count ? ` · ${cloture.reopen_count} réouverture${cloture.reopen_count > 1 ? 's' : ''}` : ''}
                                {' · '}Reclôturez après vérification (l’écart d’empreinte sera tracé).
                            </p>
                        </div>
                    </div>
                </div>
            )}

            {/* Bouton clôturer / reclôturer (période non verrouillée) */}
            {canClose && (
                <div className="bg-panel-surface border border-panel-border rounded-xl p-4 flex flex-wrap items-center gap-4">
                    <div className="w-10 h-10 rounded-xl bg-panel-badge flex items-center justify-center shrink-0">
                        <Lock className="w-5 h-5 text-panel-accent" />
                    </div>
                    <div className="flex-1 min-w-[14rem]">
                        <p className="text-xs font-medium   text-panel-muted">{isReopened ? 'Reclôture mensuelle' : 'Clôture mensuelle'}</p>
                        <p className="text-panel-heading text-sm mt-0.5">
                            {isReopened ? 'Refermer' : 'Verrouiller'} <strong>{periodLabel}</strong> après {isReopened ? 'vérification des corrections' : 'exportation du rapport comptable'}.
                        </p>
                        <p className="text-xs text-panel-faint mt-0.5">
                            Plus aucune écriture (paiement, dépense, facture) ne pourra être modifiée pour ce mois.
                        </p>
                    </div>
                    <button
                        type="button"
                        onClick={() => setShowConfirm(true)}
                        className="flex items-center gap-2 bg-panel-action text-panel-on-action hover:bg-panel-action-hover font-medium text-xs px-4 py-2.5 rounded-xl transition-colors"
                    >
                        <Lock size={12} /> {isReopened ? 'Reclôturer la période' : 'Clôturer la période'}
                    </button>
                </div>
            )}

            {/* Modal confirmation */}
            <AnimatePresence>
                {showConfirm && (
                    <motion.div
                        initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
                        className="fixed inset-0 bg-[var(--panel-overlay)]  z-50 flex items-center justify-center p-4"
                        onClick={() => !saving && setShowConfirm(false)}
                    >
                        <motion.div
                            initial={{ scale: 0.92, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.92, opacity: 0 }}
                            className="bg-panel-surface border border-panel-border rounded-xl p-6 max-w-xl w-full"
                            onClick={e => e.stopPropagation()}
                        >
                            <div className="flex items-start justify-between mb-4">
                                <div className="flex items-center gap-3">
                                    <div className="w-11 h-11 rounded-xl bg-panel-badge flex items-center justify-center">
                                        <AlertTriangle className="w-6 h-6 text-panel-accent" />
                                    </div>
                                    <div>
                                        <h3 className="text-lg font-medium text-panel-heading">Clôturer {periodLabel} ?</h3>
                                        <p className="text-xs text-panel-muted mt-0.5">Cette action est réversible mais tracée.</p>
                                    </div>
                                </div>
                                <button type="button" title="Fermer" onClick={() => !saving && setShowConfirm(false)} className="text-panel-muted hover:text-panel-heading"><X size={20} /></button>
                            </div>

                            <div className="bg-panel-surface border border-panel-border rounded-xl p-4 mb-4 grid grid-cols-2 md:grid-cols-3 gap-3 text-xs">
                                <div><p className="text-panel-muted">Documents</p><p className="text-panel-heading font-medium">{snapshot.nbDocuments}</p></div>
                                <div><p className="text-panel-muted">Paiements</p><p className="text-panel-heading font-medium">{snapshot.nbPaiements}</p></div>
                                <div><p className="text-panel-muted">Dépenses</p><p className="text-panel-heading font-medium">{snapshot.nbDepenses}</p></div>
                                <div><p className="text-panel-muted">Encaissé</p><p className="text-panel-accent font-medium">{fmt(snapshot.totalEncaisse)}</p></div>
                                <div><p className="text-panel-muted">Dépenses</p><p className="text-panel-retard font-medium">{fmt(snapshot.totalDepenses)}</p></div>
                                <div><p className="text-panel-muted">Bénéfice net</p><p className={`font-medium ${snapshot.beneficeNet >= 0 ? 'text-panel-accent' : 'text-panel-retard'}`}>{fmt(snapshot.beneficeNet)}</p></div>
                            </div>

                            <label className="block mb-4">
                                <span className="text-xs font-medium   text-panel-muted block mb-1.5">Notes (optionnel)</span>
                                <textarea
                                    value={notes}
                                    onChange={e => setNotes(e.target.value)}
                                    rows={3}
                                    placeholder="Rapport transmis au comptable le…, fichier archivé dans…"
                                    className="w-full bg-panel-surface border border-panel-border rounded-xl px-3 py-2 text-sm text-panel-heading placeholder:text-panel-faint outline-none focus:border-panel-accent resize-none"
                                />
                            </label>

                            <div className="bg-panel-surface border border-panel-border-strong rounded-xl p-3 mb-4 flex gap-2">
                                <AlertTriangle size={14} className="text-panel-accent shrink-0 mt-0.5" />
                                <p className="text-xs text-panel-text leading-relaxed">
                                    Après clôture, toute tentative de modification (ajout de paiement, édition de facture, suppression de dépense)
                                    <strong className="text-panel-heading"> sur ce mois </strong>
                                    sera <strong className="text-panel-accent">refusée</strong> par la base de données.
                                    Un snapshot SHA-256 sera calculé pour détecter toute altération ultérieure.
                                </p>
                            </div>

                            {error && (
                                <p className="text-xs text-panel-retard mb-3 bg-panel-badge border border-panel-border rounded-lg px-3 py-2">{error}</p>
                            )}

                            <div className="flex gap-3">
                                <button type="button" onClick={() => setShowConfirm(false)} disabled={saving}
                                    className="flex-1 bg-panel-surface border border-panel-border text-panel-text hover:bg-panel-hover font-medium text-xs px-4 py-2.5 rounded-xl transition-colors disabled:opacity-50">
                                    Annuler
                                </button>
                                <button type="button" onClick={doClose} disabled={saving}
                                    className="flex-1 flex items-center justify-center gap-2 bg-panel-action text-panel-on-action hover:bg-panel-action-hover font-medium text-xs px-4 py-2.5 rounded-xl transition-colors disabled:opacity-50">
                                    {saving ? (
                                        <div className="w-3.5 h-3.5 border-2 border-panel-border border-t-transparent rounded-full animate-spin" />
                                    ) : <CheckCircle2 size={14} />}
                                    Confirmer la clôture
                                </button>
                            </div>
                        </motion.div>
                    </motion.div>
                )}
            </AnimatePresence>
        </>
    )
}
