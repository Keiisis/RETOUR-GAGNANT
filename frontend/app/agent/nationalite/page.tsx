'use client'

import { useState, useEffect } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { supabase } from '@/lib/supabase'
import { Globe, MagnifyingGlass as Search, Funnel as Filter, Download, Clock, X, Eye, CircleNotch as Loader2, FileArrowDown as FileDown, Envelope as Mail, Check, Certificate, Path } from '@phosphor-icons/react';
import { Button } from '@/components/ui/button'
import PreuveAfroEditeur from '@/components/admin/PreuveAfroEditeur'
import SuiviClientPanneau from '@/components/admin/SuiviClientPanneau'
import AdminNationalitePage from '@/app/admin/nationalite/page'
import { isNationaliteAgent } from '@/lib/nationalite-access'
import { BadgeMyafro, FiltreMyafroChips, PanneauMyafro, useEnregistrementsMyafro, type FiltreMyafro } from '@/components/admin/EnregistrementMyafro'
import {
    NATIONALITE_STATUTS_EDITABLES, NATIONALITE_HORS_LISTE,
    statutNationalite, nationalitePayee,
} from '@/lib/constants/statuts'
import { Point } from '@/components/panel/ui'
import { ThTri, PiedTableau, classesTableau, usePagination, useTri } from '@/components/panel/Tableau'
import { annoncer } from '@/components/panel/Retours'
import { pluriel } from '@/lib/utils'

interface NationalityApplication {
    id: string
    application_ref: string
    nom: string
    prenom: string
    email: string
    telephone?: string
    genre?: string
    date_naissance?: string
    pays_naissance?: string
    ville_naissance?: string
    nationalite?: string
    pays_residence?: string
    adresse_residence?: string
    profession?: string
    demande_depuis_benin?: boolean
    // Document
    type_document_identite?: string
    numero_document?: string
    date_expiration_document?: string
    pays_delivrance?: string
    lieu_delivrance?: string
    autorite_delivrance?: string
    // Parents
    pere_nom?: string
    pere_prenom?: string
    pere_date_naissance?: string
    mere_nom?: string
    mere_prenom?: string
    mere_date_naissance?: string
    // Afro-descendance
    afro_descendant_description?: string
    knows_about_law?: boolean
    is_afro_descendant?: boolean
    // Ancestors
    ancestor1_nom?: string
    ancestor1_prenom?: string
    ancestor1_lien_parente?: string
    ancestor1_nationalite?: string
    ancestor1_pays_residence?: string
    ancestor1_vivant?: boolean
    ancestor2_nom?: string
    ancestor2_prenom?: string
    ancestor2_lien_parente?: string
    ancestor2_nationalite?: string
    // Status & Payment
    status: string
    payment_status: string
    payment_method?: string
    payment_ref?: string
    amount: number
    currency: string
    documents_uploaded: string[]
    submitted_at: string
    agent_notes?: string
}

/* Statuts d'un dossier : référence unique (lib/constants/statuts), partagée avec l'admin. */
const STATUTS_DOSSIER = NATIONALITE_STATUTS_EDITABLES.map(v => ({ v, l: statutNationalite(v).label }))

/**
 * L'agent désigné (lib/nationalite-access) reçoit l'interface admin complète ;
 * les API concernées l'acceptent en plus des admins. Les autres agents gardent
 * la vue agent ci-dessous.
 */
export default function AgentNationalitePage() {
    const [gestionnaire, setGestionnaire] = useState<boolean | null>(null)

    useEffect(() => {
        supabase.auth.getUser()
            .then(({ data }) => setGestionnaire(isNationaliteAgent(data.user?.id)))
            .catch(() => setGestionnaire(false))
    }, [])

    if (gestionnaire === null) {
        return <div className="flex justify-center py-24"><div className="w-8 h-8 border-2 border-panel-border-strong border-t-[#008751] rounded-full animate-spin" /></div>
    }
    return gestionnaire ? <AdminNationalitePage /> : <VueAgentNationalite />
}

