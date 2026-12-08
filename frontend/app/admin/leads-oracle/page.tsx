'use client'

import { useTranslation, T } from '@/lib/translation';
import { useState, useEffect, useCallback } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { Sparkle as Sparkles, Envelope as Mail, Phone, CheckCircle as CheckCircle2, Clock, MagnifyingGlass as Search, Globe, Briefcase, Star, CaretDown as ChevronDown, CaretUp as ChevronUp, MapPin, Target, FileText, Lightning as Zap, ChatText as MessageSquare, ArrowClockwise as RefreshCw, Trash as Trash2, Funnel as Filter, TrendUp as TrendingUp } from '@phosphor-icons/react';
import LeadReplyDrawer from '@/components/agent/LeadReplyDrawer'
import { Lead } from '@/types/lead'
import { cn, pluriel } from '@/lib/utils'
import { confirmer } from '@/components/panel/Retours'

type FilterType = 'all' | 'hot' | 'not_contacted' | 'contacted' | 'origins'

interface Toast { id: number; type: 'success' | 'error' | 'info'; msg: string }

const scoreColor = (score: number) => {
    if (score >= 80) return 'text-panel-accent bg-panel-accent-soft border-panel-border-strong'
    if (score >= 60) return 'text-panel-muted bg-panel-badge border-panel-border-strong'
    return 'text-panel-retard bg-panel-badge border-panel-border'
}

const answerLabels: Record<string, { label: string; icon: typeof MapPin }> = {
    pays_residence: { label: 'Pays de résidence', icon: MapPin },
    lien_benin: { label: 'Lien avec le Bénin', icon: Globe },
    motivation: { label: 'Motivation principale', icon: Target },
    preuve_origine: { label: 'Preuves d\'origine', icon: FileText },
    origin: { label: 'Origines béninoises', icon: Globe },
    objective: { label: 'Objectif', icon: Zap },
    timeline: { label: 'Délai souhaité', icon: Clock },
    budget: { label: 'Budget envisagé', icon: Briefcase },
    experience: { label: 'Expérience', icon: Briefcase },
    message_libre: { label: 'Message libre', icon: MessageSquare },
}

// Safe date formatter to avoid RangeError: Invalid time value
const formatDateSafe = (dateStr: string | null | undefined, options?: Intl.DateTimeFormatOptions) => {
    if (!dateStr) return '-'
    const d = new Date(dateStr)
    return isNaN(d.getTime()) ? '-' : d.toLocaleDateString('fr-FR', options)
}

