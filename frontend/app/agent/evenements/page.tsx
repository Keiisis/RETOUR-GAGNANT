'use client'

import { useState, useEffect, useCallback } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { Calendar, Plus, PencilSimple as Edit, Users, CheckCircle as CheckCircle2, XCircle, Clock, Crown, Ticket, MagnifyingGlass as Search, CaretDown as ChevronDown, ArrowSquareOut as ExternalLink, FloppyDisk as Save, TextT as Type, TextAlignLeft as AlignLeft, MapPin, CurrencyDollar as DollarSign, Tag, CircleNotch as Loader2, QrCode, ShieldCheck, Warning as AlertTriangle, X, Camera } from '@phosphor-icons/react';
import Link from 'next/link'
import EventImageUpload from '@/components/events/EventImageUpload'
import TicketScanner from '@/components/agent/TicketScanner'
import TicketTemplateEditor from '@/components/events/TicketTemplateEditor'
import { annoncer } from '@/components/panel/Retours'

interface EventData {
    id: string
    title: string
    slug: string
    status: string
    start_date: string
    location: string
    category: string
    price_standard: number
    price_vip: number
    currency: string
    max_capacity: number
    is_featured: boolean
    cover_image_url: string
}

interface RegistrationData {
    id: string
    full_name: string
    email: string
    phone: string
    ticket_type: string
    payment_status: string
    amount_paid: number
    currency: string
    created_at: string
    event_tickets: { id: string; ticket_code: string; is_used: boolean; used_at: string; ticket_type: string }[]
}

const STATUS_MAP: Record<string, { label: string; color: string; icon: typeof CheckCircle2 }> = {
    draft: { label: 'Brouillon', color: '#71717a', icon: Clock },
    published: { label: 'Publié', color: '#008751', icon: CheckCircle2 },
    cancelled: { label: 'Annulé', color: '#E8112D', icon: XCircle },
    completed: { label: 'Terminé', color: '#FCD116', icon: CheckCircle2 },
}

// ⚠️ La contrainte events_category_check n'accepte QUE ces trois valeurs
// (vérifié en base le 2026-08-18). Proposer « workshop », « cultural » ou
// « other » faisait échouer la création avec une erreur incompréhensible.
const CATEGORIES = [
    { value: 'conference', label: 'Conférence' },
    { value: 'gala', label: 'Gala' },
    { value: 'networking', label: 'Networking' },
]

const formatDate = (d: string) => {
    if (!d) return '-'
    const dateObj = new Date(d)
    return isNaN(dateObj.getTime()) ? '-' : dateObj.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' })
}
const formatPrice = (n: number) => new Intl.NumberFormat('fr-FR').format(n)

const inputClass = 'w-full px-4 py-3 rounded-xl bg-panel-surface border border-panel-border text-panel-heading text-sm focus:outline-none focus:border-panel-accent transition-colors'
const selectClass = `${inputClass} cursor-pointer appearance-none`

