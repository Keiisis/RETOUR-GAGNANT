'use client'

import { useState, useEffect } from 'react'
import { motion } from 'framer-motion'
import { supabase } from '@/lib/supabase'
import Link from 'next/link'
import { FileText, Receipt, MagnifyingGlass as Search, Download, Eye, ArrowRight, Funnel as Filter, CreditCard } from '@phosphor-icons/react';
import { EmptyState, RowSkeleton } from '@/components/panel/PanelStates'

interface Doc {
    id: string
    type: 'devis' | 'facture'
    numero: string
    total: number
    status: string
    currency: string
    created_at: string
    signed_at?: string
    signature_url?: string
    items: any[]
}

const STATUS = {
    brouillon: { label: 'Brouillon', cls: 'text-panel-muted bg-panel-badge' },
    envoye: { label: 'En attente', cls: 'text-[var(--panel-accent)] bg-[var(--panel-accent-soft)]' },
    accepte: { label: 'Signé', cls: 'text-panel-accent bg-panel-accent-soft' },
    refuse: { label: 'Refusé', cls: 'text-panel-retard bg-panel-badge' },
    paye: { label: 'Payé', cls: 'text-panel-accent bg-panel-accent-soft' },
    en_retard: { label: 'En retard', cls: 'text-panel-muted bg-panel-badge' },
    annule: { label: 'Annulé', cls: 'text-panel-muted bg-panel-badge' },
}

