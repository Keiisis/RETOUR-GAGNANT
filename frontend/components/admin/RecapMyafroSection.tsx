'use client'

/**
 * Récaps de dossier MyAfroOrigins déposés depuis le site.
 *
 * Avant, reprendre un dossier bloqué supposait qu'un agent envoie un lien : la
 * démarche partait toujours de l'agence. Le service en ligne inverse le sens, et
 * les demandes arrivent ici, déjà réglées, avec le récit du client et la fiche
 * d'analyse produite automatiquement.
 *
 * L'analyste garde la main : la fiche est modifiable avant d'être remise.
 */
import { useCallback, useEffect, useState } from 'react'
import { motion } from 'framer-motion'
import {
    FileMagnifyingGlass, Clock, CheckCircle, Archive, User, Envelope,
    Phone, CircleNotch, WarningCircle, FloppyDisk, Trash, X, Paperclip, DeviceMobile, Globe,
    Plus, Sparkle,
} from '@phosphor-icons/react'
import RecapMyafroAjout from './RecapMyafroAjout'
import RattacherFacture from './RattacherFacture'
import { BadgeMyafro, FichesLibresMyafro, PanneauMyafro, useEnregistrementsMyafro } from './EnregistrementMyafro'
import { annoncer, confirmer } from '@/components/panel/Retours'
import { nombreFr } from '@/lib/utils'

interface Recap {
    id: string
    reference: string
    nom: string
    prenom: string
    email: string
    telephone: string
    pays_residence: string | null
    myafro_reference: string | null
    depuis_quand: string | null
    situation: string
    attentes: string | null
    montant: number
    devise: string
    paiement_ref: string | null
    paiement_moyen: string | null
    paiement_statut?: string | null
    statut: string
    recap_ia: string | null
    notes_agent: string | null
    facture_id: string | null
    consentement_le: string | null
    purge_apres: string | null
    created_at: string
}

/* Gratuit depuis novembre 2026 (agence agréée). Une base pas encore migrée
   enregistre 'paye' avec paiement_moyen 'gratuit' : les deux marques valent. */
const estGratuit = (d: Recap) => d.paiement_statut === 'gratuit' || d.paiement_moyen === 'gratuit'

const STATUTS: Record<string, { label: string; classe: string; Icone: typeof Clock }> = {
    nouveau: { label: 'Nouveau', classe: 'text-panel-muted bg-panel-badge border-panel-border-strong', Icone: Clock },
    en_analyse: { label: 'En analyse', classe: 'text-panel-muted bg-panel-badge border-panel-border', Icone: FileMagnifyingGlass },
    recap_livre: { label: 'Récap livré', classe: 'text-panel-accent bg-panel-accent-soft border-panel-border-strong', Icone: CheckCircle },
    clos: { label: 'Clos', classe: 'text-panel-muted bg-panel-badge border-panel-border', Icone: Archive },
}

interface Piece {
    id: string
    file_name: string
    file_type: string | null
    file_size: number | null
    status: string
    source: string | null
    /** Intitulé choisi à l'envoi (« Extrait de naissance du père »). */
    titre?: string | null
    created_at: string
}

const poids = (o: number | null) => {
    const n = Number(o) || 0
    return n > 1048576 ? `${nombreFr(n / 1048576, 1)}\u202fMo` : `${Math.round(n / 1024)} Ko`
}

const dateFr = (iso: string | null) => {
    if (!iso) return '—'
    try { return new Date(iso).toLocaleString('fr-FR', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) }
    catch { return '—' }
}

