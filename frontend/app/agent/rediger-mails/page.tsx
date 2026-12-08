'use client'

import { useState, useEffect, useRef, useMemo } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { PaperPlaneTilt as Send, X, MagnifyingGlass as Search, User, Trash as Trash2, Eye, PencilLine as Edit3, Clock, CheckCircle as CheckCircle2, WarningCircle as AlertCircle, TextB as Bold, TextItalic as Italic, TextUnderline as Underline, Link as Link2, List, ListNumbers as ListOrdered, TextAlignLeft as AlignLeft, TextAlignCenter as AlignCenter, Image, Sparkle as Sparkles, FileText, ArrowClockwise as RefreshCw, Tray as Inbox, Paperclip, MagicWand as Wand2 } from '@phosphor-icons/react';
import { pluriel, nombreFr } from '@/lib/utils'

// ═══════════════════════════════════════════
// Types
// ═══════════════════════════════════════════
interface Contact {
    id: string
    email: string
    nom: string
    prenom: string
    phone?: string
    type: 'client' | 'lead' | 'partenaire'
}

interface EmailLog {
    id: string
    to_email: string
    subject: string
    body_html: string
    context: string
    status: 'sent' | 'failed'
    created_at: string
}

interface EmailAttachment {
    id: string
    filename: string
    size: number
    contentType: string
    content: string // base64 (data URL prefix strippe au moment du POST)
}

type Tab = 'compose' | 'sent' | 'templates'

// Limite dure cote client : meme que l'API (20MB decodes)
const MAX_ATTACHMENT_TOTAL_BYTES = 20 * 1024 * 1024

function formatFileSize(bytes: number): string {
    if (bytes < 1024) return `${bytes} o`
    if (bytes < 1024 * 1024) return `${nombreFr(bytes / 1024, 1)}\u202fKo`
    return `${nombreFr(bytes / (1024 * 1024), 2)}\u202fMo`
}

function readFileAsDataUrl(file: File): Promise<string> {
    return new Promise((resolve, reject) => {
        const reader = new FileReader()
        reader.onload = () => resolve(String(reader.result || ''))
        reader.onerror = () => reject(new Error('Impossible de lire ' + file.name))
        reader.readAsDataURL(file)
    })
}

// ═══════════════════════════════════════════
// Modèles de mails prédéfinis
// ═══════════════════════════════════════════
const EMAIL_TEMPLATES = [
    {
        id: 'bienvenue',
        name: 'Bienvenue Client',
        subject: 'Bienvenue chez Retour Gagnant Bénin',
        color: '#008751',
        body: `<p>Cher(e) <strong>[NOM DU CLIENT]</strong>,</p>
<p>Nous sommes ravis de vous accueillir au sein de la famille <strong>Retour Gagnant Bénin</strong>.</p>
<p>Notre équipe est à votre entière disposition pour vous accompagner dans toutes vos démarches :</p>
<ul>
<li>Passeport et documents officiels</li>
<li>Nationalité béninoise</li>
<li>Investissement immobilier</li>
<li>Création d'entreprise</li>
</ul>
<p>N'hésitez pas à nous contacter à tout moment. Votre satisfaction est notre priorité absolue.</p>
<p>Cordialement,<br/><strong>L'équipe Retour Gagnant Bénin</strong></p>`,
    },
    {
        id: 'suivi-dossier',
        name: 'Suivi de Dossier',
        subject: 'Mise à jour de votre dossier : Retour Gagnant',
        color: '#1B2A4A',
        body: `<p>Bonjour <strong>[NOM DU CLIENT]</strong>,</p>
<p>Nous souhaitons vous informer de l'avancement de votre dossier :</p>
<p><strong>Dossier :</strong> [REFERENCE]<br/>
<strong>Service :</strong> [SERVICE]<br/>
<strong>Statut :</strong> En cours de traitement</p>
<p>Notre équipe travaille activement sur votre dossier. Nous vous tiendrons informé(e) de chaque étape importante.</p>
<p>Si vous avez des documents supplémentaires à nous transmettre, n'hésitez pas à répondre à cet email.</p>
<p>Cordialement,<br/><strong>L'équipe Retour Gagnant Bénin</strong></p>`,
    },
    {
        id: 'relance',
        name: 'Relance Paiement',
        subject: 'Rappel : Facture en attente de règlement',
        color: '#C9A84C',
        body: `<p>Bonjour <strong>[NOM DU CLIENT]</strong>,</p>
<p>Nous nous permettons de vous rappeler que la facture <strong>[N° FACTURE]</strong> d'un montant de <strong>[MONTANT] FCFA</strong> est en attente de règlement.</p>
<p>Vous pouvez effectuer votre paiement par :</p>
<ul>
<li>Virement bancaire</li>
<li>Mobile Money (MTN / Moov)</li>
<li>Paiement en ligne sur notre plateforme</li>
</ul>
<p>Si le paiement a déjà été effectué, veuillez ignorer ce message.</p>
<p>Cordialement,<br/><strong>L'équipe Retour Gagnant Bénin</strong></p>`,
    },
    {
        id: 'rdv',
        name: 'Confirmation RDV',
        subject: 'Confirmation de votre rendez-vous : Retour Gagnant',
        color: '#008751',
        body: `<p>Bonjour <strong>[NOM DU CLIENT]</strong>,</p>
<p>Votre rendez-vous a bien été confirmé :</p>
<p><strong>Date :</strong> [DATE]<br/>
<strong>Heure :</strong> [HEURE]<br/>
<strong>Lieu :</strong> Haie-Vive Cocotiers, Cotonou, Bénin<br/>
<strong>Objet :</strong> [SERVICE]</p>
<p>Merci de vous munir des documents suivants :</p>
<ul>
<li>Pièce d'identité en cours de validité</li>
<li>Tout document relatif à votre dossier</li>
</ul>
<p>En cas d'empêchement, veuillez nous prévenir au moins 24h à l'avance.</p>
<p>À très bientôt !<br/><strong>L'équipe Retour Gagnant Bénin</strong></p>`,
    },
    {
        id: 'remerciement',
        name: 'Remerciement',
        subject: 'Merci pour votre confiance : Retour Gagnant',
        color: '#E8112D',
        body: `<p>Cher(e) <strong>[NOM DU CLIENT]</strong>,</p>
<p>Nous tenions à vous remercier sincèrement pour la confiance que vous nous accordez.</p>
<p>Votre satisfaction est le moteur de notre engagement quotidien. Nous restons à votre disposition pour tout besoin futur.</p>
<p>N'hésitez pas à nous recommander auprès de votre entourage. Chaque membre de la diaspora mérite un accompagnement d'excellence.</p>
<p>Avec nos meilleures salutations,<br/><strong>L'équipe Retour Gagnant Bénin</strong></p>`,
    },
]

