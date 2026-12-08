'use client'

import { useState, useEffect } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { TrendUp as TrendingUp, FileText, ChatText as MessageSquare, Clock, CheckCircle as CheckCircle2, ChartBar as BarChart3, Target, Medal as Award, Users, Compass, Briefcase, PencilLine as Edit3, X, FloppyDisk as Save, Star } from '@phosphor-icons/react';
import { pluriel } from '@/lib/utils'

interface PerformanceData {
    totalDossiers: number
    dossiersTermines: number
    dossiersEnCours: number
    dossiersNouveaux: number
    tauxResolution: number
    messagesTotal: number
    messagesLus: number
    messagesRDV: number
    // null = non attribuable à un agent (eligibility_results n'a pas de colonne d'agent)
    leadsTotal: number | null
    leadsContactes: number | null
    leadsHot: number | null
    devisTotal: number
    devisEnvoyes: number
    eventsTotal: number
    clientsUniques: number
    thisMonthDossiers: number
    thisMonthMessages: number
    thisMonthLeads: number | null
}

interface Targets {
    dossiers: number
    messages: number
    leads: number
    devis: number
    rdv: number
}

const DEFAULT_TARGETS: Targets = { dossiers: 10, messages: 50, leads: 20, devis: 10, rdv: 15 }

