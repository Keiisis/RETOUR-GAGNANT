'use client'

// ══════════════════════════════════════════════════════════════
// Fiches de suivi client RGB — même composant monté dans les deux
// panels (app/admin/fiches-suivi et app/agent/fiches-suivi), sans copie.
//
// Les fiches des inscrits sont créées par la base à l'inscription ;
// l'agent peut aussi en ouvrir une à la main. Aucune fiche ne se supprime.
// Les suggestions ne sont jamais appliquées sans un clic.
// Liste par mois : le mois en cours s'affiche d'abord ; un mois écoulé est
// clôturé (aucune nouvelle fiche) et se télécharge en un seul PDF.
// ══════════════════════════════════════════════════════════════
import { useCallback, useEffect, useState } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import {
    ClipboardText, MagnifyingGlass as Search, Plus, DownloadSimple, FloppyDisk as Save, Trash,
    CaretLeft, CaretRight, ArrowClockwise as RefreshCw, Lightbulb, CircleNotch as Loader2, FileText, X,
    CheckCircle as CheckCircle2, WarningCircle as AlertCircle, LockSimple,
} from '@phosphor-icons/react'
import { useTranslation } from '@/lib/translation'
import { cn } from '@/lib/utils'
import {
    LIMITES, OPTIONS, aujourdhuiCotonou, avancement, bornesMois, casesCochees, decalerMois, libelleMois, ligneRecap,
    lireLigneRecap, moisDe, moisEnCours, suggestions,
    type FicheSuivi, type PieceReclamee,
} from '@/lib/fiche-suivi'
import { confirmer } from '@/components/panel/Retours'

type Toast = { type: 'success' | 'error'; message: string }
type ChampChoix = Exclude<keyof typeof OPTIONS, 'canaux'>
type Liste = { fiches: FicheSuivi[]; total: number; parPage: number; moisEnCours: string; premierMois: string | null }

const majuscule = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

const API = '/api/agent/fiches-suivi'
const champ = 'w-full bg-panel-surface border border-panel-border rounded-xl px-3 py-2.5 text-sm text-panel-heading placeholder:text-panel-faint focus:outline-none focus:border-panel-accent'

async function lire<T>(res: Response): Promise<T> {
    const corps = await res.json().catch(() => ({}))
    if (!res.ok) throw new Error(corps.error || `Erreur ${res.status}`)
    return corps as T
}

// Une fiche en PDF, sans boîte d'impression : la page d'impression (mêmes
// pages A4) est mise en page dans un cadre caché, puis chaque page est
// photographiée et posée sur une page A4 du PDF.
async function fichePdf(url: string): Promise<Blob> {
    const [{ default: html2canvas }, { jsPDF }] = await Promise.all([import('html2canvas'), import('jspdf')])
    const res = await fetch(url, { cache: 'no-store' })
    if (!res.ok) throw new Error((await res.text()) || `Erreur ${res.status}`)
    const cadre = document.createElement('iframe')
    cadre.style.cssText = 'position:fixed;left:-10000px;top:0;width:900px;height:1200px;border:0'
    cadre.srcdoc = await res.text()
    document.body.appendChild(cadre)
    try {
        const doc = await new Promise<Document>((ok, ko) => {
            const debut = Date.now()
            const attendre = () => {
                const d = cadre.contentDocument
                if (d?.documentElement.hasAttribute('data-pages')) ok(d)
                else if (Date.now() - debut > 15000) ko(new Error('Mise en page de la fiche trop longue'))
                else setTimeout(attendre, 100)
            }
            attendre()
        })
        cadre.style.height = `${doc.documentElement.scrollHeight}px`
        const pdf = new jsPDF({ unit: 'mm', format: 'a4' })
        const pages = Array.from(doc.querySelectorAll<HTMLElement>('.page'))
        for (let i = 0; i < pages.length; i++) {
            const toile = await html2canvas(pages[i], {
                scale: 2, backgroundColor: '#ffffff', logging: false,
                onclone: (_d, el) => { el.style.boxShadow = 'none'; el.style.margin = '0' },
            })
            if (i) pdf.addPage()
            pdf.addImage(toile.toDataURL('image/jpeg', 0.92), 'JPEG', 0, 0, 210, 297)
        }
        return pdf.output('blob')
    } finally {
        cadre.remove()
    }
}

function telechargerFichier(fichier: Blob, nom: string) {
    const lien = document.createElement('a')
    lien.href = URL.createObjectURL(fichier)
    lien.download = nom
    document.body.appendChild(lien)
    lien.click()
    lien.remove()
    // Libéré plus tard : le navigateur lit encore le fichier après le clic.
    setTimeout(() => URL.revokeObjectURL(lien.href), 60_000)
}

