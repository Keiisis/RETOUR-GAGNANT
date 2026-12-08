'use client'

import { useTranslation, T } from '@/lib/translation';
import { useState, useEffect, useCallback } from 'react'
import Link from 'next/link'
import { Calendar, Plus, Trash as Trash2, PencilSimple as Edit, Users, Crown, MagnifyingGlass as Search, CaretDown as ChevronDown, ArrowSquareOut as ExternalLink, QrCode } from '@phosphor-icons/react';
import { annoncer, confirmer } from '@/components/panel/Retours'

interface EventData {
    id: string; title: string; slug: string; status: string
    start_date: string; location: string; category: string
    price_standard: number; price_vip: number; currency: string
    max_capacity: number; is_featured: boolean; cover_image_url: string
}

const formatDate = (d: string) => {
    if (!d) return '-'
    const dateObj = new Date(d)
    return isNaN(dateObj.getTime()) ? '-' : dateObj.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' })
}
const formatPrice = (n: number) => new Intl.NumberFormat('fr-FR').format(n)

export default function AdminEventsPage() {
    const { t } = useTranslation();
    const [events, setEvents] = useState<EventData[]>([])
    const [loading, setLoading] = useState(true)
    const [search, setSearch] = useState('')
    const [deleting, setDeleting] = useState<string | null>(null)

    /* Avant : useCallback dépendait de `loading` et l'effet de fetchEvents →
       chaque fin de chargement recréait la fonction, relançait l'effet, qui
       remettait loading à true… : boucle de requêtes /api/events sans fin. */
    const fetchEvents = useCallback(() => {
        setLoading(true)
        fetch('/api/events?admin=true')
            .then(async r => {
                const d = await r.json().catch(() => ({}))
                // Avant : une erreur affichait « aucun événement » sans explication.
                if (!r.ok) throw new Error(d.error || `HTTP ${r.status}`)
                return d
            })
            .then(d => setEvents(d.events || []))
            .catch((e) => annoncer(`Événements non chargés : ${e instanceof Error ? e.message : 'erreur réseau'}`))
            .finally(() => setLoading(false))
    }, [])

    useEffect(() => { fetchEvents() }, [fetchEvents])

    const handleDelete = async (id: string) => {
        if (!await confirmer('Supprimer cet événement ?')) return
        setDeleting(id)
        // Avant : réponse ignorée (403/500 muets) et erreurs réseau avalées.
        try {
            const res = await fetch(`/api/events/${id}`, { method: 'DELETE' })
            if (!res.ok) {
                const d = await res.json().catch(() => ({}))
                annoncer(`Suppression impossible : ${d.error || `HTTP ${res.status}`}`)
            }
            fetchEvents()
        } catch (e) {
            annoncer(`Suppression impossible : ${e instanceof Error ? e.message : 'erreur réseau'}`)
        }
        setDeleting(null)
    }

    const handleStatusChange = async (id: string, status: string) => {
        try {
            const res = await fetch(`/api/events/${id}`, {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ status }),
            })
            if (!res.ok) {
                const d = await res.json().catch(() => ({}))
                annoncer(`Statut non modifié : ${d.error || `HTTP ${res.status}`}`)
            }
        } catch (e) {
            annoncer(`Statut non modifié : ${e instanceof Error ? e.message : 'erreur réseau'}`)
        }
        fetchEvents()
    }

    const filtered = events.filter(e => !search || e.title.toLowerCase().includes(search.toLowerCase()))

    return (
        <div className="space-y-6">
            {/* Header */}
            <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
                <div>
                    <h1 className="text-[28px] leading-[34px] font-medium tracking-[-0.01em] text-panel-heading">
                        Événements
                    </h1>
                    <p className="text-sm text-panel-muted mt-1">{events.length} événement{events.length > 1 ? 's' : ''}</p>
                </div>
                <Link href="/admin/evenements/create"
                    className="flex items-center gap-2 px-5 py-3 rounded-2xl text-xs font-medium text-panel-heading transition-colors "
                    style={{ background: 'var(--panel-action)', color: 'var(--panel-on-action)' }}>
                    <Plus size={14} /> Créer un événement
                </Link>
            </div>

            {/* Search */}
            <div className="relative max-w-sm">
                <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-panel-faint" />
                <input type="text" value={search} onChange={e => setSearch(e.target.value)} placeholder={t("Rechercher...")}
                    className="w-full pl-9 pr-4 py-2.5 rounded-xl bg-panel-surface border border-panel-border text-sm text-panel-heading focus:outline-none focus:border-panel-accent" />
            </div>

            {/* Table */}
            {loading ? (
                <div className="space-y-3">{Array.from({ length: 4 }).map((_, i) => <div key={i} className="h-16 rounded-xl bg-panel-badge " />)}</div>
            ) : filtered.length === 0 ? (
                <div className="text-center py-16">
                    <Calendar size={40} className="mx-auto text-panel-muted mb-3" />
                    <p className="text-panel-muted font-medium text-sm"><T>Aucun événement</T></p>
                </div>
            ) : (
                <div className="rounded-2xl border border-panel-border overflow-hidden"
                    style={{ background: 'var(--panel-surface)' }}>
                    <div className="overflow-x-auto">
                        <table className="w-full text-sm">
                            <thead>
                                <tr className="border-b border-panel-border">
                                    <th className="text-left px-5 py-3 text-xs font-medium text-panel-faint  "><T>Événement</T></th>
                                    <th className="text-left px-5 py-3 text-xs font-medium text-panel-faint  "><T>Date</T></th>
                                    <th className="text-left px-5 py-3 text-xs font-medium text-panel-faint  "><T>Prix</T></th>
                                    <th className="text-left px-5 py-3 text-xs font-medium text-panel-faint  "><T>Statut</T></th>
                                    <th className="text-right px-5 py-3 text-xs font-medium text-panel-faint  "><T>Actions</T></th>
                                </tr>
                            </thead>
                            <tbody>
                                {filtered.map(evt => {
                                    return (
                                        <tr key={evt.id} className="border-b border-panel-border hover:bg-panel-hover transition-colors">
                                            <td className="px-5 py-4">
                                                <div className="flex items-center gap-3">
                                                    <div className="w-10 h-10 rounded-xl bg-panel-accent-soft flex items-center justify-center flex-shrink-0">
                                                        <Calendar size={16} className="text-panel-accent" />
                                                    </div>
                                                    <div>
                                                        <div className="font-medium text-panel-heading text-xs">{evt.title}</div>
                                                        <div className="text-xs text-panel-faint">{evt.location || '-'}</div>
                                                    </div>
                                                </div>
                                            </td>
                                            <td className="px-5 py-4 text-xs text-panel-muted">{formatDate(evt.start_date)}</td>
                                            <td className="px-5 py-4">
                                                <div className="text-xs font-medium text-panel-accent">{formatPrice(evt.price_standard)} <span className="text-panel-faint">{evt.currency}</span></div>
                                                {evt.price_vip > 0 && <div className="text-xs text-panel-faint flex items-center gap-1"><Crown size={9} className="text-panel-accent" /> VIP: {formatPrice(evt.price_vip)}</div>}
                                            </td>
                                            <td className="px-5 py-4">
                                                <div className="relative inline-block">
                                                    <select
                                                        value={evt.status}
                                                        onChange={e => handleStatusChange(evt.id, e.target.value)}
                                                        className="appearance-none px-3 py-1.5 pr-7 rounded-full text-xs font-medium border border-panel-border bg-panel-badge text-panel-heading cursor-pointer"
                                                        aria-label="Changer le statut"
                                                    >
                                                        <option value="draft"><T>Brouillon</T></option>
                                                        <option value="published"><T>Publié</T></option>
                                                        <option value="cancelled"><T>Annulé</T></option>
                                                        <option value="completed"><T>Terminé</T></option>
                                                    </select>
                                                    <ChevronDown size={10} className="absolute right-2 top-1/2 -translate-y-1/2 pointer-events-none text-panel-muted" />
                                                </div>
                                            </td>
                                            <td className="px-5 py-4">
                                                <div className="flex items-center justify-end gap-1">
                                                    <Link href={`/evenements/${evt.slug}`}
                                                        className="w-8 h-8 rounded-lg bg-panel-badge flex items-center justify-center text-panel-muted hover:text-panel-accent hover:bg-panel-hover transition-colors" title={t("Voir")} aria-label={t("Voir l'événement en ligne")}>
                                                        <ExternalLink size={13} />
                                                    </Link>
                                                    <Link href={`/admin/evenements/edit/${evt.id}`}
                                                        className="w-8 h-8 rounded-lg bg-panel-badge flex items-center justify-center text-panel-muted hover:text-panel-accent hover:bg-panel-hover transition-colors" title={t("Modifier")} aria-label={t("Modifier l'événement")}>
                                                        <Edit size={13} />
                                                    </Link>
                                                    <Link href={`/admin/evenements/${evt.id}/registrations`}
                                                        className="w-8 h-8 rounded-lg bg-panel-badge flex items-center justify-center text-panel-muted hover:text-panel-muted hover:bg-panel-hover transition-colors" title={t("Inscrits")} aria-label={t("Voir les inscriptions de l'événement")}>
                                                        <Users size={13} />
                                                    </Link>
                                                    {/* Le contrôle d'entrée, en clair depuis la liste.
                                                        Il n'était atteignable qu'en ouvrant « Inscrits »
                                                        puis en cherchant un bouton au fond du panneau :
                                                        trois clics et une icône grise sans libellé pour
                                                        l'action la plus opérationnelle qui soit. */}
                                                    <Link href={`/admin/evenements/${evt.id}/registrations?scan=1`}
                                                        className="flex items-center gap-1.5 h-8 px-3 rounded-lg bg-panel-action text-panel-on-action text-xs font-medium hover:bg-panel-action-hover transition-colors" title={t("Scanner les billets")} aria-label={t("Scanner les billets à l'entrée")}>
                                                        <QrCode size={13} weight="bold" /> <T>Scanner</T>
                                                    </Link>
                                                    <button onClick={() => handleDelete(evt.id)} disabled={deleting === evt.id}
                                                        className="w-8 h-8 rounded-lg bg-panel-badge flex items-center justify-center text-panel-muted hover:text-panel-retard hover:bg-panel-hover transition-colors cursor-pointer disabled:opacity-30" title={t("Supprimer")} aria-label={t("Supprimer l'événement")}>
                                                        <Trash2 size={13} />
                                                    </button>
                                                </div>
                                            </td>
                                        </tr>
                                    )
                                })}
                            </tbody>
                        </table>
                    </div>
                </div>
            )}
        </div>
    )
}