export default function AgentPerformancesPage() {
    const [perf, setPerf] = useState<PerformanceData>({
        totalDossiers: 0, dossiersTermines: 0, dossiersEnCours: 0, dossiersNouveaux: 0,
        tauxResolution: 0, messagesTotal: 0, messagesLus: 0, messagesRDV: 0,
        leadsTotal: 0, leadsContactes: 0, leadsHot: 0,
        devisTotal: 0, devisEnvoyes: 0, eventsTotal: 0,
        clientsUniques: 0, thisMonthDossiers: 0, thisMonthMessages: 0, thisMonthLeads: 0,
    })
    const [loading, setLoading] = useState(true)
    const [erreur, setErreur] = useState('')
    const [portee, setPortee] = useState<'agent' | 'agence'>('agent')
    const [targets, setTargets] = useState<Targets>(DEFAULT_TARGETS)
    const [showEditTargets, setShowEditTargets] = useState(false)
    const [tempTargets, setTempTargets] = useState<Targets>(DEFAULT_TARGETS)

    // Load saved targets from localStorage
    useEffect(() => {
        try {
            const saved = localStorage.getItem('agent_perf_targets')
            if (saved) {
                const parsed = JSON.parse(saved)
                setTargets(parsed)
                setTempTargets(parsed)
            }
        } catch { /* ignore */ }
    }, [])

    const saveTargets = () => {
        setTargets(tempTargets)
        try { localStorage.setItem('agent_perf_targets', JSON.stringify(tempTargets)) } catch { /* ignore */ }
        setShowEditTargets(false)
    }

    /* Chiffres calculés côté serveur (/api/agent/performances), filtrés sur la
       session : un agent ne voit que SES dossiers (agent_assigne), SES devis
       (documents_financiers.agent_id), SES messages (recipient_id) et SON
       agenda. Avant, l'écran lisait les tables sans filtre depuis le
       navigateur et affichait les totaux de toute l'agence. Un admin garde la
       vue globale. Les leads n'ont pas de colonne d'agent : null pour un agent. */
    useEffect(() => {
        const fetchPerf = async () => {
            try {
                const res = await fetch('/api/agent/performances', { cache: 'no-store' })
                const j = await res.json().catch(() => ({}))
                if (!res.ok || !j.perf) throw new Error(j.error || 'Chargement impossible.')
                setPerf(j.perf as PerformanceData)
                setPortee(j.portee === 'agence' ? 'agence' : 'agent')
            } catch (e) {
                setErreur(e instanceof Error ? e.message : 'Chargement impossible.')
            }
            setLoading(false)
        }
        fetchPerf()
    }, [])

    if (loading) {
        return <div className="flex items-center justify-center h-96"><div className="w-8 h-8 border-2 border-panel-border-strong border-t-emerald-500 rounded-full animate-spin" /></div>
    }

    const kpiCards = [
        { label: 'Dossiers totaux', value: perf.totalDossiers, icon: FileText, color: 'text-panel-accent', bg: 'bg-panel-accent-soft' },
        { label: 'Finalisés', value: perf.dossiersTermines, icon: CheckCircle2, color: 'text-panel-accent', bg: 'bg-panel-accent-soft' },
        { label: 'En cours', value: perf.dossiersEnCours, icon: Clock, color: 'text-panel-muted', bg: 'bg-panel-badge' },
        { label: 'Taux résolution', value: `${perf.tauxResolution}\u202f%`, icon: Target, color: 'text-panel-muted', bg: 'bg-panel-badge' },
        { label: 'Messages reçus', value: perf.messagesTotal, icon: MessageSquare, color: 'text-panel-muted', bg: 'bg-panel-badge' },
        { label: 'Messages lus', value: perf.messagesLus, icon: MessageSquare, color: 'text-panel-muted', bg: 'bg-panel-badge' },
        { label: 'Tests d’éligibilité', value: perf.leadsTotal, icon: Compass, color: 'text-panel-muted', bg: 'bg-panel-badge' },
        { label: 'Leads hot ≥70%', value: perf.leadsHot, icon: TrendingUp, color: 'text-panel-retard', bg: 'bg-panel-badge' },
        { label: 'Leads contactés', value: perf.leadsContactes, icon: Users, color: 'text-panel-accent', bg: 'bg-panel-accent-soft' },
        { label: 'Devis créés', value: perf.devisTotal, icon: Briefcase, color: 'text-panel-muted', bg: 'bg-panel-badge' },
        { label: 'Devis envoyés', value: perf.devisEnvoyes, icon: Briefcase, color: 'text-panel-accent', bg: 'bg-panel-accent-soft' },
        { label: 'Clients uniques', value: perf.clientsUniques, icon: Users, color: 'text-panel-muted', bg: 'bg-panel-badge' },
    ]

    const progressItems = [
        { key: 'dossiers' as keyof Targets, label: 'Dossiers finalisés', current: perf.dossiersTermines, color: 'bg-panel-action', glowColor: '' },
        { key: 'messages' as keyof Targets, label: 'Messages traités', current: perf.messagesLus, color: 'bg-panel-action', glowColor: '' },
        // Leads non attribuables à un agent : la barre n'est affichée qu'en vue agence.
        ...(perf.leadsContactes !== null
            ? [{ key: 'leads' as keyof Targets, label: 'Leads contactés', current: perf.leadsContactes, color: 'bg-panel-action', glowColor: '' }]
            : []),
        { key: 'devis' as keyof Targets, label: 'Devis envoyés', current: perf.devisEnvoyes, color: 'bg-panel-action', glowColor: '' },
        { key: 'rdv' as keyof Targets, label: 'RDV planifiés', current: perf.messagesRDV, color: 'bg-panel-action', glowColor: '' },
    ]

    const targetFields = [
        { key: 'dossiers' as keyof Targets, label: 'Dossiers finalisés', color: 'text-panel-accent' },
        { key: 'messages' as keyof Targets, label: 'Messages traités', color: 'text-panel-muted' },
        { key: 'leads' as keyof Targets, label: 'Leads contactés', color: 'text-panel-muted' },
        { key: 'devis' as keyof Targets, label: 'Devis envoyés', color: 'text-panel-muted' },
        { key: 'rdv' as keyof Targets, label: 'RDV planifiés', color: 'text-panel-muted' },
    ]

    return (
        <div className="space-y-6">
            {/* Header */}
            <div className="flex items-center justify-between">
                <div>
                    <h1 className="text-[28px] leading-[34px] font-medium tracking-[-0.01em] text-panel-heading">Mes performances</h1>
                    <p className="text-panel-muted text-sm mt-1">
                        {portee === 'agence'
                            ? "Vue administrateur : chiffres de toute l'agence"
                            : 'Vos chiffres uniquement : dossiers qui vous sont assignés, vos devis, vos messages et votre agenda'}
                    </p>
                    {erreur && <p className="text-panel-retard text-xs font-medium mt-2">{erreur}</p>}
                </div>
                <button
                    type="button"
                    onClick={() => { setTempTargets(targets); setShowEditTargets(true) }}
                    className="flex items-center gap-2 bg-panel-surface text-panel-muted border border-panel-border px-4 py-2.5 rounded-xl text-sm font-medium hover:bg-panel-hover hover:text-panel-heading transition-colors"
                >
                    <Edit3 size={14} /> Objectifs
                </button>
            </div>

            {/* This Month Summary */}
            <div className="    border border-panel-border-strong rounded-xl p-5">
                <p className="text-xs font-medium text-panel-heading   mb-3">Ce mois-ci</p>
                <div className="grid grid-cols-3 gap-4">
                    {[
                        { label: 'Nouveaux dossiers', value: perf.thisMonthDossiers, icon: FileText },
                        { label: 'Messages reçus', value: perf.thisMonthMessages, icon: MessageSquare },
                        { label: 'Nouveaux leads', value: perf.thisMonthLeads, icon: Compass },
                    ].map(item => (
                        <div key={item.label} className="text-center">
                            <item.icon size={18} className="text-panel-accent mx-auto mb-1" />
                            <p className="text-2xl font-medium text-panel-heading">{item.value ?? '—'}</p>
                            <p className="text-xs text-panel-muted font-medium  ">{item.label}</p>
                        </div>
                    ))}
                </div>
            </div>

            {/* KPI Grid */}
            <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-4 gap-3">
                {kpiCards.map((card, i) => (
                    <motion.div
                        key={card.label}
                        initial={{ opacity: 0, y: 15 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ delay: i * 0.04 }}
                        className="bg-panel-surface border border-panel-border rounded-xl p-4"
                    >
                        <div className={`w-9 h-9 rounded-xl ${card.bg} flex items-center justify-center mb-3`}>
                            <card.icon size={16} className={card.color} />
                        </div>
                        <p className="text-2xl font-medium text-panel-heading">{card.value ?? '—'}</p>
                        <p className="text-xs text-panel-muted font-medium   mt-0.5">{card.label}</p>
                    </motion.div>
                ))}
            </div>

            {/* Progress Bars */}
            <div className="bg-panel-surface border border-panel-border rounded-xl p-6">
                <div className="flex items-center justify-between mb-5">
                    <h2 className="text-sm font-medium text-panel-heading flex items-center gap-2">
                        <BarChart3 size={14} className="text-panel-accent" /> Progression des Objectifs
                    </h2>
                    <button
                        type="button"
                        onClick={() => { setTempTargets(targets); setShowEditTargets(true) }}
                        className="text-xs text-panel-muted hover:text-panel-accent flex items-center gap-1 transition-colors font-medium"
                    >
                        <Edit3 size={11} /> Modifier les objectifs
                    </button>
                </div>
                <div className="space-y-5">
                    {progressItems.map(obj => {
                        const target = targets[obj.key]
                        const pct = target > 0 ? (obj.current / target) * 100 : 0
                        const displayPct = Math.round(pct)
                        const isExceeded = pct >= 100
                        const barWidth = Math.min(pct, 100)

                        return (
                            <div key={obj.key}>
                                <div className="flex items-center justify-between mb-2">
                                    <span className="text-sm text-panel-text font-semibold">{obj.label}</span>
                                    <div className="flex items-center gap-2">
                                        {isExceeded && (
                                            <span className="flex items-center gap-1 text-xs font-medium bg-panel-accent-soft text-panel-accent px-2 py-0.5 rounded-full  ">
                                                <Star size={8} /> Objectif atteint !
                                            </span>
                                        )}
                                        <span className={`text-xs font-medium ${isExceeded ? 'text-panel-accent' : 'text-panel-muted'}`}>
                                            {obj.current} / {target} ({displayPct}&#8239;%)
                                        </span>
                                    </div>
                                </div>
                                <div className="w-full h-2.5 rounded-full bg-panel-badge overflow-hidden">
                                    <motion.div
                                        initial={{ width: 0 }}
                                        animate={{ width: `${barWidth}%` }}
                                        transition={{ duration: 1, ease: 'easeOut' }}
                                        className={`h-full rounded-full ${isExceeded ? 'bg-panel-action' : obj.color}`}
                                    />
                                </div>
                                {isExceeded && (
                                    <p className="text-xs text-panel-accent mt-1 font-medium">
                                        +{obj.current - target} au-delà de l&apos;objectif
                                    </p>
                                )}
                            </div>
                        )
                    })}
                </div>
            </div>

            {/* Achievement Banner */}
            <div className="   border border-panel-border-strong rounded-xl p-6 flex items-center gap-4">
                <Award size={32} className="text-panel-heading flex-shrink-0" />
                <div>
                    <p className="text-sm font-medium text-panel-heading">
                        {perf.tauxResolution >= 80 ? 'Performance Excellente !' :
                            perf.tauxResolution >= 50 ? 'Bonne progression !' :
                                'Continuez vos efforts !'}
                    </p>
                    <p className="text-xs text-panel-muted mt-1">
                        Vous avez finalisé {perf.dossiersTermines} {pluriel(perf.dossiersTermines, 'dossier', 'dossiers')} sur {perf.totalDossiers},
                        {perf.leadsContactes !== null ? `contacté ${perf.leadsContactes} ${pluriel(perf.leadsContactes, 'lead', 'leads')}, ` : ''}traité {perf.messagesLus} {pluriel(perf.messagesLus, 'message', 'messages')},
                        et planifié {perf.eventsTotal} {pluriel(perf.eventsTotal, 'événement', 'événements')} dans l&apos;agenda.
                    </p>
                </div>
            </div>

            {/* Edit Targets Modal */}
            <AnimatePresence>
                {showEditTargets && (
                    <motion.div
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                        className="fixed inset-0 bg-[var(--panel-overlay)] flex items-center justify-center z-50 p-4"
                        onClick={() => setShowEditTargets(false)}
                    >
                        <motion.div
                            initial={{ scale: 0.9, opacity: 0 }}
                            animate={{ scale: 1, opacity: 1 }}
                            exit={{ scale: 0.9, opacity: 0 }}
                            onClick={e => e.stopPropagation()}
                            className="bg-panel-surface border border-panel-border rounded-xl p-6 w-full max-w-md"
                        >
                            <div className="flex items-center justify-between mb-2">
                                <h3 className="text-lg font-medium text-panel-heading">Modifier les objectifs</h3>
                                <button type="button" onClick={() => setShowEditTargets(false)} className="text-panel-muted hover:text-panel-heading" title="Fermer"><X size={18} /></button>
                            </div>
                            <p className="text-xs text-panel-muted mb-5">
                                Définissez vos propres objectifs sans limite. Sauvegardés localement dans votre navigateur.
                            </p>
                            <div className="space-y-4">
                                {targetFields.map(item => (
                                    <div key={item.key} className="flex items-center justify-between gap-4">
                                        <label className={`text-sm font-semibold ${item.color} flex-1`}>{item.label}</label>
                                        <div className="flex items-center gap-2">
                                            <button
                                                type="button"
                                                onClick={() => setTempTargets(prev => ({ ...prev, [item.key]: Math.max(1, prev[item.key] - 5) }))}
                                                className="w-7 h-7 rounded-lg bg-panel-badge text-panel-muted hover:text-panel-heading hover:bg-panel-hover flex items-center justify-center text-sm font-medium transition-colors"
                                            >−</button>
                                            <input
                                                type="number"
                                                min="1"
                                                title={item.label}
                                                placeholder={String(tempTargets[item.key])}
                                                value={tempTargets[item.key]}
                                                onChange={e => setTempTargets(prev => ({ ...prev, [item.key]: Math.max(1, parseInt(e.target.value) || 1) }))}
                                                className="w-20 bg-panel-surface border border-panel-border rounded-xl py-2 px-3 text-panel-heading text-sm text-center focus:outline-none focus:border-panel-accent"
                                            />
                                            <button
                                                type="button"
                                                onClick={() => setTempTargets(prev => ({ ...prev, [item.key]: prev[item.key] + 5 }))}
                                                className="w-7 h-7 rounded-lg bg-panel-badge text-panel-muted hover:text-panel-heading hover:bg-panel-hover flex items-center justify-center text-sm font-medium transition-colors"
                                            >+</button>
                                        </div>
                                    </div>
                                ))}
                            </div>
                            <div className="flex gap-3 mt-6">
                                <button type="button" onClick={() => setShowEditTargets(false)} className="flex-1 py-2.5 rounded-xl border border-panel-border text-panel-muted text-sm font-medium">Annuler</button>
                                <button type="button" onClick={saveTargets} className="flex-1 py-2.5 rounded-xl bg-panel-accent-soft text-panel-accent border border-panel-border-strong text-sm font-medium flex items-center justify-center gap-2 hover:bg-panel-hover transition-colors">
                                    <Save size={14} /> Sauvegarder
                                </button>
                            </div>
                        </motion.div>
                    </motion.div>
                )}
            </AnimatePresence>
        </div>
    )
}
