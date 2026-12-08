'use client'

// ══════════════════════════════════════════════════════════════
//  ADMIN : RECHERCHE GLOBALE
//
//  Un client par nom, e-mail, téléphone, numéro de dossier ou de
//  facture : retrouvé d'un seul champ, à travers dossiers, factures,
//  messages et fiches clients. Résultats groupés, chacun cliquable vers
//  sa section. Requête déclenchée à la frappe (débounce 350 ms).
// ══════════════════════════════════════════════════════════════

import { useState, useEffect, useRef, useCallback, Suspense } from 'react'
import { useSearchParams } from 'next/navigation'
import Link from 'next/link'
import { supabase } from '@/lib/supabase'
import { MagnifyingGlass as Search, CircleNotch as Loader2, FolderOpen, Receipt, ChatText as MessageSquare, User, Phone, Envelope as Mail } from '@phosphor-icons/react';
import { formatPrice, type CurrencyCode } from '@/lib/currency'
import { pluriel } from '@/lib/utils'

interface Resultat {
    dossiers: Array<{ id: string; ref: string; client: string; statut: string; lien: string }>
    factures: Array<{ id: string; numero: string; client: string; total: number; devise: string; statut: string; lien: string }>
    messages: Array<{ id: string; sujet: string; expediteur: string; lien: string }>
    clients: Array<{ id: string; nom: string; email: string; phone: string | null }>
}

const VIDE: Resultat = { dossiers: [], factures: [], messages: [], clients: [] }

/** Le champ de recherche de la barre du haut (Ctrl K) arrive ici avec ?q=. */
export default function AdminRecherchePage() {
    return <Suspense fallback={null}><RechercheDepuisAdresse /></Suspense>
}

function RechercheDepuisAdresse() {
    const q0 = useSearchParams().get('q') ?? ''
    return <Recherche key={q0} initial={q0} />
}

