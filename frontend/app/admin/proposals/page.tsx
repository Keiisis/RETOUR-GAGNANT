'use client'

import { useState, useEffect, useMemo, useCallback } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { getProposalsList, deleteProposal } from '@/app/actions/ai-proposals'
import EnvoyerDansApp, { BadgeRattachement, type Rattachement } from '@/components/proposals/EnvoyerDansApp'
import { Plus, FileText, Globe, ArrowRight, CircleNotch as Loader2, Play, MagicWand as Wand2, X, MagnifyingGlass as Search, Check, Star, MapPin, Buildings as Hotel, ForkKnife as UtensilsCrossed, Car, Compass, Trash as Trash2, Copy, TrendUp as TrendingUp, ChartBar as BarChart3, CheckCircle } from '@phosphor-icons/react';
import { useRouter } from 'next/navigation'
import { formatCurrencySync, convertCurrency, refreshRates, type CurrencyCode } from '@/lib/currency'
import { annoncer, confirmer } from '@/components/panel/Retours'
import { pluriel, pourcent } from '@/lib/utils'

interface Proposal {
    id: string
    secret_key: string
    client_name: string
    destination: string
    status: string
    total_amount: number
    created_at: string
    currency?: string
}

interface ScrapedItem {
    id: string
    category: string
    title: string
    address: string
    rating: number
    reviews: number
    image_url: string | null
    url?: string | null
    selected: boolean
}

interface ScrapedImage {
    id: string
    title: string
    url: string
    thumbnail: string
}

type ModalStep = 'form' | 'scraping' | 'selecting' | 'generating'

const CATEGORY_META: Record<string, { label: string, icon: React.ReactNode, color: string, bg: string }> = {
    hotel: { label: 'Hébergements', icon: <Hotel className="w-5 h-5" />, color: 'text-panel-muted', bg: 'bg-panel-badge border-panel-border' },
    restaurant: { label: 'Restaurants', icon: <UtensilsCrossed className="w-5 h-5" />, color: 'text-panel-muted', bg: 'bg-panel-badge border-panel-border' },
    activity: { label: 'Activités & visites', icon: <Compass className="w-5 h-5" />, color: 'text-panel-accent', bg: 'bg-panel-accent-soft border-panel-border-strong' },
    transport: { label: 'Transport', icon: <Car className="w-5 h-5" />, color: 'text-panel-muted', bg: 'bg-panel-badge border-panel-border' },
}

