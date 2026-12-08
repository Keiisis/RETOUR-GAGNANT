'use client'

import { useState, useRef, useEffect, useCallback } from 'react'
import { supabase } from '@/lib/supabase'
import { motion, AnimatePresence } from 'framer-motion'
import { toPng } from 'html-to-image'
import jsPDF from 'jspdf'
import { Document, Packer, Paragraph, ImageRun, AlignmentType } from 'docx'
import { CreditCard, Download, FileImage, FileText as FileType, User, Plus, Trash as Trash2, CheckCircle, WarningCircle as AlertCircle, CircleNotch as Loader2, Eye, UserCircleCheck as UserCheck, ArrowClockwise as RefreshCw, MagnifyingGlass as Search, ArrowSquareOut as ExternalLink, BookOpen, CaretRight as ChevronRight, Buildings as Building2, Compass } from '@phosphor-icons/react';
import Link from 'next/link'
import { CardRecto as RGBRecto, CardVerso as RGBVerso, type CardData } from '@/components/business-card/BusinessCard'
import { CardRecto as OuidahRecto, CardVerso as OuidahVerso } from '@/components/business-card/OuidahCard'
import { downloadSVGCard } from '@/lib/svg-card-generator'
import { downloadOuidahSVGCard } from '@/lib/svg-ouidah-generator'
import { annoncer, confirmer } from '@/components/panel/Retours'

type TabKey = 'rgb' | 'ouidah'

const TABS: { key: TabKey; label: string; icon: typeof Building2; accent: string; accentBg: string }[] = [
    { key: 'rgb', label: 'Retour Gagnant', icon: Building2, accent: '#C9A84C', accentBg: '#C9A84C' },
    { key: 'ouidah', label: 'Ouidah Heritage Tour', icon: Compass, accent: '#C88B2A', accentBg: '#1B2A4A' },
]

/* ═══════════════════════════════════════════════════════════════
   TYPES
   ═══════════════════════════════════════════════════════════════ */

interface Agent {
    id: string
    full_name: string
    role: string
}

interface SavedCard {
    id: string
    employee_prenom: string
    employee_nom: string
    position: string
    phone: string
    email: string
    agent_id: string | null
    created_at: string
    is_active: boolean
}

/* ═══════════════════════════════════════════════════════════════
   HELPERS
   ═══════════════════════════════════════════════════════════════ */

async function captureCard(ref: React.RefObject<HTMLDivElement | null>, pixelRatio = 3): Promise<string> {
    if (!ref.current) throw new Error('Élément non trouvé')
    await new Promise(r => setTimeout(r, 300))
    return toPng(ref.current, { pixelRatio, cacheBust: true, skipFonts: false })
}

async function downloadPNG(ref: React.RefObject<HTMLDivElement | null>, filename: string) {
    const dataUrl = await captureCard(ref)
    const link = document.createElement('a')
    link.download = filename
    link.href = dataUrl
    link.click()
}

async function downloadPDF(
    rectoRef: React.RefObject<HTMLDivElement | null>,
    versoRef: React.RefObject<HTMLDivElement | null>,
    name: string
) {
    if (!rectoRef.current || !versoRef.current) throw new Error('Ref manquante')

    // ── Forcer les deux captures à EXACTEMENT la même taille pixel ──
    const W = rectoRef.current.offsetWidth
    const H = rectoRef.current.offsetHeight
    await new Promise(r => setTimeout(r, 400))

    const captureOpts = { pixelRatio: 4, cacheBust: true, skipFonts: false, width: W, height: H }
    const [rectoUrl, versoUrl] = await Promise.all([
        toPng(rectoRef.current, captureOpts),
        toPng(versoRef.current, captureOpts),
    ])

    // ═══ PDF : 2 pages A4 Portrait, carte 85×55mm centrée ═══
    const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' })

    const cardW = 85, cardH = 55
    const x = 62.5            // (210 - 85) / 2 = 62.5
    const y = 121              // (297 - 55) / 2 = 121
    const cropLen = 8, cropOff = 3

    // ── Traits de coupe identiques recto & verso ──
    const drawCropMarks = (label: string) => {
        pdf.setDrawColor(0, 0, 0)
        pdf.setLineWidth(0.15)
        // Haut-gauche
        pdf.line(x - cropOff - cropLen, y, x - cropOff, y)
        pdf.line(x, y - cropOff - cropLen, x, y - cropOff)
        // Haut-droit
        pdf.line(x + cardW + cropOff, y, x + cardW + cropOff + cropLen, y)
        pdf.line(x + cardW, y - cropOff - cropLen, x + cardW, y - cropOff)
        // Bas-gauche
        pdf.line(x - cropOff - cropLen, y + cardH, x - cropOff, y + cardH)
        pdf.line(x, y + cardH + cropOff, x, y + cardH + cropOff + cropLen)
        // Bas-droit
        pdf.line(x + cardW + cropOff, y + cardH, x + cardW + cropOff + cropLen, y + cardH)
        pdf.line(x + cardW, y + cardH + cropOff, x + cardW, y + cardH + cropOff + cropLen)
        // Label
        pdf.setFontSize(7)
        pdf.setTextColor(100, 100, 100)
        pdf.text(label, x + cardW / 2, y - cropOff - cropLen - 2, { align: 'center' })
        pdf.setFontSize(5.5)
        pdf.setTextColor(130, 130, 130)
        pdf.text(`${cardW} × ${cardH} mm : Imprimer à TAILLE RÉELLE (100%)`, x + cardW / 2, y + cardH + cropOff + cropLen + 4, { align: 'center' })
    }

    // Page 1 : RECTO
    pdf.addImage(rectoUrl, 'PNG', x, y, cardW, cardH)
    drawCropMarks('RECTO')

    // Page 2 : VERSO (position strictement identique)
    pdf.addPage('a4', 'portrait')
    pdf.addImage(versoUrl, 'PNG', x, y, cardW, cardH)
    drawCropMarks('VERSO')

    pdf.save(`Carte-VIP-${name.toLowerCase().replace(/\s+/g, '-')}.pdf`)
}


