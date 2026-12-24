'use client'

import { useState, useEffect, useRef } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { supabase } from '@/lib/supabase'
import { FileText, MagnifyingGlass as Search, Plus, Clock, CheckCircle as CheckCircle2, CircleNotch as Loader2, Eye, X, Calendar, Envelope as Mail, Phone, Note as StickyNote, ArrowRight, WarningCircle as AlertCircle, FileText as FileWarning, PaperPlaneTilt as Send, ChatText as MessageSquare, User, Download, Trash as Trash2 } from '@phosphor-icons/react';
import type { Icon as LucideIcon } from '@phosphor-icons/react';
import { DragDropContext, Droppable, Draggable, DropResult } from '@hello-pangea/dnd'
import {
    DOSSIER_STATUTS, DOSSIER_PARCOURS, DOSSIER_PROGRESSION, DOSSIER_VERS_MOBILE,
    normaliserStatutDossier, type DossierStatut,
} from '@/lib/constants/statuts'
import { ouvrirPiece } from '@/lib/lien-piece'
import { annoncer, confirmer } from '@/components/panel/Retours'
import { pluriel } from '@/lib/utils'
import { Enregistreur, LecteurVocal, type MessageVocal as ChatMsg } from '@/components/messages/Vocal'
import { estVocal } from '@/lib/messages-vocaux'

type DossierStatus = DossierStatut

interface Dossier {
    id: string
    num_dossier: string
    client_nom: string
    client_prenom: string
    client_email: string
    client_phone: string
    service_type: string
    statut: DossierStatus
    etapes: Record<string, unknown>[]
    created_at: string
    updated_at?: string
    notes?: string
    progression?: number
    documents_manquants?: string[]
    client_message?: string
    message_thread_id?: string
    dossier_ref_id?: string
    agent_assigne?: string | null
    source?: string
}

interface DossierDoc {
    id: string
    dossier_id: string
    file_name?: string
    filename?: string
    file_url?: string
    url?: string
    storage_path?: string
    sourceTable: string
}

// Colonnes = référence unique lib/constants/statuts. La colonne « Annulé »
// manquait : un dossier annulé par l'admin disparaissait du kanban agent.
const ICONES: Record<DossierStatus, LucideIcon> = {
    reception: Plus, verification: Clock, traitement: Loader2, validation: Eye,
    finalisation: ArrowRight, termine: CheckCircle2, annule: X,
}
const COULEURS: Record<DossierStatus, string> = {
    reception: 'border-panel-border bg-panel-badge',
    verification: 'border-panel-border bg-panel-badge',
    traitement: 'border-panel-border-strong bg-panel-badge',
    validation: 'border-panel-border bg-panel-badge',
    finalisation: 'border-panel-border-strong bg-panel-accent-soft',
    termine: 'border-panel-border-strong bg-panel-accent-soft',
    annule: 'border-panel-border bg-panel-badge',
}
const columns: { id: DossierStatus; label: string; color: string; icon: LucideIcon }[] =
    DOSSIER_STATUTS.map(d => ({ id: d.value, label: d.label, color: COULEURS[d.value], icon: ICONES[d.value] }))