// ─── CREATE/EDIT FORM ─────────────────────────────────────────────────────────
function EventForm({
    initial, onSave, onCancel,
}: {
    initial?: Partial<EventData>
    onSave: () => void
    onCancel: () => void
}) {
    const isEdit = !!initial?.id
    const [saving, setSaving] = useState(false)
    const [error, setError] = useState('')
    const [form, setForm] = useState({
        title: initial?.title || '',
        short_description: '',
        description: '',
        location: initial?.location || '',
        location_map_url: '',
        start_date: initial?.start_date ? initial.start_date.slice(0, 16) : '',
        end_date: '',
        price_standard: initial?.price_standard || 0,
        price_vip: initial?.price_vip || 0,
        currency: initial?.currency || 'XOF',
        max_capacity: initial?.max_capacity || 0,
        max_vip_seats: 0,
        status: initial?.status || 'draft',
        cover_image_url: initial?.cover_image_url || '',
        category: initial?.category || 'conference',
        is_featured: initial?.is_featured || false,
    })

    useEffect(() => {
        if (isEdit && initial?.id) {
            fetch(`/api/events/${initial.id}`)
                .then(r => r.json())
                .then(d => {
                    if (d.event) {
                        const ev = d.event
                        setForm(f => ({
                            ...f,
                            short_description: ev.short_description || '',
                            description: ev.description || '',
                            location_map_url: ev.location_map_url || '',
                            end_date: ev.end_date ? ev.end_date.slice(0, 16) : '',
                            max_vip_seats: ev.max_vip_seats || 0,
                        }))
                    }
                })
        }
    }, [isEdit, initial?.id])

    const set = (key: string, val: string | number | boolean) =>
        setForm(f => ({ ...f, [key]: val }))

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault()
        if (!form.title || !form.start_date) { setError('Titre et date requis'); return }
        setSaving(true); setError('')
        try {
            const url = isEdit ? `/api/events/${initial?.id}` : '/api/events'
            const method = isEdit ? 'PUT' : 'POST'
            const res = await fetch(url, {
                method,
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(form),
            })
            const data = await res.json()
            if (!res.ok) throw new Error(data.error)
            onSave()
        } catch (e) { setError(e instanceof Error ? e.message : 'Erreur') }
        setSaving(false)
    }

    const Field = ({ label, icon: Icon, children }: { label: string; icon: typeof Calendar; children: React.ReactNode }) => (
        // Le libellé englobe le champ : association lue par les lecteurs d'écran.
        <label className="block">
            <span className="text-xs font-medium text-panel-muted   mb-1.5 flex items-center gap-1.5">
                <Icon size={11} />{label}
            </span>
            {children}
        </label>
    )

    return (
        <motion.div
            initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }}
            className="rounded-2xl border border-panel-border-strong overflow-hidden"
            style={{ background: 'var(--panel-surface)' }}
        >
            <div className="flex items-center justify-between px-6 py-4 border-b border-panel-border">
                <h2 className="text-sm font-medium flex items-center gap-2">
                    <Calendar size={16} className="text-panel-accent" />
                    {isEdit ? 'Modifier l\'événement' : 'Créer un événement'}
                </h2>
                <button aria-label="Fermer" onClick={onCancel} className="w-8 h-8 rounded-full bg-panel-badge flex items-center justify-center text-panel-muted hover:text-panel-heading cursor-pointer">
                    <X size={16} />
                </button>
            </div>

            <form onSubmit={handleSubmit} className="p-6 space-y-5">
                <Field label="Titre *" icon={Type}>
                    <input aria-label="Ex: Gala de la Diaspora 2026" type="text" value={form.title} onChange={e => set('title', e.target.value)}
                        className={inputClass} placeholder="Ex: Gala de la Diaspora 2026" />
                </Field>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <Field label="Description courte" icon={AlignLeft}>
                        <input aria-label="Résumé en une ligne" type="text" value={form.short_description} onChange={e => set('short_description', e.target.value)}
                            className={inputClass} placeholder="Résumé en une ligne" />
                    </Field>
                    <Field label="Lieu" icon={MapPin}>
                        <input aria-label="Ex: Cotonou, Bénin" type="text" value={form.location} onChange={e => set('location', e.target.value)}
                            className={inputClass} placeholder="Ex: Cotonou, Bénin" />
                    </Field>
                </div>

                <Field label="Description complète" icon={AlignLeft}>
                    <textarea aria-label="Description détaillée de l'événement..." value={form.description} onChange={e => set('description', e.target.value)}
                        rows={4} className={inputClass} placeholder="Description détaillée de l'événement..." />
                </Field>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <Field label="Date de début *" icon={Calendar}>
                        <input type="datetime-local" value={form.start_date} onChange={e => set('start_date', e.target.value)} className={inputClass} />
                    </Field>
                    <Field label="Date de fin" icon={Calendar}>
                        <input type="datetime-local" value={form.end_date} onChange={e => set('end_date', e.target.value)} className={inputClass} />
                    </Field>
                </div>

                <div className="grid grid-cols-3 gap-4">
                    <Field label="Prix Standard" icon={DollarSign}>
                        <input type="number" value={form.price_standard} onChange={e => set('price_standard', +e.target.value)} className={inputClass} min={0} />
                    </Field>
                    <Field label="Prix VIP" icon={Crown}>
                        <input type="number" value={form.price_vip} onChange={e => set('price_vip', +e.target.value)} className={inputClass} min={0} />
                    </Field>
                    <Field label="Devise" icon={DollarSign}>
                        <select value={form.currency} onChange={e => set('currency', e.target.value)} className={selectClass}>
                            <option value="XOF">XOF</option>
                            <option value="EUR">EUR</option>
                            <option value="USD">USD</option>
                        </select>
                    </Field>
                </div>

                <div className="grid grid-cols-3 gap-4">
                    <Field label="Catégorie" icon={Tag}>
                        <select value={form.category} onChange={e => set('category', e.target.value)} className={selectClass}>
                            {CATEGORIES.map(c => <option key={c.value} value={c.value}>{c.label}</option>)}
                        </select>
                    </Field>
                    <Field label="Statut" icon={Calendar}>
                        <select value={form.status} onChange={e => set('status', e.target.value)} className={selectClass}>
                            <option value="draft">Brouillon</option>
                            <option value="published">Publié</option>
                            <option value="cancelled">Annulé</option>
                            <option value="completed">Terminé</option>
                        </select>
                    </Field>
                    <Field label="Capacité max" icon={Users}>
                        <input type="number" value={form.max_capacity} onChange={e => set('max_capacity', +e.target.value)} className={inputClass} min={0} />
                    </Field>
                </div>

                <EventImageUpload
                    label="Image de couverture"
                    value={form.cover_image_url}
                    onChange={url => set('cover_image_url', url)}
                    uploadType="cover"
                    showUrlInput
                    aspectRatio="video"
                />

                <label className="flex items-center gap-3 cursor-pointer">
                    <input type="checkbox" checked={form.is_featured} onChange={e => set('is_featured', e.target.checked)} className="w-4 h-4 rounded accent-[#FCD116]" />
                    <span className="text-xs font-medium text-panel-muted">Mettre à la une</span>
                </label>

                {error && <p className="text-xs text-panel-retard bg-panel-badge p-3 rounded-xl">{error}</p>}

                <div className="flex gap-3 pt-2">
                    <button type="button" onClick={onCancel}
                        className="flex-1 py-3 rounded-xl border border-panel-border text-xs font-medium text-panel-muted hover:text-panel-heading cursor-pointer transition-colors">
                        Annuler
                    </button>
                    <button type="submit" disabled={saving}
                        className="flex-[2] py-3 rounded-2xl text-sm font-medium text-panel-heading flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer  transition-colors"
                        style={{ background: 'var(--panel-action)', color: 'var(--panel-on-action)' }}>
                        {saving ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
                        {saving ? 'Enregistrement...' : isEdit ? 'Mettre à jour' : 'Créer l\'événement'}
                    </button>
                </div>
            </form>
        </motion.div>
    )
}