const fmtN = (n: number) => Math.round(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.')

// Safe date formatter to avoid RangeError: Invalid time value
const formatDateSafe = (dateStr: string | null | undefined) => {
    if (!dateStr) return '-'
    const d = new Date(dateStr)
    return isNaN(d.getTime()) ? '-' : d.toLocaleDateString('fr-FR')
}

const PAGE_SIZE = 20

export default function ClientDocumentsPage() {
    const [docs, setDocs] = useState<Doc[]>([])
    const [loading, setLoading] = useState(true)
    const [loadingMore, setLoadingMore] = useState(false)
    const [hasMore, setHasMore] = useState(false)
    const [page, setPage] = useState(0)
    const [search, setSearch] = useState('')
    const [filter, setFilter] = useState<'all' | 'devis' | 'facture' | 'paye'>('all')
    const [userId, setUserId] = useState('')
    const [userEmail, setUserEmail] = useState('')

    const fetchDocs = async (userId: string, email: string, pageNum: number, append = false) => {
        const { data } = await supabase
            .from('documents_financiers')
            .select('id, type, numero, total, status, currency, created_at, signed_at, signature_url, items')
            .or(`client_id.eq.${userId},client_email.eq.${email}`)
            .order('created_at', { ascending: false })
            .range(pageNum * PAGE_SIZE, (pageNum + 1) * PAGE_SIZE - 1)

        const results = data as Doc[] || []
        setHasMore(results.length === PAGE_SIZE)
        if (append) setDocs(prev => [...prev, ...results])
        else setDocs(results)
    }

    useEffect(() => {
        const load = async () => {
            const { data: { session } } = await supabase.auth.getSession()
            if (!session?.user) return
            const email = session.user.email || ''
            setUserId(session.user.id)
            setUserEmail(email)
            await fetchDocs(session.user.id, email, 0)
            setLoading(false)
        }
        load()
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [])

    const loadMore = async () => {
        setLoadingMore(true)
        const nextPage = page + 1
        await fetchDocs(userId, userEmail, nextPage, true)
        setPage(nextPage)
        setLoadingMore(false)
    }

    const filtered = docs.filter(d => {
        const matchSearch = d.numero?.toLowerCase().includes(search.toLowerCase())
        const matchFilter = filter === 'all' || d.type === filter || (filter === 'paye' && d.status === 'paye')
        return matchSearch && matchFilter
    })

    const devisCount = docs.filter(d => d.type === 'devis').length
    const factureCount = docs.filter(d => d.type === 'facture').length
    const toSign = docs.filter(d => d.type === 'devis' && d.status === 'envoye').length
    const toPay = docs.filter(d => d.type === 'facture' && d.status === 'envoye').length

    return (
        <div className="space-y-6">
            <div>
                <h1 className="text-[28px] leading-[34px] font-medium tracking-[-0.01em] text-panel-heading">Devis et factures</h1>
                <p className="text-panel-muted text-sm mt-1">Consultez, signez et téléchargez vos documents.</p>
            </div>

            {/* Summary */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {[
                    { label: 'Total devis', value: devisCount, color: 'text-[var(--panel-accent)]' },
                    { label: 'Total factures', value: factureCount, color: 'text-panel-accent' },
                    { label: 'Devis à signer', value: toSign, color: 'text-panel-muted', alert: toSign > 0 },
                    { label: 'Factures à payer', value: toPay, color: 'text-panel-muted', alert: toPay > 0 },
                ].map(s => (
                    <div key={s.label} className={`bg-panel-surface rounded-xl p-4 border ${s.alert ? 'border-panel-border-strong' : 'border-panel-border'}`}>
                        <p className={`text-2xl font-medium ${s.color}`}>{s.value}</p>
                        <p className="text-xs text-panel-muted mt-1">{s.label}</p>
                    </div>
                ))}
            </div>

            {/* Filters */}
            <div className="flex flex-col sm:flex-row gap-3">
                <div className="relative flex-1">
                    <Search size={14} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-panel-faint" />
                    <input aria-label="Rechercher par numéro..." type="text" value={search} onChange={e => setSearch(e.target.value)}
                        placeholder="Rechercher par numéro..."
                        className="w-full bg-panel-surface border border-panel-border rounded-xl py-2.5 pl-10 pr-4 text-panel-heading placeholder:text-panel-faint focus:outline-none focus:border-[var(--panel-accent)] text-sm transition-colors" />
                </div>
                <div className="flex gap-1 bg-panel-surface border border-panel-border rounded-xl p-1">
                    {(['all', 'devis', 'facture', 'paye'] as const).map(f => (
                        <button key={f} onClick={() => setFilter(f)}
                            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${filter === f ? 'bg-[var(--panel-accent-soft)] text-[var(--panel-accent)]' : 'text-panel-muted hover:text-panel-heading'}`}>
                            <Filter size={11} />
                            {f === 'all' ? 'Tous' : f === 'devis' ? 'Devis' : f === 'facture' ? 'Factures' : 'Payés'}
                        </button>
                    ))}
                </div>
            </div>

            {/* List */}
            <div className="bg-panel-surface border border-panel-border rounded-xl overflow-hidden">
                {loading ? (
                    <RowSkeleton rows={5} />
                ) : filtered.length === 0 ? (
                    <EmptyState
                        icon={FileText}
                        title="Aucun document pour le moment"
                        body="Vos devis et vos factures apparaîtront ici dès que votre conseiller les aura émis."
                        action={{ label: 'Voir mes services', href: '/client/services' }}
                    />
                ) : (
                    <div className="divide-y divide-panel-border">
                        {filtered.map((doc, i) => {
                            const s = STATUS[doc.status as keyof typeof STATUS] || { label: doc.status, cls: 'text-panel-muted bg-panel-badge' }
                            const needsAction = (doc.type === 'devis' && doc.status === 'envoye') || (doc.type === 'facture' && doc.status === 'envoye')
                            const canPay = doc.type === 'facture' && doc.status === 'envoye'
                            return (
                                <motion.div key={doc.id} initial={{ opacity: 0, x: -8 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: i * 0.04 }}
                                    className={`flex items-center gap-2 sm:gap-4 px-3 sm:px-5 py-3.5 sm:py-4 hover:bg-panel-hover transition-colors group ${needsAction ? 'border-l-2 border-panel-border-strong' : ''}`}>
                                    <div className={`p-2 sm:p-2.5 rounded-xl flex-shrink-0 ${doc.type === 'devis' ? 'bg-[var(--panel-accent-soft)] text-[var(--panel-accent)]' : 'bg-panel-accent-soft text-panel-accent'}`}>
                                        {doc.type === 'devis' ? <FileText size={15} /> : <Receipt size={15} />}
                                    </div>
                                    <div className="flex-1 min-w-0">
                                        <div className="flex items-center gap-1.5 flex-wrap">
                                            <p className="font-medium text-panel-heading text-sm truncate">{doc.numero}</p>
                                            {needsAction && <span className="text-xs font-medium bg-panel-badge text-panel-muted px-1.5 py-0.5 rounded-full   whitespace-nowrap">Action requise</span>}
                                        </div>
                                        <p className="text-xs text-panel-muted truncate">{formatDateSafe(doc.created_at)} · {doc.items?.length || 0} ligne{(doc.items?.length || 0) > 1 ? 's' : ''}</p>
                                    </div>
                                    <div className="text-right flex-shrink-0">
                                        <p className="font-mono font-medium text-panel-heading text-xs sm:text-sm whitespace-nowrap">{fmtN(doc.total)} <span className="text-panel-muted">{doc.currency || 'XOF'}</span></p>
                                        <span className={`text-xs font-medium px-1.5 py-0.5 rounded-full ${s.cls}`}>{s.label}</span>
                                    </div>
                                    {/* Mobile: show pay button always if needed */}
                                    {canPay && (
                                        <Link href={`/client/payer/${doc.id}`}
                                            className="sm:hidden flex-shrink-0 p-2 rounded-lg bg-panel-badge hover:bg-panel-hover text-panel-muted transition-colors" title="Payer cette facture" aria-label={`Payer ${doc.numero}`}>
                                            <CreditCard size={14} />
                                        </Link>
                                    )}
                                    {/* Desktop: hover action buttons */}
                                    <div className="hidden sm:flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                                        {canPay && (
                                            <Link href={`/client/payer/${doc.id}`}
                                                className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-panel-badge hover:bg-panel-hover text-panel-muted text-xs font-medium transition-colors" title="Payer">
                                                <CreditCard size={12} /> Payer
                                            </Link>
                                        )}
                                        <Link href={`/client/documents/${doc.id}`} className="p-2 rounded-lg hover:bg-panel-hover text-panel-muted hover:text-[var(--panel-accent)] transition-colors" title="Voir" aria-label={`Voir ${doc.numero}`}>
                                            <Eye size={15} />
                                        </Link>
                                        <Link href={`/portail/${doc.id}`} target="_blank" className="p-2 rounded-lg hover:bg-panel-hover text-panel-muted hover:text-panel-accent transition-colors" title="Ouvrir le portail" aria-label={`Ouvrir le portail de ${doc.numero}`}>
                                            <Download size={15} />
                                        </Link>
                                    </div>
                                    <Link href={`/client/documents/${doc.id}`} className="flex-shrink-0" aria-label={`Ouvrir ${doc.numero}`}>
                                        <ArrowRight size={14} className="text-panel-muted group-hover:text-[var(--panel-accent)] transition-colors" />
                                    </Link>
                                </motion.div>
                            )
                        })}
                        {hasMore && !search && filter === 'all' && (
                            <div className="p-4 text-center border-t border-panel-border">
                                <button type="button" onClick={loadMore} disabled={loadingMore}
                                    className="text-sm font-medium text-[var(--panel-accent)] hover:opacity-80 transition-colors disabled:opacity-50 flex items-center gap-2 mx-auto">
                                    {loadingMore ? <span className="w-4 h-4 border-2 border-[var(--panel-accent)]/30 border-t-[var(--panel-accent)] rounded-full animate-spin inline-block" /> : null}
                                    {loadingMore ? 'Chargement...' : 'Charger plus de documents'}
                                </button>
                            </div>
                        )}
                    </div>
                )}
            </div>
        </div>
    )
}
