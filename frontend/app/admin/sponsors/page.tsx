'use client'

import { useTranslation, T } from '@/lib/translation';
import { useState, useEffect, useCallback } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { Star, Plus, PencilSimple as Edit, Trash as Trash2, Eye, EyeSlash as EyeOff, FloppyDisk as Save, X, TextT as Type, Globe, ArrowUp, ArrowDown, CircleNotch as Loader2, CheckCircle as CheckCircle2, WarningCircle as AlertCircle } from '@phosphor-icons/react';
import Image from 'next/image'
import EventImageUpload from '@/components/events/EventImageUpload'
import { confirmer } from '@/components/panel/Retours'

interface Sponsor {
    id: string
    name: string
    logo_url: string | null
    website_url: string | null
    sort_order: number
    is_active: boolean
    created_at: string
}

interface SponsorForm {
    name: string
    logo_url: string
    website_url: string
    sort_order: number
    is_active: boolean
}

const EMPTY_FORM: SponsorForm = {
    name: '', logo_url: '', website_url: '', sort_order: 0, is_active: true,
}

const inputClass = 'w-full px-4 py-3 rounded-xl bg-panel-surface border border-panel-border text-panel-heading text-sm focus:outline-none focus:border-panel-accent transition-colors'

export default function AdminSponsorsPage() {
    const { t } = useTranslation();
    const [sponsors, setSponsors] = useState<Sponsor[]>([])
    const [loading, setLoading] = useState(true)
    const [editingId, setEditingId] = useState<string | null>(null)
    const [showAddForm, setShowAddForm] = useState(false)
    const [form, setForm] = useState<SponsorForm>(EMPTY_FORM)
    const [saving, setSaving] = useState(false)
    const [toast, setToast] = useState<{ type: 'success' | 'error'; msg: string } | null>(null)

    const showToast = (type: 'success' | 'error', msg: string) => {
        setToast({ type, msg })
        setTimeout(() => setToast(null), 3000)
    }

    const fetchSponsors = useCallback(() => {
        setLoading(true)
        fetch('/api/sponsors?admin=true')
            .then(async r => {
                const d = await r.json().catch(() => ({}))
                // Une erreur serveur affichait « Aucun sponsor » au lieu de l'erreur.
                if (!r.ok) throw new Error(d.error || `HTTP ${r.status}`)
                return d
            })
            .then(d => setSponsors(d.sponsors || []))
            .catch((e) => showToast('error', `Impossible de charger les sponsors : ${e instanceof Error ? e.message : ''}`))
            .finally(() => setLoading(false))
    }, [])

    useEffect(() => { fetchSponsors() }, [fetchSponsors])

    const set = (key: keyof SponsorForm, val: string | number | boolean) =>
        setForm(f => ({ ...f, [key]: val }))

    const openEdit = (s: Sponsor) => {
        setEditingId(s.id)
        setShowAddForm(false)
        setForm({
            name: s.name,
            logo_url: s.logo_url || '',
            website_url: s.website_url || '',
            sort_order: s.sort_order,
            is_active: s.is_active,
        })
    }

    const cancelEdit = () => {
        setEditingId(null)
        setShowAddForm(false)
        setForm(EMPTY_FORM)
    }

    const handleSave = async () => {
        if (!form.name.trim()) { showToast('error', 'Nom requis'); return }
        setSaving(true)
        try {
            const isEdit = !!editingId
            const url = isEdit ? `/api/sponsors/${editingId}` : '/api/sponsors'
            const method = isEdit ? 'PUT' : 'POST'
            const res = await fetch(url, {
                method,
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(form),
            })
            const data = await res.json()
            if (!res.ok) throw new Error(data.error)
            showToast('success', isEdit ? 'Sponsor mis à jour' : 'Sponsor ajouté')
            cancelEdit()
            fetchSponsors()
        } catch (e) {
            showToast('error', e instanceof Error ? e.message : 'Erreur')
        }
        setSaving(false)
    }

    const handleDelete = async (id: string, name: string) => {
        if (!await confirmer(`Supprimer "${name}" ?`)) return
        try {
            const res = await fetch(`/api/sponsors/${id}`, { method: 'DELETE' })
            const data = await res.json().catch(() => ({}))
            if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`)
            showToast('success', 'Sponsor supprimé')
            fetchSponsors()
        } catch (e) {
            showToast('error', `Suppression impossible : ${e instanceof Error ? e.message : 'erreur'}`)
        }
    }

    const toggleActive = async (s: Sponsor) => {
        try {
            const res = await fetch(`/api/sponsors/${s.id}`, {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ is_active: !s.is_active }),
            })
            const data = await res.json().catch(() => ({}))
            if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`)
            showToast('success', s.is_active ? 'Sponsor masqué' : 'Sponsor affiché')
        } catch (e) {
            showToast('error', `Statut non modifié : ${e instanceof Error ? e.message : 'erreur'}`)
        }
        fetchSponsors()
    }

    /* Échange avec le voisin puis renumérotation 0..n-1. Avant : ±1 sur un seul
       sponsor ; tous créés à sort_order 0, « monter » ne bougeait rien et
       « descendre » envoyait le sponsor en fin de liste. */
    const moveOrder = async (s: Sponsor, direction: 'up' | 'down') => {
        const idx = sponsors.findIndex(x => x.id === s.id)
        const cible = direction === 'up' ? idx - 1 : idx + 1
        if (idx < 0 || cible < 0 || cible >= sponsors.length) return
        const ordre = [...sponsors]
        ;[ordre[idx], ordre[cible]] = [ordre[cible], ordre[idx]]
        const aEcrire = ordre.map((x, i) => ({ x, i })).filter(({ x, i }) => x.sort_order !== i)
        try {
            const reponses = await Promise.all(aEcrire.map(({ x, i }) => fetch(`/api/sponsors/${x.id}`, {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ sort_order: i }),
            })))
            const ko = reponses.find(r => !r.ok)
            if (ko) {
                const data = await ko.json().catch(() => ({}))
                throw new Error(data.error || `HTTP ${ko.status}`)
            }
        } catch (e) {
            showToast('error', `Ordre non enregistré : ${e instanceof Error ? e.message : 'erreur'}`)
        }
        fetchSponsors()
    }

    const formPanel = (
        <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            className="rounded-2xl border border-panel-border-strong overflow-hidden"
            style={{ background: 'var(--panel-surface)' }}
        >
            <div className="flex items-center justify-between px-6 py-4 border-b border-panel-border">
                <h2 className="text-sm font-medium flex items-center gap-2">
                    <Star size={15} className="text-panel-accent" />
                    {editingId ? 'Modifier le sponsor' : 'Ajouter un sponsor'}
                </h2>
                <button aria-label="Fermer" onClick={cancelEdit}
                    className="w-7 h-7 rounded-full bg-panel-badge flex items-center justify-center text-panel-muted hover:text-panel-heading cursor-pointer">
                    <X size={14} />
                </button>
            </div>

            <div className="p-6 space-y-5">
                {/* Logo upload */}
                <EventImageUpload
                    label="Logo"
                    value={form.logo_url}
                    onChange={url => set('logo_url', url)}
                    uploadType="logo"
                    showUrlInput
                    aspectRatio="auto"
                />

                {/* Nom */}
                <div>
                    <label className="text-xs font-medium text-panel-muted   mb-1.5 flex items-center gap-1.5">
                        <Type size={11} /> Nom de la structure *
                    </label>
                    <input aria-label="Nom de la structure" type="text" value={form.name} onChange={e => set('name', e.target.value)}
                        className={inputClass} placeholder={t("Ex: Gouvernement du Bénin")} />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    {/* Site web */}
                    <div>
                        <label className="text-xs font-medium text-panel-muted   mb-1.5 flex items-center gap-1.5">
                            <Globe size={11} /> Site web
                        </label>
                        <input aria-label="Site web" type="url" value={form.website_url} onChange={e => set('website_url', e.target.value)}
                            className={inputClass} placeholder="https://..." />
                    </div>

                    {/* Ordre */}
                    <div>
                        <label className="text-xs font-medium text-panel-muted   mb-1.5 flex items-center gap-1.5">
                            <ArrowUp size={11} /> Ordre d&apos;affichage
                        </label>
                        <input aria-label="Ordre d&apos;affichage" type="number" value={form.sort_order} onChange={e => set('sort_order', +e.target.value)}
                            className={inputClass} min={0} />
                    </div>
                </div>

                {/* Actif */}
                <label className="flex items-center gap-3 cursor-pointer">
                    <input type="checkbox" checked={form.is_active} onChange={e => set('is_active', e.target.checked)}
                        className="w-4 h-4 rounded accent-[#008751]" />
                    <span className="text-xs font-medium text-panel-muted"><T>Afficher sur la page d&apos;accueil</T></span>
                </label>

                <button onClick={handleSave} disabled={saving}
                    className="w-full py-3 rounded-xl text-sm font-medium text-panel-heading flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer  transition-colors"
                    style={{ background: 'var(--panel-action)', color: 'var(--panel-on-action)' }}>
                    {saving ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
                    {saving ? 'Enregistrement...' : editingId ? 'Mettre à jour' : 'Ajouter'}
                </button>
            </div>
        </motion.div>
    )

    return (
        <div className="space-y-6">
            {/* Header */}
            <div className="flex items-center justify-between">
                <div>
                    <h1 className="text-[28px] leading-[34px] font-medium tracking-[-0.01em] text-panel-heading">
                        Sponsors et partenaires
                    </h1>
                    <p className="text-sm text-panel-muted mt-1">
                        Section &quot;Ils nous font confiance&quot; : page d&apos;accueil
                    </p>
                </div>
                {!showAddForm && !editingId && (
                    <button onClick={() => { setShowAddForm(true); setForm(EMPTY_FORM) }}
                        className="flex items-center gap-2 px-5 py-3 rounded-2xl text-xs font-medium text-[#1a2332] cursor-pointer  transition-colors"
                        style={{ background: 'var(--panel-action)', color: 'var(--panel-on-action)' }}>
                        <Plus size={14} /> Ajouter un sponsor
                    </button>
                )}
            </div>

            {/* Toast */}
            <AnimatePresence>
                {toast && (
                    <motion.div
                        initial={{ opacity: 0, y: -8 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: -8 }}
                        className={`flex items-center gap-2 p-3 rounded-xl text-sm font-medium ${toast.type === 'success'
                            ? 'text-panel-accent bg-panel-accent-soft border border-panel-border-strong'
                            : 'text-panel-retard bg-panel-badge border border-panel-border'
                        }`}
                    >
                        {toast.type === 'success' ? <CheckCircle2 size={16} /> : <AlertCircle size={16} />}
                        {toast.msg}
                    </motion.div>
                )}
            </AnimatePresence>

            {/* Form panel */}
            <AnimatePresence>
                {(showAddForm || editingId) && formPanel}
            </AnimatePresence>

            {/* Stats */}
            <div className="grid grid-cols-3 gap-4">
                {[
                    { label: 'Total', value: sponsors.length, color: 'text-panel-heading' },
                    { label: 'Actifs', value: sponsors.filter(s => s.is_active).length, color: 'text-panel-accent' },
                    { label: 'Masqués', value: sponsors.filter(s => !s.is_active).length, color: 'text-panel-muted' },
                ].map(s => (
                    <div key={s.label} className="p-4 rounded-xl bg-panel-surface border border-panel-border text-center">
                        <div className={`text-2xl font-medium ${s.color}`}>{s.value}</div>
                        <div className="text-xs text-panel-muted uppercase font-medium mt-0.5">{s.label}</div>
                    </div>
                ))}
            </div>

            {/* Table */}
            {loading ? (
                <div className="space-y-2">
                    {Array.from({ length: 5 }).map((_, i) => (
                        <div key={i} className="h-16 rounded-xl bg-panel-badge " />
                    ))}
                </div>
            ) : sponsors.length === 0 ? (
                <div className="text-center py-16">
                    <Star size={40} className="mx-auto text-panel-muted mb-3" />
                    <p className="text-panel-muted font-medium text-sm"><T>Aucun sponsor</T></p>
                    <button onClick={() => setShowAddForm(true)}
                        className="mt-4 text-panel-accent text-xs font-medium hover:underline cursor-pointer">
                        + Ajouter le premier sponsor
                    </button>
                </div>
            ) : (
                <div className="rounded-2xl border border-panel-border overflow-hidden"
                    style={{ background: 'var(--panel-surface)' }}>
                    <table className="w-full text-sm">
                        <thead>
                            <tr className="border-b border-panel-border">
                                <th className="text-left px-5 py-3 text-xs font-medium text-panel-faint  "><T>Logo</T></th>
                                <th className="text-left px-5 py-3 text-xs font-medium text-panel-faint  "><T>Nom</T></th>
                                <th className="text-left px-5 py-3 text-xs font-medium text-panel-faint  "><T>Site</T></th>
                                <th className="text-center px-5 py-3 text-xs font-medium text-panel-faint  "><T>Ordre</T></th>
                                <th className="text-center px-5 py-3 text-xs font-medium text-panel-faint  "><T>Statut</T></th>
                                <th className="text-right px-5 py-3 text-xs font-medium text-panel-faint  "><T>Actions</T></th>
                            </tr>
                        </thead>
                        <tbody>
                            {sponsors.map((s) => (
                                <tr key={s.id} className={`border-b border-panel-border hover:bg-panel-hover transition-colors ${editingId === s.id ? 'bg-panel-accent-soft' : ''}`}>
                                    <td className="px-5 py-4">
                                        <div className="w-14 h-10 rounded-lg bg-panel-badge border border-panel-border flex items-center justify-center overflow-hidden">
                                            {s.logo_url ? (
                                                <div className="relative w-full h-full">
                                                    <Image src={s.logo_url} alt={s.name} fill className="object-contain p-1" unoptimized />
                                                </div>
                                            ) : (
                                                <span className="text-xs font-medium text-panel-faint">
                                                    {s.name.split(' ').slice(0, 2).map(w => w[0]).join('').toUpperCase()}
                                                </span>
                                            )}
                                        </div>
                                    </td>
                                    <td className="px-5 py-4">
                                        <span className="font-medium text-panel-heading text-xs">{s.name}</span>
                                    </td>
                                    <td className="px-5 py-4">
                                        {s.website_url ? (
                                            <a href={s.website_url} target="_blank" rel="noopener noreferrer"
                                                className="text-xs text-panel-accent hover:underline truncate max-w-[160px] block">
                                                {s.website_url.replace(/^https?:\/\//, '')}
                                            </a>
                                        ) : (
                                            <span className="text-xs text-panel-faint">-</span>
                                        )}
                                    </td>
                                    <td className="px-5 py-4 text-center">
                                        <div className="flex items-center justify-center gap-1">
                                            <button onClick={() => moveOrder(s, 'up')}
                                                className="w-6 h-6 rounded-lg bg-panel-badge flex items-center justify-center text-panel-faint hover:text-panel-heading hover:bg-panel-hover cursor-pointer transition-colors" title={t("Monter")}>
                                                <ArrowUp size={11} />
                                            </button>
                                            <span className="text-xs font-mono text-panel-muted w-6 text-center">{s.sort_order}</span>
                                            <button onClick={() => moveOrder(s, 'down')}
                                                className="w-6 h-6 rounded-lg bg-panel-badge flex items-center justify-center text-panel-faint hover:text-panel-heading hover:bg-panel-hover cursor-pointer transition-colors" title={t("Descendre")}>
                                                <ArrowDown size={11} />
                                            </button>
                                        </div>
                                    </td>
                                    <td className="px-5 py-4 text-center">
                                        <button onClick={() => toggleActive(s)}
                                            className={`flex items-center gap-1.5 mx-auto px-2.5 py-1 rounded-full text-xs font-medium transition-colors cursor-pointer ${s.is_active
                                                ? 'bg-panel-accent-soft text-panel-accent border border-panel-border-strong hover:bg-panel-hover'
                                                : 'bg-panel-surface text-panel-muted border border-panel-border hover:bg-panel-surface'
                                            }`}
                                            title={s.is_active ? 'Masquer' : 'Afficher'}
                                        >
                                            {s.is_active ? <Eye size={10} /> : <EyeOff size={10} />}
                                            {s.is_active ? 'Actif' : 'Masqué'}
                                        </button>
                                    </td>
                                    <td className="px-5 py-4">
                                        <div className="flex items-center justify-end gap-1">
                                            <button onClick={() => openEdit(s)}
                                                className="w-8 h-8 rounded-lg bg-panel-badge flex items-center justify-center text-panel-muted hover:text-panel-accent hover:bg-panel-hover transition-colors cursor-pointer" title={t("Modifier")}>
                                                <Edit size={13} />
                                            </button>
                                            <button onClick={() => handleDelete(s.id, s.name)}
                                                className="w-8 h-8 rounded-lg bg-panel-badge flex items-center justify-center text-panel-muted hover:text-panel-retard hover:bg-panel-hover transition-colors cursor-pointer" title={t("Supprimer")}>
                                                <Trash2 size={13} />
                                            </button>
                                        </div>
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            )}

            <p className="text-xs text-panel-faint text-center">
                Les sponsors actifs sont affichés en temps réel sur la page d&apos;accueil dans la section défilante.
            </p>
        </div>
    )
}