function Recherche({ initial }: { initial: string }) {
    const [q, setQ] = useState(initial)
    const [res, setRes] = useState<Resultat>(VIDE)
    const [total, setTotal] = useState<number | null>(null)
    const [loading, setLoading] = useState(false)
    const timer = useRef<ReturnType<typeof setTimeout> | null>(null)

    const chercher = useCallback(async (terme: string) => {
        if (terme.trim().length < 2) { setRes(VIDE); setTotal(null); return }
        setLoading(true)
        try {
            const { data: { session } } = await supabase.auth.getSession()
            const r = await fetch(`/api/admin/search?q=${encodeURIComponent(terme)}`, {
                headers: session?.access_token ? { Authorization: `Bearer ${session.access_token}` } : {},
                cache: 'no-store',
            })
            const d = await r.json().catch(() => ({}))
            if (r.ok) { setRes(d.resultat || VIDE); setTotal(d.total ?? 0) }
            else { setRes(VIDE); setTotal(null) }
        } finally {
            setLoading(false)
        }
    }, [])

    useEffect(() => {
        if (timer.current) clearTimeout(timer.current)
        timer.current = setTimeout(() => chercher(q), 350)
        return () => { if (timer.current) clearTimeout(timer.current) }
    }, [q, chercher])

    const sectionVide = total === 0

    return (
        <div className="p-4 md:p-8 max-w-4xl mx-auto">
            <div className="flex items-center gap-3 mb-6">
                <div className="w-11 h-11 rounded-xl bg-panel-badge border border-panel-border flex items-center justify-center">
                    <Search className="text-panel-muted" size={22} />
                </div>
                <div>
                    <h1 className="text-[28px] leading-[34px] font-medium tracking-[-0.01em] text-panel-heading">Recherche globale</h1>
                    <p className="text-sm text-panel-muted">Dossiers, factures, messages et clients, d’un seul champ</p>
                </div>
            </div>

            <div className="relative mb-6">
                <Search size={18} className="absolute left-4 top-1/2 -translate-y-1/2 text-panel-muted" />
                {loading && <Loader2 size={16} className="absolute right-4 top-1/2 -translate-y-1/2 text-panel-muted animate-spin" />}
                <input aria-label="Nom, e-mail, téléphone, n° dossier, n° facture…"
                    autoFocus
                    value={q}
                    onChange={e => setQ(e.target.value)}
                    placeholder="Nom, e-mail, téléphone, n° dossier, n° facture…"
                    className="w-full pl-11 pr-11 py-3.5 rounded-xl bg-panel-badge border border-panel-border focus:border-panel-border outline-none text-panel-heading text-sm"
                />
            </div>

            {total !== null && (
                <p className="text-xs text-panel-muted mb-4">{total} {pluriel(total, 'résultat', 'résultats')} pour « {q} »</p>
            )}

            {sectionVide && (
                <div className="text-center py-16 text-panel-muted text-sm">Aucun résultat.</div>
            )}

            <div className="space-y-6">
                <Groupe titre="Clients" icon={User} items={res.clients} vide="Aucun client">
                    {res.clients.map(c => (
                        <div key={c.id} className="flex items-center justify-between gap-3 py-2.5 px-3 rounded-xl hover:bg-panel-hover transition">
                            <div className="min-w-0">
                                <p className="font-medium text-sm text-panel-heading truncate">{c.nom}</p>
                                <div className="flex items-center gap-3 text-xs text-panel-muted">
                                    <span className="flex items-center gap-1"><Mail size={11} /> {c.email}</span>
                                    {c.phone && <span className="flex items-center gap-1"><Phone size={11} /> {c.phone}</span>}
                                </div>
                            </div>
                        </div>
                    ))}
                </Groupe>

                <Groupe titre="Dossiers" icon={FolderOpen} items={res.dossiers} vide="Aucun dossier">
                    {res.dossiers.map(d => (
                        <Link key={d.id} href={d.lien} className="flex items-center justify-between gap-3 py-2.5 px-3 rounded-xl hover:bg-panel-hover transition">
                            <div className="min-w-0">
                                <p className="font-medium text-sm text-panel-heading truncate">{d.ref}</p>
                                <p className="text-xs text-panel-muted truncate">{d.client}</p>
                            </div>
                            <span className="text-xs font-medium px-2 py-0.5 rounded-full bg-panel-active text-panel-faint text-panel-text flex-shrink-0">{d.statut}</span>
                        </Link>
                    ))}
                </Groupe>

                <Groupe titre="Factures" icon={Receipt} items={res.factures} vide="Aucune facture">
                    {res.factures.map(f => (
                        <Link key={f.id} href={f.lien} className="flex items-center justify-between gap-3 py-2.5 px-3 rounded-xl hover:bg-panel-hover transition">
                            <div className="min-w-0">
                                <p className="font-medium text-sm text-panel-heading truncate">{f.numero}</p>
                                <p className="text-xs text-panel-muted truncate">{f.client}</p>
                            </div>
                            <div className="text-right flex-shrink-0">
                                <p className="text-sm font-medium text-panel-heading">{formatPrice(f.total, f.devise as CurrencyCode)}</p>
                                <p className="text-xs text-panel-muted">{f.statut}</p>
                            </div>
                        </Link>
                    ))}
                </Groupe>

                <Groupe titre="Messages" icon={MessageSquare} items={res.messages} vide="Aucun message">
                    {res.messages.map(m => (
                        <Link key={m.id} href={m.lien} className="flex items-center justify-between gap-3 py-2.5 px-3 rounded-xl hover:bg-panel-hover transition">
                            <div className="min-w-0">
                                <p className="font-medium text-sm text-panel-heading truncate">{m.sujet}</p>
                                <p className="text-xs text-panel-muted truncate">{m.expediteur}</p>
                            </div>
                        </Link>
                    ))}
                </Groupe>
            </div>
        </div>
    )
}

function Groupe({ titre, icon: Icon, items, vide, children }: {
    titre: string
    icon: React.ComponentType<{ size?: number; className?: string }>
    items: unknown[]
    vide: string
    children: React.ReactNode
}) {
    if (items.length === 0) return null
    return (
        <div>
            <div className="flex items-center gap-2 mb-2 px-1">
                <Icon size={15} className="text-panel-muted" />
                <h2 className="text-xs font-medium   text-panel-muted">{titre}</h2>
                <span className="text-xs text-panel-muted">({items.length})</span>
            </div>
            <div className=" bg-panel-badge border border-panel-border rounded-xl p-1.5">
                {children || <p className="text-xs text-panel-muted p-3">{vide}</p>}
            </div>
        </div>
    )
}