const nomPdf = (f: Pick<FicheSuivi, 'numero' | 'nom_complet'>) => {
    const nom = (f.nom_complet ?? '').normalize('NFC').replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '').slice(0, 60)
    return `Fiche-de-suivi-${f.numero}${nom ? `-${nom}` : ''}.pdf`
}

function nouvelleFiche(): FicheSuivi {
    return {
        id: '', numero: '', client_id: null, source: 'manuel', date_fiche: aujourdhuiCotonou(), statut_dossier: 'nouveau',
        date_depot: null, myafro_recap_numero: null, myafro_recap_date: null, nom_complet: null, telephone: null, email: null,
        pays: null, ville: null, canaux: [], reclamation_statut: null, date_etat_lieux: null, observation: null,
        accueil_statut: null, accueil_date_reclamation: null, accueil_date_reception: null, frais_statut: null, frais_date: null,
        frais_justificatif: false, pieces: [], analyse_suivi: null, guichet_statut: null, guichet_date: null,
        ceremonie_statut: null, ceremonie_date: null, created_at: '', updated_at: '',
    }
}

export default function FichesSuiviClient() {
    const { t, lang } = useTranslation()
    const [fiches, setFiches] = useState<FicheSuivi[]>([])
    const [total, setTotal] = useState(0)
    const [parPage, setParPage] = useState(50)
    const [page, setPage] = useState(0)
    const [recherche, setRecherche] = useState('')
    const [q, setQ] = useState('')
    const [mois, setMois] = useState(() => moisEnCours())
    const [moisCourant, setMoisCourant] = useState(() => moisEnCours())
    const [premierMois, setPremierMois] = useState<string | null>(null)
    const [chargement, setChargement] = useState(true)
    const [fiche, setFiche] = useState<FicheSuivi | null>(null)
    // Mois de la fiche ouverte : sa date n'en sort pas.
    const [moisFiche, setMoisFiche] = useState(mois)
    const [modifie, setModifie] = useState(false)
    const [occupe, setOccupe] = useState(false)
    const [pdfEnCours, setPdfEnCours] = useState(false)
    const [progression, setProgression] = useState<string | null>(null)
    const [toast, setToast] = useState<Toast | null>(null)

    const nomMois = (m: string) => majuscule(libelleMois(m, ['en', 'es', 'pt'].includes(lang) ? lang : 'fr'))
    const cloture = mois < moisCourant
    // Du mois en cours au mois de la plus ancienne fiche.
    const listeMois = [moisCourant]
    while (premierMois && listeMois[listeMois.length - 1] > premierMois && listeMois.length < 120)
        listeMois.push(decalerMois(listeMois[listeMois.length - 1], -1))
    if (!listeMois.includes(mois)) listeMois.push(mois)

    const notifier = (type: Toast['type'], message: string) => {
        setToast({ type, message })
        setTimeout(() => setToast(null), 4000)
    }

    useEffect(() => {
        const minuterie = setTimeout(() => { setQ(recherche.trim()); setPage(0) }, 300)
        return () => clearTimeout(minuterie)
    }, [recherche])

    const charger = useCallback(async () => {
        setChargement(true)
        try {
            const r = await lire<Liste>(
                await fetch(`${API}?mois=${mois}&q=${encodeURIComponent(q)}&page=${page}&t=${Date.now()}`, { cache: 'no-store' }))
            setFiches(r.fiches); setTotal(r.total); setParPage(r.parPage)
            setMoisCourant(r.moisEnCours); setPremierMois(r.premierMois)
        } catch (e) {
            notifier('error', e instanceof Error ? e.message : 'Erreur inconnue')
        } finally {
            setChargement(false)
        }
    }, [mois, q, page])

    useEffect(() => { charger() }, [charger])

    const choisirMois = (m: string) => { setMois(m); setPage(0) }
    const ouvrir = (f: FicheSuivi) => { setFiche(f); setMoisFiche(moisDe(f.date_fiche)); setModifie(false) }
    const fermer = async () => {
        if (modifie && !await confirmer(t('Des modifications ne sont pas enregistrées. Fermer quand même ?'))) return
        setFiche(null); setModifie(false); charger()
    }
    const changer = (patch: Partial<FicheSuivi>) => { setFiche(p => (p ? { ...p, ...patch } : p)); setModifie(true) }

    // Une nouvelle fiche reste un brouillon local, sans numéro, jusqu'au premier
    // « Enregistrer » : la supprimer ne consomme aucun numéro. Une fiche
    // enregistrée ne se supprime plus.
    // Une nouvelle fiche va toujours dans le mois en cours : c'est lui qu'on retrouve en fermant.
    const creer = () => {
        const f = nouvelleFiche()
        setFiche(f); setMoisFiche(moisDe(f.date_fiche)); setModifie(true); choisirMois(moisDe(f.date_fiche))
    }
    const abandonner = async () => {
        if (!await confirmer(t('Supprimer cette fiche non enregistrée ?'))) return
        setFiche(null); setModifie(false)
    }

    const enregistrer = async () => {
        if (!fiche) return
        setOccupe(true)
        try {
            const nouvelle = !fiche.id
            const r = await lire<{ fiche: FicheSuivi }>(await fetch(nouvelle ? API : `${API}/${fiche.id}`, {
                method: nouvelle ? 'POST' : 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(fiche),
            }))
            setFiche(r.fiche); setModifie(false)
            notifier('success', nouvelle ? `${t('Fiche enregistrée')} : ${r.fiche.numero}` : t('Fiche enregistrée'))
        } catch (e) {
            notifier('error', e instanceof Error ? e.message : 'Erreur inconnue')
        } finally {
            setOccupe(false)
        }
    }

    const telecharger = async (id: string, nomFichier: string) => {
        setPdfEnCours(true)
        try {
            telechargerFichier(await fichePdf(`${API}/${id}/print`), nomFichier)
        } catch (e) {
            notifier('error', e instanceof Error ? e.message : 'Erreur inconnue')
        } finally {
            setPdfEnCours(false)
        }
    }

    // Fiches du mois affiché : un ZIP qui contient un PDF par fiche (Kevin, 30/11/2026).
    const telechargerMois = async () => {
        setPdfEnCours(true)
        try {
            const liste: FicheSuivi[] = []
            for (let p = 0; ; p++) {
                const r = await lire<Liste>(await fetch(`${API}?mois=${mois}&page=${p}&t=${Date.now()}`, { cache: 'no-store' }))
                liste.push(...r.fiches)
                if (r.fiches.length === 0 || liste.length >= r.total) break
            }
            liste.sort((a, b) => a.numero.localeCompare(b.numero))
            const { default: JSZip } = await import('jszip')
            const zip = new JSZip()
            setProgression(`0 / ${liste.length}`)
            for (let n = 0; n < liste.length; n++) {
                zip.file(nomPdf(liste[n]), await fichePdf(`${API}/${liste[n].id}/print`))
                setProgression(`${n + 1} / ${liste.length}`)
            }
            telechargerFichier(await zip.generateAsync({ type: 'blob' }), `Fiches-de-suivi-RGB-${mois}.zip`)
        } catch (e) {
            notifier('error', e instanceof Error ? e.message : 'Erreur inconnue')
        } finally {
            setPdfEnCours(false); setProgression(null)
        }
    }

    const pages = Math.max(1, Math.ceil(total / parPage))

    return (
        <div className="space-y-8 animate-in fade-in duration-500">
            <AnimatePresence>
                {toast && (
                    <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 20 }}
                        className={cn('fixed bottom-6 right-6 z-50 flex items-center gap-3 px-5 py-4 rounded-xl border text-sm font-medium shadow-2xl',
                            toast.type === 'success' ? 'bg-panel-surface border-panel-border-strong text-panel-accent' : 'bg-panel-surface border-panel-border text-panel-muted')}>
                        {toast.type === 'success' ? <CheckCircle2 size={18} /> : <AlertCircle size={18} />}
                        {toast.message}
                    </motion.div>
                )}
            </AnimatePresence>

            <div className="flex flex-col md:flex-row md:items-end justify-between gap-6">
                <div>
                    <div className="flex items-center gap-2 mb-2">
                        <ClipboardText className="text-panel-accent" size={16} />
                        <span className="text-xs font-medium   text-panel-muted">{t('Suivi client')}</span>
                    </div>
                    <h1 className="text-[28px] leading-[34px] font-medium tracking-[-0.01em] text-panel-heading">
                        {t('Fiches de suivi')} <span className="text-panel-accent">RGB</span>
                    </h1>
                    <p className="text-panel-muted text-xs mt-1">{t('Demande de nationalité béninoise et accompagnement administratif')}</p>
                </div>
                <div className="flex flex-wrap gap-3">
                    {fiche ? (
                        <>
                            <button onClick={fermer} className="flex items-center gap-2 bg-panel-surface border border-panel-border hover:bg-panel-hover text-panel-text font-medium text-xs px-4 py-3 rounded-xl">
                                <CaretLeft size={14} /> {t('Retour à la liste')}
                            </button>
                            <button onClick={() => telecharger(fiche.id, nomPdf(fiche))} disabled={modifie || pdfEnCours}
                                title={modifie ? t('Enregistrez d’abord la fiche') : undefined}
                                className="flex items-center gap-2 bg-panel-surface border border-panel-border-strong text-panel-accent font-medium text-xs px-4 py-3 rounded-xl disabled:opacity-40">
                                {pdfEnCours ? <Loader2 size={14} className="animate-spin" /> : <DownloadSimple size={14} />} {t('Télécharger le PDF')}
                            </button>
                            {!fiche.id && (
                                <button onClick={abandonner} className="flex items-center gap-2 bg-panel-surface border border-panel-border text-panel-muted font-medium text-xs px-4 py-3 rounded-xl">
                                    <Trash size={14} /> {t('Supprimer la fiche non enregistrée')}
                                </button>
                            )}
                            <button onClick={enregistrer} disabled={occupe || !modifie} className="flex items-center gap-2 bg-panel-action hover:bg-panel-action-hover text-panel-on-action font-medium text-xs px-5 py-3 rounded-xl disabled:opacity-40">
                                {occupe ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />} {t('Enregistrer')}
                            </button>
                        </>
                    ) : (
                        <>
                            <button onClick={charger} title={t('Actualiser')} className="p-3 bg-panel-surface border border-panel-border hover:bg-panel-hover text-panel-muted hover:text-panel-heading rounded-xl">
                                <RefreshCw size={16} className={chargement ? 'animate-spin' : undefined} />
                            </button>
                            <button onClick={() => telecharger('vierge', 'Fiche-de-suivi-RGB-modele-vierge.pdf')} disabled={pdfEnCours} className="flex items-center gap-2 bg-panel-surface border border-panel-border-strong text-panel-accent font-medium text-xs px-4 py-3 rounded-xl">
                                {pdfEnCours ? <Loader2 size={14} className="animate-spin" /> : <FileText size={14} />} {t('Modèle vierge')}
                            </button>
                            <button onClick={creer} disabled={occupe} title={cloture ? t('La fiche sera enregistrée dans le mois en cours') : undefined}
                                className="flex items-center gap-2 bg-panel-action hover:bg-panel-action-hover text-panel-on-action font-medium text-xs px-5 py-3 rounded-xl disabled:opacity-40">
                                {occupe ? <Loader2 size={14} className="animate-spin" /> : <Plus size={14} />} {t('Nouvelle fiche')}
                            </button>
                        </>
                    )}
                </div>
            </div>

            {fiche ? <Editeur fiche={fiche} mois={moisFiche} changer={changer} /> : (
                <div className="space-y-4">
                    <div className="flex flex-col lg:flex-row lg:items-center gap-3">
                        <div className="relative w-full lg:max-w-md">
                            <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-panel-muted" />
                            <input value={recherche} onChange={e => setRecherche(e.target.value)} placeholder={t('Numéro, nom, e-mail ou téléphone')}
                                className={cn(champ, 'pl-9')} />
                        </div>
                        {q ? (
                            <p className="text-xs text-panel-muted">{t('Recherche dans tous les mois')}</p>
                        ) : (
                            <div className="flex flex-wrap items-center gap-3 lg:ml-auto">
                                <select value={mois} onChange={e => choisirMois(e.target.value)} aria-label={t('Mois')}
                                    className={cn(champ, 'w-auto font-medium [color-scheme:dark]')}>
                                    {listeMois.map(m => (
                                        <option key={m} value={m}>{nomMois(m)}{m === moisCourant ? ` · ${t('en cours')}` : ''}</option>
                                    ))}
                                </select>
                                <button onClick={telechargerMois} disabled={pdfEnCours || total === 0}
                                    className="flex items-center gap-2 bg-panel-surface border border-panel-border-strong text-panel-accent font-medium text-xs px-4 py-3 rounded-xl disabled:opacity-40">
                                    {progression ? <Loader2 size={14} className="animate-spin" /> : <DownloadSimple size={14} />}
                                    {progression ?? `${t('Télécharger le mois')} (${total})`}
                                </button>
                            </div>
                        )}
                    </div>

                    {!q && cloture && (
                        <p className="flex items-start gap-2 text-xs text-panel-muted rounded-xl border border-panel-border bg-panel-surface px-4 py-3">
                            <LockSimple size={14} className="shrink-0 mt-0.5 text-panel-accent" />
                            {nomMois(mois)} {t('est clôturé : aucune nouvelle fiche ne peut y être ajoutée. Ses fiches restent consultables, modifiables et téléchargeables.')}
                        </p>
                    )}

                    <div className="rounded-2xl border border-panel-border bg-panel-badge overflow-hidden">
                        {chargement && fiches.length === 0 ? (
                            <div className="flex justify-center py-16 text-panel-muted"><Loader2 size={22} className="animate-spin" /></div>
                        ) : fiches.length === 0 ? (
                            <p className="text-center text-panel-muted text-sm py-16">{q ? t('Aucune fiche ne correspond à la recherche.') : `${t('Aucune fiche en')} ${nomMois(mois)}.`}</p>
                        ) : (
                            <ul className="divide-y divide-panel-border">
                                {fiches.map(f => {
                                    const a = avancement(f)
                                    return (
                                        <li key={f.id}>
                                            <button onClick={() => ouvrir(f)} className="w-full grid grid-cols-1 md:grid-cols-[170px_1fr_160px_110px] gap-2 md:gap-4 items-center text-left px-5 py-4 hover:bg-panel-hover">
                                                <span className="min-w-0">
                                                    <span className="block font-mono text-xs text-panel-heading">{f.numero}</span>
                                                    {f.myafro_recap_numero && (
                                                        <span className="block font-mono text-xs text-panel-muted truncate" title={t('N° fiche récap MyAfroOrigins')}>
                                                            {ligneRecap(f.myafro_recap_numero, f.myafro_recap_date)}
                                                        </span>
                                                    )}
                                                    {q && <span className="block text-xs text-panel-muted">{f.date_fiche.split('-').reverse().join('/')}</span>}
                                                </span>
                                                <span className="min-w-0">
                                                    <span className="block text-sm font-medium text-panel-heading truncate">{f.nom_complet || t('Sans nom')}</span>
                                                    <span className="block text-xs text-panel-muted truncate">{[f.email, f.telephone].filter(Boolean).join(' · ') || '—'}</span>
                                                </span>
                                                <span className="flex items-center gap-2">
                                                    <span className="h-1.5 flex-1 rounded-full bg-panel-active overflow-hidden">
                                                        <span className="block h-full bg-panel-action" style={{ width: `${a.pourcentage}%` }} />
                                                    </span>
                                                    <span className="text-xs text-panel-muted w-20 truncate">{t(a.etape)}</span>
                                                </span>
                                                <span className={cn('justify-self-start md:justify-self-end text-xs font-medium   px-2 py-1 rounded-lg',
                                                    f.source === 'inscription' ? 'bg-panel-accent-soft text-panel-accent' : 'bg-panel-active text-panel-text')}>
                                                    {f.source === 'inscription' ? t('Inscription') : t('Manuelle')}
                                                </span>
                                            </button>
                                        </li>
                                    )
                                })}
                            </ul>
                        )}
                    </div>

                    {pages > 1 && (
                        <div className="flex items-center justify-between text-xs text-panel-muted">
                            <span>{total} {t('fiches')}</span>
                            <div className="flex items-center gap-2">
                                <button onClick={() => setPage(p => p - 1)} disabled={page === 0} className="p-2 rounded-lg bg-panel-badge border border-panel-border disabled:opacity-30"><CaretLeft size={14} /></button>
                                <span>{page + 1} / {pages}</span>
                                <button onClick={() => setPage(p => p + 1)} disabled={page + 1 >= pages} className="p-2 rounded-lg bg-panel-badge border border-panel-border disabled:opacity-30"><CaretRight size={14} /></button>
                            </div>
                        </div>
                    )}
                </div>
            )}
        </div>
    )
}