export default function AgentDossiersPage() {
    const [dossiers, setDossiers] = useState<Dossier[]>([])
    const [loading, setLoading] = useState(true)
    const [search, setSearch] = useState('')
    const [currentUserId, setCurrentUserId] = useState('')
    const [onlyMine, setOnlyMine] = useState(false)
    // Filtre « Service Mobile Dossier » : dossiers ouverts depuis l'app mobile.
    const [mobileOnly, setMobileOnly] = useState(false)
    const [selectedDossier, setSelectedDossier] = useState<Dossier | null>(null)
    const [noteText, setNoteText] = useState('')
    const [docRequest, setDocRequest] = useState('')
    const [chatMsgs, setChatMsgs] = useState<ChatMsg[]>([])
    const [dossierDocs, setDossierDocs] = useState<DossierDoc[]>([])
    const [loadingDocs, setLoadingDocs] = useState(false)
    const [chatInput, setChatInput] = useState('')
    const [chatSending, setChatSending] = useState(false)
    const [emailSending, setEmailSending] = useState(false)
    const [erreur, setErreur] = useState<string | null>(null)
    const chatBottomRef = useRef<HTMLDivElement>(null)

    const deletePhysicalFile = async (url: string, sourceTable: string) => {
        if (!url) return;
        try {
            let bucket = 'client-documents';
            if (sourceTable === 'dossier_documents') {
                bucket = 'dossier-documents';
            } else if (sourceTable === 'documents') {
                bucket = 'dossier-documents';
            }
            
            let path = '';
            if (url.includes(`/storage/v1/object/public/${bucket}/`)) {
                path = decodeURIComponent(url.split(`/storage/v1/object/public/${bucket}/`)[1].split('?')[0]);
            } else if (url.includes(`/storage/v1/object/sign/${bucket}/`)) {
                path = decodeURIComponent(url.split(`/storage/v1/object/sign/${bucket}/`)[1].split('?')[0]);
            } else {
                for (const b of ['client-documents', 'dossier-documents']) {
                    if (url.includes(`/${b}/`)) {
                        bucket = b;
                        path = decodeURIComponent(url.split(`/${b}/`)[1].split('?')[0]);
                        break;
                    }
                }
            }
            
            if (path) {
                await supabase.storage.from(bucket).remove([path]);
            }
        } catch (e) {
            console.error('Failed to delete physical file from storage:', e);
        }
    };

    const loadDossierDocs = async (trackingId: string, refId?: string) => {
        setLoadingDocs(true)
        const ids = [trackingId, refId].filter(Boolean) as string[]

        // Query all three document tables the system uses:
        // - dossier_documents: mobile app uploads (DossierScreen)
        // - client_documents: web dashboard uploads (/api/documents/upload)
        // - documents: legacy fallback table
        const [r1, r2, r3] = await Promise.all([
            supabase.from('dossier_documents').select('*').in('dossier_id', ids),
            supabase.from('client_documents').select('*').in('dossier_id', ids),
            supabase.from('documents').select('*').in('dossier_id', ids),
        ])
        
        // Tag their source table
        const docs1 = (r1.data || []).map(d => ({ ...d, sourceTable: 'dossier_documents' }))
        const docs2 = (r2.data || []).map(d => ({ ...d, sourceTable: 'client_documents' }))
        const docs3 = (r3.data || []).map(d => ({ ...d, sourceTable: 'documents' }))

        // Merge and deduplicate by id
        const all = [...docs1, ...docs2, ...docs3]
        const seen = new Set<string>()
        const unique = all.filter(d => {
            if (seen.has(d.id)) return false
            seen.add(d.id)
            return true
        })
        
        setDossierDocs(unique)
        setLoadingDocs(false)
    }

    const handleDeleteDossierDoc = async (doc: DossierDoc) => {
        if (!await confirmer('Supprimer définitivement ce document et son fichier physique ?')) return;

        if (doc.file_url) {
            await deletePhysicalFile(doc.file_url, doc.sourceTable);
        }

        const table = doc.sourceTable || 'dossier_documents';
        const { error } = await supabase.from(table).delete().eq('id', doc.id);
        
        if (error) {
            annoncer('Erreur lors de la suppression du document : ' + error.message);
        } else {
            setDossierDocs(prev => prev.filter(d => d.id !== doc.id));
        }
    };

    const handleDeleteDossier = async (dossier: Dossier) => {
        if (!await confirmer(`Supprimer définitivement le dossier ${dossier.num_dossier} ainsi que TOUS ses documents physiques associés ? Cette action est irréversible.`)) return;

        try {
            const ids = [dossier.id, dossier.dossier_ref_id].filter(Boolean) as string[];
            
            const [r1, r2, r3] = await Promise.all([
                supabase.from('dossier_documents').select('file_url').in('dossier_id', ids),
                supabase.from('client_documents').select('file_url').in('dossier_id', ids),
                supabase.from('documents').select('file_url').in('dossier_id', ids),
            ]);

            const allUrls = [
                ...(r1.data || []).map(d => ({ url: d.file_url, table: 'dossier_documents' })),
                ...(r2.data || []).map(d => ({ url: d.file_url, table: 'client_documents' })),
                ...(r3.data || []).map(d => ({ url: d.file_url, table: 'documents' })),
            ];

            for (const item of allUrls) {
                if (item.url) {
                    await deletePhysicalFile(item.url, item.table);
                }
            }

            const suppressions = await Promise.all([
                supabase.from('dossier_documents').delete().in('dossier_id', ids),
                supabase.from('client_documents').delete().in('dossier_id', ids),
                supabase.from('documents').delete().in('dossier_id', ids),
                supabase.from('dossier_tracking').delete().eq('id', dossier.id),
            ]);
            // Le dossier ne disparaît de l'écran que si la base a tout accepté.
            const echec = suppressions.find(r => r.error)?.error
            if (echec) throw new Error(`Suppression incomplète : ${echec.message}`)

            if (dossier.dossier_ref_id) {
                const { error: refErr } = await supabase.from('dossiers').delete().eq('id', dossier.dossier_ref_id);
                if (refErr) throw new Error(`Suppression incomplète : ${refErr.message}`)
            }

            setDossiers(prev => prev.filter(d => d.id !== dossier.id));
            setSelectedDossier(null);
        } catch (e) {
            annoncer(e instanceof Error ? e.message : 'Erreur lors de la suppression complète');
        }
    };

    const loadChat = async (threadId: string) => {
        const { data } = await supabase
            .from('chat_messages')
            .select('*')
            .eq('conversation_id', threadId)
            .order('created_at', { ascending: true })
        setChatMsgs((data || []) as ChatMsg[])
        setTimeout(() => chatBottomRef.current?.scrollIntoView({ behavior: 'smooth' }), 80)
    }

    const ajouterAuChat = (m: ChatMsg) => {
        setChatMsgs(prev => [...prev, m])
        setTimeout(() => chatBottomRef.current?.scrollIntoView({ behavior: 'smooth' }), 50)
    }
    // Un message envoyé juste avant de changer de dossier ne s'affiche pas dans le suivant.
    const fil = chatMsgs.filter(m => m.conversation_id === selectedDossier?.message_thread_id)

    const sendChatReply = async () => {
        if (!selectedDossier?.message_thread_id || !chatInput.trim() || chatSending) return
        setChatSending(true)
        const content = chatInput.trim()
        setChatInput('')
        const { data, error } = await supabase
            .from('chat_messages')
            .insert({ conversation_id: selectedDossier.message_thread_id, role: 'agent', content })
            .select('*')
            .single()
        if (data) {
            ajouterAuChat(data as ChatMsg)
        } else {
            // Message non enregistré : on rend le texte à l'agent au lieu de le perdre.
            setChatInput(content)
            annoncer(`Message non envoyé : ${error?.message || 'enregistrement impossible'}`)
        }
        setChatSending(false)
    }

    const sendEmailReply = async (message: string) => {
        if (!selectedDossier?.client_email || !message.trim()) return
        setEmailSending(true)
        try {
            const res = await fetch('/api/email/send', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    to: selectedDossier.client_email,
                    subject: `Réponse à votre dossier ${selectedDossier.num_dossier}`,
                    clientName: `${selectedDossier.client_prenom} ${selectedDossier.client_nom}`.trim() || 'Client',
                    context: 'dossierUpdate',
                    relatedId: selectedDossier.num_dossier,
                    dossierNumero: selectedDossier.num_dossier,
                    progression: selectedDossier.progression || 0,
                    message,
                    documentsManquants: selectedDossier.documents_manquants || [],
                    trackerUrl: `${window.location.origin}/suivi-dossier`,
                }),
            })
            if (!res.ok) {
                const data = await res.json().catch(() => ({}))
                annoncer(`Email non envoyé : ${data.error || `erreur ${res.status}`}`)
            }
        } catch (e) {
            annoncer(`Email non envoyé : ${e instanceof Error ? e.message : 'réseau indisponible'}`)
        }
        setEmailSending(false)
    }

    const addMissingDocument = async () => {
        if (!docRequest.trim() || !selectedDossier) return
        const newDocs = [...(selectedDossier.documents_manquants || []), docRequest.trim()]
        const avant = selectedDossier
        const saisie = docRequest
        
        setDossiers(prev => prev.map(d => d.id === selectedDossier.id ? { ...d, documents_manquants: newDocs } : d))
        setSelectedDossier({ ...selectedDossier, documents_manquants: newDocs })
        setDocRequest('')
        
        const { error } = await supabase.from('dossier_tracking').update({ documents_manquants: newDocs }).eq('id', selectedDossier.id)
        if (error) {
            // Écriture refusée : on revient à l'état réel et on n'envoie pas d'email au client.
            setDossiers(prev => prev.map(d => d.id === avant.id ? { ...d, documents_manquants: avant.documents_manquants } : d))
            setSelectedDossier(avant)
            setDocRequest(saisie)
            annoncer(`Document manquant non enregistré : ${error.message}`)
            return
        }

        // Envoi Email
        try {
            const res = await fetch('/api/email/send', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    to: selectedDossier.client_email,
                    subject: 'Action Requise : Document manquant pour votre dossier',
                    clientName: selectedDossier.client_prenom + ' ' + selectedDossier.client_nom,
                    context: 'dossierUpdate',
                    relatedId: selectedDossier.num_dossier,
                    dossierNumero: selectedDossier.num_dossier,
                    progression: selectedDossier.progression || 0,
                    message: "Afin de poursuivre le traitement de votre dossier, veuillez nous fournir de toute urgence les documents bloquants.",
                    documentsManquants: newDocs,
                    trackerUrl: `${window.location.origin}/suivi-dossier`
                })
            })
            if (!res.ok) annoncer('Document manquant enregistré, mais email au client NON envoyé.')
        } catch { annoncer('Document manquant enregistré, mais email au client NON envoyé (réseau).') }
    }
    
    const removeMissingDocument = async (docToRemove: string) => {
        if (!selectedDossier) return
        const newDocs = (selectedDossier.documents_manquants || []).filter(d => d !== docToRemove)
        const avant = selectedDossier
        
        setDossiers(prev => prev.map(d => d.id === selectedDossier.id ? { ...d, documents_manquants: newDocs } : d))
        setSelectedDossier({ ...selectedDossier, documents_manquants: newDocs })
        
        const { error } = await supabase.from('dossier_tracking').update({ documents_manquants: newDocs }).eq('id', selectedDossier.id)
        if (error) {
            setDossiers(prev => prev.map(d => d.id === avant.id ? { ...d, documents_manquants: avant.documents_manquants } : d))
            setSelectedDossier(avant)
            annoncer(`Retrait non enregistré : ${error.message}`)
        }
    }

    useEffect(() => {
        const fetchDossiers = async () => {
            const { data: { user } } = await supabase.auth.getUser()
            if (user) setCurrentUserId(user.id)

            const { data, error } = await supabase
                .from('dossier_tracking')
                .select('*')
                .order('created_at', { ascending: false })

            setErreur(error ? `Chargement impossible : ${error.message}` : null)
            // Anciennes valeurs (en_cours, soumis…) ramenées à leur colonne canonique
            setDossiers(((data || []) as Dossier[]).map(d => ({ ...d, statut: normaliserStatutDossier(d.statut) as DossierStatus })))
            setLoading(false)
        }
        fetchDossiers()

        // Realtime: auto-refresh when dossier_tracking changes
        const channel = supabase
            .channel('agent-dossiers-realtime')
            .on('postgres_changes', {
                event: '*',
                schema: 'public',
                table: 'dossier_tracking',
            }, () => { fetchDossiers() })
            .subscribe()

        return () => { supabase.removeChannel(channel) }
    }, [])

    const updateStatus = async (dossierId: string, newStatus: DossierStatus) => {
        const progression = DOSSIER_PROGRESSION[newStatus];
        const updated_at = new Date().toISOString();

        const dossierEntry = dossiers.find(x => x.id === dossierId);
        setDossiers(prev => prev.map(d => d.id === dossierId ? { ...d, statut: newStatus, progression, updated_at } : d))
        
        // Update dossier_tracking (agent table)
        const { error: trackErr } = await supabase
            .from('dossier_tracking')
            .update({ statut: newStatus, progression, updated_at })
            .eq('id', dossierId)
        if (trackErr) {
            // Statut refusé : retour à l'état réel, pas de synchro mobile ni d'email « dossier avancé ».
            if (dossierEntry) setDossiers(prev => prev.map(d => d.id === dossierId ? dossierEntry : d))
            annoncer(`Changement de statut non enregistré : ${trackErr.message}`)
            return
        }

        // ── Sync to dossiers table (mobile table) via dossier_ref_id ──
        const dossierRefId = dossierEntry?.dossier_ref_id;
        if (dossierRefId) {
            const mobileStatusMap = DOSSIER_VERS_MOBILE
            const { error: mobileErr } = await supabase
                .from('dossiers')
                .update({
                    status: mobileStatusMap[newStatus],
                    progress: progression,
                    updated_at,
                })
                .eq('id', dossierRefId)
            if (mobileErr) annoncer(`Statut enregistré, mais non synchronisé avec l'application mobile : ${mobileErr.message}`)
        }

        const d = dossiers.find(x => x.id === dossierId);
        if (d && d.client_email) {
            const libelle = (DOSSIER_STATUTS.find(x => x.value === newStatus)?.label || newStatus).toUpperCase()
            try {
                const res = await fetch('/api/email/send', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        to: d.client_email,
                        subject: 'Mise à jour de votre dossier : ' + libelle,
                        clientName: d.client_prenom + ' ' + d.client_nom,
                        context: 'dossierUpdate',
                        relatedId: d.num_dossier,
                        dossierNumero: d.num_dossier,
                        progression: progression,
                        message: newStatus === 'annule'
                            ? 'Votre dossier a été annulé. Contactez-nous pour toute question.'
                            : `Votre dossier a avancé d'une étape et est actuellement en phase de **${libelle}**.`,
                        documentsManquants: d.documents_manquants || [],
                        trackerUrl: `${window.location.origin}/suivi-dossier`
                    })
                })
                if (!res.ok) annoncer('Statut enregistré, mais email au client NON envoyé.')
            } catch {
                annoncer('Statut enregistré, mais email au client NON envoyé (réseau).')
            }
        }
    }

    const onDragEnd = (result: DropResult) => {
        const { destination, source, draggableId } = result

        if (!destination) return

        if (
            destination.droppableId === source.droppableId &&
            destination.index === source.index
        ) {
            return
        }

        const newStatus = destination.droppableId as DossierStatus
        updateStatus(draggableId, newStatus)
    }

    const filtered = dossiers.filter(d => {
        // Filtre « Mes dossiers » : uniquement ceux dont je suis responsable.
        if (onlyMine && d.agent_assigne !== currentUserId) return false
        // Filtre « Service Mobile » : uniquement les dossiers ouverts depuis l'app.
        if (mobileOnly && d.source !== 'mobile') return false
        const q = search.toLowerCase()
        return d.num_dossier?.toLowerCase().includes(q)
            || d.client_nom?.toLowerCase().includes(q)
            || d.client_email?.toLowerCase().includes(q)
    })

    const mineCount = dossiers.filter(d => d.agent_assigne === currentUserId).length
    const mobileCount = dossiers.filter(d => d.source === 'mobile').length

    const getDossiersByStatus = (status: DossierStatus) =>
        filtered.filter(d => d.statut === status)

    // Prendre en charge (ou lâcher) un dossier à son propre nom.
    const toggleMine = async (dossier: Dossier) => {
        const prendre = dossier.agent_assigne !== currentUserId
        const nouvel = prendre ? currentUserId : null
        setDossiers(prev => prev.map(d => d.id === dossier.id ? { ...d, agent_assigne: nouvel } : d))
        try {
            const { data: { session } } = await supabase.auth.getSession()
            const res = await fetch('/api/admin/dossiers/assign', {
                method: 'PATCH',
                headers: {
                    'Content-Type': 'application/json',
                    ...(session?.access_token ? { Authorization: `Bearer ${session.access_token}` } : {}),
                },
                body: JSON.stringify({ dossier_id: dossier.id, agent_id: nouvel }),
            })
            if (!res.ok) {
                // Rollback visuel si le serveur refuse — et on dit pourquoi.
                setDossiers(prev => prev.map(d => d.id === dossier.id ? { ...d, agent_assigne: dossier.agent_assigne } : d))
                const data = await res.json().catch(() => ({}))
                annoncer(`Prise en charge impossible : ${data.error || `erreur ${res.status}`}`)
            }
        } catch {
            setDossiers(prev => prev.map(d => d.id === dossier.id ? { ...d, agent_assigne: dossier.agent_assigne } : d))
            annoncer('Prise en charge impossible : réseau indisponible.')
        }
    }

    if (loading) {
        return (
            <div className="flex items-center justify-center h-96">
                <div className="w-8 h-8 border-2 border-panel-border-strong border-t-emerald-500 rounded-full animate-spin" />
            </div>
        )
    }

    return (
        <div className="space-y-6">
            {/* Header */}
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                <div>
                    <h1 className="text-[28px] leading-[34px] font-medium tracking-[-0.01em] text-panel-heading">Dossiers</h1>
                    <p className="text-panel-muted text-sm mt-1">{dossiers.length} {pluriel(dossiers.length, 'dossier', 'dossiers')}. Glissez une carte d’une colonne à l’autre pour changer son étape.</p>
                    {erreur && <p className="text-panel-retard text-sm font-semibold mt-1">{erreur}</p>}
                </div>

                <div className="flex items-center gap-3">
                    {/* Bascule « Mes dossiers » : ceux dont je suis responsable. */}
                    <button
                        type="button"
                        onClick={() => setOnlyMine(v => !v)}
                        className={`py-2.5 px-3.5 rounded-xl text-sm font-medium border transition-colors whitespace-nowrap ${onlyMine
                            ? 'bg-panel-action text-panel-on-action border-panel-accent'
                            : 'bg-panel-badge text-panel-muted border-panel-border hover:border-panel-border-strong'}`}
                        title="N'afficher que les dossiers dont je suis responsable"
                    >
                        Mes dossiers{mineCount > 0 ? ` (${mineCount})` : ''}
                    </button>
                    {/* Bascule « Service Mobile Dossier » : ouverts depuis l'app mobile. */}
                    <button
                        type="button"
                        onClick={() => setMobileOnly(v => !v)}
                        className={`py-2.5 px-3.5 rounded-xl text-sm font-medium border transition-colors whitespace-nowrap ${mobileOnly
                            ? 'bg-panel-action text-panel-on-action border-panel-accent'
                            : 'bg-panel-badge text-panel-muted border-panel-border hover:border-panel-border-strong'}`}
                        title="N'afficher que les dossiers ouverts depuis l'application mobile"
                    >
                        📱 Service Mobile{mobileCount > 0 ? ` (${mobileCount})` : ''}
                    </button>
                    <div className="relative">
                        <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-panel-muted" />
                        <input aria-label="Rechercher..."
                            type="text"
                            value={search}
                            onChange={(e) => setSearch(e.target.value)}
                            placeholder="Rechercher..."
                            title="Rechercher un dossier"
                            className="bg-panel-surface border border-panel-border rounded-xl py-2.5 pl-10 pr-4 text-panel-heading placeholder:text-panel-faint focus:outline-none focus:border-panel-accent text-sm w-full md:w-64"
                        />
                    </div>
                </div>
            </div>

            {/* Kanban Board */}
            <DragDropContext onDragEnd={onDragEnd}>
                <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4 items-start">
                    {columns.map((column) => {
                        const items = getDossiersByStatus(column.id)
                        const ColumnIcon = column.icon

                        return (
                            <Droppable droppableId={column.id} key={column.id}>
                                {(provided, snapshot) => (
                                    <div
                                        ref={provided.innerRef}
                                        {...provided.droppableProps}
                                        className={`rounded-xl border transition-colors duration-300 p-4 min-h-[500px] flex flex-col ${snapshot.isDraggingOver
                                            ? 'bg-panel-accent-soft border-panel-border-strong'
                                            : column.color
                                            }`}
                                    >
                                        {/* Column Header */}
                                        <div className="flex items-center justify-between mb-4 shrink-0">
                                            <div className="flex items-center gap-2">
                                                <ColumnIcon size={16} className="text-panel-muted" />
                                                <span className="text-sm font-medium text-panel-heading">{column.label}</span>
                                            </div>
                                            <span className="text-xs font-medium bg-panel-active px-2 py-1 rounded-full text-panel-text">
                                                {items.length}
                                            </span>
                                        </div>

                                        {/* Cards Container */}
                                        <div className="flex-1 space-y-3">
                                            {items.map((d, index) => (
                                                <Draggable key={d.id} draggableId={d.id} index={index}>
                                                    {(provided, snapshot) => (
                                                        <div
                                                            ref={provided.innerRef}
                                                            {...provided.draggableProps}
                                                            {...provided.dragHandleProps}
                                                            /* Carte déplaçable qui contient des boutons : pas de rôle « button » imbriqué (axe nested-interactive). */
                                                            role="group"
                                                            aria-roledescription="carte déplaçable"
                                                            aria-label={`Dossier ${d.num_dossier}`}
                                                            className={`bg-panel-surface border rounded-xl p-4 cursor-grab hover:border-panel-border-strong  transition-colors group ${snapshot.isDragging ? 'border-panel-accent shadow-2xl scale-105 z-50' : 'border-panel-border'
                                                                }`}
                                                            onClick={() => {
                                                                setSelectedDossier(d)
                                                                setNoteText(d.notes || '')
                                                                setChatMsgs([])
                                                                setChatInput('')
                                                                if (d.message_thread_id) loadChat(d.message_thread_id)
                                                                // Toujours charger les documents en cherchant par les 2 IDs possibles
                                                                loadDossierDocs(d.id, d.dossier_ref_id)
                                                            }}
                                                        >
                                                            <div className="flex items-start justify-between mb-2">
                                                                <span className="text-xs font-mono text-panel-heading font-medium">{d.num_dossier}</span>
                                                                <div className="flex items-center gap-2">
                                                                    {/* Prise en charge : à moi (plein) ou libre (contour). */}
                                                                    <button
                                                                        onClick={(e) => { e.stopPropagation(); toggleMine(d) }}
                                                                        title={d.agent_assigne === currentUserId ? 'Vous êtes responsable : cliquez pour lâcher' : d.agent_assigne ? 'Assigné à un autre agent : cliquez pour reprendre' : 'Prendre en charge'}
                                                                        className={`text-xs font-medium px-1.5 py-0.5 rounded-full border transition-colors ${d.agent_assigne === currentUserId
                                                                            ? 'bg-panel-action text-panel-on-action border-panel-accent'
                                                                            : d.agent_assigne
                                                                                ? 'bg-panel-badge text-panel-heading border-panel-border-strong'
                                                                                : 'bg-panel-badge text-panel-muted border-panel-border hover:border-panel-border-strong'}`}
                                                                    >
                                                                        {d.agent_assigne === currentUserId ? 'À moi' : d.agent_assigne ? 'Pris' : 'Libre'}
                                                                    </button>
                                                                    {(d.documents_manquants?.length ?? 0) > 0 && (
                                                                        <span title="Vérification requise : Documents manquants">
                                                                            <FileWarning size={14} className="text-panel-retard " />
                                                                        </span>
                                                                    )}
                                                                    {(() => {
                                                                        const lastUpdate = d.updated_at || d.created_at;
                                                                        const lastUpdateTime = lastUpdate && !isNaN(new Date(lastUpdate).getTime()) ? new Date(lastUpdate).getTime() : null;
                                                                        const isStagnant = lastUpdateTime !== null && (new Date().getTime() - lastUpdateTime > 3 * 24 * 60 * 60 * 1000);
                                                                        return isStagnant && d.statut !== 'termine' && d.statut !== 'annule' ? (
                                                                            <span title="Dossier stagnant : Aucune avancée depuis 3 jours">
                                                                                <AlertCircle size={14} className="text-panel-muted" />
                                                                            </span>
                                                                        ) : null;
                                                                    })()}
                                                                    <Eye size={14} className="text-panel-faint group-hover:text-panel-accent transition-colors" />
                                                                </div>
                                                            </div>
                                                            <p className="text-sm font-semibold text-panel-heading mb-1">{d.client_nom} {d.client_prenom}</p>
                                                            <p className="text-xs text-panel-muted">{d.service_type}</p>
                                                            
                                                            <div className="flex items-center justify-between mt-3">
                                                                <div className="flex items-center gap-1 text-xs text-panel-faint">
                                                                    <Calendar size={10} />
                                                                    {d.created_at && !isNaN(new Date(d.created_at).getTime())
                                                                        ? new Date(d.created_at).toLocaleDateString('fr-FR')
                                                                        : '-'}
                                                                </div>
                                                                <span className="text-xs font-mono text-panel-accent bg-panel-accent-soft border border-panel-border-strong px-1.5 py-0.5 rounded">
                                                                    {d.progression || 0}&#8239;%
                                                                </span>
                                                            </div>

                                                            {/* Quick Status Change */}
                                                            {column.id !== 'termine' && column.id !== 'annule' && (
                                                                <button
                                                                    onClick={(e) => {
                                                                        e.stopPropagation()
                                                                        // Étape suivante du parcours de référence
                                                                        const idx = DOSSIER_PARCOURS.indexOf(column.id)
                                                                        const suivant = DOSSIER_PARCOURS[idx + 1]
                                                                        if (suivant) updateStatus(d.id, suivant)
                                                                    }}
                                                                    className="mt-3 w-full flex items-center justify-center gap-1 text-xs font-medium text-panel-accent hover:text-panel-accent bg-panel-accent-soft hover:bg-panel-hover rounded-lg py-1.5 transition-colors sm:opacity-0 sm:group-hover:opacity-100"
                                                                >
                                                                    Avancer <ArrowRight size={10} />
                                                                </button>
                                                            )}
                                                        </div>
                                                    )}
                                                </Draggable>
                                            ))}
                                            {provided.placeholder}
                                            {items.length === 0 && !snapshot.isDraggingOver && (
                                                <div className="text-center py-8 text-panel-faint text-xs border border-dashed border-panel-border rounded-xl">
                                                    Déposez un dossier ici
                                                </div>
                                            )}
                                        </div>
                                    </div>
                                )}
                            </Droppable>
                        )
                    })}
                </div>
            </DragDropContext>

            {/* Dossier Detail Modal */}
            <AnimatePresence>
                {selectedDossier && (
                    <motion.div
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                        className="fixed inset-0 z-[200] bg-[var(--panel-overlay)]  flex items-center justify-center p-4"
                        onClick={() => setSelectedDossier(null)}
                    >
                        <motion.div
                            initial={{ scale: 0.95, y: 20 }}
                            animate={{ scale: 1, y: 0 }}
                            exit={{ scale: 0.95, y: 20 }}
                            className="bg-panel-surface border border-panel-border-strong rounded-xl p-6 w-full max-w-lg max-h-[80vh] overflow-y-auto"
                            onClick={(e) => e.stopPropagation()}
                        >
                            <div className="flex items-start justify-between mb-6">
                                <div>
                                    <p className="text-xs font-mono text-panel-heading font-medium mb-1">{selectedDossier.num_dossier}</p>
                                    <h2 className="text-xl font-medium text-panel-heading">
                                        {selectedDossier.client_nom} {selectedDossier.client_prenom}
                                    </h2>
                                </div>
                                <div className="flex items-center gap-1">
                                    <button
                                        onClick={() => handleDeleteDossier(selectedDossier)}
                                        title="Supprimer le dossier"
                                        className="p-2 rounded-lg hover:bg-panel-hover text-panel-retard transition-colors"
                                    >
                                        <Trash2 size={18} />
                                    </button>
                                    <button
                                        onClick={() => setSelectedDossier(null)}
                                        title="Fermer"
                                        className="p-2 rounded-lg hover:bg-panel-hover text-panel-muted"
                                    >
                                        <X size={18} />
                                    </button>
                                </div>
                            </div>

                            {/* Info Grid */}
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-6">
                                <div className="flex items-center gap-2 text-sm text-panel-muted">
                                    <Mail size={14} className="text-panel-accent" />
                                    <span className="truncate">{selectedDossier.client_email}</span>
                                </div>
                                <div className="flex items-center gap-2 text-sm text-panel-muted">
                                    <Phone size={14} className="text-panel-accent" />
                                    <span>{selectedDossier.client_phone || 'N/A'}</span>
                                </div>
                                <div className="flex items-center gap-2 text-sm text-panel-muted">
                                    <FileText size={14} className="text-panel-accent" />
                                    <span>{selectedDossier.service_type}</span>
                                </div>
                                <div className="flex items-center gap-2 text-sm text-panel-muted">
                                    <Calendar size={14} className="text-panel-accent" />
                                    <span>
                                        {selectedDossier.created_at && !isNaN(new Date(selectedDossier.created_at).getTime())
                                            ? new Date(selectedDossier.created_at).toLocaleDateString('fr-FR')
                                            : '-'}
                                    </span>
                                </div>
                            </div>

                            {/* Status */}
                            <div className="mb-6">
                                <p className="text-xs font-medium text-panel-muted   mb-2">Statut</p>
                                <div className="flex gap-2 flex-wrap">
                                    {columns.map((col) => (
                                        <button
                                            key={col.id}
                                            onClick={() => {
                                                updateStatus(selectedDossier.id, col.id)
                                                setSelectedDossier({ ...selectedDossier, statut: col.id })
                                            }}
                                            className={`text-xs font-medium px-3 py-1.5 rounded-full border transition-colors ${selectedDossier.statut === col.id
                                                ? 'bg-panel-accent-soft text-panel-accent border-panel-border-strong'
                                                : 'bg-panel-badge text-panel-muted border-panel-border hover:text-panel-heading'
                                                }`}
                                        >
                                            {col.label}
                                        </button>
                                    ))}
                                </div>
                            </div>

                            {/* Documents Fournis */}
                            <div className="mb-6">
                                <p className="text-xs font-medium text-panel-muted   mb-2 flex items-center gap-2">
                                    <FileText size={12} /> Documents fournis par le client
                                </p>
                                <div className="space-y-2">
                                    {loadingDocs ? (
                                        <div className="flex items-center gap-2 text-sm text-panel-muted py-2">
                                            <Loader2 size={14} className="animate-spin" /> Chargement des documents...
                                        </div>
                                    ) : dossierDocs.length > 0 ? (
                                        dossierDocs.map(doc => (
                                            <div key={doc.id} className="flex items-center justify-between bg-panel-badge border border-panel-border rounded-lg px-3 py-2 text-sm">
                                                <div className="flex items-center gap-2 overflow-hidden">
                                                    <FileText size={14} className="text-panel-accent shrink-0" />
                                                    <span className="text-panel-text truncate">{doc.file_name || doc.filename}</span>
                                                </div>
                                                <div className="flex items-center gap-1.5 shrink-0">
                                                    {doc.file_url && (
                                                        <button
                                                            type="button"
                                                            // Lien signé frais à chaque clic : l'URL enregistrée par le mobile expire après 1 h.
                                                            onClick={() => ouvrirPiece(doc.file_url || '')}
                                                            className="p-1.5 bg-panel-accent-soft text-panel-accent hover:bg-panel-hover hover:text-panel-accent rounded transition-colors"
                                                            title="Télécharger/Voir"
                                                        >
                                                            <Download size={14} />
                                                        </button>
                                                    )}
                                                    <button
                                                        onClick={() => handleDeleteDossierDoc(doc)}
                                                        className="p-1.5 bg-panel-badge text-panel-retard hover:bg-panel-hover rounded transition-colors"
                                                        title="Supprimer"
                                                    >
                                                        <Trash2 size={14} />
                                                    </button>
                                                </div>
                                            </div>
                                        ))
                                    ) : (
                                        <p className="text-xs text-panel-muted bg-panel-badge px-3 py-2 rounded-lg border border-panel-border">
                                            Aucun document fourni pour le moment.
                                        </p>
                                    )}
                                </div>
                            </div>

                            {/* Documents Manquants */}
                            <div className="mb-6">
                                <p className="text-xs font-medium text-panel-muted   mb-2 flex items-center gap-2">
                                    <FileWarning size={12} className={selectedDossier.documents_manquants?.length ? 'text-panel-retard' : ''} />
                                    Vérifications & Documents Requis
                                </p>
                                <div className="space-y-2 mb-3">
                                    {(selectedDossier.documents_manquants || []).map((doc, idx) => (
                                        <div key={idx} className="flex items-center justify-between bg-panel-badge border border-panel-border rounded-lg px-3 py-2 text-sm">
                                            <span className="text-panel-retard font-medium">{doc}</span>
                                            <button 
                                                onClick={() => removeMissingDocument(doc)} 
                                                title="Marquer comme reçu"
                                                className="text-panel-retard hover:text-panel-accent hover:bg-panel-hover p-1 rounded transition-colors"
                                            >
                                                <CheckCircle2 size={16} />
                                            </button>
                                        </div>
                                    ))}
                                    {(!selectedDossier.documents_manquants || selectedDossier.documents_manquants.length === 0) && (
                                        <p className="text-xs text-panel-accent bg-panel-accent-soft px-3 py-2 rounded-lg border border-panel-border-strong">
                                            Tous les documents sont en ordre.
                                        </p>
                                    )}
                                </div>
                                <div className="flex gap-2">
                                    <input aria-label="Réclamer un document au client (Ex: Scan Passeport)"
                                        type="text"
                                        value={docRequest}
                                        onChange={(e) => setDocRequest(e.target.value)}
                                        onKeyDown={(e) => e.key === 'Enter' && addMissingDocument()}
                                        placeholder="Réclamer un document au client (Ex: Scan Passeport)"
                                        className="flex-1 bg-panel-badge border border-panel-border rounded-lg px-3 py-2 text-panel-heading placeholder:text-panel-faint focus:outline-none focus:border-panel-border text-sm"
                                    />
                                    <button
                                        onClick={addMissingDocument}
                                        title="Notifier le client"
                                        className="bg-panel-badge text-panel-retard hover:bg-panel-hover hover:text-panel-retard px-3 py-2 rounded-lg transition-colors flex items-center gap-2 text-xs font-medium"
                                    >
                                        <Send size={14} /> Relancer
                                    </button>
                                </div>
                            </div>

                            {/* ── Messagerie client ── */}
                            <div className="rounded-2xl border border-panel-border overflow-hidden">
                                <div className="flex items-center gap-2 px-4 py-3 bg-panel-badge border-b border-panel-border">
                                    <MessageSquare size={13} className="text-panel-muted" />
                                    <span className="text-xs font-medium   text-panel-muted">Messagerie client</span>
                                </div>

                                {selectedDossier?.message_thread_id ? (
                                    <>
                                        {/* Messages */}
                                        <div className="max-h-48 overflow-y-auto p-3 space-y-2 bg-panel-surface">
                                            {selectedDossier.client_message && fil.length === 0 && (
                                                <div className="flex gap-2 justify-start">
                                                    <div className="w-6 h-6 rounded-full bg-panel-badge flex items-center justify-center shrink-0 mt-0.5">
                                                        <User size={10} className="text-panel-muted" />
                                                    </div>
                                                    <div className="bg-panel-surface border border-panel-border rounded-xl rounded-bl-sm px-3 py-2 max-w-[80%]">
                                                        <p className="text-xs text-panel-text whitespace-pre-wrap">{selectedDossier.client_message}</p>
                                                    </div>
                                                </div>
                                            )}
                                            {fil.map(m => (
                                                <div key={m.id} className={`flex gap-2 ${m.role === 'agent' ? 'justify-end' : 'justify-start'}`}>
                                                    {m.role === 'client' && (
                                                        <div className="w-6 h-6 rounded-full bg-panel-badge flex items-center justify-center shrink-0 mt-0.5">
                                                            <User size={10} className="text-panel-muted" />
                                                        </div>
                                                    )}
                                                    <div className={`rounded-xl px-3 py-2 max-w-[80%] text-xs ${m.role === 'agent'
                                                        ? 'bg-panel-accent-soft border border-panel-border-strong rounded-tr-sm'
                                                        : 'bg-panel-badge border border-panel-border rounded-bl-sm'
                                                    } text-panel-text`}>
                                                        {estVocal(m) ? <LecteurVocal message={m} /> : <p className="whitespace-pre-wrap">{m.content}</p>}
                                                        <p className="text-xs text-panel-faint mt-1">
                                                            {m.created_at && !isNaN(new Date(m.created_at).getTime())
                                                                ? new Date(m.created_at).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })
                                                                : '-'}
                                                        </p>
                                                    </div>
                                                    {m.role === 'agent' && (
                                                        <div className="w-6 h-6 rounded-full bg-panel-accent-soft flex items-center justify-center shrink-0 mt-0.5">
                                                            <User size={10} className="text-panel-accent" />
                                                        </div>
                                                    )}
                                                </div>
                                            ))}
                                            {fil.length === 0 && !selectedDossier.client_message && (
                                                <p className="text-center text-xs text-panel-faint py-3">Aucun message échangé</p>
                                            )}
                                            <div ref={chatBottomRef} />
                                        </div>
                                        {/* Zone saisie */}
                                        <div className="p-3 border-t border-panel-border flex flex-wrap gap-2 bg-panel-surface">
                                          <Enregistreur key={selectedDossier.message_thread_id} conversation={selectedDossier.message_thread_id} role="agent" onEnvoye={ajouterAuChat} classeMicro="self-end">
                                          {(micro) => <>
                                            <textarea aria-label="Répondre au client · Entrée pour envoyer"
                                                value={chatInput}
                                                onChange={e => setChatInput(e.target.value)}
                                                onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); sendChatReply() } }}
                                                placeholder="Répondre au client · Entrée pour envoyer"
                                                rows={2}
                                                className="flex-1 bg-panel-surface border border-panel-border rounded-xl px-3 py-2 text-panel-heading placeholder:text-panel-faint text-xs focus:outline-none focus:border-panel-border resize-none"
                                            />
                                            {!chatInput.trim() && !chatSending && micro}
                                            <div className="flex flex-col gap-1.5 shrink-0 self-end">
                                                <button type="button" onClick={sendChatReply} disabled={chatSending || !chatInput.trim()}
                                                    title="Envoyer le message instantané"
                                                    className="w-9 h-9 rounded-xl bg-panel-badge border border-panel-border text-panel-muted hover:bg-panel-hover flex items-center justify-center disabled:opacity-40 transition-colors">
                                                    {chatSending ? <Loader2 size={13} className="animate-spin" /> : <Send size={13} />}
                                                </button>
                                                <button type="button" onClick={() => sendEmailReply(chatInput)} disabled={emailSending || !chatInput.trim()}
                                                    title="Envoyer aussi par email"
                                                    className="w-9 h-9 rounded-xl bg-panel-badge border border-panel-border-strong text-panel-muted hover:bg-panel-hover flex items-center justify-center disabled:opacity-40 transition-colors">
                                                    {emailSending ? <Loader2 size={13} className="animate-spin" /> : <Mail size={13} />}
                                                </button>
                                            </div>
                                          </>}
                                          </Enregistreur>
                                        </div>
                                    </>
                                ) : (
                                    <div className="p-4 space-y-2">
                                        <p className="text-xs text-panel-muted">Pas de fil de messagerie : envoyez un email :</p>
                                        <div className="flex gap-2">
                                            <textarea aria-label="Message à envoyer par email..."
                                                value={chatInput}
                                                onChange={e => setChatInput(e.target.value)}
                                                placeholder="Message à envoyer par email..."
                                                rows={2}
                                                className="flex-1 bg-panel-surface border border-panel-border rounded-xl px-3 py-2 text-panel-heading placeholder:text-panel-faint text-xs focus:outline-none focus:border-panel-accent resize-none"
                                            />
                                            <button type="button" onClick={() => sendEmailReply(chatInput)} disabled={emailSending || !chatInput.trim()}
                                                className="w-9 h-9 rounded-xl bg-panel-badge border border-panel-border-strong text-panel-muted hover:bg-panel-hover flex items-center justify-center disabled:opacity-40 transition-colors self-end">
                                                {emailSending ? <Loader2 size={13} className="animate-spin" /> : <Mail size={13} />}
                                            </button>
                                        </div>
                                    </div>
                                )}
                            </div>

                            {/* Notes Internes */}
                            <div>
                                <p className="text-xs font-medium text-panel-muted   mb-2 flex items-center gap-2">
                                    <StickyNote size={12} /> Notes Internes
                                </p>
                                <textarea aria-label="Ajouter une note interne sur ce dossier..."
                                    value={noteText}
                                    onChange={(e) => setNoteText(e.target.value)}
                                    placeholder="Ajouter une note interne sur ce dossier..."
                                    title="Notes internes"
                                    className="w-full bg-panel-surface border border-panel-border rounded-xl p-3 text-panel-heading placeholder:text-panel-faint focus:outline-none focus:border-panel-accent text-sm resize-none h-24"
                                />
                                <button
                                    onClick={async () => {
                                        const { error } = await supabase
                                            .from('dossier_tracking')
                                            .update({ notes: noteText })
                                            .eq('id', selectedDossier.id)
                                        if (error) { annoncer(`Note non enregistrée : ${error.message}`); return }
                                        setDossiers(prev => prev.map(d => d.id === selectedDossier.id ? { ...d, notes: noteText } : d))
                                    }}
                                    className="mt-2 text-xs font-medium text-panel-accent bg-panel-accent-soft hover:bg-panel-hover px-4 py-2 rounded-lg transition-colors"
                                >
                                    Sauvegarder la note
                                </button>
                            </div>
                        </motion.div>
                    </motion.div>
                )}
            </AnimatePresence>
        </div>
    )
}
