'use client'

import { useTranslation, T } from '@/lib/translation';
import { useState, useEffect } from 'react'
import { motion } from 'framer-motion'
import { supabase } from '@/lib/supabase'
import { deposerPieceNationalite } from '@/lib/nationality-upload'
import { Globe as Globe2, CheckCircle as CheckCircle2, Download, Envelope as Mail, MagnifyingGlass as Search, CaretDown as ChevronDown, CaretUp as ChevronUp, MapPin, ArrowSquareOut as ExternalLink, Check, CircleNotch as Loader2, Eye, Pencil, Trash as Trash2, X, FileText, Image as ImageIcon, ArrowCounterClockwise as RotateCcw, Copy, FilePlus, PaperPlaneTilt as Send, Plus, CloudArrowUp as UploadCloud, ClipboardText as ClipboardList, MagicWand as Wand2, PencilLine as PenLine, ArrowLeft, Bank as Landmark, Swap as Replace, Certificate, Path } from '@phosphor-icons/react';
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { chargerDocSlots, DOC_SLOTS_DEFAUT, type DocSlot } from '@/lib/nationality-docs'
import RattacherFacture from '@/components/admin/RattacherFacture'
import { BadgeMyafro, FiltreMyafroChips, PanneauMyafro, useEnregistrementsMyafro, type FiltreMyafro } from '@/components/admin/EnregistrementMyafro'
import { formatMontant } from '@/lib/currency-format'
import PreuveAfroEditeur from '@/components/admin/PreuveAfroEditeur'
import SuiviClientPanneau from '@/components/admin/SuiviClientPanneau'
import { statutNationalite, nationalitePayee, NATIONALITE_STATUTS_EDITABLES } from '@/lib/constants/statuts'
import { annoncer, confirmer } from '@/components/panel/Retours'
import { pluriel } from '@/lib/utils'

interface Application {
    id: string; application_ref: string; status: string
    nom: string; prenom: string; email: string; telephone: string
    genre: string; date_naissance: string; pays_naissance: string; ville_naissance: string
    pays_residence: string; nationalite: string; adresse_residence: string; profession: string
    demande_depuis_benin: boolean
    type_document_identite: string; numero_document: string; date_expiration_document: string
    pays_delivrance: string; lieu_delivrance: string; autorite_delivrance: string
    pere_nom: string; pere_prenom: string; pere_date_naissance: string
    mere_nom: string; mere_prenom: string; mere_date_naissance: string
    afro_descendant_description: string
    ancestor1_nom: string; ancestor1_prenom: string; ancestor1_lien_parente: string
    ancestor1_nationalite: string; ancestor1_pays_residence: string; ancestor1_vivant: boolean
    ancestor2_nom: string; ancestor2_prenom: string; ancestor2_lien_parente: string; ancestor2_nationalite: string
    documents_uploaded: string[]
    created_at: string; submitted_at: string; assigned_agent: string; agent_notes: string
    amount: number; currency: string; payment_status: string; payment_method: string; payment_ref: string
    recherche_ancestrale_payee?: boolean
    recherche_ancestrale_montant?: number
    recherche_ancestrale_devise?: string
}

/* Champ du formulaire de création. Extrait pour que les cinquante champs du
   dossier officiel restent lisibles : sans lui, chaque champ pesait sept
   lignes de classes utilitaires et la structure disparaissait. */
function ChampCreation({
    c, l, type = 'text', requis, options, form, maj,
}: {
    c: string
    l: string
    type?: string
    requis?: boolean
    /** Rendu en liste déroulante quand des valeurs sont imposées. */
    options?: string[]
    form: Record<string, string>
    maj: (champ: string, valeur: string) => void
}) {
    const classe = 'mt-1 w-full bg-panel-alt border border-panel-border rounded-xl px-3 py-2.5 text-sm text-panel-heading focus:outline-none focus:border-panel-accent transition-colors'
    return (
        <label className="block">
            <span className="text-xs font-medium text-panel-muted">
                {l}{requis && <span className="text-panel-retard"> *</span>}
            </span>
            {options ? (
                <select value={form[c] ?? ''} onChange={e => maj(c, e.target.value)} className={classe}>
                    {options.map(o => <option key={o} value={o}>{o === '' ? '—' : o}</option>)}
                </select>
            ) : (
                <input type={type} value={form[c] ?? ''} onChange={e => maj(c, e.target.value)} className={classe} />
            )}
        </label>
    )
}

// `color` = pastille de statut (badge). `solid` = bouton d'action plein, à fort
// contraste, lisible en thème clair ET sombre (l'ancien bg-X/20 + text-X-400
// était illisible sur fond clair).
// Libellés/pastilles : référence unique lib/constants/statuts. `solid` reste
// local (boutons d'action pleins, lisibles en thème clair ET sombre).
const SOLID: Record<string, string> = {
    brouillon: 'bg-panel-badge hover:bg-panel-hover text-panel-heading',
    soumis: 'bg-panel-action hover:bg-panel-action-hover text-panel-on-action',
    en_traitement: 'bg-panel-action hover:bg-panel-action-hover text-panel-on-action',
    verification: 'bg-panel-action hover:bg-panel-action-hover text-panel-on-action',
    approuve: 'bg-panel-action hover:bg-panel-action-hover text-panel-on-action',
    rejete: 'bg-[var(--panel-danger)] hover:bg-[var(--panel-danger)] text-panel-on-action',
}
// Avant : un statut hors liste (revue_myafro, valeur inattendue) s'affichait « Soumis ».
const statut = (v?: string | null) => {
    const d = statutNationalite(v)
    return { label: d.label, color: d.badge, solid: SOLID[d.value] || 'bg-panel-badge hover:bg-panel-hover text-panel-heading' }
}

// Statut de paiement « payé » : référence unique (tolère accents/webhooks).
const isPaidStatus = nationalitePayee

/* Un dossier ouvert par code d'invitation (ou réglé « manuel » sans pièce) est
   marqué payé pour que le client avance — mais AUCUNE facture n'a été émise.
   Tant qu'une facture réelle ne lui est pas rattachée, il n'est pas prouvé :
   ni « payé » à l'écran, ni dans le total encaissé. */
const MOYENS_A_JUSTIFIER = ['invitation', 'manuel']
const doitEtreJustifie = (a: { payment_method?: string | null; payment_ref?: string | null }) =>
    MOYENS_A_JUSTIFIER.includes(String(a.payment_method || '').toLowerCase())
    // Récap MyAfro prépayé : la référence porte déjà sa facture.
    && !String(a.payment_ref || '').startsWith('facture_')

interface Justificatif { id: string; numero: string; total: number; currency: string | null; status: string | null }

