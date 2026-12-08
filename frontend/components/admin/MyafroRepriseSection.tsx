'use client'

// ══════════════════════════════════════════════════════════════
//  « Dossiers MyAfroOrigins » — reprise de dossiers bloqués.
//
//  Ce bloc vivait codé en dur dans /admin/documents : l'agent n'en voyait
//  rien, alors que c'est lui qui traite ces clients (Nadjath TIAMIOU en
//  premier lieu). Il est désormais monté À L'IDENTIQUE dans les deux panels,
//  sans copie : ce qui change ici change des deux côtés.
//
//  Le lien envoyé au client ouvre le formulaire du RÉCAP MyAfroOrigins
//  (/services/recap-myafroorigins/reprise), pas celui de la demande de
//  nationalité : ces clients ont déjà leur dossier chez MyAfroOrigins, on le
//  vérifie. Les demandes reçues arrivent dans la section « Récaps » en
//  dessous ; la liste « en attente de revue » ne sert plus qu'aux dossiers
//  déposés avant ce changement.
// ══════════════════════════════════════════════════════════════
import { useState, useEffect, useCallback } from 'react'
import { FileText, Envelope as Mail, Link as Link2, Copy, Check, CircleNotch as Loader2, Download, Eye, ArrowRight, X, Image as ImageIcon, ShieldCheck, Users, FolderSimplePlus as FolderInput, WarningCircle } from '@phosphor-icons/react'
import { annoncer, confirmer } from '@/components/panel/Retours'
import { pluriel } from '@/lib/utils'

interface MyafroApp {
    id: string; application_ref: string; nom: string; prenom: string; email: string
    telephone: string; pays_residence: string; amount: number; currency: string
    payment_status: string; documents_uploaded: string[]; created_at: string
    myafro_date?: string; needs_recherche_ancestrale?: boolean; recherche_ancestrale_paid?: boolean
}

const getUrgencyLevel = (myafroDateStr: string | null | undefined): { label: string, color: string, border: string, bg: string } => {
    if (!myafroDateStr) return { label: 'Urgence indéterminée', color: 'text-panel-muted', border: 'border-panel-border', bg: 'bg-panel-badge' }

    const clean = myafroDateStr.toLowerCase().trim()
    let months = 1 // default

    const monthMatch = clean.match(/(\d+)\s*mois/)
    const yearMatch = clean.match(/(\d+)\s*an/)
    const weekMatch = clean.match(/(\d+)\s*semaine/)
    const dayMatch = clean.match(/(\d+)\s*jour/)

    if (yearMatch) {
        months = parseInt(yearMatch[1], 10) * 12
    } else if (monthMatch) {
        months = parseInt(monthMatch[1], 10)
    } else if (weekMatch) {
        months = parseInt(weekMatch[1], 10) / 4
    } else if (dayMatch) {
        months = parseInt(dayMatch[1], 10) / 30
    } else {
        const parts = clean.match(/(\d{2})[\/\-\.](\d{2})[\/\-\.](\d{4})/)
        let date: Date | null = null
        if (parts) {
            date = new Date(parseInt(parts[3], 10), parseInt(parts[2], 10) - 1, parseInt(parts[1], 10))
        } else {
            const parsedTs = Date.parse(clean)
            if (!isNaN(parsedTs)) date = new Date(parsedTs)
        }

        if (date) {
            const diffMs = Date.now() - date.getTime()
            const diffDays = diffMs / (1000 * 60 * 60 * 24)
            months = diffDays / 30
        }
    }

    if (months > 6) {
        return { label: `Urgence Haute (${myafroDateStr})`, color: 'text-panel-retard font-medium ', border: 'border-panel-border', bg: 'bg-panel-badge' }
    } else if (months >= 3) {
        return { label: `Urgence Moyenne (${myafroDateStr})`, color: 'text-panel-muted font-medium', border: 'border-panel-border-strong', bg: 'bg-panel-badge' }
    } else {
        return { label: `Urgence Faible (${myafroDateStr})`, color: 'text-panel-accent', border: 'border-panel-border-strong', bg: 'bg-panel-accent-soft' }
    }
}

