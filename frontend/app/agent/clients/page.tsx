'use client'

import { useState, useEffect } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { supabase } from '@/lib/supabase'
import { Users, MagnifyingGlass as Search, Envelope as Mail, Phone, PencilLine as Edit3, Trash as Trash2, X, FloppyDisk as Save, CircleNotch as Loader2, Calendar, FileText, CaretRight as ChevronRight, Star, Globe, ChatText as MessageSquare, FolderOpen, MagicWand as Wand2, Translate as Languages, PaperPlaneTilt as Send, Flame, Wallet, Briefcase, Pulse as Activity } from '@phosphor-icons/react';
import { toXOF } from '@/lib/currency-convert'
import {
    DOSSIER_STATUTS, DOSSIER_PROGRESSION, NATIONALITE_STATUTS, NATIONALITE_STATUTS_EDITABLES,
    NATIONALITE_DECISIONS, normaliserStatutDossier, type DossierStatut, type NationaliteStatut,
} from '@/lib/constants/statuts'
import { annoncer } from '@/components/panel/Retours'
import { pluriel } from '@/lib/utils'

type ClientSource = 'dossier' | 'message' | 'eligibilite' | 'nationalite'

interface Client {
    id: string
    nom: string
    prenom: string
    email: string
    telephone: string
    notes: string
    status: string
    service: string
    created_at: string
    source: ClientSource
    score?: number
    // Agrégats d'activité (calculés après fetch)
    totalDossiers?: number
    totalPaid?: number
    totalFactures?: number
    appointmentsCount?: number
    lastActivity?: string
    activityScore?: number
    isActiveMember?: boolean
}

interface ClientDetailData {
    dossiers: Array<{ id: string; service: string; statut: string; created_at: string }>
    factures: Array<{ id: string; numero: string; type: string; total: number; currency?: string | null; status: string; created_at: string }>
    paiements: Array<{ id: string; montant: number; methode: string; created_at: string; description?: string }>
    appointments: Array<{ id: string; date: string; type: string; status: string }>
    totalPaid: number
    totalInvoiced: number
}

const sourceConfig: Record<ClientSource, { color: string; label: string; icon: typeof FolderOpen }> = {
    dossier: { color: 'bg-panel-badge text-panel-muted border-panel-border', label: 'Dossier', icon: FolderOpen },
    message: { color: 'bg-panel-badge text-panel-muted border-panel-border', label: 'Contact', icon: MessageSquare },
    eligibilite: { color: 'bg-panel-badge text-panel-muted border-panel-border-strong', label: 'Test d’éligibilité', icon: Star },
    nationalite: { color: 'bg-panel-accent-soft text-panel-accent border-panel-border-strong', label: 'Nationalité', icon: Globe },
}

// Statuts : référence unique. L'ancienne liste proposait pour la nationalité
// `en_examen`, `approuvé`, `rejeté` (accents) : valeurs inconnues de l'admin
// et du suivi client, que la fiche écrivait pourtant en base.
const statusConfig: Record<string, { color: string; label: string }> = {
    ...Object.fromEntries(DOSSIER_STATUTS.map(d => [d.value, { color: d.badge, label: d.label }])),
    ...Object.fromEntries(NATIONALITE_STATUTS.map(d => [d.value, { color: d.badge, label: d.label }])),
    prospect: { color: 'bg-panel-badge text-panel-muted', label: 'Prospect' },
    eligible: { color: 'bg-panel-accent-soft text-panel-accent', label: 'Éligible' },
    non_eligible: { color: 'bg-panel-badge text-panel-retard', label: 'Non éligible' },
}

