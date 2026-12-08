'use client'

import { useTranslation, T } from '@/lib/translation';
import { useList, useUpdate } from '@refinedev/core'
import { motion, AnimatePresence } from 'framer-motion'
import { Receipt, MagnifyingGlass as Search, CircleNotch as Loader2, CheckCircle as CheckCircle2, Clock, XCircle, ArrowCounterClockwise as RefreshCcw, Truck, X } from '@phosphor-icons/react';
import { useState, useEffect } from 'react'
import { toXOF, loadExchangeRates } from '@/lib/currency-convert'
import { COMMANDE_PAIEMENT_STATUTS, COMMANDE_LIVRAISON_STATUTS } from '@/lib/constants/statuts'
import { Card } from '@/components/ui/card'
import { cn } from '@/lib/utils'
import { libelleMoyenPaiement } from '@/lib/moyen-paiement-libelle'
import { annoncer } from '@/components/panel/Retours'

interface OrderItem {
    id: string
    customer_name?: string
    customer_phone?: string
    product_title?: string
    quantity?: number
    amount?: number
    currency?: string
    payment_status?: string
    payment_method?: string
    transaction_id?: string
    created_at: string
    // Shipping / tracking
    tracking_code?: string | null
    tracking_carrier?: string | null
    tracking_url?: string | null
    shipping_status?: string | null
}

// Référence unique (validée côté serveur par /api/admin/orders/[id]/tracking).
const SHIPPING_STATUSES = COMMANDE_LIVRAISON_STATUTS.map(d => ({ value: d.value, label: d.label }))

// orders.payment_status : libellés/couleurs de la référence unique ; icônes locales.
const ICONES_PAIEMENT: Record<string, typeof Clock> = { pending: Clock, completed: CheckCircle2, abandoned: XCircle, failed: XCircle, refunded: RefreshCcw }
const statusConfig: Record<string, { icon: typeof Clock, label: string, classes: string }> =
    Object.fromEntries(COMMANDE_PAIEMENT_STATUTS.map(d => [d.value, { icon: ICONES_PAIEMENT[d.value] || Clock, label: d.label, classes: d.badge }]))
// Statut inconnu : affiché tel quel (avant : présenté comme « En attente »).
const statutPaiement = (v?: string) => statusConfig[v || ''] || { icon: Clock, label: v || '—', classes: 'bg-panel-badge text-panel-muted border border-panel-border' }