const generateVirtualAssistantRecap = (apps: MyafroApp[]) => {
    const total = apps.length
    const unpaid = apps.filter(a => a.payment_status !== 'payé').length
    const paid = total - unpaid

    let high = 0
    let medium = 0
    let low = 0

    const suggestions: string[] = []

    apps.forEach(a => {
        const level = getUrgencyLevel(a.myafro_date)
        if (level.label.includes('Haute')) {
            high++
            suggestions.push(`Le dossier de **${a.prenom} ${a.nom}** (${a.myafro_date || 'date inconnue'}) est en attente depuis longtemps. Relancez-le pour la recherche ancestrale de 250 €.`)
        } else if (level.label.includes('Moyenne')) {
            medium++
        } else {
            low++
        }
    })

    /* Le récap est gratuit depuis novembre 2026 (agence agréée) : plus aucun
       frais de reprise à réclamer. Les règlements comptés ici sont antérieurs. */
    if (paid > 0) {
        suggestions.push(`Instruction : **${paid}** ${pluriel(paid, 'client a réglé la reprise avant la gratuité et attend', 'clients ont réglé la reprise avant la gratuité et attendent')} la validation de leurs documents.`);
    }

    return {
        total,
        paid,
        unpaid,
        high,
        medium,
        low,
        suggestions
    }
}

interface FactureChoix { id: string; numero: string; client_nom: string | null; client_prenom: string | null; total: number; currency: string | null; status: string | null }

