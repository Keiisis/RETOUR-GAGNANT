'use client'

import { useState, useEffect, useCallback } from 'react'
import { Megaphone, Users, PaperPlaneTilt as Send, CircleNotch as Loader2, CheckCircle as CheckCircle2, Warning as AlertTriangle, Envelope as Mail } from '@phosphor-icons/react';
import { confirmer } from '@/components/panel/Retours'
import { pluriel } from '@/lib/utils'
import { useTri, ThTri, usePagination, PiedTableau } from '@/components/panel/Tableau'

interface Campaign {
    id: string
    subject: string
    status: string
    recipient_count: number
    sent_count: number
    failed_count: number
    sent_by_nom: string | null
    created_at: string
}

interface Subscriber {
    id: string
    email: string
    status: string
    source: string | null
    subscribed_at: string
    unsubscribed_at: string | null
}

export default function AdminNewsletterPage() {
    const [activeSubscribers, setActive] = useState(0)
    const [totalSubscribers, setTotal] = useState(0)
    const [campaigns, setCampaigns] = useState<Campaign[]>([])
    const [subscribers, setSubscribers] = useState<Subscriber[]>([])
    const [loading, setLoading] = useState(true)

    const [subject, setSubject] = useState('')
    const [bodyHtml, setBodyHtml] = useState('')
    const [sending, setSending] = useState(false)
    const [result, setResult] = useState<{ ok: boolean; msg: string } | null>(null)

    const load = useCallback(async () => {
        setLoading(true)
        try {
            const res = await fetch('/api/admin/newsletter', { credentials: 'same-origin', cache: 'no-store' })
            if (res.ok) {
                const j = await res.json()
                setActive(j.activeSubscribers || 0)
                setTotal(j.totalSubscribers || 0)
                setCampaigns(j.campaigns || [])
                setSubscribers(j.subscribers || [])
            }
        } finally { setLoading(false) }
    }, [])

    useEffect(() => { load() }, [load])

    const { triees, tri, trier } = useTri(subscribers, {
        email: a => a.email,
        statut: a => a.status === 'active' ? 'Actif' : 'Désabonné',
        source: a => a.source || 'Site web',
        date: a => a.subscribed_at ? new Date(a.subscribed_at) : null,
    }, { cle: 'date', sens: 'desc' })
    const { visibles, page, pages, setPage } = usePagination(triees)

    const handleSend = async () => {
        if (!subject.trim() || !bodyHtml.trim()) {
            setResult({ ok: false, msg: 'Renseignez le sujet et le contenu.' }); return
        }
        if (!await confirmer(`Envoyer cette newsletter à ${activeSubscribers} ${pluriel(activeSubscribers, 'abonné actif', 'abonnés actifs')} ?`)) return
        setSending(true); setResult(null)
        try {
            const res = await fetch('/api/admin/newsletter', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                credentials: 'same-origin',
                body: JSON.stringify({ subject: subject.trim(), html: bodyHtml.trim() }),
            })
            const j = await res.json()
            if (!res.ok) throw new Error(j.error || `Erreur ${res.status}`)
            setResult({ ok: true, msg: `Envoyée : ${j.sent} ${pluriel(j.sent, 'reçu', 'reçus')}${j.failed ? `, ${j.failed} ${pluriel(j.failed, 'échec', 'échecs')}` : ''} sur ${j.recipients}.` })
            setSubject(''); setBodyHtml('')
            load()
        } catch (e) {
            setResult({ ok: false, msg: e instanceof Error ? e.message : 'Échec envoi' })
        } finally { setSending(false) }
    }

    const fmtDate = (d: string) => new Date(d).toLocaleString('fr-FR', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })
    const statusBadge = (s: string) => s === 'sent' ? 'bg-panel-badge text-panel-accent' : s === 'partial' ? 'bg-panel-badge text-panel-muted' : 'bg-[var(--panel-danger)] text-panel-retard'

    return (
        <div className="p-6 max-w-5xl mx-auto space-y-6">
            <div className="flex items-center gap-3">
                <div className="w-11 h-11 rounded-2xl bg-panel-accent-soft flex items-center justify-center">
                    <Megaphone className="w-6 h-6 text-panel-accent" />
                </div>
                <div>
                    <h1 className="text-[28px] leading-[34px] font-medium tracking-[-0.01em] text-panel-heading">Newsletter</h1>
                    <p className="text-xs text-panel-muted">Diffusez vos actualités aux abonnés du site.</p>
                </div>
            </div>

            {/* Stats */}
            <div className="grid grid-cols-3 gap-4">
                <div className="bg-[var(--panel-surface)] border border-[var(--panel-border)] rounded-xl p-4 shadow-sm">
                    <div className="flex items-center gap-2 text-panel-accent"><Users size={15} /><span className="text-xs font-medium  ">Abonnés actifs</span></div>
                    <p className="text-2xl font-medium text-[var(--panel-text-heading)] mt-1">{loading ? '…' : activeSubscribers}</p>
                </div>
                <div className="bg-[var(--panel-surface)] border border-[var(--panel-border)] rounded-xl p-4 shadow-sm">
                    <div className="flex items-center gap-2 text-panel-muted"><Mail size={15} /><span className="text-xs font-medium  ">Total inscrits</span></div>
                    <p className="text-2xl font-medium text-[var(--panel-text-heading)] mt-1">{loading ? '…' : totalSubscribers}</p>
                </div>
                <div className="bg-[var(--panel-surface)] border border-[var(--panel-border)] rounded-xl p-4 shadow-sm">
                    <div className="flex items-center gap-2 text-panel-muted"><Send size={15} /><span className="text-xs font-medium  ">Campagnes</span></div>
                    <p className="text-2xl font-medium text-[var(--panel-text-heading)] mt-1">{loading ? '…' : campaigns.length}</p>
                </div>
            </div>

            {/* Composer */}
            <div className="bg-[var(--panel-surface)] border border-[var(--panel-border)] rounded-xl p-5 shadow-sm space-y-4">
                <h2 className="text-sm font-medium text-[var(--panel-text-heading)]">Composer une campagne</h2>
                <div>
                    <label className="block text-xs font-medium   text-panel-muted mb-1.5">Sujet</label>
                    <input aria-label="Sujet" value={subject} onChange={e => setSubject(e.target.value)} placeholder="Ex : Nos nouveautés de juin"
                        className="w-full border border-[var(--panel-border)] rounded-xl px-4 py-2.5 text-sm text-[var(--panel-text-heading)] focus:outline-none focus:border-panel-accent" />
                </div>
                <div>
                    <label className="block text-xs font-medium   text-panel-muted mb-1.5">Contenu (HTML autorisé)</label>
                    <textarea aria-label="Contenu (HTML autorisé)" value={bodyHtml} onChange={e => setBodyHtml(e.target.value)} rows={10}
                        placeholder="<h2>Bonjour </h2><p>Voici nos actualités…</p>"
                        className="w-full border border-[var(--panel-border)] rounded-xl px-4 py-3 text-sm text-[var(--panel-text-heading)] font-mono focus:outline-none focus:border-panel-accent resize-y" />
                    <p className="text-xs text-panel-muted mt-1">L&apos;email est automatiquement habillé (logo, bandeau tricolore, lien de désinscription).</p>
                </div>
                {result && (
                    <div className={`flex items-center gap-2 text-xs font-medium px-3 py-2.5 rounded-xl ${result.ok ? 'bg-panel-badge text-panel-accent' : 'bg-[var(--panel-danger)] text-panel-retard'}`}>
                        {result.ok ? <CheckCircle2 size={14} /> : <AlertTriangle size={14} />}{result.msg}
                    </div>
                )}
                <div className="flex justify-end">
                    <button onClick={handleSend} disabled={sending || activeSubscribers === 0}
                        className="flex items-center gap-2 bg-panel-action hover:bg-panel-action-hover text-panel-on-action font-medium text-xs px-6 py-3 rounded-xl transition-colors disabled:opacity-50">
                        {sending ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} />}
                        {sending ? 'Envoi en cours…' : `Envoyer à ${activeSubscribers} ${pluriel(activeSubscribers, 'abonné', 'abonnés')}`}
                    </button>
                </div>
            </div>

            {/* Historique */}
            <div className="bg-[var(--panel-surface)] border border-[var(--panel-border)] rounded-2xl shadow-sm overflow-hidden">
                <div className="p-4 border-b border-[var(--panel-border)]"><h2 className="text-sm font-medium text-[var(--panel-text-heading)]">Historique des campagnes</h2></div>
                {campaigns.length === 0 ? (
                    <p className="text-xs text-panel-muted italic p-5 text-center">Aucune campagne envoyée pour le moment.</p>
                ) : (
                    <div className="overflow-x-auto">
                        <table className="w-full text-xs">
                            <thead><tr className="text-panel-muted border-b border-[var(--panel-border)]">
                                <th className="text-left font-medium px-4 py-2.5">Sujet</th>
                                <th className="text-center font-medium px-3 py-2.5">Statut</th>
                                <th className="text-right font-medium px-3 py-2.5">Reçus</th>
                                <th className="text-right font-medium px-3 py-2.5">Échecs</th>
                                <th className="text-left font-medium px-3 py-2.5">Par</th>
                                <th className="text-right font-medium px-4 py-2.5">Date</th>
                            </tr></thead>
                            <tbody>
                                {campaigns.map(c => (
                                    <tr key={c.id} className="border-b border-[var(--panel-border)] hover:bg-[var(--panel-surface-hover)]">
                                        <td className="px-4 py-2.5 text-[var(--panel-text-heading)] font-semibold truncate max-w-[260px]">{c.subject}</td>
                                        <td className="px-3 py-2.5 text-center"><span className={`text-xs font-medium px-2 py-0.5 rounded-full ${statusBadge(c.status)}`}>{c.status}</span></td>
                                        <td className="px-3 py-2.5 text-right font-mono text-panel-heading">{c.sent_count}/{c.recipient_count}</td>
                                        <td className="px-3 py-2.5 text-right font-mono text-panel-retard">{c.failed_count || '-'}</td>
                                        <td className="px-3 py-2.5 text-panel-muted">{c.sent_by_nom || '-'}</td>
                                        <td className="px-4 py-2.5 text-right text-panel-muted">{fmtDate(c.created_at)}</td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                )}
            </div>

            {/* ═══ LISTE NOMINATIVE DES ABONNÉS ═══ */}
            <div className="bg-[var(--panel-surface)] border border-[var(--panel-border)] rounded-2xl shadow-sm overflow-hidden">
                <div className="px-5 py-4 border-b border-[var(--panel-border)] flex items-center justify-between">
                    <div className="flex items-center gap-2">
                        <Users size={16} className="text-panel-accent" />
                        <h2 className="text-sm font-medium text-[var(--panel-text-heading)]">Abonnés</h2>
                        <span className="text-xs text-panel-muted font-medium">{subscribers.length} {pluriel(subscribers.length, 'inscrit', 'inscrits')} : {activeSubscribers} {pluriel(activeSubscribers, 'actif', 'actifs')}</span>
                    </div>
                </div>
                {loading ? (
                    <div className="flex justify-center py-10"><Loader2 size={22} className="animate-spin text-panel-accent" /></div>
                ) : subscribers.length === 0 ? (
                    <div className="text-center py-10 text-panel-muted text-sm">
                        <Mail size={26} className="mx-auto mb-2 text-panel-text" />
                        Aucun abonné pour le moment.
                    </div>
                ) : (
                    <div className="overflow-x-auto">
                        <table className="w-full text-xs">
                            <thead><tr>
                                <ThTri cle="email" tri={tri} trier={trier} className="px-4">E-mail</ThTri>
                                <ThTri cle="statut" tri={tri} trier={trier}>Statut</ThTri>
                                <ThTri cle="source" tri={tri} trier={trier}>Source</ThTri>
                                <ThTri cle="date" tri={tri} trier={trier} droite className="px-4">Inscrit le</ThTri>
                            </tr></thead>
                            <tbody>
                                {visibles.map(s => (
                                    <tr key={s.id} className="border-b border-[var(--panel-border)] hover:bg-[var(--panel-surface-hover)]">
                                        <td className="px-4 py-2.5 text-[var(--panel-text-heading)] font-semibold">{s.email}</td>
                                        <td className="px-3 py-2.5">
                                            <span className={`panel-etat text-xs font-medium ${s.status === 'active' ? 'panel-etat-ok' : 'panel-etat-neutre'}`}>
                                                {s.status === 'active' ? 'Actif' : 'Désabonné'}
                                            </span>
                                        </td>
                                        <td className="px-3 py-2.5 text-panel-muted">{s.source || 'Site web'}</td>
                                        <td className="px-4 py-2.5 text-right text-panel-muted">{fmtDate(s.subscribed_at)}</td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                        <PiedTableau page={page} pages={pages} setPage={setPage} resume={`${triees.length} ${pluriel(triees.length, 'abonné', 'abonnés')}`} />
                    </div>
                )}
            </div>
        </div>
    )
}
