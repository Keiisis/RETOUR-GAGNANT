'use client'

import { useTranslation, T } from '@/lib/translation';
import { useList, useUpdate } from '@refinedev/core'
import { useState, useEffect, useRef, useCallback } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { MagnifyingGlass as Search, FileText, Clock, CheckCircle as CheckCircle2, Lightning as Zap, CaretDown as ChevronDown, CaretUp as ChevronUp, FloppyDisk as Save, Plus, X, Download, ArrowClockwise as RefreshCw, ChatText as MessageSquare, PaperPlaneTilt as Send, User, Envelope as Mail, CircleNotch as Loader2, Trash as Trash2 } from '@phosphor-icons/react';
import { exportToExcel } from '@/lib/exportExcel'
import { pluriel } from '@/lib/utils'
import { Pastille, Vues } from '@/components/panel/ui'
import { supabase } from '@/lib/supabase'
import { DOSSIER_STATUTS, DOSSIER_VERS_MOBILE, DOSSIER_PROGRESSION, DOSSIER_STATUTS_ACTIFS, statutDossier, normaliserStatutDossier } from '@/lib/constants/statuts'
import { ouvrirPiece } from '@/lib/lien-piece'
import { annoncer, confirmer } from '@/components/panel/Retours'
import { Enregistreur, LecteurVocal, type MessageVocal } from '@/components/messages/Vocal'
import { estVocal } from '@/lib/messages-vocaux'

// Statuts : référence unique lib/constants/statuts. Avant, liste locale : les
// valeurs historiques (`en_cours` écrit par la synchro boutique…) n'avaient ni
// libellé ni couleur et le sélecteur affichait un statut faux.
const libelleStatut = (v: unknown) => statutDossier(v as string).label

const stepStatuses = [
    { value: 'pending', label: 'En attente', color: '#6b7280' },
    { value: 'in_progress', label: 'En cours', color: '#FCD116' },
    { value: 'completed', label: 'Terminé', color: '#008751' },
]

const formatDate = (val: string | null | undefined) => {
    if (!val) return '-'
    const d = new Date(val)
    return isNaN(d.getTime()) ? '-' : d.toLocaleDateString('fr-FR')
}

