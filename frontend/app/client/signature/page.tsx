'use client'

import { useState, useEffect, useCallback } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import Image from 'next/image'
import { PencilLine as PenLine, Trash as Trash2, CheckCircle as CheckCircle2, WarningCircle as AlertCircle, CircleNotch as Loader2, Shield, Lightning as Zap, Bell, BellSlash as BellOff, Clock, FileText, FileText as FileSignature, ClockCounterClockwise as History, GearSix as Settings2, ArrowClockwise as RefreshCw, Lock } from '@phosphor-icons/react';
import SignaturePad from '@/components/client/SignaturePad'
import { cn } from '@/lib/utils'

// ─── Types ────────────────────────────────────────────────────────────────────

type AutoSign = 'ask' | 'auto' | 'never'

interface SignatureRecord {
    id: string
    client_id: string
    signature_data: string
    auto_sign: AutoSign
    created_at: string
    updated_at: string
}

interface Toast { id: number; type: 'success' | 'error' | 'info'; msg: string }

// ─── Auto-sign options ────────────────────────────────────────────────────────

const AUTO_SIGN_OPTIONS: { value: AutoSign; label: string; desc: string; icon: React.ComponentType<{ size?: number; className?: string }>; color: string }[] = [
    {
        value: 'ask',
        label: 'Me demander à chaque fois',
        desc: 'Une confirmation vous sera demandée avant chaque apposition',
        icon: Bell,
        color: 'text-panel-accent',
    },
    {
        value: 'auto',
        label: 'Apposer automatiquement',
        desc: 'Votre signature est apposée dès que vous approuvez un document',
        icon: Zap,
        color: 'text-panel-accent',
    },
    {
        value: 'never',
        label: 'Ne jamais signer automatiquement',
        desc: 'Votre signature ne sera jamais apposée sur les documents',
        icon: BellOff,
        color: 'text-panel-muted',
    },
]

// ─── Component ────────────────────────────────────────────────────────────────