export default function MyafroRepriseSection() {
    // ── MyAfroOrigins ──
    const [myafroApps, setMyafroApps] = useState<MyafroApp[]>([])
    const [myafroLoading, setMyafroLoading] = useState(true)
    const [inviteEmail, setInviteEmail] = useState('')
    const [inviteName, setInviteName] = useState('')
    const [inviteState, setInviteState] = useState<'idle' | 'sending' | 'sent' | 'error'>('idle')
    const [genLink, setGenLink] = useState('')
    const [copied, setCopied] = useState(false)
    const [previewApp, setPreviewApp] = useState<MyafroApp | null>(null)
    const [previewDocs, setPreviewDocs] = useState<Array<{ label: string; url: string | null; type: string }>>([])
    const [previewLoading, setPreviewLoading] = useState(false)
    const [approvingId, setApprovingId] = useState<string | null>(null)
    
    // Nouveaux états pour le paiement manuel et la relance
    const [invoices, setInvoices] = useState<FactureChoix[]>([])
    const [lienErreur, setLienErreur] = useState('')
    const [lienEnCours, setLienEnCours] = useState(false)
    const [linkPaid, setLinkPaid] = useState(false)
    const [selectedInvoiceId, setSelectedInvoiceId] = useState('')
    const [sendingRelanceId, setSendingRelanceId] = useState<string | null>(null)

    // Récap génératif de l'assistant IA (Groq)
    const [aiRecap, setAiRecap] = useState('')
    const [aiRecapLoading, setAiRecapLoading] = useState(false)

    const generateAiRecap = async () => {
        setAiRecapLoading(true)
        try {
            const res = await fetch('/api/admin/documents/recap', { method: 'POST' })
            const data = await res.json()
            if (data.recap) setAiRecap(data.recap)
            else setAiRecap('Récap indisponible pour le moment. Réessayez.')
        } catch {
            setAiRecap('Récap indisponible pour le moment. Réessayez.')
        }
        setAiRecapLoading(false)
    }

    // Effacer le lien généré si les paramètres de paiement changent
    useEffect(() => {
        setGenLink('')
        setLienErreur('')
    }, [linkPaid, selectedInvoiceId])

    /* Seules les factures PAYÉES sont proposées : le serveur refuse les
       autres (« déjà payé » sans encaissement réel fausserait les comptes),
       autant ne pas les montrer. */
    const fetchInvoices = async () => {
        try {
            const res = await fetch('/api/admin/rattacher-facture')
            const json = await res.json().catch(() => ({}))
            if (!res.ok) throw new Error(json.error || `HTTP ${res.status}`)
            setInvoices((json.factures || []).filter((f: FactureChoix & { source_ref?: string | null }) => f.status === 'paye' && !f.source_ref))
        } catch (e) {
            console.error('Failed to fetch invoices:', e)
        }
    }

    // Charger les factures dès l'arrivée sur l'onglet (données en temps réel,
    // pas seulement au clic sur la case)
    useEffect(() => { fetchInvoices() }, [])

    const fetchMyafro = useCallback(async () => {
        setMyafroLoading(true)
        try {
            const res = await fetch('/api/admin/documents')
            const data = await res.json()
            setMyafroApps(data.applications || [])
        } catch { setMyafroApps([]) } finally { setMyafroLoading(false) }
    }, [])
    useEffect(() => { fetchMyafro() }, [fetchMyafro])

    const sendInvite = async () => {
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(inviteEmail)) { annoncer('Email invalide.'); return }
        if (linkPaid && !selectedInvoiceId) { annoncer('Choisissez la facture qui prouve le règlement, ou décochez « déjà payé ».'); return }
        setInviteState('sending')
        try {
            const res = await fetch('/api/admin/documents', { 
                method: 'POST', 
                headers: { 'Content-Type': 'application/json' }, 
                body: JSON.stringify({ 
                    action: 'invite', 
                    email: inviteEmail.trim(), 
                    name: inviteName.trim(),
                    paid: linkPaid,
                    invoice_id: linkPaid && selectedInvoiceId ? selectedInvoiceId : undefined
                }) 
            })
            const data = await res.json()
            if (res.ok && data.success) { 
                setInviteState('sent')
                setInviteEmail('')
                setInviteName('')
                setLinkPaid(false)
                setSelectedInvoiceId('')
                setTimeout(() => setInviteState('idle'), 4000) 
            } else { 
                setInviteState('error')
                annoncer(data.error || 'Envoi impossible.') 
            }
        } catch { setInviteState('error') }
    }
    const generateLink = async () => {
        setLienErreur('')
        if (linkPaid && !selectedInvoiceId) {
            setLienErreur('Choisissez la facture qui prouve le règlement, ou décochez « déjà payé ».')
            return
        }
        setLienEnCours(true)
        try {
            const res = await fetch('/api/admin/documents', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    action: 'link',
                    paid: linkPaid,
                    invoice_id: linkPaid && selectedInvoiceId ? selectedInvoiceId : undefined
                })
            })
            const data = await res.json().catch(() => ({}))
            if (!res.ok || !data.link) throw new Error(data.error || `Génération impossible (HTTP ${res.status}).`)
            setGenLink(data.link)
        } catch (e) {
            setLienErreur(e instanceof Error ? e.message : 'Génération impossible.')
        } finally { setLienEnCours(false) }
    }
    const copyLink = () => { navigator.clipboard.writeText(genLink); setCopied(true); setTimeout(() => setCopied(false), 2000) }
    
    // Action de relance Recherche Ancestrale (250 €)
    const sendAncestralRelance = async (a: MyafroApp) => {
        if (!await confirmer(`Envoyer la relance Recherche Ancestrale (250 €) à ${a.prenom} ${a.nom} ?`)) return
        setSendingRelanceId(a.id)
        try {
            const res = await fetch('/api/admin/documents', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ action: 'relance_ancestrale', id: a.id })
            })
            const data = await res.json()
            if (res.ok && data.success) {
                annoncer('Email de relance pour la Recherche Ancestrale envoyé avec succès !')
                // Mettre à jour l'état local pour refléter le changement
                setMyafroApps(prev => prev.map(x => x.id === a.id ? { ...x, needs_recherche_ancestrale: true } : x))
            } else {
                annoncer(data.error || 'Erreur lors de l\'envoi de la relance.')
            }
        } catch (err) {
            console.error(err)
            annoncer('Erreur réseau ou serveur.')
        } finally {
            setSendingRelanceId(null)
        }
    }

    const openPreview = async (a: MyafroApp) => {
        setPreviewApp(a); setPreviewDocs([]); setPreviewLoading(true)
        try {
            const res = await fetch('/api/admin/nationalite/preview', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: a.id }) })
            const data = await res.json()
            setPreviewDocs(data.documents || [])
        } catch { setPreviewDocs([]) } finally { setPreviewLoading(false) }
    }
    const approve = async (a: MyafroApp) => {
        if (!await confirmer(`Approuver le dossier de ${a.prenom} ${a.nom} et l'envoyer vers l'onglet Nationalité ?`)) return
        setApprovingId(a.id)
        try {
            const res = await fetch('/api/admin/documents', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'approve', id: a.id }) })
            if (res.ok) setMyafroApps(prev => prev.filter(x => x.id !== a.id))
            else { const j = await res.json().catch(() => ({})); annoncer(j.error || 'Approbation impossible.') }
        } finally { setApprovingId(null) }
    }
    /* Mêmes trois défauts que sur /admin/nationalite, corrigés à l'identique :
       révocation de l'URL avant que le navigateur ait lu le blob, ancre jamais
       insérée dans le document, et erreur avalée en silence. */
    const downloadZip = async (id: string, ref: string) => {
        try {
            const res = await fetch(`/api/nationality/download?id=${id}`, { credentials: 'same-origin' })
            if (!res.ok) {
                let detail = `HTTP ${res.status}`
                try {
                    const j = await res.json()
                    if (j?.error) detail = j.detail ? `${j.error} : ${j.detail}` : j.error
                } catch { /* réponse non JSON : le code HTTP suffit */ }
                annoncer(`Téléchargement impossible : ${detail}`)
                return
            }
            const blob = await res.blob()
            if (blob.size === 0) { annoncer('Le dossier généré est vide. Signalez-le à la technique.'); return }

            const url = URL.createObjectURL(blob)
            const a = document.createElement('a')
            a.href = url
            a.download = `Dossier_${ref}.zip`
            a.style.display = 'none'
            document.body.appendChild(a)
            a.click()
            document.body.removeChild(a)
            setTimeout(() => URL.revokeObjectURL(url), 60_000)
        } catch (e) {
            annoncer(`Téléchargement impossible : ${e instanceof Error ? e.message : 'erreur réseau'}`)
        }
    }

    return (
        <>
                <section>
                    <div className="flex items-center gap-3 mb-6">
                        <div className="w-11 h-11 rounded-2xl bg-panel-accent-soft border border-panel-border-strong flex items-center justify-center">
                            <FolderInput className="text-panel-accent" size={22} />
                        </div>
                        <div>
                            <h1 className="text-[28px] leading-[34px] font-medium tracking-[-0.01em] text-panel-heading">Dossiers MyAfroOrigins</h1>
                        </div>
                    </div>

                    {/* Lien « déjà réglé » : client ayant payé la reprise avant la
                        gratuité (novembre 2026), facture à l'appui. */}
                    <div className="bg-panel-surface border border-panel-border rounded-xl p-5 mb-6">
                        <p className="text-sm font-medium text-panel-heading flex items-center gap-2 mb-2">
                            <ShieldCheck size={18} className="text-panel-accent" />
                            Client ayant réglé la reprise avant la gratuité
                        </p>
                        <p className="text-xs text-panel-muted mb-4">
                            Le récap est gratuit depuis novembre 2026. Si le client avait réglé les frais de reprise avant cette date, cochez cette case et sélectionnez la facture associée : elle sera rattachée à sa demande.
                        </p>
                        <div className="flex flex-col sm:flex-row sm:items-center gap-4">
                            <label className="flex items-center gap-2 cursor-pointer text-xs font-medium text-panel-text">
                                <input
                                    type="checkbox"
                                    checked={linkPaid}
                                    onChange={(e) => {
                                        setLinkPaid(e.target.checked)
                                        if (e.target.checked && invoices.length === 0) {
                                            fetchInvoices()
                                        }
                                    }}
                                    className="rounded border-panel-border bg-panel-surface text-panel-accent focus:ring-panel-accent-soft"
                                />
                                Le client a déjà payé manuellement
                            </label>

                            {linkPaid && (
                                <select
                                    value={selectedInvoiceId}
                                    onChange={(e) => setSelectedInvoiceId(e.target.value)}
                                    className="flex-1 bg-panel-surface border border-panel-border rounded-xl px-3 py-2 text-panel-heading text-xs focus:outline-none focus:border-panel-accent"
                                >
                                    <option value="" className="bg-panel-surface text-panel-muted">{invoices.length ? '-- Choisir une facture payée --' : '-- Aucune facture payée disponible --'}</option>
                                    {invoices.map(inv => (
                                        <option key={inv.id} value={inv.id} className="bg-panel-surface text-panel-heading">
                                            {inv.numero} : {`${inv.client_nom || ''} ${inv.client_prenom || ''}`.trim() || 'Sans nom'} ({Number(inv.total || 0).toLocaleString('fr-FR')} {inv.currency === 'EUR' ? '€' : inv.currency === 'USD' ? '$' : inv.currency === 'GBP' ? '£' : 'FCFA'})
                                        </option>
                                    ))}
                                </select>
                            )}
                        </div>
                    </div>

                    {/* Invitation + lien */}
                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 mb-6">
                        <div className="bg-panel-surface border border-panel-border rounded-xl p-5">
                            <p className="text-sm font-medium text-panel-heading flex items-center gap-2 mb-1"><Mail size={16} className="text-panel-accent" /> Inviter un client par email</p>
                            <p className="text-xs text-panel-muted mb-4">Le client reçoit un lien personnel vers le formulaire de vérification MyAfroOrigins{linkPaid ? ' (frais déjà réglés)' : ' (gratuit)'}.</p>
                            <div className="space-y-3">
                                <input value={inviteName} onChange={e => setInviteName(e.target.value)} placeholder="Nom du client (optionnel)" className="w-full bg-panel-surface border border-panel-border rounded-xl px-4 py-2.5 text-panel-heading text-sm focus:outline-none focus:border-panel-accent" />
                                <input value={inviteEmail} onChange={e => setInviteEmail(e.target.value)} placeholder="Email du client" type="email" className="w-full bg-panel-surface border border-panel-border rounded-xl px-4 py-2.5 text-panel-heading text-sm focus:outline-none focus:border-panel-accent" />
                                <button onClick={sendInvite} disabled={inviteState === 'sending'} className={`w-full py-2.5 rounded-xl font-medium text-sm flex items-center justify-center gap-2 transition-colors ${inviteState === 'sent' ? 'bg-panel-action text-panel-on-action' : 'bg-panel-action hover:bg-panel-action-hover text-panel-on-action'} disabled:opacity-60`}>
                                    {inviteState === 'sending' ? <><Loader2 size={15} className="animate-spin" /> Envoi…</> : inviteState === 'sent' ? <><Check size={15} /> Invitation envoyée</> : <><Mail size={15} /> Envoyer l&apos;invitation</>}
                                </button>
                            </div>
                        </div>
                        <div className="bg-panel-surface border border-panel-border rounded-xl p-5">
                            <p className="text-sm font-medium text-panel-heading flex items-center gap-2 mb-1"><Link2 size={16} className="text-panel-muted" /> Ou copier un lien à partager</p>
                            <p className="text-xs text-panel-muted mb-4">À transmettre par WhatsApp ou tout autre canal. Valable 60 jours.</p>
                            {genLink ? (
                                <div className="flex items-center gap-2">
                                    <input readOnly value={genLink} title="Lien MyAfroOrigins" className="flex-1 bg-panel-surface border border-panel-border rounded-xl px-3 py-2.5 text-panel-text text-xs font-mono truncate focus:outline-none" />
                                    <button onClick={copyLink} title="Copier" className="p-2.5 rounded-xl bg-panel-badge text-panel-muted hover:bg-panel-hover">{copied ? <Check size={16} /> : <Copy size={16} />}</button>
                                </div>
                            ) : (
                                <button onClick={generateLink} disabled={lienEnCours} className="w-full py-2.5 rounded-xl bg-panel-surface border border-panel-border text-panel-muted hover:bg-panel-hover font-medium text-sm flex items-center justify-center gap-2 disabled:opacity-60">{lienEnCours ? <Loader2 size={15} className="animate-spin" /> : <Link2 size={15} />} Générer un lien{linkPaid ? ' (déjà payé)' : ''}</button>
                            )}
                            {lienErreur && (
                                <p className="mt-3 flex items-start gap-1.5 text-xs text-panel-muted"><WarningCircle size={13} className="shrink-0 mt-0.5" /> {lienErreur}</p>
                            )}
                        </div>
                    </div>

                    {/* Assistant Virtuel de Suivi */}
                    {!myafroLoading && myafroApps.length > 0 && (
                        <div className="   border border-panel-border-strong rounded-xl p-6 mb-6 shadow-xl relative overflow-hidden">
                            <div className="absolute top-0 right-0 -mt-6 -mr-6 w-32 h-32 bg-panel-accent-soft rounded-full blur-xl pointer-events-none" />
                            
                            <div className="flex items-start gap-4">
                                <div className="w-12 h-12 rounded-xl bg-panel-accent-soft border border-panel-border-strong flex items-center justify-center shrink-0">
                                    <ShieldCheck className="text-panel-accent" size={24} />
                                </div>
                                <div className="flex-1 min-w-0 space-y-3">
                                    <div>
                                        <h3 className="text-sm font-medium text-panel-accent  ">Assistant virtuel · suivi & relances</h3>
                                        <p className="text-xs text-panel-muted mt-1">Résumé intelligent automatique de l&apos;état des dossiers de reprise MyAfroOrigins en attente.</p>
                                    </div>
                                    
                                    {(() => {
                                        const recap = generateVirtualAssistantRecap(myafroApps)
                                        return (
                                            <div className="space-y-4">
                                                {/* Urgency indicators */}
                                                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                                                    <div className="bg-panel-surface border border-panel-border rounded-xl px-3 py-2">
                                                        <span className="block text-xs text-panel-muted   font-medium">Total dossiers</span>
                                                        <span className="text-lg font-medium text-panel-heading">{recap.total}</span>
                                                    </div>
                                                    <div className="bg-panel-surface border border-panel-border rounded-xl px-3 py-2">
                                                        <span className="block text-xs text-panel-retard   font-medium">Urgence haute</span>
                                                        <span className="text-lg font-medium text-panel-retard">{recap.high}</span>
                                                    </div>
                                                    <div className="bg-panel-surface border border-panel-border-strong rounded-xl px-3 py-2">
                                                        <span className="block text-xs text-panel-muted   font-medium">Urgence moyenne</span>
                                                        <span className="text-lg font-medium text-panel-muted">{recap.medium}</span>
                                                    </div>
                                                    <div className="bg-panel-accent-soft border border-panel-border-strong rounded-xl px-3 py-2">
                                                        <span className="block text-xs text-panel-accent   font-medium">Payé (reprise)</span>
                                                        <span className="text-lg font-medium text-panel-accent">{recap.paid} / {recap.total}</span>
                                                    </div>
                                                </div>

                                                {/* Suggestions list */}
                                                <div className="space-y-2">
                                                    <p className="text-xs font-medium text-panel-accent  ">Recommandations d&apos;actions</p>
                                                    <ul className="text-xs text-panel-text space-y-1.5 list-disc list-inside">
                                                        {recap.suggestions.map((s, idx) => (
                                                            <li key={idx} dangerouslySetInnerHTML={{ __html: s.replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>') }} />
                                                        ))}
                                                    </ul>
                                                </div>

                                                {/* Récap génératif IA (Groq) */}
                                                <div className="pt-3 border-t border-panel-border-strong">
                                                    <div className="flex items-center justify-between gap-3 mb-2">
                                                        <p className="text-xs font-medium text-panel-accent  ">Récap détaillé de l&apos;assistant IA</p>
                                                        <button
                                                            onClick={generateAiRecap}
                                                            disabled={aiRecapLoading}
                                                            className="text-xs font-medium px-3 py-1.5 rounded-lg bg-panel-accent-soft text-panel-accent hover:bg-panel-hover transition-colors flex items-center gap-1.5 disabled:opacity-50"
                                                        >
                                                            {aiRecapLoading ? <Loader2 size={12} className="animate-spin" /> : <ShieldCheck size={12} />}
                                                            {aiRecapLoading ? 'Analyse en cours…' : (aiRecap ? 'Actualiser le récap IA' : 'Générer le récap IA')}
                                                        </button>
                                                    </div>
                                                    {aiRecap && (
                                                        <div className="bg-panel-surface border border-panel-border-strong rounded-xl p-4">
                                                            <pre className="text-xs text-panel-text whitespace-pre-wrap font-sans leading-relaxed m-0">{aiRecap}</pre>
                                                        </div>
                                                    )}
                                                </div>
                                            </div>
                                        )
                                    })()}
                                </div>
                            </div>
                        </div>
                    )}

                    {/* Liste des dossiers déposés AVANT le passage au formulaire récap :
                        les nouvelles demandes arrivent dans « Récaps » ci-dessous. */}
                    {(myafroLoading || myafroApps.length > 0) && (
                    <div className="bg-panel-badge border border-panel-border rounded-2xl overflow-hidden">
                        <div className="px-5 py-4 border-b border-panel-border flex items-center justify-between">
                            <p className="text-sm font-medium text-panel-heading flex items-center gap-2"><Users size={16} className="text-panel-accent" /> Dossiers reçus en attente de revue <span className="text-panel-muted font-medium">({myafroApps.length})</span></p>
                            <button onClick={fetchMyafro} className="text-xs text-panel-muted hover:text-panel-heading font-medium">Actualiser</button>
                        </div>
                        {myafroLoading ? (
                            <div className="flex flex-col items-center py-14 text-panel-muted"><Loader2 size={24} className="animate-spin mb-3" />Chargement…</div>
                        ) : myafroApps.length === 0 ? (
                            <div className="text-center py-14 px-6">
                                <ShieldCheck size={32} className="text-panel-faint mx-auto mb-3" />
                                <p className="text-sm text-panel-muted font-medium">Aucun dossier en attente.</p>
                                <p className="text-xs text-panel-faint mt-1">Les dossiers déposés par les clients invités apparaîtront ici.</p>
                            </div>
                        ) : (
                            <div className="divide-y divide-panel-border">
                                {myafroApps.map(a => {
                                    const urgency = getUrgencyLevel(a.myafro_date)
                                    return (
                                        <div key={a.id} className="p-5 flex flex-col md:flex-row md:items-center gap-4">
                                            <div className="flex-1 min-w-0">
                                                <p className="text-sm font-medium text-panel-heading flex items-center gap-2 flex-wrap">
                                                    {a.prenom} {a.nom} 
                                                    <span className="text-xs font-mono text-panel-muted">{a.application_ref}</span>
                                                    {a.myafro_date && (
                                                        <span className={`px-2 py-0.5 rounded-full text-xs border ${urgency.border} ${urgency.bg} ${urgency.color}`}>
                                                            {urgency.label}
                                                        </span>
                                                    )}
                                                </p>
                                                <p className="text-xs text-panel-muted mt-0.5">{a.email}{a.telephone ? ` · ${a.telephone}` : ''}{a.pays_residence ? ` · ${a.pays_residence}` : ''}</p>
                                                <div className="flex items-center gap-2 mt-2 text-xs">
                                                    <span className={`px-2 py-0.5 rounded-full font-medium ${a.payment_status === 'payé' || a.payment_status === 'gratuit' ? 'bg-panel-accent-soft text-panel-accent' : 'bg-panel-badge text-panel-muted'}`}>
                                                        {a.payment_status === 'gratuit' ? 'Gratuit' : a.payment_status === 'payé' ? `Payé ${a.amount} ${a.currency}` : 'Non réglé'}
                                                    </span>
                                                    <span className="px-2 py-0.5 rounded-full bg-panel-badge text-panel-muted font-medium">{(a.documents_uploaded || []).length} {pluriel((a.documents_uploaded || []).length, 'pièce', 'pièces')}</span>
                                                    {a.recherche_ancestrale_paid ? (
                                                        <span className="px-2 py-0.5 rounded-full bg-panel-badge text-panel-muted font-medium">Recherche ancestrale payée</span>
                                                    ) : a.needs_recherche_ancestrale ? (
                                                        <span className="px-2 py-0.5 rounded-full bg-panel-badge text-panel-muted font-medium">Relancé (recherche)</span>
                                                    ) : null}
                                                </div>
                                            </div>
                                            <div className="flex flex-wrap gap-2">
                                                {!a.recherche_ancestrale_paid && (
                                                    <button onClick={() => sendAncestralRelance(a)} disabled={sendingRelanceId === a.id} className="bg-panel-badge text-panel-muted hover:bg-panel-hover font-medium text-xs px-3 py-2 rounded-lg flex items-center gap-1 disabled:opacity-60">
                                                        {sendingRelanceId === a.id ? <Loader2 size={13} className="animate-spin" /> : null}
                                                        Relancer Recherche (250 €)
                                                    </button>
                                                )}
                                                {(a.documents_uploaded || []).length > 0 && (
                                                    <button onClick={() => openPreview(a)} className="bg-panel-badge text-panel-muted hover:bg-panel-hover font-medium text-xs px-3 py-2 rounded-lg flex items-center gap-1"><Eye size={13} /> Prévisualiser</button>
                                                )}
                                                <button onClick={() => downloadZip(a.id, a.application_ref)} className="bg-panel-badge text-panel-muted hover:bg-panel-hover font-medium text-xs px-3 py-2 rounded-lg flex items-center gap-1"><Download size={13} /> ZIP</button>
                                                <button onClick={() => approve(a)} disabled={approvingId === a.id} className="bg-panel-accent-soft text-panel-accent hover:bg-panel-hover font-medium text-xs px-3 py-2 rounded-lg flex items-center gap-1 disabled:opacity-60">
                                                    {approvingId === a.id ? <Loader2 size={13} className="animate-spin" /> : <ArrowRight size={13} />} Approuver → Nationalité
                                                </button>
                                            </div>
                                        </div>
                                    )
                                })}
                            </div>
                        )}
                    </div>
                    )}
                    {!myafroLoading && myafroApps.length === 0 && (
                        <p className="text-xs text-panel-muted flex items-center gap-2">
                            <ShieldCheck size={14} className="text-panel-accent" />
                            Les demandes envoyées depuis ces liens arrivent dans « Récaps MyAfroOrigins », juste en dessous.
                        </p>
                    )}
                </section>

            {/* Modal preview MyAfroOrigins */}
            {previewApp && (
                <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[var(--panel-overlay)] " onClick={() => setPreviewApp(null)}>
                    <div className="w-full max-w-4xl max-h-[88vh] overflow-hidden flex flex-col bg-panel-surface border border-panel-border rounded-2xl shadow-2xl" onClick={e => e.stopPropagation()}>
                        <div className="flex items-center justify-between px-6 py-4 border-b border-panel-border">
                            <div>
                                <h3 className="text-lg font-medium text-panel-heading">Pièces : {previewApp.prenom} {previewApp.nom}</h3>
                                <p className="text-xs text-panel-muted">{previewApp.application_ref}</p>
                            </div>
                            <button onClick={() => setPreviewApp(null)} title="Fermer" className="p-2 rounded-full hover:bg-panel-hover text-panel-muted"><X size={18} /></button>
                        </div>
                        <div className="flex-1 overflow-y-auto p-6">
                            {previewLoading ? (
                                <div className="flex flex-col items-center py-16 text-panel-muted"><Loader2 size={28} className="animate-spin mb-3" />Chargement des documents…</div>
                            ) : previewDocs.length === 0 ? (
                                <div className="text-center py-16 text-panel-muted text-sm">Aucun document exploitable.</div>
                            ) : (
                                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                                    {previewDocs.map((d, i) => (
                                        <div key={i} className="bg-panel-badge border border-panel-border rounded-xl overflow-hidden flex flex-col">
                                            <div className="h-40 bg-panel-bg flex items-center justify-center overflow-hidden">
                                                {d.url && d.type === 'image' ? <img src={d.url} alt={d.label} className="w-full h-full object-cover" /> : <div className="flex flex-col items-center text-panel-muted">{d.type === 'pdf' ? <FileText size={34} /> : <ImageIcon size={34} />}<span className="text-xs mt-2 uppercase">{d.type}</span></div>}
                                            </div>
                                            <div className="p-3 flex-1 flex flex-col gap-2">
                                                <p className="text-xs font-medium text-panel-heading leading-snug line-clamp-2">{d.label}</p>
                                                {d.url ? <a href={d.url} target="_blank" rel="noopener noreferrer" className="mt-auto inline-flex items-center gap-1 text-xs font-medium text-panel-muted hover:text-panel-muted"><Eye size={12} /> Ouvrir en plein écran</a> : <span className="mt-auto text-xs text-panel-retard">Fichier indisponible</span>}
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            )}
                        </div>
                    </div>
                </div>
            )}
        </>
    )
}