// ── Éditeur : mêmes sections, même ordre que la fiche imprimée ──
function Editeur({ fiche: f, mois, changer }: { fiche: FicheSuivi; mois: string; changer: (patch: Partial<FicheSuivi>) => void }) {
    const { t } = useTranslation()
    const a = avancement(f)
    const conseils = suggestions(f, aujourdhuiCotonou())
    const { debut, fin } = bornesMois(mois)

    const piece = (i: number, patch: Partial<PieceReclamee>) =>
        changer({ pieces: f.pieces.map((p, j) => (j === i ? { ...p, ...patch } : p)) })

    return (
        <div className="space-y-6">
            <Bloc>
                <div className="flex flex-wrap items-center justify-between gap-4">
                    <div>
                        <p className="text-xs font-medium   text-panel-muted">{t('Dossier N°')}</p>
                        <p className="font-mono text-lg text-panel-heading">{f.numero || t('Attribué à l’enregistrement')}</p>
                        <p className="font-mono text-xs text-panel-text mt-0.5">
                            <span className="font-sans font-medium text-panel-muted">{t('N° fiche récap MyAfroOrigins')} : </span>
                            {ligneRecap(f.myafro_recap_numero, f.myafro_recap_date)}
                        </p>
                        <p className="text-xs text-panel-muted">{f.source === 'inscription' ? t('Créée à l’inscription du client') : t('Créée manuellement')}</p>
                    </div>
                    <div className="min-w-[220px] flex-1 max-w-sm">
                        <div className="flex justify-between text-xs mb-1.5">
                            <span className="text-panel-muted">{t('Étape')} : <b className="text-panel-heading">{t(a.etape)}</b></span>
                            <span className="text-panel-accent font-medium">{a.pourcentage}&#8239;%</span>
                        </div>
                        <div className="h-2 rounded-full bg-panel-active overflow-hidden">
                            <div className="h-full bg-panel-action transition-colors" style={{ width: `${a.pourcentage}%` }} />
                        </div>
                    </div>
                </div>
                <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4 mt-5">
                    <Champ label={t('Date')}><Date_ valeur={f.date_fiche} min={debut} max={fin} change={v => changer({ date_fiche: v ?? f.date_fiche })} /></Champ>
                    <Champ label={t('Statut')}><Choix champ="statut_dossier" valeur={f.statut_dossier} requis change={v => changer({ statut_dossier: (v ?? f.statut_dossier) as FicheSuivi['statut_dossier'] })} /></Champ>
                    <Champ label={t('Date du dépôt')}><Date_ valeur={f.date_depot} change={v => changer({ date_depot: v })} /></Champ>
                    <Champ label={t('N° fiche récap MyAfroOrigins')} large>
                        <NumeroRecap numero={f.myafro_recap_numero} change={changer} />
                    </Champ>
                    <Champ label={t('Date de la fiche récap')}><Date_ valeur={f.myafro_recap_date} change={v => changer({ myafro_recap_date: v })} /></Champ>
                </div>
            </Bloc>

            {conseils.length > 0 && (
                <div className="rounded-xl border border-panel-border-strong bg-panel-surface p-5 space-y-3">
                    <p className="flex items-center gap-2 text-xs font-medium   text-panel-accent"><Lightbulb size={14} /> {t('Suggestions')}</p>
                    {conseils.map(s => (
                        <div key={s.id} className="flex flex-wrap items-center justify-between gap-3 text-sm text-panel-text">
                            <span>{t(s.texte)}</span>
                            <button onClick={() => changer(s.changement)} className="text-xs font-medium px-3 py-1.5 rounded-lg bg-panel-badge border border-panel-border-strong text-panel-accent hover:bg-panel-hover">
                                {t('Appliquer')}
                            </button>
                        </div>
                    ))}
                </div>
            )}

            <Bloc titre={`1. ${t('Identité et localisation du client')}`}>
                <div className="grid sm:grid-cols-2 gap-4">
                    <Champ label={t('Nom et prénom(s)')}><Texte valeur={f.nom_complet} max={LIMITES.court} change={v => changer({ nom_complet: v })} /></Champ>
                    <Champ label={t('Téléphone / WhatsApp')}><Texte valeur={f.telephone} max={60} change={v => changer({ telephone: v })} /></Champ>
                    <Champ label={t('E-mail')}><Texte valeur={f.email} max={LIMITES.court} type="email" change={v => changer({ email: v })} /></Champ>
                    <div className="grid grid-cols-2 gap-4">
                        <Champ label={t('Pays')}><Texte valeur={f.pays} max={80} change={v => changer({ pays: v })} /></Champ>
                        <Champ label={t('Ville')}><Texte valeur={f.ville} max={80} change={v => changer({ ville: v })} /></Champ>
                    </div>
                    <Champ label={t('Canal de contact')} large>
                        <div className="flex flex-wrap gap-2">
                            {OPTIONS.canaux.map(([v, l]) => (
                                <Pastille key={v} actif={f.canaux.includes(v)}
                                    onClick={() => changer({ canaux: f.canaux.includes(v) ? f.canaux.filter(c => c !== v) : [...f.canaux, v] })}>{l}</Pastille>
                            ))}
                        </div>
                    </Champ>
                </div>
            </Bloc>

            <Bloc titre={`2. ${t('Réclamation — dossier déjà introduit sur MyAfroOrigins')}`}>
                <div className="grid gap-4">
                    <Champ label={t('Statut de la réclamation')}><Choix champ="reclamation_statut" valeur={f.reclamation_statut} change={v => changer({ reclamation_statut: v })} /></Champ>
                    <div className="grid sm:grid-cols-[220px_1fr] gap-4">
                        <Champ label={t('Date état des lieux du dossier')}><Date_ valeur={f.date_etat_lieux} change={v => changer({ date_etat_lieux: v })} /></Champ>
                        <Champ label={t('Observation')}><Zone valeur={f.observation} max={LIMITES.observation} lignes={3} change={v => changer({ observation: v })} /></Champ>
                    </div>
                </div>
            </Bloc>

            <Bloc titre={`3. ${t('Demande de nationalité béninoise & paiements')}`}>
                <div className="grid gap-5">
                    <div className="grid lg:grid-cols-[1fr_180px_180px] gap-4">
                        <Champ label={t('Accueil & accompagnement à la demande de nationalité')}><Choix champ="accueil_statut" valeur={f.accueil_statut} change={v => changer({ accueil_statut: v })} /></Champ>
                        <Champ label={t('Date réclamation')}><Date_ valeur={f.accueil_date_reclamation} change={v => changer({ accueil_date_reclamation: v })} /></Champ>
                        <Champ label={t('Date de réception')}><Date_ valeur={f.accueil_date_reception} change={v => changer({ accueil_date_reception: v })} /></Champ>
                    </div>
                    <div className="grid lg:grid-cols-[1fr_180px_180px] gap-4">
                        <Champ label={t('Frais MyAfroOrigins (paiement)')}><Choix champ="frais_statut" valeur={f.frais_statut} change={v => changer({ frais_statut: v })} /></Champ>
                        <Champ label={t('Date')}><Date_ valeur={f.frais_date} change={v => changer({ frais_date: v })} /></Champ>
                        <Champ label={t('Justificatif')}>
                            <Pastille actif={f.frais_justificatif} onClick={() => changer({ frais_justificatif: !f.frais_justificatif })}>{t('Justificatif reçu')}</Pastille>
                        </Champ>
                    </div>
                </div>
            </Bloc>

            <Bloc titre={`4. ${t('Liste des pièces réclamées au client')}`}>
                <div className="space-y-3">
                    {f.pieces.length === 0 && <p className="text-sm text-panel-muted">{t('Aucune pièce réclamée pour le moment.')}</p>}
                    {f.pieces.map((p, i) => (
                        <div key={i} className="grid md:grid-cols-[36px_160px_1fr_auto_36px] gap-3 items-start rounded-xl border border-panel-border bg-panel-bg p-3">
                            <span className="text-sm font-medium text-panel-muted pt-2.5 text-center">{i + 1}</span>
                            <Date_ valeur={p.date} change={v => piece(i, { date: v })} />
                            <Zone valeur={p.piece} max={LIMITES.piece} lignes={1} placeholder={t('Pièce réclamée')} change={v => piece(i, { piece: v ?? '' })} />
                            <Choix champ="piece_statut" valeur={p.statut} requis change={v => piece(i, { statut: (v ?? p.statut) as PieceReclamee['statut'] })} />
                            <button onClick={() => changer({ pieces: f.pieces.filter((_, j) => j !== i) })} title={t('Retirer la pièce')}
                                className="p-2 mt-0.5 rounded-lg text-panel-muted hover:text-panel-muted hover:bg-panel-hover"><X size={16} /></button>
                        </div>
                    ))}
                    <button onClick={() => changer({ pieces: [...f.pieces, { date: aujourdhuiCotonou(), piece: '', statut: 'attente' }] })}
                        disabled={f.pieces.length >= LIMITES.pieces}
                        className="flex items-center gap-2 text-xs font-medium px-4 py-2.5 rounded-xl border border-dashed border-panel-border text-panel-text hover:border-panel-border-strong hover:text-panel-heading disabled:opacity-40">
                        <Plus size={14} /> {t('Ajouter une pièce')}
                    </button>
                </div>
            </Bloc>

            <Bloc titre={`5. ${t('Analyse et observations du suivi du dossier RGB')}`}>
                <Zone valeur={f.analyse_suivi} max={LIMITES.analyse} lignes={10} change={v => changer({ analyse_suivi: v })} />
                <p className="text-right text-xs text-panel-faint mt-1">{(f.analyse_suivi || '').length} / {LIMITES.analyse}</p>
            </Bloc>

            <Bloc titre={`6. ${t('Accompagnement final & cérémonie officielle')}`}>
                <div className="grid gap-5">
                    <div className="grid lg:grid-cols-[1fr_180px] gap-4">
                        <Champ label={t('Accompagnement au guichet unique (enrôlement)')}><Choix champ="guichet_statut" valeur={f.guichet_statut} change={v => changer({ guichet_statut: v })} /></Champ>
                        <Champ label={t('Date')}><Date_ valeur={f.guichet_date} change={v => changer({ guichet_date: v })} /></Champ>
                    </div>
                    <div className="grid lg:grid-cols-[1fr_180px] gap-4">
                        <Champ label={t('Accompagnement & inscription à la remise officielle de la cérémonie')}><Choix champ="ceremonie_statut" valeur={f.ceremonie_statut} change={v => changer({ ceremonie_statut: v })} /></Champ>
                        <Champ label={t('Date')}><Date_ valeur={f.ceremonie_date} change={v => changer({ ceremonie_date: v })} /></Champ>
                    </div>
                </div>
            </Bloc>
        </div>
    )
}

