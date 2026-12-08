'use client'

import { useTranslation, T } from '@/lib/translation';
import { useState, useEffect, useCallback } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { Plus, Trash as Trash2, Pencil as Edit2, MagnifyingGlass as Search, CircleNotch as Loader2, StackSimple as Layers, ArrowClockwise as RefreshCw, ToggleLeft, ToggleRight } from '@phosphor-icons/react';
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { cn, pluriel } from '@/lib/utils'
import { confirmer } from '@/components/panel/Retours'

interface Service {
    id: string
    title: string
    slug: string
    subtitle: string
    description: string
    features: string[]
    pricing_options: Array<{ label: string; price: string }>
    color: string
    icon_type: string
    image_url: string | null
    price_display: string
    order_index: number
    is_active: boolean
    created_at: string
}

export default function AdminServicesPage() {
    const { t } = useTranslation();
    const router = useRouter()
    const [services, setServices] = useState<Service[]>([])
    const [loading, setLoading] = useState(true)
    const [search, setSearch] = useState('')
    const [error, setError] = useState('')

    const fetchServices = useCallback(async () => {
        setLoading(true)
        setError('')
        try {
            const res = await fetch('/api/admin/services')
            if (!res.ok) throw new Error('Erreur chargement services')
            const data = await res.json()
            setServices(data.services || [])
        } catch (e) {
            setError(e instanceof Error ? e.message : 'Erreur inconnue')
        } finally {
            setLoading(false)
        }
    }, [])

    useEffect(() => { fetchServices() }, [fetchServices])

    const toggleActive = async (service: Service) => {
        const res = await fetch(`/api/admin/services/${service.id}`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ is_active: !service.is_active }),
        })
        if (res.ok) {
            setServices(prev => prev.map(s => s.id === service.id ? { ...s, is_active: !s.is_active } : s))
        }
    }

    const deleteService = async (service: Service) => {
        if (!await confirmer(`Supprimer définitivement "${service.title}" ?\nCette action est irréversible.`)) return
        const res = await fetch(`/api/admin/services/${service.id}`, { method: 'DELETE' })
        if (res.ok) {
            setServices(prev => prev.filter(s => s.id !== service.id))
        }
    }

    const filtered = services.filter(s =>
        s.title?.toLowerCase().includes(search.toLowerCase()) ||
        s.slug?.toLowerCase().includes(search.toLowerCase())
    )

    const getEditHref = (service: Service) => {
        if (service.slug === 'nationalite-vip') return '/admin/nationalite/content'
        // Landings dédiées (contenu 100% éditable, style logement/nationalité)
        if (service.slug === 'passeport') return '/admin/services/passeport/content'
        if (service.slug === 'business') return '/admin/services/business/content'
        if (service.slug === 'culture') return '/admin/services/culture/content'
        if (service.slug === 'construction') return '/admin/services/construction/content'
        if (service.slug === 'investissement') return '/admin/services/investissement/content'
        if (service.slug === 'consultation-fa-racines') return '/admin/services/consultation-fa-racines/content'
        if (service.slug === 'langues-racines') return '/admin/services/langues-racines/content'
        if (service.slug === 'recherche-ancestrale') return '/admin/services/recherche-ancestrale/content'
        if (service.slug === 'recap-myafroorigins') return '/admin/services/recap-myafroorigins/content'
        if (service.slug === 'autres') return '/admin/services/autres/content'
        return `/admin/services/edit/${service.id}`
    }

    return (
        <div className="space-y-8 animate-in fade-in duration-700">
            {/* Header */}
            <div className="flex flex-col lg:flex-row justify-between items-start lg:items-end gap-6">
                <div className="space-y-2">
                    <h1 className="text-[28px] leading-[34px] font-medium tracking-[-0.01em] text-panel-heading">
                        Services <span className=" text-panel-heading   "><T>premium</T></span>
                    </h1>
                    <p className="text-sm text-panel-muted">
                        {services.length} {pluriel(services.length, 'service', 'services')} : {services.filter(s => s.is_active).length} {pluriel(services.filter(s => s.is_active).length, 'actif', 'actifs')}
                    </p>
                </div>
                <div className="flex items-center gap-3 flex-wrap">
                    <button
                        type="button"
                        onClick={fetchServices}
                        className="p-3 rounded-xl bg-panel-surface border border-panel-border text-panel-muted hover:text-panel-heading transition-colors"
                        title={t("Rafraîchir")}
                    >
                        <RefreshCw size={16} />
                    </button>
                    <div className="relative">
                        <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 text-panel-muted" size={15} />
                        <input
                            type="text"
                            placeholder={t("Rechercher...")}
                            value={search}
                            onChange={e => setSearch(e.target.value)}
                            className="bg-panel-surface border border-panel-border rounded-xl py-3 pl-10 pr-4 text-panel-heading focus:outline-none focus:border-panel-accent text-sm w-56"
                        />
                    </div>
                    <Link
                        href="/admin/services/create"
                        className="flex items-center gap-2 bg-panel-action hover:bg-panel-action-hover text-panel-on-action font-medium text-xs  px-5 py-3 rounded-xl transition-colors shadow-lg"
                    >
                        <Plus size={16} /> CRÉER UN SERVICE
                    </Link>
                </div>
            </div>

            {error && (
                <div className="p-4 rounded-xl bg-panel-surface border border-panel-border text-panel-retard text-sm">{error}</div>
            )}

            {/* Grid */}
            <div className="bg-panel-surface border border-panel-border rounded-2xl overflow-hidden">
                {loading ? (
                    <div className="flex justify-center py-20">
                        <Loader2 className="animate-spin text-panel-accent" size={36} />
                    </div>
                ) : filtered.length === 0 ? (
                    <div className="flex flex-col items-center justify-center py-24 space-y-3">
                        <Layers size={40} className="text-panel-muted" />
                        <p className="text-panel-muted text-xs font-medium  "><T>Aucun service trouvé</T></p>
                        <Link href="/admin/services/create" className="text-panel-accent text-xs font-medium hover:underline">
                            + Créer le premier service
                        </Link>
                    </div>
                ) : (
                    <div className="divide-y divide-panel-border">
                        {/* Table header */}
                        <div className="hidden md:grid grid-cols-12 gap-4 px-6 py-3 bg-panel-badge text-xs font-medium text-panel-faint  ">
                            <div className="col-span-1"><T>Ordre</T></div>
                            <div className="col-span-3"><T>Service</T></div>
                            <div className="col-span-2"><T>Slug</T></div>
                            <div className="col-span-3"><T>Prix</T></div>
                            <div className="col-span-1"><T>Options</T></div>
                            <div className="col-span-1"><T>Statut</T></div>
                            <div className="col-span-1 text-right"><T>Actions</T></div>
                        </div>
                        <AnimatePresence mode="popLayout">
                            {filtered.map(service => (
                                <motion.div
                                    key={service.id}
                                    layout
                                    initial={{ opacity: 0 }}
                                    animate={{ opacity: 1 }}
                                    exit={{ opacity: 0 }}
                                    className="grid grid-cols-1 md:grid-cols-12 gap-4 px-6 py-5 hover:bg-panel-hover transition-colors items-center"
                                >
                                    {/* Order */}
                                    <div className="col-span-1">
                                        <span className="text-xs font-medium text-panel-faint">#{service.order_index}</span>
                                    </div>

                                    {/* Title + color indicator */}
                                    <div className="col-span-3 flex items-center gap-3">
                                        <div
                                            className="w-8 h-8 rounded-lg flex-shrink-0"
                                            style={{ backgroundColor: (service.color || '#008751') + '20', border: `1px solid ${service.color || '#008751'}40` }}
                                        >
                                            {service.image_url ? (
                                                <img src={service.image_url} alt="" className="w-full h-full object-contain p-1" />
                                            ) : (
                                                <div className="w-full h-full rounded-lg" style={{ backgroundColor: service.color || '#008751' }} />
                                            )}
                                        </div>
                                        <div className="min-w-0">
                                            <p className="text-sm font-medium text-panel-heading truncate">{service.title}</p>
                                            <p className="text-xs text-panel-muted truncate">{service.subtitle}</p>
                                        </div>
                                    </div>

                                    {/* Slug */}
                                    <div className="col-span-2">
                                        <span className="text-xs font-mono text-panel-muted bg-panel-badge px-2 py-1 rounded">
                                            /{service.slug}
                                        </span>
                                    </div>

                                    {/* Price */}
                                    <div className="col-span-3">
                                        <p className="text-xs font-medium text-panel-heading">{service.price_display || '-'}</p>
                                    </div>

                                    {/* Pricing options count */}
                                    <div className="col-span-1">
                                        <span className="text-xs text-panel-muted">
                                            {(service.pricing_options || []).length} {pluriel((service.pricing_options || []).length, 'option', 'options')}
                                        </span>
                                    </div>

                                    {/* Active toggle */}
                                    <div className="col-span-1">
                                        <button
                                            type="button"
                                            onClick={() => toggleActive(service)}
                                            className={cn(
                                                'transition-colors',
                                                service.is_active ? 'text-panel-accent' : 'text-panel-faint'
                                            )}
                                            title={service.is_active ? 'Désactiver' : 'Activer'}
                                        >
                                            {service.is_active
                                                ? <ToggleRight size={20} />
                                                : <ToggleLeft size={20} />
                                            }
                                        </button>
                                    </div>

                                    {/* Actions */}
                                    <div className="col-span-1 flex items-center justify-end gap-2">
                                        <button
                                            type="button"
                                            onClick={() => router.push(getEditHref(service))}
                                            className="p-2 rounded-xl bg-panel-surface text-panel-muted border border-panel-border hover:bg-panel-hover hover:text-panel-heading transition-colors"
                                            title={t("Modifier")}
                                        >
                                            <Edit2 size={13} />
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => deleteService(service)}
                                            className="p-2 rounded-xl bg-panel-surface text-panel-retard border border-panel-border hover:bg-[var(--panel-danger)] hover:text-panel-heading transition-colors"
                                            title={t("Supprimer")}
                                        >
                                            <Trash2 size={13} />
                                        </button>
                                    </div>
                                </motion.div>
                            ))}
                        </AnimatePresence>
                    </div>
                )}
            </div>
        </div>
    )
}