export default function AdminOrdersPage() {
    const { t } = useTranslation();
    const queryResult = useList<OrderItem>({
        resource: 'orders',
        // Avant : 100 commandes max sans pagination à l'écran ; au-delà, revenus et
        // compteurs ignoraient les plus anciennes.
        pagination: { mode: 'off' },
        sorters: [{ field: 'created_at', order: 'desc' }],
    })
    useUpdate() // Refine context : required by parent layout
    const [searchTerm, setSearchTerm] = useState('')
    const [statusFilter, setStatusFilter] = useState<string>('all')

    // ── Modale suivi de colis ──
    const [trackingOrder, setTrackingOrder] = useState<OrderItem | null>(null)
    const [trackingForm, setTrackingForm] = useState({
        tracking_code: '',
        tracking_carrier: '',
        tracking_url: '',
        shipping_status: 'preparing',
        event_description: '',
    })
    const [trackingSaving, setTrackingSaving] = useState(false)

    const openTracking = (order: OrderItem) => {
        setTrackingOrder(order)
        setTrackingForm({
            tracking_code: order.tracking_code || '',
            tracking_carrier: order.tracking_carrier || '',
            tracking_url: order.tracking_url || '',
            shipping_status: order.shipping_status || 'preparing',
            event_description: '',
        })
    }

    const saveTracking = async () => {
        if (!trackingOrder) return
        setTrackingSaving(true)
        try {
            const res = await fetch(`/api/admin/orders/${trackingOrder.id}/tracking`, {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    tracking_code: trackingForm.tracking_code.trim() || null,
                    tracking_carrier: trackingForm.tracking_carrier.trim() || null,
                    tracking_url: trackingForm.tracking_url.trim() || null,
                    shipping_status: trackingForm.shipping_status,
                    event_description: trackingForm.event_description.trim() || undefined,
                }),
            })
            const data = await res.json().catch(() => ({}))
            if (!res.ok || !data.ok) {
                annoncer(`Erreur : ${data.error || 'Mise à jour échouée'}`)
                return
            }
            // Refresh la liste
            queryResult.query?.refetch?.()
            setTrackingOrder(null)
        } catch (e) {
            annoncer(`Erreur : ${e instanceof Error ? e.message : 'inconnue'}`)
        } finally {
            setTrackingSaving(false)
        }
    }

    const data = queryResult.query?.data;
    const isLoading = queryResult.query?.isLoading;
    const items: OrderItem[] = data?.data || []
    const filtered = items.filter((item) => {
        const matchSearch =
            (item.customer_name?.toLowerCase() || '').includes(searchTerm.toLowerCase()) ||
            (item.product_title?.toLowerCase() || '').includes(searchTerm.toLowerCase()) ||
            (item.customer_phone || '').includes(searchTerm)
        const matchStatus = statusFilter === 'all' || item.payment_status === statusFilter
        return matchSearch && matchStatus
    })

    const formatPrice = (price: number) => new Intl.NumberFormat('fr-FR').format(price || 0)
    const formatDate = (date: string) => {
        if (!date) return '-'
        const d = new Date(date)
        return isNaN(d.getTime()) ? '-' : d.toLocaleDateString('fr-FR', {
            day: '2-digit',
            month: 'short',
            year: 'numeric',
            hour: '2-digit',
            minute: '2-digit',
        })
    }

    // Stats
    // Taux réels (table currencies) avant d'agréger : une commande EUR/USD
    // n'est plus additionnée comme des FCFA.
    // (le setState provoque le re-rendu qui recalcule le total avec les vrais taux)
    const [, setTauxPrets] = useState(0)
    useEffect(() => { loadExchangeRates().finally(() => setTauxPrets(n => n + 1)) }, [])
    const totalRevenue = items
        .filter((i) => i.payment_status === 'completed')
        .reduce((sum: number, i) => sum + toXOF(i.amount || 0, i.currency), 0)
    const pendingCount = items.filter((i) => i.payment_status === 'pending').length
    const completedCount = items.filter((i) => i.payment_status === 'completed').length
    const abandonedCount = items.filter((i) => i.payment_status === 'abandoned').length

    return (
        <div className="space-y-10 animate-in fade-in duration-700">
            {/* HEADER */}
            <div className="space-y-2">
                <h1 className="text-[28px] leading-[34px] font-medium tracking-[-0.01em] text-panel-heading">
                    Commandes <span className=" text-panel-heading   "><T>en ligne</T></span>
                </h1>
            </div>

            {/* Stats bar */}
            <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                {[
                    { label: 'Revenu total', value: `${formatPrice(totalRevenue)} XOF`, textClass: 'text-panel-accent' },
                    { label: 'Commandes payees', value: String(completedCount), textClass: 'text-panel-accent' },
                    { label: 'En attente', value: String(pendingCount), textClass: 'text-panel-retard' },
                    { label: 'Paniers abandonnés', value: String(abandonedCount), textClass: 'text-panel-muted' },
                ].map(stat => (
                    <div key={stat.label} className="p-6 rounded-xl bg-panel-surface border border-panel-border">
                        <p className="text-xs font-medium text-panel-muted   mb-1">{stat.label}</p>
                        <p className={`text-2xl font-medium font-heading tracking-tighter ${stat.textClass}`}>{stat.value}</p>
                    </div>
                ))}
            </div>

            {/* Filters */}
            <div className="flex flex-col md:flex-row items-center gap-4">
                <div className="relative flex-1 w-full md:max-w-md">
                    <Search className="absolute left-4 top-1/2 -translate-y-1/2 text-panel-muted" size={18} />
                    <input
                        type="text"
                        placeholder={t("Rechercher par client, produit, telephone...")}
                        value={searchTerm}
                        onChange={e => setSearchTerm(e.target.value)}
                        className="w-full bg-panel-surface border border-panel-border rounded-xl py-3.5 pl-12 pr-4 text-panel-heading focus:outline-none focus:border-panel-accent text-sm"
                    />
                </div>
                <div className="flex items-center gap-1 p-1 bg-panel-surface border border-panel-border rounded-xl overflow-x-auto scrollbar-none">
                    {['all', 'pending', 'completed', 'abandoned', 'failed', 'refunded'].map(s => (
                        <button
                            key={s}
                            onClick={() => setStatusFilter(s)}
                            className={cn(
                                'px-4 py-2 rounded-xl text-xs font-medium   transition-colors whitespace-nowrap',
                                statusFilter === s ? 'bg-panel-action text-panel-on-action shadow-lg' : 'text-panel-muted hover:text-panel-heading'
                            )}
                        >
                            {s === 'all' ? 'Toutes' : statusConfig[s]?.label || s}
                        </button>
                    ))}
                </div>
            </div>

            {/* Orders Table */}
            <Card className="bg-panel-surface border-panel-border rounded-[2rem] overflow-hidden shadow-2xl">
                {isLoading ? (
                    <div className="flex justify-center py-20">
                        <Loader2 className="animate-spin text-panel-accent" size={48} />
                    </div>
                ) : filtered.length > 0 ? (
                    <div className="divide-y divide-panel-border">
                        {/* Header */}
                        <div className="hidden md:grid grid-cols-12 gap-4 px-8 py-4 bg-panel-badge text-xs font-medium text-panel-muted  ">
                            <div className="col-span-2"><T>Client</T></div>
                            <div className="col-span-3"><T>Produit</T></div>
                            <div className="col-span-1"><T>Qte</T></div>
                            <div className="col-span-2"><T>Montant</T></div>
                            <div className="col-span-1"><T>Methode</T></div>
                            <div className="col-span-1"><T>Statut</T></div>
                            <div className="col-span-2"><T>Date</T></div>
                        </div>

                        <AnimatePresence mode="popLayout">
                            {filtered.map((order) => {
                                const status = statutPaiement(order.payment_status as string)
                                const StatusIcon = status.icon

                                return (
                                    <motion.div
                                        key={order.id}
                                        layout
                                        initial={{ opacity: 0 }}
                                        animate={{ opacity: 1 }}
                                        exit={{ opacity: 0 }}
                                        className="grid grid-cols-1 md:grid-cols-12 gap-4 px-8 py-5 hover:bg-panel-hover transition-colors items-center"
                                    >
                                        {/* Client */}
                                        <div className="col-span-2">
                                            <p className="text-sm font-medium text-panel-heading truncate">{order.customer_name}</p>
                                            <p className="text-xs text-panel-muted truncate">{order.customer_phone}</p>
                                        </div>

                                        {/* Product */}
                                        <div className="col-span-3">
                                            <p className="text-sm text-panel-text truncate">{order.product_title || 'Article'}</p>
                                        </div>

                                        {/* Qty */}
                                        <div className="col-span-1">
                                            <span className="text-sm text-panel-muted">{order.quantity || 1}</span>
                                        </div>

                                        {/* Amount */}
                                        <div className="col-span-2">
                                            <p className="text-sm font-medium text-panel-heading">
                                                {formatPrice(order.amount || 0)} <span className="text-panel-muted text-xs">{order.currency || 'XOF'}</span>
                                            </p>
                                        </div>

                                        {/* Method */}
                                        <div className="col-span-1">
                                            <span className="px-2 py-1 rounded-lg bg-panel-badge text-xs font-medium text-panel-muted  ">
                                                {libelleMoyenPaiement(order.payment_method) || '—'}
                                            </span>
                                        </div>

                                        {/* Status */}
                                        <div className="col-span-1">
                                            <span
                                                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-medium   border ${status.classes}`}
                                            >
                                                <StatusIcon size={10} />
                                                {status.label}
                                            </span>
                                        </div>

                                        {/* Date + Tracking */}
                                        <div className="col-span-2 flex items-center justify-between gap-2">
                                            <div className="min-w-0 flex-1">
                                                <p className="text-xs text-panel-muted">{formatDate(order.created_at)}</p>
                                                {order.transaction_id && (
                                                    <p className="text-xs text-panel-muted font-mono mt-0.5 truncate">
                                                        TX: {order.transaction_id.slice(0, 12)}...
                                                    </p>
                                                )}
                                                {order.tracking_code && (
                                                    <p className="text-xs text-panel-heading font-mono mt-0.5 truncate">
                                                         {order.tracking_code}
                                                    </p>
                                                )}
                                            </div>
                                            <button
                                                type="button"
                                                onClick={() => openTracking(order)}
                                                title={order.tracking_code ? t('Modifier le suivi') : t('Renseigner le suivi')}
                                                className="shrink-0 p-2 rounded-lg bg-panel-badge hover:bg-panel-hover hover:text-panel-accent text-panel-muted transition-colors"
                                            >
                                                <Truck size={14} />
                                            </button>
                                        </div>
                                    </motion.div>
                                )
                            })}
                        </AnimatePresence>
                    </div>
                ) : (
                    <div className="flex flex-col items-center justify-center py-32 space-y-4">
                        <Receipt size={48} className="text-panel-muted" />
                        <p className="text-panel-muted font-medium   text-xs">
                            Aucune commande trouvee.
                        </p>
                    </div>
                )}
            </Card>

            {/* ── Modale suivi de colis ── */}
            <AnimatePresence>
                {trackingOrder && (
                    <motion.div
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                        className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[var(--panel-overlay)] "
                        onClick={() => !trackingSaving && setTrackingOrder(null)}
                    >
                        <motion.div
                            initial={{ scale: 0.95, opacity: 0 }}
                            animate={{ scale: 1, opacity: 1 }}
                            exit={{ scale: 0.95, opacity: 0 }}
                            onClick={(e) => e.stopPropagation()}
                            className="w-full max-w-lg bg-panel-surface border border-panel-border rounded-2xl shadow-2xl overflow-hidden"
                        >
                            <div className="flex items-center justify-between px-6 py-4 border-b border-panel-border">
                                <div className="flex items-center gap-3">
                                    <div className="w-10 h-10 rounded-lg bg-panel-badge flex items-center justify-center">
                                        <Truck size={18} className="text-panel-accent" />
                                    </div>
                                    <div>
                                        <h3 className="text-panel-heading font-medium text-sm  ">
                                            <T>Suivi de colis</T>
                                        </h3>
                                        <p className="text-xs text-panel-muted truncate">
                                            {trackingOrder.customer_name} · {trackingOrder.product_title || 'Commande'}
                                        </p>
                                    </div>
                                </div>
                                <button
                                    type="button"
                                    aria-label={t('Fermer')}
                                    title={t('Fermer')}
                                    onClick={() => !trackingSaving && setTrackingOrder(null)}
                                    className="p-2 rounded-lg hover:bg-panel-hover text-panel-muted"
                                >
                                    <X size={18} />
                                </button>
                            </div>

                            <div className="p-6 space-y-4">
                                {/* Statut */}
                                <div>
                                    <label className="block text-xs font-medium text-panel-muted   mb-2">
                                        <T>{"Statut d'expédition"}</T>
                                    </label>
                                    <select
                                        aria-label={t("Statut d'expedition")}
                                        title={t("Statut d'expedition")}
                                        value={trackingForm.shipping_status}
                                        onChange={(e) => setTrackingForm(f => ({ ...f, shipping_status: e.target.value }))}
                                        className="w-full px-3 py-2.5 rounded-lg bg-panel-badge border border-panel-border text-panel-heading text-sm focus:outline-none focus:border-panel-accent"
                                    >
                                        {SHIPPING_STATUSES.map(s => (
                                            <option key={s.value} value={s.value} className="bg-panel-surface">
                                                {s.label}
                                            </option>
                                        ))}
                                    </select>
                                </div>

                                {/* Code de suivi */}
                                <div>
                                    <label className="block text-xs font-medium text-panel-muted   mb-2">
                                        <T>Code de suivi</T>
                                    </label>
                                    <input aria-label="Code de suivi"
                                        type="text"
                                        value={trackingForm.tracking_code}
                                        onChange={(e) => setTrackingForm(f => ({ ...f, tracking_code: e.target.value }))}
                                        placeholder="UPS123456789BJ"
                                        className="w-full px-3 py-2.5 rounded-lg bg-panel-badge border border-panel-border text-panel-heading text-sm font-mono focus:outline-none focus:border-panel-accent"
                                    />
                                </div>

                                {/* Transporteur */}
                                <div>
                                    <label className="block text-xs font-medium text-panel-muted   mb-2">
                                        <T>Transporteur</T>
                                    </label>
                                    <input aria-label="Transporteur"
                                        type="text"
                                        value={trackingForm.tracking_carrier}
                                        onChange={(e) => setTrackingForm(f => ({ ...f, tracking_carrier: e.target.value }))}
                                        placeholder="Bénin Post / DHL / Chronopost..."
                                        className="w-full px-3 py-2.5 rounded-lg bg-panel-badge border border-panel-border text-panel-heading text-sm focus:outline-none focus:border-panel-accent"
                                    />
                                </div>

                                {/* URL transporteur */}
                                <div>
                                    <label className="block text-xs font-medium text-panel-muted   mb-2">
                                        <T>Lien de suivi (optionnel)</T>
                                    </label>
                                    <input aria-label="Lien de suivi (optionnel)"
                                        type="url"
                                        value={trackingForm.tracking_url}
                                        onChange={(e) => setTrackingForm(f => ({ ...f, tracking_url: e.target.value }))}
                                        placeholder="https://..."
                                        className="w-full px-3 py-2.5 rounded-lg bg-panel-badge border border-panel-border text-panel-heading text-sm focus:outline-none focus:border-panel-accent"
                                    />
                                </div>

                                {/* Note événement */}
                                <div>
                                    <label className="block text-xs font-medium text-panel-muted   mb-2">
                                        <T>Note evenement (optionnel)</T>
                                    </label>
                                    <textarea aria-label="Note evenement (optionnel)"
                                        value={trackingForm.event_description}
                                        onChange={(e) => setTrackingForm(f => ({ ...f, event_description: e.target.value }))}
                                        placeholder="Ex: Colis remis au transporteur ce matin"
                                        rows={2}
                                        className="w-full px-3 py-2.5 rounded-lg bg-panel-badge border border-panel-border text-panel-heading text-sm focus:outline-none focus:border-panel-accent resize-none"
                                    />
                                </div>
                            </div>

                            <div className="flex items-center justify-end gap-2 px-6 py-4 border-t border-panel-border bg-panel-badge">
                                <button
                                    type="button"
                                    onClick={() => setTrackingOrder(null)}
                                    disabled={trackingSaving}
                                    className="px-4 py-2 text-xs font-medium text-panel-muted hover:text-panel-heading   transition-colors"
                                >
                                    <T>Annuler</T>
                                </button>
                                <button
                                    type="button"
                                    onClick={saveTracking}
                                    disabled={trackingSaving}
                                    className="px-5 py-2 rounded-lg bg-panel-action hover:bg-panel-hover disabled:opacity-50 text-panel-on-action text-xs font-medium   transition-colors flex items-center gap-2"
                                >
                                    {trackingSaving ? <Loader2 size={14} className="animate-spin" /> : <Truck size={14} />}
                                    <T>Enregistrer</T>
                                </button>
                            </div>
                        </motion.div>
                    </motion.div>
                )}
            </AnimatePresence>
        </div>
    )
}