export default function AdminDossiersPage() {
    const { t } = useTranslation();
    const listResult = useList({
        resource: 'dossier_tracking',
        sorters: [{ field: 'created_at', order: 'desc' }],
    })
    const { mutate: update } = useUpdate()

    const data = listResult?.result?.data || []
    const isLoading = listResult?.query?.isLoading ?? true
    const refetch = () => listResult?.query?.refetch()

    const [searchQuery, setSearchQuery] = useState('')
    // Onglet « Service Mobile Dossier » : filtre les dossiers ouverts depuis l'app mobile.
    const [sourceFilter, setSourceFilter] = useState<'all' | 'mobile'>('all')
    const [vueStatut, setVueStatut] = useState<'tous' | 'en_cours' | 'termines' | 'annules'>('tous')
    const [expandedId, setExpandedId] = useState<string | null>(null)
    const [showCreateModal, setShowCreateModal] = useState(false)
    // Agents assignables (chargés une fois)
    const [agents, setAgents] = useState<Array<{ id: string; nom: string }>>([])
    const [syncing, setSyncing] = useState(false)
    const [syncResult, setSyncResult] = useState<string | null>(null)

    // Chat par dossier
    const [chatMessages, setChatMessages] = useState<Record<string, MessageVocal[]>>({})
    const [chatInput, setChatInput] = useState<Record<string, string>>({})
    const [chatSending, setChatSending] = useState<Record<string, boolean>>({})
    const [emailSending, setEmailSending] = useState<Record<string, boolean>>({})
    const chatBottomRefs = useRef<Record<string, HTMLDivElement | null>>({})

    // Charge la liste des agents pour le sélecteur d'assignation.
    useEffect(() => {
        (async () => {
            try {
                const { data: { session } } = await supabase.auth.getSession()
                const res = await fetch('/api/admin/dossiers/assign', {
                    headers: session?.access_token ? { Authorization: `Bearer ${session.access_token}` } : {},
                })
                if (res.ok) { const j = await res.json(); setAgents(j.agents || []) }
            } catch { /* silencieux */ }
        })()
    }, [])

    // Assigne (ou retire) l'agent responsable d'un dossier.
    const assignerDossier = async (dossierId: string, agentId: string) => {
        try {
            const { data: { session } } = await supabase.auth.getSession()
            const res = await fetch('/api/admin/dossiers/assign', {
                method: 'PATCH',
                headers: {
                    'Content-Type': 'application/json',
                    ...(session?.access_token ? { Authorization: `Bearer ${session.access_token}` } : {}),
                },
                body: JSON.stringify({ dossier_id: dossierId, agent_id: agentId || null }),
            })
            if (!res.ok) { const j = await res.json().catch(() => ({})); annoncer(j.error || 'Assignation impossible'); return }
            refetch()
        } catch {
            annoncer('Erreur réseau.')
        }
    }

    const loadChat = async (threadId: string) => {
        if (!threadId || chatMessages[threadId]) return
        const { data } = await supabase
            .from('chat_messages')
            .select('*')
            .eq('conversation_id', threadId)
            .order('created_at', { ascending: true })
        setChatMessages(prev => ({ ...prev, [threadId]: (data || []) as MessageVocal[] }))
    }

    const ajouterAuChat = (m: MessageVocal) => {
        setChatMessages(prev => ({ ...prev, [m.conversation_id]: [...(prev[m.conversation_id] || []), m] }))
        setTimeout(() => chatBottomRefs.current[m.conversation_id]?.scrollIntoView({ behavior: 'smooth' }), 60)
    }

    const sendChatReply = async (dossier: Record<string, unknown>) => {
        const threadId = dossier.message_thread_id as string
        if (!threadId) return
        const content = (chatInput[threadId] || '').trim()
        if (!content) return
        setChatSending(prev => ({ ...prev, [threadId]: true }))
        setChatInput(prev => ({ ...prev, [threadId]: '' }))
        const { data, error } = await supabase
            .from('chat_messages')
            .insert({ conversation_id: threadId, role: 'agent', content })
            .select('*')
            .single()
        if (data) {
            ajouterAuChat(data as MessageVocal)
        } else {
            // Message non enregistré : on rend le texte à l'agent au lieu de le perdre.
            setChatInput(prev => ({ ...prev, [threadId]: content }))
            annoncer(`Message non envoyé : ${error?.message || 'enregistrement impossible'}`)
        }
        setChatSending(prev => ({ ...prev, [threadId]: false }))
    }

    const sendEmailReply = async (dossier: Record<string, unknown>, message: string) => {
        const threadId = dossier.message_thread_id as string
        if (!message.trim() || !(dossier.client_email as string)) return
        setEmailSending(prev => ({ ...prev, [threadId || dossier.id as string]: true }))
        try {
            const res = await fetch('/api/email/send', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    to: dossier.client_email,
                    subject: `Réponse à votre dossier ${dossier.num_dossier}`,
                    clientName: `${dossier.client_prenom || ''} ${dossier.client_nom || ''}`.trim() || 'Client',
                    context: 'dossierUpdate',
                    relatedId: dossier.num_dossier,
                    dossierNumero: dossier.num_dossier,
                    progression: dossier.progression || 0,
                    message,
                    documentsManquants: (dossier.documents_manquants as string[]) || [],
                    trackerUrl: `${typeof window !== 'undefined' ? window.location.origin : ''}/suivi-dossier`,
                }),
            })
            // Avant : réponse ignorée, aucun retour ni en succès ni en échec.
            const j = await res.json().catch(() => ({}))
            if (!res.ok) throw new Error(j.error || `HTTP ${res.status}`)
            // Dossier sans fil : la saisie vit sous la clé dossier.id, vidée une fois l'email parti.
            if (!threadId) setChatInput(prev => ({ ...prev, [dossier.id as string]: '' }))
            annoncer(`Email envoyé à ${dossier.client_email as string}.`)
        } catch (e) {
            annoncer(`Email non envoyé : ${e instanceof Error ? e.message : 'erreur réseau'}`)
        }
        setEmailSending(prev => ({ ...prev, [threadId || dossier.id as string]: false }))
    }

    const handleSyncDossiers = async () => {
        setSyncing(true)
        setSyncResult(null)
        try {
            const res = await fetch('/api/admin/dossiers/sync', { method: 'POST' })
            const data = await res.json().catch(() => ({}))
            if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`)
            setSyncResult(data.total === undefined ? ` ${data.message || 'Rien à synchroniser'}` : ` ${data.synced} ${pluriel(data.synced, 'dossier synchronisé', 'dossiers synchronisés')} sur ${data.total}`)
            refetch()
        } catch (e) {
            setSyncResult(`Erreur de synchronisation : ${e instanceof Error ? e.message : 'inconnue'}`)
        } finally {
            setSyncing(false)
            setTimeout(() => setSyncResult(null), 5000)
        }
    }

    // Documents
    const [dossierDocs, setDossierDocs] = useState<any[]>([])
    const [loadingDocs, setLoadingDocs] = useState(false)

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

    const loadDossierDocs = async (dossierTrackingId: string, dossierRefId?: string) => {
        setLoadingDocs(true)
        setDossierDocs([])
        
        const ids = [dossierTrackingId, dossierRefId].filter(Boolean) as string[]
        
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

    const handleDeleteDossierDoc = async (doc: any) => {
        if (!await confirmer('Supprimer définitivement ce document et son fichier physique ?')) return;

        if (doc.file_url) {
            await deletePhysicalFile(doc.file_url, doc.sourceTable);
        }

        const table = doc.sourceTable || 'dossier_documents';
        const { data: supprimes, error } = await supabase.from(table).delete().eq('id', doc.id).select('id');

        if (error || !supprimes?.length) {
            annoncer('Erreur lors de la suppression du document : ' + (error?.message || 'aucune ligne supprimée (droits insuffisants ?)'));
        } else {
            setDossierDocs(prev => prev.filter(d => d.id !== doc.id));
        }
    };

    const handleDeleteDossier = async (dossier: any) => {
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

            // Avant : résultats ignorés ; un refus RLS/clé étrangère laissait le dossier
            // en place (ou à moitié supprimé) sans aucun message.
            const suppressions = await Promise.all([
                supabase.from('dossier_documents').delete().in('dossier_id', ids),
                supabase.from('client_documents').delete().in('dossier_id', ids),
                supabase.from('documents').delete().in('dossier_id', ids),
            ]);
            const echecsDocs = suppressions
                .map((r, i) => r.error ? `${['dossier_documents', 'client_documents', 'documents'][i]} : ${r.error.message}` : null)
                .filter(Boolean)

            const suivi = await supabase.from('dossier_tracking').delete().eq('id', dossier.id).select('id');
            const echecs = [...echecsDocs]
            if (suivi.error || !suivi.data?.length) {
                echecs.push(`dossier_tracking : ${suivi.error?.message || 'aucune ligne supprimée (droits insuffisants ?)'}`)
            } else if (dossier.dossier_ref_id) {
                const ref = await supabase.from('dossiers').delete().eq('id', dossier.dossier_ref_id);
                if (ref.error) echecs.push(`dossiers : ${ref.error.message}`)
            }

            refetch();
            if (echecs.length) {
                annoncer(`Suppression incomplète du dossier ${dossier.num_dossier} :\n${echecs.join('\n')}`)
                return
            }
            setExpandedId(null);
        } catch (e) {
            annoncer(e instanceof Error ? e.message : 'Erreur lors de la suppression complète');
        }
    };

    // Create form state
    const [newDossier, setNewDossier] = useState({
        num_dossier: '',
        client_nom: '',
        client_prenom: '',
        client_email: '',
        client_whatsapp: '',
        service_type: 'general',
    })

    const handleExpandDossier = useCallback((dossierId: string, threadId: string | undefined, refId: string | undefined) => {
        setExpandedId(prev => prev === dossierId ? null : dossierId)
        if (dossierId !== expandedId) {
            if (threadId) loadChat(threadId)
            loadDossierDocs(dossierId, refId)
        }
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [expandedId])

    // Synchroniser automatiquement au chargement de la page
    useEffect(() => {
        fetch('/api/admin/dossiers/sync', { method: 'POST' })
            .then(r => r.json())
            .then(d => { if (d.synced > 0) refetch() })
            .catch(() => {})
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [])

    const dossiers = data || []
    const mobileCount = dossiers.filter((d: Record<string, unknown>) => d.source === 'mobile').length
    const filtered = dossiers.filter((d: Record<string, unknown>) => {
        const matchSearch =
            (d.num_dossier as string)?.toLowerCase().includes(searchQuery.toLowerCase()) ||
            (d.client_nom as string)?.toLowerCase().includes(searchQuery.toLowerCase()) ||
            (d.client_prenom as string)?.toLowerCase().includes(searchQuery.toLowerCase())
        const matchSource = sourceFilter === 'all' || d.source === 'mobile'
        const s = normaliserStatutDossier(d.statut as string)
        const matchStatut = vueStatut === 'tous'
            || (vueStatut === 'en_cours' && (DOSSIER_STATUTS_ACTIFS as string[]).includes(s))
            || (vueStatut === 'termines' && s === 'termine')
            || (vueStatut === 'annules' && s === 'annule')
        return matchSearch && matchSource && matchStatut
    })
    const compteStatut = (v: 'en_cours' | 'termines' | 'annules') => dossiers.filter((d: Record<string, unknown>) => {
        const s = normaliserStatutDossier(d.statut as string)
        return v === 'en_cours' ? (DOSSIER_STATUTS_ACTIFS as string[]).includes(s) : v === 'termines' ? s === 'termine' : s === 'annule'
    }).length

    // ── Status mapping: dossier_tracking statuts → mobile dossiers statuses ──
    const trackingToMobileStatus: Record<string, string> = DOSSIER_VERS_MOBILE

    // Sync helper: propagate changes from dossier_tracking → dossiers (mobile table)
    const syncToMobileDossiers = async (dossierId: string, mobileStatus: string, progression: number) => {
        // Find the dossier_ref_id for this tracking entry
        const dossier = dossiers.find((d: Record<string, unknown>) => d.id === dossierId)
        const refId = dossier?.dossier_ref_id as string | undefined
        if (!refId) return

        const { error } = await supabase
            .from('dossiers')
            .update({
                status: mobileStatus,
                progress: progression,
                updated_at: new Date().toISOString(),
            })
            .eq('id', refId)
        // Sinon l'app mobile du client restait sur l'ancien statut sans que l'admin le sache.
        if (error) annoncer(`Suivi enregistré, mais l'app mobile n'a pas été mise à jour : ${error.message}`)
    }

    // Aucun notificationProvider Refine n'est branché : sans onError, un échec
    // de useUpdate était totalement muet (le sélecteur revenait en arrière).
    const alerteEchec = (quoi: string) => (err: unknown) =>
        annoncer(`${quoi} : ${err instanceof Error ? err.message : (err as { message?: string })?.message || 'erreur'}`)

    const updateStep = (dossierId: string, etapes: Record<string, unknown>[], stepIndex: number, newStatus: string) => {
        const updated = [...etapes]
        updated[stepIndex] = {
            ...updated[stepIndex],
            status: newStatus,
            date: newStatus !== 'pending' ? new Date().toISOString().split('T')[0] : null,
        }
        const completedCount = updated.filter((s) => s.status === 'completed').length
        const progression = Math.round((completedCount / updated.length) * 100)

        update({
            resource: 'dossier_tracking',
            id: dossierId,
            values: { etapes: updated, progression },
        }, {
            onSuccess: () => {
                refetch()
                // Sync progression to mobile dossiers table
                const dossier = dossiers.find((d: Record<string, unknown>) => d.id === dossierId)
                const currentStatut = normaliserStatutDossier(dossier?.statut as string) || 'reception'
                const mobileStatus = trackingToMobileStatus[currentStatut] || 'soumis'
                syncToMobileDossiers(dossierId, mobileStatus, progression)
            },
            onError: alerteEchec('Étape non enregistrée'),
        })
    }

    const updateStatut = (dossierId: string, newStatut: string) => {
        // Calculate progression from statut
        const statutProgressionMap: Record<string, number> = DOSSIER_PROGRESSION
        const progression = statutProgressionMap[newStatut] ?? 10

        update({
            resource: 'dossier_tracking',
            id: dossierId,
            values: { statut: newStatut, progression },
        }, {
            onSuccess: () => {
                refetch()
                // Sync to mobile dossiers table
                const mobileStatus = trackingToMobileStatus[newStatut] || 'soumis'
                syncToMobileDossiers(dossierId, mobileStatus, progression)
            },
            onError: alerteEchec('Statut non enregistré'),
        })
    }

    const createDossier = async () => {
        if (!newDossier.num_dossier || !newDossier.client_nom || !newDossier.client_email) return

        try {
            // Client de la page (session admin) : un client anonyme sans session
            // est refusé depuis le verrou RLS de dossier_tracking (26/09/2026).
            const { error } = await supabase.from('dossier_tracking').insert({
                ...newDossier,
                num_dossier: newDossier.num_dossier.toUpperCase(),
                client_email: newDossier.client_email.toLowerCase(),
            })
            // Modale conservée si la création a échoué (sinon la saisie est perdue).
            if (error) { annoncer(`Création du dossier impossible : ${error.message}`); return }

            setShowCreateModal(false)
            setNewDossier({ num_dossier: '', client_nom: '', client_prenom: '', client_email: '', client_whatsapp: '', service_type: 'general' })
            refetch()
        } catch (err) {
            console.error('Erreur création dossier:', err)
        }
    }

    const handleExportExcel = async () => {
        const columns = [
            { header: 'N° dossier', key: 'num_dossier', width: 20 },
            { header: 'Passager / Client', key: 'client_nom', width: 30 },
            { header: 'Email', key: 'client_email', width: 30 },
            { header: 'WhatsApp', key: 'client_whatsapp', width: 20 },
            { header: 'Type de service', key: 'service_type', width: 25 },
            { header: 'Statut', key: 'statut', width: 20, type: 'status' as const },
            { header: 'Progression (%)', key: 'progression', width: 20, type: 'percent' as const },
            { header: 'Créé le', key: 'created_at', width: 20, type: 'date' as const }
        ];

        const exportData = filtered.map((d: Record<string, unknown>) => ({
            num_dossier: d.num_dossier,
            client_nom: `${d.client_prenom || ''} ${d.client_nom || ''}`.trim(),
            client_email: d.client_email,
            client_whatsapp: d.client_whatsapp || 'Non renseigné',
            service_type: d.service_type,
            statut: libelleStatut(d.statut),
            progression: d.progression,
            created_at: new Date(d.created_at as string)
        }));

        await exportToExcel({
            filename: `RG_Export_Dossiers_${new Date().toISOString().split('T')[0]}`,
            sheetName: 'Suivi dossiers',
            title: 'RAPPORT DE SUIVI DES DOSSIERS : RETOUR GAGNANT',
            subtitle: `Synthèse générée le ${new Date().toLocaleDateString('fr-FR')} - Confidentiel`,
            columns,
            data: exportData
        });
    }

    return (
        <div className="space-y-8">
            {/* Header */}
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                <div>
                    <h1 className="text-[28px] leading-[34px] font-medium tracking-[-0.01em] text-panel-heading"><T>Dossiers</T></h1>
                    <p className="text-panel-muted text-sm mt-1"><T>Suivi des dossiers clients, de la réception à la remise</T></p>
                </div>
                <div className="flex items-center gap-3 flex-wrap">
                    {syncResult && (
                        <span className="text-xs font-medium text-panel-accent bg-panel-accent-soft border border-panel-border-strong px-3 py-2 rounded-xl">
                            {syncResult}
                        </span>
                    )}
                    <button
                        onClick={handleSyncDossiers}
                        disabled={syncing}
                        className="inline-flex h-9 items-center gap-2 px-3 rounded-lg text-panel-muted font-medium text-sm hover:bg-panel-hover hover:text-panel-heading transition-colors disabled:opacity-50"
                        title="Synchroniser automatiquement la progression des dossiers boutique depuis les statuts de paiement"
                    >
                        <RefreshCw size={15} className={syncing ? 'animate-spin' : ''} />
                        Mettre à jour depuis les paiements
                    </button>
                    <button
                        onClick={handleExportExcel}
                        className="inline-flex h-9 items-center gap-2 px-4 rounded-lg bg-panel-surface border border-panel-border-strong text-panel-heading font-medium text-sm hover:bg-panel-hover transition-colors"
                        title="Télécharger le rapport Excel pour la comptabilité"
                    >
                        <Download size={16} />
                        Exporter
                    </button>
                    <button
                        onClick={() => setShowCreateModal(true)}
                        className="inline-flex h-9 items-center gap-2 px-4 rounded-lg bg-panel-action text-panel-on-action font-medium text-sm hover:bg-panel-action-hover transition-colors"
                    >
                        <Plus size={16} />
                        Nouveau dossier
                    </button>
                </div>
            </div>

            {/* Recherche */}
            <div className="relative max-w-md">
                <Search size={16} className="absolute left-4 top-1/2 -translate-y-1/2 text-panel-muted" />
                <input
                    type="text"
                    value={searchQuery}
                    onChange={e => setSearchQuery(e.target.value)}
                    placeholder={t("Rechercher un dossier...")}
                    aria-label={t("Rechercher un dossier")}
                    className="w-full h-9 pl-12 pr-4 bg-panel-surface border border-panel-border-strong rounded-lg text-sm text-panel-heading placeholder:text-panel-faint focus:outline-none focus:border-panel-accent"
                />
            </div>

            {/* Vues avec compteurs (les tuiles qui répétaient ces filtres sont fusionnées ici) */}
            <div className="flex flex-wrap items-center gap-2">
                <Vues libelle={t('Étape')} valeur={vueStatut} onChange={setVueStatut} vues={[
                    { valeur: 'tous', libelle: t('Tous'), nombre: dossiers.length },
                    { valeur: 'en_cours', libelle: t('En cours'), nombre: compteStatut('en_cours') },
                    { valeur: 'termines', libelle: t('Terminés'), nombre: compteStatut('termines') },
                    { valeur: 'annules', libelle: t('Annulés'), nombre: compteStatut('annules') },
                ]} />
                <Vues libelle={t('Origine')} valeur={sourceFilter} onChange={setSourceFilter} vues={[
                    { valeur: 'all', libelle: t('Toutes origines'), nombre: dossiers.length },
                    { valeur: 'mobile', libelle: t('Ouverts depuis l’app'), nombre: mobileCount },
                ]} />
            </div>

            {/* Dossiers List */}
            {isLoading ? (
                <div className="text-center py-16">
                    <div className="w-8 h-8 border-2 border-panel-accent border-t-transparent rounded-full animate-spin mx-auto" />
                </div>
            ) : (
                <div className="space-y-3">
                    {filtered.map((dossier: Record<string, unknown>) => {
                        const isExpanded = expandedId === dossier.id
                        const etapes = (dossier.etapes as Record<string, unknown>[]) || []
                        return (
                            <motion.div
                                key={dossier.id as string}
                                layout
                                className="bg-panel-badge border border-panel-border rounded-2xl overflow-hidden hover:border-panel-border transition-colors"
                            >
                                {/* Row */}
                                <button
                                    onClick={() => handleExpandDossier(dossier.id as string, dossier.message_thread_id as string | undefined, dossier.dossier_ref_id as string | undefined)}
                                    className="w-full flex items-center justify-between p-5 text-left"
                                    title={`Voir les détails du dossier ${dossier.num_dossier}`}
                                >
                                    <div className="flex min-w-0 items-center gap-4">
                                        <div className="min-w-0">
                                            <p className="font-medium text-sm text-panel-heading">{dossier.client_prenom as string} {dossier.client_nom as string}</p>
                                            <p className="text-panel-faint text-[13px]"><span className="font-mono text-panel-muted">{dossier.num_dossier as string}</span> · {dossier.service_type as string}</p>
                                        </div>
                                    </div>
                                    <div className="flex items-center gap-4">
                                        <Pastille etat={statutDossier(dossier.statut as string).etat}>{libelleStatut(dossier.statut)}</Pastille>
                                        <span className="font-mono text-sm text-panel-muted">{dossier.progression as number}&#8239;%</span>
                                        {isExpanded ? <ChevronUp size={16} className="text-panel-muted" /> : <ChevronDown size={16} className="text-panel-muted" />}
                                    </div>
                                </button>

                                {/* Expanded Content */}
                                <AnimatePresence>
                                    {isExpanded && (
                                        <motion.div
                                            initial={{ height: 0, opacity: 0 }}
                                            animate={{ height: 'auto', opacity: 1 }}
                                            exit={{ height: 0, opacity: 0 }}
                                            className="border-t border-panel-border"
                                        >
                                            <div className="p-6 space-y-6">
                                                {/* Client Info */}
                                                <div className="grid grid-cols-2 sm:grid-cols-5 gap-4 text-sm">
                                                    <div>
                                                        <p className="text-panel-muted text-xs   font-medium mb-1"><T>Email</T></p>
                                                        <p className="text-panel-text">{dossier.client_email as string}</p>
                                                    </div>
                                                    <div>
                                                        <p className="text-panel-muted text-xs   font-medium mb-1"><T>WhatsApp</T></p>
                                                        <p className="text-panel-text">{(dossier.client_whatsapp as string) || '-'}</p>
                                                    </div>
                                                    <div>
                                                        <p className="text-panel-muted text-xs   font-medium mb-1"><T>Créé le</T></p>
                                                        <p className="text-panel-text">{formatDate(dossier.created_at as string)}</p>
                                                    </div>
                                                    <div>
                                                        <p className="text-panel-muted text-xs   font-medium mb-1"><T>Statut global</T></p>
                                                        <select
                                                            value={normaliserStatutDossier(dossier.statut as string)}
                                                            onChange={e => updateStatut(dossier.id as string, e.target.value)}
                                                            title={t("Changer le statut du dossier")}
                                                            className="bg-panel-badge border border-panel-border rounded-lg px-3 py-1.5 text-panel-heading text-sm focus:outline-none focus:border-panel-accent"
                                                        >
                                                            {DOSSIER_STATUTS.map(({ value: val, label: lab }) => (
                                                                 <option key={val} value={val} className="bg-panel-surface">{lab}</option>
                                                            ))}
                                                        </select>
                                                    </div>
                                                    <div>
                                                        <p className="text-panel-muted text-xs   font-medium mb-1"><T>Agent responsable</T></p>
                                                        <select
                                                            value={(dossier.agent_assigne as string) || ''}
                                                            onChange={e => assignerDossier(dossier.id as string, e.target.value)}
                                                            title={t("Assigner ce dossier à un agent")}
                                                            className="bg-panel-badge border border-panel-border rounded-lg px-3 py-1.5 text-panel-heading text-sm focus:outline-none focus:border-panel-accent w-full"
                                                        >
                                                            <option value="" className="bg-panel-surface">-Non assigné-</option>
                                                            {agents.map(a => (
                                                                <option key={a.id} value={a.id} className="bg-panel-surface">{a.nom}</option>
                                                            ))}
                                                        </select>
                                                    </div>
                                                    <div className="flex flex-col justify-end">
                                                        <p className="text-panel-muted text-xs   font-medium mb-1"><T>Actions</T></p>
                                                        <button
                                                            onClick={() => handleDeleteDossier(dossier)}
                                                            className="flex items-center gap-2 bg-panel-surface hover:bg-panel-hover text-panel-retard font-medium text-xs px-4 py-2.5 rounded-xl transition-colors w-fit border border-panel-border"
                                                        >
                                                            <Trash2 size={12} />
                                                            Supprimer
                                                        </button>
                                                    </div>
                                                </div>

                                                {/* Documents fournis */}
                                                <div className="p-4 rounded-xl border border-panel-border bg-panel-surface">
                                                    <div className="flex items-center gap-2 mb-3">
                                                        <FileText size={14} className="text-panel-accent" />
                                                        <p className="text-xs font-medium   text-panel-accent"><T>Documents fournis par le client</T></p>
                                                    </div>
                                                    <div className="space-y-2">
                                                        {loadingDocs ? (
                                                            <div className="flex items-center gap-2 text-sm text-panel-muted py-2">
                                                                <Loader2 size={14} className="animate-spin" /> <T>Chargement des documents...</T>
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
                                                                                onClick={() => ouvrirPiece(doc.file_url)}
                                                                                className="p-1.5 bg-panel-accent-soft text-panel-accent hover:bg-panel-hover rounded transition-colors"
                                                                                title={t("Télécharger/Voir")}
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
                                                                <T>Aucun document fourni pour le moment.</T>
                                                            </p>
                                                        )}
                                                    </div>
                                                </div>

                                                {/* Message client */}
                                                {Boolean(dossier.client_message || dossier.notes_internes) && (
                                                    <div className="p-4 rounded-xl border border-panel-border-strong bg-panel-surface">
                                                        <div className="flex items-center gap-2 mb-2">
                                                            <MessageSquare size={14} className="text-panel-accent" />
                                                            <p className="text-xs font-medium   text-panel-accent">Message du client</p>
                                                        </div>
                                                        <p className="text-sm text-panel-text whitespace-pre-wrap leading-relaxed">
                                                            {(dossier.client_message as string) ||
                                                                // Fallback : extraire depuis notes_internes pour les anciens dossiers
                                                                ((dossier.notes_internes as string) || '')
                                                                    .split('\n')
                                                                    .find(line => line.startsWith('Message client:') || line.startsWith('Description:'))
                                                                    ?.replace(/^(Message client:|Description:)\s*/, '')
                                                                || (dossier.notes_internes as string)
                                                            }
                                                        </p>
                                                    </div>
                                                )}

                                                {/* ── Chat / Répondre au client ──────────────── */}
                                                {(() => {
                                                    const threadId = dossier.message_thread_id as string | undefined
                                                    const msgs = threadId ? (chatMessages[threadId] || []) : []
                                                    const input = threadId ? (chatInput[threadId] || '') : ''
                                                    const sending = threadId ? (chatSending[threadId] || false) : false
                                                    const emailing = emailSending[(threadId || dossier.id as string) || ''] || false
                                                    return (
                                                        <div className="rounded-2xl border border-panel-border overflow-hidden">
                                                            {/* Header */}
                                                            <div className="flex items-center justify-between px-4 py-3 bg-panel-badge border-b border-panel-border">
                                                                <div className="flex items-center gap-2">
                                                                    <MessageSquare size={14} className="text-panel-muted" />
                                                                    <span className="text-xs font-medium   text-panel-muted">Messagerie client</span>
                                                                    {!threadId && <span className="text-xs text-panel-faint ml-2">(dossier sans fil : créé avant la mise à jour)</span>}
                                                                </div>
                                                                {/* Bouton envoyer par email séparé */}
                                                                {threadId && input.trim() && (
                                                                    <button type="button"
                                                                        onClick={() => sendEmailReply(dossier, input)}
                                                                        disabled={emailing}
                                                                        className="flex items-center gap-1.5 text-xs font-medium text-panel-muted bg-panel-badge border border-panel-border-strong px-2.5 py-1.5 rounded-lg hover:bg-panel-hover transition-colors disabled:opacity-50"
                                                                    >
                                                                        {emailing ? <Loader2 size={10} className="animate-spin" /> : <Mail size={10} />}
                                                                        Envoyer aussi par email
                                                                    </button>
                                                                )}
                                                            </div>

                                                            {/* Zone messages */}
                                                            {threadId ? (
                                                                <>
                                                                    <div className="max-h-52 overflow-y-auto p-3 space-y-2 bg-panel-surface">
                                                                        {/* Message initial */}
                                                                        {Boolean(dossier.client_message) && msgs.length === 0 && (
                                                                            <div className="flex justify-start gap-2">
                                                                                <div className="w-6 h-6 rounded-full bg-panel-badge flex items-center justify-center shrink-0 mt-0.5">
                                                                                    <User size={11} className="text-panel-muted" />
                                                                                </div>
                                                                                <div className="bg-panel-surface border border-panel-border rounded-xl rounded-bl-sm px-3 py-2 max-w-[80%]">
                                                                                    <p className="text-xs text-panel-text whitespace-pre-wrap">{dossier.client_message as string}</p>
                                                                                </div>
                                                                            </div>
                                                                        )}
                                                                        {msgs.map(m => (
                                                                            <div key={m.id} className={`flex gap-2 ${m.role === 'agent' ? 'justify-end' : 'justify-start'}`}>
                                                                                {m.role === 'client' && (
                                                                                    <div className="w-6 h-6 rounded-full bg-panel-badge flex items-center justify-center shrink-0 mt-0.5">
                                                                                        <User size={11} className="text-panel-muted" />
                                                                                    </div>
                                                                                )}
                                                                                <div className={`rounded-xl px-3 py-2 max-w-[80%] text-xs ${m.role === 'agent'
                                                                                    ? 'bg-panel-accent-soft border border-panel-border-strong text-panel-text rounded-tr-sm'
                                                                                    : 'bg-panel-badge border border-panel-border text-panel-text rounded-bl-sm'
                                                                                }`}>
                                                                                    {estVocal(m) ? <LecteurVocal message={m} /> : <p className="whitespace-pre-wrap">{m.content}</p>}
                                                                                    <p className="text-xs text-panel-faint mt-1">{new Date(m.created_at).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}</p>
                                                                                </div>
                                                                                {m.role === 'agent' && (
                                                                                    <div className="w-6 h-6 rounded-full bg-panel-accent-soft flex items-center justify-center shrink-0 mt-0.5">
                                                                                        <User size={11} className="text-panel-accent" />
                                                                                    </div>
                                                                                )}
                                                                            </div>
                                                                        ))}
                                                                        {msgs.length === 0 && !dossier.client_message && (
                                                                            <p className="text-center text-xs text-panel-faint py-4">Aucun message échangé</p>
                                                                        )}
                                                                        <div ref={el => { chatBottomRefs.current[threadId] = el }} />
                                                                    </div>
                                                                    {/* Zone de saisie */}
                                                                    <div className="p-3 border-t border-panel-border bg-panel-surface flex flex-wrap gap-2">
                                                                      <Enregistreur key={threadId} conversation={threadId} role="agent" onEnvoye={ajouterAuChat} classeMicro="self-end">
                                                                      {(micro) => <>
                                                                        <textarea aria-label="Répondre au client (instantané) · Entrée pour envoyer"
                                                                            value={input}
                                                                            onChange={e => setChatInput(prev => ({ ...prev, [threadId]: e.target.value }))}
                                                                            onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); sendChatReply(dossier) } }}
                                                                            placeholder="Répondre au client (instantané) · Entrée pour envoyer"
                                                                            rows={2}
                                                                            className="flex-1 bg-panel-surface border border-panel-border rounded-xl px-3 py-2 text-panel-heading placeholder:text-panel-faint text-xs focus:outline-none focus:border-panel-border resize-none"
                                                                        />
                                                                        {!input.trim() && !sending && micro}
                                                                        <button type="button"
                                                                            onClick={() => sendChatReply(dossier)}
                                                                            disabled={sending || !input.trim()}
                                                                            className="flex items-center justify-center w-10 h-10 rounded-xl bg-panel-badge border border-panel-border text-panel-muted hover:bg-panel-hover transition-colors disabled:opacity-40 shrink-0 self-end"
                                                                        >
                                                                            {sending ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} />}
                                                                        </button>
                                                                      </>}
                                                                      </Enregistreur>
                                                                    </div>
                                                                </>
                                                            ) : (
                                                                /* Pas de thread : proposer email direct */
                                                                <div className="p-4 space-y-3">
                                                                    <p className="text-xs text-panel-muted">Ce dossier n&apos;a pas de fil de messagerie. Envoyez un email directement :</p>
                                                                    <div className="flex gap-2">
                                                                        <textarea aria-label="Message à envoyer par email..."
                                                                            value={chatInput[dossier.id as string] || ''}
                                                                            onChange={e => setChatInput(prev => ({ ...prev, [dossier.id as string]: e.target.value }))}
                                                                            placeholder="Message à envoyer par email..."
                                                                            rows={2}
                                                                            className="flex-1 bg-panel-surface border border-panel-border rounded-xl px-3 py-2 text-panel-heading placeholder:text-panel-faint text-xs focus:outline-none focus:border-panel-accent resize-none"
                                                                        />
                                                                        <button type="button"
                                                                            onClick={() => sendEmailReply(dossier, chatInput[dossier.id as string] || '')}
                                                                            disabled={emailing || !(chatInput[dossier.id as string] || '').trim()}
                                                                            className="flex items-center justify-center w-10 h-10 rounded-xl bg-panel-badge border border-panel-border-strong text-panel-muted hover:bg-panel-hover transition-colors disabled:opacity-40 shrink-0 self-end"
                                                                        >
                                                                            {emailing ? <Loader2 size={14} className="animate-spin" /> : <Mail size={14} />}
                                                                        </button>
                                                                    </div>
                                                                </div>
                                                            )}
                                                        </div>
                                                    )
                                                })()}

                                                {/* Steps Management */}
                                                <div>
                                                    <h4 className="text-sm font-medium   text-panel-muted mb-4"><T>Étapes du dossier</T></h4>
                                                    <div className="space-y-3">
                                                        {etapes.map((step, idx) => {
                                                            const stepConfig = stepStatuses.find(s => s.value === step.status) || stepStatuses[2]
                                                            return (
                                                                <div key={idx} className="flex items-center gap-4 p-3 rounded-xl bg-panel-surface border border-panel-border">
                                                                    <div className="w-8 h-8 rounded-full flex items-center justify-center" style={{ backgroundColor: `${stepConfig.color}20`, border: `2px solid ${stepConfig.color}` }}>
                                                                        {step.status === 'completed' ? <CheckCircle2 size={14} style={{ color: stepConfig.color }} /> :
                                                                            step.status === 'in_progress' ? <Zap size={14} style={{ color: stepConfig.color }} /> :
                                                                                <Clock size={14} style={{ color: stepConfig.color }} />}
                                                                    </div>
                                                                    <span className="flex-1 text-sm font-medium">{step.label as string}</span>
                                                                    <select
                                                                        value={step.status as string}
                                                                        onChange={e => updateStep(dossier.id as string, etapes, idx, e.target.value)}
                                                                        title={`Changer le statut de l'étape: ${step.label}`}
                                                                        className="bg-panel-badge border border-panel-border rounded-lg px-3 py-1.5 text-panel-heading text-xs focus:outline-none focus:border-panel-accent"
                                                                    >
                                                                        {stepStatuses.map(s => (
                                                                            <option key={s.value} value={s.value} className="bg-panel-surface">{s.label}</option>
                                                                        ))}
                                                                    </select>
                                                                </div>
                                                            )
                                                        })}
                                                    </div>
                                                </div>
                                            </div>
                                        </motion.div>
                                    )}
                                </AnimatePresence>
                            </motion.div>
                        )
                    })}

                    {filtered.length === 0 && (
                        <div className="text-center py-16 text-panel-muted">
                            <FileText size={40} className="mx-auto mb-4 opacity-30" />
                            <p className="font-medium"><T>Aucun dossier trouvé</T></p>
                        </div>
                    )}
                </div>
            )}

            {/* Create Modal */}
            <AnimatePresence>
                {showCreateModal && (
                    <motion.div
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                        className="fixed inset-0 bg-[var(--panel-overlay)]  z-50 flex items-center justify-center p-4"
                        onClick={() => setShowCreateModal(false)}
                    >
                        <motion.div
                            initial={{ scale: 0.9, y: 20 }}
                            animate={{ scale: 1, y: 0 }}
                            exit={{ scale: 0.9, y: 20 }}
                            onClick={e => e.stopPropagation()}
                            className="bg-panel-surface border border-panel-border rounded-xl p-8 w-full max-w-lg shadow-2xl"
                        >
                            <div className="flex items-center justify-between mb-6">
                                <h3 className="text-xl font-medium font-heading"><T>Nouveau dossier</T></h3>
                                <button onClick={() => setShowCreateModal(false)} title={t("Fermer")} className="w-8 h-8 rounded-full bg-panel-badge flex items-center justify-center hover:bg-panel-hover">
                                    <X size={16} />
                                </button>
                            </div>

                            <div className="space-y-4">
                                <div>
                                    <label className="text-xs font-medium   text-panel-muted mb-1 block"><T>N° dossier</T></label>
                                    <input aria-label="N° Dossier"
                                        type="text"
                                        value={newDossier.num_dossier}
                                        onChange={e => setNewDossier({ ...newDossier, num_dossier: e.target.value })}
                                        placeholder={t("RG-2026-XXXXX")}
                                        className="w-full px-4 py-3 bg-panel-surface border border-panel-border rounded-xl text-panel-heading placeholder:text-panel-muted focus:outline-none focus:border-panel-accent font-mono"
                                    />
                                </div>
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                    <div>
                                        <label className="text-xs font-medium   text-panel-muted mb-1 block"><T>Nom</T></label>
                                        <input aria-label="Nom"
                                            type="text"
                                            value={newDossier.client_nom}
                                            onChange={e => setNewDossier({ ...newDossier, client_nom: e.target.value })}
                                            placeholder={t("Nom")}
                                            className="w-full px-4 py-3 bg-panel-surface border border-panel-border rounded-xl text-panel-heading placeholder:text-panel-muted focus:outline-none focus:border-panel-accent"
                                        />
                                    </div>
                                    <div>
                                        <label className="text-xs font-medium   text-panel-muted mb-1 block"><T>Prénom</T></label>
                                        <input aria-label="Prénom"
                                            type="text"
                                            value={newDossier.client_prenom}
                                            onChange={e => setNewDossier({ ...newDossier, client_prenom: e.target.value })}
                                            placeholder={t("Prénom")}
                                            className="w-full px-4 py-3 bg-panel-surface border border-panel-border rounded-xl text-panel-heading placeholder:text-panel-muted focus:outline-none focus:border-panel-accent"
                                        />
                                    </div>
                                </div>
                                <div>
                                    <label className="text-xs font-medium   text-panel-muted mb-1 block"><T>Email</T></label>
                                    <input aria-label="Email"
                                        type="email"
                                        value={newDossier.client_email}
                                        onChange={e => setNewDossier({ ...newDossier, client_email: e.target.value })}
                                        placeholder={t("client@email.com")}
                                        className="w-full px-4 py-3 bg-panel-surface border border-panel-border rounded-xl text-panel-heading placeholder:text-panel-muted focus:outline-none focus:border-panel-accent"
                                    />
                                </div>
                                <div>
                                    <label className="text-xs font-medium   text-panel-muted mb-1 block"><T>WhatsApp</T></label>
                                    <input aria-label="WhatsApp"
                                        type="tel"
                                        value={newDossier.client_whatsapp}
                                        onChange={e => setNewDossier({ ...newDossier, client_whatsapp: e.target.value })}
                                        placeholder={t("+229 XX XX XX XX")}
                                        className="w-full px-4 py-3 bg-panel-surface border border-panel-border rounded-xl text-panel-heading placeholder:text-panel-muted focus:outline-none focus:border-panel-accent"
                                    />
                                </div>
                                <div>
                                    <label className="text-xs font-medium   text-panel-muted mb-1 block"><T>Service</T></label>
                                    <input aria-label="Service"
                                        type="text"
                                        value={newDossier.service_type}
                                        onChange={e => setNewDossier({ ...newDossier, service_type: e.target.value })}
                                        placeholder={t("Ex: Passeport & documents")}
                                        className="w-full px-4 py-3 bg-panel-surface border border-panel-border rounded-xl text-panel-heading placeholder:text-panel-muted focus:outline-none focus:border-panel-accent"
                                    />
                                </div>
                            </div>

                            <button
                                onClick={createDossier}
                                className="w-full mt-6 py-4 rounded-xl bg-panel-action text-panel-on-action font-medium   text-sm hover:bg-panel-action-hover transition-colors flex items-center justify-center gap-2"
                            >
                                <Save size={16} />
                                Créer le dossier
                            </button>
                        </motion.div>
                    </motion.div>
                )}
            </AnimatePresence>
        </div>
    )
}
