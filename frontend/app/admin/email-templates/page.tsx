'use client'

import { useTranslation, T } from '@/lib/translation';
import { useState, useEffect, useCallback } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { Envelope as Mail, Pencil as Edit2, Eye, EyeSlash as EyeOff, CircleNotch as Loader2, FloppyDisk as Save, Code, CheckCircle as CheckCircle2, WarningCircle as AlertCircle, Plus, Trash as Trash2, ArrowClockwise as RefreshCw, X, Hash, CaretDown as ChevronDown, CaretUp as ChevronUp } from '@phosphor-icons/react';
import { cn, pluriel } from '@/lib/utils'
import { confirmer } from '@/components/panel/Retours'

interface EmailTemplate {
    id: number
    name: string
    slug: string
    subject: string
    html_body: string
    variables?: string[]
    created_at?: string
    updated_at?: string
}

interface Toast { id: number; type: 'success' | 'error'; msg: string }

// Données de prévisualisation avec des valeurs de démo
const PREVIEW_DATA: Record<string, string> = {
    prenom: 'Jean',
    nom: 'Dupont',
    nationalite: 'Française',
    ref: 'RG-000042',
    message: 'Votre profil est excellent et notre équipe souhaite vous rencontrer.',
    service: 'Nationalité béninoise',
    date: '15 mars 2026',
    heure: '14h00',
    montant: '45 000 FCFA',
}

function fillPreview(html: string): string {
    return Object.entries(PREVIEW_DATA).reduce(
        (acc, [k, v]) => acc.replace(new RegExp(`\\{\\{${k}\\}\\}`, 'g'), v),
        html
    )
}