function Bloc({ titre, children }: { titre?: string; children: React.ReactNode }) {
    return (
        <section className="rounded-xl border border-panel-border bg-panel-surface p-5 md:p-6">
            {titre && <h2 className="text-xs font-medium   text-panel-accent border-b border-panel-border-strong pb-3 mb-5">{titre}</h2>}
            {children}
        </section>
    )
}

// <div> et non <label> : un clic sur l'intitulé d'un groupe de cases activerait la première.
function Champ({ label, large, children }: { label: string; large?: boolean; children: React.ReactNode }) {
    return (
        <div className={cn('space-y-1.5', large && 'sm:col-span-2')}>
            <span className="block text-xs font-medium text-panel-muted">{label}</span>
            {children}
        </div>
    )
}

function Texte({ valeur, max, type = 'text', change }: { valeur: string | null; max: number; type?: string; change: (v: string | null) => void }) {
    return <input type={type} value={valeur ?? ''} maxLength={max} onChange={e => change(e.target.value || null)} className={champ} />
}

function Zone({ valeur, max, lignes, placeholder, change }: { valeur: string | null; max: number; lignes: number; placeholder?: string; change: (v: string | null) => void }) {
    return <textarea value={valeur ?? ''} maxLength={max} rows={lignes} placeholder={placeholder} onChange={e => change(e.target.value || null)} className={cn(champ, 'resize-y')} />
}