// ─── REGISTRATIONS PANEL ────────────────────────────────────────────────────
function RegistrationsPanel({ eventId, eventTitle, onClose }: { eventId: string; eventTitle: string; onClose: () => void }) {
    const [regs, setRegs] = useState<RegistrationData[]>([])
    const [loading, setLoading] = useState(true)
    const [search, setSearch] = useState('')
    const [manualCode, setManualCode] = useState('')
    const [scanResult, setScanResult] = useState<{ status: 'success' | 'error' | 'loading'; message: string } | null>(null)
    const [scannerOuvert, setScannerOuvert] = useState(false)

    const fetchRegs = useCallback(() => {
        // Échec affiché : une liste vide laissait croire à zéro inscrit.
        fetch(`/api/events/${eventId}/register?admin=true`)
            .then(async r => {
                const d = await r.json().catch(() => ({}))
                if (!r.ok) throw new Error(d.error || `HTTP ${r.status}`)
                setRegs(d.registrations || [])
            })
            .catch(e => annoncer(`Inscrits non chargés : ${e instanceof Error ? e.message : 'réseau indisponible'}`))
            .finally(() => setLoading(false))
    }, [eventId])

    useEffect(() => { fetchRegs() }, [fetchRegs])

    const validateTicket = async (code: string) => {
        setScanResult({ status: 'loading', message: 'Validation...' })
        const res = await fetch(`/api/events/${eventId}/validate`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ ticket_code: code, validated_by: 'Agent' }),
        }).catch(() => null)
        // Réseau coupé / réponse non-JSON : l'écran restait bloqué sur « Validation... ».
        const data = res ? await res.json().catch(() => ({})) : {}
        setScanResult({
            status: data.valid ? 'success' : 'error',
            message: data.message || data.error || (res ? `Erreur ${res.status}` : 'Réseau indisponible'),
        })
        if (data.valid) fetchRegs()
    }

    const filtered = regs.filter(r => !search ||
        r.full_name.toLowerCase().includes(search.toLowerCase()) ||
        r.email.toLowerCase().includes(search.toLowerCase()) ||
        r.event_tickets?.[0]?.ticket_code?.includes(search.toUpperCase())
    )

    const totalRevenu = regs.reduce((s, r) => s + (r.amount_paid || 0), 0)

    return (
        <>
        {/* Scanner plein écran : l'agent l'ouvre depuis son téléphone à l'entrée */}
        {scannerOuvert && (
            <TicketScanner
                cible={{ type: 'evenement', id: eventId, titre: eventTitle, heure: '' }}
                onClose={() => setScannerOuvert(false)}
                onChange={fetchRegs}
            />
        )}
        <motion.div
            initial={{ opacity: 0, x: 24 }} animate={{ opacity: 1, x: 0 }}
            className="rounded-2xl border border-panel-border overflow-hidden"
            style={{ background: 'var(--panel-surface)' }}
        >
            <div className="flex items-center justify-between px-6 py-4 border-b border-panel-border">
                <div>
                    <h2 className="text-sm font-medium flex items-center gap-2"><Users size={16} className="text-panel-accent" /> Inscrits</h2>
                    <p className="text-xs text-panel-faint mt-0.5 truncate max-w-xs">{eventTitle}</p>
                </div>
                <button aria-label="Fermer" onClick={onClose} className="w-8 h-8 rounded-full bg-panel-badge flex items-center justify-center text-panel-muted hover:text-panel-heading cursor-pointer">
                    <X size={16} />
                </button>
            </div>

            <div className="p-5 space-y-4">
                {/* Stats */}
                <div className="grid grid-cols-3 gap-3">
                    <div className="p-3 rounded-xl bg-panel-surface border border-panel-border text-center">
                        <div className="text-xl font-medium">{regs.length}</div>
                        <div className="text-xs text-panel-muted uppercase font-medium">Inscrits</div>
                    </div>
                    <div className="p-3 rounded-xl bg-panel-surface border border-panel-border text-center">
                        <div className="text-xl font-medium text-panel-accent">{regs.filter(r => r.ticket_type === 'vip').length}</div>
                        <div className="text-xs text-panel-accent uppercase font-medium">VIP</div>
                    </div>
                    <div className="p-3 rounded-xl bg-panel-surface border border-panel-border text-center">
                        <div className="text-xl font-medium text-panel-accent">{formatPrice(totalRevenu)}</div>
                        <div className="text-xs text-panel-muted uppercase font-medium">FCFA</div>
                    </div>
                </div>

                {/* Contrôle d'entrée : le scan caméra est la voie normale
                    (l'agent ouvre son panel sur son téléphone), la saisie du code
                    reste disponible en secours. */}
                <button
                    onClick={() => setScannerOuvert(true)}
                    className="flex w-full items-center justify-center gap-2 rounded-xl bg-panel-action py-3.5 font-medium text-panel-on-action transition-colors hover:bg-panel-action-hover"
                >
                    <Camera size={18} /> Scanner les billets
                </button>

                {/* Validation manuelle */}
                <div className="rounded-xl border border-panel-border-strong bg-panel-surface p-4 space-y-3">
                    <div className="flex items-center gap-2">
                        <ShieldCheck size={14} className="text-panel-accent" />
                        <span className="text-xs font-medium text-panel-accent  ">Ou saisir le code</span>
                    </div>
                    <div className="flex gap-2">
                        <input aria-label="RGB-XXXX-YYYYYYYY" type="text" value={manualCode} onChange={e => setManualCode(e.target.value.toUpperCase())}
                            placeholder="RGB-XXXX-YYYYYYYY"
                            className="flex-1 px-3 py-2.5 rounded-xl bg-panel-bg border border-panel-border text-panel-heading font-mono text-sm focus:border-panel-accent outline-none" />
                        <button onClick={() => validateTicket(manualCode)} disabled={!manualCode}
                            className="px-4 rounded-xl bg-panel-action text-panel-on-action text-xs font-medium disabled:opacity-50 cursor-pointer">
                            Valider
                        </button>
                    </div>
                    {scanResult && (
                        <div className={`flex items-center gap-2 text-xs font-medium p-2.5 rounded-lg ${
                            scanResult.status === 'success' ? 'text-panel-accent bg-panel-accent-soft' :
                            scanResult.status === 'loading' ? 'text-panel-muted bg-panel-badge' :
                            'text-panel-retard bg-panel-badge'
                        }`}>
                            {scanResult.status === 'success' ? <CheckCircle2 size={13} /> :
                             scanResult.status === 'loading' ? <Loader2 size={13} className="animate-spin" /> :
                             <AlertTriangle size={13} />}
                            {scanResult.message}
                        </div>
                    )}
                </div>

                {/* Search */}
                <div className="relative">
                    <Search size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-panel-faint" />
                    <input aria-label="Nom, email, code ticket..." type="text" value={search} onChange={e => setSearch(e.target.value)}
                        placeholder="Nom, email, code ticket..."
                        className="w-full pl-9 pr-4 py-2.5 rounded-xl bg-panel-surface border border-panel-border text-sm text-panel-heading focus:outline-none focus:border-panel-accent" />
                </div>

                {/* List */}
                {loading ? (
                    <div className="flex justify-center py-8"><Loader2 size={20} className="animate-spin text-panel-accent" /></div>
                ) : filtered.length === 0 ? (
                    <p className="text-center text-panel-muted text-sm py-8">Aucun inscrit</p>
                ) : (
                    <div className="space-y-2 max-h-80 overflow-y-auto pr-1">
                        {filtered.map(r => {
                            const ticket = r.event_tickets?.[0]
                            return (
                                <div key={r.id} className="p-3 rounded-xl bg-panel-surface border border-panel-border flex items-center justify-between gap-3">
                                    <div className="min-w-0 flex-1">
                                        <div className="flex items-center gap-2">
                                            <span className="text-xs font-medium text-panel-heading truncate">{r.full_name}</span>
                                            {r.ticket_type === 'vip' && <Crown size={10} className="text-panel-accent flex-shrink-0" />}
                                        </div>
                                        <div className="text-xs text-panel-muted truncate">{r.email}</div>
                                        {ticket && (
                                            <div className="font-mono text-xs text-panel-faint mt-1 truncate">{ticket.ticket_code}</div>
                                        )}
                                    </div>
                                    <div className="flex-shrink-0">
                                        {ticket ? (
                                            ticket.is_used ? (
                                                <span className="text-xs font-medium text-panel-accent bg-panel-accent-soft px-2 py-1 rounded-full">Validé</span>
                                            ) : (
                                                <button onClick={() => validateTicket(ticket.ticket_code)}
                                                    className="text-xs font-medium text-panel-accent bg-panel-badge px-2 py-1 rounded-full border border-panel-border-strong hover:bg-panel-action-hover hover:text-panel-on-action transition-colors cursor-pointer">
                                                    Valider
                                                </button>
                                            )
                                        ) : (
                                            <span className="text-xs text-panel-faint">-</span>
                                        )}
                                    </div>
                                </div>
                            )
                        })}
                    </div>
                )}
            </div>
        </motion.div>
        </>
    )
}