export default function RecapMyafroSection() {
    const myafro = useEnregistrementsMyafro('recap')
    const [demandes, setDemandes] = useState<Recap[]>([])
    const [chargement, setChargement] = useState(true)
    const [erreur, setErreur] = useState('')
    const [migration, setMigration] = useState(false)
    const [ouverte, setOuverte] = useState<Recap | null>(null)
    const [brouillon, setBrouillon] = useState('')
    const [notes, setNotes] = useState('')
    const [enregistre, setEnregistre] = useState(false)
    // Les pièces déposées par le client pour CETTE demande — depuis le site ou
    // depuis l'application. Elles vivent dans la fiche, pas dans une liste à part.
    const [pieces, setPieces] = useState<Piece[]>([])
    const [piecesChargees, setPiecesChargees] = useState(false)
    // Saisie manuelle d'un client recu hors du site.
    const [ajoutOuvert, setAjoutOuvert] = useState(false)
    // Generation de la fiche d'analyse a la demande.
    const [generation, setGeneration] = useState(false)
    const [erreurGen, setErreurGen] = useState('')
    // Rattachement d'une facture emise : la preuve de l'encaissement.
    const [rattachement, setRattachement] = useState<Recap | null>(null)

    /* Detache la facture : le dossier redevient « non prouve », donc hors
       recettes. On ne supprime rien d'autre — se tromper de piece doit pouvoir
       se corriger sans perdre le dossier. */
    const detacherFacture = async (id: string) => {
        const res = await fetch(`/api/admin/rattacher-facture?nature=recap&id=${encodeURIComponent(id)}`, { method: 'DELETE' })
        if (!res.ok) return
        setDemandes(l => l.map(d => (d.id === id ? { ...d, facture_id: null } : d)))
        setOuverte(o => (o && o.id === id ? { ...o, facture_id: null } : o))
    }

    const charger = useCallback(async () => {
        setChargement(true); setErreur(''); setMigration(false)
        try {
            const res = await fetch('/api/admin/myafro-recap')
            const json = await res.json().catch(() => ({}))
            if (!res.ok) {
                setMigration(!!json.migration_requise)
                throw new Error(json.error || 'Chargement impossible.')
            }
            setDemandes(Array.isArray(json.demandes) ? json.demandes : [])
        } catch (e) {
            setErreur(e instanceof Error ? e.message : 'Chargement impossible.')
        } finally { setChargement(false) }
    }, [])

    useEffect(() => { charger() }, [charger])

    /* (Re)génère la fiche d'analyse depuis la situation décrite.
       Le texte revient dans le BROUILLON, donc modifiable : la machine
       propose, l'analyste dispose. Un échec ne vide rien — la fiche déjà
       en place, ou rédigée à la main, reste intacte. */
    const genererFiche = async (id: string) => {
        setGeneration(true); setErreurGen('')
        try {
            const res = await fetch('/api/admin/myafro-recap', {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ id }),
            })
            const json = await res.json().catch(() => ({}))
            if (!res.ok) throw new Error(json.error || 'Génération impossible.')
            setBrouillon(String(json.recap_ia || ''))
            setDemandes(l => l.map(d => (d.id === id
                ? { ...d, recap_ia: String(json.recap_ia || ''), statut: 'en_analyse' }
                : d)))
        } catch (e) {
            setErreurGen(e instanceof Error ? e.message : 'Génération impossible.')
        } finally { setGeneration(false) }
    }

    const ouvrir = async (d: Recap) => {
        setOuverte(d)
        setBrouillon(d.recap_ia || ''); setErreurGen('')
        setNotes(d.notes_agent || '')
        setPieces([]); setPiecesChargees(false)
        try {
            const res = await fetch(`/api/admin/myafro-recap/pieces?id=${encodeURIComponent(d.id)}`)
            const json = await res.json().catch(() => ({}))
            if (res.ok && Array.isArray(json.pieces)) setPieces(json.pieces)
        } catch { /* la fiche reste lisible sans ses pièces */ }
        finally { setPiecesChargees(true) }
    }

    /* Le coffre est privé : on demande une adresse signée, valable quelques
       minutes, plutôt que d'exposer un lien permanent sur des pièces d'identité. */
    const ouvrirPiece = async (pieceId: string) => {
        try {
            const res = await fetch(`/api/admin/myafro-recap/pieces?piece=${encodeURIComponent(pieceId)}`)
            const json = await res.json().catch(() => ({}))
            if (!res.ok || !json.url) { annoncer(json.error || 'Ouverture impossible.'); return }
            window.open(json.url, '_blank', 'noopener,noreferrer')
        } catch { annoncer('Ouverture impossible.') }
    }

    const majStatut = async (id: string, statut: string) => {
        const res = await fetch('/api/admin/myafro-recap', {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ id, statut }),
        }).catch(() => null)
        // Statut affiché seulement s'il a été enregistré.
        if (!res?.ok) { annoncer((await res?.json().catch(() => ({})))?.error || 'Changement de statut impossible.'); return }
        setDemandes(l => l.map(d => (d.id === id ? { ...d, statut } : d)))
        setOuverte(o => (o && o.id === id ? { ...o, statut } : o))
    }

    const enregistrer = async () => {
        if (!ouverte) return
        setEnregistre(false)
        const res = await fetch('/api/admin/myafro-recap', {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ id: ouverte.id, recap_ia: brouillon, notes_agent: notes }),
        }).catch(() => null)
        // Pas de « Enregistré » si le serveur a refusé : le brouillon reste à l'écran.
        if (!res?.ok) { annoncer((await res?.json().catch(() => ({})))?.error || 'Enregistrement impossible.'); return }
        setDemandes(l => l.map(d => (d.id === ouverte.id ? { ...d, recap_ia: brouillon, notes_agent: notes } : d)))
        setEnregistre(true)
        setTimeout(() => setEnregistre(false), 2500)
    }

    const effacer = async (d: Recap) => {
        // Droit à l'effacement : irréversible, donc confirmé explicitement.
        if (!await confirmer(`Effacer définitivement la demande ${d.reference} et toutes les données de ${d.prenom} ${d.nom} ?`)) return
        const res = await fetch(`/api/admin/myafro-recap?id=${encodeURIComponent(d.id)}`, { method: 'DELETE' })
        if (res.ok) {
            setDemandes(l => l.filter(x => x.id !== d.id))
            setOuverte(null)
        }
    }

    return (
        <section className="mb-12">
            <RattacherFacture
                ouvert={!!rattachement}
                nature="recap"
                dossierId={rattachement?.id || ''}
                email={rattachement?.email}
                onFermer={() => setRattachement(null)}
                onRattache={(f) => {
                    const id = rattachement?.id
                    if (!id) return
                    setDemandes(l => l.map(d => (d.id === id ? { ...d, facture_id: f.id } : d)))
                    setOuverte(o => (o && o.id === id ? { ...o, facture_id: f.id } : o))
                }}
            />
            <RecapMyafroAjout
                ouvert={ajoutOuvert}
                onFermer={() => setAjoutOuvert(false)}
                onCree={(d) => setDemandes(l => [d as unknown as Recap, ...l])}
            />
            <div className="mb-6 flex items-end justify-between gap-4 flex-wrap">
                <div>
                    <span className="text-xs font-medium text-panel-accent  ">Service en ligne</span>
                    <h2 className="text-2xl font-medium text-panel-heading flex items-center gap-2">
                        <FileMagnifyingGlass size={22} className="text-panel-accent" />
                        Récaps de dossier <span className="text-panel-muted font-medium text-lg">({demandes.length})</span>
                    </h2>
                    <p className="text-xs text-panel-muted mt-1">
                        Demandes déposées et réglées directement depuis la page du service — aucun lien à envoyer.
                    </p>
                </div>
                <div className="flex items-center gap-3">
                    <button onClick={charger} className="text-xs font-medium text-panel-accent hover:text-panel-accent">Actualiser</button>
                    {/* La file ne se remplissait QUE par le formulaire public : un
                        client recu au telephone ou en agence n'existait nulle part. */}
                    <button
                        onClick={() => setAjoutOuvert(true)}
                        className="flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-panel-action text-panel-on-action text-xs font-medium hover:bg-panel-action-hover"
                    >
                        <Plus size={13} weight="bold" /> Ajouter un client
                    </button>
                </div>
            </div>

            {/* Fiches de suivi des clients déposés sur MyAfroOrigins sans demande chez nous */}
            <div className="mb-6"><FichesLibresMyafro /></div>

            {migration && (
                <div className="mb-4 flex items-start gap-3 bg-panel-surface border border-panel-border-strong rounded-xl p-4">
                    <WarningCircle size={18} className="text-panel-muted shrink-0 mt-0.5" />
                    <p className="text-xs text-panel-muted">
                        La table <code className="font-mono">myafro_recap_requests</code> n’existe pas encore :
                        exécutez la migration <code className="font-mono">20260820_recap_myafroorigins.sql</code> dans Supabase.
                    </p>
                </div>
            )}

            {chargement ? (
                <div className="flex justify-center py-14">
                    <CircleNotch size={26} className="text-panel-accent animate-spin" />
                </div>
            ) : erreur && !migration ? (
                <p className="text-center py-10 text-sm text-panel-muted">{erreur}</p>
            ) : demandes.length === 0 ? (
                <div className="text-center py-14 text-panel-muted bg-panel-surface border border-panel-border rounded-xl">
                    <FileMagnifyingGlass className="mx-auto mb-3 text-panel-muted" size={40} />
                    <p className="text-sm">Aucun récap demandé pour l’instant.</p>
                    <p className="text-xs text-panel-faint mt-1">Les demandes payées depuis le site apparaîtront ici.</p>
                </div>
            ) : (
                <div className="space-y-3">
                    {demandes.map((d, i) => {
                        const cfg = STATUTS[d.statut] || STATUTS.nouveau
                        return (
                            <motion.div
                                key={d.id}
                                initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.03 }}
                                className="bg-panel-surface border border-panel-border rounded-xl p-5 hover:border-panel-border-strong transition-colors"
                            >
                                <div className="flex items-start justify-between gap-4 flex-wrap">
                                    <div className="min-w-0">
                                        <div className="flex items-center gap-2 flex-wrap">
                                            <span className={`text-xs font-medium px-2.5 py-1 rounded-full border ${cfg.classe}`}>
                                                {cfg.label}
                                            </span>
                                            <span className="font-mono text-xs text-panel-muted">{d.reference}</span>
                                            <span className="text-xs text-panel-accent font-medium">
                                                {estGratuit(d) ? 'Gratuit' : `${d.montant} ${d.devise === 'XOF' ? 'FCFA' : d.devise}`}
                                            </span>
                                            <BadgeMyafro e={myafro.parDossier[d.id]} />
                                        </div>
                                        <h3 className="text-panel-heading font-medium mt-2 flex items-center gap-2">
                                            <User size={15} className="text-panel-muted" /> {d.prenom} {d.nom}
                                        </h3>
                                        <div className="flex items-center gap-4 mt-1 flex-wrap text-xs text-panel-muted">
                                            <span className="flex items-center gap-1"><Envelope size={12} /> {d.email}</span>
                                            <span className="flex items-center gap-1"><Phone size={12} /> {d.telephone}</span>
                                            {!!d.depuis_quand && <span>Bloqué depuis : {d.depuis_quand}</span>}
                                        </div>
                                        <p className="text-xs text-panel-muted mt-3 line-clamp-2 max-w-2xl">{d.situation}</p>
                                    </div>

                                    <div className="flex items-center gap-2 shrink-0">
                                        <button
                                            onClick={() => ouvrir(d)}
                                            className="text-xs font-medium px-4 py-2 rounded-xl bg-panel-accent-soft text-panel-accent border border-panel-border-strong hover:bg-panel-hover transition-colors"
                                        >
                                            Ouvrir la fiche
                                        </button>
                                    </div>
                                </div>
                            </motion.div>
                        )
                    })}
                </div>
            )}

            {/* ── Fiche détaillée ── */}
            {ouverte && (
                <div className="fixed inset-0 z-[100] bg-[var(--panel-overlay)]  flex items-start justify-center overflow-y-auto p-4 sm:p-8">
                    <motion.div
                        initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }}
                        className="bg-panel-surface border border-panel-border rounded-2xl w-full max-w-3xl my-8"
                    >
                        <div className="flex items-start justify-between gap-4 p-6 border-b border-panel-border">
                            <div>
                                <span className="text-xs font-medium text-panel-accent  ">
                                    Récap de dossier MyAfroOrigins
                                </span>
                                <h3 className="text-xl font-medium text-panel-heading mt-1">{ouverte.prenom} {ouverte.nom}</h3>
                                <p className="font-mono text-xs text-panel-muted mt-1">{ouverte.reference}</p>
                            </div>
                            <button onClick={() => setOuverte(null)} className="w-9 h-9 rounded-full bg-panel-badge text-panel-muted hover:text-panel-heading flex items-center justify-center">
                                <X size={16} />
                            </button>
                        </div>

                        <div className="p-6 space-y-6">
                            {/* Accès MyAfroOrigins du client (saisi par l'équipe) + fiche de synthèse */}
                            <PanneauMyafro nature="recap" dossierId={ouverte.id} resume={myafro.parDossier[ouverte.id]} titre="Accès MyAfroOrigins du client"
                                onChange={() => void myafro.rafraichir()} />
                            {/* Ce que le client a écrit */}
                            <div>
                                <p className="text-xs font-medium text-panel-muted   mb-2">Situation décrite</p>
                                <p className="text-sm text-panel-text whitespace-pre-wrap bg-panel-surface border border-panel-border rounded-xl p-4">
                                    {ouverte.situation}
                                </p>
                                {!!ouverte.attentes && (
                                    <>
                                        <p className="text-xs font-medium text-panel-muted   mt-4 mb-2">Attentes</p>
                                        <p className="text-sm text-panel-text whitespace-pre-wrap">{ouverte.attentes}</p>
                                    </>
                                )}
                            </div>

                            {/* Traçabilité */}
                            <div className="grid grid-cols-2 gap-3 text-xs">
                                {[
                                    ['Déposé le', dateFr(ouverte.created_at)],
                                    ['Réf. MyAfroOrigins', ouverte.myafro_reference || 'non communiquée'],
                                    ['Pays de résidence', ouverte.pays_residence || '—'],
                                    ['Paiement', estGratuit(ouverte) ? 'Gratuit' : `${ouverte.paiement_moyen || '—'} · ${ouverte.paiement_ref || '—'}`],
                                    ['Consentement', dateFr(ouverte.consentement_le)],
                                    ['Conservation jusqu’au', ouverte.purge_apres || '—'],
                                ].map(([k, v]) => (
                                    <div key={k} className="bg-panel-badge border border-panel-border rounded-lg px-3 py-2">
                                        <span className="block text-panel-faint">{k}</span>
                                        <span className="text-panel-text font-semibold break-words">{v}</span>
                                    </div>
                                ))}
                            </div>

                            {/* ═══ LA PREUVE DE L'ENCAISSEMENT ═══
                                Un récap saisi a la main portait un montant et un statut
                                DECLARES : cocher « paye » suffisait a faire entrer la somme
                                dans les recettes, sans qu'aucune piece n'existe. Tant qu'une
                                facture emise n'est pas rattachee, le dossier reste hors
                                comptabilite — et cela se voit. Une demande gratuite n'a
                                rien a encaisser : aucune facture a rattacher. */}
                            <div className="rounded-xl border p-3.5 flex items-center gap-3 flex-wrap"
                                style={{
                                    background: ouverte.facture_id || estGratuit(ouverte) ? 'rgba(16,185,129,0.08)' : 'rgba(245,158,11,0.08)',
                                    borderColor: ouverte.facture_id || estGratuit(ouverte) ? 'rgba(16,185,129,0.3)' : 'rgba(245,158,11,0.3)',
                                }}>
                                {ouverte.facture_id ? (
                                    <>
                                        <CheckCircle size={16} className="text-panel-accent shrink-0" />
                                        <p className="text-xs flex-1 min-w-[12rem]" style={{ color: 'var(--panel-text)' }}>
                                            Paiement confirmé — rattaché à une facture émise.
                                        </p>
                                        <button type="button" onClick={() => detacherFacture(ouverte.id)}
                                            className="text-xs font-medium text-panel-muted hover:text-panel-retard underline">
                                            Détacher
                                        </button>
                                    </>
                                ) : estGratuit(ouverte) ? (
                                    <>
                                        <CheckCircle size={16} className="text-panel-accent shrink-0" />
                                        <p className="text-xs flex-1 min-w-[12rem]" style={{ color: 'var(--panel-text)' }}>
                                            Gratuit — agence agréée, aucune facture à rattacher.
                                        </p>
                                    </>
                                ) : (
                                    <>
                                        <WarningCircle size={16} className="text-panel-muted shrink-0" />
                                        <p className="text-xs flex-1 min-w-[12rem]" style={{ color: 'var(--panel-text)' }}>
                                            Aucune facture rattachée : ce dossier <strong>n’entre pas</strong> dans les
                                            recettes, quel que soit le montant déclaré.
                                        </p>
                                        <button type="button" onClick={() => setRattachement(ouverte)}
                                            className="px-3.5 py-2 rounded-lg bg-panel-action text-panel-on-action text-xs font-medium hover:bg-panel-action-hover">
                                            Confirmer le paiement
                                        </button>
                                    </>
                                )}
                            </div>

                            {/* Pièces déposées par le client */}
                            <div>
                                <p className="text-xs font-medium text-panel-muted   mb-2 flex items-center gap-2">
                                    <Paperclip size={13} /> Pièces déposées par le client
                                    <span className="text-panel-faint">({pieces.length})</span>
                                </p>
                                {!piecesChargees ? (
                                    <p className="text-xs text-panel-faint">Chargement…</p>
                                ) : pieces.length === 0 ? (
                                    <p className="text-xs text-panel-faint bg-panel-surface border border-panel-border rounded-xl p-4">
                                        Aucune pièce déposée. Le client peut en ajouter depuis la page du service
                                        ou depuis l’application, avec sa référence.
                                    </p>
                                ) : (
                                    <div className="space-y-2">
                                        {pieces.map(p => (
                                            <button
                                                key={p.id}
                                                onClick={() => ouvrirPiece(p.id)}
                                                className="w-full flex items-center gap-3 bg-panel-surface border border-panel-border hover:border-panel-border-strong rounded-xl px-4 py-3 text-left transition-colors"
                                            >
                                                {p.source === 'mobile'
                                                    ? <DeviceMobile size={15} className="text-panel-accent shrink-0" />
                                                    : <Globe size={15} className="text-panel-muted shrink-0" />}
                                                <span className="flex-1 min-w-0 truncate">
                                                    <span className="block text-xs font-semibold text-panel-heading truncate">{p.titre || p.file_name}</span>
                                                    {p.titre && <span className="block text-xs text-panel-muted truncate">{p.file_name}</span>}
                                                </span>
                                                <span className="text-xs text-panel-muted shrink-0">{poids(p.file_size)}</span>
                                                <span className="text-xs text-panel-faint shrink-0">{dateFr(p.created_at)}</span>
                                            </button>
                                        ))}
                                    </div>
                                )}
                            </div>

                            {/* La fiche, modifiable avant remise */}
                            <div>
                                <div className="flex items-center justify-between gap-3 mb-2 flex-wrap">
                                    <p className="text-xs font-medium text-panel-muted  ">
                                        Fiche d’analyse — relisez avant de la remettre
                                    </p>
                                    {/* La fiche n'etait produite qu'UNE FOIS, a la seconde du
                                        depot public : une demande saisie a la main n'en avait
                                        aucune, et l'equipe pouvait seulement la reecrire
                                        entierement a la main. */}
                                    <button
                                        type="button"
                                        onClick={() => genererFiche(ouverte.id)}
                                        disabled={generation}
                                        className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-panel-accent-soft border border-panel-border-strong text-panel-accent text-xs font-medium hover:bg-panel-hover disabled:opacity-50"
                                    >
                                        {generation
                                            ? <CircleNotch size={12} className="animate-spin" />
                                            : <Sparkle size={12} weight="fill" />}
                                        {brouillon.trim() ? 'Regénérer la fiche' : 'Générer la fiche'}
                                    </button>
                                </div>
                                {erreurGen && (
                                    <p className="mb-2 text-xs text-panel-muted">{erreurGen}</p>
                                )}
                                <textarea
                                    value={brouillon}
                                    onChange={e => setBrouillon(e.target.value)}
                                    rows={14}
                                    placeholder="La fiche générée apparaît ici. Vous pouvez la corriger, la compléter, ou la rédiger entièrement."
                                    className="w-full bg-panel-surface border border-panel-border rounded-xl p-4 text-sm text-panel-text font-mono leading-relaxed focus:outline-none focus:border-panel-accent"
                                />
                            </div>

                            <div>
                                <p className="text-xs font-medium text-panel-muted   mb-2">Notes internes</p>
                                <textarea
                                    value={notes}
                                    onChange={e => setNotes(e.target.value)}
                                    rows={3}
                                    className="w-full bg-panel-surface border border-panel-border rounded-xl p-3 text-sm text-panel-text focus:outline-none focus:border-panel-accent"
                                />
                            </div>

                            {/* Avancement */}
                            <div className="flex items-center gap-2 flex-wrap">
                                {Object.entries(STATUTS).map(([cle, cfg]) => (
                                    <button
                                        key={cle}
                                        onClick={() => majStatut(ouverte.id, cle)}
                                        className={`text-xs font-medium px-3 py-2 rounded-xl border transition-colors ${ouverte.statut === cle ? cfg.classe : 'bg-panel-surface text-panel-muted border-panel-border hover:text-panel-heading'}`}
                                    >
                                        {cfg.label}
                                    </button>
                                ))}
                            </div>
                        </div>

                        <div className="flex items-center justify-between gap-3 p-6 border-t border-panel-border">
                            <button
                                onClick={() => effacer(ouverte)}
                                className="flex items-center gap-2 text-xs font-medium text-panel-retard hover:text-panel-retard"
                                title="Droit à l’effacement"
                            >
                                <Trash size={15} /> Effacer les données
                            </button>
                            <button
                                onClick={enregistrer}
                                className="flex items-center gap-2 text-xs font-medium px-5 py-3 rounded-xl bg-panel-action text-panel-on-action hover:bg-panel-action-hover transition-colors"
                            >
                                <FloppyDisk size={15} /> {enregistre ? 'Enregistré' : 'Enregistrer'}
                            </button>
                        </div>
                    </motion.div>
                </div>
            )}
        </section>
    )
}