async function downloadDOCX(
    rectoRef: React.RefObject<HTMLDivElement | null>,
    versoRef: React.RefObject<HTMLDivElement | null>,
    name: string
) {
    const [rectoUrl, versoUrl] = await Promise.all([
        captureCard(rectoRef, 4),
        captureCard(versoRef, 4),
    ])
    const toBuffer = async (dataUrl: string) => {
        const res = await fetch(dataUrl)
        return await res.arrayBuffer()
    }
    const [rectoBuf, versoBuf] = await Promise.all([toBuffer(rectoUrl), toBuffer(versoUrl)])

    const cardW = 340
    const cardH = 204
    const doc = new Document({
        sections: [{
            properties: {},
            children: [
                new Paragraph({
                    alignment: AlignmentType.CENTER,
                    children: [new ImageRun({ data: rectoBuf, transformation: { width: cardW, height: cardH }, type: 'png' })],
                }),
                new Paragraph({ children: [] }),
                new Paragraph({
                    alignment: AlignmentType.CENTER,
                    children: [new ImageRun({ data: versoBuf, transformation: { width: cardW, height: cardH }, type: 'png' })],
                }),
            ],
        }],
    })
    const blob = await Packer.toBlob(doc)
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.download = `Carte-VIP-${name.toLowerCase().replace(/\s+/g, '-')}.docx`
    link.href = url
    link.click()
    URL.revokeObjectURL(url)
}


/** Extrait le message d'une erreur (Error, Supabase PostgrestError, ou objet quelconque) */
function getErrorMessage(e: unknown): string {
    if (!e) return 'Erreur inconnue'
    if (e instanceof Error) return e.message
    if (typeof e === 'object' && 'message' in e) return String((e as { message: unknown }).message)
    return String(e)
}

/* ═══════════════════════════════════════════════════════════════
   PAGE PRINCIPALE
   ═══════════════════════════════════════════════════════════════ */