// Accepte la ligne telle qu'elle figure sur la fiche MyAfroOrigins, collée ou
// tapée : « N°627920856 DU 2026-10-28 » remplit le numéro ET la date. En
// quittant le champ, le préfixe « N° » est retiré du numéro.
function NumeroRecap({ numero, change }: { numero: string | null; change: (patch: Partial<FicheSuivi>) => void }) {
    return (
        <input value={numero ?? ''} maxLength={60} placeholder="N°627920856 DU 2026-10-28"
            onChange={e => {
                const l = lireLigneRecap(e.target.value)
                change(l.date ? { myafro_recap_numero: l.numero || null, myafro_recap_date: l.date } : { myafro_recap_numero: e.target.value || null })
            }}
            onBlur={e => {
                const n = lireLigneRecap(e.target.value).numero
                if (n !== (numero ?? '')) change({ myafro_recap_numero: n || null })
            }}
            className={cn(champ, 'font-mono')} />
    )
}

// Le suffixe évite l'homonymie avec l'objet global Date.
function Date_({ valeur, min, max, change }: { valeur: string | null; min?: string; max?: string; change: (v: string | null) => void }) {
    return <input type="date" value={valeur ?? ''} min={min} max={max} onChange={e => change(e.target.value || null)} className={cn(champ, '[color-scheme:dark]')} />
}

// Cases à choix unique ; un second clic décoche, sauf pour un champ obligatoire.
function Choix({ champ: nom, valeur, requis, change }: { champ: ChampChoix; valeur: string | null; requis?: boolean; change: (v: string | null) => void }) {
    const cochees = casesCochees(nom, valeur)
    return (
        <div className="flex flex-wrap gap-2">
            {OPTIONS[nom].map(([v, l]) => (
                <Pastille key={v} actif={cochees.includes(v)} onClick={() => change(valeur === v && !requis ? null : v)}>{l}</Pastille>
            ))}
        </div>
    )
}

function Pastille({ actif, onClick, children }: { actif: boolean; onClick: () => void; children: React.ReactNode }) {
    return (
        <button type="button" onClick={onClick}
            className={cn('text-xs font-medium px-3 py-2 rounded-lg border transition-colors',
                actif ? 'bg-panel-accent-soft border-panel-border-strong text-panel-accent' : 'bg-panel-badge border-panel-border text-panel-muted hover:text-panel-heading hover:border-panel-border-strong')}>
            {children}
        </button>
    )
}