// ═══════════════════════════════════════════
// Composant principal : Design clair institutionnel
// ═══════════════════════════════════════════
export default function AgentRedigerMailsPage() {
    const [tab, setTab] = useState<Tab>('compose')
    const [contacts, setContacts] = useState<Contact[]>([])
    const [sentEmails, setSentEmails] = useState<EmailLog[]>([])
    const [loading, setLoading] = useState(true)
    const [sending, setSending] = useState(false)
    const [sendResult, setSendResult] = useState<{ ok: boolean; msg: string } | null>(null)

    // Compose state
    const [toEmail, setToEmail] = useState('')
    const [toName, setToName] = useState('')
    const [subject, setSubject] = useState('')
    const [bodyHtml, setBodyHtml] = useState('')
    const [showContactPicker, setShowContactPicker] = useState(false)
    const [contactSearch, setContactSearch] = useState('')
    const [showPreview, setShowPreview] = useState(false)
    const [showTemplates, setShowTemplates] = useState(false)

    // Pieces jointes + amelioration IA
    const [attachments, setAttachments] = useState<EmailAttachment[]>([])
    const [enhancing, setEnhancing] = useState(false)

    const editorRef = useRef<HTMLDivElement>(null)
    const contactPickerRef = useRef<HTMLDivElement>(null)
    const fileInputRef = useRef<HTMLInputElement>(null)

    // Charger les contacts et emails envoyés.
    // Passe par une route serveur gardée : lues depuis le navigateur avec la
    // session agent, ces tables sont refusées par la RLS (email_logs = admin
    // seulement, client_profiles = le client lui-même, logement_leads = aucune
    // policy) — contacts et historique revenaient vides sans erreur.
    // Contacts = client_profiles + logement_leads + expéditeurs de `messages`
    // (la table `leads` n'existe pas ; ai_prospection_leads n'a pas d'email).
    useEffect(() => {
        const init = async () => {
            setLoading(true)
            try {
                const res = await fetch('/api/agent/rediger-mails', { cache: 'no-store' })
                const j = await res.json().catch(() => ({}))
                if (!res.ok) throw new Error(j.error || 'Chargement impossible.')
                setContacts(Array.isArray(j.contacts) ? j.contacts : [])
                setSentEmails(Array.isArray(j.envoyes) ? j.envoyes : [])
                if (j.partiel) {
                    setSendResult({ ok: false, msg: 'Carnet de contacts partiellement chargé.' })
                }
            } catch (err) {
                setSendResult({
                    ok: false,
                    msg: err instanceof Error ? err.message : 'Chargement des contacts impossible.',
                })
            }
            setLoading(false)
        }
        init()
    }, [])

    // Fermer le contact picker si clic extérieur
    useEffect(() => {
        const handleClick = (e: MouseEvent) => {
            if (contactPickerRef.current && !contactPickerRef.current.contains(e.target as Node)) {
                setShowContactPicker(false)
            }
        }
        document.addEventListener('mousedown', handleClick)
        return () => document.removeEventListener('mousedown', handleClick)
    }, [])

    const filteredContacts = useMemo(() => {
        if (!contactSearch) return contacts.slice(0, 10)
        const q = contactSearch.toLowerCase()
        return contacts.filter(c =>
            c.email.toLowerCase().includes(q) ||
            c.nom.toLowerCase().includes(q) ||
            c.prenom.toLowerCase().includes(q)
        ).slice(0, 10)
    }, [contacts, contactSearch])

    const syncEditorContent = () => {
        if (editorRef.current) setBodyHtml(editorRef.current.innerHTML)
    }

    const execCmd = (cmd: string, value?: string) => {
        document.execCommand(cmd, false, value)
        editorRef.current?.focus()
        syncEditorContent()
    }

    const insertLink = () => {
        const url = prompt('URL du lien :')
        if (url) execCmd('createLink', url)
    }

    const applyTemplate = (tpl: typeof EMAIL_TEMPLATES[0]) => {
        setSubject(tpl.subject)
        if (editorRef.current) {
            editorRef.current.innerHTML = tpl.body
            setBodyHtml(tpl.body)
        }
        setShowTemplates(false)
    }

    const selectContact = (c: Contact) => {
        setToEmail(c.email)
        setToName(`${c.prenom} ${c.nom}`.trim())
        setContactSearch('')
        setShowContactPicker(false)
    }

    // ─── Upload de pieces jointes (tous types de fichiers) ───
    const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const files = Array.from(e.target.files || [])
        if (files.length === 0) return

        const currentTotal = attachments.reduce((acc, a) => acc + a.size, 0)
        const newItems: EmailAttachment[] = []
        let runningTotal = currentTotal

        for (const file of files) {
            if (runningTotal + file.size > MAX_ATTACHMENT_TOTAL_BYTES) {
                setSendResult({
                    ok: false,
                    msg: `Taille totale > ${formatFileSize(MAX_ATTACHMENT_TOTAL_BYTES)}. Fichier "${file.name}" ignoré.`,
                })
                break
            }
            try {
                const dataUrl = await readFileAsDataUrl(file)
                newItems.push({
                    id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
                    filename: file.name,
                    size: file.size,
                    contentType: file.type || 'application/octet-stream',
                    content: dataUrl,
                })
                runningTotal += file.size
            } catch (err) {
                setSendResult({
                    ok: false,
                    msg: err instanceof Error ? err.message : 'Erreur de lecture du fichier.',
                })
            }
        }

        if (newItems.length > 0) {
            setAttachments(prev => [...prev, ...newItems])
        }
        // Reset input pour permettre de re-uploader le meme fichier si supprime
        if (fileInputRef.current) fileInputRef.current.value = ''
    }

    const removeAttachment = (id: string) => {
        setAttachments(prev => prev.filter(a => a.id !== id))
    }

    // ─── Ameliorer le mail avec l'IA (Groq via /api/ai/enhance-email) ───
    const handleEnhanceWithAI = async () => {
        syncEditorContent()
        const currentHtml = editorRef.current?.innerHTML || bodyHtml
        // On envoie le texte brut à l'IA (plus fiable que HTML)
        const plainText = editorRef.current?.innerText || currentHtml.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()
        if (!plainText || plainText.length < 10) {
            setSendResult({ ok: false, msg: 'Écrivez un brouillon (au moins 10 caractères) avant d\'améliorer.' })
            setTimeout(() => setSendResult(null), 4000)
            return
        }

        setEnhancing(true)
        setSendResult(null)
        try {
            const res = await fetch('/api/ai/enhance-email', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ text: plainText }),
            })
            const data = await res.json()
            if (!res.ok || !data.enhanced) {
                throw new Error(data.error || 'Pas de réponse de l\'IA.')
            }
            // Converti le texte brut ameliore en HTML (paragraphes + sauts de ligne preserves)
            const enhancedHtml = data.enhanced
                .split(/\n{2,}/)
                .map((para: string) => `<p>${para.replace(/\n/g, '<br/>')}</p>`)
                .join('')

            if (editorRef.current) {
                editorRef.current.innerHTML = enhancedHtml
            }
            setBodyHtml(enhancedHtml)
            setSendResult({ ok: true, msg: ' Mail amélioré par l\'IA. Relisez avant d\'envoyer.' })
            setTimeout(() => setSendResult(null), 4000)
        } catch (err) {
            setSendResult({
                ok: false,
                msg: err instanceof Error ? err.message : 'Échec de l\'amélioration IA.',
            })
            setTimeout(() => setSendResult(null), 5000)
        }
        setEnhancing(false)
    }

    const handleSend = async () => {
        if (!toEmail || !subject) return
        syncEditorContent()
        const html = editorRef.current?.innerHTML || bodyHtml
        if (!html.trim()) return

        setSending(true)
        setSendResult(null)

        try {
            const res = await fetch('/api/email/send', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    to: toEmail,
                    subject,
                    message: html,
                    clientName: toName || toEmail.split('@')[0],
                    context: 'agent_compose',
                    language: 'fr',
                    attachments: attachments.map(a => ({
                        filename: a.filename,
                        content: a.content,
                        contentType: a.contentType,
                    })),
                }),
            })

            const data = await res.json()
            if (res.ok && data.success) {
                const attachCount = attachments.length
                setSendResult({
                    ok: true,
                    msg: attachCount > 0
                        ? `Email envoyé avec ${attachCount} ${pluriel(attachCount, 'pièce jointe', 'pièces jointes')} !`
                        : 'Email envoyé avec succès !',
                })
                setSentEmails(prev => [{
                    id: Date.now().toString(),
                    to_email: toEmail,
                    subject,
                    body_html: html,
                    context: 'agent_compose',
                    status: 'sent',
                    created_at: new Date().toISOString(),
                }, ...prev])
                setToEmail(''); setToName(''); setSubject('')
                if (editorRef.current) editorRef.current.innerHTML = ''
                setBodyHtml('')
                setAttachments([])
            } else {
                setSendResult({ ok: false, msg: data.error || 'Erreur lors de l\'envoi.' })
            }
        } catch {
            setSendResult({ ok: false, msg: 'Erreur réseau. Vérifiez votre connexion.' })
        }
        setSending(false)
        setTimeout(() => setSendResult(null), 5000)
    }

    const handleClear = () => {
        setToEmail(''); setToName(''); setSubject('')
        if (editorRef.current) editorRef.current.innerHTML = ''
        setBodyHtml(''); setSendResult(null)
        setAttachments([])
    }

    if (loading) {
        return (
            <div className="flex items-center justify-center h-[70vh]">
                <div className="flex flex-col items-center gap-4">
                    <div className="w-10 h-10 border-2 border-panel-border-strong border-t-panel-action rounded-full animate-spin" />
                    <p className="text-xs text-panel-muted font-semibold  ">Chargement messagerie...</p>
                </div>
            </div>
        )
    }

    return (
        /* ══════════ CONTENEUR PRINCIPAL : fond clair ivoire ══════════ */
        /* Marges négatives = marges de la coquille (p-4 lg:p-6 xl:p-8) : -m-6 débordait de 8 px sur téléphone. */
        <div>
            {/* ── Header institutionnel ── */}
            <div>
                <div className="mb-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                    <div className="flex items-center gap-4">
                        <div>
                            <h1 className="text-[28px] leading-[34px] font-medium tracking-[-0.01em] text-panel-heading">Messagerie email</h1>
                            <p className="mt-1 text-sm text-panel-muted">E-mails envoyés au nom de Retour Gagnant Bénin, avec le modèle officiel</p>
                        </div>
                    </div>

                    {/* Tabs */}
                    <div role="group" aria-label="Vues" className="flex flex-wrap items-center gap-1 rounded-xl bg-panel-alt p-1">
                        {([
                            { key: 'compose' as Tab, label: 'Nouveau', icon: Edit3 },
                            { key: 'sent' as Tab, label: `Envoyés (${sentEmails.length})`, icon: Send },
                            { key: 'templates' as Tab, label: 'Modèles', icon: FileText },
                        ]).map(t => (
                            <button
                                key={t.key}
                                onClick={() => setTab(t.key)}
                                className={`flex items-center gap-2 px-4 py-2.5 rounded-lg text-xs font-semibold transition-colors ${
                                    tab === t.key
                                        ? 'bg-panel-surface text-panel-heading border border-panel-border'
                                        : 'text-panel-muted hover:text-panel-heading hover:bg-panel-hover'
                                }`}
                            >
                                <t.icon size={14} />
                                {t.label}
                            </button>
                        ))}
                    </div>
                </div>
            </div>

            <div className="space-y-5">

                {/* ── Success / Error banner ── */}
                <AnimatePresence>
                    {sendResult && (
                        <motion.div
                            initial={{ opacity: 0, y: -10 }}
                            animate={{ opacity: 1, y: 0 }}
                            exit={{ opacity: 0, y: -10 }}
                            className={`flex items-center gap-3 px-5 py-4 rounded-xl border ${
                                sendResult.ok
                                    ? 'bg-panel-accent-soft border-panel-border-strong text-panel-accent'
                                    : 'bg-panel-badge border-panel-border text-panel-retard'
                            }`}
                        >
                            {sendResult.ok ? <CheckCircle2 size={18} /> : <AlertCircle size={18} />}
                            <span className="text-sm font-semibold">{sendResult.msg}</span>
                        </motion.div>
                    )}
                </AnimatePresence>

                {/* ═══════════════════════════════════ */}
                {/* TAB: COMPOSE                       */}
                {/* ═══════════════════════════════════ */}
                {tab === 'compose' && (
                    <motion.div
                        initial={{ opacity: 0, y: 8 }}
                        animate={{ opacity: 1, y: 0 }}
                        className="bg-panel-surface rounded-2xl border border-panel-border shadow-sm overflow-hidden"
                    >
                        {/* ── Toolbar ── */}
                        <div className="px-6 py-4 border-b border-panel-border flex items-center justify-between bg-panel-alt">
                            <div className="flex items-center gap-2.5">
                                <div className="w-2 h-2 rounded-full bg-panel-ok" />
                                <span className="text-sm font-semibold text-panel-heading">Nouveau message</span>
                            </div>
                            <div className="flex items-center gap-2">
                                <button
                                    onClick={() => setShowTemplates(!showTemplates)}
                                    className={`flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors border ${
                                        showTemplates
                                            ? 'bg-panel-badge border-panel-border-strong text-panel-accent'
                                            : 'bg-panel-surface border-panel-border text-panel-muted hover:text-panel-heading hover:border-panel-border'
                                    }`}
                                >
                                    <Sparkles size={13} />
                                    Modèles
                                </button>
                                <button
                                    onClick={() => setShowPreview(!showPreview)}
                                    className={`flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors border ${
                                        showPreview
                                            ? 'bg-panel-surface border-panel-border text-panel-heading'
                                            : 'bg-panel-surface border-panel-border text-panel-muted hover:text-panel-heading hover:border-panel-border'
                                    }`}
                                >
                                    <Eye size={13} />
                                    Aperçu
                                </button>
                                <button
                                    onClick={handleClear}
                                    className="p-2 rounded-lg bg-panel-surface border border-panel-border text-panel-muted hover:text-panel-retard hover:border-panel-border transition-colors"
                                    title="Tout effacer"
                                >
                                    <Trash2 size={13} />
                                </button>
                            </div>
                        </div>

                        {/* ── Quick Templates dropdown ── */}
                        <AnimatePresence>
                            {showTemplates && (
                                <motion.div
                                    initial={{ height: 0, opacity: 0 }}
                                    animate={{ height: 'auto', opacity: 1 }}
                                    exit={{ height: 0, opacity: 0 }}
                                    className="overflow-hidden border-b border-panel-border"
                                >
                                    <div className="p-5 bg-panel-alt grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                                        {EMAIL_TEMPLATES.map(tpl => (
                                            <button
                                                key={tpl.id}
                                                onClick={() => applyTemplate(tpl)}
                                                className="text-left p-4 rounded-xl bg-panel-surface border border-panel-border hover:border-panel-border-strong hover:shadow-md transition-colors group"
                                            >
                                                <div className="flex items-center gap-2.5 mb-2">
                                                    <span className="text-xs font-semibold text-panel-heading">{tpl.name}</span>
                                                </div>
                                                <p className="text-xs text-panel-muted line-clamp-2 leading-relaxed">{tpl.subject}</p>
                                            </button>
                                        ))}
                                    </div>
                                </motion.div>
                            )}
                        </AnimatePresence>

                        <div className="divide-y divide-panel-border">
                            {/* ── Destinataire ── */}
                            <div className="relative px-6 py-3 flex items-center gap-3" ref={contactPickerRef}>
                                <label className="text-xs font-semibold text-panel-muted w-10 flex-shrink-0">À :</label>
                                <div className="flex-1 relative">
                                    <div className="flex items-center gap-2">
                                        {toName && (
                                            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-panel-accent-soft text-panel-accent text-xs font-semibold border border-panel-border-strong">
                                                <User size={11} />
                                                {toName}
                                                <button onClick={() => { setToEmail(''); setToName('') }} className="ml-1 hover:text-panel-retard transition-colors" aria-label="Retirer le destinataire">
                                                    <X size={11} />
                                                </button>
                                            </span>
                                        )}
                                        <input
                                            type="text"
                                            value={toName ? '' : toEmail}
                                            onChange={e => {
                                                setToEmail(e.target.value)
                                                setContactSearch(e.target.value)
                                                setShowContactPicker(true)
                                                if (toName) setToName('')
                                            }}
                                            onFocus={() => { if (!toName) setShowContactPicker(true) }}
                                            placeholder={toName ? '' : 'Saisir un email ou rechercher un contact...'}
                                            className="flex-1 bg-transparent text-panel-heading text-sm focus:outline-none placeholder:text-panel-faint"
                                        />
                                    </div>
                                </div>
                                <button
                                    onClick={() => setShowContactPicker(!showContactPicker)}
                                    className="p-2 rounded-lg text-panel-muted hover:text-panel-accent hover:bg-panel-hover transition-colors"
                                    title="Carnet de contacts"
                                >
                                    <Search size={15} />
                                </button>

                                {/* Contact picker dropdown */}
                                <AnimatePresence>
                                    {showContactPicker && filteredContacts.length > 0 && (
                                        <motion.div
                                            initial={{ opacity: 0, y: -4, scale: 0.98 }}
                                            animate={{ opacity: 1, y: 0, scale: 1 }}
                                            exit={{ opacity: 0, y: -4, scale: 0.98 }}
                                            className="absolute z-50 top-full left-12 right-12 mt-1 bg-panel-surface border border-panel-border rounded-xl shadow-xl overflow-hidden max-h-[260px] overflow-y-auto"
                                        >
                                            <div className="px-4 py-2.5 bg-panel-alt border-b border-panel-border">
                                                <p className="text-xs font-semibold text-panel-muted  ">Contacts</p>
                                            </div>
                                            {filteredContacts.map(c => (
                                                <button
                                                    key={c.id}
                                                    onClick={() => selectContact(c)}
                                                    className="w-full flex items-center gap-3 px-4 py-3 hover:bg-panel-hover transition-colors text-left border-b border-panel-border last:border-b-0"
                                                >
                                                    <div className="w-8 h-8 rounded-full flex items-center justify-center flex-shrink-0" style={{ backgroundColor: 'var(--panel-badge-bg)' }}>
                                                        <span className="text-xs font-medium" style={{ color: 'var(--panel-text-heading)' }}>
                                                            {(c.prenom[0] || c.nom[0] || '?').toUpperCase()}
                                                        </span>
                                                    </div>
                                                    <div className="flex-1 min-w-0">
                                                        <p className="text-sm font-semibold text-panel-heading truncate">{c.prenom} {c.nom}</p>
                                                        <p className="text-xs text-panel-muted truncate">{c.email}</p>
                                                    </div>
                                                    <span className={`text-xs font-medium first-letter:uppercase px-2 py-0.5 rounded-md ${
                                                        c.type === 'client' ? 'bg-panel-accent-soft text-panel-accent' :
                                                        c.type === 'lead' ? 'bg-panel-badge text-panel-accent' :
                                                        'bg-panel-surface text-panel-heading'
                                                    }`}>
                                                        {c.type}
                                                    </span>
                                                </button>
                                            ))}
                                        </motion.div>
                                    )}
                                </AnimatePresence>
                            </div>

                            {/* ── Objet ── */}
                            <div className="px-6 py-3 flex items-center gap-3">
                                <label className="text-xs font-semibold text-panel-muted w-10 flex-shrink-0">Objet :</label>
                                <input aria-label="Objet"
                                    type="text"
                                    value={subject}
                                    onChange={e => setSubject(e.target.value)}
                                    placeholder="Objet de votre email..."
                                    className="flex-1 bg-transparent text-panel-heading text-sm font-medium focus:outline-none placeholder:text-panel-faint"
                                />
                            </div>

                            {/* ── Barre d'outils éditeur ── */}
                            <div className="px-4 py-2 flex flex-wrap items-center gap-0.5 bg-panel-alt">
                                {[
                                    { icon: Bold, cmd: 'bold', tip: 'Gras' },
                                    { icon: Italic, cmd: 'italic', tip: 'Italique' },
                                    { icon: Underline, cmd: 'underline', tip: 'Souligné' },
                                ].map(btn => (
                                    <button
                                        key={btn.cmd}
                                        onClick={() => execCmd(btn.cmd)}
                                        title={btn.tip}
                                        className="p-2 rounded-md text-panel-muted hover:text-panel-heading hover:bg-panel-surface transition-colors"
                                    >
                                        <btn.icon size={15} />
                                    </button>
                                ))}
                                <div className="w-px h-5 bg-panel-surface mx-1" />
                                {[
                                    { icon: List, cmd: 'insertUnorderedList', tip: 'Liste à puces' },
                                    { icon: ListOrdered, cmd: 'insertOrderedList', tip: 'Liste numérotée' },
                                ].map(btn => (
                                    <button
                                        key={btn.cmd}
                                        onClick={() => execCmd(btn.cmd)}
                                        title={btn.tip}
                                        className="p-2 rounded-md text-panel-muted hover:text-panel-heading hover:bg-panel-surface transition-colors"
                                    >
                                        <btn.icon size={15} />
                                    </button>
                                ))}
                                <div className="w-px h-5 bg-panel-surface mx-1" />
                                <button onClick={() => execCmd('justifyLeft')} title="Aligner à gauche" className="p-2 rounded-md text-panel-muted hover:text-panel-heading hover:bg-panel-surface transition-colors">
                                    <AlignLeft size={15} />
                                </button>
                                <button onClick={() => execCmd('justifyCenter')} title="Centrer" className="p-2 rounded-md text-panel-muted hover:text-panel-heading hover:bg-panel-surface transition-colors">
                                    <AlignCenter size={15} />
                                </button>
                                <div className="w-px h-5 bg-panel-surface mx-1" />
                                <button onClick={insertLink} title="Insérer un lien" className="p-2 rounded-md text-panel-muted hover:text-panel-heading hover:bg-panel-surface transition-colors">
                                    <Link2 size={15} />
                                </button>
                                <button
                                    onClick={() => { const url = prompt('URL de l\'image :'); if (url) execCmd('insertImage', url) }}
                                    title="Insérer une image par URL"
                                    className="p-2 rounded-md text-panel-muted hover:text-panel-heading hover:bg-panel-surface transition-colors"
                                >
                                    <Image size={15} />
                                </button>
                                <div className="w-px h-5 bg-panel-surface mx-1" />
                                {/* Joindre fichiers (tous types) */}
                                <button
                                    onClick={() => fileInputRef.current?.click()}
                                    title="Joindre des fichiers (PDF, Word, Excel, ZIP, images, etc.)"
                                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold text-panel-heading bg-panel-surface hover:bg-panel-hover hover:text-panel-accent transition-colors"
                                >
                                    <Paperclip size={13} />
                                    Joindre fichiers
                                </button>
                                <input
                                    ref={fileInputRef}
                                    type="file"
                                    multiple
                                    onChange={handleFileUpload}
                                    className="hidden"
                                    aria-hidden="true"
                                />
                                {/* Ameliorer avec l'IA */}
                                <button
                                    onClick={handleEnhanceWithAI}
                                    disabled={enhancing}
                                    title="Améliorer le brouillon avec l'IA (Groq)"
                                    className="flex items-center gap-1.5 rounded-md border border-panel-border bg-panel-surface px-3 py-1.5 text-xs font-medium text-panel-heading transition-colors hover:bg-panel-hover disabled:opacity-50"
                                >
                                    {enhancing
                                        ? <RefreshCw size={13} className="animate-spin" />
                                        : <Wand2 size={13} />
                                    }
                                    {enhancing ? 'Amélioration...' : 'Améliorer avec IA'}
                                </button>
                                <div className="flex-1" />
                                <span className="text-xs text-panel-muted font-mono pr-1">
                                    {(editorRef.current?.innerText || '').length} car.
                                </span>
                            </div>
                        </div>

                        {/* ── Zone de rédaction ── */}
                        <div
                            ref={editorRef}
                            contentEditable
                            onInput={syncEditorContent}
                            onBlur={syncEditorContent}
                            data-placeholder="Rédigez votre message ici..."
                            className="min-h-[320px] max-h-[520px] overflow-y-auto px-6 py-5 text-panel-heading text-sm leading-[1.8] focus:outline-none
                                [&:empty]:before:content-[attr(data-placeholder)] [&:empty]:before:text-panel-faint [&:empty]:before:pointer-events-none
                                [&_a]:text-panel-accent [&_a]:underline [&_a]:font-medium
                                [&_ul]:list-disc [&_ul]:pl-6 [&_ul]:my-2
                                [&_ol]:list-decimal [&_ol]:pl-6 [&_ol]:my-2
                                [&_li]:my-1
                                [&_p]:my-2
                                [&_strong]:font-medium
                                [&_em]:italic
                                [&_u]:underline
                                [&_h2]:text-lg [&_h2]:font-medium [&_h2]:text-panel-heading [&_h2]:my-3
                                [&_h3]:text-base [&_h3]:font-medium [&_h3]:text-panel-heading [&_h3]:my-2
                                [&_img]:max-w-full [&_img]:rounded-lg [&_img]:my-3"
                            suppressContentEditableWarning
                        />

                        {/* ── Signature automatique ── */}
                        <div className="px-6 py-3 border-t border-panel-border bg-panel-alt">
                            <div className="flex items-start gap-3">
                                <div className="w-px h-10 bg-panel-accent-soft mt-1" />
                                <div className="text-xs text-panel-muted leading-relaxed">
                                    <p className="font-semibold text-panel-heading">Retour Gagnant Bénin</p>
                                    <p>Haie-Vive Cocotiers, Cotonou, Bénin</p>
                                    <p>+229 01 60 32 21 21 · contact@retourgagnantbenin.bj</p>
                                </div>
                            </div>
                        </div>

                        {/* ── Aperçu live ── */}
                        <AnimatePresence>
                            {showPreview && bodyHtml && (
                                <motion.div
                                    initial={{ height: 0, opacity: 0 }}
                                    animate={{ height: 'auto', opacity: 1 }}
                                    exit={{ height: 0, opacity: 0 }}
                                    className="overflow-hidden border-t border-panel-border"
                                >
                                    <div className="px-6 py-3 bg-panel-alt border-b border-panel-border flex items-center gap-2">
                                        <Eye size={13} className="text-panel-muted" />
                                        <span className="text-xs font-medium text-panel-heading">Aperçu : tel que reçu par le destinataire</span>
                                    </div>
                                    <div className="flex justify-center bg-panel-alt p-4 md:p-10">
                                        <div className="w-full max-w-[620px] bg-white rounded-[20px] overflow-hidden border border-panel-border" style={{ boxShadow: '0 20px 60px rgba(27,42,74,0.10), 0 4px 16px rgba(27,42,74,0.05)' }}>
                                            {/* Bande tricolore top */}
                                            <div className="h-[5px]" style={{ background: 'linear-gradient(90deg, #008751 0%, #008751 33%, #FCD116 33%, #FCD116 66%, #E8112D 66%, #E8112D 100%)' }} />
                                            {/* Header blanc : Logo à gauche + RETOUR GAGNANT / BÉNIN à droite */}
                                            <div className="bg-white" style={{ padding: '44px 44px 36px' }}>
                                                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 0 }}>
                                                    {/* Colonne gauche : Logo libre, grand */}
                                                    <div style={{ paddingRight: 26, display: 'flex', alignItems: 'center' }}>
                                                        <img
                                                            src="/assets/logo.png"
                                                            alt="Retour Gagnant Bénin"
                                                            width={120}
                                                            height={120}
                                                            style={{ display: 'block', maxWidth: 120, height: 'auto', border: 0 }}
                                                        />
                                                    </div>
                                                    {/* Séparateur or vertical */}
                                                    {/* Colonne droite : RETOUR GAGNANT + BÉNIN + tagline */}
                                                    <div style={{ borderLeft: '1px solid rgba(201,168,76,0.25)', paddingLeft: 26, textAlign: 'left' }}>
                                                        {/* RETOUR GAGNANT : ligne 1 */}
                                                        <h1
                                                            className="text-[28px] leading-[34px] font-medium tracking-[-0.01em] text-panel-heading m-0"
                                                            style={{
                                                                margin: 0,
                                                                fontSize: 30, fontWeight: 900, letterSpacing: '2px', lineHeight: 1,
                                                                fontFamily: "'Playfair Display', Georgia, serif",
                                                                whiteSpace: 'nowrap',
                                                            }}
                                                        >
                                                            <span style={{ color: '#008751', textShadow: '0 2px 18px rgba(0,135,81,0.22)' }}>Retour</span>
                                                            <span style={{ color: '#E6B800', textShadow: '0 2px 18px rgba(252,209,22,0.32)', marginLeft: 8 }}>Gagnant</span>
                                                        </h1>
                                                        {/* BÉNIN : ligne 2, aligné sous RETOUR */}
                                                        <div style={{ marginTop: 9 }}>
                                                            <span
                                                                style={{
                                                                    display: 'inline-block',
                                                                    fontSize: 22, fontWeight: 900, letterSpacing: '12px',
                                                                    color: '#E8112D', textShadow: '0 2px 16px rgba(232,17,45,0.28)',
                                                                    fontFamily: "'Playfair Display', Georgia, serif",
                                                                    paddingLeft: 12,
                                                                }}
                                                            >
                                                                BÉNIN
                                                            </span>
                                                        </div>
                                                        {/* Tagline */}
                                                        <p style={{ margin: '10px 0 0', fontSize: 9, color: '#C9A84C', letterSpacing: '3.5px', textTransform: 'uppercase', fontWeight: 700 }}>
                                                            Tradition · Modernité · Excellence
                                                        </p>
                                                    </div>
                                                </div>
                                                {/* Accent or centré sous le bloc */}
                                                <div style={{ margin: '28px auto 0', height: 2, width: 140, background: 'linear-gradient(90deg, transparent, #C9A84C, transparent)' }} />
                                            </div>
                                            {/* Corps */}
                                            <div
                                                className="px-11 pt-6 pb-10 bg-white text-[#1B2A4A] text-[14.5px] leading-[1.8]
                                                    [&_a]:text-[#008751] [&_a]:font-semibold [&_a]:underline
                                                    [&_ul]:list-disc [&_ul]:pl-6 [&_ul]:my-2
                                                    [&_ol]:list-decimal [&_ol]:pl-6 [&_ol]:my-2
                                                    [&_strong]:font-medium [&_strong]:text-[#1B2A4A]
                                                    [&_p]:my-2"
                                                style={{ fontFamily: "'Segoe UI', Tahoma, Geneva, Verdana, sans-serif" }}
                                                dangerouslySetInnerHTML={{ __html: bodyHtml }}
                                            />
                                            {/* Séparateur ornement */}
                                            <div className="px-11 flex items-center gap-3 bg-white">
                                                <div className="flex-1 h-px" style={{ background: 'linear-gradient(90deg, transparent, rgba(201,168,76,0.3), transparent)' }} />
                                                <div className="w-1.5 h-1.5 rounded-full" style={{ background: '#C9A84C', boxShadow: '0 0 10px rgba(201,168,76,0.5)' }} />
                                                <div className="flex-1 h-px" style={{ background: 'linear-gradient(90deg, transparent, rgba(201,168,76,0.3), transparent)' }} />
                                            </div>
                                            {/* Footer blanc */}
                                            <div className="px-11 pt-7 pb-7 text-center bg-white">
                                                <p className="text-xs text-[#525252] font-semibold">Cet email vous a été envoyé par un conseiller de Retour Gagnant Bénin.</p>
                                                <p className="text-xs text-[#525252] mt-1.5">
                                                    Pour répondre : <a href="mailto:contact@retourgagnantbenin.bj" className="text-[#00703f] font-medium" style={{ borderBottom: '1px solid rgba(0,135,81,0.3)' }}>contact@retourgagnantbenin.bj</a>
                                                </p>
                                                <div className="flex justify-center items-center mt-4 mb-3.5">
                                                    <div style={{ width: 28, height: 3, background: '#008751', borderRadius: '2px 0 0 2px' }} />
                                                    <div style={{ width: 28, height: 3, background: '#FCD116' }} />
                                                    <div style={{ width: 28, height: 3, background: '#E8112D', borderRadius: '0 2px 2px 0' }} />
                                                </div>
                                                <p className="text-xs text-[#525252] font-semibold ">&copy; {new Date().getFullYear()} Retour Gagnant Bénin : Tradition, Modernité, Excellence</p>
                                            </div>
                                            {/* Bande basse */}
                                            <div className="h-[5px]" style={{ background: 'linear-gradient(90deg, #008751 0%, #008751 33%, #FCD116 33%, #FCD116 66%, #E8112D 66%, #E8112D 100%)' }} />
                                        </div>
                                    </div>
                                </motion.div>
                            )}
                        </AnimatePresence>

                        {/* ── Liste des pièces jointes ── */}
                        {attachments.length > 0 && (
                            <div className="px-6 py-3 border-t border-panel-border bg-panel-alt">
                                <div className="flex items-center justify-between mb-2">
                                    <p className="text-xs font-semibold text-panel-muted   flex items-center gap-1.5">
                                        <Paperclip size={11} />
                                        {attachments.length} pièce{attachments.length > 1 ? 's' : ''} jointe{attachments.length > 1 ? 's' : ''}
                                    </p>
                                    <p className="text-xs text-panel-muted font-mono">
                                        {formatFileSize(attachments.reduce((acc, a) => acc + a.size, 0))} / {formatFileSize(MAX_ATTACHMENT_TOTAL_BYTES)}
                                    </p>
                                </div>
                                <div className="flex flex-wrap gap-2">
                                    {attachments.map(a => (
                                        <div
                                            key={a.id}
                                            className="group flex items-center gap-2 px-3 py-2 rounded-lg bg-panel-surface border border-panel-border hover:border-panel-border-strong transition-colors max-w-xs"
                                        >
                                            <div className="w-7 h-7 rounded-md bg-panel-accent-soft flex items-center justify-center flex-shrink-0">
                                                <FileText size={13} className="text-panel-accent" />
                                            </div>
                                            <div className="flex-1 min-w-0">
                                                <p className="text-xs font-semibold text-panel-heading truncate" title={a.filename}>
                                                    {a.filename}
                                                </p>
                                                <p className="text-xs text-panel-muted">{formatFileSize(a.size)}</p>
                                            </div>
                                            <button
                                                onClick={() => removeAttachment(a.id)}
                                                title="Retirer"
                                                className="p-1 rounded hover:bg-panel-hover text-panel-muted hover:text-panel-retard transition-colors"
                                            >
                                                <X size={12} />
                                            </button>
                                        </div>
                                    ))}
                                </div>
                            </div>
                        )}

                        {/* ── Boutons d'action ── */}
                        <div className="px-6 py-4 border-t border-panel-border bg-panel-alt flex items-center justify-between">
                            <p className="text-xs text-panel-muted">L&apos;email sera envoyé avec le template officiel Retour Gagnant Bénin</p>
                            <div className="flex items-center gap-3">
                                <button
                                    onClick={handleClear}
                                    className="flex items-center gap-2 px-4 py-2.5 rounded-lg bg-panel-surface border border-panel-border text-panel-muted hover:text-panel-retard hover:border-panel-border transition-colors text-xs font-semibold"
                                >
                                    <Trash2 size={13} />
                                    Annuler
                                </button>
                                <button
                                    onClick={handleSend}
                                    disabled={sending || !toEmail || !subject}
                                    className="flex items-center gap-2 rounded-lg bg-panel-action px-6 py-2.5 text-sm font-medium text-panel-on-action transition-colors hover:bg-panel-action-hover disabled:cursor-not-allowed disabled:opacity-40"
                                >
                                    {sending ? <RefreshCw size={15} className="animate-spin" /> : <Send size={15} />}
                                    {sending ? 'Envoi...' : 'Envoyer'}
                                </button>
                            </div>
                        </div>
                    </motion.div>
                )}

                {/* ═══════════════════════════════════ */}
                {/* TAB: SENT EMAILS                   */}
                {/* ═══════════════════════════════════ */}
                {tab === 'sent' && (
                    <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="bg-panel-surface rounded-2xl border border-panel-border shadow-sm overflow-hidden">
                        <div className="px-6 py-4 border-b border-panel-border bg-panel-alt flex items-center justify-between">
                            <div className="flex items-center gap-2.5">
                                <Inbox size={15} className="text-panel-heading" />
                                <span className="text-sm font-semibold text-panel-heading">Emails envoyés</span>
                            </div>
                            <span className="text-xs text-panel-muted font-semibold bg-panel-surface px-2.5 py-1 rounded-md">{sentEmails.length}</span>
                        </div>
                        {sentEmails.length === 0 ? (
                            <div className="p-16 text-center">
                                <div className="w-16 h-16 rounded-2xl bg-panel-surface flex items-center justify-center mx-auto mb-4">
                                    <Send size={24} className="text-panel-faint" />
                                </div>
                                <p className="text-sm text-panel-muted font-semibold">Aucun email envoyé</p>
                                <p className="text-xs text-panel-muted mt-1">Vos emails envoyés apparaîtront ici.</p>
                            </div>
                        ) : (
                            <div className="divide-y divide-panel-border">
                                {sentEmails.map(email => (
                                    <div key={email.id} className="px-6 py-4 hover:bg-panel-hover transition-colors cursor-default">
                                        <div className="flex items-start gap-4">
                                            <div className={`w-9 h-9 rounded-full flex items-center justify-center flex-shrink-0 mt-0.5 ${
                                                email.status === 'sent' ? 'bg-panel-accent-soft' : 'bg-panel-badge'
                                            }`}>
                                                {email.status === 'sent'
                                                    ? <CheckCircle2 size={15} className="text-panel-accent" />
                                                    : <AlertCircle size={15} className="text-panel-retard" />
                                                }
                                            </div>
                                            <div className="flex-1 min-w-0">
                                                <div className="flex items-center justify-between gap-3">
                                                    <p className="text-sm font-semibold text-panel-heading truncate">{email.to_email}</p>
                                                    <div className="flex items-center gap-2 flex-shrink-0">
                                                        <span className={`text-xs font-medium px-2 py-0.5 rounded ${
                                                            email.status === 'sent'
                                                                ? 'bg-panel-accent-soft text-panel-accent'
                                                                : 'bg-panel-badge text-panel-retard'
                                                        }`}>
                                                            {email.status === 'sent' ? 'Envoyé' : 'Erreur'}
                                                        </span>
                                                        <span className="text-xs text-panel-muted flex items-center gap-1">
                                                            <Clock size={10} />
                                                            {email.created_at && !isNaN(new Date(email.created_at).getTime()) ? new Date(email.created_at).toLocaleString('fr-FR', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }) : '-'}
                                                        </span>
                                                    </div>
                                                </div>
                                                <p className="text-xs text-panel-muted mt-1">{email.subject}</p>
                                            </div>
                                        </div>
                                    </div>
                                ))}
                            </div>
                        )}
                    </motion.div>
                )}

                {/* ═══════════════════════════════════ */}
                {/* TAB: TEMPLATES                     */}
                {/* ═══════════════════════════════════ */}
                {tab === 'templates' && (
                    <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="space-y-4">
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                            {EMAIL_TEMPLATES.map(tpl => (
                                <div key={tpl.id} className="bg-panel-surface rounded-2xl border border-panel-border shadow-sm overflow-hidden hover:shadow-md transition-colors">
                                    <div className="p-5 border-b border-panel-border">
                                        <div className="flex items-center justify-between">
                                            <div className="flex items-center gap-3">
                                                <div>
                                                    <h3 className="text-sm font-semibold text-panel-heading">{tpl.name}</h3>
                                                    <p className="text-xs text-panel-muted mt-0.5">{tpl.subject}</p>
                                                </div>
                                            </div>
                                            <button
                                                onClick={() => { applyTemplate(tpl); setTab('compose') }}
                                                className="flex items-center gap-1.5 rounded-lg border border-panel-border bg-panel-surface px-3.5 py-2 text-xs font-medium text-panel-heading transition-colors hover:bg-panel-hover"
                                            >
                                                <Edit3 size={12} />
                                                Utiliser
                                            </button>
                                        </div>
                                    </div>
                                    <div className="p-5 relative">
                                        <div className="rounded-lg border border-panel-border overflow-hidden">
                                            <div className="h-[3px]" style={{ background: `linear-gradient(90deg, #008751 33%, #FCD116 33%, #FCD116 66%, #E8112D 66%)` }} />
                                            <div
                                                className="p-4 bg-white text-[#171717] text-xs leading-relaxed max-h-[130px] overflow-hidden
                                                    [&_ul]:list-disc [&_ul]:pl-4
                                                    [&_ol]:list-decimal [&_ol]:pl-4
                                                    [&_strong]:font-medium
                                                    [&_p]:my-1"
                                                dangerouslySetInnerHTML={{ __html: tpl.body }}
                                            />
                                        </div>
                                        {/* Fade overlay */}
                                    </div>
                                </div>
                            ))}
                        </div>
                    </motion.div>
                )}
            </div>

        </div>
    )
}