export default function AdminEmailTemplatesPage() {
    const { t } = useTranslation();
    const [templates, setTemplates] = useState<EmailTemplate[]>([])
    const [loading, setLoading] = useState(true)
    const [error, setError] = useState('')
    const [editingId, setEditingId] = useState<number | null>(null)
    const [previewId, setPreviewId] = useState<number | null>(null)
    const [editForm, setEditForm] = useState({ name: '', slug: '', subject: '', html_body: '', variables: '' })
    const [saving, setSaving] = useState(false)
    const [showCreate, setShowCreate] = useState(false)
    const [createForm, setCreateForm] = useState({ name: '', slug: '', subject: '', html_body: '', variables: '' })
    const [creating, setCreating] = useState(false)
    const [toasts, setToasts] = useState<Toast[]>([])
    const [toastCounter, setToastCounter] = useState(0)
    const [activeTab, setActiveTab] = useState<'edit' | 'preview'>('edit')
    const [expandedId, setExpandedId] = useState<number | null>(null)

    const addToast = useCallback((type: Toast['type'], msg: string) => {
        const id = toastCounter + 1
        setToastCounter(id)
        setToasts(t => [...t, { id, type, msg }])
        setTimeout(() => setToasts(t => t.filter(x => x.id !== id)), 4000)
    }, [toastCounter])

    const fetchTemplates = useCallback(async () => {
        setLoading(true)
        setError('')
        try {
            const res = await fetch('/api/admin/email-templates')
            if (!res.ok) throw new Error('Erreur chargement templates')
            const data = await res.json()
            setTemplates(data.templates || [])
        } catch (e) {
            setError(e instanceof Error ? e.message : 'Erreur inconnue')
        } finally {
            setLoading(false)
        }
    }, [])

    useEffect(() => { fetchTemplates() }, [fetchTemplates])

    const startEdit = (t: EmailTemplate) => {
        setEditingId(t.id)
        setEditForm({
            name: t.name,
            slug: t.slug,
            subject: t.subject,
            html_body: t.html_body,
            variables: (t.variables || []).join(', '),
        })
        setActiveTab('edit')
        setPreviewId(null)
    }

    const handleSave = async () => {
        if (!editingId) return
        setSaving(true)
        try {
            const variables = editForm.variables
                .split(',')
                .map(v => v.trim())
                .filter(Boolean)
            const res = await fetch(`/api/admin/email-templates/${editingId}`, {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ ...editForm, variables }),
            })
            const data = await res.json()
            if (!res.ok) throw new Error(data.error || 'Erreur sauvegarde')
            setTemplates(prev => prev.map(t => t.id === editingId ? { ...t, ...data.template } : t))
            setEditingId(null)
            addToast('success', 'Template sauvegardé')
        } catch (e) {
            addToast('error', e instanceof Error ? e.message : 'Erreur')
        } finally {
            setSaving(false)
        }
    }

    const handleDelete = async (template: EmailTemplate) => {
        if (!await confirmer(`Supprimer définitivement le template "${template.name}" ?`)) return
        try {
            const res = await fetch(`/api/admin/email-templates/${template.id}`, { method: 'DELETE' })
            if (!res.ok) throw new Error('Erreur suppression')
            setTemplates(prev => prev.filter(t => t.id !== template.id))
            if (editingId === template.id) setEditingId(null)
            addToast('success', 'Template supprimé')
        } catch (e) {
            addToast('error', e instanceof Error ? e.message : 'Erreur')
        }
    }

    const handleCreate = async () => {
        if (!createForm.name || !createForm.slug || !createForm.subject || !createForm.html_body) {
            addToast('error', 'Tous les champs sont obligatoires')
            return
        }
        setCreating(true)
        try {
            const variables = createForm.variables
                .split(',')
                .map(v => v.trim())
                .filter(Boolean)
            const res = await fetch('/api/admin/email-templates', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ ...createForm, variables }),
            })
            const data = await res.json()
            if (!res.ok) throw new Error(data.error || 'Erreur création')
            setTemplates(prev => [...prev, data.template])
            setShowCreate(false)
            setCreateForm({ name: '', slug: '', subject: '', html_body: '', variables: '' })
            addToast('success', 'Template créé')
        } catch (e) {
            addToast('error', e instanceof Error ? e.message : 'Erreur')
        } finally {
            setCreating(false)
        }
    }

    return (
        <div className="space-y-8 animate-in fade-in duration-700">
            {/* Toast container */}
            <div className="fixed bottom-6 right-6 z-50 flex flex-col gap-2 pointer-events-none">
                <AnimatePresence>
                    {toasts.map(t => (
                        <motion.div
                            key={t.id}
                            initial={{ opacity: 0, y: 16, scale: 0.96 }}
                            animate={{ opacity: 1, y: 0, scale: 1 }}
                            exit={{ opacity: 0, scale: 0.95 }}
                            className={cn(
                                'flex items-center gap-3 px-5 py-3.5 rounded-2xl shadow-xl text-sm font-medium pointer-events-auto border',
                                t.type === 'success' ? 'bg-panel-surface border-panel-border-strong text-panel-accent' : 'bg-panel-surface border-panel-border text-panel-muted'
                            )}
                        >
                            {t.type === 'success' ? <CheckCircle2 size={16} /> : <AlertCircle size={16} />}
                            {t.msg}
                        </motion.div>
                    ))}
                </AnimatePresence>
            </div>

            {/* Header */}
            <div className="flex flex-col lg:flex-row justify-between items-start lg:items-end gap-6">
                <div className="space-y-2">
                    <h1 className="text-[28px] leading-[34px] font-medium tracking-[-0.01em] text-panel-heading">
                        Templates <span className=" text-panel-heading   "><T>email</T></span>
                    </h1>
                    <p className="text-sm text-panel-muted">
                        {templates.length} {pluriel(templates.length, 'template', 'templates')} : personnalisables avec variables dynamiques
                    </p>
                </div>
                <div className="flex items-center gap-3">
                    <button
                        type="button"
                        onClick={fetchTemplates}
                        className="p-3 rounded-xl bg-panel-surface border border-panel-border text-panel-muted hover:text-panel-heading transition-colors"
                        title={t("Rafraîchir")}
                    >
                        <RefreshCw size={16} />
                    </button>
                    <button
                        type="button"
                        onClick={() => setShowCreate(!showCreate)}
                        className="flex items-center gap-2 bg-panel-action hover:bg-panel-action-hover text-panel-on-action font-medium text-xs  px-5 py-3 rounded-xl transition-colors shadow-lg"
                    >
                        <Plus size={16} /> NOUVEAU TEMPLATE
                    </button>
                </div>
            </div>

            {error && (
                <div className="p-4 rounded-xl bg-panel-surface border border-panel-border text-panel-retard text-sm">{error}</div>
            )}

            {/* Create Form */}
            <AnimatePresence>
                {showCreate && (
                    <motion.div
                        initial={{ opacity: 0, height: 0 }}
                        animate={{ opacity: 1, height: 'auto' }}
                        exit={{ opacity: 0, height: 0 }}
                        className="overflow-hidden"
                    >
                        <div className="bg-panel-surface border border-panel-border rounded-2xl overflow-hidden">
                            <div className="flex items-center justify-between p-6 border-b border-panel-border bg-panel-badge">
                                <div className="flex items-center gap-3">
                                    <div className="w-8 h-8 rounded-lg bg-panel-badge flex items-center justify-center">
                                        <Plus size={14} className="text-panel-muted" />
                                    </div>
                                    <p className="text-sm font-medium text-panel-heading"><T>Nouveau template</T></p>
                                </div>
                                <button aria-label="Fermer" type="button" onClick={() => setShowCreate(false)} className="text-panel-muted hover:text-panel-heading transition-colors">
                                    <X size={16} />
                                </button>
                            </div>
                            <div className="p-6 space-y-4">
                                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                    <div className="space-y-2">
                                        <label className="text-xs font-medium text-panel-muted  "><T>Nom *</T></label>
                                        <input aria-label="Nom"
                                            type="text"
                                            value={createForm.name}
                                            onChange={e => setCreateForm(p => ({ ...p, name: e.target.value }))}
                                            placeholder={t("Confirmation de commande")}
                                            title={t("Nom du template")}
                                            className="w-full bg-panel-surface border border-panel-border rounded-xl py-3 px-4 text-panel-heading text-sm focus:outline-none focus:border-panel-border transition-colors"
                                        />
                                    </div>
                                    <div className="space-y-2">
                                        <label className="text-xs font-medium text-panel-muted  "><T>Slug (identifiant) *</T></label>
                                        <input aria-label="Slug (identifiant)"
                                            type="text"
                                            value={createForm.slug}
                                            onChange={e => setCreateForm(p => ({ ...p, slug: e.target.value.toLowerCase().replace(/\s+/g, '_') }))}
                                            placeholder={t("order_confirmation")}
                                            title={t("Slug du template")}
                                            className="w-full bg-panel-surface border border-panel-border rounded-xl py-3 px-4 text-panel-heading text-sm font-mono focus:outline-none focus:border-panel-border transition-colors"
                                        />
                                    </div>
                                </div>
                                <div className="space-y-2">
                                    <label className="text-xs font-medium text-panel-muted  "><T>Objet de l&apos;email *</T></label>
                                    <input aria-label="Objet de l&apos;email"
                                        type="text"
                                        value={createForm.subject}
                                        onChange={e => setCreateForm(p => ({ ...p, subject: e.target.value }))}
                                        placeholder={t("Retour Gagnant : {{titre}}")}
                                        title={t("Objet de l'email")}
                                        className="w-full bg-panel-surface border border-panel-border rounded-xl py-3 px-4 text-panel-heading text-sm focus:outline-none focus:border-panel-border transition-colors"
                                    />
                                </div>
                                <div className="space-y-2">
                                    <label className="text-xs font-medium text-panel-muted   flex items-center gap-2">
                                        <Code size={11} /> Corps HTML *
                                    </label>
                                    <textarea aria-label="Corps HTML"
                                        value={createForm.html_body}
                                        onChange={e => setCreateForm(p => ({ ...p, html_body: e.target.value }))}
                                        rows={12}
                                        title={t("Corps HTML")}
                                        placeholder={t("<!DOCTYPE html><html>...</html>")}
                                        className="w-full bg-panel-surface border border-panel-border rounded-xl py-3 px-4 text-panel-accent text-xs font-mono focus:outline-none focus:border-panel-border resize-none transition-colors leading-relaxed"
                                    />
                                </div>
                                <div className="space-y-2">
                                    <label className="text-xs font-medium text-panel-muted   flex items-center gap-2">
                                        <Hash size={11} /> Variables (séparées par des virgules)
                                    </label>
                                    <input aria-label="Variables (séparées par des virgules)"
                                        type="text"
                                        value={createForm.variables}
                                        onChange={e => setCreateForm(p => ({ ...p, variables: e.target.value }))}
                                        placeholder={t("prenom, nom, ref, montant")}
                                        title={t("Variables du template")}
                                        className="w-full bg-panel-surface border border-panel-border rounded-xl py-3 px-4 text-panel-heading text-sm font-mono focus:outline-none focus:border-panel-border transition-colors"
                                    />
                                </div>
                                <div className="flex gap-3 pt-2">
                                    <button
                                        type="button"
                                        onClick={handleCreate}
                                        disabled={creating}
                                        className="flex items-center gap-2 bg-panel-action hover:bg-panel-action-hover text-panel-on-action font-medium text-xs  px-6 py-3 rounded-xl transition-colors disabled:opacity-40"
                                    >
                                        {creating ? <Loader2 size={14} className="animate-spin" /> : <Plus size={14} />}
                                        CRÉER LE TEMPLATE
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => setShowCreate(false)}
                                        className="px-6 py-3 rounded-xl border border-panel-border text-panel-muted hover:text-panel-heading text-xs font-medium transition-colors"
                                    >
                                        Annuler
                                    </button>
                                </div>
                            </div>
                        </div>
                    </motion.div>
                )}
            </AnimatePresence>

            {/* Templates list */}
            {loading ? (
                <div className="flex justify-center py-20">
                    <Loader2 className="animate-spin text-panel-muted" size={36} />
                </div>
            ) : (
                <div className="space-y-4">
                    {templates.map(template => (
                        <div key={template.id} className="bg-panel-surface border border-panel-border rounded-2xl overflow-hidden">
                            {/* Card header */}
                            <div className="flex items-center justify-between gap-4 p-5 hover:bg-panel-hover transition-colors">
                                <button
                                    type="button"
                                    onClick={() => setExpandedId(expandedId === template.id ? null : template.id)}
                                    className="flex items-center gap-4 flex-1 min-w-0 text-left"
                                >
                                    <div className="w-10 h-10 rounded-xl bg-panel-badge border border-panel-border flex items-center justify-center shrink-0">
                                        <Mail size={18} className="text-panel-muted" />
                                    </div>
                                    <div className="min-w-0 flex-1">
                                        <div className="flex items-center gap-2 flex-wrap">
                                            <p className="text-sm font-medium text-panel-heading">{template.name}</p>
                                            <span className="text-xs font-mono text-panel-faint bg-panel-badge px-2 py-0.5 rounded">{template.slug}</span>
                                        </div>
                                        <p className="text-xs text-panel-muted truncate mt-0.5">{template.subject}</p>
                                    </div>
                                    {expandedId === template.id ? <ChevronUp size={16} className="text-panel-muted shrink-0" /> : <ChevronDown size={16} className="text-panel-muted shrink-0" />}
                                </button>

                                <div className="flex items-center gap-2 shrink-0">
                                    {/* Variables preview */}
                                    {(template.variables || []).length > 0 && (
                                        <div className="hidden sm:flex items-center gap-1 flex-wrap max-w-xs">
                                            {(template.variables || []).slice(0, 3).map(v => (
                                                <span key={v} className="text-xs font-mono text-panel-accent bg-panel-badge border border-panel-border-strong px-2 py-0.5 rounded">
                                                    {`{{${v}}}`}
                                                </span>
                                            ))}
                                            {(template.variables || []).length > 3 && (
                                                <span className="text-xs text-panel-faint">+{(template.variables || []).length - 3}</span>
                                            )}
                                        </div>
                                    )}
                                    <button
                                        type="button"
                                        onClick={() => {
                                            setPreviewId(previewId === template.id ? null : template.id)
                                            setEditingId(null)
                                        }}
                                        title={t("Aperçu")}
                                        className={cn(
                                            'p-2 rounded-xl border transition-colors text-xs font-medium',
                                            previewId === template.id
                                                ? 'bg-panel-badge text-panel-muted border-panel-border'
                                                : 'bg-panel-badge text-panel-muted border-panel-border hover:text-panel-muted'
                                        )}
                                    >
                                        {previewId === template.id ? <EyeOff size={14} /> : <Eye size={14} />}
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => {
                                            startEdit(template)
                                            setExpandedId(template.id)
                                        }}
                                        title={t("Modifier")}
                                        className="p-2 rounded-xl bg-panel-surface border border-panel-border text-panel-muted hover:text-panel-accent hover:bg-panel-hover transition-colors"
                                    >
                                        <Edit2 size={14} />
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => handleDelete(template)}
                                        title={t("Supprimer")}
                                        className="p-2 rounded-xl bg-panel-surface border border-panel-border text-panel-retard hover:bg-[var(--panel-danger)] hover:text-panel-heading transition-colors"
                                    >
                                        <Trash2 size={14} />
                                    </button>
                                </div>
                            </div>

                            {/* Expanded content */}
                            <AnimatePresence>
                                {expandedId === template.id && (
                                    <motion.div
                                        initial={{ opacity: 0, height: 0 }}
                                        animate={{ opacity: 1, height: 'auto' }}
                                        exit={{ opacity: 0, height: 0 }}
                                        transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
                                        className="overflow-hidden border-t border-panel-border"
                                    >
                                        {/* Preview panel */}
                                        {previewId === template.id && (
                                            <div className="p-6 border-b border-panel-border">
                                                <p className="text-xs font-medium text-panel-muted   mb-3 flex items-center gap-2">
                                                    <Eye size={11} /> Aperçu avec données de démo
                                                </p>
                                                <div className="bg-white rounded-2xl overflow-hidden shadow-inner">
                                                    <iframe
                                                        srcDoc={fillPreview(template.html_body)}
                                                        className="w-full min-h-[400px] max-h-[600px] border-0"
                                                        title={`Preview : ${template.name}`}
                                                        sandbox="allow-same-origin"
                                                    />
                                                </div>
                                            </div>
                                        )}

                                        {/* Edit form */}
                                        {editingId === template.id && (
                                            <div className="p-6 space-y-5">
                                                {/* Tab switcher */}
                                                <div className="flex gap-1 bg-panel-badge rounded-xl p-1 w-fit">
                                                    {[
                                                        { key: 'edit' as const, label: 'Éditer', icon: Edit2 },
                                                        { key: 'preview' as const, label: 'Prévisualiser', icon: Eye },
                                                    ].map(tab => (
                                                        <button
                                                            key={tab.key}
                                                            type="button"
                                                            onClick={() => setActiveTab(tab.key)}
                                                            className={cn(
                                                                'flex items-center gap-1.5 text-xs font-medium px-4 py-2 rounded-lg transition-colors',
                                                                activeTab === tab.key ? 'bg-panel-badge text-panel-muted' : 'text-panel-muted hover:text-panel-heading'
                                                            )}
                                                        >
                                                            <tab.icon size={12} />
                                                            {tab.label}
                                                        </button>
                                                    ))}
                                                </div>

                                                {activeTab === 'edit' ? (
                                                    <>
                                                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                                            <div className="space-y-2">
                                                                <label className="text-xs font-medium text-panel-muted  "><T>Nom du template</T></label>
                                                                <input aria-label="Nom du template"
                                                                    type="text"
                                                                    value={editForm.name}
                                                                    onChange={e => setEditForm(p => ({ ...p, name: e.target.value }))}
                                                                    title={t("Nom du template")}
                                                                    className="w-full bg-panel-surface border border-panel-border rounded-xl py-3 px-4 text-panel-heading text-sm focus:outline-none focus:border-panel-border transition-colors"
                                                                />
                                                            </div>
                                                            <div className="space-y-2">
                                                                <label className="text-xs font-medium text-panel-muted  "><T>Slug</T></label>
                                                                <input aria-label="Slug"
                                                                    type="text"
                                                                    value={editForm.slug}
                                                                    onChange={e => setEditForm(p => ({ ...p, slug: e.target.value }))}
                                                                    title={t("Slug du template")}
                                                                    className="w-full bg-panel-surface border border-panel-border rounded-xl py-3 px-4 text-panel-heading text-sm font-mono focus:outline-none focus:border-panel-border transition-colors"
                                                                />
                                                            </div>
                                                        </div>
                                                        <div className="space-y-2">
                                                            <label className="text-xs font-medium text-panel-muted  "><T>Objet de l&apos;email</T></label>
                                                            <input aria-label="Objet de l&apos;email"
                                                                type="text"
                                                                value={editForm.subject}
                                                                onChange={e => setEditForm(p => ({ ...p, subject: e.target.value }))}
                                                                title={t("Objet de l'email")}
                                                                className="w-full bg-panel-surface border border-panel-border rounded-xl py-3 px-4 text-panel-heading text-sm focus:outline-none focus:border-panel-border transition-colors"
                                                            />
                                                        </div>
                                                        <div className="space-y-2">
                                                            <label className="text-xs font-medium text-panel-muted   flex items-center gap-2">
                                                                <Code size={11} /> Corps HTML
                                                            </label>
                                                            <textarea aria-label="Corps HTML"
                                                                value={editForm.html_body}
                                                                onChange={e => setEditForm(p => ({ ...p, html_body: e.target.value }))}
                                                                rows={20}
                                                                title={t("Corps HTML")}
                                                                className="w-full bg-panel-surface border border-panel-border rounded-xl py-4 px-5 text-panel-accent text-xs font-mono focus:outline-none focus:border-panel-border resize-y transition-colors leading-relaxed"
                                                            />
                                                        </div>
                                                        <div className="space-y-2">
                                                            <label className="text-xs font-medium text-panel-muted   flex items-center gap-2">
                                                                <Hash size={11} /> Variables disponibles
                                                            </label>
                                                            <input aria-label="Variables disponibles"
                                                                type="text"
                                                                value={editForm.variables}
                                                                onChange={e => setEditForm(p => ({ ...p, variables: e.target.value }))}
                                                                placeholder={t("prenom, nom, ref, montant")}
                                                                title={t("Variables du template")}
                                                                className="w-full bg-panel-surface border border-panel-border rounded-xl py-3 px-4 text-panel-heading text-sm font-mono focus:outline-none focus:border-panel-border transition-colors"
                                                            />
                                                            <p className="text-xs text-panel-faint">Utilisez {`{{variable}}`} dans le HTML. Séparez les noms par des virgules.</p>
                                                        </div>
                                                    </>
                                                ) : (
                                                    /* Preview of edited version */
                                                    <div className="bg-white rounded-2xl overflow-hidden shadow-inner">
                                                        <iframe
                                                            srcDoc={fillPreview(editForm.html_body)}
                                                            className="w-full min-h-[400px] max-h-[600px] border-0"
                                                            title={t("Preview édition")}
                                                            sandbox="allow-same-origin"
                                                        />
                                                    </div>
                                                )}

                                                <div className="flex gap-3 pt-2">
                                                    <button
                                                        type="button"
                                                        onClick={handleSave}
                                                        disabled={saving}
                                                        className="flex items-center gap-2 bg-panel-action hover:bg-panel-action-hover text-panel-on-action font-medium text-xs  px-6 py-3 rounded-xl transition-colors disabled:opacity-40 shadow-lg"
                                                    >
                                                        {saving ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
                                                        SAUVEGARDER
                                                    </button>
                                                    <button
                                                        type="button"
                                                        onClick={() => setEditingId(null)}
                                                        className="px-6 py-3 rounded-xl border border-panel-border text-panel-muted hover:text-panel-heading text-xs font-medium transition-colors"
                                                    >
                                                        Annuler
                                                    </button>
                                                </div>
                                            </div>
                                        )}

                                        {/* If not editing, show subject + variable preview */}
                                        {editingId !== template.id && previewId !== template.id && (
                                            <div className="p-5 space-y-3">
                                                <div className="flex items-start gap-3">
                                                    <span className="text-xs font-medium text-panel-faint   mt-0.5 shrink-0 w-14"><T>Objet</T></span>
                                                    <span className="text-xs text-panel-text">{template.subject}</span>
                                                </div>
                                                {(template.variables || []).length > 0 && (
                                                    <div className="flex items-start gap-3">
                                                        <span className="text-xs font-medium text-panel-faint   mt-0.5 shrink-0 w-14"><T>Vars</T></span>
                                                        <div className="flex flex-wrap gap-1">
                                                            {(template.variables || []).map(v => (
                                                                <span key={v} className="text-xs font-mono text-panel-accent bg-panel-badge border border-panel-border-strong px-2 py-0.5 rounded">
                                                                    {`{{${v}}}`}
                                                                </span>
                                                            ))}
                                                        </div>
                                                    </div>
                                                )}
                                                {template.updated_at && (
                                                    <div className="flex items-center gap-3">
                                                        <span className="text-xs font-medium text-panel-faint   shrink-0 w-14"><T>Modifié</T></span>
                                                        <span className="text-xs text-panel-muted">
                                                            {new Date(template.updated_at).toLocaleString('fr-FR')}
                                                        </span>
                                                    </div>
                                                )}
                                            </div>
                                        )}
                                    </motion.div>
                                )}
                            </AnimatePresence>
                        </div>
                    ))}

                    {templates.length === 0 && !loading && (
                        <div className="flex flex-col items-center justify-center py-24 space-y-3">
                            <Mail size={40} className="text-panel-muted" />
                            <p className="text-panel-muted text-xs font-medium  "><T>Aucun template email</T></p>
                            <button
                                type="button"
                                onClick={() => setShowCreate(true)}
                                className="text-panel-muted text-xs font-medium hover:underline"
                            >
                                + Créer le premier template
                            </button>
                        </div>
                    )}
                </div>
            )}
        </div>
    )
}