export default function AdminNationalitePage() {
    const { t } = useTranslation();
    const depuisAgent = usePathname()?.startsWith('/agent') ?? false
    const [apps, setApps] = useState<Application[]>([])
    const [loading, setLoading] = useState(true)
    const [filter, setFilter] = useState('all')
    const [expanded, setExpanded] = useState<string | null>(null)
    const [search, setSearch] = useState('')

    const fetchApps = async () => {
        let q = supabase.from('nationality_applications').select('*').order('created_at', { ascending: false })
        // Les dossiers MyAfroOrigins en attente de revue vivent dans /admin/documents
        // jusqu'à leur approbation (qui les bascule en statut 'soumis').
        if (filter !== 'all') q = q.eq('status', filter)
        else q = q.neq('status', 'revue_myafro')
        // Virgule/parenthèses cassent la syntaxe du filtre .or() PostgREST (liste vide, sans message).
        const s = search.replace(/[,()%*]/g, ' ').trim()
        if (s) q = q.or(`nom.ilike.%${s}\u202f%,prenom.ilike.%${s}\u202f%,email.ilike.%${s}\u202f%,application_ref.ilike.%${s}\u202f%`)
        const { data, error } = await q
        if (error) annoncer(`Chargement des dossiers impossible : ${error.message}`)
        const liste = (data || []) as Application[]
        setApps(liste)
        setLoading(false)
        chargerJustificatifs(liste)
    }

    // ── Justificatifs de paiement (dossiers par invitation / manuels) ──
    const [justifs, setJustifs] = useState<Record<string, Justificatif>>({})
    const [justifsCharges, setJustifsCharges] = useState(false)
    const [justifApp, setJustifApp] = useState<Application | null>(null)
    const [detachEnCours, setDetachEnCours] = useState<string | null>(null)
    const [seulementAJustifier, setSeulementAJustifier] = useState(false)

    const chargerJustificatifs = async (liste: Application[]) => {
        const refs = liste.filter(doitEtreJustifie).map(a => a.application_ref).filter(Boolean)
        if (!refs.length) { setJustifs({}); setJustifsCharges(true); return }
        try {
            const res = await fetch(`/api/admin/rattacher-facture?nature=nationalite&refs=${encodeURIComponent(refs.join(','))}`)
            const json = await res.json().catch(() => ({}))
            if (res.ok) setJustifs(json.liens || {})
        } finally { setJustifsCharges(true) }
    }

    /** null = rien à justifier (paiement en ligne) ; sinon la facture, ou false. */
    const justificatif = (a: Application): Justificatif | false | null =>
        doitEtreJustifie(a) && isPaidStatus(a.payment_status) ? (justifs[a.application_ref] || false) : null

    // ── Plateforme MyAfroOrigins : qui est transmis, qui est prêt à l'être ──
    const myafro = useEnregistrementsMyafro('nationalite')
    const [filtreMyafro, setFiltreMyafro] = useState<FiltreMyafro>('tous')
    /** Prêt à transmettre : paiement prouvé, demande en cours, pas encore enregistrée sur la plateforme. */
    const aTransmettreMyafro = (a: Application) =>
        !myafro.parDossier[a.id] && isPaidStatus(a.payment_status) && justificatif(a) !== false
        && ['soumis', 'en_traitement', 'verification', 'approuve'].includes(a.status)

    const detacherJustificatif = async (a: Application) => {
        const j = justifs[a.application_ref]
        if (!j || !await confirmer(`Détacher la facture ${j.numero} du dossier ${a.application_ref} ? Le paiement redeviendra « à justifier ».`)) return
        setDetachEnCours(a.id)
        try {
            const res = await fetch(`/api/admin/rattacher-facture?nature=nationalite&id=${encodeURIComponent(a.id)}`, { method: 'DELETE' })
            const json = await res.json().catch(() => ({}))
            if (!res.ok) { annoncer(json.error || 'Détachement impossible.'); return }
            setJustifs(prev => { const n = { ...prev }; delete n[a.application_ref]; return n })
        } finally { setDetachEnCours(null) }
    }

    useEffect(() => { fetchApps() }, [filter, search])

    const updateStatus = async (id: string, status: string) => {
        // Côté serveur : le statut et le suivi client changent ensemble.
        const res = await fetch('/api/agent/nationalite/statut', {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ id, status }),
        })
        const json = await res.json().catch(() => ({}))
        if (!res.ok) annoncer(`Statut non enregistré : ${json.error || `erreur ${res.status}`}`)
        fetchApps()
    }

    const updateNotes = async (id: string, notes: string) => {
        // Sauvegarde au blur : sans ce contrôle, la note restait affichée comme enregistrée.
        const { error } = await supabase.from('nationality_applications').update({ agent_notes: notes }).eq('id', id)
        if (error) annoncer(`Note non enregistrée : ${error.message}`)
    }

    const [relanceState, setRelanceState] = useState<Record<string, 'sending' | 'sent' | 'error'>>({})

    // Envoie au client un lien sécurisé (dossier déjà payé). mode='docs' → écran
    // léger pièces seules ; mode='full' → formulaire complet pré-rempli.
    const sendRelance = async (id: string, mode: 'docs' | 'full' = 'docs') => {
        const stateKey = `${id}:${mode}`
        if (relanceState[stateKey] === 'sending') return
        setRelanceState(prev => ({ ...prev, [stateKey]: 'sending' }))
        try {
            const res = await fetch('/api/agent/nationalite/relance', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ id, mode }),
            })
            const data = await res.json()
            if (res.ok && data.success) {
                setRelanceState(prev => ({ ...prev, [stateKey]: 'sent' }))
            } else {
                setRelanceState(prev => ({ ...prev, [stateKey]: 'error' }))
                annoncer(data.error || 'Échec de l\'envoi de la relance.')
            }
        } catch {
            setRelanceState(prev => ({ ...prev, [stateKey]: 'error' }))
            annoncer('Erreur réseau lors de l\'envoi de la relance.')
        }
    }

    // Copie le lien de reprise (docs) dans le presse-papier → à envoyer par
    // WhatsApp si l'email ne passe pas.
    const [copiedId, setCopiedId] = useState<string | null>(null)
    const copyResumeLink = async (id: string) => {
        try {
            const res = await fetch('/api/agent/nationalite/resume-link', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ id, mode: 'docs' }),
            })
            const data = await res.json()
            if (res.ok && data.link) {
                try {
                    await navigator.clipboard.writeText(data.link)
                    setCopiedId(id)
                    setTimeout(() => setCopiedId(null), 2500)
                } catch {
                    // clipboard bloqué → on montre le lien à copier manuellement
                    prompt('Copiez le lien de reprise :', data.link)
                }
            } else {
                annoncer(data.error || 'Impossible de générer le lien.')
            }
        } catch {
            annoncer('Erreur réseau.')
        }
    }

    /*
     * Téléchargement du dossier complet en ZIP.
     *
     * Trois défauts corrigés ici, qui faisaient que « rien ne se passe » :
     *
     * 1. `URL.revokeObjectURL` était appelé JUSTE APRÈS `a.click()`. Le clic
     *    ne fait que déclencher le téléchargement, il ne l'attend pas : on
     *    invalidait donc l'URL avant que le navigateur ait fini de lire le
     *    blob. Sur un ZIP contenant les pièces d'identité : plusieurs Mo-*    le téléchargement était annulé. On libère maintenant après un
     *    délai, une fois la lecture engagée.
     *
     * 2. L'ancre n'était jamais insérée dans le document. Firefox ignore le
     *    clic programmatique sur un élément détaché.
     *
     * 3. `if (res.ok)` sans `else` : toute erreur : 401, 403, 500 : était
     *    avalée en silence. L'utilisateur ne pouvait pas distinguer un
     *    échec d'un bouton mort.
     */
    const [zipEnCours, setZipEnCours] = useState<string | null>(null)

    const downloadZip = async (id: string, ref: string) => {
        setZipEnCours(id)
        try {
            const res = await fetch(`/api/nationality/download?id=${id}`, {
                // La route vérifie la session : les cookies doivent suivre.
                credentials: 'same-origin',
            })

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
            if (blob.size === 0) {
                annoncer('Le dossier généré est vide. Signalez-le à la technique.')
                return
            }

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
        } finally {
            setZipEnCours(null)
        }
    }

    // ── Suppression d'une demande (+ fichiers storage) ──
    const [deletingId, setDeletingId] = useState<string | null>(null)
    const deleteApp = async (a: Application) => {
        if (!await confirmer(`Supprimer définitivement la demande de ${a.prenom} ${a.nom} (${a.application_ref}) ?\nLes documents déposés seront aussi supprimés. Action irréversible.`)) return
        setDeletingId(a.id)
        try {
            const res = await fetch(`/api/admin/nationalite/${a.id}`, { method: 'DELETE' })
            if (res.ok) setApps(prev => prev.filter(x => x.id !== a.id))
            else { const j = await res.json().catch(() => ({})); annoncer(j.error || 'Suppression impossible.') }
        } finally { setDeletingId(null) }
    }

    // ── Réinitialisation des pièces (efface les fichiers, garde le dossier) ──
    const [resettingId, setResettingId] = useState<string | null>(null)
    const resetDocs = async (a: Application) => {
        if (!await confirmer(`Effacer TOUTES les pièces jointes de ${a.prenom} ${a.nom} (${a.application_ref}) ?\nLe dossier et le paiement sont conservés. Le client pourra re-déposer via une nouvelle relance. Les fichiers partent en corbeille (récupérables).`)) return
        setResettingId(a.id)
        try {
            const res = await fetch(`/api/admin/nationalite/${a.id}/reset-documents`, { method: 'POST' })
            const j = await res.json().catch(() => ({}))
            if (res.ok && j.success) {
                setApps(prev => prev.map(x => x.id === a.id ? { ...x, documents_uploaded: [] } : x))
                annoncer(`Pièces retirées (${j.filesRemoved} ${pluriel(j.filesRemoved, 'fichier placé', 'fichiers placés')} en corbeille, récupérables). Vous pouvez maintenant relancer le client.`)
            } else {
                annoncer(j.error || 'Réinitialisation impossible.')
            }
        } catch {
            annoncer('Erreur réseau.')
        } finally { setResettingId(null) }
    }

    // ── Prévisualisation des documents (URLs signées) ──
    const [previewApp, setPreviewApp] = useState<Application | null>(null)
    const [previewDocs, setPreviewDocs] = useState<Array<{ label: string; url: string | null; type: string }>>([])
    const [previewLoading, setPreviewLoading] = useState(false)
    const openPreview = async (a: Application) => {
        setPreviewApp(a); setPreviewDocs([]); setPreviewLoading(true)
        try {
            const res = await fetch('/api/admin/nationalite/preview', {
                method: 'POST', headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ id: a.id }),
            })
            const data = await res.json()
            setPreviewDocs(data.documents || [])
        } catch { setPreviewDocs([]) } finally { setPreviewLoading(false) }
    }

    // ── Ajout de documents par l'admin (nommage libre) ──
    const [addDocsApp, setAddDocsApp] = useState<Application | null>(null)
    const [docRows, setDocRows] = useState<{ id: string; label: string; file: File | null }[]>([])
    const [addingDocs, setAddingDocs] = useState(false)
    const newRow = () => ({ id: Math.random().toString(36).slice(2), label: '', file: null as File | null })
    const openAddDocs = (a: Application) => { setAddDocsApp(a); setDocRows([newRow()]) }
    const submitAddDocs = async () => {
        if (!addDocsApp) return
        const ready = docRows.filter(r => r.file && r.label.trim())
        if (ready.length === 0) { annoncer('Ajoutez au moins un fichier avec un nom.'); return }
        setAddingDocs(true)
        try {
            const docs: { label: string; path: string }[] = []
            for (const r of ready) {
                const path = await deposerPieceNationalite(r.file!, r.label.trim())
                    .catch(e => { throw new Error(`Échec de l'envoi de « ${r.label} » : ${e instanceof Error ? e.message : ''}`) })
                docs.push({ label: r.label.trim(), path })
            }
            const res = await fetch(`/api/admin/nationalite/${addDocsApp.id}/add-documents`, {
                method: 'POST', headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ docs }),
            })
            const j = await res.json().catch(() => ({}))
            if (!res.ok || !j.success) throw new Error(j.error || 'Enregistrement impossible.')
            setAddDocsApp(null)
            await fetchApps()
            annoncer(`${docs.length} ${pluriel(docs.length, 'document ajouté', 'documents ajoutés')} au dossier.`)
        } catch (e) {
            annoncer(e instanceof Error ? e.message : 'Erreur.')
        } finally { setAddingDocs(false) }
    }

    // ── Lien de dépôt client (nommage libre) : dossiers payés uniquement ──
    const [depotCopiedId, setDepotCopiedId] = useState<string | null>(null)
    const copyDepotLink = async (id: string) => {
        try {
            const res = await fetch('/api/admin/nationalite/depot-link', {
                method: 'POST', headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ id }),
            })
            const data = await res.json().catch(() => ({}))
            if (res.ok && data.link) {
                try { await navigator.clipboard.writeText(data.link); setDepotCopiedId(id); setTimeout(() => setDepotCopiedId(null), 2500) }
                catch { prompt('Lien de dépôt client :', data.link) }
            } else annoncer(data.error || 'Impossible de générer le lien.')
        } catch { annoncer('Erreur réseau.') }
    }

    // Recherche ancestrale payée ? (pilote l'option 250 € de la fiche d'analyse)
    const [ancestralBusy, setAncestralBusy] = useState<string | null>(null)
    const toggleAncestral = async (a: Application) => {
        const next = !a.recherche_ancestrale_payee
        let montant = a.recherche_ancestrale_montant ?? 250
        const devise = a.recherche_ancestrale_devise || 'EUR'
        if (next) {
            const input = prompt(`Montant du forfait recherche ancestrale payé (${devise}) :`, String(montant))
            if (input === null) return // annulé
            const parsed = parseFloat(input.replace(',', '.'))
            if (!isNaN(parsed) && parsed >= 0) montant = parsed
        }
        setAncestralBusy(a.id)
        try {
            const { error } = await supabase.from('nationality_applications')
                .update({ recherche_ancestrale_payee: next, recherche_ancestrale_montant: montant, recherche_ancestrale_devise: devise })
                .eq('id', a.id)
            // Les colonnes existent en base (vérifié) : l'ancien message « exécutez les
            // migrations » masquait la vraie cause (droits, contrainte…).
            if (error) { annoncer(`Recherche ancestrale non enregistrée : ${error.message}`); return }
            setApps(prev => prev.map(x => x.id === a.id ? { ...x, recherche_ancestrale_payee: next, recherche_ancestrale_montant: montant, recherche_ancestrale_devise: devise } : x))
        } finally { setAncestralBusy(null) }
    }

    // ══ FICHE D'ANALYSE (auto / manuel → prévisualisation → envoi email) ══
    type FPiece = { document: string; statut: string; motif: string; filiation?: string }
    type FBox = { title: string; body: string; tone?: 'blue' | 'yellow' }
    interface FData {
        clientName: string; civilite?: string; date: string; objet: string; gestionnaire?: string
        statutBadge: string; formatWarning?: string | null; diagnostic: string
        piecesTitle?: string; piecesColMode?: 'motif' | 'filiation'; pieces: FPiece[]
        nextStepsTitle?: string; nextStepsIntro?: string; nextStepsBoxes?: FBox[]; finalNote?: string | null
    }
    const [ficheApp, setFicheApp] = useState<Application | null>(null)
    const [ficheStep, setFicheStep] = useState<'choose' | 'form' | 'preview'>('choose')
    const [ficheData, setFicheData] = useState<FData | null>(null)
    const [fichePdf, setFichePdf] = useState<string | null>(null)
    const [ficheEmail, setFicheEmail] = useState<{ subject: string; body: string }>({ subject: '', body: '' })
    const [ficheBusy, setFicheBusy] = useState(false)
    // Le PDF (base64) est exposé à l'iframe via un blob same-origin : la CSP
    // interdit les data: en frame-src, mais autorise blob:.
    const [fichePdfUrl, setFichePdfUrl] = useState<string | null>(null)
    useEffect(() => {
        if (!fichePdf) { setFichePdfUrl(null); return }
        const bytes = Uint8Array.from(atob(fichePdf), c => c.charCodeAt(0))
        const url = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }))
        setFichePdfUrl(url)
        return () => URL.revokeObjectURL(url)
    }, [fichePdf])

    const defaultFiche = (a: Application): FData => ({
        clientName: `${a.prenom || ''} ${a.nom || ''}`.trim().toUpperCase() || 'Client',
        civilite: (a.genre || '').toLowerCase().startsWith('f') ? 'Mme' : 'M.',
        date: new Date().toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' }),
        objet: "Preuve d'Afro-descendance & Conformité",
        gestionnaire: 'Pôle instruction RGB',
        statutBadge: 'NON CONFORME - ACTION REQUISE',
        formatWarning: '',
        diagnostic: '',
        piecesTitle: 'DÉTAIL DES PIÈCES À RÉGULARISER',
        pieces: [{ document: '', statut: 'Manquant', motif: '' }],
        nextStepsTitle: 'PROCHAINES ÉTAPES & RENDEZ-VOUS',
        nextStepsIntro: 'Afin de vous accompagner dans la mise en conformité de votre dossier :',
        nextStepsBoxes: [{ title: "Proposition d'échange téléphonique", body: 'Nous vous suggérons d\'organiser un rendez-vous téléphonique selon vos disponibilités.', tone: 'blue' }],
        finalNote: "Merci de bien vouloir informer l'équipe RGB de l'option retenue afin de poursuivre l'instruction de votre dossier.",
    })
    const openFiche = (a: Application) => { setFicheApp(a); setFicheStep('choose'); setFicheData(null); setFichePdf(null) }
    // Pré-remplit le modèle « Modalités de régularisation » (généalogie, 2 options).
    const fillGenealogie = () => setFicheData(d => d ? ({
        ...d,
        objet: "Preuve d'Afro-descendance",
        statutBadge: 'DOSSIER INCOMPLET',
        formatWarning: '',
        diagnostic: "Constat de vérification : après étude attentive des pièces fournies, le dossier présente une absence des actes d'état civil requis pour constituer la filiation ascendante nécessaire à l'établissement de la preuve d'afro-descendance.",
        piecesTitle: 'INVENTAIRE DES PIÈCES MANQUANTES',
        piecesColMode: 'filiation',
        pieces: [
            { document: "Extrait d'acte de naissance", filiation: 'Titulaire du dossier (client)', statut: 'Manquant', motif: '' },
            { document: "Extrait d'acte de naissance", filiation: "Père de l'intéressé", statut: 'Manquant', motif: '' },
            { document: "Extrait d'acte de naissance", filiation: "Mère de l'intéressé", statut: 'Manquant', motif: '' },
            { document: "Extraits d'acte de naissance", filiation: 'Grands-parents paternels (grand-père & grand-mère)', statut: 'Manquants', motif: '' },
            { document: "Extraits d'acte de naissance", filiation: 'Grands-parents maternels (grand-père & grand-mère)', statut: 'Manquants', motif: '' },
        ],
        nextStepsTitle: 'MODALITÉS DE RÉGULARISATION',
        nextStepsIntro: "Pour permettre le traitement et la validation finale de votre dossier, deux options s'offrent à vous :",
        nextStepsBoxes: [
            { title: 'Option 1 : Transmission directe', body: "Vous rassemblez par vos propres moyens l'ensemble des extraits d'acte de naissance listés ci-dessus et nous les transmettez directement dans les meilleurs délais.", tone: 'blue' },
            { title: 'Option 2 : Accompagnement RGB', body: "Si vous rencontrez des difficultés à obtenir ces documents, RGB propose de réaliser la recherche généalogique complète pour vous. Forfait Recherche Généalogique : 250 €.", tone: 'yellow' },
        ],
        finalNote: "Merci de bien vouloir informer l'équipe RGB de l'option retenue (fourniture directe des pièces ou souscription au service de recherche généalogique à 250 €) afin de poursuivre l'instruction de votre dossier.",
    }) : d)

    const callFiche = async (payload: Record<string, unknown>) => {
        const res = await fetch(`/api/admin/nationalite/${ficheApp!.id}/fiche-analyse`, {
            method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload),
        })
        const j = await res.json().catch(() => ({}))
        if (!res.ok || !j.success) throw new Error(j.error || 'Erreur.')
        return j
    }
    const runAuto = async () => {
        setFicheBusy(true)
        try {
            const j = await callFiche({ action: 'preview', mode: 'auto' })
            setFicheData(j.fiche); setFichePdf(j.pdfBase64); setFicheEmail(j.email); setFicheStep('preview')
        } catch (e) { annoncer(e instanceof Error ? e.message : 'Erreur.') } finally { setFicheBusy(false) }
    }
    const startManual = () => { setFicheData(defaultFiche(ficheApp!)); setFicheStep('form') }
    const previewManual = async () => {
        if (!ficheData) return
        setFicheBusy(true)
        try {
            const j = await callFiche({ action: 'preview', mode: 'manual', data: ficheData })
            setFichePdf(j.pdfBase64); setFicheEmail(j.email); setFicheStep('preview')
        } catch (e) { annoncer(e instanceof Error ? e.message : 'Erreur.') } finally { setFicheBusy(false) }
    }
    const sendFiche = async () => {
        if (!ficheData) return
        if (!ficheApp?.email) { annoncer('Ce dossier n\'a pas d\'e-mail client.'); return }
        if (!await confirmer(`Envoyer la fiche d'analyse à ${ficheApp.email} ?`)) return
        setFicheBusy(true)
        try {
            await callFiche({ action: 'send', mode: 'manual', data: ficheData, email: ficheEmail })
            setFicheApp(null)
            annoncer('Fiche d\'analyse envoyée au client.')
        } catch (e) { annoncer(e instanceof Error ? e.message : 'Envoi impossible.') } finally { setFicheBusy(false) }
    }
    const setF = (patch: Partial<FData>) => setFicheData(d => d ? { ...d, ...patch } : d)

    // ── Édition d'une demande ──
    /* ═══════════════════════════════════════════════════════════
       CRÉATION MANUELLE D'UN DOSSIER

       Tous les dossiers naissaient du formulaire public, donc d'un paiement
       Kkiapay. Un client dont la carte étrangère est refusée règle autrement
       — Mobile Money, virement, TapTap Send, espèces — et son dossier
       n'existait alors nulle part : ni suivi, ni pièces, ni facture.

       La saisie est volontairement courte : nom, prénom, email et moyen de
       règlement suffisent à ouvrir le dossier. Tout le reste se complète
       ensuite par la fiche d'édition, qui existe déjà.
       ═══════════════════════════════════════════════════════════ */
    const MOYENS_PAIEMENT: Record<string, string> = {
        momo: 'Mobile Money',
        rib: 'Virement bancaire (RIB)',
        kkiapay: 'Kkiapay',
        taptap: 'TapTap Send',
        especes: 'Espèces',
        autre: 'Autre',
    }
    /* Tous les champs du formulaire officiel, dans le même ordre. Un dossier
       saisi ici doit être indiscernable d'un dossier déposé par le client :
       si un champ manque, il manquera pour toujours — personne ne repasse
       derrière pour le réclamer. */
    const CREATION_VIDE = {
        // Identité
        prenom: '', nom: '', genre: '', date_naissance: '',
        pays_naissance: '', ville_naissance: '', nationalite: '',
        email: '', telephone: '', profession: '',
        pays_residence: '', adresse_residence: '', demande_depuis_benin: 'non',
        situation_matrimoniale: '', nombre_enfants: '',
        // Pièce d'identité
        type_document_identite: '', numero_document: '', autorite_delivrance: '',
        pays_delivrance: '', lieu_delivrance: '', date_expiration_document: '',
        // Parents
        pere_nom: '', pere_prenom: '', pere_date_naissance: '',
        mere_nom: '', mere_prenom: '', mere_date_naissance: '',
        // Ascendance béninoise
        afro_descendant_description: '',
        ancestor1_prenom: '', ancestor1_nom: '', ancestor1_lien_parente: '', ancestor1_date_naissance: '',
        ancestor1_nationalite: '', ancestor1_pays_residence: '', ancestor1_vivant: '', ancestor1_autres_infos: '',
        ancestor2_prenom: '', ancestor2_nom: '', ancestor2_lien_parente: '', ancestor2_date_naissance: '',
        ancestor2_nationalite: '', ancestor2_pays_residence: '', ancestor2_vivant: '', ancestor2_autres_infos: '',
        // Motivation
        motivation_lettre: '',
        // Règlement + interne
        payment_method: 'gratuit', payment_ref: '', payment_status: 'gratuit',
        amount: '', currency: '', agent_notes: '',
    }
    const [creationOuverte, setCreationOuverte] = useState(false)
    // Preuve d'afro-descendance : `null` fermé, `{ source: null }` client hors plateforme.
    const [preuve, setPreuve] = useState<{ source: Application | null } | null>(null)
    // Panneau « Suivi client » : les 7 étapes vues par le client sur /suivi-dossier.
    const [suiviApp, setSuiviApp] = useState<Application | null>(null)
    const [creationForm, setCreationForm] = useState({ ...CREATION_VIDE })
    /* Une entrée PAR EMPLACEMENT officiel — « Extrait de naissance du père »,
       « Justificatif de domicile »… — et non un champ libre. C'est ce qui
       garantit qu'une pièce déposée par l'équipe porte le même intitulé que
       la même pièce déposée par le client. */
    const [docSlots, setDocSlots] = useState<DocSlot[]>(DOC_SLOTS_DEFAUT)
    const [creationFichiers, setCreationFichiers] = useState<Record<string, File[]>>({})
    const [creationBusy, setCreationBusy] = useState(false)
    const [creationErreur, setCreationErreur] = useState('')
    const [creationBilan, setCreationBilan] = useState<{ reference: string; pieces: number; avertissement: string | null } | null>(null)

    const majCreation = (champ: string, valeur: string) =>
        setCreationForm(f => ({ ...f, [champ]: valeur }))

    /* Les emplacements suivent la configuration de l'admin, exactement comme
       le formulaire public : une pièce ajoutée là-bas apparaît ici. */
    useEffect(() => {
        if (!creationOuverte) return
        chargerDocSlots(supabase).then(setDocSlots).catch(() => undefined)
    }, [creationOuverte])

    const fermerCreation = () => {
        setCreationOuverte(false)
        setCreationForm({ ...CREATION_VIDE })
        setCreationFichiers({})
        setCreationErreur('')
        setCreationBilan(null)
    }

    const creerDossier = async () => {
        setCreationErreur('')
        if (!creationForm.nom.trim() || !creationForm.prenom.trim() || !creationForm.email.trim()) {
            setCreationErreur('Nom, prénom et email sont indispensables.')
            return
        }
        setCreationBusy(true)
        try {
            const res = await fetch('/api/admin/nationalite', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    ...creationForm,
                    amount: creationForm.amount === '' ? undefined : Number(creationForm.amount),
                    currency: creationForm.currency || undefined,
                }),
            })
            const json = await res.json().catch(() => ({}))
            if (!res.ok || !json.success) throw new Error(json.error || `Erreur serveur (${res.status})`)

            /* Les pièces passent par la chaîne existante : dépôt dans le
               bucket, puis rattachement au dossier. Chacune porte le libellé
               de SON emplacement officiel, jamais un nom de fichier — c'est
               ce libellé que liront l'aperçu, le ZIP et l'agent instructeur.
               Un échec de pièce ne remet pas le dossier en cause : il est
               déjà créé. */
            let deposees = 0
            const aDeposer: { slot: DocSlot; file: File }[] = []
            for (const slot of docSlots) {
                for (const f of creationFichiers[slot.key] || []) aDeposer.push({ slot, file: f })
            }
            if (aDeposer.length) {
                const lignes: { label: string; path: string }[] = []
                for (const { slot, file } of aDeposer) {
                    const path = await deposerPieceNationalite(file, slot.key).catch(() => null)
                    if (path) lignes.push({ label: slot.label, path })
                }
                if (lignes.length) {
                    const add = await fetch(`/api/admin/nationalite/${json.id}/add-documents`, {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ docs: lignes }),
                    })
                    if (add.ok) deposees = lignes.length
                }
            }

            setCreationBilan({
                reference: json.reference,
                pieces: deposees,
                avertissement: json.avertissement || (deposees < aDeposer.length
                    ? `${aDeposer.length - deposees} ${pluriel(aDeposer.length - deposees, "pièce n'a pas pu être déposée", "pièces n'ont pas pu être déposées")}. Ajoutez-les depuis la fiche du dossier.`
                    : null),
            })
            await fetchApps()
        } catch (e) {
            setCreationErreur(e instanceof Error ? e.message : 'Création impossible.')
        } finally {
            setCreationBusy(false)
        }
    }

    /* ═══════════════════════════════════════════════════════════
       CODES D'INVITATION

       Un code tient lieu de règlement : il vaut le prix d'une prestation.
       D'où la portée explicite (frais de dossier, et/ou recherche
       ancestrale), l'échéance obligatoire, et la révocation possible tant
       qu'il n'a pas servi.
       ═══════════════════════════════════════════════════════════ */
    interface Invitation {
        id: string; code: string
        couvre_dossier: boolean; couvre_ancestrale: boolean
        montant_dossier: number | null; montant_ancestrale: number | null
        devise: string; statut: 'actif' | 'utilise' | 'revoque'
        email_cible: string | null; note: string | null
        expire_le: string | null; cree_le: string
        utilise_le: string | null; utilise_par_ref: string | null; utilise_par_email: string | null
    }
    const [invitationsOuvert, setInvitationsOuvert] = useState(false)
    const [invitations, setInvitations] = useState<Invitation[]>([])
    const [invitationsBusy, setInvitationsBusy] = useState(false)
    const [invitationErreur, setInvitationErreur] = useState('')
    const [invitCopie, setInvitCopie] = useState<string | null>(null)
    const [nouvelleInvit, setNouvelleInvit] = useState({
        couvre_dossier: true,
        couvre_ancestrale: false,
        email_cible: '',
        note: '',
        jours_validite: '30',
    })

    const chargerInvitations = async () => {
        setInvitationsBusy(true)
        try {
            const res = await fetch('/api/admin/nationalite/invitations')
            const json = await res.json().catch(() => ({}))
            setInvitations(Array.isArray(json.codes) ? json.codes : [])
        } catch {
            setInvitationErreur('Chargement des codes impossible.')
        } finally {
            setInvitationsBusy(false)
        }
    }

    const genererInvitation = async () => {
        setInvitationErreur('')
        if (!nouvelleInvit.couvre_dossier && !nouvelleInvit.couvre_ancestrale) {
            setInvitationErreur('Un code doit couvrir au moins une prestation.')
            return
        }
        setInvitationsBusy(true)
        try {
            const res = await fetch('/api/admin/nationalite/invitations', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    ...nouvelleInvit,
                    jours_validite: Number(nouvelleInvit.jours_validite) || 30,
                }),
            })
            const json = await res.json().catch(() => ({}))
            if (!res.ok || !json.success) throw new Error(json.error || `Erreur ${res.status}`)
            setInvitations(list => [json.code as Invitation, ...list])
            setNouvelleInvit(n => ({ ...n, email_cible: '', note: '' }))
        } catch (e) {
            setInvitationErreur(e instanceof Error ? e.message : 'Génération impossible.')
        } finally {
            setInvitationsBusy(false)
        }
    }

    const revoquerInvitation = async (code: string) => {
        setInvitationErreur('')
        try {
            const res = await fetch('/api/admin/nationalite/invitations', {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ code }),
            })
            const json = await res.json().catch(() => ({}))
            if (!res.ok) throw new Error(json.error || `Erreur ${res.status}`)
            setInvitations(list => list.map(i => i.code === code ? { ...i, statut: 'revoque' } : i))
        } catch (e) {
            setInvitationErreur(e instanceof Error ? e.message : 'Révocation impossible.')
        }
    }

    const [editApp, setEditApp] = useState<Application | null>(null)
    const [editForm, setEditForm] = useState<Partial<Application>>({})
    const [savingEdit, setSavingEdit] = useState(false)
    // Gestionnaire de fichiers de l'édition (liste + suppression + ajout).
    type EditDoc = { index: number; label: string; path: string; ext: string; type: string; url: string | null }
    const [editDocs, setEditDocs] = useState<EditDoc[]>([])
    const [editDocsLoading, setEditDocsLoading] = useState(false)
    const [editDocBusy, setEditDocBusy] = useState(false)
    const loadEditDocs = async (id: string) => {
        setEditDocsLoading(true)
        try {
            const res = await fetch(`/api/admin/nationalite/${id}/documents`)
            const j = await res.json().catch(() => ({}))
            setEditDocs(res.ok ? (j.documents || []) : [])
        } catch { setEditDocs([]) } finally { setEditDocsLoading(false) }
    }
    const deleteEditDoc = async (path: string) => {
        if (!editApp || !await confirmer('Supprimer ce fichier définitivement ?')) return
        setEditDocBusy(true)
        try {
            const res = await fetch(`/api/admin/nationalite/${editApp.id}/documents?path=${encodeURIComponent(path)}`, { method: 'DELETE' })
            if (res.ok) await loadEditDocs(editApp.id)
            else { const j = await res.json().catch(() => ({})); annoncer(j.error || 'Suppression impossible.') }
        } finally { setEditDocBusy(false) }
    }
    const addEditDoc = async (file: File) => {
        if (!editApp) return
        setEditDocBusy(true)
        try {
            const label = file.name.replace(/\.[^.]+$/, '') || 'Document'
            const path = await deposerPieceNationalite(file, label)
            const add = await fetch(`/api/admin/nationalite/${editApp.id}/add-documents`, {
                method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ docs: [{ label, path }] }),
            })
            if (!add.ok) throw new Error('Enregistrement impossible.')
            await loadEditDocs(editApp.id)
        } catch (e) { annoncer(e instanceof Error ? e.message : 'Erreur.') } finally { setEditDocBusy(false) }
    }
    // Remplace le fichier d'une pièce existante (même libellé, même place).
    const replaceEditDoc = async (oldPath: string, file: File) => {
        if (!editApp) return
        setEditDocBusy(true)
        try {
            const newPath = await deposerPieceNationalite(file, file.name.replace(/\.[^.]+$/, '') || 'doc')
            const res = await fetch(`/api/admin/nationalite/${editApp.id}/documents`, {
                method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ oldPath, newPath }),
            })
            if (!res.ok) throw new Error('Remplacement impossible.')
            await loadEditDocs(editApp.id)
        } catch (e) { annoncer(e instanceof Error ? e.message : 'Erreur.') } finally { setEditDocBusy(false) }
    }
    const openEdit = (a: Application) => {
        setEditApp(a)
        setEditDocs([]); loadEditDocs(a.id)
        setEditForm({
            nom: a.nom, prenom: a.prenom, email: a.email, telephone: a.telephone,
            genre: a.genre, date_naissance: a.date_naissance, pays_naissance: a.pays_naissance,
            ville_naissance: a.ville_naissance, nationalite: a.nationalite, pays_residence: a.pays_residence,
            adresse_residence: a.adresse_residence, profession: a.profession,
            numero_document: a.numero_document, type_document_identite: a.type_document_identite,
            pere_nom: a.pere_nom, pere_prenom: a.pere_prenom, mere_nom: a.mere_nom, mere_prenom: a.mere_prenom,
            afro_descendant_description: a.afro_descendant_description,
            amount: a.amount, currency: a.currency, payment_status: a.payment_status,
        })
    }
    const saveEdit = async () => {
        if (!editApp) return
        setSavingEdit(true)
        try {
            const res = await fetch(`/api/admin/nationalite/${editApp.id}`, {
                method: 'PATCH', headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(editForm),
            })
            const data = await res.json()
            if (res.ok && data.success) {
                setApps(prev => prev.map(x => x.id === editApp.id ? { ...x, ...data.application } : x))
                setEditApp(null)
            } else annoncer(data.error || 'Enregistrement impossible.')
        } finally { setSavingEdit(false) }
    }

    return (
        <div>
            <div>
                <div className="flex items-end justify-between mb-6 flex-wrap gap-3">
                    <div>
                        <h1 className="text-[28px] leading-[34px] font-medium tracking-[-0.01em] text-panel-heading"><T>Demandes de nationalité</T></h1>
                        <p className="mt-1 text-sm text-panel-muted"><T>Demandes reçues, dossiers saisis par l’équipe et preuves d’afro-descendance</T></p>
                    </div>
                    <div className="flex gap-2 flex-wrap">
                        {/* Ouvre la saisie d'un dossier réglé hors passerelle :
                            Mobile Money, virement, TapTap Send, espèces. Ces
                            clients existaient jusqu'ici dans une boîte mail et
                            nulle part ailleurs. */}
                        <button
                            onClick={() => setPreuve({ source: null })}
                            className="inline-flex h-9 items-center gap-2 rounded-lg border border-panel-border-strong bg-panel-surface px-4 text-sm font-medium text-panel-heading transition-colors hover:bg-panel-hover"
                        >
                            <Certificate size={14} /> <T>Preuve d&apos;afro-descendance</T>
                        </button>
                        <button
                            onClick={() => setCreationOuverte(true)}
                            className="inline-flex h-9 items-center gap-2 rounded-lg bg-panel-action px-4 text-sm font-medium text-panel-on-action transition-colors hover:bg-panel-action-hover"
                        >
                            <Plus size={14} /> <T>Nouveau dossier</T>
                        </button>
                        {/* Pour le client dont la banque refuse le paiement en
                            ligne : un code lui rend le formulaire au lieu qu'on
                            le remplisse à sa place. */}
                        <button
                            onClick={() => { setInvitationsOuvert(true); chargerInvitations() }}
                            className="inline-flex h-9 items-center gap-2 rounded-lg border border-panel-border-strong bg-panel-surface px-4 text-sm font-medium text-panel-heading transition-colors hover:bg-panel-hover"
                        >
                            <Copy size={14} /> <T>Code d&apos;invitation</T>
                        </button>
                        {/* Pages de réglages réservées aux admins : masquées quand
                            l'agent désigné ouvre cet écran depuis /agent/nationalite. */}
                        {!depuisAgent && <>
                        <Link href="/admin/nationalite/settings" className="inline-flex h-9 items-center gap-2 rounded-lg px-3 text-sm font-medium text-panel-muted transition-colors hover:bg-panel-hover hover:text-panel-heading">
                            <T>Réglages du formulaire</T>
                        </Link>
                        <Link href="/admin/settings/payment" className="inline-flex h-9 items-center gap-2 rounded-lg px-3 text-sm font-medium text-panel-muted transition-colors hover:bg-panel-hover hover:text-panel-heading">
                            <T>Moyens de paiement</T>
                        </Link>
                        </>}
                    </div>
                </div>

                {/* Filters */}
                <div className="flex flex-wrap gap-2 mb-6">
                    <div role="group" aria-label={t('Statut')} className="flex flex-wrap gap-0.5 rounded-lg bg-panel-alt p-0.5">
                    {['all', ...NATIONALITE_STATUTS_EDITABLES].map(f => (
                        <button key={f} type="button" aria-pressed={filter === f} onClick={() => setFilter(f)} className={`inline-flex h-7 items-center gap-2 rounded-md px-3 text-sm transition-colors ${filter === f ? 'bg-panel-surface text-panel-heading ring-1 ring-panel-border-strong' : 'text-panel-muted hover:text-panel-heading'}`}>
                            {f === 'all' ? t('Toutes') : statut(f).label}
                            {f === 'all' && <span className="font-mono text-xs text-panel-faint">{apps.length}</span>}
                        </button>
                    ))}
                    </div>
                    <div className="relative ml-auto"><Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-panel-muted" /><input value={search} onChange={e => setSearch(e.target.value)} aria-label={t("Rechercher une demande")} placeholder={t("Nom, e-mail ou référence")} className="h-8 w-64 rounded-lg border border-panel-border-strong bg-panel-surface pl-9 pr-4 text-sm text-panel-heading placeholder:text-panel-faint focus:border-panel-accent focus:outline-none" /></div>
                </div>


                {/* Dossiers « payés » sans pièce : invitation ou saisie manuelle
                    sans facture. Visibles d'un coup d'œil, pas enfouis dans
                    chaque fiche. */}
                {(() => {
                    const n = apps.filter(a => justificatif(a) === false).length
                    if (!justifsCharges || (n === 0 && !seulementAJustifier)) return null
                    return (
                        <div className="mb-6 flex items-center justify-between gap-3 flex-wrap rounded-xl border border-panel-border-strong bg-panel-surface px-4 py-3">
                            <p className="text-xs text-panel-muted">
                                <strong className="font-medium">{n}</strong>{' '}
                                {n > 1 ? <T>dossiers ouverts par code d’invitation (ou saisis sans pièce) n’ont aucune facture : leur paiement reste à justifier et n’est pas compté comme encaissé.</T>
                                    : <T>dossier ouvert par code d’invitation (ou saisi sans pièce) n’a aucune facture : son paiement reste à justifier et n’est pas compté comme encaissé.</T>}
                            </p>
                            <button
                                onClick={() => setSeulementAJustifier(v => !v)}
                                className="inline-flex h-7 shrink-0 items-center rounded-lg border border-panel-border-strong bg-panel-surface px-3 text-[13px] font-medium text-panel-heading hover:bg-panel-hover"
                            >
                                {seulementAJustifier ? <T>Voir tous les dossiers</T> : <T>Afficher uniquement ceux-là</T>}
                            </button>
                        </div>
                    )
                })()}

                {loading ? <div className="flex justify-center py-20"><div className="w-8 h-8 border-2 border-panel-border-strong border-t-emerald-500 rounded-full animate-spin" /></div> : apps.length === 0 ? <div className="text-center py-20 text-panel-muted"><Globe2 className="mx-auto mb-3 text-panel-muted" size={40} /><p className="text-sm"><T>Aucune demande</T></p></div> : (
                    <div className="space-y-3">
                        <FiltreMyafroChips valeur={filtreMyafro} onChange={setFiltreMyafro}
                            aTransmettre={apps.filter(aTransmettreMyafro).length} transmis={apps.filter(a => !!myafro.parDossier[a.id]).length} />
                        {apps.filter(a => !seulementAJustifier || justificatif(a) === false)
                        .filter(a => filtreMyafro === 'tous' || (filtreMyafro === 'transmis' ? !!myafro.parDossier[a.id] : aTransmettreMyafro(a)))
                        .map((a, i) => {
                        const st = statut(a.status)
                        const isOpen = expanded === a.id
                        const justif = justificatif(a)
                        return (
                            <motion.div key={a.id} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: i * 0.03 }} className="bg-panel-badge border border-panel-border rounded-xl overflow-hidden hover:border-panel-border transition-colors">
                                <div className="p-5 cursor-pointer" onClick={() => setExpanded(isOpen ? null : a.id)}>
                                    <div className="flex items-center justify-between flex-wrap gap-3">
                                        <div>
                                            <div className="flex items-center gap-3 mb-1 flex-wrap"><span className="text-xs font-mono font-medium text-panel-heading">{a.application_ref}</span><span className={`text-xs font-medium px-2.5 py-0.5 rounded-full ${st.color}`}>{st.label}</span>
                                                {justif === false && (
                                                    <span className="text-xs font-medium px-2.5 py-0.5 rounded-full bg-panel-badge text-panel-heading">{a.payment_method === 'invitation' ? <T>Invitation · paiement à justifier</T> : <T>Paiement à justifier</T>}</span>
                                                )}
                                                {justif && (
                                                    <span className="text-xs font-medium px-2.5 py-0.5 rounded-full bg-panel-action text-panel-on-action">
                                                        <T>Payé</T> · {justif.numero}
                                                    </span>
                                                )}
                                                <BadgeMyafro e={myafro.parDossier[a.id]} />
                                                {!myafro.parDossier[a.id] && myafro.charge && aTransmettreMyafro(a) && (
                                                    <span className="text-xs font-medium px-2.5 py-0.5 rounded-full border border-panel-border text-panel-muted">À transmettre sur MyAfroOrigins</span>
                                                )}
                                            </div>
                                            <p className="text-sm font-medium text-panel-heading">{a.prenom} {a.nom}</p>
                                            <div className="flex items-center gap-4 mt-1 text-xs text-panel-muted flex-wrap">
                                                <span className="flex items-center gap-1"><Mail size={10} /> {a.email}</span>
                                                <span className="flex items-center gap-1"><MapPin size={10} /> {a.pays_residence}</span>
                                                <span>{!a.created_at || isNaN(new Date(a.created_at).getTime()) ? '-' : new Date(a.created_at).toLocaleDateString('fr-FR')}</span>
                                            </div>
                                        </div>
                                        {isOpen ? <ChevronUp size={18} className="text-panel-muted" /> : <ChevronDown size={18} className="text-panel-muted" />}
                                    </div>
                                </div>
                                {isOpen && (
                                    <motion.div initial={{ height: 0 }} animate={{ height: 'auto' }} className="border-t border-panel-border p-5 space-y-5">
                                        {/* Identité */}
                                        <div>
                                            <h4 className="text-xs font-medium text-panel-accent   mb-2"><T>Identité</T></h4>
                                            <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-xs">
                                                {[['Genre', a.genre], ['Date de naissance', a.date_naissance], ['Pays naissance', a.pays_naissance], ['Ville naissance', a.ville_naissance], ['Nationalité', a.nationalite], ['Pays résidence', a.pays_residence], ['Adresse', a.adresse_residence], ['Téléphone', a.telephone], ['Profession', a.profession], ['Depuis le Bénin', a.demande_depuis_benin ? 'Oui' : 'Non']].map(([k, v], j) => v && (
                                                    <div key={j}><span className="text-panel-faint block text-xs">{k}</span><span className="text-panel-heading font-medium">{v}</span></div>
                                                ))}
                                            </div>
                                        </div>
                                        {/* Document d'identité */}
                                        <div>
                                            <h4 className="text-xs font-medium text-panel-muted   mb-2"><T>Document d&apos;identité</T></h4>
                                            <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-xs">
                                                {[['Type', a.type_document_identite], ['Numéro', a.numero_document], ['Expiration', a.date_expiration_document], ['Pays délivrance', a.pays_delivrance], ['Lieu délivrance', a.lieu_delivrance], ['Autorité', a.autorite_delivrance]].map(([k, v], j) => v && (
                                                    <div key={j}><span className="text-panel-faint block text-xs">{k}</span><span className="text-panel-heading font-medium">{v}</span></div>
                                                ))}
                                            </div>
                                        </div>
                                        {/* Parents */}
                                        <div>
                                            <h4 className="text-xs font-medium text-panel-muted   mb-2"><T>Parents</T></h4>
                                            <div className="grid grid-cols-2 md:grid-cols-3 gap-3 text-xs">
                                                {[['Père : Nom', a.pere_nom], ['Père : Prénom', a.pere_prenom], ['Père : Naissance', a.pere_date_naissance], ['Mère : Nom', a.mere_nom], ['Mère : Prénom', a.mere_prenom], ['Mère : Naissance', a.mere_date_naissance]].map(([k, v], j) => v && (
                                                    <div key={j}><span className="text-panel-faint block text-xs">{k}</span><span className="text-panel-heading font-medium">{v}</span></div>
                                                ))}
                                            </div>
                                        </div>
                                        {/* Ancêtres */}
                                        <div>
                                            <h4 className="text-xs font-medium text-panel-muted   mb-2"><T>Ancêtres</T></h4>
                                            <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-xs">
                                                {[['Ancêtre 1 : Nom', a.ancestor1_nom], ['Ancêtre 1 : Prénom', a.ancestor1_prenom], ['Ancêtre 1 : Lien', a.ancestor1_lien_parente], ['Ancêtre 1 : Nationalité', a.ancestor1_nationalite], ['Ancêtre 1 : Pays résidence', a.ancestor1_pays_residence], ['Ancêtre 1 : Vivant', a.ancestor1_vivant === true ? 'Oui' : a.ancestor1_vivant === false ? 'Non' : null], ['Ancêtre 2 : Nom', a.ancestor2_nom], ['Ancêtre 2 : Prénom', a.ancestor2_prenom], ['Ancêtre 2 : Lien', a.ancestor2_lien_parente], ['Ancêtre 2 : Nationalité', a.ancestor2_nationalite]].map(([k, v], j) => v && (
                                                    <div key={j}><span className="text-panel-faint block text-xs">{k}</span><span className="text-panel-heading font-medium">{v}</span></div>
                                                ))}
                                            </div>
                                        </div>
                                        {/* Afro-descendance */}
                                        {a.afro_descendant_description && <div><span className="text-xs font-medium text-panel-accent   block mb-1"><T>Description afro-descendance</T></span><p className="text-xs text-panel-muted bg-panel-badge rounded-lg p-3">{a.afro_descendant_description}</p></div>}
                                        {/* Paiement : scindé : nationalité / recherche ancestrale + total */}
                                        <div>
                                            <h4 className="text-xs font-medium text-panel-accent   mb-2"><T>Paiement</T></h4>
                                            {(() => {
                                                /* « Encaissé » exige une pièce : un dossier par invitation
                                                   sans facture rattachée n'entre pas dans le total. */
                                                const natPaid = isPaidStatus(a.payment_status) && justif !== false
                                                const natCur = a.currency || 'EUR'
                                                const natAmt = Number(a.amount) || 0
                                                const ancPaid = !!a.recherche_ancestrale_payee
                                                const ancCur = a.recherche_ancestrale_devise || 'EUR'
                                                const ancAmt = ancPaid ? (Number(a.recherche_ancestrale_montant ?? 250)) : 0
                                                const total = (natPaid ? natAmt : 0) + (natCur === ancCur ? ancAmt : 0)
                                                const totalStr = natCur === ancCur
                                                    ? `${total} ${natCur}`
                                                    : `${natPaid ? natAmt : 0} ${natCur}${ancPaid ? ` + ${ancAmt} ${ancCur}` : ''}`
                                                return (
                                                    <div className="space-y-2">
                                                        <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                                                            {/* Nationalité */}
                                                            <div className="bg-panel-surface border border-panel-border rounded-xl p-3">
                                                                <div className="flex items-center justify-between mb-1.5">
                                                                    <span className="text-xs font-medium text-panel-muted  "><T>Demande de nationalité</T></span>
                                                                    <span className={`text-xs font-medium px-2 py-0.5 rounded-full ${natPaid ? 'bg-panel-accent-soft text-panel-accent' : 'bg-panel-badge text-panel-muted'}`}>{justif === false ? 'À JUSTIFIER' : a.payment_status === 'gratuit' ? 'GRATUIT' : natPaid ? 'PAYÉ' : (a.payment_status || 'EN ATTENTE')}</span>
                                                                </div>
                                                                <p className="text-lg font-medium text-panel-heading">{a.payment_status === 'gratuit' ? 'Gratuit' : `${natAmt} ${natCur}`}</p>
                                                                <p className="text-xs text-panel-muted">{[a.payment_method, a.payment_ref].filter(Boolean).join(' · ') || '-'}</p>
                                                                {justif === false && (
                                                                    <div className="mt-2.5 pt-2.5 border-t border-panel-border">
                                                                        <p className="text-xs text-panel-muted mb-2">
                                                                            <T>Aucune facture ne prouve encore ce règlement. Dès que le client a payé, rattachez la facture émise.</T>
                                                                        </p>
                                                                        <button onClick={() => setJustifApp(a)}
                                                                            className="bg-panel-badge hover:bg-panel-hover text-panel-heading font-medium text-xs px-3 py-1.5 rounded-lg flex items-center gap-1.5">
                                                                            <FileText size={13} /> <T>Justifier le paiement</T>
                                                                        </button>
                                                                    </div>
                                                                )}
                                                                {justif && (
                                                                    <div className="mt-2.5 pt-2.5 border-t border-panel-border flex items-center justify-between gap-2 flex-wrap">
                                                                        <p className="text-xs text-panel-accent">
                                                                            <T>Justifié par la facture</T> <strong className="font-mono">{justif.numero}</strong> · {formatMontant(Number(justif.total) || 0, justif.currency)}
                                                                        </p>
                                                                        <button onClick={() => detacherJustificatif(a)} disabled={detachEnCours === a.id}
                                                                            className="text-xs font-medium text-panel-muted hover:text-panel-retard underline underline-offset-2 disabled:opacity-50">
                                                                            {detachEnCours === a.id ? <T>Détachement…</T> : <T>Détacher</T>}
                                                                        </button>
                                                                    </div>
                                                                )}
                                                            </div>
                                                            {/* Recherche ancestrale */}
                                                            <div className="bg-panel-surface border border-panel-border rounded-xl p-3">
                                                                <div className="flex items-center justify-between mb-1.5">
                                                                    <span className="text-xs font-medium text-panel-muted  "><T>Recherche ancestrale</T></span>
                                                                    <span className={`text-xs font-medium px-2 py-0.5 rounded-full ${ancPaid ? 'bg-panel-accent-soft text-panel-accent' : 'bg-panel-badge text-panel-muted'}`}>{ancPaid ? 'PAYÉE' : 'NON PAYÉE'}</span>
                                                                </div>
                                                                <p className={`text-lg font-medium ${ancPaid ? 'text-panel-heading' : 'text-panel-faint'}`}>{ancPaid ? `${ancAmt} ${ancCur}` : '-'}</p>
                                                                <p className="text-xs text-panel-muted"><T>Forfait recherche généalogique</T></p>
                                                            </div>
                                                        </div>
                                                        {/* Total */}
                                                        <div className="flex items-center justify-between bg-panel-accent-soft border border-panel-border-strong rounded-xl px-3 py-2">
                                                            <span className="text-xs font-medium text-panel-muted  "><T>Total encaissé</T></span>
                                                            <span className="text-base font-medium text-panel-accent">{totalStr}</span>
                                                        </div>
                                                    </div>
                                                )
                                            })()}
                                        </div>
                                        {/* Pièces jointes */}
                                        {a.documents_uploaded && (a.documents_uploaded as string[]).length > 0 && (
                                            <div>
                                                <h4 className="text-xs font-medium text-panel-muted   mb-2">Pièces jointes ({(a.documents_uploaded as string[]).length})</h4>
                                                <div className="flex flex-wrap gap-2">
                                                    {(a.documents_uploaded as string[]).map((doc, j) => (
                                                        <span key={j} className="text-xs bg-panel-badge border border-panel-border px-3 py-1.5 rounded-lg text-panel-muted">{typeof doc === 'string' ? doc : JSON.stringify(doc)}</span>
                                                    ))}
                                                </div>
                                            </div>
                                        )}
                                        {/* Plateforme MyAfroOrigins : transmission, suivi, fiche de synthèse */}
                                        <PanneauMyafro nature="nationalite" dossierId={a.id} resume={myafro.parDossier[a.id]} statutDossier={a.status}
                                            onChange={() => { void myafro.rafraichir(); void fetchApps() }} />
                                        {/* Notes agent */}
                                        <div><span className="text-xs text-panel-faint block mb-1"><T>Notes agent</T></span><textarea defaultValue={a.agent_notes || ''} onBlur={e => updateNotes(a.id, e.target.value)} className="w-full bg-panel-badge border border-panel-border rounded-lg p-3 text-xs text-panel-heading focus:outline-none resize-none" rows={2} placeholder={t("Notes...")} /></div>
                                        {/* Actions : boutons PLEINS, fort contraste (lisibles en clair ET sombre) */}
                                        <div className="flex gap-2 flex-wrap">
                                            {a.documents_uploaded && (a.documents_uploaded as string[]).length > 0 && (
                                                <button onClick={() => openPreview(a)} className="bg-panel-action hover:bg-panel-action-hover text-panel-on-action font-medium text-xs px-3 py-1.5 rounded-lg flex items-center gap-1.5"><Eye size={13} /> <T>Prévisualiser</T></button>
                                            )}
                                            <button onClick={() => openEdit(a)} className="bg-panel-action hover:bg-panel-action-hover text-panel-on-action font-medium text-xs px-3 py-1.5 rounded-lg flex items-center gap-1.5"><Pencil size={13} /> <T>Éditer</T></button>
                                            <button onClick={() => openAddDocs(a)} className="bg-panel-action hover:bg-panel-action-hover text-panel-on-action font-medium text-xs px-3 py-1.5 rounded-lg flex items-center gap-1.5"><FilePlus size={13} /> <T>Ajouter des documents</T></button>
                                            <button onClick={() => openFiche(a)} className="bg-panel-action hover:bg-panel-action-hover text-panel-on-action font-medium text-xs px-3 py-1.5 rounded-lg flex items-center gap-1.5"><ClipboardList size={13} /> <T>Fiche d&apos;analyse</T></button>
                                            <button onClick={() => setPreuve({ source: a })} className="bg-panel-surface hover:bg-panel-surface text-panel-muted font-medium text-xs px-3 py-1.5 rounded-lg flex items-center gap-1.5"><Certificate size={13} /> <T>Preuve d&apos;afro-descendance</T></button>
                                            <button onClick={() => setSuiviApp(a)} className="bg-panel-badge hover:bg-panel-hover text-panel-heading font-medium text-xs px-3 py-1.5 rounded-lg flex items-center gap-1.5"><Path size={13} /> <T>Suivi client</T></button>
                                            <button onClick={() => toggleAncestral(a)} disabled={ancestralBusy === a.id}
                                                title={t('Recherche ancestrale (généalogie) payée par le client ? Pilote l\'option 250 € de la fiche.')}
                                                className={`font-medium text-xs px-3 py-1.5 rounded-lg flex items-center gap-1.5 transition-colors disabled:opacity-50 ${a.recherche_ancestrale_payee ? 'bg-panel-action text-panel-on-action hover:bg-panel-action-hover' : 'bg-panel-badge text-panel-heading hover:bg-panel-hover'}`}>
                                                {ancestralBusy === a.id ? <Loader2 size={13} className="animate-spin" /> : a.recherche_ancestrale_payee ? <Check size={13} /> : <Landmark size={13} />}
                                                {a.recherche_ancestrale_payee ? <T>Recherche ancestrale : payée</T> : <T>Recherche ancestrale : non payée</T>}
                                            </button>
                                            <button onClick={() => downloadZip(a.id, a.application_ref)} disabled={zipEnCours === a.id}
                                                className="bg-panel-action hover:bg-panel-action-hover text-panel-on-action disabled:opacity-50 font-medium text-xs px-3 py-1.5 rounded-lg flex items-center gap-1.5">
                                                {zipEnCours === a.id ? <Loader2 size={13} className="animate-spin" /> : <Download size={13} />} <T>Télécharger ZIP</T></button>
                                            <button onClick={() => resetDocs(a)} disabled={resettingId === a.id}
                                                title={t('Efface toutes les pièces jointes (garde le dossier + paiement) pour permettre un nouveau dépôt propre via relance')}
                                                className="bg-panel-action hover:bg-panel-action-hover text-panel-on-action disabled:opacity-50 font-medium text-xs px-3 py-1.5 rounded-lg flex items-center gap-1.5">
                                                {resettingId === a.id ? <Loader2 size={13} className="animate-spin" /> : <RotateCcw size={13} />} <T>Réinitialiser les pièces</T>
                                            </button>
                                            <button
                                                onClick={() => sendRelance(a.id, 'docs')}
                                                disabled={relanceState[`${a.id}:docs`] === 'sending'}
                                                title={t('Écran léger : le client re-dépose uniquement les pièces manquantes (sans nouveau paiement)')}
                                                className={`font-medium text-xs px-3 py-1.5 rounded-lg flex items-center gap-1.5 text-panel-on-action transition-colors ${relanceState[`${a.id}:docs`] === 'sent' ? 'bg-panel-action' : 'bg-panel-action hover:bg-panel-action-hover'}`}
                                            >
                                                {relanceState[`${a.id}:docs`] === 'sending'
                                                    ? <><Loader2 size={13} className="animate-spin" /> <T>Envoi…</T></>
                                                    : relanceState[`${a.id}:docs`] === 'sent'
                                                        ? <><Check size={13} /> <T>Relance envoyée</T></>
                                                        : <><Mail size={13} /> <T>Relancer (documents)</T></>}
                                            </button>
                                            <button
                                                onClick={() => copyResumeLink(a.id)}
                                                title={t('Copie le lien de reprise (pièces) pour l\'envoyer par WhatsApp si l\'email ne passe pas')}
                                                className={`font-medium text-xs px-3 py-1.5 rounded-lg flex items-center gap-1.5 text-panel-on-action transition-colors ${copiedId === a.id ? 'bg-panel-action' : 'bg-panel-action hover:bg-panel-action-hover'}`}
                                            >
                                                {copiedId === a.id ? <><Check size={13} /> <T>Lien copié</T></> : <><Copy size={13} /> <T>Copier le lien</T></>}
                                            </button>
                                            {/* Dépôt client à nommage libre : RÉSERVÉ aux dossiers payés */}
                                            {isPaidStatus(a.payment_status) && (
                                                <button
                                                    onClick={() => copyDepotLink(a.id)}
                                                    title={t('Envoie au client un lien pour déposer LUI-MÊME des pièces qu\'il nomme (dossier payé)')}
                                                    className={`font-medium text-xs px-3 py-1.5 rounded-lg flex items-center gap-1.5 text-panel-on-action transition-colors ${depotCopiedId === a.id ? 'bg-panel-action' : 'bg-panel-action hover:bg-panel-action-hover'}`}
                                                >
                                                    {depotCopiedId === a.id ? <><Check size={13} /> <T>Lien dépôt copié</T></> : <><Send size={13} /> <T>Demander des pièces au client</T></>}
                                                </button>
                                            )}
                                            <button
                                                onClick={() => sendRelance(a.id, 'full')}
                                                disabled={relanceState[`${a.id}:full`] === 'sending'}
                                                title={t('Formulaire complet pré-rempli : à utiliser si des informations aussi doivent être corrigées (sans nouveau paiement)')}
                                                className={`font-medium text-xs px-3 py-1.5 rounded-lg flex items-center gap-1.5 text-panel-on-action transition-colors ${relanceState[`${a.id}:full`] === 'sent' ? 'bg-panel-action' : 'bg-panel-action hover:bg-panel-action-hover'}`}
                                            >
                                                {relanceState[`${a.id}:full`] === 'sending'
                                                    ? <><Loader2 size={13} className="animate-spin" /> <T>Envoi…</T></>
                                                    : relanceState[`${a.id}:full`] === 'sent'
                                                        ? <><Check size={13} /> <T>Relance envoyée</T></>
                                                        : <><Mail size={13} /> <T>Relancer (dossier complet)</T></>}
                                            </button>
                                            {NATIONALITE_STATUTS_EDITABLES.filter(s => s !== a.status).map(s => (
                                                <button key={s} onClick={() => updateStatus(a.id, s)} className={`text-xs font-medium px-3 py-1.5 rounded-lg transition-colors ${statut(s).solid}`}>{statut(s).label}</button>
                                            ))}
                                            <button onClick={() => deleteApp(a)} disabled={deletingId === a.id} className="ml-auto bg-[var(--panel-danger)] hover:bg-[var(--panel-danger)] text-panel-on-action font-medium text-xs px-3 py-1.5 rounded-lg flex items-center gap-1.5 disabled:opacity-50">
                                                {deletingId === a.id ? <Loader2 size={13} className="animate-spin" /> : <Trash2 size={13} />} <T>Supprimer</T>
                                            </button>
                                        </div>
                                    </motion.div>
                                )}
                            </motion.div>
                        )
                    })}</div>
                )}
            </div>

            {/* ═══ MODAL PRÉVISUALISATION DOCUMENTS ═══ */}
            {previewApp && (
                <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[var(--panel-overlay)] " onClick={() => setPreviewApp(null)}>
                    <div className="w-full max-w-4xl max-h-[88vh] overflow-hidden flex flex-col bg-panel-surface border border-panel-border rounded-2xl shadow-2xl" onClick={e => e.stopPropagation()}>
                        <div className="flex items-center justify-between px-6 py-4 border-b border-panel-border">
                            <div>
                                <h3 className="text-lg font-medium text-panel-heading">Pièces jointes : {previewApp.prenom} {previewApp.nom}</h3>
                                <p className="text-xs text-panel-muted">{previewApp.application_ref}</p>
                            </div>
                            <button onClick={() => setPreviewApp(null)} title="Fermer" className="p-2 rounded-full hover:bg-panel-hover text-panel-muted"><X size={18} /></button>
                        </div>
                        <div className="flex-1 overflow-y-auto p-6">
                            {previewLoading ? (
                                <div className="flex flex-col items-center py-16 text-panel-muted"><Loader2 size={28} className="animate-spin mb-3" />Chargement des documents…</div>
                            ) : previewDocs.length === 0 ? (
                                <div className="text-center py-16 text-panel-muted text-sm">Aucun document exploitable pour ce dossier.</div>
                            ) : (
                                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                                    {previewDocs.map((d, i) => (
                                        <div key={i} className="bg-panel-badge border border-panel-border rounded-xl overflow-hidden flex flex-col">
                                            <div className="h-40 bg-panel-bg flex items-center justify-center overflow-hidden">
                                                {d.url && d.type === 'image'
                                                    ? <img src={d.url} alt={d.label} className="w-full h-full object-cover" />
                                                    : <div className="flex flex-col items-center text-panel-muted">{d.type === 'pdf' ? <FileText size={34} /> : <ImageIcon size={34} />}<span className="text-xs mt-2 uppercase">{d.type}</span></div>}
                                            </div>
                                            <div className="p-3 flex-1 flex flex-col gap-2">
                                                <p className="text-xs font-medium text-panel-heading leading-snug line-clamp-2">{d.label}</p>
                                                {d.url
                                                    ? <a href={d.url} target="_blank" rel="noopener noreferrer" className="mt-auto inline-flex items-center gap-1 text-xs font-medium text-panel-muted hover:text-panel-muted"><ExternalLink size={12} /> Ouvrir en plein écran</a>
                                                    : <span className="mt-auto text-xs text-panel-retard">Fichier indisponible</span>}
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            )}
                        </div>
                    </div>
                </div>
            )}

            {/* ═══ MODAL ÉDITION DEMANDE ═══ */}
            {editApp && (
                <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[var(--panel-overlay)] " onClick={() => setEditApp(null)}>
                    <div className="w-full max-w-2xl max-h-[88vh] overflow-hidden flex flex-col bg-panel-surface border border-panel-border rounded-2xl shadow-2xl" onClick={e => e.stopPropagation()}>
                        <div className="flex items-center justify-between px-6 py-4 border-b border-panel-border">
                            <h3 className="text-lg font-medium text-panel-heading flex items-center gap-2"><Pencil size={16} className="text-panel-muted" /> Éditer la demande : {editApp.application_ref}</h3>
                            <button onClick={() => setEditApp(null)} title="Fermer" className="p-2 rounded-full hover:bg-panel-hover text-panel-muted"><X size={18} /></button>
                        </div>
                        <div className="flex-1 overflow-y-auto p-6 grid grid-cols-1 sm:grid-cols-2 gap-4">
                            {([
                                ['nom', 'Nom'], ['prenom', 'Prénom'], ['email', 'Email'], ['telephone', 'Téléphone'],
                                ['genre', 'Genre'], ['date_naissance', 'Date de naissance'], ['pays_naissance', 'Pays de naissance'],
                                ['ville_naissance', 'Ville de naissance'], ['nationalite', 'Nationalité'], ['pays_residence', 'Pays de résidence'],
                                ['adresse_residence', 'Adresse'], ['profession', 'Profession'],
                                ['numero_document', "N° pièce d'identité"], ['type_document_identite', "Type de pièce"],
                                ['pere_nom', 'Nom du père'], ['pere_prenom', 'Prénom du père'],
                                ['mere_nom', 'Nom de la mère'], ['mere_prenom', 'Prénom de la mère'],
                                ['amount', 'Montant'], ['currency', 'Devise'],
                            ] as Array<[keyof Application, string]>).map(([key, label]) => (
                                <div key={key as string}>
                                    <label className="block text-xs font-medium text-panel-muted   mb-1.5">{label}</label>
                                    <input
                                        value={String(editForm[key] ?? '')}
                                        onChange={e => setEditForm(f => ({ ...f, [key]: e.target.value }))}
                                        className="w-full bg-panel-surface border border-panel-border rounded-xl px-4 py-2.5 text-panel-heading text-sm focus:outline-none focus:border-panel-border"
                                    />
                                </div>
                            ))}
                            <div className="sm:col-span-2">
                                <label className="block text-xs font-medium text-panel-muted   mb-1.5">Statut du paiement</label>
                                <select aria-label="Statut du paiement" value={String(editForm.payment_status ?? '')} onChange={e => setEditForm(f => ({ ...f, payment_status: e.target.value }))} title="Statut paiement" className="w-full bg-panel-surface border border-panel-border rounded-xl px-4 py-2.5 text-panel-heading text-sm focus:outline-none focus:border-panel-border">
                                    <option value="payé">payé</option>
                                    <option value="gratuit">gratuit</option>
                                    <option value="en_attente">en_attente</option>
                                    <option value="a_verifier">a_verifier</option>
                                </select>
                            </div>
                            <div className="sm:col-span-2">
                                <label className="block text-xs font-medium text-panel-muted   mb-1.5">Description afro-descendance</label>
                                <textarea aria-label="Description afro-descendance" rows={3} value={String(editForm.afro_descendant_description ?? '')} onChange={e => setEditForm(f => ({ ...f, afro_descendant_description: e.target.value }))} className="w-full bg-panel-surface border border-panel-border rounded-xl px-4 py-2.5 text-panel-heading text-sm focus:outline-none focus:border-panel-border resize-none" />
                            </div>
                            {/* Gestionnaire de fichiers : voir / supprimer / ajouter (couleurs slate immunisées) */}
                            <div className="sm:col-span-2">
                                <label className="block text-xs font-medium text-panel-muted   mb-1.5">Documents du client ({editDocs.length})</label>
                                <div className="rounded-xl border border-panel-border bg-panel-surface p-3 space-y-2">
                                    {editDocsLoading ? (
                                        <div className="flex items-center gap-2 text-panel-muted text-xs py-2"><Loader2 size={14} className="animate-spin" /> Chargement des fichiers…</div>
                                    ) : editDocs.length === 0 ? (
                                        <p className="text-xs text-panel-muted py-2">Aucun fichier pour ce dossier.</p>
                                    ) : editDocs.map(d => (
                                        <div key={d.path} className="flex items-center gap-3 bg-panel-surface border border-panel-border rounded-lg px-3 py-2">
                                            <div className="w-8 h-8 rounded-lg bg-panel-surface flex items-center justify-center text-panel-text shrink-0">{d.type === 'image' ? <ImageIcon size={15} /> : <FileText size={15} />}</div>
                                            <div className="flex-1 min-w-0"><p className="text-[13px] font-semibold text-panel-text truncate">{d.label}</p><p className="text-xs text-panel-muted  ">{d.ext || 'fichier'}</p></div>
                                            {d.url && <a href={d.url} target="_blank" rel="noreferrer" title="Voir" className="p-1.5 rounded-lg text-panel-text hover:bg-panel-hover transition-colors"><Eye size={15} /></a>}
                                            <label title="Modifier / remplacer ce fichier" className={`p-1.5 rounded-lg text-panel-accent hover:bg-panel-hover transition-colors ${editDocBusy ? 'opacity-50 pointer-events-none' : 'cursor-pointer'}`}>
                                                <Replace size={15} />
                                                <input type="file" accept=".pdf,.jpg,.jpeg,.png,.webp,.heic,.heif,.doc,.docx,.xls,.xlsx,.csv,.ppt,.pptx,.ods,.odt,.rtf,.txt" className="hidden" disabled={editDocBusy}
                                                    onChange={e => { const f = e.target.files?.[0]; if (f) replaceEditDoc(d.path, f); e.currentTarget.value = '' }} />
                                            </label>
                                            <button onClick={() => deleteEditDoc(d.path)} disabled={editDocBusy} title="Supprimer" className="p-1.5 rounded-lg text-panel-retard hover:bg-panel-hover disabled:opacity-50 transition-colors"><Trash2 size={15} /></button>
                                        </div>
                                    ))}
                                    <label className="mt-1 flex items-center justify-center gap-2 px-3 py-2.5 rounded-lg border border-dashed border-panel-border-strong text-panel-text text-xs font-medium cursor-pointer hover:border-panel-accent hover:text-panel-accent transition-colors">
                                        {editDocBusy ? <Loader2 size={14} className="animate-spin" /> : <UploadCloud size={15} />} Ajouter un fichier depuis l&apos;ordinateur
                                        <input type="file" accept=".pdf,.jpg,.jpeg,.png,.webp,.heic,.heif,.doc,.docx,.xls,.xlsx,.csv,.ppt,.pptx,.ods,.odt,.rtf,.txt" className="hidden" disabled={editDocBusy}
                                            onChange={e => { const f = e.target.files?.[0]; if (f) addEditDoc(f); e.currentTarget.value = '' }} />
                                    </label>
                                </div>
                            </div>
                        </div>
                        <div className="px-6 py-4 border-t border-panel-border flex justify-end gap-3">
                            <button onClick={() => setEditApp(null)} className="px-4 py-2 rounded-xl border border-panel-border text-panel-muted text-sm font-medium hover:bg-panel-hover">Annuler</button>
                            <button onClick={saveEdit} disabled={savingEdit} className="px-5 py-2 rounded-xl bg-panel-action hover:bg-panel-action-hover text-panel-on-action text-sm font-medium flex items-center gap-2 disabled:opacity-60">
                                {savingEdit ? <Loader2 size={15} className="animate-spin" /> : <Check size={15} />} Enregistrer
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* ═══ MODAL AJOUT DE DOCUMENTS (admin, nommage libre) ═══ */}
            {addDocsApp && (
                <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[var(--panel-overlay)] " onClick={() => !addingDocs && setAddDocsApp(null)}>
                    <div className="w-full max-w-2xl max-h-[88vh] overflow-hidden flex flex-col bg-panel-surface border border-panel-border rounded-2xl shadow-2xl" onClick={e => e.stopPropagation()}>
                        <div className="flex items-center justify-between px-6 py-4 border-b border-panel-border">
                            <div>
                                <h3 className="text-lg font-medium text-panel-heading flex items-center gap-2"><FilePlus size={18} className="text-panel-accent" /> Ajouter des documents</h3>
                                <p className="text-xs text-panel-muted">{addDocsApp.prenom} {addDocsApp.nom} : {addDocsApp.application_ref}</p>
                            </div>
                            <button onClick={() => !addingDocs && setAddDocsApp(null)} title="Fermer" className="p-2 rounded-full hover:bg-panel-hover text-panel-muted"><X size={18} /></button>
                        </div>
                        <div className="flex-1 overflow-y-auto p-6 space-y-3">
                            <p className="text-xs text-panel-muted">Nommez chaque pièce vous-même, puis choisissez le fichier. Formats : PDF, image, Word.</p>
                            {docRows.map((r, i) => (
                                <div key={r.id} className="flex flex-col sm:flex-row gap-2 items-stretch sm:items-center bg-panel-surface border border-panel-border rounded-xl p-3">
                                    <input aria-label="Nom de la pièce (ex : Acte de naissance)"
                                        type="text" value={r.label}
                                        onChange={e => setDocRows(prev => prev.map(x => x.id === r.id ? { ...x, label: e.target.value } : x))}
                                        placeholder="Nom de la pièce (ex : Acte de naissance)"
                                        className="flex-1 bg-panel-badge border border-panel-border rounded-lg px-3 py-2 text-sm text-panel-heading focus:outline-none focus:border-panel-accent"
                                    />
                                    <label className="flex items-center gap-2 px-3 py-2 rounded-lg bg-panel-badge border border-panel-border text-xs text-panel-text cursor-pointer hover:bg-panel-hover whitespace-nowrap">
                                        <UploadCloud size={14} className="text-panel-accent" />
                                        <span className="truncate max-w-[150px]">{r.file ? r.file.name : 'Choisir un fichier'}</span>
                                        <input type="file" accept=".pdf,.jpg,.jpeg,.png,.webp,.heic,.heif,.doc,.docx" className="hidden"
                                            onChange={e => { const f = e.target.files?.[0] || null; setDocRows(prev => prev.map(x => x.id === r.id ? { ...x, file: f } : x)) }} />
                                    </label>
                                    {docRows.length > 1 && (
                                        <button onClick={() => setDocRows(prev => prev.filter(x => x.id !== r.id))} title="Retirer" className="p-2 rounded-lg text-panel-retard hover:bg-panel-hover self-center"><Trash2 size={15} /></button>
                                    )}
                                </div>
                            ))}
                            <button onClick={() => setDocRows(prev => [...prev, newRow()])} className="flex items-center gap-1.5 text-xs font-medium text-panel-accent hover:text-panel-accent"><Plus size={14} /> Ajouter une autre pièce</button>
                        </div>
                        <div className="px-6 py-4 border-t border-panel-border flex justify-end gap-3">
                            <button onClick={() => setAddDocsApp(null)} disabled={addingDocs} className="px-4 py-2 rounded-xl border border-panel-border text-panel-muted text-sm font-medium hover:bg-panel-hover disabled:opacity-50">Annuler</button>
                            <button onClick={submitAddDocs} disabled={addingDocs} className="px-5 py-2 rounded-xl bg-panel-action hover:bg-panel-action-hover text-panel-on-action text-sm font-medium flex items-center gap-2 disabled:opacity-60">
                                {addingDocs ? <Loader2 size={15} className="animate-spin" /> : <Check size={15} />} Enregistrer les pièces
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* ═══ MODAL FICHE D'ANALYSE (light premium) ═══ */}
            {ficheApp && (
                <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[var(--panel-overlay)] " onClick={() => !ficheBusy && setFicheApp(null)}>
                    <div className="w-full max-w-5xl max-h-[93vh] overflow-hidden flex flex-col bg-panel-surface rounded-3xl border border-panel-border shadow-[0_30px_80px_-20px_rgba(15,23,42,0.45)]" onClick={e => e.stopPropagation()}>
                        <div className="flex items-center justify-between px-7 py-5 border-b border-panel-border">
                            <div className="flex items-center gap-3">
                                {ficheStep !== 'choose' && (
                                    <button onClick={() => setFicheStep(ficheData ? 'form' : 'choose')} title="Retour" className="p-2 rounded-xl hover:bg-panel-hover text-panel-muted transition-colors"><ArrowLeft size={17} /></button>
                                )}
                                <div className="w-10 h-10 rounded-2xl bg-panel-accent-soft flex items-center justify-center text-panel-accent"><ClipboardList size={19} /></div>
                                <div>
                                    <h3 className="text-[17px] font-medium text-panel-heading tracking-tight">Fiche d&apos;analyse</h3>
                                    <p className="text-[12px] text-panel-muted font-medium">{ficheApp.prenom} {ficheApp.nom} · <span className="font-mono text-panel-muted">{ficheApp.application_ref}</span></p>
                                </div>
                            </div>
                            <button onClick={() => !ficheBusy && setFicheApp(null)} title="Fermer" className="p-2 rounded-xl hover:bg-panel-hover text-panel-muted transition-colors"><X size={18} /></button>
                        </div>

                        {/* STEP CHOOSE */}
                        {ficheStep === 'choose' && (
                            <div className="p-7 grid grid-cols-1 sm:grid-cols-2 gap-4">
                                <button onClick={runAuto} disabled={ficheBusy} className="text-left p-6 rounded-xl border border-panel-border hover:border-panel-accent  transition-colors disabled:opacity-60 group">
                                    <div className="w-12 h-12 rounded-2xl bg-panel-accent-soft flex items-center justify-center mb-4 text-panel-accent  transition-transform">{ficheBusy ? <Loader2 size={22} className="animate-spin" /> : <Wand2 size={22} />}</div>
                                    <h4 className="text-panel-heading font-medium text-[15px] mb-1.5">Automatique</h4>
                                    <p className="text-[13px] text-panel-muted leading-relaxed">Le système détecte les pièces manquantes et les formats non conformes, génère la fiche et rédige l&apos;e-mail par IA.</p>
                                </button>
                                <button onClick={startManual} disabled={ficheBusy} className="text-left p-6 rounded-xl border border-panel-border hover:border-panel-border-strong  transition-colors disabled:opacity-60 group">
                                    <div className="w-12 h-12 rounded-2xl bg-panel-badge flex items-center justify-center mb-4 text-panel-muted  transition-transform"><PenLine size={22} /></div>
                                    <h4 className="text-panel-heading font-medium text-[15px] mb-1.5">Manuelle</h4>
                                    <p className="text-[13px] text-panel-muted leading-relaxed">Vous composez la fiche champ par champ (diagnostic, pièces, statuts, prochaines étapes), puis prévisualisez avant l&apos;envoi.</p>
                                </button>
                            </div>
                        )}

                        {/* STEP FORM */}
                        {ficheStep === 'form' && ficheData && (
                            <>
                                <div className="flex-1 overflow-y-auto px-7 py-6 space-y-5">
                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                        <div><label className="block text-xs font-medium text-panel-muted   mb-1.5">Statut (badge)</label>
                                            <select aria-label="Statut (badge)" value={ficheData.statutBadge} onChange={e => setF({ statutBadge: e.target.value })} className="w-full bg-panel-alt border border-panel-border rounded-xl px-3.5 py-2.5 text-sm text-panel-heading focus:outline-none focus:border-panel-accent focus:ring-2 focus:ring-panel-accent-soft">
                                                <option>Non conforme - action requise</option><option>Dossier incomplet</option><option>Dossier a verifier</option><option>Dossier complet</option>
                                            </select></div>
                                        <div><label className="block text-xs font-medium text-panel-muted   mb-1.5">Type de tableau</label>
                                            <select aria-label="Type de tableau" value={ficheData.piecesColMode || 'motif'} onChange={e => setF({ piecesColMode: e.target.value as 'motif' | 'filiation' })} className="w-full bg-panel-alt border border-panel-border rounded-xl px-3.5 py-2.5 text-sm text-panel-heading focus:outline-none focus:border-panel-accent focus:ring-2 focus:ring-panel-accent-soft">
                                                <option value="motif">Conformité (document · statut · motif)</option><option value="filiation">Généalogie (pièce · filiation · statut)</option>
                                            </select></div>
                                    </div>
                                    <button type="button" onClick={fillGenealogie} className="inline-flex items-center gap-1.5 text-[12px] font-medium text-panel-muted hover:text-panel-heading bg-panel-badge hover:bg-panel-hover px-3 py-1.5 rounded-lg transition-colors"><Wand2 size={13} /> Pré-remplir « Modalités de régularisation » (généalogie, 2 options)</button>
                                    <div><label className="block text-xs font-medium text-panel-muted   mb-1.5">Objet</label>
                                        <input aria-label="Objet" value={ficheData.objet} onChange={e => setF({ objet: e.target.value })} className="w-full bg-panel-alt border border-panel-border rounded-xl px-3.5 py-2.5 text-sm text-panel-heading focus:outline-none focus:border-panel-accent focus:ring-2 focus:ring-panel-accent-soft" /></div>
                                    <div><label className="block text-xs font-medium text-panel-muted   mb-1.5">Encadré exigence de format <span className="text-panel-muted normal-case font-medium">(vide = masqué)</span></label>
                                        <textarea aria-label="Encadré exigence de format (vide = masqué)" rows={2} value={ficheData.formatWarning || ''} onChange={e => setF({ formatWarning: e.target.value })} className="w-full bg-panel-alt border border-panel-border rounded-xl px-3.5 py-2.5 text-sm text-panel-heading focus:outline-none focus:border-panel-accent focus:ring-2 focus:ring-panel-accent-soft resize-none" placeholder="Ex : Tout document en mode photo n'est pas utilisable : format PDF obligatoire." /></div>
                                    <div><label className="block text-xs font-medium text-panel-muted   mb-1.5">Diagnostic général</label>
                                        <textarea aria-label="Diagnostic général" rows={3} value={ficheData.diagnostic} onChange={e => setF({ diagnostic: e.target.value })} className="w-full bg-panel-alt border border-panel-border rounded-xl px-3.5 py-2.5 text-sm text-panel-heading focus:outline-none focus:border-panel-accent focus:ring-2 focus:ring-panel-accent-soft resize-none" /></div>
                                    <div>
                                        <label className="block text-xs font-medium text-panel-muted   mb-2">{(ficheData.piecesColMode === 'filiation') ? 'Pièces manquantes' : 'Pièces à régulariser'}</label>
                                        <div className="space-y-2">
                                            {ficheData.pieces.map((p, i) => (
                                                <div key={i} className="grid grid-cols-12 gap-2 items-center">
                                                    <input value={p.document} onChange={e => setF({ pieces: ficheData.pieces.map((x, k) => k === i ? { ...x, document: e.target.value } : x) })} placeholder={ficheData.piecesColMode === 'filiation' ? 'Pièce requise' : 'Document'} className="col-span-4 bg-panel-alt border border-panel-border rounded-lg px-2.5 py-2 text-[13px] text-panel-heading focus:outline-none focus:border-panel-accent" />
                                                    {ficheData.piecesColMode === 'filiation'
                                                        ? <input aria-label="Lien de filiation" value={p.filiation || ''} onChange={e => setF({ pieces: ficheData.pieces.map((x, k) => k === i ? { ...x, filiation: e.target.value } : x) })} placeholder="Lien de filiation" className="col-span-4 bg-panel-alt border border-panel-border rounded-lg px-2.5 py-2 text-[13px] text-panel-heading focus:outline-none focus:border-panel-accent" />
                                                        : <input aria-label="Motif / exigence" value={p.motif} onChange={e => setF({ pieces: ficheData.pieces.map((x, k) => k === i ? { ...x, motif: e.target.value } : x) })} placeholder="Motif / exigence" className="col-span-4 bg-panel-alt border border-panel-border rounded-lg px-2.5 py-2 text-[13px] text-panel-heading focus:outline-none focus:border-panel-accent" />}
                                                    <select value={p.statut} onChange={e => setF({ pieces: ficheData.pieces.map((x, k) => k === i ? { ...x, statut: e.target.value } : x) })} className="col-span-3 bg-panel-alt border border-panel-border rounded-lg px-2 py-2 text-[13px] text-panel-heading focus:outline-none focus:border-panel-accent">
                                                        <option>Manquant</option><option>Manquants</option><option>Absent</option><option>Absents</option><option>Format photo</option><option>Non conforme</option><option>Illisible</option><option>À vérifier</option>
                                                    </select>
                                                    <button onClick={() => setF({ pieces: ficheData.pieces.filter((_, k) => k !== i) })} title="Retirer" className="col-span-1 p-2 rounded-lg text-panel-retard hover:bg-[#FDECEA] justify-self-center transition-colors"><Trash2 size={15} /></button>
                                                </div>
                                            ))}
                                        </div>
                                        <button onClick={() => setF({ pieces: [...ficheData.pieces, { document: '', statut: 'Manquant', motif: '', filiation: '' }] })} className="mt-2.5 inline-flex items-center gap-1.5 text-[13px] font-medium text-panel-accent hover:text-panel-accent transition-colors"><Plus size={15} /> Ajouter une pièce</button>
                                    </div>
                                    <div><label className="block text-xs font-medium text-panel-muted   mb-1.5">Intro « prochaines étapes »</label>
                                        <input aria-label="Intro « prochaines étapes »" value={ficheData.nextStepsIntro || ''} onChange={e => setF({ nextStepsIntro: e.target.value })} className="w-full bg-panel-alt border border-panel-border rounded-xl px-3.5 py-2.5 text-sm text-panel-heading focus:outline-none focus:border-panel-accent focus:ring-2 focus:ring-panel-accent-soft" /></div>
                                    <div>
                                        <label className="block text-xs font-medium text-panel-muted   mb-2">Encadrés (options / RDV)</label>
                                        <div className="space-y-2.5">
                                            {(ficheData.nextStepsBoxes || []).map((b, i) => (
                                                <div key={i} className="rounded-xl border border-panel-border bg-panel-surface p-3 space-y-2">
                                                    <div className="flex gap-2">
                                                        <input aria-label="Titre de l'encadré" value={b.title} onChange={e => setF({ nextStepsBoxes: (ficheData.nextStepsBoxes || []).map((x, k) => k === i ? { ...x, title: e.target.value } : x) })} placeholder="Titre de l'encadré" className="flex-1 bg-panel-surface border border-panel-border rounded-lg px-2.5 py-1.5 text-[13px] text-panel-heading focus:outline-none focus:border-panel-accent" />
                                                        <select value={b.tone || 'blue'} onChange={e => setF({ nextStepsBoxes: (ficheData.nextStepsBoxes || []).map((x, k) => k === i ? { ...x, tone: e.target.value as 'blue' | 'yellow' } : x) })} className="bg-panel-surface border border-panel-border rounded-lg px-2 py-1.5 text-[13px] text-panel-heading focus:outline-none focus:border-panel-accent"><option value="blue">Bleu</option><option value="yellow">Jaune</option></select>
                                                        <button onClick={() => setF({ nextStepsBoxes: (ficheData.nextStepsBoxes || []).filter((_, k) => k !== i) })} title="Retirer" className="p-1.5 rounded-lg text-panel-retard hover:bg-[#FDECEA] transition-colors"><Trash2 size={15} /></button>
                                                    </div>
                                                    <textarea aria-label="Contenu (ex : Forfait recherche généalogique 250 €)" rows={2} value={b.body} onChange={e => setF({ nextStepsBoxes: (ficheData.nextStepsBoxes || []).map((x, k) => k === i ? { ...x, body: e.target.value } : x) })} placeholder="Contenu (ex : Forfait recherche généalogique 250 €)" className="w-full bg-panel-surface border border-panel-border rounded-lg px-2.5 py-1.5 text-[13px] text-panel-heading focus:outline-none focus:border-panel-accent resize-none" />
                                                </div>
                                            ))}
                                        </div>
                                        {(ficheData.nextStepsBoxes || []).length < 2 && (
                                            <button onClick={() => setF({ nextStepsBoxes: [...(ficheData.nextStepsBoxes || []), { title: '', body: '', tone: 'yellow' }] })} className="mt-2.5 inline-flex items-center gap-1.5 text-[13px] font-medium text-panel-accent hover:text-panel-accent transition-colors"><Plus size={15} /> Ajouter un encadré</button>
                                        )}
                                    </div>
                                    <div><label className="block text-xs font-medium text-panel-muted   mb-1.5">Note finale épinglée <span className="text-panel-muted normal-case font-medium">(vide = masquée)</span></label>
                                        <textarea aria-label="Note finale épinglée (vide = masquée)" rows={2} value={ficheData.finalNote || ''} onChange={e => setF({ finalNote: e.target.value })} className="w-full bg-panel-alt border border-panel-border rounded-xl px-3.5 py-2.5 text-sm text-panel-heading focus:outline-none focus:border-panel-accent focus:ring-2 focus:ring-panel-accent-soft resize-none" placeholder="Ex : Merci d'informer l'équipe RGB de l'option retenue…" /></div>
                                </div>
                                <div className="px-7 py-4 border-t border-panel-border flex justify-end gap-3">
                                    <button onClick={() => setFicheStep('choose')} className="px-4 py-2.5 rounded-xl border border-panel-border text-panel-faint text-sm font-medium hover:bg-panel-hover transition-colors">Retour</button>
                                    <button onClick={previewManual} disabled={ficheBusy} className="px-5 py-2.5 rounded-xl bg-panel-action hover:bg-panel-action-hover text-panel-on-action text-sm font-medium flex items-center gap-2 disabled:opacity-60 transition-colors ">
                                        {ficheBusy ? <Loader2 size={15} className="animate-spin" /> : <Eye size={15} />} Prévisualiser
                                    </button>
                                </div>
                            </>
                        )}

                        {/* STEP PREVIEW */}
                        {ficheStep === 'preview' && (
                            <>
                                <div className="flex-1 overflow-y-auto grid grid-cols-1 lg:grid-cols-2 min-h-[320px]">
                                    <div className="p-5 border-b lg:border-b-0 lg:border-r border-panel-border bg-panel-badge">
                                        <p className="text-xs font-medium text-panel-muted   mb-2.5">Aperçu de la fiche</p>
                                        {fichePdfUrl
                                            ? <iframe title="Aperçu fiche" src={fichePdfUrl} className="w-full h-[460px] rounded-xl bg-white border border-slate-200 shadow-sm" />
                                            : <div className="h-[460px] flex items-center justify-center text-panel-muted"><Loader2 className="animate-spin" /></div>}
                                    </div>
                                    <div className="p-5 space-y-3">
                                        <p className="text-xs font-medium text-panel-muted  ">E-mail au client {ficheApp.email ? <span className="text-panel-muted normal-case font-medium">→ {ficheApp.email}</span> : <span className="text-panel-retard normal-case font-semibold">(aucun e-mail !)</span>}</p>
                                        <input aria-label="Objet de l'e-mail" value={ficheEmail.subject} onChange={e => setFicheEmail(v => ({ ...v, subject: e.target.value }))} placeholder="Objet de l'e-mail" className="w-full bg-panel-alt border border-panel-border rounded-xl px-3.5 py-2.5 text-sm text-panel-heading focus:outline-none focus:border-panel-accent focus:ring-2 focus:ring-panel-accent-soft" />
                                        <textarea aria-label="Message (rédigé par l'IA, modifiable)" rows={15} value={ficheEmail.body} onChange={e => setFicheEmail(v => ({ ...v, body: e.target.value }))} placeholder="Message (rédigé par l'IA, modifiable)" className="w-full bg-panel-alt border border-panel-border rounded-xl px-3.5 py-2.5 text-sm text-panel-heading focus:outline-none focus:border-panel-accent focus:ring-2 focus:ring-panel-accent-soft resize-none leading-relaxed" />
                                        <p className="inline-flex items-center gap-1.5 text-[12px] text-panel-muted"><Wand2 size={13} className="text-panel-muted" /> Message rédigé par l&apos;assistant IA : ajustable avant l&apos;envoi.</p>
                                    </div>
                                </div>
                                <div className="px-7 py-4 border-t border-panel-border flex justify-between gap-3">
                                    <a href={fichePdfUrl || '#'} download={`Fiche-Analyse-${ficheApp.nom || 'client'}.pdf`} className="px-4 py-2.5 rounded-xl border border-panel-border text-panel-faint text-sm font-medium hover:bg-panel-hover flex items-center gap-2 transition-colors"><Download size={15} /> Télécharger</a>
                                    <button onClick={sendFiche} disabled={ficheBusy || !ficheApp.email} className="px-5 py-2.5 rounded-xl bg-panel-action hover:bg-panel-action-hover text-panel-on-action text-sm font-medium flex items-center gap-2 disabled:opacity-50 transition-colors ">
                                        {ficheBusy ? <Loader2 size={15} className="animate-spin" /> : <Send size={15} />} Envoyer au client
                                    </button>
                                </div>
                            </>
                        )}
                    </div>
                </div>
            )}

            {/* ═══════════════════════════════════════════════════════
                CODES D'INVITATION
                ═══════════════════════════════════════════════════════ */}
            {invitationsOuvert && (
                <div className="fixed inset-0 z-[70] bg-[var(--panel-overlay)]  flex items-start justify-center p-4 overflow-y-auto">
                    <div className="bg-panel-surface rounded-2xl w-full max-w-3xl my-8 shadow-2xl overflow-hidden">

                        <div className="px-7 py-5 border-b border-panel-border flex items-center justify-between">
                            <div>
                                <h3 className="text-lg font-medium text-panel-heading flex items-center gap-2">
                                    <Copy size={18} className="text-panel-muted" /> Codes d’invitation
                                </h3>
                                <p className="text-[12px] text-panel-muted mt-0.5">
                                    Le client remplit lui-même le formulaire ; le code remplace le règlement.
                                </p>
                            </div>
                            <button onClick={() => setInvitationsOuvert(false)} className="text-panel-muted hover:text-panel-heading transition-colors" aria-label="Fermer">
                                <X size={20} />
                            </button>
                        </div>

                        <div className="px-7 py-6 max-h-[70vh] overflow-y-auto space-y-6">

                            {/* ── Génération ── */}
                            <section className="bg-panel-alt border border-panel-border rounded-xl p-4">
                                <p className="text-xs font-medium   text-panel-muted mb-3">Générer un code</p>

                                <div className="flex flex-wrap gap-2 mb-3">
                                    {([
                                        { c: 'couvre_dossier', l: 'Frais de dossier' },
                                        { c: 'couvre_ancestrale', l: 'Recherche ancestrale' },
                                    ] as const).map(o => {
                                        const actif = nouvelleInvit[o.c]
                                        return (
                                            <button
                                                key={o.c}
                                                type="button"
                                                onClick={() => setNouvelleInvit(n => ({ ...n, [o.c]: !n[o.c] }))}
                                                className={`px-4 py-2.5 rounded-xl text-[12px] font-medium border transition-colors flex items-center gap-2 ${actif
                                                    ? 'bg-panel-action text-panel-on-action border-panel-accent'
                                                    : 'bg-panel-surface text-panel-faint border-panel-border hover:border-panel-border-strong'}`}
                                            >
                                                {actif ? <Check size={13} /> : <X size={13} />} {o.l}
                                            </button>
                                        )
                                    })}
                                </div>
                                <p className="text-xs text-panel-muted mb-3">
                                    Cochez « Recherche ancestrale » pour que le même code couvre aussi ce forfait
                                    s’il est proposé au client après sa demande.
                                </p>

                                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                                    <label className="block sm:col-span-2">
                                        <span className="text-xs font-medium text-panel-muted">Réserver à un email (facultatif)</span>
                                        <input aria-label="Le code n’acceptera que cette adresse"
                                            value={nouvelleInvit.email_cible}
                                            onChange={e => setNouvelleInvit(n => ({ ...n, email_cible: e.target.value }))}
                                            placeholder="Le code n’acceptera que cette adresse"
                                            className="mt-1 w-full bg-panel-surface border border-panel-border rounded-xl px-3 py-2.5 text-sm text-panel-heading focus:outline-none focus:border-panel-accent transition-colors"
                                        />
                                    </label>
                                    <label className="block">
                                        <span className="text-xs font-medium text-panel-muted">Validité (jours)</span>
                                        <input
                                            type="number" min="1" max="365"
                                            value={nouvelleInvit.jours_validite}
                                            onChange={e => setNouvelleInvit(n => ({ ...n, jours_validite: e.target.value }))}
                                            className="mt-1 w-full bg-panel-surface border border-panel-border rounded-xl px-3 py-2.5 text-sm text-panel-heading focus:outline-none focus:border-panel-accent transition-colors"
                                        />
                                    </label>
                                    <label className="block sm:col-span-3">
                                        <span className="text-xs font-medium text-panel-muted">Motif</span>
                                        <input aria-label="Ex. carte refusée par sa banque, réglé par virement le 29/08"
                                            value={nouvelleInvit.note}
                                            onChange={e => setNouvelleInvit(n => ({ ...n, note: e.target.value }))}
                                            placeholder="Ex. carte refusée par sa banque, réglé par virement le 29/08"
                                            className="mt-1 w-full bg-panel-surface border border-panel-border rounded-xl px-3 py-2.5 text-sm text-panel-heading focus:outline-none focus:border-panel-accent transition-colors"
                                        />
                                    </label>
                                </div>

                                <button
                                    onClick={genererInvitation}
                                    disabled={invitationsBusy}
                                    className="mt-3 px-5 py-2.5 rounded-xl bg-panel-action hover:bg-panel-action-hover text-panel-on-action text-sm font-medium flex items-center gap-2 disabled:opacity-50 transition-colors"
                                >
                                    {invitationsBusy ? <Loader2 size={15} className="animate-spin" /> : <Plus size={15} />}
                                    Générer le code
                                </button>

                                {invitationErreur && (
                                    <p className="text-[13px] text-panel-retard bg-panel-badge border border-panel-border-strong rounded-xl px-4 py-3 mt-3">
                                        {invitationErreur}
                                    </p>
                                )}
                            </section>

                            {/* ── Liste ── */}
                            <section>
                                <p className="text-xs font-medium   text-panel-muted mb-3">
                                    Codes émis
                                </p>
                                {invitations.length === 0 ? (
                                    <p className="text-[12px] text-panel-muted">Aucun code pour l’instant.</p>
                                ) : (
                                    <div className="space-y-2">
                                        {invitations.map(inv => {
                                            const perime = !!inv.expire_le && new Date(inv.expire_le).getTime() < Date.now()
                                            const etat = inv.statut === 'utilise' ? { l: 'Utilisé', c: 'bg-panel-badge text-panel-muted' }
                                                : inv.statut === 'revoque' ? { l: 'Révoqué', c: 'bg-panel-badge text-panel-retard' }
                                                    : perime ? { l: 'Expiré', c: 'bg-panel-badge text-panel-muted' }
                                                        : { l: 'Actif', c: 'bg-panel-badge text-panel-accent' }
                                            return (
                                                <div key={inv.id} className="border border-panel-border rounded-xl px-4 py-3">
                                                    <div className="flex items-center justify-between gap-3 flex-wrap">
                                                        <div className="min-w-0">
                                                            <div className="flex items-center gap-2 flex-wrap">
                                                                <span className="font-mono font-medium text-[13px] text-panel-heading ">{inv.code}</span>
                                                                <span className={`text-xs font-medium   px-2 py-0.5 rounded-full ${etat.c}`}>{etat.l}</span>
                                                            </div>
                                                            <p className="text-xs text-panel-muted mt-1">
                                                                {inv.couvre_dossier && 'Frais de dossier'}
                                                                {inv.couvre_dossier && inv.couvre_ancestrale && ' + '}
                                                                {inv.couvre_ancestrale && 'Recherche ancestrale'}
                                                                {inv.email_cible && ` · réservé à ${inv.email_cible}`}
                                                                {inv.expire_le && ` · expire le ${new Date(inv.expire_le).toLocaleDateString('fr-FR')}`}
                                                            </p>
                                                            {inv.note && <p className="text-xs text-panel-muted mt-0.5 italic">{inv.note}</p>}
                                                            {inv.statut === 'utilise' && (
                                                                <p className="text-xs text-panel-muted mt-0.5">
                                                                    Consommé par {inv.utilise_par_ref || '—'}
                                                                    {inv.utilise_par_email && ` (${inv.utilise_par_email})`}
                                                                    {inv.utilise_le && ` le ${new Date(inv.utilise_le).toLocaleDateString('fr-FR')}`}
                                                                </p>
                                                            )}
                                                        </div>
                                                        <div className="flex items-center gap-2 shrink-0">
                                                            <button
                                                                onClick={() => { navigator.clipboard.writeText(inv.code); setInvitCopie(inv.code); setTimeout(() => setInvitCopie(null), 1800) }}
                                                                className="px-3 py-1.5 rounded-lg border border-panel-border text-panel-faint text-[12px] font-medium hover:bg-panel-hover flex items-center gap-1.5 transition-colors"
                                                            >
                                                                {invitCopie === inv.code ? <Check size={12} className="text-panel-accent" /> : <Copy size={12} />}
                                                                {invitCopie === inv.code ? 'Copié' : 'Copier'}
                                                            </button>
                                                            {inv.statut === 'actif' && (
                                                                <button
                                                                    onClick={() => revoquerInvitation(inv.code)}
                                                                    className="px-3 py-1.5 rounded-lg border border-panel-border-strong text-panel-retard text-[12px] font-medium hover:bg-[var(--panel-danger)] transition-colors"
                                                                >
                                                                    Révoquer
                                                                </button>
                                                            )}
                                                        </div>
                                                    </div>
                                                </div>
                                            )
                                        })}
                                    </div>
                                )}
                            </section>

                            <p className="text-xs text-panel-muted border-t border-panel-border pt-4">
                                Un dossier ouvert par code d’invitation ne génère <strong>aucune facture</strong> :
                                rien n’est encaissé, et inscrire des frais au compte de résultat créerait une recette
                                que la banque ne verra jamais. Le dossier reste tracé par son moyen de paiement
                                et par le code inscrit dans sa référence. Il apparaît <strong>« paiement à justifier »</strong>
                                jusqu’à ce que vous lui rattachiez la facture émise quand le client règle.
                            </p>
                        </div>
                    </div>
                </div>
            )}

            {/* ═══════════════════════════════════════════════════════
                NOUVEAU DOSSIER — saisie d'un règlement hors passerelle
                ═══════════════════════════════════════════════════════ */}
            {creationOuverte && (
                <div className="fixed inset-0 z-[70] bg-[var(--panel-overlay)]  flex items-start justify-center p-4 overflow-y-auto">
                    <div className="bg-panel-surface rounded-2xl w-full max-w-3xl my-8 shadow-2xl overflow-hidden">

                        <div className="px-7 py-5 border-b border-panel-border flex items-center justify-between">
                            <div>
                                <h3 className="text-lg font-medium text-panel-heading flex items-center gap-2">
                                    <FilePlus size={18} className="text-panel-accent" /> Nouveau dossier de nationalité
                                </h3>
                                <p className="text-[12px] text-panel-muted mt-0.5">
                                    Pour un client qui a réglé hors du site : Mobile Money, virement, TapTap Send, espèces.
                                </p>
                            </div>
                            <button onClick={fermerCreation} className="text-panel-muted hover:text-panel-heading transition-colors" aria-label="Fermer">
                                <X size={20} />
                            </button>
                        </div>

                        {creationBilan ? (
                            /* ── Bilan : ce qui a réellement été créé ── */
                            <div className="px-7 py-8 text-center">
                                <CheckCircle2 size={44} className="mx-auto text-panel-accent mb-3" />
                                <p className="text-panel-heading font-medium text-lg">Dossier créé</p>
                                <p className="text-sm text-panel-faint mt-1">
                                    Référence <span className="font-mono font-medium text-panel-heading">{creationBilan.reference}</span>
                                </p>
                                <p className="text-sm text-panel-faint mt-1">
                                    {creationBilan.pieces > 0
                                        ? `${creationBilan.pieces} ${pluriel(creationBilan.pieces, 'pièce jointe déposée', 'pièces jointes déposées')}.`
                                        : 'Aucune pièce jointe pour l’instant — elles s’ajoutent depuis la fiche du dossier.'}
                                </p>
                                {creationBilan.avertissement && (
                                    <p className="mt-4 text-[13px] text-panel-muted bg-panel-badge border border-panel-border rounded-xl px-4 py-3 text-left">
                                        {creationBilan.avertissement}
                                    </p>
                                )}
                                <div className="mt-7 flex justify-center gap-3">
                                    <button
                                        onClick={() => { setCreationBilan(null); setCreationForm({ ...CREATION_VIDE }); setCreationFichiers({}) }}
                                        className="px-4 py-2.5 rounded-xl border border-panel-border text-panel-faint text-sm font-medium hover:bg-panel-hover transition-colors"
                                    >
                                        Saisir un autre dossier
                                    </button>
                                    <button onClick={fermerCreation} className="px-5 py-2.5 rounded-xl bg-panel-action hover:bg-panel-action-hover text-panel-on-action text-sm font-medium transition-colors">
                                        Terminer
                                    </button>
                                </div>
                            </div>
                        ) : (
                            <>
                                <div className="px-7 py-6 space-y-7 max-h-[65vh] overflow-y-auto">

                                    {/* ── Identité ── */}
                                    <section>
                                        <p className="text-xs font-medium   text-panel-muted mb-3">Identité du demandeur</p>
                                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                            <ChampCreation c="prenom" l="Prénom" requis form={creationForm} maj={majCreation} />
                                            <ChampCreation c="nom" l="Nom" requis form={creationForm} maj={majCreation} />
                                            <ChampCreation c="genre" l="Genre" options={['', 'Masculin', 'Féminin', 'Autre']} form={creationForm} maj={majCreation} />
                                            <ChampCreation c="date_naissance" l="Date de naissance" type="date" form={creationForm} maj={majCreation} />
                                            <ChampCreation c="ville_naissance" l="Ville de naissance" form={creationForm} maj={majCreation} />
                                            <ChampCreation c="pays_naissance" l="Pays de naissance" form={creationForm} maj={majCreation} />
                                            <ChampCreation c="nationalite" l="Nationalité actuelle" form={creationForm} maj={majCreation} />
                                            <ChampCreation c="email" l="Email" requis type="email" form={creationForm} maj={majCreation} />
                                            <ChampCreation c="telephone" l="Téléphone" form={creationForm} maj={majCreation} />
                                            <ChampCreation c="profession" l="Profession" form={creationForm} maj={majCreation} />
                                            <ChampCreation c="pays_residence" l="Pays de résidence" form={creationForm} maj={majCreation} />
                                            <ChampCreation c="adresse_residence" l="Adresse de résidence" form={creationForm} maj={majCreation} />
                                            <ChampCreation c="situation_matrimoniale" l="Situation matrimoniale" options={['', 'Célibataire', 'Marié(e)', 'Divorcé(e)', 'Veuf/Veuve']} form={creationForm} maj={majCreation} />
                                            <ChampCreation c="nombre_enfants" l="Nombre d'enfants" type="number" form={creationForm} maj={majCreation} />
                                            <ChampCreation c="demande_depuis_benin" l="Demande faite depuis le Bénin" options={['non', 'oui']} form={creationForm} maj={majCreation} />
                                        </div>
                                    </section>

                                    {/* ── Pièce d'identité ── */}
                                    <section>
                                        <p className="text-xs font-medium   text-panel-muted mb-3">Pièce d’identité présentée</p>
                                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                                            <ChampCreation c="type_document_identite" l="Type de document" options={['', 'Passeport', "Carte nationale d'identité", 'Titre de séjour', 'Autre']} form={creationForm} maj={majCreation} />
                                            <ChampCreation c="numero_document" l="Numéro du document" form={creationForm} maj={majCreation} />
                                            <ChampCreation c="date_expiration_document" l="Date d’expiration" type="date" form={creationForm} maj={majCreation} />
                                            <ChampCreation c="autorite_delivrance" l="Autorité de délivrance" form={creationForm} maj={majCreation} />
                                            <ChampCreation c="pays_delivrance" l="Pays de délivrance" form={creationForm} maj={majCreation} />
                                            <ChampCreation c="lieu_delivrance" l="Lieu de délivrance" form={creationForm} maj={majCreation} />
                                        </div>
                                    </section>

                                    {/* ── Parents ── */}
                                    <section>
                                        <p className="text-xs font-medium   text-panel-muted mb-3">Parents</p>
                                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                                            <ChampCreation c="pere_prenom" l="Prénom du père" form={creationForm} maj={majCreation} />
                                            <ChampCreation c="pere_nom" l="Nom du père" form={creationForm} maj={majCreation} />
                                            <ChampCreation c="pere_date_naissance" l="Naissance du père" type="date" form={creationForm} maj={majCreation} />
                                            <ChampCreation c="mere_prenom" l="Prénom de la mère" form={creationForm} maj={majCreation} />
                                            <ChampCreation c="mere_nom" l="Nom de la mère" form={creationForm} maj={majCreation} />
                                            <ChampCreation c="mere_date_naissance" l="Naissance de la mère" type="date" form={creationForm} maj={majCreation} />
                                        </div>
                                    </section>

                                    {/* ── Règlement ── */}
                                    <section>
                                        <p className="text-xs font-medium   text-panel-muted mb-3">Règlement</p>
                                        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 mb-3">
                                            {Object.entries(MOYENS_PAIEMENT).map(([cle, libelle]) => (
                                                <button
                                                    key={cle}
                                                    type="button"
                                                    onClick={() => majCreation('payment_method', cle)}
                                                    className={`px-3 py-2.5 rounded-xl text-[12px] font-medium border transition-colors ${creationForm.payment_method === cle
                                                        ? 'bg-panel-action text-panel-on-action border-panel-accent'
                                                        : 'bg-panel-alt text-panel-faint border-panel-border hover:border-panel-border-strong'}`}
                                                >
                                                    {libelle}
                                                </button>
                                            ))}
                                        </div>
                                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                                            <label className="block sm:col-span-2">
                                                <span className="text-xs font-medium text-panel-muted">
                                                    Référence du règlement
                                                    {creationForm.payment_method === 'autre' && <span className="text-panel-retard"> *</span>}
                                                </span>
                                                <input aria-label="N° de transaction, de virement, ou nature du règlement"
                                                    value={creationForm.payment_ref}
                                                    onChange={e => majCreation('payment_ref', e.target.value)}
                                                    placeholder="N° de transaction, de virement, ou nature du règlement"
                                                    className="mt-1 w-full bg-panel-alt border border-panel-border rounded-xl px-3 py-2.5 text-sm text-panel-heading focus:outline-none focus:border-panel-accent transition-colors"
                                                />
                                            </label>
                                            <label className="block">
                                                <span className="text-xs font-medium text-panel-muted">État</span>
                                                <select
                                                    value={creationForm.payment_status}
                                                    onChange={e => majCreation('payment_status', e.target.value)}
                                                    className="mt-1 w-full bg-panel-alt border border-panel-border rounded-xl px-3 py-2.5 text-sm text-panel-heading focus:outline-none focus:border-panel-accent transition-colors"
                                                >
                                                    <option value="paye">Payé</option>
                                                    <option value="en_attente">En attente</option>
                                                </select>
                                            </label>
                                            <label className="block">
                                                <span className="text-xs font-medium text-panel-muted">Montant</span>
                                                <input aria-label="tarif en vigueur"
                                                    type="number" min="0" step="0.01"
                                                    value={creationForm.amount}
                                                    onChange={e => majCreation('amount', e.target.value)}
                                                    placeholder="tarif en vigueur"
                                                    className="mt-1 w-full bg-panel-alt border border-panel-border rounded-xl px-3 py-2.5 text-sm text-panel-heading focus:outline-none focus:border-panel-accent transition-colors"
                                                />
                                            </label>
                                            <label className="block">
                                                <span className="text-xs font-medium text-panel-muted">Devise</span>
                                                <input aria-label="EUR"
                                                    value={creationForm.currency}
                                                    onChange={e => majCreation('currency', e.target.value.toUpperCase())}
                                                    placeholder="EUR"
                                                    className="mt-1 w-full bg-panel-alt border border-panel-border rounded-xl px-3 py-2.5 text-sm text-panel-heading focus:outline-none focus:border-panel-accent transition-colors"
                                                />
                                            </label>
                                        </div>
                                        <p className="text-xs text-panel-muted mt-2">
                                            Montant et devise laissés vides : le tarif configuré s’applique.
                                        </p>
                                    </section>

                                    {/* ── Ascendance ── */}
                                    <section>
                                        <p className="text-xs font-medium   text-panel-muted mb-3">Ascendance béninoise</p>
                                        <label className="block mb-4">
                                            <span className="text-xs font-medium text-panel-muted">Preuve d’afro-descendance déclarée</span>
                                            <textarea
                                                rows={2}
                                                value={creationForm.afro_descendant_description}
                                                onChange={e => majCreation('afro_descendant_description', e.target.value)}
                                                className="mt-1 w-full bg-panel-alt border border-panel-border rounded-xl px-3 py-2.5 text-sm text-panel-heading focus:outline-none focus:border-panel-accent transition-colors resize-none"
                                            />
                                        </label>

                                        {[1, 2].map(n => (
                                            <div key={n} className="mb-4 last:mb-0">
                                                <p className="text-[12px] font-medium text-panel-faint mb-2">
                                                    Ascendant {n}{n === 2 && <span className="font-normal text-panel-muted"> — facultatif</span>}
                                                </p>
                                                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                                                    <ChampCreation c={`ancestor${n}_prenom`} l="Prénom" form={creationForm} maj={majCreation} />
                                                    <ChampCreation c={`ancestor${n}_nom`} l="Nom" form={creationForm} maj={majCreation} />
                                                    <ChampCreation c={`ancestor${n}_lien_parente`} l="Lien de parenté" form={creationForm} maj={majCreation} />
                                                    <ChampCreation c={`ancestor${n}_date_naissance`} l="Date de naissance" type="date" form={creationForm} maj={majCreation} />
                                                    <ChampCreation c={`ancestor${n}_nationalite`} l="Nationalité" form={creationForm} maj={majCreation} />
                                                    <ChampCreation c={`ancestor${n}_pays_residence`} l="Pays de résidence" form={creationForm} maj={majCreation} />
                                                    <ChampCreation c={`ancestor${n}_vivant`} l="Encore en vie" options={['', 'oui', 'non']} form={creationForm} maj={majCreation} />
                                                    <div className="sm:col-span-2">
                                                        <ChampCreation c={`ancestor${n}_autres_infos`} l="Autres informations" form={creationForm} maj={majCreation} />
                                                    </div>
                                                </div>
                                            </div>
                                        ))}
                                    </section>

                                    {/* ── Motivation ── */}
                                    <label className="block">
                                        <span className="text-xs font-medium   text-panel-muted">Lettre de motivation</span>
                                        <textarea aria-label="Texte transmis par le client, ou résumé de ses motivations."
                                            rows={3}
                                            value={creationForm.motivation_lettre}
                                            onChange={e => majCreation('motivation_lettre', e.target.value)}
                                            placeholder="Texte transmis par le client, ou résumé de ses motivations."
                                            className="mt-1 w-full bg-panel-alt border border-panel-border rounded-xl px-3 py-2.5 text-sm text-panel-heading focus:outline-none focus:border-panel-accent transition-colors resize-none"
                                        />
                                    </label>

                                    {/* ── Pièces : un emplacement par document officiel ── */}
                                    <section>
                                        <p className="text-xs font-medium   text-panel-muted mb-1">
                                            Pièces du dossier
                                        </p>
                                        <p className="text-[12px] text-panel-muted mb-3">
                                            Les mêmes emplacements que le formulaire du site. Facultatif à la création :
                                            chaque pièce peut être ajoutée plus tard, à sa place, depuis la fiche du dossier.
                                        </p>
                                        <div className="space-y-2">
                                            {docSlots.map(slot => {
                                                const fichiers = creationFichiers[slot.key] || []
                                                return (
                                                    <div key={slot.key} className="border border-panel-border bg-panel-surface rounded-xl px-3.5 py-3">
                                                        <div className="flex items-start justify-between gap-3 flex-wrap">
                                                            <div className="min-w-0 flex-1">
                                                                <p className="text-[13px] font-medium text-panel-text">
                                                                    {slot.label}
                                                                    {slot.required
                                                                        ? <span className="ml-2 text-xs font-medium   text-panel-retard">obligatoire</span>
                                                                        : <span className="ml-2 text-xs font-medium   text-panel-muted">facultatif</span>}
                                                                    {slot.multi && <span className="ml-2 text-xs font-medium   text-panel-muted">plusieurs fichiers</span>}
                                                                </p>
                                                                {slot.hint && <p className="text-xs text-panel-muted mt-0.5">{slot.hint}</p>}
                                                            </div>
                                                            <input
                                                                type="file"
                                                                multiple={slot.multi}
                                                                onChange={e => {
                                                                    const choisis = Array.from(e.target.files || [])
                                                                    setCreationFichiers(m => ({
                                                                        ...m,
                                                                        [slot.key]: slot.multi ? [...(m[slot.key] || []), ...choisis] : choisis.slice(0, 1),
                                                                    }))
                                                                }}
                                                                className="text-xs text-panel-muted w-52 shrink-0 file:mr-2 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:text-xs file:font-medium file:bg-panel-surface file:border file:border-panel-border file:text-panel-text"
                                                            />
                                                        </div>
                                                        {fichiers.length > 0 && (
                                                            <div className="mt-2 flex flex-wrap gap-1.5">
                                                                {fichiers.map((f, i) => (
                                                                    <span key={`${slot.key}-${i}`} className="inline-flex items-center gap-1.5 bg-panel-surface border border-panel-border rounded-lg pl-2.5 pr-1.5 py-1 text-xs text-panel-faint">
                                                                        <FileText size={11} className="text-panel-accent" />
                                                                        <span className="max-w-[180px] truncate">{f.name}</span>
                                                                        <button
                                                                            type="button"
                                                                            onClick={() => setCreationFichiers(m => ({ ...m, [slot.key]: (m[slot.key] || []).filter((_, j) => j !== i) }))}
                                                                            className="text-panel-muted hover:text-panel-retard transition-colors"
                                                                            aria-label={`Retirer ${f.name}`}
                                                                        >
                                                                            <X size={12} />
                                                                        </button>
                                                                    </span>
                                                                ))}
                                                            </div>
                                                        )}
                                                    </div>
                                                )
                                            })}
                                        </div>
                                    </section>

                                    {/* ── Note interne ── */}
                                    <label className="block">
                                        <span className="text-xs font-medium   text-panel-muted">Note interne</span>
                                        <textarea aria-label="Contexte du règlement, interlocuteur, ce qui reste à obtenir…"
                                            rows={2}
                                            value={creationForm.agent_notes}
                                            onChange={e => majCreation('agent_notes', e.target.value)}
                                            placeholder="Contexte du règlement, interlocuteur, ce qui reste à obtenir…"
                                            className="mt-1 w-full bg-panel-alt border border-panel-border rounded-xl px-3 py-2.5 text-sm text-panel-heading focus:outline-none focus:border-panel-accent transition-colors resize-none"
                                        />
                                    </label>

                                    {creationErreur && (
                                        <p className="text-[13px] text-panel-retard bg-panel-badge border border-panel-border-strong rounded-xl px-4 py-3">
                                            {creationErreur}
                                        </p>
                                    )}
                                </div>

                                <div className="px-7 py-4 border-t border-panel-border flex justify-between items-center gap-3">
                                    <p className="text-xs text-panel-muted">
                                        Le dossier entre aussitôt dans le suivi, côté équipe comme côté client.
                                    </p>
                                    <div className="flex gap-3">
                                        <button onClick={fermerCreation} className="px-4 py-2.5 rounded-xl border border-panel-border text-panel-faint text-sm font-medium hover:bg-panel-hover transition-colors">
                                            Annuler
                                        </button>
                                        <button
                                            onClick={creerDossier}
                                            disabled={creationBusy}
                                            className="px-5 py-2.5 rounded-xl bg-panel-action hover:bg-panel-action-hover text-panel-on-action text-sm font-medium flex items-center gap-2 disabled:opacity-50 transition-colors "
                                        >
                                            {creationBusy ? <Loader2 size={15} className="animate-spin" /> : <Check size={15} />}
                                            Créer le dossier
                                        </button>
                                    </div>
                                </div>
                            </>
                        )}
                    </div>
                </div>
            )}

            {/* Justification du paiement d'un dossier par invitation / manuel */}
            <RattacherFacture
                ouvert={!!justifApp}
                nature="nationalite"
                dossierId={justifApp?.id || ''}
                email={justifApp?.email}
                attendu={justifApp ? { montant: Number(justifApp.amount) || 0, devise: justifApp.currency } : null}
                onFermer={() => setJustifApp(null)}
                onRattache={f => {
                    const ref = justifApp?.application_ref
                    if (ref) setJustifs(prev => ({ ...prev, [ref]: { id: f.id, numero: f.numero, total: f.total, currency: f.currency, status: f.status } }))
                }}
            />

            {preuve && <PreuveAfroEditeur source={preuve.source} onClose={() => setPreuve(null)} />}
            {suiviApp && <SuiviClientPanneau id={suiviApp.id} titre={`${suiviApp.prenom} ${suiviApp.nom}`} onClose={() => setSuiviApp(null)} onEnregistre={() => fetchApps()} />}
        </div>
    )
}