export default function AgentClientsPage() {
    const [clients, setClients] = useState<Client[]>([])
    const [loading, setLoading] = useState(true)
    const [erreur, setErreur] = useState<string | null>(null)
    const [search, setSearch] = useState('')
    const [filterSource, setFilterSource] = useState<ClientSource | 'all'>('all')
    const [selectedClient, setSelectedClient] = useState<Client | null>(null)
    const [editMode, setEditMode] = useState(false)
    const [saving, setSaving] = useState(false)
    const [sortMode, setSortMode] = useState<'activity' | 'recent' | 'alpha'>('activity')
    const [detailData, setDetailData] = useState<ClientDetailData | null>(null)
    const [detailLoading, setDetailLoading] = useState(false)

    // Email Modal states
    const [emailModalOpen, setEmailModalOpen] = useState(false)
    const [emailSubject, setEmailSubject] = useState('')
    const [emailMessage, setEmailMessage] = useState('')
    const [emailSending, setEmailSending] = useState(false)
    const [emailEnhancing, setEmailEnhancing] = useState(false)
    const [emailTranslating, setEmailTranslating] = useState(false)

    const [editNom, setEditNom] = useState('')
    const [editPrenom, setEditPrenom] = useState('')
    const [editEmail, setEditEmail] = useState('')
    const [editTelephone, setEditTelephone] = useState('')
    const [editNotes, setEditNotes] = useState('')
    const [editStatus, setEditStatus] = useState('')

    const fetchClients = async () => {
        const [dossierRes, messageRes, eligRes, natRes] = await Promise.all([
            supabase.from('dossier_tracking').select('*').order('created_at', { ascending: false }),
            supabase.from('messages').select('*').order('created_at', { ascending: false }),
            supabase.from('eligibility_results').select('*').order('created_at', { ascending: false }),
            supabase.from('nationality_applications').select('*').order('submitted_at', { ascending: false }),
        ])

        // Une source en échec vidait silencieusement une partie de la liste.
        const echec = [dossierRes, messageRes, eligRes, natRes].find(r => r.error)
        setErreur(echec?.error ? `Liste incomplète : ${echec.error.message}` : null)

        const seenEmails = new Set<string>()

        // 1. Dossier tracking
        const dossierClients: Client[] = (dossierRes.data || [])
            .filter((d: Record<string, unknown>) => {
                const email = (d.email as string) || ''
                if (!email || seenEmails.has(email)) return false
                seenEmails.add(email)
                return true
            })
            .map((d: Record<string, unknown>) => ({
                id: d.id as string,
                nom: (d.nom as string) || '',
                prenom: (d.prenom as string) || (d.client_prenom as string) || '',
                email: (d.email as string) || '',
                telephone: (d.telephone as string) || (d.client_phone as string) || '',
                notes: (d.notes as string) || '',
                status: (d.statut as string) || 'reception',
                service: (d.service as string) || 'Non spécifié',
                created_at: (d.created_at as string) || '',
                source: 'dossier' as ClientSource,
            }))

        // 2. Messages / contacts
        const messageClients: Client[] = (messageRes.data || [])
            .filter((m: Record<string, unknown>) => {
                const email = (m.email as string) || ''
                if (!email || seenEmails.has(email)) return false
                seenEmails.add(email)
                return true
            })
            .map((m: Record<string, unknown>) => ({
                id: m.id as string,
                nom: (m.nom as string) || '',
                prenom: (m.prenom as string) || '',
                email: (m.email as string) || '',
                telephone: (m.telephone as string) || '',
                notes: (m.message as string) || '',
                status: 'prospect',
                service: (m.sujet as string) || 'Contact',
                created_at: (m.created_at as string) || '',
                source: 'message' as ClientSource,
            }))

        // 3. Eligibility results (Oracle / scoring)
        const eligClients: Client[] = (eligRes.data || [])
            .filter((e: Record<string, unknown>) => {
                const email = (e.email as string) || ''
                if (!email || seenEmails.has(email)) return false
                seenEmails.add(email)
                return true
            })
            .map((e: Record<string, unknown>) => {
                const fullName = (e.full_name as string) || ''
                const parts = fullName.split(' ')
                return {
                    id: e.id as string,
                    nom: (e.nom as string) || (parts.slice(1).join(' ')) || '',
                    prenom: (e.prenom as string) || parts[0] || '',
                    email: (e.email as string) || '',
                    telephone: (e.telephone as string) || (e.phone as string) || '',
                    notes: (e.recommended_service as string) || '',
                    status: (e.is_eligible as boolean) ? 'eligible' : 'non_eligible',
                    service: (e.recommended_service as string) || (e.service as string) || 'Éligibilité',
                    created_at: (e.created_at as string) || '',
                    source: 'eligibilite' as ClientSource,
                    score: (e.score as number) || 0,
                }
            })

        // 4. Nationality applications
        const natClients: Client[] = (natRes.data || [])
            .filter((n: Record<string, unknown>) => {
                const email = (n.email as string) || ''
                if (!email || seenEmails.has(email)) return false
                seenEmails.add(email)
                return true
            })
            .map((n: Record<string, unknown>) => ({
                id: n.id as string,
                nom: (n.nom as string) || '',
                prenom: (n.prenom as string) || '',
                email: (n.email as string) || '',
                telephone: (n.phone as string) || (n.telephone as string) || '',
                notes: `Réf: ${(n.application_ref as string) || ''}`,
                status: (n.status as string) || 'soumis',
                service: 'Nationalité béninoise',
                created_at: (n.submitted_at as string) || (n.created_at as string) || '',
                source: 'nationalite' as ClientSource,
            }))

        const baseClients = [...dossierClients, ...messageClients, ...eligClients, ...natClients]

        // ── Agrégats d'activité par email (membres actifs) ──
        const allDossiers = (dossierRes.data || []) as Record<string, unknown>[]
        const [financRes, paymentsRes, apptsRes] = await Promise.all([
            supabase.from('documents_financiers').select('id, client_email, total, currency, type, status'),
            // `paiements_manuels` n'a pas d'e-mail : il se rattache par sa facture.
            supabase.from('paiements_manuels').select('document_id, montant'),
            // Les RDV réels vivent dans `rdv_requests` (table `appointments` vide, abandonnée).
            supabase.from('rdv_requests').select('client_email, date'),
        ])

        const countsByEmail = new Map<string, { dossiers: number; factures: number; paid: number; appts: number; lastActivity: number }>()
        const bump = (email: string, patch: Partial<{ dossiers: number; factures: number; paid: number; appts: number; lastActivity: number }>) => {
            if (!email) return
            const key = email.toLowerCase()
            const prev = countsByEmail.get(key) || { dossiers: 0, factures: 0, paid: 0, appts: 0, lastActivity: 0 }
            countsByEmail.set(key, {
                dossiers: prev.dossiers + (patch.dossiers || 0),
                factures: prev.factures + (patch.factures || 0),
                paid: prev.paid + (patch.paid || 0),
                appts: prev.appts + (patch.appts || 0),
                lastActivity: Math.max(prev.lastActivity, patch.lastActivity || 0),
            })
        }

        allDossiers.forEach(d => {
            const email = (d.email as string) || ''
            const ts = d.created_at && !isNaN(new Date(d.created_at as string).getTime()) ? new Date(d.created_at as string).getTime() : 0
            bump(email, { dossiers: 1, lastActivity: ts })
        })
        /* Encaissé = facture payée à son total, sinon ses encaissements
           partiels — jamais les deux (le même argent était compté deux fois),
           et toujours ramené en XOF. */
        const partiels = new Map<string, number>()
        ;(paymentsRes.data || []).forEach((p: Record<string, unknown>) => {
            const doc = String(p.document_id || '')
            if (doc) partiels.set(doc, (partiels.get(doc) || 0) + (Number(p.montant) || 0))
        })
        ;(financRes.data || []).forEach((f: Record<string, unknown>) => {
            const email = ((f.client_email as string) || '').toLowerCase()
            const isInvoice = (f.type as string) === 'facture' && (f.status as string) !== 'annule'
            const encaisse = f.status === 'paye'
                ? toXOF(Number(f.total) || 0, f.currency as string)
                : toXOF(partiels.get(String(f.id)) || 0, f.currency as string)
            bump(email, { factures: isInvoice ? 1 : 0, paid: encaisse })
        })
        ;(apptsRes.data || []).forEach((a: Record<string, unknown>) => {
            bump((a.client_email as string) || '', { appts: 1 })
        })

        const now = Date.now()
        const enriched = baseClients.map(c => {
            const agg = countsByEmail.get(c.email.toLowerCase()) || { dossiers: 0, factures: 0, paid: 0, appts: 0, lastActivity: 0 }
            const clientTs = c.created_at && !isNaN(new Date(c.created_at).getTime()) ? new Date(c.created_at).getTime() : 0
            const lastTs = Math.max(agg.lastActivity || 0, clientTs)
            const daysSince = lastTs > 0 ? Math.floor((now - lastTs) / (24 * 60 * 60 * 1000)) : 9999
            const recentBonus = daysSince < 30 ? 40 : daysSince < 90 ? 20 : 0
            const paidBonus = agg.paid > 0 ? 50 : 0
            const dossiersBonus = Math.min(agg.dossiers * 10, 30)
            const apptsBonus = Math.min(agg.appts * 5, 15)
            const activityScore = paidBonus + recentBonus + dossiersBonus + apptsBonus
            return {
                ...c,
                totalDossiers: agg.dossiers,
                totalPaid: agg.paid,
                totalFactures: agg.factures,
                appointmentsCount: agg.appts,
                lastActivity: lastTs > 0 && !isNaN(new Date(lastTs).getTime()) ? new Date(lastTs).toISOString() : c.created_at,
                activityScore,
                isActiveMember: agg.paid > 0 || (agg.dossiers >= 1 && daysSince < 60),
            }
        })

        setClients(enriched)
        setLoading(false)
    }

    useEffect(() => { fetchClients() }, [])

    const openClient = async (client: Client) => {
        setSelectedClient(client)
        setEditMode(false)
        setDetailData(null)
        setDetailLoading(true)
        const email = client.email
        const [dossiersRes, financRes, paiementsRes, apptsRes] = await Promise.all([
            // ilike sans joker = égalité insensible à la casse (emails saisis en majuscules)
            supabase.from('dossier_tracking').select('id, service, statut, created_at').or(`email.ilike.${email},client_email.ilike.${email}`).order('created_at', { ascending: false }),
            supabase.from('documents_financiers').select('id, numero, type, total, currency, status, created_at').ilike('client_email', email).order('created_at', { ascending: false }),
            // Colonnes réelles (type, reference, notes) ; rattachement par la facture ci-dessous.
            supabase.from('paiements_manuels').select('id, document_id, montant, type, reference, notes, created_at').order('created_at', { ascending: false }),
            supabase.from('rdv_requests').select('id, date, type, statut').ilike('client_email', email).order('date', { ascending: false }),
        ])
        const factures = (financRes.data || []) as ClientDetailData['factures']
        const idsFactures = new Set(factures.map(f => f.id))
        type LignePaiement = { id: string; document_id: string | null; montant: number; type: string | null; reference: string | null; notes: string | null; created_at: string }
        const paiements = ((paiementsRes.data || []) as LignePaiement[])
            .filter(p => p.document_id && idsFactures.has(p.document_id))
            .map(p => ({ id: p.id, montant: p.montant, methode: p.type || 'manuel', created_at: p.created_at, description: p.reference || p.notes || undefined, document_id: p.document_id }))
        const devise = (id: string | null) => factures.find(f => f.id === id)?.currency
        const actives = factures.filter(f => f.type === 'facture' && f.status !== 'annule')
        const totalInvoiced = actives.reduce((s, f) => s + toXOF(f.total || 0, f.currency), 0)
        // Payée : son total ; sinon ses encaissements partiels. Jamais les deux.
        const totalPaid = actives.reduce((s, f) => s + (f.status === 'paye'
            ? toXOF(f.total || 0, f.currency)
            : paiements.filter(p => p.document_id === f.id).reduce((n, p) => n + toXOF(p.montant || 0, devise(p.document_id)), 0)), 0)
        setDetailData({
            dossiers: (dossiersRes.data || []) as ClientDetailData['dossiers'],
            factures,
            paiements,
            appointments: ((apptsRes.data || []) as { id: string; date: string; type: string; statut: string }[])
                .map(r => ({ id: r.id, date: r.date, type: r.type, status: r.statut })),
            totalPaid,
            totalInvoiced,
        })
        setDetailLoading(false)
    }

    const startEditClient = () => {
        if (!selectedClient) return
        setEditNom(selectedClient.nom)
        setEditPrenom(selectedClient.prenom)
        setEditEmail(selectedClient.email)
        setEditTelephone(selectedClient.telephone)
        setEditNotes(selectedClient.notes)
        setEditStatus(selectedClient.status)
        setEditMode(true)
    }

    const handleSaveClient = async () => {
        if (!selectedClient) return
        setSaving(true)

        const updateData = {
            nom: editNom, prenom: editPrenom, email: editEmail,
            telephone: editTelephone, notes: editNotes,
        }

        // Route update to correct table
        let resultat: { error: { message: string } | null } = { error: null }
        if (selectedClient.source === 'dossier') {
            const statut = normaliserStatutDossier(editStatus) as DossierStatut
            resultat = await supabase.from('dossier_tracking').update({
                ...updateData, statut,
                // Même progression que le kanban (sinon la barre du client restait figée)
                ...(statut in DOSSIER_PROGRESSION ? { progression: DOSSIER_PROGRESSION[statut] } : {}),
                updated_at: new Date().toISOString(),
            }).eq('id', selectedClient.id)
        } else if (selectedClient.source === 'message') {
            resultat = await supabase.from('messages').update({ nom: editNom, prenom: editPrenom, email: editEmail, telephone: editTelephone }).eq('id', selectedClient.id)
        } else if (selectedClient.source === 'nationalite') {
            // `telephone` : la colonne `phone` n'existe pas, et TOUTE la mise à jour échouait.
            // decision_date posée à l'approbation / au rejet, comme côté admin.
            const decision = NATIONALITE_DECISIONS.includes(editStatus as NationaliteStatut)
            const statutChange = editStatus !== selectedClient.status
            resultat = await supabase.from('nationality_applications').update({
                nom: editNom, prenom: editPrenom, email: editEmail, telephone: editTelephone, status: editStatus,
                ...(statutChange && decision ? { decision_date: new Date().toISOString() } : {}),
            }).eq('id', selectedClient.id)
        }
        if (resultat.error) {
            setSaving(false)
            annoncer(`Enregistrement impossible : ${resultat.error.message}`)
            return
        }
        // eligibility_results is read-only (Oracle scoring)

        const updated = { ...selectedClient, ...updateData, status: editStatus }
        setSelectedClient(updated)
        setClients(prev => prev.map(c => c.id === selectedClient.id ? updated : c))
        setEditMode(false)
        setSaving(false)
    }

    const handleDeleteClient = async () => {
        if (!selectedClient) return
        const table = selectedClient.source === 'dossier' ? 'dossier_tracking'
            : selectedClient.source === 'message' ? 'messages'
            : selectedClient.source === 'nationalite' ? 'nationality_applications'
            : null
        if (table) {
            const { error } = await supabase.from(table).delete().eq('id', selectedClient.id)
            // Le client reste affiché si la suppression a été refusée.
            if (error) { annoncer(`Suppression impossible : ${error.message}`); return }
        }
        setClients(prev => prev.filter(c => c.id !== selectedClient.id))
        setSelectedClient(null)
    }

    const handleOpenEmail = () => {
        if (!selectedClient) return
        setEmailSubject(`Retour Gagnant - Suivi de votre demande`)
        setEmailMessage('')
        setEmailModalOpen(true)
    }

    const handleEnhanceEmail = async () => {
        if (!emailMessage) return
        setEmailEnhancing(true)
        try {
            const res = await fetch('/api/ai/enhance-email', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ text: emailMessage })
            })
            const data = await res.json()
            if (data.enhanced) setEmailMessage(data.enhanced)
        } catch (e) {
            console.error(e)
        }
        setEmailEnhancing(false)
    }

    const handleTranslateEmail = async () => {
        if (!emailMessage || !selectedClient) return
        setEmailTranslating(true)
        try {
            const res = await fetch('/api/ai/translate-email', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    text: emailMessage,
                    clientContext: {
                        nom: selectedClient.nom,
                        prenom: selectedClient.prenom,
                        telephone: selectedClient.telephone,
                        notes: selectedClient.notes,
                        service: selectedClient.service
                    }
                })
            })
            const data = await res.json()
            if (data.translated) setEmailMessage(data.translated)
        } catch (e) {
            console.error(e)
        }
        setEmailTranslating(false)
    }

    const handleSendEmail = async () => {
        if (!selectedClient || !emailMessage || !emailSubject) return
        setEmailSending(true)
        try {
            const res = await fetch('/api/email/send', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    to: selectedClient.email,
                    subject: emailSubject,
                    message: emailMessage,
                    clientName: `${selectedClient.nom} ${selectedClient.prenom}`,
                    context: 'agent_reply',
                    relatedId: selectedClient.id
                })
            })
            if (res.ok) {
                setEmailModalOpen(false)
            }
        } catch (e) {
            console.error(e)
        }
        setEmailSending(false)
    }

    const filtered = clients.filter(c => {
        const matchSearch = c.nom.toLowerCase().includes(search.toLowerCase()) ||
            c.prenom?.toLowerCase().includes(search.toLowerCase()) ||
            c.email.toLowerCase().includes(search.toLowerCase()) ||
            c.service?.toLowerCase().includes(search.toLowerCase())
        const matchSource = filterSource === 'all' || c.source === filterSource
        return matchSearch && matchSource
    }).sort((a, b) => {
        if (sortMode === 'alpha') return `${a.nom}${a.prenom}`.localeCompare(`${b.nom}${b.prenom}`)
        if (sortMode === 'recent') {
            const ta = a.lastActivity && !isNaN(new Date(a.lastActivity).getTime()) ? new Date(a.lastActivity).getTime() : 0
            const tb = b.lastActivity && !isNaN(new Date(b.lastActivity).getTime()) ? new Date(b.lastActivity).getTime() : 0
            return tb - ta
        }
        // 'activity' : membres actifs d'abord, puis score décroissant, puis récent
        if (a.isActiveMember !== b.isActiveMember) return a.isActiveMember ? -1 : 1
        const sa = a.activityScore || 0, sb = b.activityScore || 0
        if (sa !== sb) return sb - sa
        const ta = a.lastActivity && !isNaN(new Date(a.lastActivity).getTime()) ? new Date(a.lastActivity).getTime() : 0
        const tb = b.lastActivity && !isNaN(new Date(b.lastActivity).getTime()) ? new Date(b.lastActivity).getTime() : 0
        return tb - ta
    })

    const activeMembersCount = clients.filter(c => c.isActiveMember).length
    const totalRevenue = clients.reduce((s, c) => s + (c.totalPaid || 0), 0)

    const sourceKeys = Object.keys(sourceConfig) as ClientSource[]

    if (loading) {
        return (
            <div className="flex items-center justify-center h-96">
                <div className="w-8 h-8 border-2 border-panel-border-strong border-t-emerald-500 rounded-full animate-spin" />
            </div>
        )
    }

    return (
        <div className="space-y-6">
            <div className="flex items-center justify-between">
                <div>
                    <h1 className="text-[28px] leading-[34px] font-medium tracking-[-0.01em] text-panel-heading">Clients</h1>
                    {erreur && <p className="text-panel-retard text-sm font-semibold mt-1">{erreur}</p>}
                    <p className="text-panel-muted text-sm mt-1">
                        {clients.length} {pluriel(clients.length, 'client', 'clients')}, dont {activeMembersCount} {pluriel(activeMembersCount, 'actif', 'actifs')}
                        {totalRevenue > 0 && <>, <span className="font-mono">{totalRevenue.toLocaleString('fr-FR')} XOF</span> encaissés</>}
                    </p>
                </div>
                <div role="group" aria-label="Trier les clients" className="flex items-center gap-0.5 p-0.5 bg-panel-alt rounded-lg">
                    {([
                        { k: 'activity' as const, label: 'Actifs', icon: Flame },
                        { k: 'recent' as const, label: 'Récents', icon: Activity },
                        { k: 'alpha' as const, label: 'A-Z', icon: Users },
                    ]).map(({ k, label, icon: Icon }) => (
                        <button
                            key={k}
                            type="button"
                            onClick={() => setSortMode(k)}
                            aria-pressed={sortMode === k}
                            className={`flex h-7 items-center gap-1.5 px-3 rounded-md text-sm transition-colors ${sortMode === k ? 'bg-panel-surface text-panel-heading ring-1 ring-panel-border-strong' : 'text-panel-muted hover:text-panel-heading'}`}
                            title={`Trier par ${label}`}
                        >
                            <Icon size={12} /> {label}
                        </button>
                    ))}
                </div>
            </div>

            {/* Origine des clients : vues avec compteurs (les tuiles qui répétaient ce filtre sont fusionnées ici). */}
            <div role="group" aria-label="Origine" className="flex w-fit flex-wrap gap-0.5 rounded-lg bg-panel-alt p-0.5">
                <button type="button" aria-pressed={filterSource === 'all'} onClick={() => setFilterSource('all')}
                    className={`inline-flex h-7 items-center gap-2 rounded-md px-3 text-sm transition-colors ${filterSource === 'all' ? 'bg-panel-surface text-panel-heading ring-1 ring-panel-border-strong' : 'text-panel-muted hover:text-panel-heading'}`}>
                    Tous <span className="font-mono text-xs text-panel-faint">{clients.length}</span>
                </button>
                {sourceKeys.map(src => (
                    <button key={src} type="button" aria-pressed={filterSource === src} onClick={() => setFilterSource(filterSource === src ? 'all' : src)}
                        className={`inline-flex h-7 items-center gap-2 rounded-md px-3 text-sm transition-colors ${filterSource === src ? 'bg-panel-surface text-panel-heading ring-1 ring-panel-border-strong' : 'text-panel-muted hover:text-panel-heading'}`}>
                        {sourceConfig[src].label} <span className="font-mono text-xs text-panel-faint">{clients.filter(c => c.source === src).length}</span>
                    </button>
                ))}
            </div>

            {/* Search */}
            <div className="flex items-center gap-3">
                <div className="relative flex-1">
                    <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-panel-muted" />
                    <input aria-label="Rechercher un client..."
                        type="text" value={search} onChange={e => setSearch(e.target.value)}
                        placeholder="Rechercher un client..."
                        title="Rechercher"
                        className="w-full h-9 bg-panel-surface border border-panel-border-strong rounded-lg pl-10 pr-4 text-panel-heading placeholder:text-panel-faint focus:outline-none focus:border-panel-accent text-sm"
                    />
                </div>
                {filterSource !== 'all' && (
                    <button onClick={() => setFilterSource('all')} className={`flex items-center gap-1 text-xs px-3 py-2 rounded-xl font-medium border ${sourceConfig[filterSource].color}`}>
                        {sourceConfig[filterSource].label} <X size={10} />
                    </button>
                )}
            </div>

            {/* Client List */}
            <div className="bg-panel-badge border border-panel-border rounded-2xl overflow-hidden">
                <div className="divide-y divide-panel-border">
                    {filtered.length === 0 ? (
                        <div className="p-12 text-center text-panel-muted">
                            <Users size={40} className="mx-auto mb-3 text-panel-muted" />
                            <p className="text-sm font-semibold">Aucun client trouvé</p>
                        </div>
                    ) : (
                        filtered.map((client, i) => {
                            const src = sourceConfig[client.source]
                            const SrcIcon = src.icon
                            return (
                                <motion.div
                                    key={`${client.source}-${client.id}`}
                                    initial={{ opacity: 0 }}
                                    animate={{ opacity: 1 }}
                                    transition={{ delay: i * 0.02 }}
                                    onClick={() => openClient(client)}
                                    className={`p-4 hover:bg-panel-hover transition-colors cursor-pointer group ${client.isActiveMember ? 'border-l-2 border-panel-border-strong' : ''}`}
                                >
                                    <div className="flex items-center justify-between">
                                        <div className="flex items-center gap-4">
                                            <div className={`w-10 h-10 rounded-full flex items-center justify-center font-medium text-sm ${client.isActiveMember ? '   text-panel-accent ring-2 ring-panel-accent-soft' : 'bg-panel-accent-soft text-panel-accent'}`}>
                                                {(client.nom?.[0] || '?').toUpperCase()}{(client.prenom?.[0] || '').toUpperCase()}
                                            </div>
                                            <div>
                                                <div className="flex items-center gap-2 flex-wrap">
                                                    <p className="text-sm font-medium text-panel-heading">{client.nom} {client.prenom}</p>
                                                    {client.isActiveMember && (
                                                        <span className="flex items-center gap-0.5 text-xs font-medium text-panel-accent bg-panel-accent-soft border border-panel-border-strong px-1.5 py-0.5 rounded-full  ">
                                                            <Flame size={9} /> Actif
                                                        </span>
                                                    )}
                                                    {(client.totalPaid || 0) > 0 && (
                                                        <span className="text-xs font-medium text-panel-muted bg-panel-badge px-1.5 py-0.5 rounded-full">
                                                            {(client.totalPaid || 0).toLocaleString('fr-FR')} XOF
                                                        </span>
                                                    )}
                                                    {client.score !== undefined && client.score > 0 && (
                                                        <span className="text-xs font-medium text-panel-muted bg-panel-badge px-1.5 py-0.5 rounded-full">{client.score}&#8239;%</span>
                                                    )}
                                                </div>
                                                <div className="flex items-center gap-3 mt-0.5 text-xs text-panel-muted flex-wrap">
                                                    <span className="flex items-center gap-1"><Mail size={11} /> {client.email}</span>
                                                    {client.telephone && <span className="flex items-center gap-1"><Phone size={11} /> {client.telephone}</span>}
                                                    {(client.totalDossiers || 0) > 0 && (
                                                        <span className="flex items-center gap-1 text-panel-accent"><Briefcase size={11} /> {client.totalDossiers}</span>
                                                    )}
                                                </div>
                                            </div>
                                        </div>
                                        <div className="flex items-center gap-2">
                                            <span className={`hidden sm:flex items-center gap-1 text-xs font-medium px-2 py-0.5 rounded-full border ${src.color}`}>
                                                <SrcIcon size={9} /> {src.label}
                                            </span>
                                            <span className={`text-xs font-medium px-2 py-0.5 rounded-full ${statusConfig[client.status]?.color || 'bg-panel-badge text-panel-muted'}`}>
                                                {statusConfig[client.status]?.label || client.status}
                                            </span>
                                            <ChevronRight size={14} className="text-panel-faint group-hover:text-panel-accent transition-colors" />
                                        </div>
                                    </div>
                                </motion.div>
                            )
                        })
                    )}
                </div>
            </div>

            {/* Client Detail / Edit Modal */}
            <AnimatePresence>
                {selectedClient && (
                    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="fixed inset-0 bg-[var(--panel-overlay)] flex items-center justify-center z-50 p-4" onClick={() => setSelectedClient(null)}>
                        <motion.div initial={{ scale: 0.9, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.9, opacity: 0 }} onClick={e => e.stopPropagation()} className="bg-panel-surface border border-panel-border rounded-xl p-6 w-full max-w-lg max-h-[90vh] overflow-y-auto scrollbar-premium">
                            <div className="flex items-center justify-between mb-4">
                                <div>
                                    <h3 className="text-lg font-medium text-panel-heading">{editMode ? 'Modifier' : `${selectedClient.nom} ${selectedClient.prenom}`}</h3>
                                    {!editMode && (
                                        <span className={`text-xs font-medium px-2 py-0.5 rounded-full border ${sourceConfig[selectedClient.source].color}`}>
                                            {sourceConfig[selectedClient.source].label}
                                        </span>
                                    )}
                                </div>
                                <div className="flex items-center gap-2">
                                    {!editMode && selectedClient.source !== 'eligibilite' && (
                                        <button onClick={startEditClient} className="text-panel-muted hover:text-panel-muted" title="Modifier"><Edit3 size={16} /></button>
                                    )}
                                    {!editMode && selectedClient.source !== 'eligibilite' && (
                                        <button onClick={handleDeleteClient} className="text-panel-muted hover:text-panel-retard" title="Supprimer"><Trash2 size={16} /></button>
                                    )}
                                    <button onClick={() => setSelectedClient(null)} className="text-panel-muted hover:text-panel-heading" title="Fermer"><X size={16} /></button>
                                </div>
                            </div>

                            {/* BANDEAU ACTIVITÉ */}
                            {!editMode && (
                                <div className="grid grid-cols-4 gap-2 mb-4">
                                    <div className={`rounded-xl p-2.5 border ${selectedClient.isActiveMember ? 'bg-panel-accent-soft border-panel-border-strong' : 'bg-panel-surface border-panel-border'}`}>
                                        <div className="flex items-center gap-1 text-xs font-medium text-panel-muted uppercase"><Briefcase size={9} /> Dossiers</div>
                                        <p className="text-lg font-medium text-panel-heading mt-0.5">{selectedClient.totalDossiers || 0}</p>
                                    </div>
                                    <div className={`rounded-xl p-2.5 border ${(selectedClient.totalPaid || 0) > 0 ? 'bg-panel-surface border-panel-border-strong' : 'bg-panel-surface border-panel-border'}`}>
                                        <div className="flex items-center gap-1 text-xs font-medium text-panel-muted uppercase"><Wallet size={9} /> Payé</div>
                                        <p className="text-xs font-medium text-panel-heading mt-0.5">{(selectedClient.totalPaid || 0).toLocaleString('fr-FR')}</p>
                                    </div>
                                    <div className="rounded-xl p-2.5 border bg-panel-surface border-panel-border">
                                        <div className="flex items-center gap-1 text-xs font-medium text-panel-muted uppercase"><FileText size={9} /> Factures</div>
                                        <p className="text-lg font-medium text-panel-heading mt-0.5">{selectedClient.totalFactures || 0}</p>
                                    </div>
                                    <div className="rounded-xl p-2.5 border bg-panel-surface border-panel-border">
                                        <div className="flex items-center gap-1 text-xs font-medium text-panel-muted uppercase"><Calendar size={9} /> RDV</div>
                                        <p className="text-lg font-medium text-panel-heading mt-0.5">{selectedClient.appointmentsCount || 0}</p>
                                    </div>
                                </div>
                            )}

                            {editMode ? (
                                <div className="space-y-3">
                                    <input aria-label="Nom" type="text" value={editNom} onChange={e => setEditNom(e.target.value)} placeholder="Nom" title="Nom" className="w-full bg-panel-surface border border-panel-border rounded-xl py-2.5 px-4 text-panel-heading text-sm placeholder:text-panel-faint focus:outline-none focus:border-panel-accent" />
                                    <input aria-label="Prénom" type="text" value={editPrenom} onChange={e => setEditPrenom(e.target.value)} placeholder="Prénom" title="Prénom" className="w-full bg-panel-surface border border-panel-border rounded-xl py-2.5 px-4 text-panel-heading text-sm placeholder:text-panel-faint focus:outline-none focus:border-panel-accent" />
                                    <input aria-label="Email" type="email" value={editEmail} onChange={e => setEditEmail(e.target.value)} placeholder="Email" title="Email" className="w-full bg-panel-surface border border-panel-border rounded-xl py-2.5 px-4 text-panel-heading text-sm placeholder:text-panel-faint focus:outline-none focus:border-panel-accent" />
                                    <input aria-label="Téléphone" type="text" value={editTelephone} onChange={e => setEditTelephone(e.target.value)} placeholder="Téléphone" title="Téléphone" className="w-full bg-panel-surface border border-panel-border rounded-xl py-2.5 px-4 text-panel-heading text-sm placeholder:text-panel-faint focus:outline-none focus:border-panel-accent" />
                                    {(selectedClient.source === 'dossier' || selectedClient.source === 'nationalite') && (
                                        <select value={editStatus} onChange={e => setEditStatus(e.target.value)} title="Statut" className="w-full bg-panel-surface border border-panel-border rounded-xl py-2.5 px-4 text-panel-heading text-sm focus:outline-none focus:border-panel-accent">
                                            {selectedClient.source === 'dossier' ? (
                                                <>
                                                    {DOSSIER_STATUTS.map(d => <option key={d.value} value={d.value}>{d.label}</option>)}
                                                </>
                                            ) : (
                                                <>
                                                    {/* Statut actuel hors liste éditable (brouillon, revue MyAfro) : conservé tel quel */}
                                                    {!NATIONALITE_STATUTS_EDITABLES.includes(editStatus as NationaliteStatut) && (
                                                        <option value={editStatus}>{statusConfig[editStatus]?.label || editStatus}</option>
                                                    )}
                                                    {NATIONALITE_STATUTS_EDITABLES.map(v => <option key={v} value={v}>{statusConfig[v]?.label || v}</option>)}
                                                </>
                                            )}
                                        </select>
                                    )}
                                    <textarea aria-label="Notes" value={editNotes} onChange={e => setEditNotes(e.target.value)} placeholder="Notes" title="Notes" rows={3} className="w-full bg-panel-surface border border-panel-border rounded-xl py-2.5 px-4 text-panel-heading text-sm placeholder:text-panel-faint focus:outline-none focus:border-panel-accent resize-none" />
                                    <div className="flex gap-3 pt-2">
                                        <button onClick={() => setEditMode(false)} className="flex-1 py-2.5 rounded-xl border border-panel-border text-panel-muted text-sm font-medium">Annuler</button>
                                        <button onClick={handleSaveClient} disabled={saving} className="flex-1 py-2.5 rounded-xl bg-panel-accent-soft text-panel-accent border border-panel-border-strong text-sm font-medium flex items-center justify-center gap-2">
                                            {saving ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />} Sauvegarder
                                        </button>
                                    </div>
                                </div>
                            ) : (
                                <div className="space-y-4">
                                    <div className="flex items-center gap-3">
                                        <div className="w-14 h-14 rounded-full bg-panel-accent-soft flex items-center justify-center text-panel-accent font-medium text-lg">
                                            {(selectedClient.nom?.[0] || '?').toUpperCase()}{(selectedClient.prenom?.[0] || '').toUpperCase()}
                                        </div>
                                        <div>
                                            <p className="font-medium text-panel-heading">{selectedClient.nom} {selectedClient.prenom}</p>
                                            <div className="flex items-center gap-2 mt-0.5 flex-wrap">
                                                <span className={`text-xs font-medium px-2 py-0.5 rounded-full ${statusConfig[selectedClient.status]?.color || 'bg-panel-badge text-panel-muted'}`}>
                                                    {statusConfig[selectedClient.status]?.label || selectedClient.status}
                                                </span>
                                                {selectedClient.score !== undefined && selectedClient.score > 0 && (
                                                    <span className="text-xs font-medium text-panel-muted bg-panel-badge px-2 py-0.5 rounded-full">Score {selectedClient.score}&#8239;%</span>
                                                )}
                                            </div>
                                        </div>
                                    </div>

                                    <div className="space-y-2 bg-panel-badge rounded-xl p-4">
                                        <div className="flex items-center gap-2 text-sm text-panel-text"><Mail size={14} className="text-panel-accent" /> {selectedClient.email}</div>
                                        {selectedClient.telephone && <div className="flex items-center gap-2 text-sm text-panel-text"><Phone size={14} className="text-panel-accent" /> {selectedClient.telephone}</div>}
                                        <div className="flex items-center gap-2 text-sm text-panel-text"><FileText size={14} className="text-panel-accent" /> {selectedClient.service}</div>
                                        <div className="flex items-center gap-2 text-sm text-panel-text"><Calendar size={14} className="text-panel-accent" /> {selectedClient.created_at && !isNaN(new Date(selectedClient.created_at).getTime()) ? new Date(selectedClient.created_at).toLocaleDateString('fr-FR') : '-'}</div>
                                    </div>

                                    {selectedClient.notes && (
                                        <div className="bg-panel-badge rounded-xl p-4">
                                            <p className="text-xs font-medium text-panel-muted   mb-1">Notes</p>
                                            <p className="text-sm text-panel-text">{selectedClient.notes}</p>
                                        </div>
                                    )}

                                    {/* Historique complet */}
                                    {detailLoading && (
                                        <div className="flex items-center justify-center py-4"><Loader2 size={16} className="animate-spin text-panel-accent" /></div>
                                    )}
                                    {detailData && !detailLoading && (
                                        <div className="space-y-3">
                                            {/* Résumé financier */}
                                            {(detailData.totalInvoiced > 0 || detailData.totalPaid > 0) && (
                                                <div className="grid grid-cols-2 gap-2">
                                                    <div className="   border border-panel-border rounded-xl p-3">
                                                        <p className="text-xs font-medium text-panel-muted  ">Facturé</p>
                                                        <p className="text-sm font-medium text-panel-heading">{detailData.totalInvoiced.toLocaleString('fr-FR')} XOF</p>
                                                    </div>
                                                    <div className="   border border-panel-border-strong rounded-xl p-3">
                                                        <p className="text-xs font-medium text-panel-heading  ">Encaissé</p>
                                                        <p className="text-sm font-medium text-panel-heading">{detailData.totalPaid.toLocaleString('fr-FR')} XOF</p>
                                                    </div>
                                                </div>
                                            )}

                                            {detailData.dossiers.length > 0 && (
                                                <div className="bg-panel-badge rounded-xl p-3">
                                                    <p className="text-xs font-medium text-panel-muted   mb-2 flex items-center gap-1"><Briefcase size={10} /> Dossiers ({detailData.dossiers.length})</p>
                                                    <div className="space-y-1.5 max-h-32 overflow-y-auto">
                                                        {detailData.dossiers.map(d => (
                                                            <div key={d.id} className="flex items-center justify-between text-xs">
                                                                <span className="text-panel-text truncate">{d.service}</span>
                                                                <span className={`text-xs font-medium px-1.5 py-0.5 rounded-full ml-2 ${statusConfig[d.statut]?.color || 'bg-panel-badge text-panel-muted'}`}>{statusConfig[d.statut]?.label || d.statut}</span>
                                                            </div>
                                                        ))}
                                                    </div>
                                                </div>
                                            )}

                                            {detailData.factures.length > 0 && (
                                                <div className="bg-panel-badge rounded-xl p-3">
                                                    <p className="text-xs font-medium text-panel-muted   mb-2 flex items-center gap-1"><FileText size={10} /> Devis & Factures ({detailData.factures.length})</p>
                                                    <div className="space-y-1.5 max-h-32 overflow-y-auto">
                                                        {detailData.factures.map(f => (
                                                            <div key={f.id} className="flex items-center justify-between text-xs">
                                                                <span className="text-panel-text font-mono">{f.numero} <span className="text-panel-faint">· {f.type}</span></span>
                                                                <span className={`text-xs font-medium ${f.status === 'paye' ? 'text-panel-accent' : f.status === 'annule' ? 'text-panel-muted' : 'text-panel-muted'}`}>{(f.total || 0).toLocaleString('fr-FR')}</span>
                                                            </div>
                                                        ))}
                                                    </div>
                                                </div>
                                            )}

                                            {detailData.paiements.length > 0 && (
                                                <div className="bg-panel-badge rounded-xl p-3">
                                                    <p className="text-xs font-medium text-panel-muted   mb-2 flex items-center gap-1"><Wallet size={10} /> Paiements manuels ({detailData.paiements.length})</p>
                                                    <div className="space-y-1.5 max-h-28 overflow-y-auto">
                                                        {detailData.paiements.map(p => (
                                                            <div key={p.id} className="flex items-center justify-between text-xs">
                                                                <span className="text-panel-muted truncate">{p.description || p.methode}</span>
                                                                <span className="text-panel-accent font-medium">{(p.montant || 0).toLocaleString('fr-FR')}</span>
                                                            </div>
                                                        ))}
                                                    </div>
                                                </div>
                                            )}

                                            {detailData.appointments.length > 0 && (
                                                <div className="bg-panel-badge rounded-xl p-3">
                                                    <p className="text-xs font-medium text-panel-muted   mb-2 flex items-center gap-1"><Calendar size={10} /> Rendez-vous ({detailData.appointments.length})</p>
                                                    <div className="space-y-1.5 max-h-24 overflow-y-auto">
                                                        {detailData.appointments.map(a => (
                                                            <div key={a.id} className="flex items-center justify-between text-xs">
                                                                <span className="text-panel-text">{a.date && !isNaN(new Date(a.date).getTime()) ? new Date(a.date).toLocaleDateString('fr-FR') : '-'} · {a.type}</span>
                                                                <span className="text-xs font-medium text-panel-muted">{a.status}</span>
                                                            </div>
                                                        ))}
                                                    </div>
                                                </div>
                                            )}
                                        </div>
                                    )}

                                    <div className="flex gap-2 pt-2">
                                        <button onClick={handleOpenEmail} className="flex-1 flex items-center justify-center gap-1 text-xs py-2.5 rounded-xl bg-panel-surface text-panel-muted border border-panel-border font-medium hover:bg-panel-hover transition-colors" title="Envoyer un email"><Mail size={12} /> Email</button>
                                        {selectedClient.telephone && (
                                            <a href={`https://wa.me/${selectedClient.telephone.replace(/\s+/g, '')}`} target="_blank" rel="noopener noreferrer" className="flex-1 flex items-center justify-center gap-1 text-xs py-2.5 rounded-xl bg-panel-accent-soft text-panel-accent border border-panel-border-strong font-medium hover:bg-panel-hover transition-colors" title="WhatsApp"><Phone size={12} /> WhatsApp</a>
                                        )}
                                    </div>
                                </div>
                            )}
                        </motion.div>
                    </motion.div>
                )}
            </AnimatePresence>

            {/* Modal Email Smart Compose */}
            <AnimatePresence>
                {emailModalOpen && selectedClient && (
                    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="fixed inset-0 bg-[var(--panel-overlay)] flex items-center justify-center z-[60] p-4" onClick={() => setEmailModalOpen(false)}>
                        <motion.div initial={{ scale: 0.9, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.9, opacity: 0 }} onClick={e => e.stopPropagation()} className="bg-panel-surface border border-panel-border rounded-xl p-6 w-full max-w-2xl max-h-[90vh] flex flex-col">
                            <div className="flex items-center justify-between mb-6">
                                <div>
                                    <h3 className="text-xl font-medium text-panel-heading flex items-center gap-2">
                                        <Mail size={20} className="text-panel-muted" /> NOUVEAU MESSAGE
                                    </h3>
                                    <p className="text-sm text-panel-muted mt-1">À : <span className="font-medium text-panel-heading">{selectedClient.email}</span></p>
                                </div>
                                <button onClick={() => setEmailModalOpen(false)} className="text-panel-muted hover:text-panel-heading" title="Fermer"><X size={20} /></button>
                            </div>

                            <div className="space-y-4 flex-1 overflow-y-auto pr-2 scrollbar-premium">
                                <div>
                                    <label className="text-xs font-medium text-panel-muted   mb-1.5 block">Sujet de l&apos;email</label>
                                    <input aria-label="Sujet de l&apos;email" 
                                        type="text" 
                                        value={emailSubject} 
                                        onChange={e => setEmailSubject(e.target.value)} 
                                        title="Sujet de l'email"
                                        placeholder="Sujet"
                                        className="w-full bg-panel-surface border border-panel-border rounded-xl py-3 px-4 text-panel-heading placeholder:text-panel-faint focus:outline-none focus:border-panel-border" 
                                    />
                                </div>
                                <div className="flex-1 flex flex-col">
                                    <label className="text-xs font-medium text-panel-muted   mb-1.5 block">Message (inséré dans le modèle d’e-mail)</label>
                                    <textarea aria-label="Message (inséré dans le modèle d’e-mail)" 
                                        value={emailMessage} 
                                        onChange={e => setEmailMessage(e.target.value)} 
                                        title="Message de l'email"
                                        placeholder="Rédigez votre réponse ici..." 
                                        className="w-full flex-1 min-h-[250px] bg-panel-surface border border-panel-border rounded-xl py-3 px-4 text-panel-heading text-sm placeholder:text-panel-faint focus:outline-none focus:border-panel-border resize-y" 
                                    />
                                </div>
                            </div>

                            <div className="flex flex-col sm:flex-row gap-3 pt-6 mt-4 border-t border-panel-border">
                                <button 
                                    onClick={handleEnhanceEmail} 
                                    disabled={emailEnhancing || !emailMessage}
                                    className="flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-panel-surface text-panel-muted border border-panel-border hover:bg-panel-hover transition-colors font-medium text-xs disabled:opacity-50"
                                >
                                    {emailEnhancing ? <Loader2 size={14} className="animate-spin" /> : <Wand2 size={14} />} Améliorer le texte
                                </button>
                                <button 
                                    onClick={handleTranslateEmail} 
                                    disabled={emailTranslating || !emailMessage}
                                    className="flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-panel-surface text-panel-muted border border-panel-border hover:bg-panel-hover transition-colors font-medium text-xs disabled:opacity-50"
                                >
                                    {emailTranslating ? <Loader2 size={14} className="animate-spin" /> : <Languages size={14} />} Traduire (Auto)
                                </button>
                                <div className="flex-1" />
                                <button 
                                    onClick={handleSendEmail} 
                                    disabled={emailSending || !emailMessage || !emailSubject}
                                    className="bg-panel-alt flex items-center justify-center gap-2 px-6 py-2.5 rounded-xl      text-panel-heading font-medium text-sm transition-colors disabled:opacity-50"
                                >
                                    {emailSending ? <Loader2 size={16} className="animate-spin" /> : <Send size={16} />}
                                    Envoyer
                                </button>
                            </div>
                        </motion.div>
                    </motion.div>
                )}
            </AnimatePresence>
        </div>
    )
}