export default function AdminLeadsOraclePage() {
    const { t } = useTranslation();
    const [leads, setLeads] = useState<Lead[]>([])
    const [loading, setLoading] = useState(true)
    const [error, setError] = useState('')
    const [search, setSearch] = useState('')
    const [filter, setFilter] = useState<FilterType>('all')
    const [selectedLead, setSelectedLead] = useState<Lead | null>(null)
    const [expandedId, setExpandedId] = useState<string | null>(null)
    const [toasts, setToasts] = useState<Toast[]>([])
    const [toastCounter, setToastCounter] = useState(0)

    const addToast = useCallback((type: Toast['type'], msg: string) => {
        const id = toastCounter + 1
        setToastCounter(id)
        setToasts(t => [...t, { id, type, msg }])
        setTimeout(() => setToasts(t => t.filter(x => x.id !== id)), 4000)
    }, [toastCounter])

    const fetchLeads = useCallback(async () => {
        setLoading(true)
        setError('')
        try {
            const res = await fetch('/api/admin/leads')
            if (!res.ok) throw new Error('Erreur chargement leads')
            const data = await res.json()
            setLeads(data.leads || [])
        } catch (e) {
            setError(e instanceof Error ? e.message : 'Erreur inconnue')
        } finally {
            setLoading(false)
        }
    }, [])

    useEffect(() => { fetchLeads() }, [fetchLeads])

    const toggleContacted = async (lead: Lead) => {
        const newVal = !lead.is_contacted
        setLeads(prev => prev.map(l => l.id === lead.id ? { ...l, is_contacted: newVal } : l))
        try {
            const res = await fetch(`/api/admin/leads/${lead.id}`, {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ is_contacted: newVal }),
            })
            if (!res.ok) throw new Error('Erreur mise à jour')
            addToast('success', newVal ? 'Marqué comme contacté' : 'Marqué comme non contacté')
        } catch {
            // Rollback
            setLeads(prev => prev.map(l => l.id === lead.id ? { ...l, is_contacted: !newVal } : l))
            addToast('error', 'Erreur lors de la mise à jour')
        }
    }

    const deleteLead = async (lead: Lead) => {
        if (!await confirmer(`Supprimer définitivement le lead de ${lead.client_prenom} ${lead.client_nom} ?`)) return
        try {
            const res = await fetch(`/api/admin/leads/${lead.id}`, { method: 'DELETE' })
            if (!res.ok) throw new Error('Erreur suppression')
            setLeads(prev => prev.filter(l => l.id !== lead.id))
            addToast('success', 'Lead supprimé')
        } catch {
            addToast('error', 'Erreur lors de la suppression')
        }
    }

    const handleEmailSent = (lead: Lead) => {
        if (!lead.is_contacted) {
            toggleContacted(lead)
        }
    }

    const filtered = leads.filter(l => {
        const matchSearch =
            l.client_nom?.toLowerCase().includes(search.toLowerCase()) ||
            l.client_email?.toLowerCase().includes(search.toLowerCase()) ||
            l.recommended_service?.toLowerCase().includes(search.toLowerCase()) ||
            l.client_prenom?.toLowerCase().includes(search.toLowerCase())

        if (filter === 'hot') return matchSearch && l.eligibility_score >= 70
        if (filter === 'not_contacted') return matchSearch && !l.is_contacted
        if (filter === 'contacted') return matchSearch && l.is_contacted
        if (filter === 'origins') return matchSearch && l.has_origins
        return matchSearch
    })

    const renderOracleAnswers = (lead: Lead) => {
        const answers = lead.answers
        if (!answers || Object.keys(answers).length === 0) {
            return <p className="text-panel-faint text-xs italic"><T>Aucune réponse enregistrée.</T></p>
        }
        return (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {Object.entries(answers).map(([key, value]) => {
                    if (!value || (Array.isArray(value) && value.length === 0)) return null
                    const meta = answerLabels[key]
                    const Icon = meta?.icon || FileText
                    const displayValue = Array.isArray(value) ? value.join(', ') : String(value)
                    return (
                        <div key={key} className="flex items-start gap-2 bg-panel-badge border border-panel-border rounded-lg px-3 py-2">
                            <Icon size={12} className="text-panel-muted mt-0.5 flex-shrink-0" />
                            <div className="min-w-0">
                                <p className="text-xs font-medium text-panel-faint  ">{meta?.label || key}</p>
                                <p className="text-xs text-panel-text mt-0.5 break-words">{displayValue}</p>
                            </div>
                        </div>
                    )
                })}
            </div>
        )
    }

    const stats = {
        total: leads.length,
        hot: leads.filter(l => l.eligibility_score >= 70).length,
        notContacted: leads.filter(l => !l.is_contacted).length,
        origins: leads.filter(l => l.has_origins).length,
        avgScore: leads.length ? Math.round(leads.reduce((a, l) => a + l.eligibility_score, 0) / leads.length) : 0,
    }

    const FILTERS: { key: FilterType; label: string; count: number; color: string }[] = [
        { key: 'all', label: 'Tous', count: leads.length, color: '#FCD116' },
        { key: 'hot', label: 'Hot (≥70%)', count: stats.hot, color: '#008751' },
        { key: 'not_contacted', label: 'À contacter', count: stats.notContacted, color: '#E8112D' },
        { key: 'contacted', label: 'Contactés', count: leads.filter(l => l.is_contacted).length, color: '#3b82f6' },
        { key: 'origins', label: 'Origines', count: stats.origins, color: '#a855f7' },
    ]

    return (
        <>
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
                                    t.type === 'success' ? 'bg-panel-surface border-panel-border-strong text-panel-accent'
                                        : t.type === 'error' ? 'bg-panel-surface border-panel-border text-panel-muted'
                                            : 'bg-panel-surface border-panel-border text-panel-muted'
                                )}
                            >
                                <CheckCircle2 size={16} />
                                {t.msg}
                            </motion.div>
                        ))}
                    </AnimatePresence>
                </div>

                {/* Header */}
                <div className="flex flex-col lg:flex-row justify-between items-start lg:items-end gap-6">
                    <div className="space-y-2">
                        <h1 className="text-[28px] leading-[34px] font-medium tracking-[-0.01em] text-panel-heading">
                            Leads <span className=" text-panel-heading   "><T>oracle</T></span>
                        </h1>
                        <p className="text-sm text-panel-muted">
                            {leads.length} {pluriel(leads.length, 'lead', 'leads')} • {stats.notContacted} à contacter • Score moyen : {stats.avgScore}&#8239;%
                        </p>
                    </div>
                    <button
                        type="button"
                        onClick={fetchLeads}
                        className="flex items-center gap-2 text-xs font-medium bg-panel-surface hover:bg-panel-hover text-panel-muted hover:text-panel-heading px-4 py-2.5 rounded-xl transition-colors border border-panel-border"
                    >
                        <RefreshCw size={14} /> Rafraîchir
                    </button>
                </div>

                {error && (
                    <div className="p-4 rounded-xl bg-panel-surface border border-panel-border text-panel-retard text-sm">{error}</div>
                )}

                {/* Stats */}
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
                    {[
                        { label: 'Total leads', value: stats.total, color: '#FCD116', icon: Sparkles },
                        { label: 'Score ≥70%', value: stats.hot, color: '#008751', icon: Star },
                        { label: 'Origines 🇧🇯', value: stats.origins, color: '#a855f7', icon: Globe },
                        { label: 'À contacter', value: stats.notContacted, color: '#E8112D', icon: Clock },
                        { label: 'Score moyen', value: `${stats.avgScore}\u202f%`, color: '#3b82f6', icon: TrendingUp },
                    ].map(stat => (
                        <div key={stat.label} className="bg-panel-surface border border-panel-border rounded-xl p-4 flex items-center gap-3">
                            <div className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0" style={{ backgroundColor: stat.color + '15' }}>
                                <stat.icon size={16} style={{ color: stat.color }} />
                            </div>
                            <div>
                                <p className="text-lg font-medium font-mono text-panel-heading">{stat.value}</p>
                                <p className="text-xs   text-panel-muted font-medium leading-tight">{stat.label}</p>
                            </div>
                        </div>
                    ))}
                </div>

                {/* Filters + Search */}
                <div className="flex flex-col lg:flex-row gap-4 items-start lg:items-center">
                    {/* Search */}
                    <div className="relative flex-1 max-w-sm">
                        <Search size={15} className="absolute left-4 top-1/2 -translate-y-1/2 text-panel-muted" />
                        <input
                            type="text"
                            value={search}
                            onChange={e => setSearch(e.target.value)}
                            placeholder={t("Nom, email, service...")}
                            title={t("Rechercher")}
                            className="w-full pl-11 pr-4 py-3 bg-panel-surface border border-panel-border rounded-xl text-panel-heading placeholder:text-panel-faint focus:outline-none focus:border-panel-accent text-sm"
                        />
                    </div>

                    {/* Filter tabs */}
                    <div className="flex items-center gap-1 bg-panel-badge rounded-xl p-1 flex-wrap">
                        <Filter size={13} className="text-panel-faint mx-2" />
                        {FILTERS.map(f => (
                            <button
                                key={f.key}
                                type="button"
                                onClick={() => setFilter(f.key)}
                                className={cn(
                                    'flex items-center gap-1.5 text-xs font-medium px-3 py-1.5 rounded-lg transition-colors',
                                    filter === f.key
                                        ? 'bg-panel-active text-panel-heading'
                                        : 'text-panel-muted hover:text-panel-heading'
                                )}
                            >
                                {f.label}
                                <span className="text-xs font-mono opacity-60">{f.count}</span>
                            </button>
                        ))}
                    </div>
                </div>

                {/* Leads list */}
                {loading ? (
                    <div className="flex justify-center py-20">
                        <div className="w-8 h-8 border-2 border-panel-border-strong border-t-[#FCD116] rounded-full animate-spin" />
                    </div>
                ) : (
                    <div className="bg-panel-badge border border-panel-border rounded-2xl overflow-hidden">
                        {filtered.length === 0 ? (
                            <div className="flex flex-col items-center justify-center py-20 gap-3">
                                <Sparkles size={36} className="text-panel-muted" />
                                <p className="text-panel-muted text-sm font-medium"><T>Aucun lead trouvé</T></p>
                            </div>
                        ) : (
                            <div className="divide-y divide-panel-border">
                                {filtered.map((lead, i) => (
                                    <motion.div
                                        key={lead.id}
                                        initial={{ opacity: 0 }}
                                        animate={{ opacity: 1 }}
                                        transition={{ delay: i * 0.02 }}
                                        className="p-4 hover:bg-panel-hover transition-colors"
                                    >
                                        {/* Main row */}
                                        <div className="flex items-center justify-between flex-wrap gap-3">
                                            <div className="flex items-center gap-4">
                                                {/* Score */}
                                                <div className={cn('w-12 h-12 rounded-xl flex items-center justify-center font-medium text-xs flex-shrink-0 border', scoreColor(lead.eligibility_score))}>
                                                    {lead.eligibility_score}&#8239;%
                                                </div>

                                                <div>
                                                    <div className="flex items-center gap-2 flex-wrap">
                                                        <p className="text-sm font-medium text-panel-heading">
                                                            {lead.client_prenom} {lead.client_nom}
                                                        </p>
                                                        {lead.has_origins && (
                                                            <span className="text-xs bg-panel-badge text-panel-muted border border-panel-border px-2 py-0.5 rounded-full font-medium flex items-center gap-1">
                                                                <Globe size={9} /> Origines 🇧🇯
                                                            </span>
                                                        )}
                                                    </div>
                                                    <div className="flex items-center gap-3 mt-0.5 text-xs text-panel-muted">
                                                        <span className="flex items-center gap-1"><Mail size={11} />{lead.client_email}</span>
                                                        {lead.client_whatsapp && (
                                                            <span className="hidden sm:flex items-center gap-1"><Phone size={11} />{lead.client_whatsapp}</span>
                                                        )}
                                                    </div>
                                                </div>
                                            </div>

                                            <div className="flex items-center gap-2 flex-wrap">
                                                {/* Service */}
                                                <span className="hidden lg:inline-flex items-center gap-1 text-xs font-medium bg-panel-badge text-panel-muted px-3 py-1.5 rounded-full">
                                                    <Briefcase size={10} /> {lead.recommended_service}
                                                </span>

                                                {/* Date */}
                                                <span className="text-xs text-panel-faint">
                                                    {formatDateSafe(lead.created_at)}
                                                </span>

                                                {/* Oracle button */}
                                                <button
                                                    type="button"
                                                    onClick={() => setExpandedId(expandedId === lead.id ? null : lead.id)}
                                                    className={cn(
                                                        'flex items-center gap-1 text-xs font-medium px-3 py-1.5 rounded-lg transition-colors border',
                                                        expandedId === lead.id
                                                            ? 'bg-panel-badge text-panel-muted border-panel-border-strong'
                                                            : 'bg-panel-badge text-panel-muted border-panel-border hover:text-panel-muted hover:border-panel-border-strong'
                                                    )}
                                                    title={t("Voir les réponses au test")}
                                                >
                                                    <Sparkles size={11} />
                                                    Oracle
                                                    {expandedId === lead.id ? <ChevronUp size={11} /> : <ChevronDown size={11} />}
                                                </button>

                                                {/* Toggle contacted */}
                                                <button
                                                    type="button"
                                                    onClick={() => toggleContacted(lead)}
                                                    className={cn(
                                                        'text-xs font-medium px-3 py-1.5 rounded-lg transition-colors',
                                                        lead.is_contacted
                                                            ? 'bg-panel-accent-soft text-panel-accent hover:bg-panel-hover'
                                                            : 'bg-panel-badge text-panel-muted hover:bg-panel-hover'
                                                    )}
                                                >
                                                    {lead.is_contacted ? (
                                                        <span className="flex items-center gap-1"><CheckCircle2 size={11} /> <T>Contacté</T></span>
                                                    ) : (
                                                        <span className="flex items-center gap-1"><Clock size={11} /> <T>À contacter</T></span>
                                                    )}
                                                </button>

                                                {/* Reply button */}
                                                <button
                                                    type="button"
                                                    onClick={() => setSelectedLead(lead)}
                                                    className="flex items-center gap-1.5 text-xs font-medium bg-panel-badge text-panel-muted hover:bg-panel-hover border border-panel-border hover:border-panel-border px-3 py-1.5 rounded-lg transition-colors"
                                                    title={t("Envoyer un email")}
                                                >
                                                    <Mail size={12} /> Répondre
                                                </button>

                                                {/* WhatsApp */}
                                                {lead.client_whatsapp && (
                                                    <a
                                                        href={`https://wa.me/${lead.client_whatsapp.replace(/\s+/g, '')}?text=Bonjour%20${lead.client_prenom},%20suite%20à%20votre%20simulation%20sur%20Retour%20Gagnant...`}
                                                        target="_blank"
                                                        rel="noopener noreferrer"
                                                        onClick={() => { if (!lead.is_contacted) toggleContacted(lead) }}
                                                        className="flex items-center gap-1 text-xs font-medium bg-panel-accent-soft text-panel-accent hover:bg-panel-hover px-3 py-1.5 rounded-lg transition-colors"
                                                        title={t("WhatsApp")}
                                                    >
                                                        <Phone size={12} /> WA
                                                    </a>
                                                )}

                                                {/* Delete */}
                                                <button
                                                    type="button"
                                                    onClick={() => deleteLead(lead)}
                                                    title={t("Supprimer")}
                                                    className="p-1.5 rounded-lg bg-panel-badge text-panel-retard border border-panel-border hover:bg-[var(--panel-danger)] hover:text-panel-heading transition-colors"
                                                >
                                                    <Trash2 size={12} />
                                                </button>
                                            </div>
                                        </div>

                                        {/* Oracle answers : expandable */}
                                        <AnimatePresence>
                                            {expandedId === lead.id && (
                                                <motion.div
                                                    initial={{ opacity: 0, height: 0 }}
                                                    animate={{ opacity: 1, height: 'auto' }}
                                                    exit={{ opacity: 0, height: 0 }}
                                                    transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
                                                    className="overflow-hidden"
                                                >
                                                    <div className="mt-4 pt-4 border-t border-panel-border">
                                                        <div className="flex items-center gap-2 mb-3">
                                                            <Sparkles size={12} className="text-panel-muted" />
                                                            <p className="text-xs font-medium text-panel-muted  ">
                                                                Réponses au test : {lead.client_prenom} {lead.client_nom}
                                                            </p>
                                                        </div>
                                                        {renderOracleAnswers(lead)}

                                                        {/* Service info */}
                                                        <div className="mt-3 flex items-center gap-2">
                                                            <span className="text-xs font-medium bg-panel-badge text-panel-accent border border-panel-border-strong px-3 py-1 rounded-full  ">
                                                                <Briefcase size={10} className="inline mr-1" />
                                                                {lead.recommended_service}
                                                            </span>
                                                            <span className="text-xs text-panel-faint">
                                                                Soumis le {formatDateSafe(lead.created_at, { day: 'numeric', month: 'long', year: 'numeric' })}
                                                            </span>
                                                        </div>
                                                    </div>
                                                </motion.div>
                                            )}
                                        </AnimatePresence>
                                    </motion.div>
                                ))}
                            </div>
                        )}
                    </div>
                )}
            </div>

            {/* Drawer de composition email : monté hors du scroll */}
            <LeadReplyDrawer
                lead={selectedLead}
                onClose={() => setSelectedLead(null)}
                onSent={handleEmailSent}
            />
        </>
    )
}
