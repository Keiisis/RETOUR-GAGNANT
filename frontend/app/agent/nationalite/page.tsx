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
        return <div className="flex justify-center py-24"><div className="w-8 h-8 border-2 border-[#008751]/25 border-t-[#008751] rounded-full animate-spin" /></div>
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
                alert(data.error || 'Échec de l\'envoi de la relance.')
            }
        } catch {
            setRelanceState(prev => ({ ...prev, [stateKey]: 'error' }))
            alert('Erreur réseau lors de l\'envoi de la relance.')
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
            alert(`Changement de statut non enregistré : ${error.message}`)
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

    return (
        <div className="space-y-6">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div>
                    <h1 className="text-2xl font-black text-white tracking-tight flex items-center gap-3">
                        <Globe className="text-emerald-400" />
                        Demandes de Nationalité
                    </h1>
                    <p className="text-gray-500 text-xs mt-1">Gérez et examinez les demandes de reconnaissance de nationalité.</p>
                    {erreur && <p className="text-red-400 text-sm font-semibold mt-1">{erreur}</p>}
                </div>
                <button
                    onClick={() => setPreuve({ source: null })}
                    className="self-start md:self-auto text-xs font-bold text-[#0F2350] bg-[#E2AE22] hover:bg-[#d29f17] px-4 py-2 rounded-xl flex items-center gap-2 whitespace-nowrap"
                >
                    <Certificate size={14} /> Preuve d&apos;afro-descendance
                </button>
            </div>

            {/* Filters Bar */}
            <div className="flex flex-col md:flex-row gap-4">
                <div className="relative flex-1">
                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-500" size={16} />
                    <input aria-label="Rechercher par nom, réf..."
                        type="text"
                        placeholder="Rechercher par nom, réf..."
                        title="Rechercher"
                        value={search}
                        onChange={e => setSearch(e.target.value)}
                        className="w-full bg-white/5 border border-white/10 rounded-xl py-2 pl-10 pr-4 text-sm text-white focus:outline-none focus:border-emerald-500/50 transition-all"
                    />
                </div>
                <div className="flex items-center gap-2">
                    <Filter size={16} className="text-gray-500" />
                    <select
                        value={filterStatus}
                        onChange={e => setFilterStatus(e.target.value)}
                        title="Filtrer par statut"
                        className="bg-white/5 border border-white/10 rounded-xl py-2 px-4 text-sm text-white focus:outline-none focus:border-emerald-500/50"
                    >
                        <option value="all">Tous les statuts</option>
                        {STATUTS_DOSSIER.map(x => <option key={x.v} value={x.v}>{x.l}</option>)}
                    </select>
                </div>
                <Button onClick={fetchApps} variant="outline" className="bg-transparent border-white/10 text-gray-400">
                    <Clock size={16} className="mr-2" /> Actualiser
                </Button>
            </div>
            <FiltreMyafroChips valeur={filtreMyafro} onChange={setFiltreMyafro}
                aTransmettre={apps.filter(aTransmettreMyafro).length} transmis={apps.filter(a => !!myafro.parDossier[a.id]).length} />

            {/* Table */}
            <div className="bg-white/[0.03] border border-white/5 rounded-2xl overflow-hidden">
                <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                        <thead>
                            <tr className="border-b border-white/5 bg-white/[0.02]">
                                <th className="p-4 text-[10px] font-black uppercase tracking-widest text-gray-500">Réf / Date</th>
                                <th className="p-4 text-[10px] font-black uppercase tracking-widest text-gray-500">Demandeur</th>
                                <th className="p-4 text-[10px] font-black uppercase tracking-widest text-gray-500">Paiement</th>
                                <th className="p-4 text-[10px] font-black uppercase tracking-widest text-gray-500">Statut</th>
                                <th className="p-4 text-[10px] font-black uppercase tracking-widest text-gray-500 text-right">Actions</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-white/5 text-sm">
                            {loading ? (
                                Array.from({ length: 5 }).map((_, i) => (
                                    <tr key={i} className="animate-pulse">
                                        <td colSpan={5} className="p-4"><div className="h-12 bg-white/5 rounded-lg" /></td>
                                    </tr>
                                ))
                            ) : filtered.length === 0 ? (
                                <tr>
                                    <td colSpan={5} className="p-12 text-center text-gray-500 italic">Aucune demande trouvée</td>
                                </tr>
                            ) : filtered.map(app => (
                                <tr key={app.id} className="hover:bg-white/[0.02] transition-colors group">
                                    <td className="p-4">
                                        <p className="font-mono text-emerald-400 font-bold">{app.application_ref}</p>
                                        <p className="text-[10px] text-gray-500">
                                            {app.submitted_at && !isNaN(new Date(app.submitted_at).getTime())
                                                ? new Date(app.submitted_at).toLocaleDateString('fr-FR')
                                                : '-'}
                                        </p>
                                    </td>
                                    <td className="p-4">
                                        <div className="flex items-center gap-3">
                                            <div className="w-8 h-8 rounded-lg bg-emerald-500/10 flex items-center justify-center text-emerald-400 font-black text-xs">
                                                {app.nom[0]}{app.prenom[0]}
                                            </div>
                                            <div>
                                                <p className="font-bold text-white">{app.prenom} {app.nom}</p>
                                                <p className="text-[10px] text-gray-500">{app.email}</p>
                                            </div>
                                        </div>
                                    </td>
                                    <td className="p-4">
                                        <div className="flex items-center gap-1.5">
                                            <span className={`w-2 h-2 rounded-full ${nationalitePayee(app.payment_status) ? 'bg-emerald-500 shadow-[0_0_8px_rgba(16,185,129,0.5)]' : 'bg-red-500 opacity-50'}`} />
                                            <span className="text-xs font-bold uppercase tracking-widest text-white/80">{app.payment_status === 'gratuit' ? 'Gratuit' : `${app.amount} ${app.currency}`}</span>
                                        </div>
                                    </td>
                                    <td className="p-4">
                                        <div className="flex flex-col items-start gap-1">
                                            <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase border ${getStatusStyle(app.status)}`}>
                                                {statutNationalite(app.status).label}
                                            </span>
                                            <BadgeMyafro e={myafro.parDossier[app.id]} />
                                            {myafro.charge && aTransmettreMyafro(app) && <span className="text-[10px] font-black px-2.5 py-0.5 rounded-full border border-cyan-500/40 text-cyan-400">À transmettre sur MyAfroOrigins</span>}
                                        </div>
                                    </td>
                                    <td className="p-4 text-right">
                                        <div className="flex items-center justify-end gap-2">
                                            <button
                                                onClick={() => setShowDetail(app)}
                                                className="p-2 rounded-lg bg-white/5 hover:bg-white/10 text-white transition-all"
                                                title="Voir Détails"
                                            >
                                                <Eye size={16} />
                                            </button>
                                            <button
                                                onClick={() => setPreuve({ source: app })}
                                                className="p-2 rounded-lg bg-[#E2AE22]/10 hover:bg-[#E2AE22]/20 text-[#E2AE22] transition-all"
                                                title="Preuve d'afro-descendance"
                                            >
                                                <Certificate size={16} />
                                            </button>
                                            <button
                                                onClick={() => setSuiviApp(app)}
                                                className="p-2 rounded-lg bg-[#C99400]/10 hover:bg-[#C99400]/20 text-[#E2AE22] transition-all"
                                                title="Suivi client (étapes visibles par le client)"
                                            >
                                                <Path size={16} />
                                            </button>
                                            <button
                                                onClick={() => downloadZip(app.id)}
                                                className="p-2 rounded-lg bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-400 transition-all"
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
                            className="absolute inset-0 bg-black/80 backdrop-blur-sm"
                        />
                        <motion.div
                            initial={{ opacity: 0, scale: 0.95, y: 20 }}
                            animate={{ opacity: 1, scale: 1, y: 0 }}
                            exit={{ opacity: 0, scale: 0.95, y: 20 }}
                            className="relative w-full max-w-5xl bg-[#0d151c] border border-white/10 shadow-2xl rounded-3xl overflow-hidden flex flex-col max-h-[95vh]"
                        >
                            <div className="p-6 border-b border-white/5 flex items-center justify-between bg-gradient-to-r from-emerald-500/5 to-transparent">
                                <div className="flex items-center gap-4">
                                    <div className="w-12 h-12 rounded-2xl bg-emerald-500/10 flex items-center justify-center border border-emerald-500/20">
                                        <Globe className="text-emerald-400" />
                                    </div>
                                    <div>
                                        <div className="flex items-center gap-2">
                                            <h2 className="text-xl font-black text-white">{showDetail.application_ref || 'Demande sans référence'}</h2>
                                            <span className={`px-2 py-0.5 rounded-full text-[9px] font-black uppercase border ${getStatusStyle(showDetail.status)}`}>
                                                {statutNationalite(showDetail.status).label}
                                            </span>
                                        </div>
                                        <p className="text-xs text-gray-500">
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
                                        className={`font-bold text-[10px] uppercase tracking-widest px-4 rounded-xl h-9 ${relanceState[`${showDetail.id}:docs`] === 'sent' ? 'bg-emerald-600 text-white' : 'bg-amber-500 hover:bg-amber-600 text-white'}`}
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
                                        className={`font-bold text-[10px] uppercase tracking-widest px-4 rounded-xl h-9 ${relanceState[`${showDetail.id}:full`] === 'sent' ? 'bg-emerald-600 text-white' : 'bg-slate-600 hover:bg-slate-700 text-white'}`}
                                    >
                                        {relanceState[`${showDetail.id}:full`] === 'sending'
                                            ? <><Loader2 size={14} className="mr-2 animate-spin" /> Envoi…</>
                                            : relanceState[`${showDetail.id}:full`] === 'sent'
                                                ? <><Check size={14} className="mr-2" /> Relance envoyée</>
                                                : <><Mail size={14} className="mr-2" /> Relancer (dossier complet)</>}
                                    </Button>
                                    <Button onClick={() => setSuiviApp(showDetail)} className="bg-[#C99400] hover:bg-[#A97C00] text-white font-bold text-[10px] uppercase tracking-widest px-4 rounded-xl h-9">
                                        <Path size={14} className="mr-2" /> Suivi client
                                    </Button>
                                    <Button onClick={() => setPreuve({ source: showDetail })} className="bg-[#E2AE22] hover:bg-[#d29f17] text-[#0F2350] font-bold text-[10px] uppercase tracking-widest px-4 rounded-xl h-9">
                                        <Certificate size={14} className="mr-2" /> Preuve
                                    </Button>
                                    <Button onClick={() => downloadZip(showDetail.id)} className="bg-emerald-500 hover:bg-emerald-600 text-white font-bold text-[10px] uppercase tracking-widest px-4 rounded-xl h-9">
                                        <Download size={14} className="mr-2" /> ZIP
                                    </Button>
                                    <button onClick={() => setShowDetail(null)} className="p-2 hover:bg-white/5 rounded-full transition-colors" title="Fermer">
                                        <X size={20} className="text-gray-500" />
                                    </button>
                                </div>
                            </div>

                            <div className="flex-1 overflow-y-auto p-6 space-y-6 custom-scrollbar">
                                {/* Plateforme MyAfroOrigins : transmission, suivi, fiche de synthèse */}
                                <PanneauMyafro nature="nationalite" dossierId={showDetail.id} resume={myafro.parDossier[showDetail.id]} statutDossier={showDetail.status}
                                    onChange={() => { void myafro.rafraichir(); void fetchApps() }} />
                                {/* Identité */}
                                <div>
                                    <h3 className="text-[10px] font-black text-emerald-400 uppercase tracking-[0.3em] mb-3">Identité du demandeur</h3>
                                    <div className="bg-white/[0.02] border border-white/5 rounded-2xl p-5">
                                        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                                            {[['Nom complet', `${showDetail.prenom} ${showDetail.nom}`], ['Genre', showDetail.genre], ['Email', showDetail.email], ['Téléphone', showDetail.telephone], ['Date de naissance', showDetail.date_naissance], ['Pays de naissance', showDetail.pays_naissance], ['Ville de naissance', showDetail.ville_naissance], ['Nationalité', showDetail.nationalite], ['Pays de résidence', showDetail.pays_residence], ['Adresse', showDetail.adresse_residence], ['Profession', showDetail.profession], ['Depuis le Bénin', showDetail.demande_depuis_benin ? 'Oui' : 'Non']].map(([k, v], i) => v && (
                                                <div key={i}><p className="text-[9px] text-gray-500 uppercase font-black mb-1">{k}</p><p className="text-xs text-white font-bold">{v}</p></div>
                                            ))}
                                        </div>
                                    </div>
                                </div>

                                {/* Document d'identité */}
                                <div>
                                    <h3 className="text-[10px] font-black text-blue-400 uppercase tracking-[0.3em] mb-3">Document d&apos;identité</h3>
                                    <div className="bg-white/[0.02] border border-white/5 rounded-2xl p-5">
                                        <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
                                            {[['Type', showDetail.type_document_identite], ['Numéro', showDetail.numero_document], ['Expiration', showDetail.date_expiration_document], ['Pays délivrance', showDetail.pays_delivrance], ['Lieu délivrance', showDetail.lieu_delivrance], ['Autorité', showDetail.autorite_delivrance]].map(([k, v], i) => v && (
                                                <div key={i}><p className="text-[9px] text-gray-500 uppercase font-black mb-1">{k}</p><p className="text-xs text-white font-bold font-mono">{v}</p></div>
                                            ))}
                                        </div>
                                    </div>
                                </div>

                                {/* Parents */}
                                <div>
                                    <h3 className="text-[10px] font-black text-purple-400 uppercase tracking-[0.3em] mb-3">Parents</h3>
                                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                        <div className="bg-white/[0.02] border border-white/5 rounded-2xl p-4">
                                            <p className="text-[9px] text-purple-400 uppercase font-black mb-2">Père</p>
                                            <div className="space-y-1 text-xs">
                                                <p className="text-white font-bold">{showDetail.pere_prenom} {showDetail.pere_nom}</p>
                                                {showDetail.pere_date_naissance && <p className="text-gray-500">Né le {showDetail.pere_date_naissance}</p>}
                                            </div>
                                        </div>
                                        <div className="bg-white/[0.02] border border-white/5 rounded-2xl p-4">
                                            <p className="text-[9px] text-purple-400 uppercase font-black mb-2">Mère</p>
                                            <div className="space-y-1 text-xs">
                                                <p className="text-white font-bold">{showDetail.mere_prenom} {showDetail.mere_nom}</p>
                                                {showDetail.mere_date_naissance && <p className="text-gray-500">Née le {showDetail.mere_date_naissance}</p>}
                                            </div>
                                        </div>
                                    </div>
                                </div>

                                {/* Afro-descendance & Ancêtres */}
                                <div>
                                    <h3 className="text-[10px] font-black text-amber-400 uppercase tracking-[0.3em] mb-3">Afro-descendance & Ancêtres</h3>
                                    {showDetail.afro_descendant_description && (
                                        <div className="bg-white/[0.02] border border-white/5 rounded-2xl p-5 mb-4">
                                            <p className="text-[9px] text-emerald-500/70 uppercase font-black mb-2">Histoire familiale</p>
                                            <p className="text-xs text-gray-400 leading-relaxed italic">{showDetail.afro_descendant_description}</p>
                                        </div>
                                    )}
                                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                        {showDetail.ancestor1_nom && (
                                            <div className="bg-white/[0.02] border border-white/5 rounded-2xl p-4">
                                                <p className="text-[9px] text-amber-400 uppercase font-black mb-2">Ancêtre 1</p>
                                                <div className="grid grid-cols-2 gap-2 text-xs">
                                                    {[['Nom', `${showDetail.ancestor1_prenom} ${showDetail.ancestor1_nom}`], ['Lien', showDetail.ancestor1_lien_parente], ['Nationalité', showDetail.ancestor1_nationalite], ['Résidence', showDetail.ancestor1_pays_residence], ['Vivant', showDetail.ancestor1_vivant === true ? 'Oui' : showDetail.ancestor1_vivant === false ? 'Non' : null]].map(([k, v], i) => v && (
                                                        <div key={i}><span className="text-gray-600 text-[10px]">{k}</span><p className="text-white font-bold">{v}</p></div>
                                                    ))}
                                                </div>
                                            </div>
                                        )}
                                        {showDetail.ancestor2_nom && (
                                            <div className="bg-white/[0.02] border border-white/5 rounded-2xl p-4">
                                                <p className="text-[9px] text-amber-400 uppercase font-black mb-2">Ancêtre 2</p>
                                                <div className="grid grid-cols-2 gap-2 text-xs">
                                                    {[['Nom', `${showDetail.ancestor2_prenom} ${showDetail.ancestor2_nom}`], ['Lien', showDetail.ancestor2_lien_parente], ['Nationalité', showDetail.ancestor2_nationalite]].map(([k, v], i) => v && (
                                                        <div key={i}><span className="text-gray-600 text-[10px]">{k}</span><p className="text-white font-bold">{v}</p></div>
                                                    ))}
                                                </div>
                                            </div>
                                        )}
                                    </div>
                                </div>

                                {/* Paiement */}
                                <div>
                                    <h3 className="text-[10px] font-black text-[#FCD116] uppercase tracking-[0.3em] mb-3">Paiement</h3>
                                    <div className="bg-white/[0.02] border border-white/5 rounded-2xl p-5">
                                        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                                            {[['Montant', showDetail.payment_status === 'gratuit' ? 'Gratuit' : `${showDetail.amount || 0} ${showDetail.currency || 'USD'}`], ['Statut', showDetail.payment_status], ['Passerelle', showDetail.payment_method], ['Réf. TX', showDetail.payment_ref]].map(([k, v], i) => v && (
                                                <div key={i}><p className="text-[9px] text-gray-500 uppercase font-black mb-1">{k}</p><p className="text-xs text-white font-bold">{v}</p></div>
                                            ))}
                                        </div>
                                    </div>
                                </div>

                                {/* Documents */}
                                {showDetail.documents_uploaded && showDetail.documents_uploaded.length > 0 && (
                                    <div>
                                        <h3 className="text-[10px] font-black text-cyan-400 uppercase tracking-[0.3em] mb-3">Pièces jointes ({showDetail.documents_uploaded.length})</h3>
                                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                            {showDetail.documents_uploaded.map((doc, idx) => {
                                                const label = typeof doc === 'string' ? doc.split(': ')[0] : `Doc #${idx + 1}`
                                                return (
                                                    <div key={idx} className="flex items-center justify-between p-3 rounded-xl bg-white/5 border border-white/10">
                                                        <div className="flex flex-col">
                                                            <span className="text-[10px] font-black text-white/90 uppercase tracking-widest">{label}</span>
                                                            <span className="text-[8px] text-gray-600 font-mono mt-0.5">{typeof doc === 'string' ? doc : JSON.stringify(doc)}</span>
                                                        </div>
                                                        <FileDown size={14} className="text-gray-500" />
                                                    </div>
                                                )
                                            })}
                                        </div>
                                    </div>
                                )}

                                {/* Bottom Management Bar */}
                                <div className="p-6 bg-black/20 border border-white/5 rounded-3xl flex flex-col sm:flex-row items-center justify-between gap-6">
                                    <div className="space-y-1 text-center sm:text-left">
                                        <p className="text-[10px] font-black text-gray-500 uppercase">Gestionnaire de Workflow</p>
                                        <p className="text-xs text-gray-400 italic">Mettez à jour le statut pour notifier le client</p>
                                    </div>
                                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 w-full sm:w-auto">
                                        {STATUTS_DOSSIER.map(x => x.v).map(s => (
                                            <button
                                                key={s}
                                                disabled={isUpdating}
                                                onClick={() => updateStatus(showDetail.id, s)}
                                                className={`px-4 py-2.5 rounded-xl text-[9px] font-black uppercase tracking-widest border transition-all ${showDetail.status === s ? getStatusStyle(s) + ' shadow-[0_0_15px_rgba(255,255,255,0.05)]' : 'bg-transparent border-white/5 text-gray-500 hover:border-white/20'}`}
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