function VueAgentNationalite() {
    const [apps, setApps] = useState<NationalityApplication[]>([])
    const [loading, setLoading] = useState(true)
    const [search, setSearch] = useState('')
    const [filterStatus, setFilterStatus] = useState('all')
    const [isUpdating, setIsUpdating] = useState(false)
    const [showDetail, setShowDetail] = useState<NationalityApplication | null>(null)
    const [preuve, setPreuve] = useState<{ source: NationalityApplication | null } | null>(null)
    const [suiviApp, setSuiviApp] = useState<NationalityApplication | null>(null)
    const [relanceState, setRelanceState] = useState<Record<string, 'sending' | 'sent' | 'error'>>({})
    const [erreur, setErreur] = useState<string | null>(null)

    // Envoie au client un lien sécurisé pour compléter/redéposer ses documents
    // (dossier déjà payé : aucun paiement redemandé).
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
            const data = await res.json().catch(() => ({}))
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

    const fetchApps = async () => {
        setLoading(true)
        // Comme l'admin : les dossiers MyAfroOrigins en revue (revue_myafro) restent
        // hors liste tant qu'ils ne sont pas approuvés (→ soumis).
        const { data, error } = await supabase
            .from('nationality_applications')
            .select('*')
            .or(`status.is.null,status.not.in.(${NATIONALITE_HORS_LISTE.join(',')})`)
            .order('submitted_at', { ascending: false, nullsFirst: false })

        setErreur(error ? `Chargement impossible : ${error.message}` : null)
        if (!error && data) {
            setApps(data)
        }
        setLoading(false)
    }

    useEffect(() => {
        const init = async () => {
            await fetchApps()
        }
        init()
    }, [])

    const updateStatus = async (id: string, newStatus: string) => {
        setIsUpdating(true)
        // Mêmes valeurs que le panel admin, date de décision comprise : un dossier
        // « approuvé » par un agent sortait des filtres et compteurs de l'admin.
        // Côté serveur : le statut et le suivi client changent ensemble.
        const res = await fetch('/api/agent/nationalite/statut', {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ id, status: newStatus }),
        })
        const json = await res.json().catch(() => ({}))
        const error = res.ok ? null : { message: json.error || `erreur ${res.status}` }

        if (!error) {
            setApps(prev => prev.map(a => a.id === id ? { ...a, status: newStatus } : a))
            if (showDetail?.id === id) setShowDetail(prev => ({ ...prev!, status: newStatus }))
        } else {
            annoncer(`Changement de statut non enregistré : ${error.message}`)
        }
        setIsUpdating(false)
    }

    const downloadZip = async (id: string) => {
        try {
            window.open(`/api/nationality/download?id=${id}`, '_blank')
        } catch (err) {
            console.error('Download error:', err)
        }
    }

    // ── Plateforme MyAfroOrigins : qui est transmis, qui est prêt à l'être ──
    const myafro = useEnregistrementsMyafro('nationalite')
    const [filtreMyafro, setFiltreMyafro] = useState<FiltreMyafro>('tous')
    const aTransmettreMyafro = (a: NationalityApplication) =>
        !myafro.parDossier[a.id] && nationalitePayee(a.payment_status) && ['soumis', 'en_traitement', 'verification', 'approuve'].includes(a.status)

    const filtered = apps.filter(a => {
        const matchSearch = ((a.nom || '') + ' ' + (a.prenom || '') + ' ' + (a.application_ref || '')).toLowerCase().includes(search.toLowerCase())
        const matchStatus = filterStatus === 'all' || a.status === filterStatus
        const matchMyafro = filtreMyafro === 'tous' || (filtreMyafro === 'transmis' ? !!myafro.parDossier[a.id] : aTransmettreMyafro(a))
        return matchSearch && matchStatus && matchMyafro
    })

    // Couleurs : référence unique (revue_myafro, brouillon compris)
    const getStatusStyle = (status: string) => statutNationalite(status).badge
    // Tri par colonne et pagination (50 lignes).
    const { triees, tri, trier } = useTri(filtered, {
        ref: a => a.application_ref, date: a => a.submitted_at || '', nom: a => `${a.nom} ${a.prenom}`,
        paiement: a => (nationalitePayee(a.payment_status) ? 1 : 0), statut: a => statutNationalite(a.status).label,
    }, { cle: 'date', sens: 'desc' })
    const { visibles, page, pages, setPage } = usePagination(triees)

    return (
        <div className="space-y-6">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div>
                    <h1 className="text-[28px] leading-[34px] font-medium tracking-[-0.01em] text-panel-heading">Demandes de nationalité</h1>
                    <p className="text-panel-muted text-sm mt-1">{apps.length} {pluriel(apps.length, 'demande reçue', 'demandes reçues')}, de la soumission à la décision</p>
                    {erreur && <p className="text-panel-retard text-sm font-semibold mt-1">{erreur}</p>}
                </div>
                <button
                    onClick={() => setPreuve({ source: null })}
                    className="self-start md:self-auto text-xs font-medium text-panel-on-action bg-panel-action hover:bg-panel-action-hover px-4 py-2 rounded-xl flex items-center gap-2 whitespace-nowrap"
                >
                    <Certificate size={14} /> Preuve d&apos;afro-descendance
                </button>
            </div>

            {/* Filters Bar */}
            <div className="flex flex-col md:flex-row gap-4">
                <div className="relative flex-1">
                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-panel-muted" size={16} />
                    <input aria-label="Rechercher par nom, réf..."
                        type="text"
                        placeholder="Rechercher par nom, réf..."
                        title="Rechercher"
                        value={search}
                        onChange={e => setSearch(e.target.value)}
                        className="w-full bg-panel-surface border border-panel-border rounded-xl py-2 pl-10 pr-4 text-sm text-panel-heading focus:outline-none focus:border-panel-accent transition-colors"
                    />
                </div>
                <div className="flex items-center gap-2">
                    <Filter size={16} className="text-panel-muted" />
                    <select
                        value={filterStatus}
                        onChange={e => setFilterStatus(e.target.value)}
                        title="Filtrer par statut"
                        className="bg-panel-surface border border-panel-border rounded-xl py-2 px-4 text-sm text-panel-heading focus:outline-none focus:border-panel-accent"
                    >
                        <option value="all">Tous les statuts</option>
                        {STATUTS_DOSSIER.map(x => <option key={x.v} value={x.v}>{x.l}</option>)}
                    </select>
                </div>
                <Button onClick={fetchApps} variant="outline" className="bg-transparent border-panel-border text-panel-muted">
                    <Clock size={16} className="mr-2" /> Actualiser
                </Button>
            </div>
            <FiltreMyafroChips valeur={filtreMyafro} onChange={setFiltreMyafro}
                aTransmettre={apps.filter(aTransmettreMyafro).length} transmis={apps.filter(a => !!myafro.parDossier[a.id]).length} />

            {/* Table */}
            <div className="bg-panel-surface border border-panel-border rounded-xl overflow-hidden">
                <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-sm">
                        <thead>
                            <tr>
                                <ThTri cle="date" tri={tri} trier={trier} className="pl-4">Référence et date</ThTri>
                                <ThTri cle="nom" tri={tri} trier={trier}>Demandeur</ThTri>
                                <ThTri cle="paiement" tri={tri} trier={trier}>Paiement</ThTri>
                                <ThTri cle="statut" tri={tri} trier={trier}>Statut</ThTri>
                                <th scope="col" className={`${classesTableau.th} pr-4 text-right`}>Actions</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-panel-border text-sm">
                            {loading ? (
                                Array.from({ length: 5 }).map((_, i) => (
                                    <tr key={i} className="">
                                        <td colSpan={5} className="p-4"><div className="h-12 bg-panel-badge rounded-lg" /></td>
                                    </tr>
                                ))
                            ) : filtered.length === 0 ? (
                                <tr>
                                    <td colSpan={5} className="p-12 text-center text-panel-muted italic">Aucune demande trouvée</td>
                                </tr>
                            ) : visibles.map(app => (
                                <tr key={app.id} className="hover:bg-panel-hover transition-colors group">
                                    <td className="p-4">
                                        <p className="font-mono text-[13px] text-panel-heading">{app.application_ref}</p>
                                        <p className="text-xs text-panel-muted">
                                            {app.submitted_at && !isNaN(new Date(app.submitted_at).getTime())
                                                ? new Date(app.submitted_at).toLocaleDateString('fr-FR')
                                                : '-'}
                                        </p>
                                    </td>
                                    <td className="p-4">
                                        <div className="flex items-center gap-3">
                                            <div className="w-8 h-8 rounded-lg bg-panel-accent-soft flex items-center justify-center text-panel-accent font-medium text-xs">
                                                {app.nom[0]}{app.prenom[0]}
                                            </div>
                                            <div>
                                                <p className="font-medium text-panel-heading">{app.prenom} {app.nom}</p>
                                                <p className="text-xs text-panel-muted">{app.email}</p>
                                            </div>
                                        </div>
                                    </td>
                                    <td className="p-4">
                                        <div className="flex items-center gap-1.5">
                                            <Point etat={nationalitePayee(app.payment_status) ? 'ok' : 'attente'} titre={nationalitePayee(app.payment_status) ? 'Réglé ou gratuit' : 'Paiement en attente'} />
                                            <span className="text-[13px] text-panel-muted">{app.payment_status === 'gratuit' ? 'Gratuit' : `${app.amount} ${app.currency}`}</span>
                                        </div>
                                    </td>
                                    <td className="p-4">
                                        <div className="flex flex-col items-start gap-1">
                                            <span className={getStatusStyle(app.status)}>
                                                {statutNationalite(app.status).label}
                                            </span>
                                            <BadgeMyafro e={myafro.parDossier[app.id]} />
                                            {myafro.charge && aTransmettreMyafro(app) && <span className="text-xs font-medium px-2.5 py-0.5 rounded-full border border-panel-border text-panel-muted">À transmettre sur MyAfroOrigins</span>}
                                        </div>
                                    </td>
                                    <td className="p-4 text-right">
                                        <div className="flex items-center justify-end gap-2">
                                            <button
                                                onClick={() => setShowDetail(app)}
                                                className="p-2 rounded-lg bg-panel-badge hover:bg-panel-hover text-panel-heading transition-colors"
                                                title="Voir Détails"
                                            >
                                                <Eye size={16} />
                                            </button>
                                            <button
                                                onClick={() => setPreuve({ source: app })}
                                                className="p-2 rounded-lg bg-panel-badge hover:bg-panel-hover text-panel-muted transition-colors"
                                                title="Preuve d'afro-descendance"
                                            >
                                                <Certificate size={16} />
                                            </button>
                                            <button
                                                onClick={() => setSuiviApp(app)}
                                                className="p-2 rounded-lg bg-panel-badge hover:bg-panel-hover text-panel-muted transition-colors"
                                                title="Suivi client (étapes visibles par le client)"
                                            >
                                                <Path size={16} />
                                            </button>
                                            <button
                                                onClick={() => downloadZip(app.id)}
                                                className="p-2 rounded-lg bg-panel-accent-soft hover:bg-panel-hover text-panel-accent transition-colors"
                                                title="Télécharger ZIP"
                                            >
                                                <Download size={16} />
                                            </button>
                                        </div>
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
                <PiedTableau page={page} pages={pages} setPage={setPage} resume={`${triees.length} ${pluriel(triees.length, 'demande', 'demandes')}`} />
            </div>

            {/* DETAIL MODAL */}
            <AnimatePresence>
                {showDetail && (
                    <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
                        <motion.div
                            initial={{ opacity: 0 }}
                            animate={{ opacity: 1 }}
                            exit={{ opacity: 0 }}
                            onClick={() => setShowDetail(null)}
                            className="absolute inset-0 bg-panel-bg "
                        />
                        <motion.div
                            initial={{ opacity: 0, scale: 0.95, y: 20 }}
                            animate={{ opacity: 1, scale: 1, y: 0 }}
                            exit={{ opacity: 0, scale: 0.95, y: 20 }}
                            className="relative w-full max-w-5xl bg-panel-surface border border-panel-border shadow-2xl rounded-3xl overflow-hidden flex flex-col max-h-[95vh]"
                        >
                            <div className="p-6 border-b border-panel-border flex items-center justify-between   ">
                                <div className="flex items-center gap-4">
                                    <div className="w-12 h-12 rounded-2xl bg-panel-accent-soft flex items-center justify-center border border-panel-border-strong">
                                        <Globe className="text-panel-heading" />
                                    </div>
                                    <div>
                                        <div className="flex items-center gap-2">
                                            <h2 className="text-xl font-medium text-panel-heading">{showDetail.application_ref || 'Demande sans référence'}</h2>
                                            <span className={`px-2 py-0.5 rounded-full text-xs font-medium first-letter:uppercase border ${getStatusStyle(showDetail.status)}`}>
                                                {statutNationalite(showDetail.status).label}
                                            </span>
                                        </div>
                                        <p className="text-xs text-panel-muted">
                                            Soumis le {showDetail.submitted_at && !isNaN(new Date(showDetail.submitted_at).getTime())
                                                ? new Date(showDetail.submitted_at).toLocaleString('fr-FR')
                                                : '-'}
                                        </p>
                                    </div>
                                </div>
                                <div className="flex items-center gap-3">
                                    <Button
                                        onClick={() => sendRelance(showDetail.id, 'docs')}
                                        disabled={relanceState[`${showDetail.id}:docs`] === 'sending'}
                                        title="Écran léger : le client re-dépose uniquement les pièces manquantes (sans nouveau paiement)"
                                        className={`font-medium text-xs   px-4 rounded-xl h-9 ${relanceState[`${showDetail.id}:docs`] === 'sent' ? 'bg-panel-action text-panel-on-action' : 'bg-panel-action hover:bg-panel-action-hover text-panel-on-action'}`}
                                    >
                                        {relanceState[`${showDetail.id}:docs`] === 'sending'
                                            ? <><Loader2 size={14} className="mr-2 animate-spin" /> Envoi…</>
                                            : relanceState[`${showDetail.id}:docs`] === 'sent'
                                                ? <><Check size={14} className="mr-2" /> Relance envoyée</>
                                                : <><Mail size={14} className="mr-2" /> Relancer (documents)</>}
                                    </Button>
                                    <Button
                                        onClick={() => sendRelance(showDetail.id, 'full')}
                                        disabled={relanceState[`${showDetail.id}:full`] === 'sending'}
                                        title="Formulaire complet pré-rempli : si des informations aussi doivent être corrigées (sans nouveau paiement)"
                                        className={`font-medium text-xs   px-4 rounded-xl h-9 ${relanceState[`${showDetail.id}:full`] === 'sent' ? 'bg-panel-action text-panel-on-action' : 'bg-slate-600 hover:bg-panel-alt text-panel-on-action'}`}
                                    >
                                        {relanceState[`${showDetail.id}:full`] === 'sending'
                                            ? <><Loader2 size={14} className="mr-2 animate-spin" /> Envoi…</>
                                            : relanceState[`${showDetail.id}:full`] === 'sent'
                                                ? <><Check size={14} className="mr-2" /> Relance envoyée</>
                                                : <><Mail size={14} className="mr-2" /> Relancer (dossier complet)</>}
                                    </Button>
                                    <Button onClick={() => setSuiviApp(showDetail)} className="bg-panel-badge hover:bg-panel-hover text-panel-heading font-medium text-xs   px-4 rounded-xl h-9">
                                        <Path size={14} className="mr-2" /> Suivi client
                                    </Button>
                                    <Button onClick={() => setPreuve({ source: showDetail })} className="bg-panel-action hover:bg-panel-action-hover text-panel-on-action font-medium text-xs   px-4 rounded-xl h-9">
                                        <Certificate size={14} className="mr-2" /> Preuve
                                    </Button>
                                    <Button onClick={() => downloadZip(showDetail.id)} className="bg-panel-action hover:bg-panel-action-hover text-panel-on-action font-medium text-xs   px-4 rounded-xl h-9">
                                        <Download size={14} className="mr-2" /> ZIP
                                    </Button>
                                    <button onClick={() => setShowDetail(null)} className="p-2 hover:bg-panel-hover rounded-full transition-colors" title="Fermer">
                                        <X size={20} className="text-panel-muted" />
                                    </button>
                                </div>
                            </div>

                            <div className="flex-1 overflow-y-auto p-6 space-y-6 custom-scrollbar">
                                {/* Plateforme MyAfroOrigins : transmission, suivi, fiche de synthèse */}
                                <PanneauMyafro nature="nationalite" dossierId={showDetail.id} resume={myafro.parDossier[showDetail.id]} statutDossier={showDetail.status}
                                    onChange={() => { void myafro.rafraichir(); void fetchApps() }} />
                                {/* Identité */}
                                <div>
                                    <h3 className="text-xs font-medium text-panel-accent   mb-3">Identité du demandeur</h3>
                                    <div className="bg-panel-surface border border-panel-border rounded-xl p-5">
                                        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                                            {[['Nom complet', `${showDetail.prenom} ${showDetail.nom}`], ['Genre', showDetail.genre], ['Email', showDetail.email], ['Téléphone', showDetail.telephone], ['Date de naissance', showDetail.date_naissance], ['Pays de naissance', showDetail.pays_naissance], ['Ville de naissance', showDetail.ville_naissance], ['Nationalité', showDetail.nationalite], ['Pays de résidence', showDetail.pays_residence], ['Adresse', showDetail.adresse_residence], ['Profession', showDetail.profession], ['Depuis le Bénin', showDetail.demande_depuis_benin ? 'Oui' : 'Non']].map(([k, v], i) => v && (
                                                <div key={i}><p className="text-xs text-panel-muted uppercase font-medium mb-1">{k}</p><p className="text-xs text-panel-heading font-medium">{v}</p></div>
                                            ))}
                                        </div>
                                    </div>
                                </div>

                                {/* Document d'identité */}
                                <div>
                                    <h3 className="text-xs font-medium text-panel-muted   mb-3">Document d&apos;identité</h3>
                                    <div className="bg-panel-surface border border-panel-border rounded-xl p-5">
                                        <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
                                            {[['Type', showDetail.type_document_identite], ['Numéro', showDetail.numero_document], ['Expiration', showDetail.date_expiration_document], ['Pays délivrance', showDetail.pays_delivrance], ['Lieu délivrance', showDetail.lieu_delivrance], ['Autorité', showDetail.autorite_delivrance]].map(([k, v], i) => v && (
                                                <div key={i}><p className="text-xs text-panel-muted uppercase font-medium mb-1">{k}</p><p className="text-xs text-panel-heading font-medium font-mono">{v}</p></div>
                                            ))}
                                        </div>
                                    </div>
                                </div>

                                {/* Parents */}
                                <div>
                                    <h3 className="text-xs font-medium text-panel-muted   mb-3">Parents</h3>
                                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                        <div className="bg-panel-surface border border-panel-border rounded-xl p-4">
                                            <p className="text-xs text-panel-muted uppercase font-medium mb-2">Père</p>
                                            <div className="space-y-1 text-xs">
                                                <p className="text-panel-heading font-medium">{showDetail.pere_prenom} {showDetail.pere_nom}</p>
                                                {showDetail.pere_date_naissance && <p className="text-panel-muted">Né le {showDetail.pere_date_naissance}</p>}
                                            </div>
                                        </div>
                                        <div className="bg-panel-surface border border-panel-border rounded-xl p-4">
                                            <p className="text-xs text-panel-muted uppercase font-medium mb-2">Mère</p>
                                            <div className="space-y-1 text-xs">
                                                <p className="text-panel-heading font-medium">{showDetail.mere_prenom} {showDetail.mere_nom}</p>
                                                {showDetail.mere_date_naissance && <p className="text-panel-muted">Née le {showDetail.mere_date_naissance}</p>}
                                            </div>
                                        </div>
                                    </div>
                                </div>

                                {/* Afro-descendance & Ancêtres */}
                                <div>
                                    <h3 className="text-xs font-medium text-panel-muted   mb-3">Afro-descendance & ancêtres</h3>
                                    {showDetail.afro_descendant_description && (
                                        <div className="bg-panel-surface border border-panel-border rounded-xl p-5 mb-4">
                                            <p className="text-xs text-panel-accent uppercase font-medium mb-2">Histoire familiale</p>
                                            <p className="text-xs text-panel-muted leading-relaxed italic">{showDetail.afro_descendant_description}</p>
                                        </div>
                                    )}
                                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                        {showDetail.ancestor1_nom && (
                                            <div className="bg-panel-surface border border-panel-border rounded-xl p-4">
                                                <p className="text-xs text-panel-muted uppercase font-medium mb-2">Ancêtre 1</p>
                                                <div className="grid grid-cols-2 gap-2 text-xs">
                                                    {[['Nom', `${showDetail.ancestor1_prenom} ${showDetail.ancestor1_nom}`], ['Lien', showDetail.ancestor1_lien_parente], ['Nationalité', showDetail.ancestor1_nationalite], ['Résidence', showDetail.ancestor1_pays_residence], ['Vivant', showDetail.ancestor1_vivant === true ? 'Oui' : showDetail.ancestor1_vivant === false ? 'Non' : null]].map(([k, v], i) => v && (
                                                        <div key={i}><span className="text-panel-faint text-xs">{k}</span><p className="text-panel-heading font-medium">{v}</p></div>
                                                    ))}
                                                </div>
                                            </div>
                                        )}
                                        {showDetail.ancestor2_nom && (
                                            <div className="bg-panel-surface border border-panel-border rounded-xl p-4">
                                                <p className="text-xs text-panel-muted uppercase font-medium mb-2">Ancêtre 2</p>
                                                <div className="grid grid-cols-2 gap-2 text-xs">
                                                    {[['Nom', `${showDetail.ancestor2_prenom} ${showDetail.ancestor2_nom}`], ['Lien', showDetail.ancestor2_lien_parente], ['Nationalité', showDetail.ancestor2_nationalite]].map(([k, v], i) => v && (
                                                        <div key={i}><span className="text-panel-faint text-xs">{k}</span><p className="text-panel-heading font-medium">{v}</p></div>
                                                    ))}
                                                </div>
                                            </div>
                                        )}
                                    </div>
                                </div>

                                {/* Paiement */}
                                <div>
                                    <h3 className="text-xs font-medium text-panel-accent   mb-3">Paiement</h3>
                                    <div className="bg-panel-surface border border-panel-border rounded-xl p-5">
                                        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                                            {[['Montant', showDetail.payment_status === 'gratuit' ? 'Gratuit' : `${showDetail.amount || 0} ${showDetail.currency || 'USD'}`], ['Statut', showDetail.payment_status], ['Passerelle', showDetail.payment_method], ['Réf. TX', showDetail.payment_ref]].map(([k, v], i) => v && (
                                                <div key={i}><p className="text-xs text-panel-muted uppercase font-medium mb-1">{k}</p><p className="text-xs text-panel-heading font-medium">{v}</p></div>
                                            ))}
                                        </div>
                                    </div>
                                </div>

                                {/* Documents */}
                                {showDetail.documents_uploaded && showDetail.documents_uploaded.length > 0 && (
                                    <div>
                                        <h3 className="text-xs font-medium text-panel-muted   mb-3">Pièces jointes ({showDetail.documents_uploaded.length})</h3>
                                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                            {showDetail.documents_uploaded.map((doc, idx) => {
                                                const label = typeof doc === 'string' ? doc.split(': ')[0] : `Doc #${idx + 1}`
                                                return (
                                                    <div key={idx} className="flex items-center justify-between p-3 rounded-xl bg-panel-surface border border-panel-border">
                                                        <div className="flex flex-col">
                                                            <span className="text-xs font-medium text-panel-heading  ">{label}</span>
                                                            <span className="text-xs text-panel-faint font-mono mt-0.5">{typeof doc === 'string' ? doc : JSON.stringify(doc)}</span>
                                                        </div>
                                                        <FileDown size={14} className="text-panel-muted" />
                                                    </div>
                                                )
                                            })}
                                        </div>
                                    </div>
                                )}

                                {/* Bottom Management Bar */}
                                <div className="p-6 bg-panel-bg border border-panel-border rounded-xl flex flex-col sm:flex-row items-center justify-between gap-6">
                                    <div className="space-y-1 text-center sm:text-left">
                                        <p className="text-xs font-medium text-panel-muted uppercase">Gestionnaire de workflow</p>
                                        <p className="text-xs text-panel-muted italic">Mettez à jour le statut pour notifier le client</p>
                                    </div>
                                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 w-full sm:w-auto">
                                        {STATUTS_DOSSIER.map(x => x.v).map(s => (
                                            <button
                                                key={s}
                                                disabled={isUpdating}
                                                onClick={() => updateStatus(showDetail.id, s)}
                                                className={`px-4 py-2.5 rounded-xl text-xs font-medium   border transition-colors ${showDetail.status === s ? getStatusStyle(s) + ' ' : 'bg-transparent border-panel-border text-panel-muted hover:border-panel-border-strong'}`}
                                            >
                                                {isUpdating && showDetail.status === s ? <Loader2 size={12} className="animate-spin mx-auto" /> : (STATUTS_DOSSIER.find(x => x.v === s)?.l || s)}
                                            </button>
                                        ))}
                                    </div>
                                </div>
                            </div>
                        </motion.div>
                    </div>
                )}
            </AnimatePresence>

            <style jsx global>{`
                .custom-scrollbar::-webkit-scrollbar { width: 4px; }
                .custom-scrollbar::-webkit-scrollbar-track { background: transparent; }
                .custom-scrollbar::-webkit-scrollbar-thumb { background: rgba(255, 255, 255, 0.1); border-radius: 10px; }
            `}</style>
            {preuve && <PreuveAfroEditeur source={preuve.source} onClose={() => setPreuve(null)} />}
            {suiviApp && <SuiviClientPanneau id={suiviApp.id} titre={`${suiviApp.prenom} ${suiviApp.nom}`} onClose={() => setSuiviApp(null)}
                onEnregistre={status => {
                    setApps(prev => prev.map(a => a.id === suiviApp.id ? { ...a, status } : a))
                    if (showDetail?.id === suiviApp.id) setShowDetail(prev => prev ? { ...prev, status } : prev)
                }} />}
        </div>
    )
}