export default function ClientSignaturePage() {
    const [signature, setSignature] = useState<SignatureRecord | null>(null)
    const [loading, setLoading]     = useState(true)
    const [saving, setSaving]       = useState(false)
    const [deleting, setDeleting]   = useState(false)
    const [toasts, setToasts]       = useState<Toast[]>([])
    const [tab, setTab]             = useState<'signature' | 'settings' | 'history'>('signature')
    const [showDraw, setShowDraw]   = useState(false)
    const [confirmDelete, setConfirmDelete] = useState(false)
    const [autoSign, setAutoSign]   = useState<AutoSign>('ask')
    const [savingSettings, setSavingSettings] = useState(false)

    const toast = useCallback((msg: string, type: Toast['type'] = 'success') => {
        const id = Date.now()
        setToasts(p => [...p, { id, type, msg }])
        setTimeout(() => setToasts(p => p.filter(t => t.id !== id)), 4500)
    }, [])

    const fetchSignature = useCallback(async () => {
        setLoading(true)
        try {
            const res  = await fetch('/api/client/signature')
            const data = await res.json()
            if (!res.ok) throw new Error(data.error)
            setSignature(data.signature)
            if (data.signature) setAutoSign(data.signature.auto_sign || 'ask')
        } catch (e) {
            toast(e instanceof Error ? e.message : 'Erreur de chargement', 'error')
        } finally {
            setLoading(false)
        }
    }, [toast])

    useEffect(() => { fetchSignature() }, [fetchSignature])

    // Save drawn signature
    const handleSave = async (dataUrl: string) => {
        setSaving(true)
        try {
            const res = await fetch('/api/client/signature', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ signature_data: dataUrl, auto_sign: autoSign }),
            })
            const data = await res.json()
            if (!res.ok) throw new Error(data.error)
            setSignature(data.signature)
            setShowDraw(false)
            toast(' Signature enregistrée avec succès')
        } catch (e) {
            toast(e instanceof Error ? e.message : 'Erreur lors de l\'enregistrement', 'error')
        } finally {
            setSaving(false)
        }
    }

    // Save settings only
    const handleSaveSettings = async () => {
        setSavingSettings(true)
        try {
            const res = await fetch('/api/client/signature', {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ auto_sign: autoSign }),
            })
            const data = await res.json()
            if (!res.ok) throw new Error(data.error)
            setSignature(p => p ? { ...p, auto_sign: data.signature.auto_sign } : null)
            toast('Préférences mises à jour')
        } catch (e) {
            toast(e instanceof Error ? e.message : 'Erreur', 'error')
        } finally {
            setSavingSettings(false)
        }
    }

    // Delete signature
    const handleDelete = async () => {
        setDeleting(true)
        try {
            const res = await fetch('/api/client/signature', { method: 'DELETE' })
            if (!res.ok) throw new Error((await res.json()).error)
            setSignature(null)
            setConfirmDelete(false)
            setShowDraw(false)
            toast('Signature supprimée')
        } catch (e) {
            toast(e instanceof Error ? e.message : 'Erreur', 'error')
        } finally {
            setDeleting(false)
        }
    }

    const fmtDate = (iso: string) => {
        if (!iso) return '-'
        const d = new Date(iso)
        return isNaN(d.getTime()) ? '-' : d.toLocaleDateString('fr-FR', { day: '2-digit', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' })
    }

    return (
        <div className="max-w-2xl mx-auto space-y-6 pb-12">
            {/* Toasts */}
            <div className="fixed top-4 right-4 z-[999] flex flex-col gap-2 pointer-events-none">
                <AnimatePresence>
                    {toasts.map(t => (
                        <motion.div key={t.id}
                            initial={{ opacity: 0, x: 40 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: 40 }}
                            className={cn(
                                'px-4 py-3 rounded-2xl text-sm font-medium shadow-2xl',
                                t.type === 'success' ? 'bg-panel-action text-panel-on-action' :
                                t.type === 'error'   ? 'bg-[var(--panel-danger)] text-panel-on-action' :
                                'bg-panel-surface text-panel-heading border border-panel-border'
                            )}
                        >
                            {t.msg}
                        </motion.div>
                    ))}
                </AnimatePresence>
            </div>

            {/* ── Header ── */}
            <div className="flex items-start justify-between gap-4">
                <div>
                    <div className="flex items-center gap-2 mb-1">
                        <div className="bg-panel-action w-8 h-8 rounded-xl    flex items-center justify-center shadow-lg">
                            <FileSignature size={16} className="text-panel-on-action" />
                        </div>
                        <h1 className="text-[28px] leading-[34px] font-medium tracking-[-0.01em] text-panel-heading">Ma signature</h1>
                    </div>
                    <p className="text-[13px] text-panel-muted ml-10">
                        Apposée automatiquement sur vos devis et factures approuvés
                    </p>
                </div>
                <button type="button" onClick={fetchSignature} title="Actualiser"
                    className="p-2.5 rounded-xl bg-panel-surface border border-panel-border text-panel-muted hover:text-panel-heading transition-colors flex-shrink-0">
                    <RefreshCw size={15} className={loading ? 'animate-spin' : ''} />
                </button>
            </div>

            {/* ── Security notice ── */}
            <div className="flex items-start gap-3 p-4 bg-[var(--panel-accent-soft)] border border-[var(--panel-accent)]/15 rounded-xl">
                <Lock size={15} className="text-[var(--panel-accent)] flex-shrink-0 mt-0.5" />
                <p className="text-[12px] text-[var(--panel-accent)] leading-relaxed">
                    Votre signature est <strong>chiffrée et stockée de façon sécurisée</strong>. Elle ne sera jamais partagée
                    et ne sera apposée que sur des documents dont vous avez explicitement confirmé l&apos;approbation.
                </p>
            </div>

            {/* ── Tabs ── */}
            <div className="flex bg-panel-surface border border-panel-border rounded-xl p-1 gap-1">
                {([
                    { key: 'signature', label: 'Ma signature', icon: PenLine },
                    { key: 'settings',  label: 'Préférences', icon: Settings2 },
                    { key: 'history',   label: 'Historique',  icon: History },
                ] as const).map(t => (
                    <button key={t.key} type="button" onClick={() => setTab(t.key)} aria-label={t.label} aria-pressed={tab === t.key}
                        className={cn(
                            'flex-1 flex items-center justify-center gap-2 py-2.5 rounded-xl text-[12px] font-medium transition-colors',
                            tab === t.key
                                ? 'bg-panel-surface text-panel-heading shadow-sm border border-panel-border'
                                : 'text-panel-muted hover:text-panel-text'
                        )}>
                        <t.icon size={13} />
                        <span>{t.label}</span>
                    </button>
                ))}
            </div>

            {/* ── Tab: Signature ── */}
            {tab === 'signature' && (
                <AnimatePresence mode="wait">
                    <motion.div key="sig-tab" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="space-y-4">
                        {loading ? (
                            <div className="flex items-center justify-center py-16">
                                <Loader2 size={24} className="animate-spin text-panel-accent" />
                            </div>
                        ) : signature ? (
                            /* ── Signature EXISTS ── */
                            <div className="space-y-4">
                                {/* Display card */}
                                <div className="bg-panel-surface border border-panel-border rounded-2xl overflow-hidden">
                                    {/* Cover */}
                                    <div className="relative h-36 bg-white flex items-center justify-center p-4">
                                        <Image
                                            src={signature.signature_data}
                                            alt="Ma signature"
                                            fill
                                            className="object-contain p-3"
                                            unoptimized
                                        />
                                        {/* Status badge */}
                                        <div className="absolute top-3 right-3 flex items-center gap-1.5 px-2.5 py-1 bg-panel-action rounded-full shadow-md">
                                            <CheckCircle2 size={10} className="text-panel-on-action" />
                                            <span className="text-xs font-medium text-panel-on-action  ">Enregistrée</span>
                                        </div>
                                    </div>
                                    {/* Info footer */}
                                    <div className="px-5 py-4 flex items-center justify-between gap-4">
                                        <div>
                                            <p className="text-panel-heading font-medium text-[13px]">Signature active</p>
                                            <div className="flex items-center gap-1.5 mt-0.5">
                                                <Clock size={10} className="text-panel-muted" />
                                                <p className="text-xs text-panel-muted">
                                                    {signature.updated_at !== signature.created_at ? 'Mise à jour' : 'Créée'} le {fmtDate(signature.updated_at || signature.created_at)}
                                                </p>
                                            </div>
                                        </div>
                                        <div className="flex items-center gap-2">
                                            <div className={cn('flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border text-xs font-medium',
                                                signature.auto_sign === 'auto'  ? 'bg-panel-accent-soft border-panel-border-strong text-panel-accent' :
                                                signature.auto_sign === 'never' ? 'bg-panel-badge border-panel-border text-panel-muted' :
                                                'bg-panel-badge border-panel-border-strong text-panel-accent'
                                            )}>
                                                {signature.auto_sign === 'auto'  ? <Zap size={10} />  :
                                                 signature.auto_sign === 'never' ? <BellOff size={10} /> : <Bell size={10} />}
                                                {signature.auto_sign === 'auto'  ? 'Automatique' :
                                                 signature.auto_sign === 'never' ? 'Désactivée'  : 'Sur demande'}
                                            </div>
                                        </div>
                                    </div>
                                </div>

                                {/* Actions */}
                                <div className="grid grid-cols-2 gap-3">
                                    <button type="button" onClick={() => setShowDraw(!showDraw)}
                                        className="flex items-center justify-center gap-2 py-3 rounded-xl bg-panel-surface border border-panel-border text-panel-text hover:text-panel-heading hover:bg-panel-hover transition-colors text-[13px] font-medium">
                                        <PenLine size={15} />
                                        Modifier la signature
                                    </button>
                                    <button type="button" onClick={() => setConfirmDelete(true)}
                                        className="flex items-center justify-center gap-2 py-3 rounded-xl bg-panel-surface border border-panel-border text-panel-retard hover:bg-[var(--panel-danger)] hover:text-panel-heading transition-colors text-[13px] font-medium">
                                        <Trash2 size={15} />
                                        Supprimer
                                    </button>
                                </div>

                                {/* Redraw pad */}
                                <AnimatePresence>
                                    {showDraw && (
                                        <motion.div
                                            initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }}
                                            exit={{ opacity: 0, height: 0 }} className="overflow-hidden"
                                        >
                                            <div className="bg-panel-surface border border-panel-border rounded-xl p-5 space-y-3">
                                                <p className="text-[12px] font-medium text-panel-muted  ">Nouvelle signature</p>
                                                {saving ? (
                                                    <div className="flex items-center justify-center h-40 gap-3 text-panel-muted">
                                                        <Loader2 size={18} className="animate-spin text-panel-accent" />
                                                        <span className="text-sm">Enregistrement...</span>
                                                    </div>
                                                ) : (
                                                    <SignaturePad onSave={handleSave} />
                                                )}
                                            </div>
                                        </motion.div>
                                    )}
                                </AnimatePresence>
                            </div>
                        ) : (
                            /* ── No signature yet ── */
                            <div className="space-y-4">
                                {/* Empty state */}
                                <div className="bg-panel-surface border-2 border-dashed border-panel-border rounded-xl p-8 text-center space-y-4">
                                    <div className="w-16 h-16 rounded-2xl    border border-panel-border-strong flex items-center justify-center mx-auto">
                                        <FileSignature size={28} className="text-panel-heading" />
                                    </div>
                                    <div>
                                        <h3 className="text-panel-heading font-medium text-lg mb-1">Aucune signature enregistrée</h3>
                                        <p className="text-[13px] text-panel-muted max-w-sm mx-auto">
                                            Dessinez votre signature une seule fois. Elle sera apposée automatiquement sur vos documents officiels.
                                        </p>
                                    </div>
                                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-left mt-4">
                                        {[
                                            { icon: Shield,      title: 'Sécurisée',       desc: 'Chiffrée et protégée' },
                                            { icon: Zap,         title: 'Automatique',     desc: 'Sur chaque document approuvé' },
                                            { icon: CheckCircle2, title: 'Légale',         desc: 'Valeur probatoire complète' },
                                        ].map(f => (
                                            <div key={f.title} className="flex items-start gap-2.5 p-3 bg-panel-surface rounded-xl border border-panel-border">
                                                <f.icon size={14} className="text-panel-accent mt-0.5 flex-shrink-0" />
                                                <div>
                                                    <p className="text-panel-heading font-medium text-[12px]">{f.title}</p>
                                                    <p className="text-panel-muted text-xs">{f.desc}</p>
                                                </div>
                                            </div>
                                        ))}
                                    </div>
                                </div>

                                {/* Draw pad */}
                                <div className="bg-panel-surface border border-panel-border rounded-xl p-5 space-y-3">
                                    <p className="text-[12px] font-medium text-panel-muted  ">Créez votre signature</p>
                                    {saving ? (
                                        <div className="flex items-center justify-center h-40 gap-3 text-panel-muted">
                                            <Loader2 size={18} className="animate-spin text-panel-accent" />
                                            <span className="text-sm">Enregistrement...</span>
                                        </div>
                                    ) : (
                                        <SignaturePad onSave={handleSave} />
                                    )}
                                </div>
                            </div>
                        )}
                    </motion.div>
                </AnimatePresence>
            )}

            {/* ── Tab: Settings ── */}
            {tab === 'settings' && (
                <AnimatePresence mode="wait">
                    <motion.div key="settings-tab" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="space-y-4">
                        {!signature ? (
                            <div className="flex items-center gap-3 p-4 bg-panel-surface border border-panel-border rounded-xl">
                                <AlertCircle size={15} className="text-panel-muted flex-shrink-0" />
                                <p className="text-[12px] text-panel-muted">
                                    Ces préférences s&apos;activent une fois que vous avez enregistré une signature.
                                </p>
                            </div>
                        ) : null}

                        <div className="bg-panel-surface border border-panel-border rounded-2xl overflow-hidden">
                            <div className="px-5 py-4 border-b border-panel-border">
                                <h3 className="text-panel-heading font-medium text-[14px]">Comportement à l&apos;approbation</h3>
                                <p className="text-xs text-panel-muted mt-0.5">Que faire quand vous approuvez un document ?</p>
                            </div>
                            <div className="p-3 space-y-2">
                                {AUTO_SIGN_OPTIONS.map(opt => (
                                    <button key={opt.value} type="button" onClick={() => setAutoSign(opt.value)}
                                        className={cn(
                                            'w-full flex items-center gap-4 p-4 rounded-xl border transition-colors text-left',
                                            autoSign === opt.value
                                                ? 'bg-panel-badge border-panel-border'
                                                : 'bg-transparent border-transparent hover:bg-panel-hover'
                                        )}>
                                        <div className={cn('w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0',
                                            autoSign === opt.value ? 'bg-panel-active' : 'bg-panel-badge')}>
                                            <opt.icon size={18} className={autoSign === opt.value ? opt.color : 'text-panel-faint'} />
                                        </div>
                                        <div className="flex-1 min-w-0">
                                            <p className={cn('font-medium text-[13px]', autoSign === opt.value ? 'text-panel-heading' : 'text-panel-muted')}>
                                                {opt.label}
                                            </p>
                                            <p className="text-xs text-panel-faint mt-0.5 leading-relaxed">{opt.desc}</p>
                                        </div>
                                        <div className={cn('w-5 h-5 rounded-full border-2 flex items-center justify-center flex-shrink-0 transition-colors',
                                            autoSign === opt.value ? 'border-panel-accent bg-panel-action' : 'border-panel-border')}>
                                            {autoSign === opt.value && <div className="w-2 h-2 rounded-full bg-white" />}
                                        </div>
                                    </button>
                                ))}
                            </div>
                        </div>

                        <button type="button" onClick={handleSaveSettings} disabled={savingSettings || !signature}
                            className="w-full flex items-center justify-center gap-2 py-3.5 rounded-2xl bg-panel-action text-panel-on-action font-medium text-[13px] hover:bg-panel-action-hover transition-colors disabled:opacity-40 shadow-lg ">
                            {savingSettings ? <Loader2 size={15} className="animate-spin" /> : <CheckCircle2 size={15} />}
                            Enregistrer les préférences
                        </button>
                    </motion.div>
                </AnimatePresence>
            )}

            {/* ── Tab: History ── */}
            {tab === 'history' && (
                <AnimatePresence mode="wait">
                    <motion.div key="history-tab" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}>
                        <div className="bg-panel-surface border border-panel-border rounded-2xl overflow-hidden">
                            <div className="px-5 py-4 border-b border-panel-border flex items-center gap-3">
                                <History size={16} className="text-panel-accent" />
                                <h3 className="text-panel-heading font-medium text-[14px]">Utilisation de la signature</h3>
                            </div>
                            <div className="p-5 flex flex-col items-center gap-4 text-center py-12">
                                <div className="w-12 h-12 rounded-2xl bg-panel-badge border border-panel-border flex items-center justify-center">
                                    <FileText size={20} className="text-panel-faint" />
                                </div>
                                <div>
                                    <p className="text-panel-muted font-medium text-sm">Historique disponible prochainement</p>
                                    <p className="text-panel-faint text-[12px] mt-1">
                                        Vous verrez ici la liste de tous les documents sur lesquels votre signature a été apposée.
                                    </p>
                                </div>
                            </div>
                        </div>
                    </motion.div>
                </AnimatePresence>
            )}

            {/* ── Delete Confirm Modal ── */}
            <AnimatePresence>
                {confirmDelete && (
                    <>
                        <motion.div
                            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
                            className="fixed inset-0 z-[200] bg-[var(--panel-overlay)] "
                            onClick={() => setConfirmDelete(false)}
                        />
                        <motion.div
                            initial={{ scale: 0.92, opacity: 0, y: 16 }} animate={{ scale: 1, opacity: 1, y: 0 }}
                            exit={{ scale: 0.92, opacity: 0, y: 16 }}
                            transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                            className="fixed inset-0 z-[201] flex items-center justify-center p-4 pointer-events-none"
                        >
                            <div className="bg-panel-surface border border-panel-border rounded-[24px] p-6 max-w-sm w-full shadow-2xl pointer-events-auto"
                                onClick={e => e.stopPropagation()}>
                                <div className="w-14 h-14 rounded-2xl bg-panel-badge border border-panel-border flex items-center justify-center mx-auto mb-4">
                                    <Trash2 size={24} className="text-panel-retard" />
                                </div>
                                <h3 className="text-panel-heading font-medium text-center text-base mb-2">Supprimer ma signature ?</h3>
                                <p className="text-panel-muted text-center text-[13px] mb-6 leading-relaxed">
                                    Cette action est irréversible. Votre signature sera supprimée définitivement et ne sera plus apposée sur vos documents.
                                </p>
                                <div className="flex gap-3">
                                    <button type="button" onClick={() => setConfirmDelete(false)}
                                        className="flex-1 py-3 rounded-xl border border-panel-border text-panel-muted hover:text-panel-heading transition-colors font-medium text-sm">
                                        Annuler
                                    </button>
                                    <button type="button" onClick={handleDelete} disabled={deleting}
                                        className="flex-1 flex items-center justify-center gap-2 py-3 rounded-2xl bg-[var(--panel-danger)] text-panel-on-action font-medium text-sm hover:bg-[var(--panel-danger)] transition-colors disabled:opacity-50">
                                        {deleting ? <Loader2 size={15} className="animate-spin" /> : <Trash2 size={15} />}
                                        Supprimer
                                    </button>
                                </div>
                            </div>
                        </motion.div>
                    </>
                )}
            </AnimatePresence>
        </div>
    )
}
