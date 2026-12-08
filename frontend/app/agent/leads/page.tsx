'use client'

import { useState, useEffect, useCallback } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { supabase } from '@/lib/supabase'
import { Compass, MagnifyingGlass as Search, Phone, Envelope as Mail, CheckCircle as CheckCircle2, Globe, Briefcase, Star, CaretDown as ChevronDown, CaretUp as ChevronUp, MapPin, Target, Clock, ChatText as MessageSquare, FileText, Lightning as Zap, ArrowClockwise as RefreshCw } from '@phosphor-icons/react';
import LeadReplyDrawer from '@/components/agent/LeadReplyDrawer'
import { Lead } from '@/types/lead'
import { annoncer } from '@/components/panel/Retours'
import { pluriel } from '@/lib/utils'

export default function AgentLeadsPage() {
    const [leads, setLeads] = useState<Lead[]>([])
    const [loading, setLoading] = useState(true)
    const [erreur, setErreur] = useState<string | null>(null)
    const [search, setSearch] = useState('')
    const [filter, setFilter] = useState<'all' | 'hot' | 'not_contacted'>('all')
    const [selectedLead, setSelectedLead] = useState<Lead | null>(null)
    const [expandedId, setExpandedId] = useState<string | null>(null)
    const [newLeadIds, setNewLeadIds] = useState<Set<string>>(new Set())

    const fetchLeads = useCallback(async () => {
        setLoading(true)
        const { data, error } = await supabase
            .from('eligibility_results')
            .select('*')
            .order('created_at', { ascending: false })

        // Échec affiché : une liste vide laissait croire qu'il n'y avait aucun lead.
        setErreur(error ? `Chargement impossible : ${error.message}` : null)
        setLeads((data || []) as Lead[])
        setLoading(false)
    }, [])

    useEffect(() => {
        fetchLeads()
    }, [fetchLeads])

    // Subscription temps réel : nouveaux leads + mises à jour
    useEffect(() => {
        const channel = supabase.channel('leads_realtime')
            .on(
                'postgres_changes',
                { event: 'INSERT', schema: 'public', table: 'eligibility_results' },
                (payload) => {
                    const newLead = payload.new as Lead
                    setLeads(prev => [newLead, ...prev])
                    setNewLeadIds(prev => new Set(prev).add(newLead.id))
                    // Retire le badge "nouveau" après 10s
                    setTimeout(() => {
                        setNewLeadIds(prev => {
                            const next = new Set(prev)
                            next.delete(newLead.id)
                            return next
                        })
                    }, 10000)
                }
            )
            .on(
                'postgres_changes',
                { event: 'UPDATE', schema: 'public', table: 'eligibility_results' },
                (payload) => {
                    const updated = payload.new as Lead
                    setLeads(prev => prev.map(l => l.id === updated.id ? { ...l, ...updated } : l))
                }
            )
            .subscribe()

        return () => { supabase.removeChannel(channel) }
    }, [])

    const toggleContacted = async (lead: Lead) => {
        const newVal = !lead.is_contacted
        const { error } = await supabase
            .from('eligibility_results')
            .update({ is_contacted: newVal })
            .eq('id', lead.id)
        if (error) { annoncer(`Mise à jour impossible : ${error.message}`); return }

        setLeads(prev => prev.map(l => l.id === lead.id ? { ...l, is_contacted: newVal } : l))
    }

    // Appelé par le drawer quand l'email est envoyé avec succès
    const handleEmailSent = (lead: Lead) => {
        if (!lead.is_contacted) {
            toggleContacted(lead)
        }
    }

    const filtered = leads.filter(l => {
        const matchSearch = l.client_nom?.toLowerCase().includes(search.toLowerCase()) ||
            l.client_email?.toLowerCase().includes(search.toLowerCase()) ||
            l.recommended_service?.toLowerCase().includes(search.toLowerCase())

        if (filter === 'hot') return matchSearch && l.eligibility_score >= 70
        if (filter === 'not_contacted') return matchSearch && !l.is_contacted
        return matchSearch
    })

    const scoreColor = (score: number) => {
        if (score >= 80) return 'text-panel-accent bg-panel-accent-soft'
        if (score >= 60) return 'text-panel-muted bg-panel-badge'
        return 'text-panel-retard bg-panel-badge'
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

    const renderOracleAnswers = (lead: Lead) => {
        const answers = lead.answers
        if (!answers || Object.keys(answers).length === 0) {
            return <p className="text-panel-faint text-xs italic">Aucune réponse enregistrée.</p>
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

    if (loading) {
        return (
            <div className="flex items-center justify-center h-96">
                <div className="w-8 h-8 border-2 border-panel-border-strong border-t-emerald-500 rounded-full animate-spin" />
            </div>
        )
    }

    return (
        <>
            <div className="space-y-6">
                {/* Header */}
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                    <div>
                        <h1 className="text-[28px] leading-[34px] font-medium tracking-[-0.01em] text-panel-heading">Pipeline leads</h1>
                        {erreur && <p className="text-panel-retard text-sm font-semibold mt-1">{erreur}</p>}
                        <p className="text-panel-muted text-sm mt-1 flex items-center gap-2">
                            <span>{leads.length} {pluriel(leads.length, 'lead', 'leads')} • {leads.filter(l => !l.is_contacted).length} à contacter</span>
                            <span className="flex items-center gap-1 text-xs font-medium text-panel-accent  ">
                                <span className="w-1.5 h-1.5 rounded-full bg-panel-ok " />
                                Temps réel
                            </span>
                        </p>
                    </div>

                    <div className="flex items-center gap-3 flex-wrap">
                        <button
                            type="button"
                            onClick={() => fetchLeads()}
                            title="Rafraîchir"
                            className="flex items-center gap-1.5 text-xs font-medium bg-panel-badge hover:bg-panel-hover text-panel-muted hover:text-panel-heading px-3 py-2 rounded-xl transition-colors"
                        >
                            <RefreshCw size={13} /> Rafraîchir
                        </button>
                        <div className="relative">
                            <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-panel-muted" />
                            <input aria-label="Rechercher un lead..."
                                type="text"
                                value={search}
                                onChange={(e) => setSearch(e.target.value)}
                                placeholder="Rechercher un lead..."
                                title="Rechercher"
                                className="bg-panel-surface border border-panel-border rounded-xl py-2.5 pl-10 pr-4 text-panel-heading placeholder:text-panel-faint focus:outline-none focus:border-panel-accent text-sm w-full sm:w-56"
                            />
                        </div>

                        <div className="flex gap-1 bg-panel-badge rounded-xl p-1">
                            {[
                                { key: 'all', label: 'Tous' },
                                { key: 'hot', label: 'Hot leads' },
                                { key: 'not_contacted', label: 'À contacter' },
                            ].map((f) => (
                                <button
                                    key={f.key}
                                    type="button"
                                    onClick={() => setFilter(f.key as typeof filter)}
                                    className={`text-xs font-medium px-3 py-1.5 rounded-lg transition-colors ${filter === f.key ? 'bg-panel-accent-soft text-panel-accent' : 'text-panel-muted hover:text-panel-heading'
                                        }`}
                                >
                                    {f.label}
                                </button>
                            ))}
                        </div>
                    </div>
                </div>

                {/* Stats Bar */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div className="bg-panel-surface border border-panel-border rounded-xl p-4 flex items-center gap-3">
                        <div className="w-10 h-10 rounded-xl bg-panel-badge flex items-center justify-center">
                            <Star size={18} className="text-panel-muted" />
                        </div>
                        <div>
                            <p className="text-2xl font-medium text-panel-heading">{leads.filter(l => l.eligibility_score >= 70).length}</p>
                            <p className="text-xs text-panel-muted font-medium  ">Score élevé (≥70%)</p>
                        </div>
                    </div>
                    <div className="bg-panel-surface border border-panel-border rounded-xl p-4 flex items-center gap-3">
                        <div className="w-10 h-10 rounded-xl bg-panel-accent-soft flex items-center justify-center">
                            <CheckCircle2 size={18} className="text-panel-accent" />
                        </div>
                        <div>
                            <p className="text-2xl font-medium text-panel-heading">{leads.filter(l => l.is_contacted).length}</p>
                            <p className="text-xs text-panel-muted font-medium  ">Déjà contactés</p>
                        </div>
                    </div>
                    <div className="bg-panel-surface border border-panel-border rounded-xl p-4 flex items-center gap-3">
                        <div className="w-10 h-10 rounded-xl bg-panel-badge flex items-center justify-center">
                            <Globe size={18} className="text-panel-muted" />
                        </div>
                        <div>
                            <p className="text-2xl font-medium text-panel-heading">{leads.filter(l => l.has_origins).length}</p>
                            <p className="text-xs text-panel-muted font-medium  ">Origines béninoises</p>
                        </div>
                    </div>
                </div>

                {/* Leads List */}
                <div className="bg-panel-badge border border-panel-border rounded-2xl overflow-hidden">
                    <div className="divide-y divide-panel-border">
                        {filtered.length === 0 ? (
                            <div className="p-12 text-center text-panel-muted text-sm">Aucun lead trouvé</div>
                        ) : (
                            filtered.map((lead, i) => (
                                <motion.div
                                    key={lead.id}
                                    initial={{ opacity: 0 }}
                                    animate={{ opacity: 1 }}
                                    transition={{ delay: i * 0.03 }}
                                    className="p-4 hover:bg-panel-hover transition-colors"
                                >
                                    {/* Ligne principale */}
                                    <div className="flex items-center justify-between flex-wrap gap-3">
                                        <div className="flex items-center gap-4">
                                            {/* Score */}
                                            <div className={`w-12 h-12 rounded-xl flex items-center justify-center font-medium text-sm flex-shrink-0 ${scoreColor(lead.eligibility_score)}`}>
                                                {lead.eligibility_score}&#8239;%
                                            </div>

                                            <div>
                                                <div className="flex items-center gap-2 flex-wrap">
                                                    <p className="text-sm font-medium text-panel-heading">{lead.client_nom} {lead.client_prenom}</p>
                                                    {lead.has_origins && <span className="text-xs bg-panel-accent-soft text-panel-accent px-2 py-0.5 rounded-full font-medium flex items-center gap-1"><Globe size={10} /> Origines</span>}
                                                    {newLeadIds.has(lead.id) && (
                                                        <span className="text-xs bg-panel-badge text-panel-muted px-2 py-0.5 rounded-full font-medium ">
                                                            Nouveau
                                                        </span>
                                                    )}
                                                </div>
                                                <div className="flex items-center gap-3 mt-1 text-xs text-panel-muted">
                                                    <span className="flex items-center gap-1"><Mail size={11} />{lead.client_email}</span>
                                                    {lead.client_whatsapp && <span className="flex items-center gap-1"><Phone size={11} />{lead.client_whatsapp}</span>}
                                                </div>
                                            </div>
                                        </div>

                                        <div className="flex items-center gap-2 flex-wrap">
                                            {/* Service Recommandé */}
                                            <span className="hidden lg:flex items-center gap-1 text-xs font-medium bg-panel-badge text-panel-muted px-3 py-1.5 rounded-full">
                                                <Briefcase size={11} /> {lead.recommended_service}
                                            </span>

                                            <span className="text-xs text-panel-faint">
                                                {lead.created_at && !isNaN(new Date(lead.created_at).getTime()) ? new Date(lead.created_at).toLocaleDateString('fr-FR') : '-'}
                                            </span>

                                            {/* Bouton Oracle answers */}
                                            <button
                                                type="button"
                                                onClick={() => setExpandedId(expandedId === lead.id ? null : lead.id)}
                                                className={`flex items-center gap-1 text-xs font-medium px-3 py-1.5 rounded-lg transition-colors border ${
                                                    expandedId === lead.id
                                                        ? 'bg-panel-badge text-panel-muted border-panel-border-strong'
                                                        : 'bg-panel-badge text-panel-muted border-panel-border hover:text-panel-muted hover:border-panel-border-strong'
                                                }`}
                                                title="Voir les réponses au test"
                                            >
                                                <Compass size={11} />
                                                Oracle
                                                {expandedId === lead.id ? <ChevronUp size={11} /> : <ChevronDown size={11} />}
                                            </button>

                                            {/* Toggle Contacted */}
                                            <button
                                                type="button"
                                                onClick={() => toggleContacted(lead)}
                                                className={`text-xs font-medium px-3 py-1.5 rounded-lg transition-colors ${lead.is_contacted
                                                    ? 'bg-panel-accent-soft text-panel-accent'
                                                    : 'bg-panel-badge text-panel-muted hover:bg-panel-hover'
                                                    }`}
                                            >
                                                {lead.is_contacted ? ' Contacté' : 'À contacter'}
                                            </button>

                                            {/* Email Button : ouvre le drawer */}
                                            <button
                                                type="button"
                                                onClick={() => setSelectedLead(lead)}
                                                className="flex items-center gap-1.5 text-xs font-medium bg-panel-badge text-panel-muted hover:bg-panel-hover border border-panel-border hover:border-panel-border px-3 py-1.5 rounded-lg transition-colors"
                                                title="Envoyer un Email"
                                            >
                                                <Mail size={12} /> Répondre
                                            </button>

                                            {/* WhatsApp */}
                                            {lead.client_whatsapp && (
                                                <a
                                                    href={`https://wa.me/${lead.client_whatsapp.replace(/\s+/g, '')}?text=Bonjour%20${lead.client_prenom},%20suite%20%C3%A0%20votre%20test%20d'%C3%A9ligibilit%C3%A9%20Retour%20Gagnant.`}
                                                    target="_blank"
                                                    rel="noopener noreferrer"
                                                    onClick={() => { if (!lead.is_contacted) toggleContacted(lead) }}
                                                    className="flex items-center gap-1 text-xs font-medium bg-panel-accent-soft text-panel-accent hover:bg-panel-hover px-3 py-1.5 rounded-lg transition-colors"
                                                    title="Contacter sur WhatsApp"
                                                >
                                                    <Phone size={12} /> WhatsApp
                                                </a>
                                            )}
                                        </div>
                                    </div>

                                    {/* Panel Oracle Answers : expandable */}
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
                                                        <Compass size={12} className="text-panel-muted" />
                                                        <p className="text-xs font-medium text-panel-muted  ">Réponses complètes au test</p>
                                                    </div>
                                                    {renderOracleAnswers(lead)}
                                                </div>
                                            </motion.div>
                                        )}
                                    </AnimatePresence>
                                </motion.div>
                            ))
                        )}
                    </div>
                </div>
            </div>

            {/* Drawer de composition email : monté en dehors du scroll container */}
            <LeadReplyDrawer
                lead={selectedLead}
                onClose={() => setSelectedLead(null)}
                onSent={handleEmailSent}
            />
        </>
    )
}