// ─── MAIN PAGE ────────────────────────────────────────────────────────────────
export default function AgentEventsPage() {
    const [events, setEvents] = useState<EventData[]>([])
    const [loading, setLoading] = useState(true)
    const [search, setSearch] = useState('')
    const [showForm, setShowForm] = useState(false)
    const [designGlobal, setDesignGlobal] = useState(false)
    const [editingEvent, setEditingEvent] = useState<EventData | null>(null)
    const [viewingRegs, setViewingRegs] = useState<EventData | null>(null)
    /* Le scanner, accessible DEPUIS LA LISTE.
       Il n'existait qu'au fond du panneau « Inscrits », lui-même ouvert par une
       icône grise de 32 px sans libellé : personne ne le trouvait. Or scanner
       les billets est le geste principal d'un agent le soir de l'événement,
       debout à l'entrée — il doit être à un clic, pas à trois. */
    const [scanEvent, setScanEvent] = useState<EventData | null>(null)

    // Le chargement initial part de loading = true ; les rechargements mettent la liste à jour sur place.
    const fetchEvents = useCallback(() => {
        fetch('/api/events?admin=true')
            .then(async r => {
                const d = await r.json().catch(() => ({}))
                if (!r.ok) throw new Error(d.error || `HTTP ${r.status}`)
                setEvents(d.events || [])
            })
            .catch(e => annoncer(`Événements non chargés : ${e instanceof Error ? e.message : 'réseau indisponible'}`))
            .finally(() => setLoading(false))
    }, [])

    useEffect(() => { fetchEvents() }, [fetchEvents])

    const handleStatusChange = async (id: string, status: string) => {
        const res = await fetch(`/api/events/${id}`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ status }),
        })
        if (!res.ok) {
            const d = await res.json().catch(() => ({}))
            annoncer(`Statut non modifié : ${d.error || `HTTP ${res.status}`}`)
        }
        fetchEvents()
    }

    const filtered = events.filter(e => !search || e.title.toLowerCase().includes(search.toLowerCase()))
    const published = events.filter(e => e.status === 'published').length
    const upcoming = events.filter(e => e.start_date && !isNaN(new Date(e.start_date).getTime()) && new Date(e.start_date) > new Date()).length

    return (
        <div className="space-y-6">
            {designGlobal && (
                <TicketTemplateEditor onClose={() => setDesignGlobal(false)} />
            )}

            {/* Header */}
            <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
                <div>
                    <h1 className="text-[28px] leading-[34px] font-medium tracking-[-0.01em] text-panel-heading">
                        Événements
                    </h1>
                    <p className="text-sm text-panel-muted mt-1">
                        {events.length} événement{events.length > 1 ? 's' : ''} • {published} publié{published > 1 ? 's' : ''} • {upcoming} à venir
                    </p>
                </div>
                {!showForm && !editingEvent && (
                    <div className="flex flex-wrap items-center gap-2">
                        {/* Design du billet : modèle global, valable pour tous
                            les événements sans design propre. */}
                        <button onClick={() => setDesignGlobal(true)}
                            className="flex items-center gap-2 px-4 py-3 rounded-2xl text-xs font-medium text-panel-text bg-panel-badge hover:bg-panel-hover cursor-pointer transition-colors">
                            <Ticket size={14} /> Design du billet
                        </button>
                        <button onClick={() => { setShowForm(true); setViewingRegs(null) }}
                            className="flex items-center gap-2 px-5 py-3 rounded-2xl text-xs font-medium text-panel-heading cursor-pointer  transition-colors"
                            style={{ background: 'var(--panel-action)', color: 'var(--panel-on-action)' }}>
                            <Plus size={14} /> Créer un événement
                        </button>
                    </div>
                )}
            </div>

            {/* Stats rapides */}
            {!showForm && !editingEvent && (
                <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                    {[
                        { label: 'Total', value: events.length, color: 'text-panel-heading' },
                        { label: 'Publiés', value: published, color: 'text-panel-accent' },
                        { label: 'À venir', value: upcoming, color: 'text-panel-accent' },
                        { label: 'Terminés', value: events.filter(e => e.status === 'completed').length, color: 'text-panel-muted' },
                    ].map(s => (
                        <div key={s.label} className="p-4 rounded-xl bg-panel-surface border border-panel-border">
                            <div className={`text-2xl font-medium ${s.color}`}>{s.value}</div>
                            <div className="text-xs text-panel-muted uppercase font-medium mt-0.5">{s.label}</div>
                        </div>
                    ))}
                </div>
            )}

            {/* Form panel */}
            <AnimatePresence mode="wait">
                {(showForm || editingEvent) && (
                    <EventForm
                        initial={editingEvent || undefined}
                        onSave={() => { setShowForm(false); setEditingEvent(null); fetchEvents() }}
                        onCancel={() => { setShowForm(false); setEditingEvent(null) }}
                    />
                )}
            </AnimatePresence>

            {/* Scanner plein écran, ouvert directement depuis la liste. */}
            {scanEvent && (
                <TicketScanner
                    cible={{
                        type: 'evenement', id: scanEvent.id, titre: scanEvent.title,
                        heure: new Date(scanEvent.start_date).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', timeZone: 'Africa/Porto-Novo' }),
                    }}
                    onClose={() => setScanEvent(null)}
                    onChange={fetchEvents}
                />
            )}

            {/* Registrations panel */}
            <AnimatePresence>
                {viewingRegs && (
                    <RegistrationsPanel
                        eventId={viewingRegs.id}
                        eventTitle={viewingRegs.title}
                        onClose={() => setViewingRegs(null)}
                    />
                )}
            </AnimatePresence>

            {/* Search */}
            {!showForm && !editingEvent && (
                <div className="relative max-w-sm">
                    <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-panel-faint" />
                    <input aria-label="Rechercher..." type="text" value={search} onChange={e => setSearch(e.target.value)} placeholder="Rechercher..."
                        className="w-full pl-9 pr-4 py-2.5 rounded-xl bg-panel-surface border border-panel-border text-sm text-panel-heading focus:outline-none focus:border-panel-accent" />
                </div>
            )}

            {/* Table */}
            {!showForm && !editingEvent && (
                loading ? (
                    <div className="space-y-3">
                        {Array.from({ length: 3 }).map((_, i) => <div key={i} className="h-16 rounded-xl bg-panel-badge " />)}
                    </div>
                ) : filtered.length === 0 ? (
                    <div className="text-center py-16">
                        <Calendar size={40} className="mx-auto text-panel-muted mb-3" />
                        <p className="text-panel-muted font-medium text-sm">Aucun événement</p>
                        <button onClick={() => setShowForm(true)}
                            className="mt-4 text-panel-accent text-xs font-medium hover:underline cursor-pointer">
                            + Créer le premier événement
                        </button>
                    </div>
                ) : (<>
                    {/* Téléphone : une carte par événement, « Scanner » en grand. Le
                        tableau gardait l'action du soir au bout d'un défilement horizontal. */}
                    <ul className="space-y-3 md:hidden" data-cartes-evenements>
                        {filtered.map(evt => {
                            const st = STATUS_MAP[evt.status] || STATUS_MAP.draft
                            return (
                                <li key={evt.id} className="rounded-xl border border-panel-border bg-panel-surface p-4">
                                    <div className="flex items-start justify-between gap-3">
                                        <div className="min-w-0">
                                            <p className="text-base font-medium text-panel-heading">{evt.title}</p>
                                            <p className="mt-0.5 text-[15px] text-panel-text">{formatDate(evt.start_date)}{evt.location ? ` · ${evt.location}` : ''}</p>
                                        </div>
                                        {/* Texte neutre (contraste dans les deux thèmes), couleur sur la pastille seulement. */}
                                        <span className="flex shrink-0 items-center gap-1.5 rounded-full bg-panel-badge px-2.5 py-1 text-[14px] font-semibold text-panel-text">
                                            <span className="h-2 w-2 rounded-full" style={{ background: st.color }} aria-hidden /> {st.label}
                                        </span>
                                    </div>
                                    <button onClick={() => setScanEvent(evt)}
                                        className="mt-4 flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-panel-action text-[16px] font-medium text-panel-on-action">
                                        <QrCode size={20} weight="bold" /> Scanner les billets
                                    </button>
                                    <div className="mt-2 grid grid-cols-3 gap-2">
                                        <button onClick={() => { setViewingRegs(evt); setShowForm(false); setEditingEvent(null) }}
                                            className="flex h-11 items-center justify-center gap-1.5 rounded-xl bg-panel-badge text-[14px] font-semibold text-panel-text">
                                            <Users size={16} /> Inscrits
                                        </button>
                                        <button onClick={() => { setEditingEvent(evt); setShowForm(false); setViewingRegs(null) }}
                                            className="flex h-11 items-center justify-center gap-1.5 rounded-xl bg-panel-badge text-[14px] font-semibold text-panel-text">
                                            <Edit size={16} /> Modifier
                                        </button>
                                        <Link href={`/evenements/${evt.slug}`} target="_blank"
                                            className="flex h-11 items-center justify-center gap-1.5 rounded-xl bg-panel-badge text-[14px] font-semibold text-panel-text">
                                            <ExternalLink size={16} /> Voir
                                        </Link>
                                    </div>
                                </li>
                            )
                        })}
                    </ul>
                    <div className="hidden md:block rounded-2xl border border-panel-border overflow-hidden"
                        style={{ background: 'var(--panel-surface)' }}>
                        <div className="overflow-x-auto">
                            <table className="w-full text-sm">
                                <thead>
                                    <tr className="border-b border-panel-border">
                                        <th className="text-left px-5 py-3 text-xs font-medium text-panel-faint  ">Événement</th>
                                        <th className="text-left px-5 py-3 text-xs font-medium text-panel-faint  ">Date</th>
                                        <th className="text-left px-5 py-3 text-xs font-medium text-panel-faint  ">Prix</th>
                                        <th className="text-left px-5 py-3 text-xs font-medium text-panel-faint  ">Statut</th>
                                        <th className="text-right px-5 py-3 text-xs font-medium text-panel-faint  ">Actions</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {filtered.map(evt => {
                                        const st = STATUS_MAP[evt.status] || STATUS_MAP.draft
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
                                                        <select value={evt.status} onChange={e => handleStatusChange(evt.id, e.target.value)} aria-label="Changer le statut"
                                                            className="appearance-none px-3 py-1.5 pr-7 rounded-full text-xs font-medium border border-panel-border bg-panel-badge text-panel-heading cursor-pointer">
                                                            <option value="draft">Brouillon</option>
                                                            <option value="published">Publié</option>
                                                            <option value="cancelled">Annulé</option>
                                                            <option value="completed">Terminé</option>
                                                        </select>
                                                        <ChevronDown size={10} className="absolute right-2 top-1/2 -translate-y-1/2 pointer-events-none text-panel-muted" />
                                                    </div>
                                                </td>
                                                <td className="px-5 py-4">
                                                    <div className="flex items-center justify-end gap-1">
                                                        <Link href={`/evenements/${evt.slug}`} target="_blank"
                                                            className="w-8 h-8 rounded-lg bg-panel-badge flex items-center justify-center text-panel-muted hover:text-panel-accent hover:bg-panel-hover transition-colors" title="Voir">
                                                            <ExternalLink size={13} />
                                                        </Link>
                                                        <button onClick={() => { setEditingEvent(evt); setShowForm(false); setViewingRegs(null) }}
                                                            className="w-8 h-8 rounded-lg bg-panel-badge flex items-center justify-center text-panel-muted hover:text-panel-accent hover:bg-panel-hover transition-colors cursor-pointer" title="Modifier">
                                                            <Edit size={13} />
                                                        </button>
                                                        <button onClick={() => { setViewingRegs(evt); setShowForm(false); setEditingEvent(null) }}
                                                            className="w-8 h-8 rounded-lg bg-panel-badge flex items-center justify-center text-panel-muted hover:text-panel-muted hover:bg-panel-hover transition-colors cursor-pointer" title="Inscrits">
                                                            <Users size={13} />
                                                        </button>
                                                        {/* Le contrôle d'entrée, en clair et en vert : c'est
                                                            l'action du soir de l'événement. */}
                                                        <button onClick={() => setScanEvent(evt)}
                                                            className="flex items-center gap-1.5 h-8 px-3 rounded-lg bg-panel-action text-panel-on-action text-xs font-medium hover:bg-panel-action-hover transition-colors cursor-pointer" title="Scanner les billets à l'entrée">
                                                            <QrCode size={13} weight="bold" /> Scanner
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
                </>)
            )}
        </div>
    )
}