export default function AdminProposalsPage() {
    const [proposals, setProposals] = useState<Proposal[]>([])
    /* Rattachement à un compte client : c'est ce qui distingue une proposition
       simplement partagée par lien d'une proposition envoyée DANS l'application.
       Ces colonnes vivent sur la table ; la liste vient d'une vue qui ne les
       expose pas — on les charge à côté et on fusionne. */
    const [rattachements, setRattachements] = useState<Record<string, Rattachement>>({})
    const chargerRattachements = useCallback(async () => {
        try {
            const res = await fetch('/api/proposals/rattachements')
            const j = await res.json()
            setRattachements(j.rattachements || {})
        } catch { /* la liste reste utilisable sans les badges */ }
    }, [])
    useEffect(() => { chargerRattachements() }, [chargerRattachements])
    const [loading, setLoading] = useState(true)
    const [newModalOpen, setNewModalOpen] = useState(false)
    const [modalStep, setModalStep] = useState<ModalStep>('form')
    const [searchTerm, setSearchTerm] = useState('')
    const [statusFilter, setStatusFilter] = useState('all')
    const router = useRouter()

    // Form state
    const [formData, setFormData] = useState({
        client_name: '', client_email: '', client_phone: '',
        destination: '', start_date: '', end_date: '',
        budget: '', activities: '', notes: '', currency: 'XOF',
        // Le mobile affiche cette valeur telle quelle : sans elle, il devrait
        // inventer un nombre de voyageurs.
        nb_voyageurs: '1'
    })
    const [, setIsGenerating] = useState(false)

    /* Pré-remplissage depuis « Demandes de séjour » : l'agent y clique
       « Créer la proposition » et arrive ici avec le contexte du client déjà
       saisi — sans cela il faudrait tout recopier à la main, et une faute de
       frappe sur l'email empêcherait ensuite le rattachement au compte. */
    useEffect(() => {
        if (typeof window === 'undefined') return
        const p = new URLSearchParams(window.location.search)
        if (!p.get('client_name') && !p.get('client_email')) return
        setFormData(f => ({
            ...f,
            client_name: p.get('client_name') || f.client_name,
            client_email: p.get('client_email') || f.client_email,
            client_phone: p.get('client_phone') || f.client_phone,
            destination: p.get('destination') || f.destination,
            activities: p.get('activities') || f.activities,
            start_date: p.get('start_date') || f.start_date,
            end_date: p.get('end_date') || f.end_date,
            budget: p.get('budget') || f.budget,
        }))
        setNewModalOpen(true)
        // On nettoie l'adresse : un rechargement ne doit pas rouvrir le formulaire.
        window.history.replaceState({}, '', window.location.pathname)
    }, [])

    // Scraping results
    const [scrapedCategories, setScrapedCategories] = useState<Record<string, ScrapedItem[]>>({})
    const [, setScrapedImages] = useState<ScrapedImage[]>([])
    const [activeCategory, setActiveCategory] = useState('hotel')
    // Images de scraping cassées → tuile d'icône (fini le cadre « flou »).
    const [brokenImages, setBrokenImages] = useState<Set<string>>(new Set())

    useEffect(() => { fetchProposals() }, [])
    // Taux réels (DB) pour agréger des devises différentes en un total XOF fiable.
    useEffect(() => { void refreshRates() }, [])

    const fetchProposals = async () => {
        setLoading(true)
        const res = await getProposalsList()
        if (res.success && res.data) setProposals(res.data)
        setLoading(false)
    }

    const handleScrape = async (e: React.FormEvent) => {
        e.preventDefault()
        if (!formData.client_name || !formData.destination) return
        setModalStep('scraping')

        try {
            const res = await fetch('/api/ai/scrape-destinations', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ destination: formData.destination, activities: formData.activities })
            })
            const json = await res.json()

            if (json.success) {
                setScrapedCategories(json.categories || {})
                setScrapedImages(json.images || [])
                setActiveCategory('hotel')
                setModalStep('selecting')
            } else {
                annoncer(json.error || 'Erreur lors du scraping.')
                setModalStep('form')
            }
        } catch {
            annoncer('Erreur serveur.')
            setModalStep('form')
        }
    }

    const toggleItem = (category: string, itemId: string) => {
        setScrapedCategories(prev => ({
            ...prev,
            [category]: prev[category].map(item =>
                item.id === itemId ? { ...item, selected: !item.selected } : item
            )
        }))
    }

    const getSelectedItems = () => {
        const all: ScrapedItem[] = []
        Object.values(scrapedCategories).forEach(items => {
            items.filter(i => i.selected).forEach(i => all.push(i))
        })
        return all
    }

    const handleGenerate = async () => {
        const selectedItems = getSelectedItems()
        if (selectedItems.length === 0) {
            annoncer('Sélectionnez au moins un élément.')
            return
        }

        setModalStep('generating')
        setIsGenerating(true)

        try {
            const res = await fetch('/api/ai/generate-proposal', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    ...formData,
                    selected_items: selectedItems
                })
            })
            const json = await res.json()
            if (json.success && json.proposalId) {
                setNewModalOpen(false)
                setModalStep('form')
                router.push(`/admin/proposals/${json.proposalId}`)
            } else {
                annoncer(json.error || 'Erreur lors de la génération.')
                setModalStep('selecting')
            }
        } catch {
            annoncer('Erreur serveur.')
            setModalStep('selecting')
        } finally {
            setIsGenerating(false)
        }
    }

    const handleDelete = async (id: string) => {
        if (!await confirmer('Supprimer définitivement cette proposition ? Cette action est irréversible.')) return
        const res = await deleteProposal(id)
        if (res.success) {
            setProposals(prev => prev.filter(p => p.id !== id))
        } else {
            annoncer('Erreur: ' + (res.error || ''))
        }
    }

    const copyLink = (secretKey: string) => {
        navigator.clipboard.writeText(`${window.location.origin}/p/${secretKey}`)
    }

    const filteredProposals = useMemo(() => {
        return proposals.filter(p => {
            const matchesSearch = p.client_name.toLowerCase().includes(searchTerm.toLowerCase()) ||
                p.destination.toLowerCase().includes(searchTerm.toLowerCase())
            const matchesStatus = statusFilter === 'all' || p.status === statusFilter
            return matchesSearch && matchesStatus
        })
    }, [proposals, searchTerm, statusFilter])

    const totalSelected = getSelectedItems().length

    // Stats : chaque devis peut être libellé dans une devise différente. On
    // ramène chaque montant en XOF (devise de reporting de l'agence) avant de
    // sommer : additionner des EUR et des FCFA en affichant « FCFA » était faux.
    const toXOF = (p: Proposal) => convertCurrency(p.total_amount || 0, (p.currency as CurrencyCode) || 'XOF', 'XOF')
    const totalRevenue = proposals.filter(p => p.status === 'paid').reduce((acc, p) => acc + toXOF(p), 0)
    const pendingRevenue = proposals.filter(p => p.status === 'ready').reduce((acc, p) => acc + toXOF(p), 0)
    const conversionRate = proposals.length > 0 ? (proposals.filter(p => p.status === 'paid').length / proposals.length) * 100 : 0

    return (
        <div className="space-y-8 max-w-7xl mx-auto">
            {/* Header */}
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div className="flex items-center gap-4">
                    <div className="bg-panel-action w-14 h-14 rounded-2xl     flex items-center justify-center shadow-lg ">
                        <span className="text-xl font-medium text-panel-on-action drop-shadow-lg">RG</span>
                    </div>
                    <div>
                        <h1 className="text-[28px] leading-[34px] font-medium tracking-[-0.01em] text-panel-heading">Propositions de voyage</h1>
                        <p className="mt-1 text-panel-muted text-sm">Propositions de voyage préparées avec l’assistant, de la recherche à l’envoi au client</p>
                    </div>
                </div>
                <button
                    onClick={() => { setNewModalOpen(true); setModalStep('form') }}
                    className="bg-panel-action flex items-center gap-2 px-6 py-3     text-panel-on-action rounded-xl font-medium transition-colors shadow-xl   "
                >
                    <Plus className="w-5 h-5" /> Nouvelle Proposition
                </button>
            </div>

            {/* Quick Stats */}
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
                <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} className="bg-panel-surface border border-panel-border rounded-xl p-5 relative overflow-hidden">
                    <div className="absolute top-0 right-0 w-32 h-32 bg-panel-badge rounded-full blur-2xl flex-shrink-0" />
                    <div className="flex items-center gap-3 mb-2">
                        <div className="p-2 bg-panel-badge rounded-lg text-panel-accent">
                            <FileText className="w-5 h-5" />
                        </div>
                        <h3 className="text-panel-muted font-medium text-sm">Total devis</h3>
                    </div>
                    <p className="text-3xl font-medium text-panel-heading">{proposals.length}</p>
                </motion.div>

                <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.1 }} className="bg-panel-surface border border-panel-border rounded-xl p-5 relative overflow-hidden">
                    <div className="absolute top-0 right-0 w-32 h-32 bg-panel-accent-soft rounded-full blur-2xl flex-shrink-0" />
                    <div className="flex items-center gap-3 mb-2">
                        <div className="p-2 bg-panel-accent-soft rounded-lg text-panel-accent">
                            <TrendingUp className="w-5 h-5" />
                        </div>
                        <h3 className="text-panel-muted font-medium text-sm">Chiffre d&apos;Affaires (payé)</h3>
                    </div>
                    <p className="text-3xl font-medium text-panel-heading">{formatCurrencySync(totalRevenue, 'XOF')}</p>
                </motion.div>

                <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.2 }} className="bg-panel-surface border border-panel-border rounded-xl p-5 relative overflow-hidden">
                    <div className="absolute top-0 right-0 w-32 h-32 bg-panel-badge rounded-full blur-2xl flex-shrink-0" />
                    <div className="flex items-center gap-3 mb-2">
                        <div className="p-2 bg-panel-badge rounded-lg text-panel-muted">
                            <BarChart3 className="w-5 h-5" />
                        </div>
                        <h3 className="text-panel-muted font-medium text-sm">En attente (prêt)</h3>
                    </div>
                    <p className="text-3xl font-medium text-panel-heading">{formatCurrencySync(pendingRevenue, 'XOF')}</p>
                </motion.div>

                <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.3 }} className="bg-panel-surface border border-panel-border rounded-xl p-5 relative overflow-hidden">
                    <div className="absolute top-0 right-0 w-32 h-32 bg-panel-badge rounded-full blur-2xl flex-shrink-0" />
                    <div className="flex items-center gap-3 mb-2">
                        <div className="p-2 bg-panel-badge rounded-lg text-panel-retard">
                            <CheckCircle className="w-5 h-5" />
                        </div>
                        <h3 className="text-panel-muted font-medium text-sm">Taux de conversion</h3>
                    </div>
                    <p className="text-3xl font-medium text-panel-heading">{pourcent(conversionRate, 1)}</p>
                </motion.div>
            </div>

            {/* Filters */}
            <div className="flex flex-col md:flex-row gap-4">
                <div className="relative flex-1">
                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-panel-muted" />
                    <input aria-label="Rechercher un client, une destination..."
                        type="text"
                        placeholder="Rechercher un client, une destination..."
                        value={searchTerm}
                        onChange={e => setSearchTerm(e.target.value)}
                        className="w-full bg-panel-surface border border-panel-border rounded-xl pl-10 pr-4 py-3 text-panel-heading focus:outline-none focus:border-panel-accent transition-colors"
                    />
                </div>
                <div className="relative">
                    <select
                        value={statusFilter}
                        onChange={e => setStatusFilter(e.target.value)}
                        className="bg-panel-surface border border-panel-border rounded-xl px-10 py-3 text-panel-heading focus:outline-none focus:border-panel-accent transition-colors appearance-none"
                        aria-label="Filtrer par statut"
                    >
                        <option value="all">Tous les statuts</option>
                        <option value="paid">Payé</option>
                        <option value="ready">Prêt</option>
                        <option value="draft">Brouillon</option>
                    </select>
                </div>
            </div>

            {/* Proposals Grid */}
            {loading ? (
                <div className="flex justify-center py-20"><Loader2 className="w-8 h-8 text-panel-accent animate-spin" /></div>
            ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
                    {filteredProposals.map((prop) => (
                        <motion.div
                            initial={{ opacity: 0, y: 20 }}
                            animate={{ opacity: 1, y: 0 }}
                            key={prop.id}
                            className="bg-panel-surface  border border-panel-border rounded-2xl overflow-hidden hover:border-panel-border-strong transition-colors group relative"
                        >
                            {/* Benin gradient top bar */}
                            <div className="bg-panel-action h-1    " />

                            <div className="p-5">
                                <div className="flex justify-between items-start mb-3">
                                    <div className="p-2.5 bg-panel-badge rounded-xl text-panel-accent">
                                        <FileText className="w-5 h-5" />
                                    </div>
                                    <span className={`text-xs px-3 py-1 rounded-full font-medium   ${prop.status === 'paid' ? 'bg-panel-accent-soft text-panel-accent' : prop.status === 'ready' ? 'bg-panel-badge text-panel-accent' : 'bg-panel-alt text-panel-muted'}`}>
                                        {prop.status === 'paid' ? 'Payé' : prop.status === 'ready' ? 'Prêt' : 'Brouillon'}
                                    </span>
                                </div>

                                <h3 className="text-lg font-medium text-panel-heading mb-1 truncate">{prop.client_name}</h3>
                                <div className="mb-2"><BadgeRattachement r={rattachements[prop.id]} /></div>
                                <p className="text-panel-accent font-medium text-sm flex items-center gap-1.5 mb-4">
                                    <Globe className="w-3.5 h-3.5" /> {prop.destination}
                                </p>

                                <div className="space-y-1.5 text-xs text-panel-muted mb-5">
                                    <div className="flex justify-between">
                                        <span>Créé le</span>
                                        <span className="text-panel-text">{prop.created_at && !isNaN(new Date(prop.created_at).getTime()) ? new Date(prop.created_at).toLocaleDateString('fr-FR') : '-'}</span>
                                    </div>
                                    <div className="flex justify-between">
                                        <span>Montant</span>
                                        <span className="text-panel-heading font-medium text-sm">{formatCurrencySync(prop.total_amount || 0, (prop.currency as CurrencyCode) || 'XOF')}</span>
                                    </div>
                                </div>

                                <div className="mb-2">
                                    <EnvoyerDansApp
                                        proposalId={prop.id}
                                        rattachement={rattachements[prop.id]}
                                        onChange={chargerRattachements}
                                    />
                                </div>

                                <div className="flex gap-2">
                                    <button
                                        onClick={() => router.push(`/admin/proposals/${prop.id}`)}
                                        className="flex-1 bg-panel-alt hover:bg-panel-alt text-panel-heading py-2.5 rounded-xl font-medium transition-colors flex justify-center items-center gap-1.5 text-sm"
                                    >
                                        Modifier <ArrowRight className="w-3.5 h-3.5" />
                                    </button>
                                    <a
                                        href={`/p/${prop.secret_key}`} target="_blank" rel="noreferrer"
                                        className="p-2.5 bg-panel-action hover:bg-panel-hover text-panel-on-action rounded-xl transition-colors"
                                        title="Aperçu Slide"
                                    >
                                        <Play className="w-4 h-4 fill-current" />
                                    </a>
                                    <button
                                        onClick={() => copyLink(prop.secret_key)}
                                        className="p-2.5 bg-panel-alt hover:bg-panel-alt text-panel-muted rounded-xl transition-colors"
                                        title="Copier le lien"
                                    >
                                        <Copy className="w-4 h-4" />
                                    </button>
                                    <button
                                        onClick={() => handleDelete(prop.id)}
                                        className="p-2.5 bg-panel-alt hover:bg-panel-hover text-panel-muted hover:text-panel-retard rounded-xl transition-colors"
                                        title="Supprimer"
                                    >
                                        <Trash2 className="w-4 h-4" />
                                    </button>
                                </div>
                            </div>
                        </motion.div>
                    ))}
                    {filteredProposals.length === 0 && (
                        <div className="col-span-full py-20 text-center text-panel-muted">
                            <div className="w-20 h-20 mx-auto mb-4 rounded-full bg-panel-badge border border-panel-border-strong flex items-center justify-center">
                                <FileText className="w-8 h-8 opacity-30" />
                            </div>
                            <p className="font-medium">Aucune proposition pour le moment.</p>
                            <p className="text-xs mt-1">Cliquez sur &quot;Nouvelle Proposition&quot; pour commencer.</p>
                        </div>
                    )}
                </div>
            )}

            {/* ═══════ MODAL ═══════ */}
            <AnimatePresence>
                {newModalOpen && (
                    <motion.div
                        initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
                        className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[var(--panel-overlay)] "
                    >
                        <motion.div
                            initial={{ scale: 0.95, opacity: 0 }}
                            animate={{ scale: 1, opacity: 1 }}
                            exit={{ scale: 0.95, opacity: 0 }}
                            className="bg-panel-surface rounded-3xl w-full max-w-4xl border border-panel-border shadow-2xl overflow-hidden flex flex-col max-h-[92vh]"
                        >
                            {/* Modal Header with Benin gradient */}
                            <div className="bg-panel-action     p-[1px]">
                                <div className="bg-panel-surface p-5 flex justify-between items-center">
                                    <div className="flex items-center gap-3">
                                        <div className="w-10 h-10 bg-panel-badge rounded-xl flex items-center justify-center">
                                            <Wand2 className="w-5 h-5 text-panel-accent" />
                                        </div>
                                        <div>
                                            <h2 className="text-lg font-medium text-panel-heading">
                                                {modalStep === 'form' ? 'Nouveau Devis IA' :
                                                 modalStep === 'scraping' ? 'Recherche en cours...' :
                                                 modalStep === 'selecting' ? 'Sélectionnez vos éléments' :
                                                 'Génération du slide...'}
                                            </h2>
                                            <div className="flex items-center gap-2 mt-0.5">
                                                {['form', 'scraping', 'selecting', 'generating'].map((s, i) => (
                                                    <div key={s} className="flex items-center gap-1">
                                                        <div className={`w-2 h-2 rounded-full ${['form', 'scraping', 'selecting', 'generating'].indexOf(modalStep) >= i ? 'bg-panel-attente' : 'bg-panel-alt'}`} />
                                                        {i < 3 && <div className={`w-4 h-[2px] ${['form', 'scraping', 'selecting', 'generating'].indexOf(modalStep) > i ? 'bg-panel-action' : 'bg-panel-alt'}`} />}
                                                    </div>
                                                ))}
                                            </div>
                                        </div>
                                    </div>
                                    <button onClick={() => { setNewModalOpen(false); setModalStep('form') }} className="text-panel-muted hover:text-panel-heading" title="Fermer">
                                        <X className="w-6 h-6" />
                                    </button>
                                </div>
                            </div>

                            {/* Modal Body */}
                            <div className="flex-1 overflow-y-auto p-6">
                                {/* ─── STEP FORM ─── */}
                                {modalStep === 'form' && (
                                    <form onSubmit={handleScrape} className="space-y-5 max-w-2xl mx-auto">
                                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                            <div className="space-y-1.5">
                                                <label className="text-xs font-medium text-panel-muted  ">Nom du client *</label>
                                                <input aria-label="Nom du Client" required type="text" value={formData.client_name} onChange={e => setFormData({ ...formData, client_name: e.target.value })} className="w-full bg-panel-surface border border-panel-border rounded-xl px-4 py-3 text-panel-heading focus:outline-none focus:border-panel-accent transition-colors" placeholder="Ex: Jean Dupont" />
                                            </div>
                                            <div className="space-y-1.5">
                                                <label className="text-xs font-medium text-panel-muted  ">Email</label>
                                                <input aria-label="Email" type="email" value={formData.client_email} onChange={e => setFormData({ ...formData, client_email: e.target.value })} className="w-full bg-panel-surface border border-panel-border rounded-xl px-4 py-3 text-panel-heading focus:outline-none focus:border-panel-accent transition-colors" placeholder="jean@email.com" />
                                            </div>
                                        </div>
                                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                            <div className="space-y-1.5">
                                                <label className="text-xs font-medium text-panel-muted  ">Téléphone</label>
                                                <input aria-label="Téléphone" type="tel" value={formData.client_phone} onChange={e => setFormData({ ...formData, client_phone: e.target.value })} className="w-full bg-panel-surface border border-panel-border rounded-xl px-4 py-3 text-panel-heading focus:outline-none focus:border-panel-accent transition-colors" placeholder="+229 XX XX XX" />
                                            </div>
                                            <div className="space-y-1.5">
                                                <label className="text-xs font-medium text-panel-muted  ">Destination *</label>
                                                <div className="relative">
                                                    <Globe className="absolute left-3 top-3.5 w-4 h-4 text-panel-muted" />
                                                    <input aria-label="Ouidah, Ganvié..." required type="text" value={formData.destination} onChange={e => setFormData({ ...formData, destination: e.target.value })} className="w-full bg-panel-surface border border-panel-border rounded-xl pl-10 pr-4 py-3 text-panel-heading focus:outline-none focus:border-panel-accent transition-colors" placeholder="Ouidah, Ganvié..." />
                                                </div>
                                            </div>
                                        </div>
                                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                            <div className="space-y-1.5">
                                                <label className="text-xs font-medium text-panel-muted  ">Date début</label>
                                                <input aria-label="Date début" type="date" value={formData.start_date} onChange={e => setFormData({ ...formData, start_date: e.target.value })} className="w-full bg-panel-surface border border-panel-border rounded-xl px-4 py-3 text-panel-heading focus:outline-none focus:border-panel-accent transition-colors" />
                                            </div>
                                            <div className="space-y-1.5">
                                                <label className="text-xs font-medium text-panel-muted  ">Date fin</label>
                                                <input aria-label="Date fin" type="date" value={formData.end_date} onChange={e => setFormData({ ...formData, end_date: e.target.value })} className="w-full bg-panel-surface border border-panel-border rounded-xl px-4 py-3 text-panel-heading focus:outline-none focus:border-panel-accent transition-colors" />
                                            </div>
                                        </div>
                                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                            <div className="space-y-1.5">
                                                <label className="text-xs font-medium text-panel-muted  ">Voyageurs</label>
                                                <input aria-label="Voyageurs" type="number" min={1} max={60} value={formData.nb_voyageurs} onChange={e => setFormData({ ...formData, nb_voyageurs: e.target.value })} className="w-full bg-panel-surface border border-panel-border rounded-xl px-4 py-3 text-panel-heading focus:outline-none focus:border-panel-accent transition-colors" />
                                                <p className="text-xs text-panel-muted">Affiché au client dans l&apos;application.</p>
                                            </div>
                                            <div className="space-y-1.5">
                                                <label className="text-xs font-medium text-panel-muted  ">Règlement</label>
                                                <div className="w-full bg-panel-surface border border-panel-border rounded-xl px-4 py-3 text-panel-text">Intégral à la signature</div>
                                                <p className="text-xs text-panel-muted">Le séjour se règle en une fois : pas d&apos;acompte.</p>
                                            </div>
                                        </div>
                                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                            <div className="space-y-1.5">
                                                <label className="text-xs font-medium text-panel-muted  ">Budget indicatif</label>
                                                <input aria-label="Budget indicatif" type="text" value={formData.budget} onChange={e => setFormData({ ...formData, budget: e.target.value })} className="w-full bg-panel-surface border border-panel-border rounded-xl px-4 py-3 text-panel-heading focus:outline-none focus:border-panel-accent transition-colors" placeholder="VIP, Confortable, Économique..." />
                                            </div>
                                            <div className="space-y-1.5">
                                                <label className="text-xs font-medium text-panel-muted  ">Devise</label>
                                                <select aria-label="Devise" title="Devise de facturation" value={formData.currency} onChange={e => setFormData({ ...formData, currency: e.target.value })} className="w-full bg-panel-surface border border-panel-border rounded-xl px-4 py-3 text-panel-heading focus:outline-none focus:border-panel-accent transition-colors">
                                                    <option value="XOF">FCFA (XOF)</option>
                                                    <option value="EUR">Euro (EUR)</option>
                                                    <option value="USD">Dollar (USD)</option>
                                                    <option value="GBP">Livre sterling (GBP)</option>
                                                </select>
                                            </div>
                                        </div>
                                        <div className="space-y-1.5">
                                            <label className="text-xs font-medium text-panel-muted  ">Activités / Préférences</label>
                                            <textarea aria-label="Activités / Préférences" rows={2} value={formData.activities} onChange={e => setFormData({ ...formData, activities: e.target.value })} className="w-full bg-panel-surface border border-panel-border rounded-xl px-4 py-3 text-panel-heading focus:outline-none focus:border-panel-accent transition-colors" placeholder="Histoire, plage, gastronomie..." />
                                        </div>
                                        <button type="submit" className="bg-panel-action w-full    hover:opacity-90 text-panel-on-action py-4 rounded-2xl font-medium text-base transition-colors flex items-center justify-center gap-2 shadow-lg">
                                            <Search className="w-5 h-5" /> Rechercher sur Google Maps
                                        </button>
                                    </form>
                                )}

                                {/* ─── STEP SCRAPING ─── */}
                                {modalStep === 'scraping' && (
                                    <div className="flex flex-col items-center justify-center py-16 gap-6">
                                        <div className="relative">
                                            <div className="w-20 h-20 rounded-full border-4 border-panel-border-strong border-t-[#FCD116] animate-spin" />
                                            <Search className="absolute inset-0 m-auto w-8 h-8 text-panel-accent" />
                                        </div>
                                        <div className="text-center">
                                            <p className="text-panel-heading font-medium text-lg">Scraping Google Maps...</p>
                                            <p className="text-panel-muted text-sm mt-1">Recherche d&apos;hôtels, restaurants, activités pour <span className="text-panel-accent font-semibold">{formData.destination}</span></p>
                                        </div>
                                    </div>
                                )}

                                {/* ─── STEP SELECTING ─── */}
                                {modalStep === 'selecting' && (
                                    <div>
                                        {/* Category tabs */}
                                        <div className="flex gap-2 mb-6 overflow-x-auto pb-2">
                                            {Object.entries(CATEGORY_META).map(([key, meta]) => {
                                                const count = (scrapedCategories[key + 's'] || scrapedCategories[key] || []).filter(i => i.selected).length
                                                const catKey = scrapedCategories[key + 's'] ? key + 's' : key
                                                const total = (scrapedCategories[catKey] || []).length
                                                return (
                                                    <button
                                                        key={key}
                                                        onClick={() => setActiveCategory(key)}
                                                        className={`flex items-center gap-2 px-4 py-2.5 rounded-xl font-medium text-sm whitespace-nowrap border transition-colors ${activeCategory === key ? `${meta.bg} ${meta.color} border-current` : 'bg-panel-surface text-panel-muted border-panel-border hover:bg-panel-alt'}`}
                                                    >
                                                        {meta.icon} {meta.label}
                                                        {total > 0 && (
                                                            <span className={`px-1.5 py-0.5 rounded text-xs font-medium ${count > 0 ? 'bg-panel-action text-panel-on-action' : 'bg-panel-alt text-panel-muted'}`}>
                                                                {count}/{total}
                                                            </span>
                                                        )}
                                                    </button>
                                                )
                                            })}
                                        </div>

                                        {/* Items grid */}
                                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 mb-6 max-h-[45vh] overflow-y-auto pr-1">
                                            {(() => {
                                                const catKey = scrapedCategories[activeCategory + 's'] ? activeCategory + 's' : activeCategory
                                                const items = scrapedCategories[catKey] || []
                                                if (items.length === 0) return <p className="col-span-2 text-center text-panel-muted py-8">Aucun résultat trouvé pour cette catégorie.</p>
                                                return items.map((item) => (
                                                    <button
                                                        key={item.id}
                                                        onClick={() => toggleItem(catKey, item.id)}
                                                        className={`text-left p-4 rounded-xl border transition-colors flex gap-3 ${item.selected ? 'bg-panel-surface border-panel-border-strong ring-2 ring-panel-accent-soft' : 'bg-panel-surface border-panel-border hover:border-panel-border'}`}
                                                    >
                                                        {item.image_url && !brokenImages.has(item.id) ? (
                                                            // eslint-disable-next-line @next/next/no-img-element
                                                            <img
                                                                src={item.image_url}
                                                                alt=""
                                                                className="w-16 h-16 rounded-lg object-cover flex-shrink-0 bg-panel-alt"
                                                                onError={() => setBrokenImages(prev => new Set(prev).add(item.id))}
                                                            />
                                                        ) : (
                                                            <div className="w-16 h-16 rounded-lg bg-panel-alt flex items-center justify-center flex-shrink-0 text-panel-muted">
                                                                {CATEGORY_META[activeCategory]?.icon}
                                                            </div>
                                                        )}
                                                        <div className="flex-1 min-w-0">
                                                            {/* text-panel-text : immunisé contre l'override globals.css (invisible en carte sélectionnée). */}
                                                            <p className="text-panel-text font-medium text-sm truncate">{item.title || item.address || '-'}</p>
                                                            {item.address && <p className="text-panel-muted text-xs truncate flex items-center gap-1 mt-0.5"><MapPin className="w-3 h-3" />{item.address}</p>}
                                                            {item.rating > 0 && (
                                                                <p className="text-panel-accent text-xs font-medium mt-1 flex items-center gap-1">
                                                                    <Star className="w-3 h-3 fill-current" /> {item.rating} <span className="text-panel-muted font-normal">({item.reviews})</span>
                                                                </p>
                                                            )}
                                                        </div>
                                                        <div className={`w-6 h-6 rounded-full flex-shrink-0 flex items-center justify-center ${item.selected ? 'bg-panel-action text-panel-on-action' : 'bg-panel-alt border border-panel-border'}`}>
                                                            {item.selected && <Check className="w-4 h-4" />}
                                                        </div>
                                                    </button>
                                                ))
                                            })()}
                                        </div>

                                        {/* Generate button */}
                                        <div className="border-t border-panel-border pt-4 flex justify-between items-center">
                                            <span className="text-panel-muted text-sm">
                                                <strong className="text-panel-accent">{totalSelected}</strong> éléments sélectionnés
                                            </span>
                                            <button
                                                onClick={handleGenerate}
                                                disabled={totalSelected === 0}
                                                className="bg-panel-action flex items-center gap-2 px-8 py-3     text-panel-on-action rounded-xl font-medium transition-colors shadow-lg disabled:opacity-30 disabled:cursor-not-allowed  "
                                            >
                                                <Wand2 className="w-5 h-5" /> Générer le Slide IA
                                            </button>
                                        </div>
                                    </div>
                                )}

                                {/* ─── STEP GENERATING ─── */}
                                {modalStep === 'generating' && (
                                    <div className="flex flex-col items-center justify-center py-16 gap-6">
                                        <div className="relative">
                                            <div className="bg-panel-action w-24 h-24 rounded-full     animate-spin opacity-30 blur-xl absolute inset-0" />
                                            <Loader2 className="w-16 h-16 text-panel-heading animate-spin relative z-10" />
                                        </div>
                                        <div className="text-center">
                                            <p className="text-panel-heading font-medium text-lg">L&apos;IA construit votre proposition...</p>
                                            <p className="text-panel-muted text-sm mt-1">Création des slides avec les {totalSelected} {pluriel(totalSelected, 'élément sélectionné', 'éléments sélectionnés')}</p>
                                        </div>
                                    </div>
                                )}
                            </div>
                        </motion.div>
                    </motion.div>
                )}
            </AnimatePresence>
        </div>
    )
}
