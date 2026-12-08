'use client'

import { useState, useEffect, useRef, useCallback } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { supabase } from '@/lib/supabase'
import { FolderOpen, CheckCircle as CheckCircle2, Clock, WarningCircle as AlertCircle, CaretRight as ChevronRight, Calendar, Upload, FileArrowUp as FileUp, Trash as Trash2, Paperclip, CircleNotch as Loader2, ShoppingBag, Package, CheckSquare, Square, ArrowClockwise as RefreshCw, XCircle, CaretDown as ChevronDown } from '@phosphor-icons/react';
import { annoncer, confirmer } from '@/components/panel/Retours'
import { pluriel, nombreFr } from '@/lib/utils'

// ── Types ─────────────────────────────────────────────────────────

interface Dossier {
    id: string
    num_dossier: string
    service_type: string
    service?: string
    statut: string
    progression: number
    etapes: { id?: number; label?: string; status: string; date?: string | null; note?: string }[]
    documents_manquants: string[]
    notes?: string
    notes_internes?: string
    created_at: string
    updated_at: string
}

interface Order {
    id: string
    product_title: string
    amount: number
    currency: string
    payment_status: string
    created_at: string
}

interface ClientDoc {
    id: string
    // Noms alignés sur la base : la table expose file_name / file_type /
    // file_size / file_url (même convention que dossier_documents). Le code
    // employait des noms français inexistants — toute lecture échouait.
    file_name: string
    file_type: string
    file_size: number
    file_url: string
    storage_path: string
    created_at: string
}

// ── Helpers ───────────────────────────────────────────────────────

const STATUT_CONFIG: Record<string, { label: string; color: string; bg: string }> = {
    reception:    { label: 'Réception',    color: 'text-[var(--panel-accent)]',    bg: 'bg-[var(--panel-accent-soft)]' },
    verification: { label: 'Vérification', color: 'text-[var(--panel-accent)]',  bg: 'bg-[var(--panel-accent-soft)]' },
    traitement:   { label: 'Traitement',   color: 'text-panel-muted',   bg: 'bg-panel-badge' },
    validation:   { label: 'Validation',   color: 'text-[var(--panel-accent)]',  bg: 'bg-[var(--panel-accent-soft)]' },
    finalisation: { label: 'Finalisation', color: 'text-panel-accent',    bg: 'bg-panel-accent-soft' },
    termine:      { label: 'Terminé',      color: 'text-panel-accent', bg: 'bg-panel-accent-soft' },
    annule:       { label: 'Annulé',       color: 'text-panel-muted',    bg: 'bg-panel-badge' },
}

const ORDER_STATUS: Record<string, { label: string; color: string; bg: string }> = {
    pending:   { label: 'En attente',  color: 'text-panel-muted',   bg: 'bg-panel-badge' },
    completed: { label: 'Livré',       color: 'text-panel-accent', bg: 'bg-panel-accent-soft' },
    paid:      { label: 'Livré',       color: 'text-panel-accent', bg: 'bg-panel-accent-soft' },
    succeeded: { label: 'Livré',       color: 'text-panel-accent', bg: 'bg-panel-accent-soft' },
    failed:    { label: 'Échoué',      color: 'text-panel-retard',     bg: 'bg-panel-badge' },
    refunded:  { label: 'Remboursé',   color: 'text-panel-muted',    bg: 'bg-panel-badge' },
}

const ETAPES_LABELS = [
    'Réception du dossier',
    'Vérification des documents',
    'Traitement administratif',
    'Validation des autorités',
    'Finalisation',
    'Dossier clôturé',
]

const fmtSize = (bytes: number) => {
    if (bytes < 1024) return `${bytes} B`
    if (bytes < 1024 * 1024) return `${nombreFr(bytes / 1024, 1)}\u202fKo`
    return `${nombreFr(bytes / 1024 / 1024, 1)}\u202fMo`
}
const fmtDate = (d: string) => {
    if (!d) return '-'
    const dateObj = new Date(d)
    return isNaN(dateObj.getTime()) ? '-' : dateObj.toLocaleDateString('fr-FR')
}
const fmtN = (n: number) => Math.round(n).toLocaleString('fr-FR')

const ACCEPTED_TYPES = '.pdf,.doc,.docx,.jpg,.jpeg,.png,.gif'
const MAX_SIZE_MB = 50