export default function AdminDesignPage() {
    const [form, setForm] = useState<CardData>({ prenom: '', nom: '', position: '', phone: '', email: '' })
    const [activeView, setActiveView] = useState<'recto' | 'verso'>('recto')
    const [activeTab, setActiveTab] = useState<TabKey>('rgb')

    const [agents, setAgents] = useState<Agent[]>([])
    const [selectedAgent, setSelectedAgent] = useState<string>('')
    const [agentSearch, setAgentSearch] = useState('')

    const [savedCards, setSavedCards] = useState<SavedCard[]>([])
    const [loadingCards, setLoadingCards] = useState(true)
    const [tableReady, setTableReady] = useState<boolean | null>(null)
    const [sqlCopied, setSqlCopied] = useState(false)

    const [saving, setSaving] = useState(false)
    const [downloading, setDownloading] = useState<string | null>(null)
    const [status, setStatus] = useState<{ type: 'success' | 'error'; msg: string } | null>(null)

    const rgbRectoRef = useRef<HTMLDivElement>(null)
    const rgbVersoRef = useRef<HTMLDivElement>(null)
    const ouidahRectoRef = useRef<HTMLDivElement>(null)
    const ouidahVersoRef = useRef<HTMLDivElement>(null)

    const getActiveRefs = () => activeTab === 'rgb' ? { recto: rgbRectoRef, verso: rgbVersoRef } : { recto: ouidahRectoRef, verso: ouidahVersoRef }

    const isValid = !!(form.prenom.trim() && form.nom.trim() && form.position.trim())

    const set = (k: keyof CardData) => (e: React.ChangeEvent<HTMLInputElement>) =>
        setForm(p => ({ ...p, [k]: e.target.value }))

    /* ─── Chargement agents + cartes ─── */
    const load = useCallback(async () => {
        setLoadingCards(true)
        try {
            // ① Agents via API (service role → bypass RLS, retourne tous les agents/admins)
            const usersRes = await fetch('/api/admin/users')
            if (usersRes.ok) {
                const json = await usersRes.json()
                const validRoles = ['agent', 'admin', 'super_admin', 'superadmin']
                const agentList: Agent[] = (json.users || [])
                    .filter((u: { role?: string }) => u.role && validRoles.includes(u.role))
                    .map((u: { id: string; full_name?: string; role: string }) => ({
                        id: u.id,
                        full_name: u.full_name || '-',
                        role: u.role,
                    }))
                setAgents(agentList)
            }

            // ② Cartes sauvegardées
            const cardsRes = await supabase
                .from('business_cards')
                .select('id, employee_prenom, employee_nom, position, phone, email, agent_id, created_at, is_active')
                .order('created_at', { ascending: false })

            if (cardsRes.data) {
                setSavedCards(cardsRes.data)
                setTableReady(true)
            } else if (cardsRes.error) {
                const msg = cardsRes.error.message || ''
                if (msg.includes('does not exist') || msg.includes('relation') || msg.includes('schema cache') || msg.includes('not found')) {
                    setTableReady(false)
                } else {
                    console.warn('[Design] cards:', msg)
                }
            }
        } catch (e) {
            console.error('[Design] load error:', getErrorMessage(e))
        } finally {
            setLoadingCards(false)
        }
    }, [])

    useEffect(() => { load() }, [load])

    /* ─── Sauvegarde ─── */
    const save = async () => {
        if (!isValid) return
        setSaving(true)
        setStatus(null)
        try {
            const { data: { session } } = await supabase.auth.getSession()
            const { error } = await supabase.from('business_cards').insert({
                employee_prenom: form.prenom.trim(),
                employee_nom:    form.nom.trim(),
                position:        form.position.trim(),
                phone:           form.phone.trim(),
                email:           form.email.trim(),
                agent_id:        selectedAgent || null,
                created_by:      session?.user?.id || null,
                is_active:       true,
            })
            if (error) {
                const msg = error.message || 'Erreur Supabase'
                if (msg.includes('does not exist') || msg.includes('relation') || msg.includes('schema cache') || msg.includes('not found')) {
                    setTableReady(false)
                    setStatus({ type: 'error', msg: 'La table business_cards est introuvable. Créez-la via le SQL affiché ci-dessus.' })
                } else {
                    setStatus({ type: 'error', msg })
                }
                return
            }
            setStatus({ type: 'success', msg: 'Carte sauvegardée avec succès !' })
            await load()
            setTimeout(() => setStatus(null), 4000)
        } catch (e) {
            setStatus({ type: 'error', msg: getErrorMessage(e) })
        } finally {
            setSaving(false)
        }
    }

    const handleDownloadPdf = async () => {
        setDownloading('pdf')
        try {
            const name = isValid ? `${form.prenom}-${form.nom}` : 'vide'
            const refs = getActiveRefs()
            await downloadPDF(refs.recto, refs.verso, name)
            setStatus({ type: 'success', msg: 'PDF exporté avec les normes d\'impression !' })
        } catch (e) {
            console.error('Erreur export :', e)
            setStatus({ type: 'error', msg: `Erreur export PDF : ${getErrorMessage(e)}` })
        } finally {
            setDownloading(null)
        }
    }

    const handleDownloadPng = async () => {
        setDownloading('png')
        try {
            const name = isValid ? `${form.prenom}-${form.nom}` : 'vide'
            const refs = getActiveRefs()
            
            const rectoUrl = await captureCard(refs.recto, 4)
            const versoUrl = await captureCard(refs.verso, 4)

            const downloadImage = (dataUrl: string, filename: string) => {
                const link = document.createElement("a")
                link.href = dataUrl
                link.download = filename
                document.body.appendChild(link)
                link.click()
                document.body.removeChild(link)
            }

            downloadImage(rectoUrl, `Carte-VIP-${name}-RECTO.png`)
            setTimeout(() => {
                downloadImage(versoUrl, `Carte-VIP-${name}-VERSO.png`)
            }, 500)

            setStatus({ type: 'success', msg: 'Images PNG importables (Canva/Word) téléchargées avec succès !' })
        } catch (e) {
            console.error('Erreur export :', e)
            setStatus({ type: 'error', msg: `Erreur export PNG : ${getErrorMessage(e)}` })
        } finally {
            setDownloading(null)
        }
    }

    const handleDownloadSvg = async () => {
        setDownloading('svg')
        try {
            const name = isValid ? `${form.prenom}-${form.nom}` : 'vide'
            if (activeTab === 'ouidah') {
                await downloadOuidahSVGCard(form, `Carte-VIP-Ouidah-${name}`)
            } else {
                await downloadSVGCard(form, `Carte-VIP-${name}`)
            }
            setStatus({ type: 'success', msg: 'SVG vectoriel natif Recto+Verso téléchargé ! Tracés nets, prêt pour Illustrator, Inkscape, impression et gravure laser.' })
        } catch (e) {
            console.error('Erreur export SVG :', e)
            setStatus({ type: 'error', msg: `Erreur export SVG : ${getErrorMessage(e)}` })
        } finally {
            setDownloading(null)
        }
    }

    /* ─── Suppression ─── */
    const deleteCard = async (id: string) => {
        if (!await confirmer('Supprimer cette carte ?')) return
        // .select('id') : sous RLS une suppression refusée touche 0 ligne sans erreur.
        const { data, error } = await supabase.from('business_cards').delete().eq('id', id).select('id')
        // Alerte : le bandeau de statut est dans l'éditeur, hors de vue depuis la liste des cartes.
        if (error || !data?.length) annoncer(`Suppression impossible : ${error?.message || 'aucune ligne supprimée (droits insuffisants ?)'}`)
        await load()
    }

    /* ─── Attribution à un agent ─── */
    const assignCard = async (cardId: string, agentId: string) => {
        const { data, error } = await supabase.from('business_cards').update({ agent_id: agentId }).eq('id', cardId).select('id')
        if (error || !data?.length) annoncer(`Attribution non enregistrée : ${error?.message || 'aucune ligne mise à jour (droits insuffisants ?)'}`)
        await load()
    }

    /* ─── Téléchargement depuis une carte sauvegardée ─── */
    const downloadSaved = async (card: SavedCard, type: 'recto-png' | 'verso-png' | 'svg' | 'pdf' | 'docx') => {
        setDownloading(card.id + type)
        const cardData: CardData = {
            prenom:   card.employee_prenom,
            nom:      card.employee_nom,
            position: card.position,
            phone:    card.phone,
            email:    card.email,
        }
        setForm(cardData)
        await new Promise(r => setTimeout(r, 250))
        try {
            const fullName = `${card.employee_prenom}-${card.employee_nom}`
            const refs = getActiveRefs()
            if (type === 'recto-png')      await downloadPNG(refs.recto, `recto-${fullName}.png`)
            else if (type === 'verso-png') await downloadPNG(refs.verso, `verso-${fullName}.png`)
            else if (type === 'svg') {
                if (activeTab === 'ouidah') {
                    await downloadOuidahSVGCard(cardData, `Carte-VIP-Ouidah-${fullName}`)
                } else {
                    await downloadSVGCard(cardData, `Carte-VIP-${fullName}`)
                }
            }
            else if (type === 'pdf')       await downloadPDF(refs.recto, refs.verso, fullName)
            else if (type === 'docx')      await downloadDOCX(refs.recto, refs.verso, fullName)
        } catch (e) {
            annoncer('Erreur export : ' + getErrorMessage(e))
        } finally {
            setDownloading(null)
        }
    }

    const filteredAgents = agents.filter(a =>
        a.full_name?.toLowerCase().includes(agentSearch.toLowerCase())
    )

    /* ─── Nom de l'agent lié à une carte ─── */
    const agentName = (card: SavedCard) =>
        agents.find(a => a.id === card.agent_id)?.full_name || null

    /* ═══ RENDER ═══ */
    return (
        <div className="space-y-8">

            {/* ── Navigation sous-sections ── */}
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
                <div className="relative overflow-hidden rounded-xl bg-panel-surface border-2 border-panel-border-strong p-5 flex items-center gap-4">
                    <div className="w-11 h-11 rounded-xl bg-panel-badge border border-panel-border-strong flex items-center justify-center flex-shrink-0">
                        <CreditCard size={20} className="text-panel-accent" />
                    </div>
                    <div className="flex-1 min-w-0">
                        <p className="text-panel-heading font-medium text-sm">Cartes de Visite</p>
                        <p className="text-panel-muted text-xs">Format 85×55mm : Recto / Verso</p>
                    </div>
                    <div className="w-2 h-2 rounded-full bg-panel-attente" />
                </div>
                <Link href="/admin/design/depliant"
                    className="group relative overflow-hidden rounded-xl bg-panel-surface border border-panel-border hover:border-panel-border-strong hover:bg-panel-hover p-5 flex items-center gap-4 transition-colors">
                    <div className="w-11 h-11 rounded-xl bg-panel-badge border border-panel-border group-hover:bg-panel-hover group-hover:border-panel-border-strong flex items-center justify-center flex-shrink-0 transition-colors">
                        <BookOpen size={20} className="text-panel-muted group-hover:text-panel-accent transition-colors" />
                    </div>
                    <div className="flex-1 min-w-0">
                        <p className="text-panel-text font-medium text-sm group-hover:text-panel-heading transition-colors">Dépliant A3</p>
                        <p className="text-panel-faint text-xs">2 volets · Français / English</p>
                    </div>
                    <ChevronRight size={16} className="text-panel-faint group-hover:text-panel-accent transition-colors" />
                </Link>
                <Link href="/admin/design/rollup"
                    className="group relative overflow-hidden rounded-xl bg-panel-surface border border-panel-border hover:border-panel-border-strong hover:bg-panel-hover p-5 flex items-center gap-4 transition-colors">
                    <div className="w-11 h-11 rounded-xl bg-panel-badge border border-panel-border group-hover:bg-panel-hover group-hover:border-panel-border-strong flex items-center justify-center flex-shrink-0 transition-colors">
                        <FileImage size={20} className="text-panel-muted group-hover:text-panel-accent transition-colors" />
                    </div>
                    <div className="flex-1 min-w-0">
                        <p className="text-panel-text font-medium text-sm group-hover:text-panel-heading transition-colors">Roll-Ups</p>
                        <p className="text-panel-faint text-xs">85×200cm : Haute Définition</p>
                    </div>
                    <ChevronRight size={16} className="text-panel-faint group-hover:text-panel-accent transition-colors" />
                </Link>
                <Link href="/admin/design/plexiglas"
                    className="group relative overflow-hidden rounded-xl bg-panel-surface border border-panel-border hover:border-panel-border-strong hover:bg-panel-hover p-5 flex items-center gap-4 transition-colors text-left">
                    <div className="w-11 h-11 rounded-xl bg-panel-badge border border-panel-border group-hover:bg-panel-hover group-hover:border-panel-border-strong flex items-center justify-center flex-shrink-0 transition-colors">
                        <Download size={20} className="text-panel-muted group-hover:text-panel-accent transition-colors" />
                    </div>
                    <div className="flex-1 min-w-0">
                        <p className="text-panel-text font-medium text-sm group-hover:text-panel-heading transition-colors">Plexiglas SVG</p>
                        <p className="text-panel-faint text-xs">80×120cm : Forme arche</p>
                    </div>
                    <ChevronRight size={16} className="text-panel-faint group-hover:text-panel-accent transition-colors" />
                </Link>
                <Link href="/admin/design/plexiglas-horaires"
                    className="group relative overflow-hidden rounded-xl bg-panel-surface border border-panel-border hover:border-panel-border hover:bg-panel-hover p-5 flex items-center gap-4 transition-colors text-left">
                    <div className="w-11 h-11 rounded-xl bg-panel-badge border border-panel-border group-hover:bg-panel-hover group-hover:border-panel-border flex items-center justify-center flex-shrink-0 transition-colors">
                        <Download size={20} className="text-panel-muted group-hover:text-panel-muted transition-colors" />
                    </div>
                    <div className="flex-1 min-w-0">
                        <p className="text-panel-text font-medium text-sm group-hover:text-panel-heading transition-colors">Plexiglas Horaires</p>
                        <p className="text-panel-faint text-xs">80×120cm : R.G.B / O.H.T / A.C.S.T</p>
                    </div>
                    <ChevronRight size={16} className="text-panel-faint group-hover:text-panel-muted transition-colors" />
                </Link>
            </div>

            {/* ── Header ── */}
            <div className="relative overflow-hidden rounded-xl     border border-panel-border p-6">
                <div className="absolute top-0 right-0 w-64 h-64 bg-panel-badge rounded-full blur-[80px]" />
                <div className="relative z-10 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div className="flex items-center gap-3">
                        <div className="w-12 h-12 rounded-xl bg-panel-badge border border-panel-border-strong flex items-center justify-center">
                            <CreditCard size={22} className="text-panel-accent" />
                        </div>
                        <div>
                            <h1 className="text-[28px] leading-[34px] font-medium tracking-[-0.01em] text-panel-heading">Cartes de visite</h1>
                            <p className="text-panel-muted text-sm">Génération automatique : format 85×55mm, recto/verso</p>
                        </div>
                    </div>
                    <div className="flex items-center gap-2">
                        <a href="/notre-histoire" target="_blank"
                            className="flex items-center gap-2 px-3 py-2 bg-panel-badge border border-panel-border rounded-lg text-xs text-panel-muted hover:text-panel-heading transition-colors">
                            <ExternalLink size={12} /> Site public
                        </a>
                        <button type="button" onClick={load}
                            className="flex items-center gap-2 px-4 py-2 bg-panel-badge border border-panel-border rounded-lg text-sm text-panel-muted hover:text-panel-heading hover:border-panel-border-strong transition-colors">
                            <RefreshCw size={14} /> Actualiser
                        </button>
                    </div>
                </div>
            </div>

            {/* ── Bannière SQL : visible uniquement si table manquante ── */}
            {tableReady === false && (
                <motion.div
                    initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }}
                    className="bg-panel-badge border border-panel-border-strong rounded-2xl overflow-hidden">
                    <div className="flex items-start gap-4 p-5">
                        <div className="w-10 h-10 rounded-xl bg-panel-badge border border-panel-border-strong flex items-center justify-center flex-shrink-0 mt-0.5">
                            <AlertCircle size={18} className="text-panel-muted" />
                        </div>
                        <div className="flex-1 min-w-0">
                            <h3 className="text-panel-heading font-medium text-sm mb-1">Table <code className="bg-panel-badge px-1.5 py-0.5 rounded text-panel-muted text-xs">business_cards</code> introuvable</h3>
                            <p className="text-panel-muted text-xs mb-3">
                                Exécutez ce SQL dans votre tableau de bord Supabase pour créer la table, puis cliquez <strong className="text-panel-heading">Actualiser</strong>.
                            </p>
                            <div className="relative">
                                <pre className="bg-panel-bg border border-panel-border rounded-xl p-4 text-xs text-panel-text overflow-x-auto font-mono leading-relaxed">{`CREATE TABLE public.business_cards (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  employee_prenom TEXT NOT NULL,
  employee_nom TEXT NOT NULL,
  position TEXT NOT NULL,
  phone TEXT DEFAULT '',
  email TEXT DEFAULT '',
  agent_id UUID REFERENCES user_profiles(id) ON DELETE SET NULL,
  created_by UUID REFERENCES user_profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  is_active BOOLEAN DEFAULT true
);
ALTER TABLE public.business_cards ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Admins full access" ON public.business_cards
  FOR ALL USING (true) WITH CHECK (true);`}</pre>
                            </div>
                            <div className="flex items-center gap-3 mt-3">
                                <button type="button"
                                    onClick={() => {
                                        navigator.clipboard.writeText(`CREATE TABLE public.business_cards (\n  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,\n  employee_prenom TEXT NOT NULL,\n  employee_nom TEXT NOT NULL,\n  position TEXT NOT NULL,\n  phone TEXT DEFAULT '',\n  email TEXT DEFAULT '',\n  agent_id UUID REFERENCES user_profiles(id) ON DELETE SET NULL,\n  created_by UUID REFERENCES user_profiles(id) ON DELETE SET NULL,\n  created_at TIMESTAMPTZ DEFAULT NOW(),\n  is_active BOOLEAN DEFAULT true\n);\nALTER TABLE public.business_cards ENABLE ROW LEVEL SECURITY;\nCREATE POLICY "Admins full access" ON public.business_cards\n  FOR ALL USING (true) WITH CHECK (true);`)
                                        setSqlCopied(true)
                                        setTimeout(() => setSqlCopied(false), 2500)
                                    }}
                                    className="flex items-center gap-2 px-3 py-2 bg-panel-badge border border-panel-border-strong rounded-lg text-xs text-panel-muted hover:bg-panel-hover transition-colors font-medium">
                                    {sqlCopied ? <CheckCircle size={13} className="text-panel-accent" /> : <ExternalLink size={13} />}
                                    {sqlCopied ? 'Copié !' : 'Copier le SQL'}
                                </button>
                                <a href="https://supabase.com/dashboard/project/_/sql/new" target="_blank" rel="noopener noreferrer"
                                    className="flex items-center gap-2 px-3 py-2 bg-panel-badge border border-panel-border rounded-lg text-xs text-panel-muted hover:text-panel-heading transition-colors">
                                    <ExternalLink size={13} /> Ouvrir l&apos;éditeur SQL Supabase
                                </a>
                            </div>
                        </div>
                    </div>
                </motion.div>
            )}

            <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">

                {/* ═══ FORMULAIRE ═══ */}
                <div className="space-y-5">
                    <div className="bg-panel-surface border border-panel-border rounded-xl p-6">
                        <h2 className="text-sm font-medium text-panel-heading mb-5 flex items-center gap-2">
                            <User size={16} className="text-panel-accent" /> Informations de l&apos;employé
                        </h2>
                        <div className="space-y-4">
                            <div className="grid grid-cols-2 gap-3">
                                <div>
                                    <label className="text-xs font-semibold text-panel-muted   block mb-1.5">Prénom *</label>
                                    <input aria-label="Prénom" value={form.prenom} onChange={set('prenom')} placeholder="Nathalie"
                                        className="w-full bg-panel-bg border border-panel-border rounded-lg px-3 py-2.5 text-sm text-panel-heading placeholder:text-panel-faint focus:outline-none focus:border-panel-accent transition-colors" />
                                </div>
                                <div>
                                    <label className="text-xs font-semibold text-panel-muted   block mb-1.5">Nom *</label>
                                    <input aria-label="Nom" value={form.nom} onChange={set('nom')} placeholder="Germany"
                                        className="w-full bg-panel-bg border border-panel-border rounded-lg px-3 py-2.5 text-sm text-panel-heading placeholder:text-panel-faint focus:outline-none focus:border-panel-accent transition-colors" />
                                </div>
                            </div>
                            <div>
                                <label className="text-xs font-semibold text-panel-muted   block mb-1.5">Poste / Fonction *</label>
                                <input aria-label="Poste / Fonction" value={form.position} onChange={set('position')} placeholder="Fondatrice & Directrice Générale"
                                    className="w-full bg-panel-bg border border-panel-border rounded-lg px-3 py-2.5 text-sm text-panel-heading placeholder:text-panel-faint focus:outline-none focus:border-panel-accent transition-colors" />
                            </div>
                            <div>
                                <label className="text-xs font-semibold text-panel-muted   block mb-1.5">Téléphone</label>
                                <input aria-label="Téléphone" value={form.phone} onChange={set('phone')} placeholder="+229 01 XX XX XX XX"
                                    className="w-full bg-panel-bg border border-panel-border rounded-lg px-3 py-2.5 text-sm text-panel-heading placeholder:text-panel-faint focus:outline-none focus:border-panel-accent transition-colors" />
                            </div>
                            <div>
                                <label className="text-xs font-semibold text-panel-muted   block mb-1.5">Email</label>
                                <input aria-label="Email" value={form.email} onChange={set('email')} type="email" placeholder="n.germany@retourgagnantbenin.bj"
                                    className="w-full bg-panel-bg border border-panel-border rounded-lg px-3 py-2.5 text-sm text-panel-heading placeholder:text-panel-faint focus:outline-none focus:border-panel-accent transition-colors" />
                            </div>
                        </div>
                    </div>

                    {/* Attribuer à un agent */}
                    <div className="bg-panel-surface border border-panel-border rounded-xl p-6">
                        <h2 className="text-sm font-medium text-panel-heading mb-4 flex items-center gap-2">
                            <UserCheck size={16} className="text-panel-accent" /> Attribuer à un agent (optionnel)
                        </h2>

                        {agents.length === 0 && !loadingCards && (
                            <div className="text-xs text-panel-muted bg-panel-badge border border-panel-border rounded-lg px-3 py-2.5 mb-3">
                                Aucun agent disponible : vérifiez que des utilisateurs avec le rôle <code className="bg-panel-badge px-1 rounded text-panel-muted">agent</code> existent dans la base.
                            </div>
                        )}

                        <div className="relative mb-3">
                            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-panel-muted" />
                            <input aria-label="Chercher un agent..."
                                value={agentSearch}
                                onChange={e => setAgentSearch(e.target.value)}
                                placeholder="Chercher un agent..."
                                className="w-full bg-panel-bg border border-panel-border rounded-lg pl-8 pr-3 py-2.5 text-sm text-panel-heading placeholder:text-panel-faint focus:outline-none focus:border-panel-accent transition-colors"
                            />
                        </div>

                        <div className="space-y-1.5 max-h-44 overflow-y-auto">
                            <button type="button"
                                onClick={() => setSelectedAgent('')}
                                className={`w-full text-left px-3 py-2 rounded-lg text-sm transition-colors ${!selectedAgent ? 'bg-panel-accent-soft border border-panel-border-strong text-panel-accent' : 'text-panel-muted hover:text-panel-text hover:bg-panel-hover'}`}
                            >
                                Aucun agent (carte générique)
                            </button>
                            {filteredAgents.map(a => (
                                <button type="button" key={a.id}
                                    onClick={() => setSelectedAgent(a.id)}
                                    className={`w-full text-left px-3 py-2 rounded-lg text-sm transition-colors ${selectedAgent === a.id ? 'bg-panel-accent-soft border border-panel-border-strong text-panel-accent' : 'text-panel-muted hover:text-panel-text hover:bg-panel-hover'}`}
                                >
                                    {a.full_name || '-'} <span className="opacity-50 text-xs">-{a.role}</span>
                                </button>
                            ))}
                            {loadingCards && (
                                <div className="flex items-center gap-2 px-3 py-2 text-panel-faint text-xs">
                                    <Loader2 size={12} className="animate-spin" /> Chargement des agents…
                                </div>
                            )}
                        </div>
                    </div>

                    {/* Actions */}
                    <div className="flex flex-wrap gap-3">
                        <button type="button" onClick={save} disabled={!isValid || saving}
                            className="flex items-center gap-2 px-5 py-2.5 bg-panel-surface border border-panel-border-strong text-panel-accent rounded-xl text-sm font-medium hover:bg-panel-hover transition-colors disabled:opacity-40 disabled:cursor-not-allowed">
                            {saving ? <Loader2 size={15} className="animate-spin" /> : <Plus size={15} />}
                            Sauvegarder la carte
                        </button>
                        <button
                            onClick={handleDownloadPdf}
                            disabled={!isValid || downloading !== null}
                            className="bg-panel-alt flex w-full sm:w-auto items-center justify-center gap-2 group px-6 py-3.5    rounded-xl font-semibold text-panel-heading shadow-lg   transition-colors  overflow-hidden relative"
                        >
                            <div className="absolute inset-0     -translate-x-full group-hover:animate-shimmer" />
                            {downloading === 'pdf' ? <Loader2 size={18} className="animate-spin" /> : <Download size={18} />}
                            <span>Imprimer (PDF - 90x54)</span>
                        </button>
                        
                        <button
                            onClick={handleDownloadSvg}
                            disabled={!isValid || downloading !== null}
                            className="bg-panel-action flex w-full sm:w-auto items-center justify-center gap-2 group px-6 py-3.5    rounded-xl font-semibold text-panel-on-action shadow-lg   transition-colors  overflow-hidden relative"
                        >
                            <div className="absolute inset-0     -translate-x-full group-hover:animate-shimmer" />
                            {downloading === 'svg' ? <Loader2 size={18} className="animate-spin" /> : <FileType size={18} />}
                            <span>Vectoriel (SVG)</span>
                        </button>
                        <button
                            onClick={handleDownloadPng}
                            disabled={!isValid || downloading !== null}
                            className="bg-panel-alt flex w-full sm:w-auto items-center justify-center gap-2 group px-6 py-3.5    rounded-xl font-semibold text-[#1A1F2C] shadow-lg   transition-colors  overflow-hidden relative"
                        >
                            {downloading === 'png' ? <Loader2 size={18} className="animate-spin text-[#1A1F2C]" /> : <FileImage size={18} className="text-[#1A1F2C]" />}
                            <span>Télécharger en Images (HQ)</span>
                        </button>
                    </div>

                    {/* Status toast */}
                    <AnimatePresence>
                        {status && (
                            <motion.div
                                initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}
                                className={`flex items-start gap-2 p-3 rounded-xl text-sm ${status.type === 'success'
                                    ? 'bg-panel-accent-soft border border-panel-border-strong text-panel-accent'
                                    : 'bg-panel-badge border border-panel-border text-panel-retard'}`}
                            >
                                {status.type === 'success'
                                    ? <CheckCircle size={15} className="mt-0.5 flex-shrink-0" />
                                    : <AlertCircle size={15} className="mt-0.5 flex-shrink-0" />}
                                <span>{status.msg}</span>
                            </motion.div>
                        )}
                    </AnimatePresence>
                </div>

                {/* ═══ APERÇU CARTE ═══ */}
                <div className="space-y-5">
                    <div className="bg-panel-surface border border-panel-border rounded-xl p-6">
                        <div className="flex items-center justify-between mb-5">
                            <h2 className="text-sm font-medium text-panel-heading flex items-center gap-2">
                                <Eye size={16} className="text-panel-accent" /> Aperçu en temps réel
                            </h2>
                        </div>

                        <div className="flex rounded-lg overflow-hidden border border-panel-border mb-4 bg-panel-badge">
                            {TABS.map(tab => {
                                const isActive = activeTab === tab.key
                                return (
                                    <button
                                        key={tab.key}
                                        type="button"
                                        onClick={() => { setActiveTab(tab.key); setActiveView('recto') }}
                                        aria-pressed={isActive}
                                        className={`flex-1 py-2 text-xs font-medium transition-colors ${isActive ? 'bg-panel-badge text-panel-heading' : 'text-panel-muted hover:text-panel-heading'}`}>
                                        {tab.label}
                                    </button>
                                )
                            })}
                        </div>
                        
                        <div className="flex justify-center mb-4">
                            <div className="flex rounded-lg overflow-hidden border border-panel-border">
                                <button type="button" onClick={() => setActiveView('recto')}
                                    className={`px-3 py-1.5 text-xs font-medium transition-colors ${activeView === 'recto' ? 'bg-panel-badge text-panel-accent' : 'text-panel-muted hover:text-panel-text'}`}>
                                    RECTO
                                </button>
                                <button type="button" onClick={() => setActiveView('verso')}
                                    className={`px-3 py-1.5 text-xs font-medium transition-colors ${activeView === 'verso' ? 'bg-panel-badge text-panel-accent' : 'text-panel-muted hover:text-panel-text'}`}>
                                    VERSO
                                </button>
                            </div>
                        </div>

                        <div className="flex justify-center overflow-hidden">
                            <div style={{ transform: 'scale(0.82)', transformOrigin: 'top center', marginBottom: -40 }}>
                                <AnimatePresence mode="wait">
                                    {activeView === 'recto' ? (
                                        <motion.div key="recto"
                                            initial={{ opacity: 0, rotateY: -15 }}
                                            animate={{ opacity: 1, rotateY: 0 }}
                                            exit={{ opacity: 0, rotateY: 15 }}
                                            transition={{ duration: 0.3 }}>
                                            {activeTab === 'rgb' 
                                                ? <RGBRecto data={isValid ? form : { prenom: 'PRÉNOM', nom: 'NOM', position: 'Fonction', phone: '', email: '' }} />
                                                : <OuidahRecto data={isValid ? form : { prenom: 'PRÉNOM', nom: 'NOM', position: 'Fonction', phone: '', email: '' }} />
                                            }
                                        </motion.div>
                                    ) : (
                                        <motion.div key="verso"
                                            initial={{ opacity: 0, rotateY: 15 }}
                                            animate={{ opacity: 1, rotateY: 0 }}
                                            exit={{ opacity: 0, rotateY: -15 }}
                                            transition={{ duration: 0.3 }}>
                                            {activeTab === 'rgb'
                                                ? <RGBVerso data={isValid ? form : { prenom: 'PRÉNOM', nom: 'NOM', position: 'Fonction', phone: '+229 01 XX XX XX', email: 'email@exemple.bj' }} />
                                                : <OuidahVerso data={isValid ? form : { prenom: 'PRÉNOM', nom: 'NOM', position: 'Fonction', phone: '+229 01 XX XX XX', email: 'email@exemple.bj' }} />
                                            }
                                        </motion.div>
                                    )}
                                </AnimatePresence>
                            </div>
                        </div>

                        <p className="text-center text-panel-faint text-xs mt-2">
                            Format réel : 85 × 55 mm : export 300+ DPI
                        </p>
                    </div>

                    {/* Refs pour export : off-screen pour permettre le chargement des images */}
                    <div style={{ position: 'fixed', left: '-9999px', top: 0, pointerEvents: 'none', zIndex: -1 }} aria-hidden>
                        <RGBRecto ref={rgbRectoRef} data={form} scale={1} />
                        <RGBVerso ref={rgbVersoRef} data={form} scale={1} />
                        <OuidahRecto ref={ouidahRectoRef} data={form} scale={1} />
                        <OuidahVerso ref={ouidahVersoRef} data={form} scale={1} />
                    </div>
                </div>
            </div>

            {/* ═══ CARTES SAUVEGARDÉES ═══ */}
            <div className="bg-panel-badge border border-panel-border rounded-2xl">
                <div className="flex items-center justify-between p-5 border-b border-panel-border">
                    <h2 className="text-sm font-medium text-panel-heading flex items-center gap-2">
                        <CreditCard size={16} className="text-panel-accent" />
                        Cartes générées ({savedCards.length})
                    </h2>
                </div>

                {loadingCards ? (
                    <div className="flex items-center justify-center py-12 text-panel-muted">
                        <Loader2 size={20} className="animate-spin mr-2" /> Chargement…
                    </div>
                ) : savedCards.length === 0 ? (
                    <div className="text-center py-12 text-panel-faint">
                        <CreditCard size={32} className="mx-auto mb-3 opacity-30" />
                        <p className="text-sm">Aucune carte générée pour le moment</p>
                    </div>
                ) : (
                    <div className="divide-y divide-panel-border">
                        {savedCards.map(card => {
                            const linkedAgent = agentName(card)
                            return (
                                <div key={card.id} className="flex flex-col sm:flex-row sm:items-center gap-4 p-4 hover:bg-panel-hover transition-colors">
                                    {/* Miniature */}
                                    <div style={{ transform: 'scale(0.28)', transformOrigin: 'top left', width: 340 * 0.28, height: 220 * 0.28, flexShrink: 0, pointerEvents: 'none' }}>
                                        {activeTab === 'rgb' ? (
                                            <RGBRecto data={{
                                                prenom: card.employee_prenom,
                                                nom: card.employee_nom,
                                                position: card.position,
                                                phone: card.phone,
                                                email: card.email,
                                            }} />
                                        ) : (
                                            <OuidahRecto data={{
                                                prenom: card.employee_prenom,
                                                nom: card.employee_nom,
                                                position: card.position,
                                                phone: card.phone,
                                                email: card.email,
                                            }} />
                                        )}
                                    </div>

                                    {/* Infos */}
                                    <div className="flex-1 min-w-0">
                                        <p className="text-panel-heading font-medium text-sm">{card.employee_prenom} {card.employee_nom}</p>
                                        <p className="text-panel-muted text-xs">{card.position}</p>
                                        {linkedAgent ? (
                                            <p className="text-panel-accent text-xs mt-0.5 flex items-center gap-1">
                                                <UserCheck size={10} /> Attribuée à {linkedAgent}
                                            </p>
                                        ) : (
                                            <p className="text-panel-faint text-xs mt-0.5">Non attribuée</p>
                                        )}
                                        <p className="text-panel-faint text-xs mt-0.5">
                                            {!card.created_at || isNaN(new Date(card.created_at).getTime()) ? '-' : new Date(card.created_at).toLocaleDateString('fr-FR', { day: '2-digit', month: 'short', year: 'numeric' })}
                                        </p>
                                    </div>

                                    {/* Actions */}
                                    <div className="flex items-center gap-2 flex-wrap">
                                        {/* Dropdown attribution */}
                                        {agents.length > 0 && (
                                            <select
                                                title="Attribuer cette carte à un agent"
                                                onChange={e => e.target.value && assignCard(card.id, e.target.value)}
                                                className="bg-panel-bg border border-panel-border rounded-lg px-2 py-1.5 text-xs text-panel-muted focus:outline-none focus:border-panel-accent max-w-[160px]"
                                                value={card.agent_id || ''}
                                            >
                                                <option value="" disabled={!!card.agent_id}>
                                                    {card.agent_id ? '↻ Réattribuer…' : 'Attribuer à…'}
                                                </option>
                                                {agents.map(a => (
                                                    <option key={a.id} value={a.id}>{a.full_name}</option>
                                                ))}
                                            </select>
                                        )}
                                        <button type="button"
                                            onClick={() => downloadSaved(card, 'recto-png')}
                                            disabled={downloading !== null}
                                            className="flex items-center gap-1 px-2 py-1.5 bg-panel-badge border border-panel-border rounded-lg text-xs text-panel-muted hover:text-panel-heading transition-colors disabled:opacity-40"
                                            title="PNG Recto">
                                            <FileImage size={12} /> R
                                        </button>
                                        <button type="button"
                                            onClick={() => downloadSaved(card, 'verso-png')}
                                            disabled={downloading !== null}
                                            className="flex items-center gap-1 px-2 py-1.5 bg-panel-badge border border-panel-border rounded-lg text-xs text-panel-muted hover:text-panel-heading transition-colors disabled:opacity-40"
                                            title="PNG Verso">
                                            <FileImage size={12} /> V
                                        </button>
                                        <button type="button"
                                            onClick={() => downloadSaved(card, 'svg')}
                                            disabled={downloading !== null}
                                            className="flex items-center gap-1 px-2 py-1.5 bg-panel-accent-soft border border-panel-border-strong rounded-lg text-xs text-panel-accent hover:bg-panel-hover transition-colors disabled:opacity-40"
                                            title="SVG Vectoriel Recto+Verso">
                                            <FileType size={12} /> SVG
                                        </button>
                                        <button type="button"
                                            onClick={() => downloadSaved(card, 'pdf')}
                                            disabled={downloading !== null}
                                            className="flex items-center gap-1 px-2 py-1.5 bg-panel-badge border border-panel-border rounded-lg text-xs text-panel-retard hover:bg-panel-hover transition-colors disabled:opacity-40"
                                            title="PDF Recto+Verso">
                                            <Download size={12} /> PDF
                                        </button>
                                        <button type="button"
                                            onClick={() => downloadSaved(card, 'docx')}
                                            disabled={downloading !== null}
                                            className="flex items-center gap-1 px-2 py-1.5 bg-panel-badge border border-panel-border-strong rounded-lg text-xs text-panel-accent hover:bg-panel-hover transition-colors disabled:opacity-40"
                                            title="DOCX Modifiable">
                                            <FileImage size={12} /> DOCX
                                        </button>
                                        <button type="button"
                                            onClick={() => deleteCard(card.id)}
                                            className="flex items-center gap-1 px-2 py-1.5 bg-panel-badge border border-panel-border rounded-lg text-xs text-panel-retard hover:bg-panel-hover transition-colors"
                                            title="Supprimer">
                                            <Trash2 size={12} />
                                        </button>
                                    </div>
                                </div>
                            )
                        })}
                    </div>
                )}
            </div>
        </div>
    )
}