// ── Composant principal ───────────────────────────────────────────

export default function ClientDossierPage() {
    const [dossiers, setDossiers] = useState<Dossier[]>([])
    const [orders, setOrders] = useState<Order[]>([])
    const [loading, setLoading] = useState(true)
    const [refreshing, setRefreshing] = useState(false)
    const [userId, setUserId] = useState('')
    const [userEmail, setUserEmail] = useState('')

    // Upload
    const [uploadingDossier, setUploadingDossier] = useState<string | null>(null)
    const [docsByDossier, setDocsByDossier] = useState<Record<string, ClientDoc[]>>({})
    const [expandedDossier, setExpandedDossier] = useState<string | null>(null)
    const fileInputRef = useRef<HTMLInputElement>(null)
    const activeDossierRef = useRef<string | null>(null)

    // Selection / suppression
    const [selectionMode, setSelectionMode] = useState(false)
    const [selectedDossiers, setSelectedDossiers] = useState<Set<string>>(new Set())
    const [selectedOrders, setSelectedOrders] = useState<Set<string>>(new Set())
    const [deleting, setDeleting] = useState(false)

    // ── Fetch docs ─────────────────────────────────────────────────

    const fetchDocs = useCallback(async (dossierId: string) => {
        const { data } = await supabase
            .from('client_documents')
            .select('id, file_name, file_type, file_size, file_url, storage_path, created_at')
            .eq('dossier_id', dossierId)
            .order('created_at', { ascending: false })
        setDocsByDossier(prev => ({ ...prev, [dossierId]: (data as ClientDoc[]) || [] }))
    }, [])

    // ── Load principal ─────────────────────────────────────────────

    const load = useCallback(async (uid: string, email: string, silent = false) => {
        if (!silent) return
        setRefreshing(true)

        const [{ data: dossierData }, { data: ordersData }] = await Promise.all([
            supabase
                .from('dossier_tracking')
                .select('*')
                .or(`client_id.eq.${uid},client_email.eq.${email}`)
                .order('created_at', { ascending: false }),
            supabase
                .from('orders')
                .select('id, product_title, amount, currency, payment_status, created_at')
                .or(`client_id.eq.${uid},client_email.eq.${email}`)
                .order('created_at', { ascending: false }),
        ])

        const dossierList = (dossierData as Dossier[]) || []
        const orderList = (ordersData as Order[]) || []

        // Auto-corriger les dossiers boutique selon le statut de paiement de l'ordre
        const orderMap = new Map(orderList.map(o => [o.id, o]))
        const autoFixPromises: Promise<void>[] = []

        for (const d of dossierList) {
            const isCmd = d.num_dossier?.match(/^RG-CMD-(.+)$/)
            if (isCmd) {
                const orderId = isCmd[1]
                const order = orderMap.get(orderId)
                if (order && ['completed', 'paid', 'succeeded'].includes(order.payment_status) && d.statut !== 'termine') {
                    autoFixPromises.push(
                        (async () => {
                            await supabase.from('dossier_tracking').update({ statut: 'termine', progression: 100 }).eq('id', d.id)
                            d.statut = 'termine'
                            d.progression = 100
                        })()
                    )
                }
            }
        }

        await Promise.all(autoFixPromises)

        setDossiers(dossierList)
        setOrders(orderList)
        setRefreshing(false)
    }, [])

    // ── Init ───────────────────────────────────────────────────────

    useEffect(() => {
        const init = async () => {
            const { data: { session } } = await supabase.auth.getSession()
            if (!session?.user) return
            const uid = session.user.id
            const email = session.user.email || ''
            setUserId(uid)
            setUserEmail(email)

            const [{ data: dossierData }, { data: ordersData }] = await Promise.all([
                supabase
                    .from('dossier_tracking')
                    .select('*')
                    .or(`client_id.eq.${uid},client_email.eq.${email}`)
                    .order('created_at', { ascending: false }),
                supabase
                    .from('orders')
                    .select('id, product_title, amount, currency, payment_status, created_at')
                    .or(`client_id.eq.${uid},client_email.eq.${email}`)
                    .order('created_at', { ascending: false }),
            ])

            const dossierList = (dossierData as Dossier[]) || []
            const orderList = (ordersData as Order[]) || []

            // Auto-correction boutique
            const orderMap = new Map(orderList.map(o => [o.id, o]))
            const fixes: Promise<void>[] = []

            for (const d of dossierList) {
                const isCmd = d.num_dossier?.match(/^RG-CMD-(.+)$/)
                if (isCmd) {
                    const order = orderMap.get(isCmd[1])
                    if (order && ['completed', 'paid', 'succeeded'].includes(order.payment_status) && d.statut !== 'termine') {
                        fixes.push(
                            (async () => {
                                await supabase.from('dossier_tracking').update({ statut: 'termine', progression: 100 }).eq('id', d.id)
                                d.statut = 'termine'
                                d.progression = 100
                            })()
                        )
                    }
                }
            }

            await Promise.all(fixes)
            setDossiers(dossierList)
            setOrders(orderList)
            await Promise.all(dossierList.map(d => fetchDocs(d.id)))
            setLoading(false)
        }
        init()
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [])

    // ── Realtime ───────────────────────────────────────────────────

    useEffect(() => {
        if (!userId) return
        const channel = supabase
            .channel(`client-dossier-${userId}`)
            .on('postgres_changes',
                { event: '*', schema: 'public', table: 'dossier_tracking', filter: `client_id=eq.${userId}` },
                () => load(userId, userEmail, true)
            )
            .on('postgres_changes',
                { event: '*', schema: 'public', table: 'orders', filter: `client_id=eq.${userId}` },
                () => load(userId, userEmail, true)
            )
            .subscribe()
        return () => { supabase.removeChannel(channel) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [userId, userEmail])

    // ── Upload ─────────────────────────────────────────────────────

    const handleUploadClick = (dossierId: string) => {
        activeDossierRef.current = dossierId
        fileInputRef.current?.click()
    }

    const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0]
        const dossierId = activeDossierRef.current
        if (!file || !dossierId || !userId) return
        e.target.value = ''

        if (file.size > MAX_SIZE_MB * 1024 * 1024) {
            annoncer(`Fichier trop volumineux (max ${MAX_SIZE_MB} MB)`)
            return
        }
        setUploadingDossier(dossierId)
        try {
            const fileName = `${Date.now()}-${file.name.replace(/[^a-zA-Z0-9._-]/g, '_')}`
            const path = `${userId}/${dossierId}/${fileName}`
            const { error: uploadError } = await supabase.storage
                .from('client-documents').upload(path, file, { cacheControl: '3600', upsert: false })
            if (uploadError) throw new Error(uploadError.message)
            const { data: signedData } = await supabase.storage
                .from('client-documents').createSignedUrl(path, 60 * 60 * 24 * 7)
            await supabase.from('client_documents').insert({
                client_id: userId, dossier_id: dossierId,
                file_name: file.name, file_type: file.type,
                file_size: file.size, file_url: signedData?.signedUrl || '',
                storage_path: path,
            })
            await fetchDocs(dossierId)
            setExpandedDossier(dossierId)
        } catch (err) {
            annoncer(err instanceof Error ? err.message : 'Erreur lors de l\'upload')
        } finally {
            setUploadingDossier(null)
        }
    }

    const handleDeleteDoc = async (docId: string, storagePath: string, dossierId: string) => {
        if (!await confirmer('Supprimer ce fichier ?')) return
        await supabase.storage.from('client-documents').remove([storagePath])
        await supabase.from('client_documents').delete().eq('id', docId)
        await fetchDocs(dossierId)
    }

    const refreshSignedUrl = async (storagePath: string) => {
        const { data } = await supabase.storage.from('client-documents').createSignedUrl(storagePath, 60 * 60)
        return data?.signedUrl || ''
    }

    // ── Suppression ────────────────────────────────────────────────

    const handleDeleteDossier = async (id: string) => {
        if (!await confirmer('Supprimer ce dossier ?')) return
        try {
            const { data: docs } = await supabase.from('client_documents').select('storage_path, id').eq('dossier_id', id)
            if (docs && docs.length > 0) {
                const paths = docs.map(d => d.storage_path).filter(Boolean)
                if (paths.length > 0) {
                    await supabase.storage.from('client-documents').remove(paths)
                }
                await supabase.from('client_documents').delete().eq('dossier_id', id)
            }
        } catch (e) {
            console.error('Failed to cleanup physical files:', e)
        }
        await supabase.from('dossier_tracking').delete().eq('id', id)
        setDossiers(prev => prev.filter(d => d.id !== id))
    }

    const handleDeleteOrder = async (id: string) => {
        if (!await confirmer('Supprimer cette commande de la liste ?')) return
        await supabase.from('orders').delete().eq('id', id)
        setOrders(prev => prev.filter(o => o.id !== id))
    }

    const toggleDossierSelect = (id: string) => {
        setSelectedDossiers(prev => {
            const next = new Set(prev)
            next.has(id) ? next.delete(id) : next.add(id)
            return next
        })
    }

    const toggleOrderSelect = (id: string) => {
        setSelectedOrders(prev => {
            const next = new Set(prev)
            next.has(id) ? next.delete(id) : next.add(id)
            return next
        })
    }

    const handleBulkDelete = async () => {
        const totalCount = selectedDossiers.size + selectedOrders.size
        if (totalCount === 0) return
        if (!await confirmer(`Supprimer ${totalCount} ${pluriel(totalCount, 'élément sélectionné', 'éléments sélectionnés')} ?`)) return
        setDeleting(true)
        try {
            const dossierIds = Array.from(selectedDossiers)
            if (dossierIds.length > 0) {
                const { data: docs } = await supabase.from('client_documents').select('storage_path, id').in('dossier_id', dossierIds)
                if (docs && docs.length > 0) {
                    const paths = docs.map(d => d.storage_path).filter(Boolean)
                    if (paths.length > 0) {
                        await supabase.storage.from('client-documents').remove(paths)
                    }
                    await supabase.from('client_documents').delete().in('dossier_id', dossierIds)
                }
            }
        } catch (e) {
            console.error('Failed to cleanup physical files for bulk delete:', e)
        }
        const ops: Promise<unknown>[] = []
        selectedDossiers.forEach(id => ops.push(supabase.from('dossier_tracking').delete().eq('id', id) as unknown as Promise<unknown>))
        selectedOrders.forEach(id => ops.push(supabase.from('orders').delete().eq('id', id) as unknown as Promise<unknown>))
        await Promise.all(ops)
        setDossiers(prev => prev.filter(d => !selectedDossiers.has(d.id)))
        setOrders(prev => prev.filter(o => !selectedOrders.has(o.id)))
        setSelectedDossiers(new Set())
        setSelectedOrders(new Set())
        setSelectionMode(false)
        setDeleting(false)
    }

    // Commandes boutique sans dossier correspondant
    const matchedOrderIds = new Set(
        dossiers
            .map(d => d.num_dossier?.match(/^RG-CMD-(.+)$/)?.[1])
            .filter(Boolean) as string[]
    )
    const unmatchedOrders = orders.filter(o => !matchedOrderIds.has(o.id))

    const totalSelected = selectedDossiers.size + selectedOrders.size

    // ── Render ─────────────────────────────────────────────────────

    if (loading) {
        return (
            <div className="flex items-center justify-center h-48">
                <div className="w-7 h-7 border-2 border-[var(--panel-accent)]/30 border-t-indigo-500 rounded-full animate-spin" />
            </div>
        )
    }

    const isEmpty = dossiers.length === 0 && unmatchedOrders.length === 0

    return (
        <div className="space-y-6">
            {/* Hidden file input */}
            <input ref={fileInputRef} type="file" accept={ACCEPTED_TYPES} title="Fichier"
                className="hidden" onChange={handleFileChange} />

            {/* Header */}
            <div>
                <div className="flex items-center gap-2 mb-1">
                    <FolderOpen size={14} className="text-[var(--panel-accent)]" />
                    <span className="text-xs font-medium text-[var(--panel-accent)]  ">Suivi dossier</span>
                </div>
                <div className="flex items-start justify-between gap-3 flex-wrap">
                    <div>
                        <h1 className="text-[28px] leading-[34px] font-medium tracking-[-0.01em] text-panel-heading">Mon dossier et commandes</h1>
                        <p className="text-panel-muted text-sm mt-1">Suivez vos dossiers et commandes en temps réel.</p>
                    </div>
                    {!isEmpty && (
                        <div className="flex items-center gap-2">
                            <button type="button"
                                onClick={() => load(userId, userEmail, true)}
                                disabled={refreshing}
                                className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-panel-surface hover:bg-panel-hover border border-panel-border text-panel-muted hover:text-panel-heading text-xs font-medium transition-colors disabled:opacity-50">
                                <RefreshCw size={12} className={refreshing ? 'animate-spin' : ''} />
                                Actualiser
                            </button>
                            <button type="button"
                                onClick={() => {
                                    setSelectionMode(s => !s)
                                    setSelectedDossiers(new Set())
                                    setSelectedOrders(new Set())
                                }}
                                className={`flex items-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-medium transition-colors ${
                                    selectionMode
                                        ? 'bg-panel-badge border-panel-border text-panel-retard'
                                        : 'bg-panel-badge border-panel-border text-panel-muted hover:text-panel-heading hover:bg-panel-hover'
                                }`}>
                                {selectionMode ? <XCircle size={12} /> : <CheckSquare size={12} />}
                                {selectionMode ? 'Annuler' : 'Sélectionner'}
                            </button>
                        </div>
                    )}
                </div>
            </div>

            {/* Barre de suppression groupée */}
            <AnimatePresence>
                {selectionMode && totalSelected > 0 && (
                    <motion.div initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }}
                        className="flex items-center justify-between gap-3 px-4 py-3 rounded-xl bg-panel-surface border border-panel-border">
                        <p className="text-sm text-panel-retard font-medium">{totalSelected} {pluriel(totalSelected, 'élément sélectionné', 'éléments sélectionnés')}</p>
                        <button type="button" onClick={handleBulkDelete} disabled={deleting}
                            className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-panel-badge hover:bg-panel-hover text-panel-retard text-[12px] font-medium transition-colors disabled:opacity-50">
                            {deleting ? <Loader2 size={12} className="animate-spin" /> : <Trash2 size={12} />}
                            Supprimer la sélection
                        </button>
                    </motion.div>
                )}
            </AnimatePresence>

            {isEmpty ? (
                <div className="bg-panel-surface border border-panel-border rounded-xl p-12 text-center">
                    <FolderOpen size={40} className="text-panel-muted mx-auto mb-4" />
                    <h2 className="text-panel-heading font-medium mb-2">Aucun dossier ni commande</h2>
                    <p className="text-panel-muted text-sm">Vos dossiers et commandes apparaîtront ici.</p>
                </div>
            ) : (
                <div className="space-y-8">

                    {/* ── Section : Dossiers de service ── */}
                    {dossiers.length > 0 && (
                        <div className="space-y-4">
                            <p className="text-xs font-medium text-panel-muted   flex items-center gap-2">
                                <FolderOpen size={10} className="text-[var(--panel-accent)]" />
                                Dossiers de service ({dossiers.length})
                            </p>
                            {dossiers.map(dossier => {
                                const s = STATUT_CONFIG[dossier.statut] || { label: dossier.statut, color: 'text-panel-muted', bg: 'bg-panel-badge' }
                                const etapes = Array.isArray(dossier.etapes) ? dossier.etapes : []
                                const prog = dossier.progression || 0
                                const isSelected = selectedDossiers.has(dossier.id)

                                return (
                                    <motion.div key={dossier.id} layout initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }}
                                        className={`bg-panel-surface border rounded-2xl overflow-hidden transition-colors ${
                                            isSelected ? 'border-panel-border' : 'border-panel-border'
                                        }`}>
                                        {/* Header */}
                                        <div className="p-5 border-b border-panel-border">
                                            <div className="flex items-start justify-between gap-3">
                                                <div className="flex items-start gap-3 flex-1 min-w-0">
                                                    {selectionMode && (
                                                        <button type="button" onClick={() => toggleDossierSelect(dossier.id)}
                                                            aria-label={isSelected ? "Désélectionner le dossier" : "Sélectionner le dossier"}
                                                            className="mt-0.5 text-panel-muted hover:text-panel-retard transition-colors flex-shrink-0">
                                                            {isSelected ? <CheckSquare size={16} className="text-panel-retard" /> : <Square size={16} />}
                                                        </button>
                                                    )}
                                                    <div className="flex-1 min-w-0">
                                                        <p className="text-xs font-medium text-panel-muted   mb-0.5">Dossier N°</p>
                                                        <h2 className="text-base font-medium text-panel-heading">{dossier.num_dossier}</h2>
                                                        <p className="text-sm text-panel-muted mt-0.5 truncate">{dossier.service_type}</p>
                                                    </div>
                                                </div>
                                                <div className="flex items-center gap-2 flex-shrink-0">
                                                    <span className={`text-xs font-medium px-3 py-1.5 rounded-full ${s.bg} ${s.color}`}>{s.label}</span>
                                                    {!selectionMode && (
                                                        <button type="button" onClick={() => handleDeleteDossier(dossier.id)}
                                                            className="p-1.5 rounded-lg hover:bg-panel-hover text-panel-faint hover:text-panel-retard transition-colors"
                                                            title="Supprimer" aria-label="Supprimer le dossier">
                                                            <Trash2 size={13} />
                                                        </button>
                                                    )}
                                                </div>
                                            </div>

                                            {/* Barre de progression */}
                                            <div className="mt-4">
                                                <div className="flex items-center justify-between mb-1.5">
                                                    <span className="text-xs text-panel-muted font-medium">Progression</span>
                                                    <span className={`text-[12px] font-medium ${s.color}`}>{prog}&#8239;%</span>
                                                </div>
                                                <div className="h-2 bg-panel-badge rounded-full overflow-hidden">
                                                    <motion.div
                                                        className={`bg-panel-action h-full rounded-full ${prog >= 100 ? '  ' : 'bg-panel-action'}`}
                                                        initial={{ width: 0 }}
                                                        animate={{ width: `${prog}%` }}
                                                        transition={{ duration: 1.2, ease: 'easeOut', delay: 0.2 }}
                                                    />
                                                </div>
                                            </div>
                                        </div>

                                        {/* Étapes */}
                                        <div className="p-5">
                                            <button type="button"
                                                onClick={() => setExpandedDossier(expandedDossier === dossier.id ? null : dossier.id)}
                                                aria-expanded={expandedDossier === dossier.id ? "true" : "false"}
                                                className="flex items-center gap-2 text-xs font-medium text-panel-muted   mb-3 hover:text-panel-text transition-colors w-full text-left">
                                                Étapes du traitement
                                                <ChevronDown size={12} className={`ml-auto transition-transform ${expandedDossier === dossier.id ? 'rotate-180' : ''}`} />
                                            </button>

                                            <AnimatePresence>
                                                {expandedDossier === dossier.id && (
                                                    <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }}
                                                        className="overflow-hidden space-y-2">
                                                        {(etapes.length > 0 ? etapes : ETAPES_LABELS.map((label, i) => ({ label, status: i === 0 ? 'completed' : 'pending', date: null as string | null | undefined }))).map((etape, i) => {
                                                            const done = etape.status === 'completed'
                                                            const inProgress = etape.status === 'in_progress'
                                                            return (
                                                                <div key={i} className={`flex items-center gap-3 p-3 rounded-xl ${done ? 'bg-panel-accent-soft' : inProgress ? 'bg-[var(--panel-accent-soft)] border border-[var(--panel-accent)]/20' : 'bg-panel-surface'}`}>
                                                                    <div className={`w-6 h-6 rounded-full flex items-center justify-center flex-shrink-0 text-xs font-medium ${done ? 'bg-panel-action text-panel-on-action' : inProgress ? 'bg-[var(--panel-accent-soft)] text-[var(--panel-accent)] border border-[var(--panel-accent)]/50' : 'bg-panel-badge text-panel-faint'}`}>
                                                                        {done ? <CheckCircle2 size={13} /> : inProgress ? <Clock size={12} className="" /> : i + 1}
                                                                    </div>
                                                                    <div className="flex-1">
                                                                        <p className={`text-sm font-medium ${done ? 'text-panel-accent' : inProgress ? 'text-panel-heading' : 'text-panel-muted'}`}>
                                                                            {etape.label || ETAPES_LABELS[i] || `Étape ${i + 1}`}
                                                                        </p>
                                                                        {etape.date && <p className="text-xs text-panel-faint flex items-center gap-1 mt-0.5"><Calendar size={9} />{fmtDate(etape.date)}</p>}
                                                                    </div>
                                                                    {inProgress && <span className="text-xs font-medium bg-[var(--panel-accent-soft)] text-[var(--panel-accent)] px-2 py-0.5 rounded-full">En cours</span>}
                                                                </div>
                                                            )
                                                        })}
                                                    </motion.div>
                                                )}
                                            </AnimatePresence>
                                        </div>

                                        {/* Documents manquants */}
                                        {dossier.documents_manquants?.length > 0 && (
                                            <div className="mx-5 mb-4 p-4 bg-panel-surface border border-panel-border-strong rounded-xl">
                                                <p className="text-xs font-medium text-panel-muted flex items-center gap-2 mb-3">
                                                    <AlertCircle size={13} /> Documents requis
                                                 </p>
                                                <ul className="space-y-1.5">
                                                    {dossier.documents_manquants.map((doc, i) => (
                                                        <li key={i} className="flex items-center gap-2 text-sm text-panel-text">
                                                            <div className="w-1.5 h-1.5 rounded-full bg-panel-attente flex-shrink-0" />
                                                            {doc}
                                                        </li>
                                                    ))}
                                                </ul>
                                            </div>
                                        )}

                                        {/* Notes */}
                                        {dossier.notes && (
                                            <div className="mx-5 mb-4 p-4 bg-panel-surface border border-panel-border rounded-xl">
                                                <p className="text-xs font-medium text-panel-muted   mb-1.5">Note de l’agent</p>
                                                <p className="text-sm text-panel-text leading-relaxed">{dossier.notes}</p>
                                            </div>
                                        )}

                                        {/* Upload documents */}
                                        <div className="border-t border-panel-border mx-5 mb-5 mt-1 pt-4">
                                            <div className="flex items-center justify-between mb-3">
                                                <button type="button"
                                                    onClick={() => setExpandedDossier(expandedDossier === `docs-${dossier.id}` ? null : `docs-${dossier.id}`)}
                                                    aria-expanded={expandedDossier === `docs-${dossier.id}` ? "true" : "false"}
                                                    className="flex items-center gap-2 text-xs font-medium text-panel-muted hover:text-panel-heading transition-colors">
                                                    <Paperclip size={12} />
                                                    Mes fichiers ({docsByDossier[dossier.id]?.length || 0})
                                                    <ChevronRight size={11} className={`transition-transform ${expandedDossier === `docs-${dossier.id}` ? 'rotate-90' : ''}`} />
                                                </button>
                                                <button type="button" onClick={() => handleUploadClick(dossier.id)}
                                                    disabled={uploadingDossier === dossier.id}
                                                    className="flex items-center gap-1.5 text-xs font-medium px-3 py-1.5 rounded-lg bg-[var(--panel-accent-soft)] hover:bg-[var(--panel-accent-soft)] text-[var(--panel-accent)] border border-[var(--panel-accent)]/20 transition-colors disabled:opacity-50">
                                                    {uploadingDossier === dossier.id ? <Loader2 size={11} className="animate-spin" /> : <Upload size={11} />}
                                                    {uploadingDossier === dossier.id ? 'Upload...' : 'Ajouter'}
                                                </button>
                                            </div>
                                            <AnimatePresence>
                                                {expandedDossier === `docs-${dossier.id}` && (
                                                    <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }}
                                                        className="overflow-hidden">
                                                        {(docsByDossier[dossier.id] || []).length === 0 ? (
                                                            <div className="py-4 text-center">
                                                                <FileUp size={20} className="text-panel-muted mx-auto mb-2" />
                                                                <p className="text-xs text-panel-faint">Aucun fichier pour ce dossier.</p>
                                                                <p className="text-xs text-panel-muted mt-0.5">PDF, Word, JPEG, PNG · max {MAX_SIZE_MB} MB</p>
                                                            </div>
                                                        ) : (
                                                            <div className="space-y-2">
                                                                {(docsByDossier[dossier.id] || []).map(clientDoc => (
                                                                    <div key={clientDoc.id} className="flex items-center gap-3 p-2.5 rounded-lg bg-panel-badge border border-panel-border">
                                                                        <div className="p-1.5 rounded-lg bg-[var(--panel-accent-soft)] flex-shrink-0">
                                                                            <Paperclip size={12} className="text-[var(--panel-accent)]" />
                                                                        </div>
                                                                        <div className="flex-1 min-w-0">
                                                                            <p className="text-xs font-medium text-panel-heading truncate">{clientDoc.file_name}</p>
                                                                            <p className="text-xs text-panel-faint">{fmtSize(clientDoc.file_size)} · {fmtDate(clientDoc.created_at)}</p>
                                                                        </div>
                                                                        <div className="flex items-center gap-1">
                                                                            <button type="button" onClick={async () => { const url = await refreshSignedUrl(clientDoc.storage_path); window.open(url, '_blank') }}
                                                                                className="p-1.5 rounded-lg hover:bg-panel-hover text-panel-muted hover:text-[var(--panel-accent)] transition-colors" title="Télécharger" aria-label="Télécharger le fichier">
                                                                                <FileUp size={13} />
                                                                            </button>
                                                                            <button type="button" onClick={() => handleDeleteDoc(clientDoc.id, clientDoc.storage_path, dossier.id)}
                                                                                className="p-1.5 rounded-lg hover:bg-panel-hover text-panel-muted hover:text-panel-retard transition-colors" title="Supprimer" aria-label="Supprimer le fichier">
                                                                                <Trash2 size={13} />
                                                                            </button>
                                                                        </div>
                                                                    </div>
                                                                ))}
                                                            </div>
                                                        )}
                                                    </motion.div>
                                                )}
                                            </AnimatePresence>
                                        </div>

                                        <div className="px-5 pb-4 flex items-center justify-between text-xs text-panel-faint">
                                            <span>Créé le {fmtDate(dossier.created_at)}</span>
                                            {dossier.updated_at && <span>Mis à jour le {fmtDate(dossier.updated_at)}</span>}
                                        </div>
                                    </motion.div>
                                )
                            })}
                        </div>
                    )}

                    {/* ── Section : Commandes boutique sans dossier ── */}
                    {unmatchedOrders.length > 0 && (
                        <div className="space-y-4">
                            <p className="text-xs font-medium text-panel-muted   flex items-center gap-2">
                                <ShoppingBag size={10} className="text-panel-accent" />
                                Commandes boutique ({unmatchedOrders.length})
                            </p>
                            <div className="bg-panel-surface border border-panel-border rounded-2xl overflow-hidden">
                                <div className="divide-y divide-panel-border">
                                    {unmatchedOrders.map(order => {
                                        const ps = ORDER_STATUS[order.payment_status] || { label: order.payment_status, color: 'text-panel-muted', bg: 'bg-panel-badge' }
                                        const isSelected = selectedOrders.has(order.id)
                                        return (
                                            <div key={order.id} className={`flex items-center gap-4 px-5 py-4 transition-colors ${isSelected ? 'bg-panel-badge' : ''}`}>
                                                {selectionMode && (
                                                    <button type="button" onClick={() => toggleOrderSelect(order.id)}
                                                        aria-label={isSelected ? "Désélectionner la commande" : "Sélectionner la commande"}
                                                        className="text-panel-muted hover:text-panel-retard transition-colors flex-shrink-0">
                                                        {isSelected ? <CheckSquare size={15} className="text-panel-retard" /> : <Square size={15} />}
                                                    </button>
                                                )}
                                                <div className="p-2 rounded-lg bg-panel-accent-soft flex-shrink-0">
                                                    <Package size={14} className="text-panel-accent" />
                                                </div>
                                                <div className="flex-1 min-w-0">
                                                    <p className="text-sm font-medium text-panel-heading truncate">{order.product_title || 'Produit boutique'}</p>
                                                    <div className="flex items-center gap-2 mt-0.5 flex-wrap">
                                                        <p className="text-xs text-panel-faint">{fmtDate(order.created_at)}</p>
                                                        <span className={`text-xs font-medium px-2 py-0.5 rounded-full ${ps.bg} ${ps.color}`}>{ps.label}</span>
                                                    </div>
                                                </div>
                                                <div className="flex items-center gap-2 flex-shrink-0">
                                                    <p className="text-sm font-mono font-medium text-panel-heading">{fmtN(order.amount)} {order.currency || 'XOF'}</p>
                                                    {!selectionMode && (
                                                        <button type="button" onClick={() => handleDeleteOrder(order.id)}
                                                            className="p-1.5 rounded-lg hover:bg-panel-hover text-panel-faint hover:text-panel-retard transition-colors" title="Supprimer" aria-label="Supprimer la commande de la liste">
                                                            <Trash2 size={13} />
                                                        </button>
                                                    )}
                                                </div>
                                            </div>
                                        )
                                    })}
                                </div>
                            </div>
                        </div>
                    )}
                </div>
            )}
        </div>
    )
}
