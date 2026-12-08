'use client'

// ══════════════════════════════════════════════════════════════
//  Séjours événementiels : panneau partagé Admin / Agent.
//
//  Même saisie de l'offre des deux côtés (prix, coûts, capacités,
//  horaires, textes : décision de Kevin), réservations et attribution
//  des unités, liste de passagers par jour et par circuit, grille de
//  remplissage, points à vérifier, copie d'une occasion.
//  Seul le tableau de bord diffère : l'agent a une version simplifiée,
//  sans chiffre d'affaires, coûts ni marge.
//
//  Données : /api/agent/sejours (agents et admins). Calculs : lib/sejours,
//  les mêmes fonctions que le serveur ; logique du panneau :
//  components/sejours/outils-admin.ts.
// ══════════════════════════════════════════════════════════════

import { Fragment, useCallback, useEffect, useId, useMemo, useRef, useState } from 'react'
import Image from 'next/image'
import { useTranslation, T } from '@/lib/translation'
import {
    ArrowRight, Bed, Bus, CalendarDots, CaretDown, CaretLeft, CaretRight, ChartBar, CheckCircle, CircleNotch, Copy, DownloadSimple,
    FloppyDisk, GridFour, ImageSquare, ListChecks, PencilSimple, Phone, Plus, Prohibit, QrCode, Star, Trash, UploadSimple,
    Users, Warning, WhatsappLogo, X, DoorOpen,
} from '@phosphor-icons/react'
import TicketScanner from '@/components/agent/TicketScanner'
import { lienAppel, lienWhatsApp, correspond, type Cible } from '@/components/agent/scanner-outils'
import { capaciteNavetteJour,
    CHAMPS_OFFRE, LIBELLES_SENS, LIBELLES_STATUT, LIBELLES_TARIF_NAVETTE, LIBELLES_TYPE_OPTION, LISTE_MAX, STATUTS_RESERVATION,
    capaciteDepartJour, conflitsAttribution, departsCircuit, ecartJours, estDateIso, estExpiree, heureBenin, jourBenin,
    joursCircuit, joursDepart, joursEvenement, listePassagers, nombreNuits, periodeLocation, placesPayees,
    prixLogement, prochainDepart, tableauDeBord, verifierChamps, arriveesDuJour, jourArrivee,
    type ArriveeConsignee, type CatalogueInterne, type ChampOffre, type SejourDepart, type SejourEvenement, type SejourReservation, type SejourVehicule, type StatutReservation,
    type TableOffre,
} from '@/lib/sejours'
import { accord, detailTarif } from './outils-sejours'
import { TAILLE_MAX_IMAGE_EVENEMENT_MO } from '@/lib/upload-event'
import {
    SUGGESTIONS_EQUIPEMENTS, affectationBus, ajouterPuces, alertesOffre, capaciteAvecBus, deplacer, erreurPhoto, grilleRemplissage, journeeType, libelleLigneOption, nomLogement,
    placesCircuit, titreCopie, versSlug,
    type AlerteOffre, type CaseRemplissage, type GrilleRemplissage,
} from './outils-admin'
import { annoncer, confirmer } from '@/components/panel/Retours'

const API = '/api/agent/sejours'

/** Cible du scanner terrain pour un circuit (et un départ) de cet événement. */
const cibleNavette = (ev: SejourEvenement, n: { id: string; circuit: string }, d?: Pick<SejourDepart, 'id' | 'heure' | 'sens'> | null): Cible => ({
    type: 'navette', evenement_id: ev.id, evenement_titre: ev.titre || ev.slug, navette_id: n.id, circuit: n.circuit,
    depart_id: d?.id ?? null, heure: d?.heure ?? '', sens: d ? LIBELLES_SENS[d.sens] : '',
})

type Mode = 'admin' | 'agent'
type Onglet = 'tableau' | 'remplissage' | 'offre' | 'reservations' | 'passagers' | 'montees' | 'arrivees'
type Valeur = string | boolean | string[]
interface Offre { catalogue: CatalogueInterne; reservations: SejourReservation[] }
interface Edition { table: TableOffre; id?: string; valeurs: Record<string, Valeur> }
type Ligne = Record<string, unknown> & { id: string }

// Passe Unslop UI (critique du 03/12) : casse normale, texte de 12 px au moins en gray-300 ou plus clair,
// graisses 500-600, aucun dégradé ; contraste AA sur le fond du panneau (#13120F).
const carte = 'rounded-2xl border border-panel-border bg-panel-badge'
const champ = 'w-full px-3.5 py-2.5 rounded-xl bg-panel-surface border border-panel-border text-panel-heading text-sm focus:outline-none focus:border-panel-accent aria-[invalid=true]:border-red-400'
const boutonVert = 'inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-[13px] font-medium text-panel-on-action bg-panel-action hover:bg-panel-action-hover transition-colors disabled:opacity-50 cursor-pointer disabled:cursor-not-allowed'
const boutonDiscret = 'inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-[13px] font-medium text-panel-text bg-panel-badge hover:bg-panel-hover transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed'
const boutonIcone = 'grid place-items-center w-9 h-9 rounded-lg text-panel-text hover:text-panel-heading hover:bg-panel-hover transition-colors cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed disabled:hover:bg-transparent'
const lien = 'inline-flex items-center gap-1 text-[13px] font-medium text-panel-heading underline-offset-4 hover:underline cursor-pointer'
const etiquette = 'block text-[13px] font-medium text-panel-text mb-1.5'
const erreurChamp = 'mt-1.5 text-xs font-medium text-panel-retard'

// Couleurs du panneau selon le thème : variables --sej-* de .sejours-panneau (globals.css), sombres ou claires.
const COULEUR_STATUT: Record<StatutReservation, string> = {
    pre_reservation: 'var(--sej-or)',
    attente_paiement: 'var(--sej-bleu)',
    payee: 'var(--sej-payee)',
    a_rembourser: 'var(--sej-orange)',
    annulee: 'var(--sej-rouge)',
}

const TITRES_TABLE: Record<TableOffre, string> = {
    evenements: 'Événement',
    logements: 'Logement',
    forfaits: 'Forfait',
    options: 'Option',
    navettes: 'Circuit de navette',
    vehicules: 'Bus',
    departs: 'Départ de navette',
}

/** Valeurs d'une ligne neuve qui diffèrent du défaut du formulaire (cases décochées, texte vide). */
const DEFAUTS: Partial<Record<TableOffre, Record<string, Valeur>>> = {
    // Un bus ajouté compte tout de suite dans les places de son circuit, comme en base.
    vehicules: { actif: true },
    // Un départ ajouté est proposé au client tout de suite, comme en base.
    departs: { actif: true },
}

const montant = (n: number, devise: string) =>
    `${new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 2 }).format(Number(n) || 0)} ${devise === 'XOF' ? 'FCFA' : devise}`
const dateCourte = (iso: string | null) =>
    iso ? new Date(`${iso}T00:00:00Z`).toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }) : '-'
/** Date dans une phrase (alertes, messages) : mois en toutes lettres, pas de point d'abréviation avant le point final. */
/** Jour d'un horodatage (création d'un dossier), à l'heure du Bénin : « 1 déc. ». */
const jourMois = (horodatage: string | null) =>
    horodatage ? new Date(horodatage).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', timeZone: 'Africa/Porto-Novo' }) : ''
const dateLongue = (iso: string) =>
    new Date(`${iso}T00:00:00Z`).toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'long', timeZone: 'UTC' })
const pourcent = (x: number) => `${Math.round(x * 100)}\u202f%`

/** Ligne en base → valeurs de formulaire (listes en texte multiligne, sauf puces et photos). */
function versFormulaire(table: TableOffre, ligne?: Record<string, unknown>, defauts?: Record<string, Valeur>): Record<string, Valeur> {
    const v: Record<string, Valeur> = {}
    for (const c of CHAMPS_OFFRE[table]) {
        const brut = ligne?.[c.cle]
        const liste = Array.isArray(brut) ? brut.map(String) : []
        if (c.type === 'booleen') v[c.cle] = !!brut
        else if (c.type === 'jours') v[c.cle] = liste
        else if (c.type === 'liste') v[c.cle] = c.saisie ? liste : liste.join('\n')
        else if (c.type === 'choix') v[c.cle] = brut == null ? (c.choix?.[0] ?? '') : String(brut)
        else v[c.cle] = brut == null ? '' : String(brut)
    }
    return ligne ? v : { ...v, ...DEFAUTS[table], ...defauts }
}

/** Erreur de l'API ; `champ` : le champ du formulaire qu'elle désigne, s'il y en a un. */
type ErreurApi = Error & { champ?: string }

async function appel(url: string, init?: RequestInit) {
    const res = await fetch(url, { cache: 'no-store', ...init, headers: { 'Content-Type': 'application/json', ...init?.headers } })
    const j = await res.json().catch(() => ({}))
    if (!res.ok) throw Object.assign(new Error(j.error || `HTTP ${res.status}`), { champ: typeof j.champ === 'string' ? j.champ : undefined }) as ErreurApi
    return j
}

type Traduire = (s: string, v?: Record<string, string | number>) => string

/**
 * Places d'un circuit, en une phrase, d'après placesCircuit : circuit à
 * départs, « 5 départs par jour · 84 places » (jamais les places des bus
 * additionnées) ; sinon « 30 places par jour ».
 */
function resumePlaces(jours: { departs: number; places: number }[], aDeparts: boolean, t: Traduire) {
    if (!jours.length) return t('aucun jour de service')
    const fourchette = (x: number[], un: string, plusieurs: string, varie: string) => {
        const min = Math.min(...x)
        const max = Math.max(...x)
        return min === max ? accord(t, min, un, plusieurs) : t(varie, { min, max })
    }
    const places = jours.map(j => j.places)
    if (!aDeparts) return fourchette(places, '1 place par jour', '{n} places par jour', 'de {min} à {max} places selon le jour')
    return `${fourchette(jours.map(j => j.departs), '1 départ par jour', '{n} départs par jour', 'de {min} à {max} départs selon le jour')} · ${fourchette(places, '1 place', '{n} places', 'de {min} à {max} places selon le jour')}`
}

// ─── Fenêtre modale (focus gardé, Échap) ──────────────────────

const FOCUSABLES = 'a[href], button:not([disabled]), input:not([disabled]):not([tabindex="-1"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'

/** Tab et Maj+Tab tournent dans l'élément (fenêtre modale, aperçu). */
function garderFocus(e: React.KeyboardEvent<HTMLElement>) {
    if (e.key !== 'Tab') return
    const elements = Array.from(e.currentTarget.querySelectorAll<HTMLElement>(FOCUSABLES)).filter(x => x.offsetParent !== null)
    if (!elements.length) return
    const premier = elements[0]
    const dernier = elements[elements.length - 1]
    if (e.shiftKey && document.activeElement === premier) { e.preventDefault(); dernier.focus() }
    else if (!e.shiftKey && document.activeElement === dernier) { e.preventDefault(); premier.focus() }
}

function Modale({ titre, onFermer, bloque = false, pied, children }: {
    titre: string
    onFermer: () => void
    /** Envoi en cours : ni Échap, ni clic dehors, ni croix. */
    bloque?: boolean
    pied: React.ReactNode
    children: React.ReactNode
}) {
    const { t } = useTranslation()
    const idTitre = useId()
    const boite = useRef<HTMLDivElement>(null)
    const fermer = useRef({ onFermer, bloque })
    useEffect(() => { fermer.current = { onFermer, bloque } })

    useEffect(() => {
        const avant = document.activeElement instanceof HTMLElement ? document.activeElement : null
        const premier = boite.current?.querySelector<HTMLElement>('input:not([type="checkbox"]):not([tabindex="-1"]), select, textarea')
        ;(premier ?? boite.current)?.focus()
        // Échap ferme la fenêtre du dessus dans tous les cas (même si le focus est tombé sur la page),
        // sauf pendant un envoi.
        const echap = (e: KeyboardEvent) => {
            if (e.key !== 'Escape' || e.defaultPrevented) return
            const fenetres = document.querySelectorAll('[role="dialog"][aria-modal="true"]')
            if (fenetres[fenetres.length - 1] !== boite.current) return
            e.preventDefault()
            if (!fermer.current.bloque) fermer.current.onFermer()
        }
        document.addEventListener('keydown', echap)
        return () => { document.removeEventListener('keydown', echap); avant?.focus() }
    }, [])

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[var(--panel-overlay)] " onClick={() => !bloque && onFermer()}>
            <div ref={boite} role="dialog" aria-modal="true" aria-labelledby={idTitre} tabIndex={-1}
                onKeyDown={garderFocus}
                onClick={e => e.stopPropagation()}
                className="w-full max-w-3xl max-h-[92vh] overflow-hidden flex flex-col rounded-3xl border border-panel-border bg-panel-surface shadow-2xl focus:outline-none">
                <div className="flex items-center justify-between gap-3 px-6 py-4 border-b border-panel-border">
                    <h3 id={idTitre} className="text-base font-medium text-panel-heading text-balance">{titre}</h3>
                    <button type="button" onClick={onFermer} disabled={bloque} className={boutonIcone} aria-label={t('Fermer')}><X size={16} /></button>
                </div>
                <div className="flex-1 overflow-y-auto p-6">{children}</div>
                <div className="px-6 py-4 border-t border-panel-border space-y-3">{pied}</div>
            </div>
        </div>
    )
}

// ─── Panneau principal ────────────────────────────────────────

export default function SejoursManager({ mode }: { mode: Mode }) {
    const { t } = useTranslation()
    const [evenements, setEvenements] = useState<SejourEvenement[] | null>(null)
    const [selection, setSelection] = useState('')
    const [offre, setOffre] = useState<Offre | null>(null)
    const [onglet, setOnglet] = useState<Onglet>('tableau')
    const [editions, setEditions] = useState<Edition[]>([])
    const [duplication, setDuplication] = useState(false)
    const [message, setMessage] = useState('')
    const [erreur, setErreur] = useState('')
    const [version, setVersion] = useState(0)

    useEffect(() => {
        let annule = false
        ;(async () => {
            try {
                const j = await appel(selection ? `${API}?evenement_id=${encodeURIComponent(selection)}` : API)
                if (annule) return
                const liste: SejourEvenement[] = j.evenements || []
                setEvenements(liste)
                setOffre(j.offre || null)
                setErreur('')
                if (!selection && liste.length) setSelection(liste[0].id)
            } catch (e) {
                if (!annule) {
                    setEvenements(ev => ev ?? [])
                    setErreur(e instanceof Error ? e.message : String(e))
                }
            }
        })()
        return () => { annule = true }
    }, [selection, version])

    const recharger = () => setVersion(v => v + 1)
    const offreCourante = offre && offre.catalogue.evenement.id === selection ? offre : null
    const evenement = offreCourante?.catalogue.evenement ?? null

    const enregistrer = async (e: Edition): Promise<Ligne | null> => {
        const j = await appel(API, {
            method: e.id ? 'PATCH' : 'POST',
            body: JSON.stringify({ ...e.valeurs, table: e.table, id: e.id, evenement_id: selection }),
        })
        if (e.table === 'evenements' && !e.id && j.ligne?.id) setSelection(j.ligne.id)
        recharger()
        return j.ligne ?? null
    }

    const basculer = async (table: TableOffre, id: string, actif: boolean) => {
        try {
            await appel(API, { method: 'PATCH', body: JSON.stringify({ table, id, actif }) })
            recharger()
        } catch (e) { annoncer(e instanceof Error ? e.message : t('Erreur')) }
    }

    const supprimer = async (table: TableOffre, id: string) => {
        if (!await confirmer(t('Supprimer cet élément ?'))) return
        try {
            await appel(`${API}?table=${table}&id=${encodeURIComponent(id)}`, { method: 'DELETE' })
            if (table === 'evenements') setSelection('')
            recharger()
        } catch (e) { annoncer(e instanceof Error ? e.message : t('Erreur')) }
    }

    /** Journée type : tous les départs créés l'un après l'autre, puis un seul rechargement. */
    const creerDeparts = async (lignes: Record<string, unknown>[]) => {
        try {
            for (const l of lignes) await appel(API, { method: 'POST', body: JSON.stringify({ ...l, table: 'departs', evenement_id: selection }) })
        } finally {
            recharger()
        }
    }

    /** « Affecter ce bus à tous les départs » : un PATCH par départ (même route que le formulaire), puis un rechargement. */
    const affecterBus = async (ids: string[], busId: string) => {
        try {
            for (const id of ids) await appel(API, { method: 'PATCH', body: JSON.stringify({ table: 'departs', id, vehicule_id: busId }) })
        } finally {
            recharger()
        }
    }

    const majReservation = async (id: string, patch: Record<string, string>) => {
        try {
            await appel(`${API}/reservations`, { method: 'PATCH', body: JSON.stringify({ id, ...patch }) })
            recharger()
        } catch (e) { annoncer(e instanceof Error ? e.message : t('Erreur')) }
    }

    // Les fenêtres s'empilent : « Ajouter un bus » s'ouvre au-dessus du circuit sans perdre sa saisie.
    const ouvrir = (table: TableOffre, ligne?: { id: string }, defauts?: Record<string, Valeur>) =>
        setEditions(p => [...p, { table, id: ligne?.id, valeurs: versFormulaire(table, ligne as Record<string, unknown> | undefined, defauts) }])
    const fermerEdition = () => setEditions(p => p.slice(0, -1))
    const rouvrir = (table: TableOffre, ligne: Ligne) =>
        setEditions(p => [...p.slice(0, -1), { table, id: ligne.id, valeurs: versFormulaire(table, ligne) }])

    const ouvrirCible = (cible: AlerteOffre['cible']) => {
        if (!offreCourante) return
        if ('onglet' in cible) { setOnglet(cible.onglet); return }
        const c = offreCourante.catalogue
        const lignes: Record<TableOffre, { id: string }[]> = {
            evenements: [c.evenement], logements: c.logements, forfaits: c.forfaits, options: c.options,
            navettes: c.navettes, vehicules: c.vehicules ?? [], departs: c.departs ?? [],
        }
        const ligne = lignes[cible.table].find(l => l.id === cible.id)
        if (ligne) ouvrir(cible.table, ligne)
    }

    const onglets: { id: Onglet; libelle: string; icone: typeof ChartBar }[] = [
        { id: 'tableau', libelle: 'Tableau de bord', icone: ChartBar },
        { id: 'remplissage', libelle: 'Remplissage', icone: GridFour },
        { id: 'offre', libelle: 'Offre', icone: Bed },
        { id: 'reservations', libelle: 'Réservations', icone: ListChecks },
        { id: 'passagers', libelle: 'Passagers navette', icone: Bus },
        { id: 'montees', libelle: 'Montées', icone: QrCode },
        { id: 'arrivees', libelle: 'Arrivées du jour', icone: DoorOpen },
    ]
    const [scanner, setScanner] = useState(false)

    return (
        <div className="sejours-panneau space-y-6">
            <div className="flex flex-col lg:flex-row items-start lg:items-center justify-between gap-4">
                <div>
                    <h1 className="text-[28px] leading-[34px] font-medium tracking-[-0.01em] text-panel-heading">
                        <T>Séjours événementiels</T>
                    </h1>
                    <p className="text-sm text-panel-muted mt-1"><T>Logements loués en bloc, navettes, transferts et packs</T></p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                    {!!evenements?.length && (
                        <select value={selection} onChange={e => setSelection(e.target.value)} className={`${champ} sm:w-auto sm:min-w-[14rem]`} aria-label={t('Événement')}>
                            {evenements.map(ev => <option key={ev.id} value={ev.id}>{ev.titre || ev.slug}</option>)}
                        </select>
                    )}
                    <button onClick={() => ouvrir('evenements')} className={boutonVert}><Plus size={14} /> <T>Nouvel événement</T></button>
                </div>
            </div>

            {erreur && (
                <div role="alert" className="flex flex-wrap items-center gap-2 text-[13px] font-medium text-panel-retard bg-panel-badge p-3 rounded-xl">
                    <Warning size={14} /> <span className="flex-1 min-w-0">{erreur}</span>
                    <button onClick={recharger} className={boutonDiscret}><T>Réessayer</T></button>
                </div>
            )}

            {message && (
                <div role="status" className="flex items-start gap-2 text-[13px] font-medium text-panel-text bg-panel-accent-soft border border-panel-border-strong p-3 rounded-xl">
                    <CheckCircle size={16} weight="fill" className="text-panel-accent shrink-0" aria-hidden />
                    <span className="flex-1 min-w-0 leading-relaxed">{message}</span>
                    <button onClick={() => setMessage('')} className={boutonIcone} aria-label={t('Fermer le message')}><X size={14} /></button>
                </div>
            )}

            {evenements === null ? (
                <div className="flex justify-center py-20" role="status" aria-label={t('Chargement')}><CircleNotch size={26} className="animate-spin text-panel-accent" /></div>
            ) : !evenements.length ? (
                <div className={`${carte} text-center py-16 px-6`}>
                    <CalendarDots size={40} className="mx-auto text-panel-muted mb-3" aria-hidden />
                    <p className="text-panel-text font-medium"><T>Aucun événement de séjour.</T></p>
                    <p className="text-sm text-panel-text mt-1"><T>Créez l’événement, puis saisissez les logements, les forfaits, les options et les navettes.</T></p>
                    <button onClick={() => ouvrir('evenements')} className={`${boutonVert} mt-5`}><Plus size={14} /> <T>Créer un événement</T></button>
                </div>
            ) : !offreCourante ? (
                <div className="flex justify-center py-20" role="status" aria-label={t('Chargement')}><CircleNotch size={26} className="animate-spin text-panel-accent" /></div>
            ) : (
                <>
                    {/* Téléphone : une seule ligne qui défile au doigt (sept onglets sur quatre lignes avant). */}
                    <div className="-mx-4 flex gap-2 overflow-x-auto border-b border-panel-border px-4 pb-3 [scrollbar-width:none] md:mx-0 md:flex-wrap md:overflow-visible md:px-0">
                        {onglets.map(o => {
                            const Icone = o.icone
                            return (
                                <button key={o.id} onClick={() => setOnglet(o.id)} aria-pressed={onglet === o.id}
                                    className={`inline-flex shrink-0 items-center gap-2 px-4 py-2 min-h-11 md:min-h-0 rounded-xl text-[15px] md:text-[13px] font-medium whitespace-nowrap transition-colors cursor-pointer ${onglet === o.id ? 'bg-panel-active text-panel-heading ring-1 ring-inset ring-panel-border' : 'text-panel-text hover:text-panel-heading hover:bg-panel-hover'}`}>
                                    <Icone size={14} /> {t(o.libelle)}
                                </button>
                            )
                        })}
                    </div>

                    {onglet === 'tableau' && (
                        <TableauDeBordVue offre={offreCourante} mode={mode} onCible={ouvrirCible} onRemplissage={() => setOnglet('remplissage')} />
                    )}
                    {onglet === 'remplissage' && <RemplissageVue offre={offreCourante} onActualiser={recharger} onOuvrir={ouvrir} />}
                    {onglet === 'offre' && (
                        <OffreVue offre={offreCourante} onOuvrir={ouvrir} onBasculer={basculer} onSupprimer={supprimer} onDupliquer={() => setDuplication(true)} />
                    )}
                    {onglet === 'reservations' && <ReservationsVue offre={offreCourante} onMaj={majReservation} />}
                    {onglet === 'passagers' && <PassagersVue offre={offreCourante} />}
                    {onglet === 'montees' && <MonteesVue offre={offreCourante} />}
                    {onglet === 'arrivees' && <ArriveesVue offre={offreCourante} />}
                </>
            )}

            {/* Le scanner terrain au pouce (téléphone), réglé sur les séjours du jour :
                occasion en cours, circuit, prochain départ (heure du Bénin). Collé au
                bas de la zone de défilement : jamais sous les onglets du bas. */}
            {!!evenements?.length && (
                <div className="sticky bottom-4 z-20 flex justify-end md:hidden pointer-events-none">
                    <button type="button" onClick={() => setScanner(true)} data-scanner-sejours
                        className="pointer-events-auto inline-flex h-14 items-center gap-2 rounded-full bg-panel-action pl-5 pr-6 text-[16px] font-medium text-panel-on-action   transition-transform">
                        <QrCode size={24} weight="bold" aria-hidden /> {t('Scanner')}
                    </button>
                </div>
            )}
            {scanner && (
                <TicketScanner limiter="sejours" offre={offreCourante} onClose={() => { setScanner(false); recharger() }} />
            )}

            {editions.map((e, i) => (
                <FormulaireOffre
                    key={`${i}-${e.table}-${e.id ?? 'nouveau'}`}
                    edition={e}
                    evenement={e.table === 'evenements' ? null : evenement}
                    catalogue={offreCourante?.catalogue ?? null}
                    onFermer={fermerEdition}
                    onEnregistrer={enregistrer}
                    onRouvrir={rouvrir}
                    onOuvrirBus={(bus, navetteId) => ouvrir('vehicules', bus, navetteId ? { navette_id: navetteId } : undefined)}
                    onOuvrir={ouvrir}
                    onCreerDeparts={creerDeparts}
                    onAffecterBus={affecterBus}
                />
            ))}

            {duplication && offreCourante && (
                <DupliquerOccasion
                    offre={offreCourante}
                    onFermer={() => setDuplication(false)}
                    onCree={j => {
                        setDuplication(false)
                        setOnglet('offre')
                        setSelection(j.evenement.id)
                        setMessage([
                            t('Copie « {titre} » créée : tout est hors vente, l’offre n’est pas visible et ses réservations sont fermées.', { titre: j.evenement.titre }),
                            j.forfaits_hors_periode > 0
                                ? accord(t, j.forfaits_hors_periode, '1 forfait dépasse les nouvelles dates : à corriger avant la vente.', '{n} forfaits dépassent les nouvelles dates : à corriger avant la vente.')
                                : t('Vérifiez les forfaits et les jours des bus avant de remettre en vente.'),
                        ].join(' '))
                    }}
                />
            )}
        </div>
    )
}

// ─── Tableau de bord ──────────────────────────────────────────

function Tuile({ libelle, valeur, couleur = 'text-panel-heading', detail }: { libelle: string; valeur: string | number; couleur?: string; detail?: string }) {
    return (
        <div className={`${carte} p-4`}>
            <div className={`text-xl font-medium tabular-nums ${couleur}`}>{valeur}</div>
            <div className="text-[13px] text-panel-text font-medium mt-0.5">{libelle}</div>
            {detail && <div className="text-xs text-panel-text mt-1">{detail}</div>}
        </div>
    )
}

function TableauDeBordVue({ offre, mode, onCible, onRemplissage }: {
    offre: Offre; mode: Mode; onCible: (c: AlerteOffre['cible']) => void; onRemplissage: () => void
}) {
    const { t } = useTranslation()
    const tb = useMemo(() => tableauDeBord(offre.catalogue, offre.reservations), [offre])
    const devise = offre.catalogue.evenement.devise

    return (
        <div className="space-y-6">
            <AlertesVue offre={offre} onCible={onCible} />

            <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3">
                {STATUTS_RESERVATION.map(s => (
                    <Tuile key={s} libelle={t(LIBELLES_STATUT[s])} valeur={tb.parStatut[s]} couleur="" />
                ))}
                <Tuile libelle={t('Personnes (réservations actives)')} valeur={tb.personnes} />
            </div>

            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                <Tuile libelle={t('Nuits vendues')} valeur={tb.nuits_vendues} detail={accord(t, tb.nuits_payees, 'dont 1 payée', 'dont {n} payées')} />
                <Tuile libelle={t('Nuits disponibles')} valeur={tb.nuits_disponibles} detail={t('unités × nuits de l’événement')} />
                <Tuile libelle={t('Taux d’occupation prévu')} valeur={pourcent(tb.taux_occupation)} />
                <Tuile libelle={t('Taux d’occupation payé')} valeur={pourcent(tb.taux_occupation_paye)} />
            </div>

            {mode === 'admin' && (
                <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                    <Tuile libelle={t('Chiffre d’affaires prévu')} valeur={montant(tb.ca_prevu, devise)} />
                    <Tuile libelle={t('Chiffre d’affaires encaissé')} valeur={montant(tb.ca_encaisse, devise)} couleur="text-panel-heading" />
                    <Tuile libelle={t('Coût du bloc')} valeur={montant(tb.cout_bloc, devise)} />
                    <Tuile libelle={t('Ameublement')} valeur={montant(tb.cout_ameublement, devise)} />
                    <Tuile libelle={t('Coût des navettes')} valeur={montant(tb.cout_navettes, devise)} detail={t('coût par jour × jours de service')} />
                    <Tuile libelle={t('Coût total')} valeur={montant(tb.cout_total, devise)} />
                    <Tuile libelle={t('Marge prévue')} valeur={montant(tb.marge_prevue, devise)} couleur={tb.marge_prevue < 0 ? 'text-panel-retard' : 'text-panel-heading'} />
                    <Tuile libelle={t('Marge encaissée')} valeur={montant(tb.marge_encaissee, devise)} couleur={tb.marge_encaissee < 0 ? 'text-panel-retard' : 'text-panel-heading'} />
                </div>
            )}

            <div className={`${carte} p-5 flex flex-wrap items-center justify-between gap-3`}>
                <p className="text-sm text-panel-text max-w-prose text-pretty">
                    <T>Places vendues nuit par nuit pour chaque logement, jour par jour pour chaque circuit et chaque bus.</T>
                </p>
                <button onClick={onRemplissage} className={boutonDiscret}><GridFour size={14} /> <T>Voir le remplissage</T></button>
            </div>
        </div>
    )
}

function AlertesVue({ offre, onCible }: { offre: Offre; onCible: (c: AlerteOffre['cible']) => void }) {
    const { t } = useTranslation()
    const idTitre = useId()
    const alertes = useMemo(() => alertesOffre(offre.catalogue, offre.reservations, dateLongue), [offre])

    return (
        <section className={`${carte} p-5`} aria-labelledby={idTitre}>
            <h2 id={idTitre} className="text-sm font-medium flex items-center gap-2 mb-3">
                <Warning size={16} className="text-panel-muted" aria-hidden /> <T>Points à vérifier</T>
                {alertes.length > 0 && <span className="text-panel-text tabular-nums">({alertes.length})</span>}
            </h2>
            {!alertes.length ? (
                <p className="flex items-center gap-2 text-sm text-panel-text">
                    <CheckCircle size={16} weight="fill" className="text-panel-accent" aria-hidden />
                    <T>Rien à signaler : places, photos et prix sont en ordre.</T>
                </p>
            ) : (
                <ul>
                    {alertes.map(a => (
                        <li key={a.cle} className="flex flex-wrap sm:flex-nowrap items-start gap-x-3 gap-y-1 py-2.5 border-t border-panel-border first:border-t-0">
                            {a.gravite === 'urgent'
                                ? <Prohibit size={16} weight="bold" className="text-panel-retard mt-0.5 shrink-0" aria-hidden />
                                : <Warning size={16} weight="bold" className="text-panel-muted mt-0.5 shrink-0" aria-hidden />}
                            <p className="flex-1 min-w-[15rem] sm:min-w-0 text-sm text-panel-text text-pretty">
                                <span className="sr-only">{a.gravite === 'urgent' ? t('Urgent') : t('À surveiller')} : </span>
                                {t(a.texte, 'sens' in a.params ? { ...a.params, sens: t(String(a.params.sens)) } : a.params)}
                            </p>
                            <button onClick={() => onCible(a.cible)} className={`${lien} shrink-0 ml-7 sm:ml-0 mt-0.5`}>
                                {t(a.action)} <ArrowRight size={12} aria-hidden />
                            </button>
                        </li>
                    ))}
                </ul>
            )}
        </section>
    )
}

// ─── Remplissage : logements × nuits, circuits et bus × jours ──

const STYLE_ETAT: Record<CaseRemplissage['etat'], string> = {
    libre: 'bg-panel-accent-soft',
    presque: 'bg-panel-badge ring-1 ring-inset ring-panel-accent-soft',
    complet: 'bg-panel-badge ring-1 ring-inset ring-panel-border',
}
const LIBELLE_ETAT: Record<CaseRemplissage['etat'], string> = { libre: 'libre', presque: 'presque plein', complet: 'complet' }

function IconeEtat({ etat, taille = 11 }: { etat: CaseRemplissage['etat']; taille?: number }) {
    if (etat === 'complet') return <Prohibit size={taille} weight="bold" aria-hidden />
    if (etat === 'presque') return <Warning size={taille} weight="bold" aria-hidden />
    return null
}

function CaseEtat({ c, unite, prefixe }: { c: CaseRemplissage; unite: string; prefixe?: string }) {
    const { t } = useTranslation()
    return (
        <div className={`flex items-center justify-center gap-1 rounded-lg px-2 py-1.5 text-xs font-medium text-panel-heading tabular-nums whitespace-nowrap ${STYLE_ETAT[c.etat]}`}
            title={t('{v} {u} vendues sur {n}, {etat}', { v: c.vendues, n: c.total, u: t(unite), etat: t(LIBELLE_ETAT[c.etat]) })}>
            <IconeEtat etat={c.etat} />
            {prefixe && <span className="font-medium text-panel-text">{t(prefixe)}</span>}
            {c.vendues}/{c.total}
            <span className="sr-only">, {t(LIBELLE_ETAT[c.etat])}</span>
        </div>
    )
}

function CelluleRemplissage({ c, unite }: { c: CaseRemplissage | null; unite: string }) {
    const { t } = useTranslation()
    if (!c) return <td className="p-1 text-center text-panel-text"><span aria-hidden>–</span><span className="sr-only">{t('pas de service')}</span></td>
    return <td className="p-1"><CaseEtat c={c} unite={unite} /></td>
}

/** Circuit à départs : allers et retours du jour, à part (critique du 03/12 : « 28/84 » additionnés ne disaient rien). */
function CelluleSens({ x }: { x: GrilleRemplissage['circuits'][number]['parSens'][number] | undefined }) {
    const { t } = useTranslation()
    if (!x || (!x.aller && !x.retour)) return <td className="p-1 text-center text-panel-text"><span aria-hidden>–</span><span className="sr-only">{t('pas de service')}</span></td>
    return (
        <td className="p-1">
            <div className="grid gap-1">
                {x.aller && <CaseEtat c={x.aller} unite="places" prefixe="Aller" />}
                {x.retour && <CaseEtat c={x.retour} unite="places" prefixe="Retour" />}
            </div>
        </td>
    )
}

function RemplissageVue({ offre, onActualiser, onOuvrir }: {
    offre: Offre; onActualiser: () => void; onOuvrir: (table: TableOffre) => void
}) {
    const { t } = useTranslation()
    const g = useMemo(() => grilleRemplissage(offre.catalogue, offre.reservations), [offre])
    const enTete = 'sticky left-0 z-10 text-left px-3 py-2 min-w-[8.5rem] max-w-[10rem] sm:min-w-[12rem] sm:max-w-[16rem]'
    // Colonne fixe : fond du panneau + le même voile que la carte (bg-white/[0.02], remappé en thème clair),
    // pour cacher ce qui défile dessous sans dessiner de bloc, dans les deux thèmes.
    const fondFixe = { background: 'var(--panel-bg, #13120F)' }
    const voile = <span aria-hidden className="absolute inset-0 -z-10 bg-panel-badge" />

    return (
        <div className="space-y-5">
            <div className={`${carte} p-5 flex flex-wrap items-start justify-between gap-4`}>
                <div className="space-y-2 max-w-prose">
                    <p className="text-sm text-panel-text text-pretty">
                        <T>Chaque case montre les places vendues sur les places disponibles. Comptées : pré-réservations, réservations en attente de paiement dans le délai, réservations payées.</T>
                    </p>
                    <ul className="flex flex-wrap gap-x-5 gap-y-2 text-[13px] text-panel-text" aria-label={t('Légende')}>
                        {(['libre', 'presque', 'complet'] as const).map(etat => (
                            <li key={etat} className="flex items-center gap-2">
                                <span className={`grid place-items-center w-6 h-5 rounded text-panel-heading ${STYLE_ETAT[etat]}`}><IconeEtat etat={etat} taille={10} /></span>
                                {etat === 'libre' ? t('Libre') : etat === 'presque' ? t('Presque plein : il reste 20 % des places ou moins') : t('Complet : le client voit « Complet »')}
                            </li>
                        ))}
                    </ul>
                </div>
                <button onClick={onActualiser} className={boutonDiscret}><T>Actualiser</T></button>
            </div>

            <section className={`${carte} p-5`}>
                <h2 className="text-sm font-medium flex items-center gap-2 mb-3"><Bed size={16} className="text-panel-muted" aria-hidden /> <T>Logements : unités vendues par nuit</T></h2>
                {!g.logements.length ? (
                    <div className="flex flex-wrap items-center gap-3 text-sm text-panel-text">
                        <T>Aucun logement saisi.</T>
                        <button onClick={() => onOuvrir('logements')} className={boutonDiscret}><Plus size={13} /> <T>Ajouter un logement</T></button>
                    </div>
                ) : (
                    <div className="relative overflow-x-auto -mx-2 rounded-lg focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#34d399]" tabIndex={0} role="region"
                        aria-label={t('Logements, unités vendues par nuit : faites défiler avec les flèches')}>
                        <table className="w-full text-xs border-separate border-spacing-0">
                            <caption className="sr-only">{t('Unités vendues sur unités louées, nuit par nuit (date du soir)')}</caption>
                            <thead>
                                <tr className="text-panel-text text-xs">
                                    <th scope="col" className={`${enTete} font-medium`} style={fondFixe}>{voile}<T>Logement</T></th>
                                    {g.nuits.map(n => <th key={n} scope="col" className="px-1 py-2 text-center whitespace-nowrap font-medium">{dateCourte(n)}</th>)}
                                </tr>
                            </thead>
                            <tbody>
                                {g.logements.map(l => (
                                    <tr key={l.id}>
                                        <th scope="row" className={`${enTete} font-medium text-panel-heading`} style={fondFixe}>{voile}
                                            <span className="block truncate" title={l.nom}>{l.nom}</span>
                                            {!l.actif && <span className="text-xs font-medium text-panel-text"><T>Pas en vente</T></span>}
                                        </th>
                                        {l.cases.map(c => <CelluleRemplissage key={c.jour} c={c} unite="unités" />)}
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                )}
            </section>

            <section className={`${carte} p-5`}>
                <h2 className="text-sm font-medium flex items-center gap-2 mb-1"><Bus size={16} className="text-panel-muted" aria-hidden /> <T>Navettes : places vendues par jour</T></h2>
                <p className="text-[13px] text-panel-text mb-3"><T>Les places se vendent par circuit ; sous chaque circuit, une ligne par départ (heure, sens), puis les places de chaque bus ce jour-là. Pour un circuit à départs, la ligne du circuit montre les allers et les retours à part.</T></p>
                {!g.circuits.length ? (
                    <div className="flex flex-wrap items-center gap-3 text-sm text-panel-text">
                        <T>Aucun circuit saisi.</T>
                        <button onClick={() => onOuvrir('navettes')} className={boutonDiscret}><Plus size={13} /> <T>Ajouter un circuit</T></button>
                    </div>
                ) : (
                    <div className="relative overflow-x-auto -mx-2 rounded-lg focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#34d399]" tabIndex={0} role="region"
                        aria-label={t('Navettes, places vendues par jour : faites défiler avec les flèches')}>
                        <table className="w-full text-xs border-separate border-spacing-0">
                            <caption className="sr-only">{t('Places vendues sur places du jour, par circuit, puis places de chaque bus')}</caption>
                            <thead>
                                <tr className="text-panel-text text-xs">
                                    <th scope="col" className={`${enTete} font-medium`} style={fondFixe}>{voile}<T>Circuit et bus</T></th>
                                    {g.jours.map(j => <th key={j} scope="col" className="px-1 py-2 text-center whitespace-nowrap font-medium">{dateCourte(j)}</th>)}
                                </tr>
                            </thead>
                            <tbody>
                                {g.circuits.map(c => (
                                    <Fragment key={c.id}>
                                    <tr>
                                        <th scope="row" className={`${enTete} font-medium text-panel-heading border-t border-panel-border`} style={fondFixe}>{voile}
                                            <span className="block truncate" title={c.nom}>{c.nom}</span>
                                            {!c.actif && <span className="text-xs font-medium text-panel-text"><T>Pas en vente</T></span>}
                                        </th>
                                        {c.departs.length
                                            ? c.parSens.map((x, i) => <CelluleSens key={g.jours[i]} x={c.cases[i] ? x : undefined} />)
                                            : c.cases.map((x, i) => <CelluleRemplissage key={g.jours[i]} c={x} unite="places" />)}
                                    </tr>
                                    {c.departs.map(dep => (
                                        <tr key={dep.id}>
                                            <th scope="row" className={`${enTete} pl-8 font-medium text-panel-text`} style={fondFixe}>{voile}
                                                <span className="flex items-center gap-1.5 min-w-0">
                                                    <span className="font-medium tabular-nums text-panel-heading">{dep.heure}</span>
                                                    <span className="truncate">{t(LIBELLES_SENS[dep.sens])}{dep.bus ? ` · ${dep.bus}` : ''}</span>
                                                </span>
                                            </th>
                                            {dep.cases.map((x, i) => <CelluleRemplissage key={g.jours[i]} c={x} unite="places" />)}
                                        </tr>
                                    ))}
                                    {c.bus.map(b => (
                                        <tr key={b.id} className="text-panel-text">
                                            <th scope="row" className={`${enTete} pl-8 font-medium`} style={fondFixe}>{voile}
                                                <span className="flex items-center gap-1.5 min-w-0">
                                                    <Bus size={12} className="shrink-0" aria-hidden />
                                                    <span className="truncate" title={b.nom}>{b.nom}</span>
                                                    {!b.actif && <span className="text-xs text-panel-text shrink-0"><T>hors service</T></span>}
                                                </span>
                                            </th>
                                            {b.places.map((p, i) => (
                                                <td key={g.jours[i]} className="px-1 py-1 text-center tabular-nums">
                                                    {p ? accord(t, p, '1 place', '{n} places') : <><span aria-hidden>–</span><span className="sr-only">{t('ne roule pas')}</span></>}
                                                </td>
                                            ))}
                                        </tr>
                                    ))}
                                    </Fragment>
                                ))}
                            </tbody>
                        </table>
                    </div>
                )}
            </section>
        </div>
    )
}

// ─── Offre ────────────────────────────────────────────────────

interface ActionsOffre {
    onOuvrir: (table: TableOffre, ligne?: { id: string }) => void
    onBasculer: (table: TableOffre, id: string, actif: boolean) => void
    onSupprimer: (table: TableOffre, id: string) => void
}

/** Interrupteur à libellé visible (« En vente », « En service ») : un vrai bouton à bascule, pas un œil d'aperçu. */
function Interrupteur({ actif, libelle, nom, onBasculer }: { actif: boolean; libelle: string; nom: string; onBasculer: () => void }) {
    const { t } = useTranslation()
    return (
        <button type="button" role="switch" aria-checked={actif} onClick={onBasculer}
            aria-label={`${t(libelle)} : ${nom}`}
            className="inline-flex min-h-9 shrink-0 items-center gap-2 rounded-lg px-2 text-[13px] font-medium text-panel-text hover:bg-panel-hover cursor-pointer">
            <span aria-hidden className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors duration-150 ${actif ? 'bg-panel-action' : 'bg-panel-active'}`}>
                <span className={`h-4 w-4 rounded-full bg-white shadow-sm transition-transform duration-150 ${actif ? 'translate-x-[18px]' : 'translate-x-0.5'}`} />
            </span>
            {t(libelle)}
        </button>
    )
}

/** Libellé de l'état « actif » selon la table : un bus est en service, un départ proposé, le reste en vente. */
const ETAT_ACTIF: Partial<Record<TableOffre, [string, string]>> = { vehicules: ['En service', 'Hors service'], departs: ['Proposé au client', 'Non proposé'] }
const etatActif = (table: TableOffre) => ETAT_ACTIF[table] ?? ['En vente', 'Pas en vente']

function LigneOffre({ table, ligne, titre, details, interne, vignette, actions }: {
    table: TableOffre
    ligne: { id: string; actif: boolean }
    titre: string
    details: string[]
    interne?: string
    /** Photo de couverture (logements) : null = aucune photo. */
    vignette?: string | null
    actions: ActionsOffre
}) {
    const { t } = useTranslation()
    const [oui, non] = etatActif(table)
    return (
        <div className="flex flex-wrap sm:flex-nowrap items-start gap-3 p-3 rounded-xl bg-panel-surface border border-panel-border">
            {vignette !== undefined && (
                <div className="relative w-16 h-12 shrink-0 overflow-hidden rounded-lg bg-panel-badge grid place-items-center text-panel-muted">
                    {vignette
                        ? <Image src={vignette} alt="" fill unoptimized sizes="64px" className="object-cover outline outline-1 -outline-offset-1 outline-white/10" />
                        : <ImageSquare size={18} aria-hidden />}
                </div>
            )}
            <div className="flex-1 min-w-[12rem]">
                <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-sm font-medium text-panel-heading">{titre}</span>
                    {!ligne.actif && <span className="text-xs font-medium px-2 py-0.5 rounded-md bg-panel-badge text-panel-text">{t(non)}</span>}
                </div>
                {details.filter(Boolean).map((d, i) => <div key={i} className="text-[13px] text-panel-text mt-0.5">{d}</div>)}
                {interne && <div className="text-[13px] text-panel-heading mt-0.5"><T>Interne</T> : {interne}</div>}
            </div>
            <div className="flex items-center gap-1 ml-auto">
                <Interrupteur actif={ligne.actif} libelle={oui} nom={titre} onBasculer={() => actions.onBasculer(table, ligne.id, !ligne.actif)} />
                <button onClick={() => actions.onOuvrir(table, ligne)} className={`${boutonIcone} hover:text-panel-heading`} title={t('Modifier')} aria-label={t('Modifier {nom}', { nom: titre })}>
                    <PencilSimple size={15} />
                </button>
                <button onClick={() => actions.onSupprimer(table, ligne.id)} className={`${boutonIcone} hover:text-panel-retard hover:bg-panel-hover`} title={t('Supprimer')} aria-label={t('Supprimer {nom}', { nom: titre })}>
                    <Trash size={15} />
                </button>
            </div>
        </div>
    )
}

function SectionOffre({ table, titre, vide, nombre, onAjouter, children }: {
    table: TableOffre; titre: string; vide: string; nombre: number; onAjouter: (table: TableOffre) => void; children: React.ReactNode
}) {
    const { t } = useTranslation()
    return (
        <div className={`${carte} p-5`}>
            <div className="flex items-center justify-between gap-3 mb-3">
                <h2 className="text-sm font-medium">{t(titre)} <span className="text-panel-text font-normal tabular-nums">({nombre})</span></h2>
                <button onClick={() => onAjouter(table)} className={boutonDiscret}><Plus size={13} /> <T>Ajouter</T></button>
            </div>
            {nombre ? <div className="space-y-2">{children}</div> : <p className="text-sm text-panel-text text-pretty">{t(vide)}</p>}
        </div>
    )
}

function OffreVue({ offre, onDupliquer, ...actions }: { offre: Offre; onDupliquer: () => void } & ActionsOffre) {
    const { t } = useTranslation()
    const { evenement: ev, logements, forfaits, options, navettes } = offre.catalogue
    const vehicules = offre.catalogue.vehicules ?? []
    const d = ev.devise
    const interrupteurs: [boolean, string][] = [
        [ev.publie, 'Offre visible sur le site'],
        [ev.preresa_active, 'Pré-réservations ouvertes'],
        [ev.paiement_actif, 'Paiement en ligne ouvert'],
        [ev.nuits_a_la_carte, 'Nuits à la carte ouvertes'],
    ]

    return (
        <div className="space-y-5">
            <div className={`${carte} p-5`}>
                <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                        <h2 className="text-lg font-medium text-panel-heading text-balance">{ev.titre}</h2>
                        <p className="text-[13px] text-panel-text mt-1">
                            {[ev.lieu, `${dateCourte(ev.date_debut)} → ${dateCourte(ev.date_fin)}`, `/${ev.slug}`, ev.devise].filter(Boolean).join(' · ')}
                        </p>
                        {(ev.location_debut || ev.location_fin) && (
                            <p className="text-[13px] text-panel-text mt-1">
                                {t('Location des appartements : {du} → {au}', { du: dateCourte(periodeLocation(ev).debut), au: dateCourte(periodeLocation(ev).fin) })}
                            </p>
                        )}
                        <div className="flex flex-wrap gap-2 mt-3">
                            {interrupteurs.map(([actif, libelle]) => (
                                <span key={libelle} className={`inline-flex items-center gap-1 text-xs font-medium px-2.5 py-1 rounded-md ${actif ? 'bg-panel-accent-soft text-panel-heading' : 'bg-panel-badge text-panel-text'}`}>
                                    {actif ? <CheckCircle size={11} weight="fill" aria-hidden /> : <X size={11} weight="bold" aria-hidden />}
                                    <span className="sr-only">{actif ? t('Oui') : t('Non')} : </span>{t(libelle)}
                                </span>
                            ))}
                        </div>
                        {!ev.conditions_annulation && <p className="text-[13px] text-panel-heading mt-3"><T>Conditions d’annulation à écrire avant d’ouvrir les paiements.</T></p>}
                        {!ev.telephone_permanence && <p className="text-[13px] text-panel-heading mt-1"><T>Numéro de permanence à saisir.</T></p>}
                        {ev.paiement_actif && !(Number(ev.delai_paiement_minutes) > 0) && (
                            <p className="text-[13px] text-panel-heading mt-1"><T>Délai pour payer à saisir : sans lui, le paiement en ligne reste fermé.</T></p>
                        )}
                    </div>
                    <div className="flex flex-wrap gap-1">
                        <button onClick={() => actions.onOuvrir('evenements', ev)} className={boutonDiscret}><PencilSimple size={13} /> <T>Modifier</T></button>
                        <button onClick={onDupliquer} className={boutonDiscret} title={t('Copier logements, forfaits, options, circuits et bus vers une nouvelle occasion')}>
                            <Copy size={13} /> <T>Dupliquer</T>
                        </button>
                        <button onClick={() => actions.onSupprimer('evenements', ev.id)} className={`${boutonIcone} hover:text-panel-retard hover:bg-panel-hover`} title={t('Supprimer')} aria-label={t('Supprimer l’événement')}>
                            <Trash size={15} />
                        </button>
                    </div>
                </div>
            </div>

            <SectionOffre table="logements" titre="Logements (blocs loués)" vide="Aucun logement saisi. Ajoutez chaque bloc loué : site, type, capacité, nombre d’unités, prix et coûts." nombre={logements.length} onAjouter={actions.onOuvrir}>
                {logements.map(l => (
                    <LigneOffre key={l.id} table="logements" ligne={l} actions={actions}
                        titre={nomLogement(l)}
                        vignette={l.photos?.[0] ?? null}
                        details={[
                            [accord(t, l.capacite_personnes, '1 personne par unité', '{n} personnes par unité'), accord(t, l.nombre_unites, '1 unité', '{n} unités'), t('{p} par nuit', { p: montant(l.prix_nuit, d) })].join(' · '),
                            [
                                Number(l.prix_semaine) > 0 ? t('{p} les 7 nuits', { p: montant(Number(l.prix_semaine), d) }) : '',
                                Number(l.prix_mois) > 0 ? t('{p} les 30 nuits', { p: montant(Number(l.prix_mois), d) }) : '',
                                Number(l.nuits_min) > 1 ? t('{n} nuits minimum', { n: Number(l.nuits_min) }) : '',
                            ].filter(Boolean).join(' · '),
                            [
                                l.chambres != null ? accord(t, l.chambres, '1 chambre', '{n} chambres') : '',
                                l.salles_de_bain != null ? accord(t, l.salles_de_bain, '1 salle de bain', '{n} salles de bain') : '',
                                l.surface_m2 != null ? `${l.surface_m2} m²` : '',
                            ].filter(Boolean).join(' · '),
                            l.temps_trajet,
                            l.photos?.length ? accord(t, l.photos.length, '1 photo', '{n} photos') : t('Aucune photo'),
                        ]}
                        interne={t('bloc {b} · ameublement {a}', { b: montant(l.cout_bloc, d), a: montant(l.cout_ameublement, d) })}
                    />
                ))}
            </SectionOffre>

            <SectionOffre table="forfaits" titre="Forfaits de séjour" vide="Aucun forfait saisi (séjour complet, temps forts…)." nombre={forfaits.length} onAjouter={actions.onOuvrir}>
                {forfaits.map(f => (
                    <LigneOffre key={f.id} table="forfaits" ligne={f} actions={actions}
                        titre={f.libelle}
                        details={[`${dateCourte(f.date_arrivee)} → ${dateCourte(f.date_depart)} · ${accord(t, nombreNuits(f.date_arrivee, f.date_depart), '1 nuit', '{n} nuits')}`]}
                    />
                ))}
            </SectionOffre>

            <SectionOffre table="options" titre="Options" vide="Aucune option saisie (pass navette jour ou séjour, transfert aéroport, pack)." nombre={options.length} onAjouter={actions.onOuvrir}>
                {options.map(o => (
                    <LigneOffre key={o.id} table="options" ligne={o} actions={actions}
                        titre={o.libelle}
                        details={[
                            `${t(LIBELLES_TYPE_OPTION[o.type])} · ${montant(o.prix, d)} ${o.par_personne ? t('par personne') : t('par réservation')}${o.type === 'navette_jour' ? ` ${o.tarif_navette === 'trajet' ? t('et par trajet') : t('et par jour')}` : ''}`,
                            o.capacite == null ? t('Quantité sans limite') : t('Quantité maximale : {n}', { n: o.capacite }),
                            o.type === 'pack' && o.inclut_navette ? t('Inclut la navette') : '',
                        ]}
                    />
                ))}
            </SectionOffre>

            <SectionOffre table="navettes" titre="Circuits de navette" vide="Aucun circuit saisi : circuit, points de prise en charge, horaires, places par jour et coût." nombre={navettes.length} onAjouter={actions.onOuvrir}>
                {navettes.map(n => {
                    const deps = departsCircuit(offre.catalogue.departs, n.id)
                    const jours = placesCircuit(n, ev, vehicules, offre.catalogue.departs)
                    const enService = vehicules.filter(v => v.navette_id === n.id && v.actif).length
                    const nbJours = accord(t, jours.length, '1 jour de service', '{n} jours de service')
                    return (
                        <LigneOffre key={n.id} table="navettes" ligne={n} actions={actions}
                            titre={n.circuit}
                            details={[
                                // Circuit à départs : « 5 départs par jour · 84 places », d'après les départs (jamais les bus additionnés).
                                deps.length
                                    ? `${resumePlaces(jours, true, t)} · ${nbJours}`
                                    : vehicules.some(v => v.navette_id === n.id)
                                        ? `${accord(t, enService, '1 bus en service', '{n} bus en service')} · ${resumePlaces(jours, false, t)} · ${nbJours}`
                                        : `${t('Aucun bus')} · ${t('{p} d’après la fiche', { p: resumePlaces(jours, false, t) })} · ${nbJours}`,
                                deps.length ? t('Départs : {liste}', { liste: deps.map(x => `${x.heure} ${t(LIBELLES_SENS[x.sens]).toLowerCase()}`).join(', ') }) : '',
                                n.points_prise_en_charge?.join(' · '),
                                deps.length ? '' : n.horaires?.join(' · '),
                            ]}
                            interne={[t('{c} par jour', { c: montant(n.cout_jour, d) }), n.transporteur].filter(Boolean).join(' · ')}
                        />
                    )
                })}
            </SectionOffre>

            <SectionOffre table="vehicules" titre="Bus (places par circuit)" vide="Aucun bus saisi : ajoutez chaque bus avec son circuit et son nombre de places. Ses places s’additionnent ; quand elles sont toutes vendues, le circuit s’affiche « Complet » au client." nombre={vehicules.length} onAjouter={actions.onOuvrir}>
                {vehicules.map(v => (
                    <LigneOffre key={v.id} table="vehicules" ligne={v} actions={actions}
                        titre={`${v.nom} · ${navettes.find(n => n.id === v.navette_id)?.circuit ?? t('circuit supprimé')}`}
                        details={[
                            accord(t, v.places, '1 place', '{n} places'),
                            v.jours?.length ? v.jours.map(dateCourte).join(', ') : t('Tous les jours du circuit'),
                        ]}
                        interne={v.immatriculation}
                    />
                ))}
            </SectionOffre>
        </div>
    )
}

// ─── Saisie : galerie de photos ───────────────────────────────

interface EnvoiPhoto { cle: number; nom: string; progression: number; erreur: string }

/** Envoi d'une photo par /api/upload/event, avec la progression (fetch ne la donne pas). */
function envoyerPhoto(fichier: File, progression: (p: number) => void, coupure: string): Promise<string> {
    return new Promise((resoudre, rejeter) => {
        const xhr = new XMLHttpRequest()
        xhr.open('POST', '/api/upload/event')
        xhr.responseType = 'json'
        xhr.upload.onprogress = e => { if (e.lengthComputable) progression(Math.round((e.loaded / e.total) * 100)) }
        xhr.onload = () => {
            const j = (xhr.response ?? {}) as { url?: string; error?: string }
            if (xhr.status >= 200 && xhr.status < 300 && j.url) resoudre(j.url)
            else rejeter(new Error(j.error || `HTTP ${xhr.status}`))
        }
        xhr.onerror = () => rejeter(new Error(coupure))
        const fd = new FormData()
        fd.append('file', fichier)
        fd.append('type', 'gallery')
        xhr.send(fd)
    })
}

function GaleriePhotos({ photos, setPhotos, onEnvoi, nom, sansPhoto }: {
    photos: string[]
    setPhotos: (f: (p: string[]) => string[]) => void
    /** Vrai tant qu'un envoi est en cours : le formulaire ne s'enregistre ni ne se ferme. */
    onEnvoi: (enCours: boolean) => void
    nom: string
    /** Ce que voit le client quand il n'y a aucune photo (diffère entre un logement et un bus). */
    sansPhoto: string
}) {
    const { t } = useTranslation()
    const [envois, setEnvois] = useState<EnvoiPhoto[]>([])
    const [glisse, setGlisse] = useState<number | null>(null)
    const [survol, setSurvol] = useState<number | null>(null)
    const [fichiersAuDessus, setFichiersAuDessus] = useState(false)
    const [apercu, setApercu] = useState<number | null>(null)
    const [annonce, setAnnonce] = useState('')
    const entree = useRef<HTMLInputElement>(null)
    const galerie = useRef<HTMLUListElement>(null)
    const fileAttente = useRef<Promise<void>>(Promise.resolve())
    const compteur = useRef(0)
    const enAttente = useRef(0)

    const focusApres = useRef<{ url: string; action: string } | null>(null)

    // Le déplacement d'un nœud lui fait perdre le focus : on le rend après le rendu, au même bouton de la même photo.
    useEffect(() => {
        const cible = focusApres.current
        if (!cible) return
        focusApres.current = null
        const tuile = Array.from(galerie.current?.querySelectorAll<HTMLElement>('[data-photo]') ?? []).find(x => x.dataset.photo === cible.url)
        const bouton = tuile?.querySelector<HTMLButtonElement>(`[data-action="${cible.action}"]:not([disabled])`)
        ;(bouton ?? tuile?.querySelector<HTMLButtonElement>('[data-action="voir"]'))?.focus()
    }, [photos])

    const majEnvoi = (cle: number, patch: Partial<EnvoiPhoto>) => setEnvois(l => l.map(e => (e.cle === cle ? { ...e, ...patch } : e)))

    const ajouterFichiers = (liste: FileList | File[]) => {
        const fichiers = Array.from(liste)
        let place = LISTE_MAX - photos.length - enAttente.current
        const nouveaux: EnvoiPhoto[] = []
        for (const f of fichiers) {
            const cle = ++compteur.current
            const refus = erreurPhoto(f)
            if (refus || place <= 0) {
                nouveaux.push({ cle, nom: f.name, progression: 0, erreur: refus ? t(refus, { mo: TAILLE_MAX_IMAGE_EVENEMENT_MO }) : t('{n} photos au plus.', { n: LISTE_MAX }) })
                continue
            }
            place--
            enAttente.current++
            nouveaux.push({ cle, nom: f.name, progression: 0, erreur: '' })
            // Une photo après l'autre : l'ordre d'arrivée suit l'ordre choisi, et une connexion lente n'est pas saturée.
            fileAttente.current = fileAttente.current.then(async () => {
                try {
                    const url = await envoyerPhoto(f, p => majEnvoi(cle, { progression: p }), t('Connexion interrompue : photo non envoyée.'))
                    setPhotos(p => [...p, url])
                    setEnvois(l => l.filter(e => e.cle !== cle))
                    setAnnonce(t('Photo « {nom} » ajoutée.', { nom: f.name }))
                } catch (e) {
                    majEnvoi(cle, { erreur: e instanceof Error && e.message ? e.message : t('Envoi impossible.') })
                } finally {
                    enAttente.current--
                    if (!enAttente.current) onEnvoi(false)
                }
            })
        }
        if (enAttente.current) onEnvoi(true)
        setEnvois(l => [...l, ...nouveaux])
    }

    /** Déplace une photo ; `action` : bouton qui reprend le focus ensuite (clavier). */
    const deplacerPhoto = (de: number, vers: number, action?: string) => {
        if (action) focusApres.current = { url: photos[de], action }
        setPhotos(p => deplacer(p, de, vers))
        setAnnonce(vers === 0 ? t('Photo mise en couverture.') : t('Photo déplacée en position {n} sur {total}.', { n: vers + 1, total: photos.length }))
    }

    const retirer = (i: number) => {
        setPhotos(p => p.filter((_, k) => k !== i))
        setAnnonce(t('Photo retirée. Enregistrez pour confirmer.'))
    }

    const finGlisse = () => { setGlisse(null); setSurvol(null) }
    const avecFichiers = (e: React.DragEvent) => e.dataTransfer.types.includes('Files')

    return (
        <div>
            <ul ref={galerie} className="grid grid-cols-2 sm:grid-cols-3 gap-3"
                onDragOver={e => { if (avecFichiers(e)) { e.preventDefault(); setFichiersAuDessus(true) } }}
                onDragLeave={e => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setFichiersAuDessus(false) }}
                onDrop={e => { if (avecFichiers(e)) { e.preventDefault(); setFichiersAuDessus(false); ajouterFichiers(e.dataTransfer.files) } }}>
                {photos.map((url, i) => (
                    <li key={url} data-photo={url} draggable
                        onDragStart={e => { setGlisse(i); e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', String(i)) }}
                        onDragOver={e => { if (glisse !== null) { e.preventDefault(); e.dataTransfer.dropEffect = 'move'; if (survol !== i) setSurvol(i) } }}
                        onDrop={e => { if (glisse !== null) { e.preventDefault(); e.stopPropagation(); deplacerPhoto(glisse, i) } finGlisse() }}
                        onDragEnd={finGlisse}
                        className={`overflow-hidden rounded-xl border bg-panel-badge cursor-grab active:cursor-grabbing transition-[opacity,border-color,box-shadow] duration-150 ${glisse === i ? 'opacity-40' : ''} ${survol === i && glisse !== null && glisse !== i ? 'border-panel-accent shadow-[0_8px_20px_rgba(0,0,0,0.35)]' : 'border-panel-border'}`}>
                        <button type="button" data-action="voir" onClick={() => setApercu(i)}
                            className="relative block w-full aspect-[4/3] cursor-zoom-in focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[#FCD116]"
                            aria-label={i === 0 ? t('Voir en grand la photo de couverture') : t('Voir en grand la photo {n}', { n: i + 1 })}>
                            <Image src={url} alt="" fill unoptimized draggable={false} sizes="(min-width: 640px) 200px, 50vw" className="object-cover outline outline-1 -outline-offset-1 outline-white/10" />
                            {i === 0 ? (
                                <span className="absolute left-2 top-2 inline-flex items-center gap-1 rounded-md bg-panel-action px-2 py-0.5 text-xs font-medium text-panel-on-action">
                                    <Star size={11} weight="fill" aria-hidden /> <T>Couverture</T>
                                </span>
                            ) : (
                                <span className="absolute left-2 top-2 rounded-md bg-panel-active px-2 py-0.5 text-xs font-medium text-gray-900 tabular-nums" aria-hidden>{i + 1}</span>
                            )}
                        </button>
                        <div className="flex items-center justify-between gap-1 p-1.5">
                            <div className="flex gap-0.5">
                                <button type="button" data-action="gauche" disabled={i === 0} onClick={() => deplacerPhoto(i, i - 1, 'gauche')} className={boutonIcone}
                                    title={t('Avancer')} aria-label={t('Avancer la photo {n} d’un rang', { n: i + 1 })}><CaretLeft size={14} /></button>
                                <button type="button" data-action="droite" disabled={i === photos.length - 1} onClick={() => deplacerPhoto(i, i + 1, 'droite')} className={boutonIcone}
                                    title={t('Reculer')} aria-label={t('Reculer la photo {n} d’un rang', { n: i + 1 })}><CaretRight size={14} /></button>
                                {i > 0 && (
                                    <button type="button" data-action="couverture" onClick={() => deplacerPhoto(i, 0, 'voir')} className={boutonIcone}
                                        title={t('Mettre en couverture')} aria-label={t('Mettre la photo {n} en couverture', { n: i + 1 })}><Star size={14} /></button>
                                )}
                            </div>
                            <button type="button" onClick={() => retirer(i)} className={`${boutonIcone} hover:text-panel-retard hover:bg-panel-hover`}
                                title={t('Retirer')} aria-label={t('Retirer la photo {n}', { n: i + 1 })}><Trash size={14} /></button>
                        </div>
                    </li>
                ))}
                <li>
                    <button type="button" onClick={() => entree.current?.click()} disabled={photos.length >= LISTE_MAX}
                        className={`flex w-full aspect-[4/3] flex-col items-center justify-center gap-1.5 rounded-xl border border-dashed px-3 text-center transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${fichiersAuDessus ? 'border-panel-accent bg-panel-surface text-panel-heading' : 'border-panel-border text-panel-text hover:text-panel-heading hover:border-panel-border-strong'}`}>
                        <UploadSimple size={20} aria-hidden />
                        <span className="text-[13px] font-medium"><T>Ajouter des photos</T></span>
                        <span className="text-xs text-panel-text"><T>ou glissez-les ici</T></span>
                    </button>
                    <input ref={entree} type="file" multiple accept="image/jpeg,image/png,image/webp,image/gif" className="sr-only" tabIndex={-1} aria-hidden
                        onChange={e => { if (e.target.files?.length) ajouterFichiers(e.target.files); e.currentTarget.value = '' }} />
                </li>
            </ul>

            <p className="mt-2 text-xs leading-snug text-panel-text text-pretty">
                {t('JPG, PNG, WebP ou GIF, {mo} Mo au plus par photo. La première photo est la couverture vue par le client. Glissez une photo, ou utilisez ses flèches, pour changer l’ordre.', { mo: TAILLE_MAX_IMAGE_EVENEMENT_MO })}
                {!photos.length && <> {t(sansPhoto)}</>}
            </p>

            {envois.length > 0 && (
                <ul className="mt-3 space-y-2" aria-label={t('Envois de photos')}>
                    {envois.map(e => (
                        <li key={e.cle} className="rounded-lg bg-panel-badge px-3 py-2">
                            <div className="flex items-center gap-2 text-xs">
                                {e.erreur ? <Warning size={14} className="text-panel-retard shrink-0" aria-hidden /> : <CircleNotch size={14} className="animate-spin text-panel-accent shrink-0" aria-hidden />}
                                <span className="flex-1 min-w-0 truncate font-medium text-panel-text" title={e.nom}>{e.nom}</span>
                                {e.erreur
                                    ? <button type="button" onClick={() => setEnvois(l => l.filter(x => x.cle !== e.cle))} className={boutonIcone} aria-label={t('Masquer cette erreur')}><X size={12} /></button>
                                    : <span className="tabular-nums text-panel-text">{e.progression}&#8239;%</span>}
                            </div>
                            {e.erreur
                                ? <p className="mt-1 text-xs font-medium text-panel-retard" role="alert">{e.erreur}</p>
                                : (
                                    <div className="mt-1.5 h-1 rounded-full bg-panel-badge overflow-hidden" role="progressbar" aria-label={t('Envoi de {nom}', { nom: e.nom })}
                                        aria-valuemin={0} aria-valuemax={100} aria-valuenow={e.progression}>
                                        <div className="h-full rounded-full bg-panel-action transition-[width] duration-200 ease-out" style={{ width: `${e.progression}%` }} />
                                    </div>
                                )}
                        </li>
                    ))}
                </ul>
            )}

            <p className="sr-only" aria-live="polite">{annonce}</p>

            {apercu !== null && photos[apercu] && (
                <ApercuPhoto photos={photos} index={apercu} nom={nom} onIndex={setApercu} onFermer={() => setApercu(null)} />
            )}
        </div>
    )
}

function ApercuPhoto({ photos, index, nom, onIndex, onFermer }: {
    photos: string[]; index: number; nom: string; onIndex: (i: number) => void; onFermer: () => void
}) {
    const { t } = useTranslation()
    const fermer = useRef<HTMLButtonElement>(null)
    useEffect(() => {
        const avant = document.activeElement instanceof HTMLElement ? document.activeElement : null
        fermer.current?.focus()
        return () => avant?.focus()
    }, [])
    const position = index === 0 ? t('Photo de couverture, 1 sur {total}', { total: photos.length }) : t('Photo {n} sur {total}', { n: index + 1, total: photos.length })

    return (
        <div role="dialog" aria-modal="true" aria-label={position} className="fixed inset-0 z-[60] flex flex-col gap-3 bg-[var(--panel-overlay)] p-4 text-panel-heading"
            onClick={e => e.stopPropagation()}
            onKeyDown={e => {
                if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); onFermer() }
                else if (e.key === 'ArrowLeft' && index > 0) onIndex(index - 1)
                else if (e.key === 'ArrowRight' && index < photos.length - 1) onIndex(index + 1)
                else garderFocus(e)
            }}>
            <div className="flex items-center justify-between gap-3">
                <p className="text-sm font-medium">{position}</p>
                <button ref={fermer} type="button" onClick={onFermer} className="grid place-items-center w-10 h-10 rounded-xl bg-panel-active hover:bg-panel-hover cursor-pointer" aria-label={t('Fermer l’aperçu')}><X size={18} /></button>
            </div>
            <div className="relative flex-1">
                <Image src={photos[index]} alt={t('{nom}, photo {n} sur {total}', { nom, n: index + 1, total: photos.length })} fill unoptimized sizes="100vw" className="object-contain" />
            </div>
            <div className="flex justify-center gap-2">
                <button type="button" disabled={index === 0} onClick={() => onIndex(index - 1)} className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-panel-active hover:bg-panel-hover text-[13px] font-medium cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed">
                    <CaretLeft size={14} aria-hidden /> <T>Précédente</T>
                </button>
                <button type="button" disabled={index === photos.length - 1} onClick={() => onIndex(index + 1)} className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-panel-active hover:bg-panel-hover text-[13px] font-medium cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed">
                    <T>Suivante</T> <CaretRight size={14} aria-hidden />
                </button>
            </div>
        </div>
    )
}

// ─── Saisie : puces (équipements) ─────────────────────────────

function ChampPuces({ id, valeur, onChange, decritPar, suggestions = [] }: {
    id: string; valeur: string[]; onChange: (v: string[]) => void; decritPar: string
    /** Propositions en un clic (interface seulement : rien n'est imposé). */
    suggestions?: readonly string[]
}) {
    const { t } = useTranslation()
    const [saisie, setSaisie] = useState('')
    const ajouter = () => {
        if (!saisie.trim()) return
        onChange(ajouterPuces(valeur, saisie))
        setSaisie('')
    }
    const restantes = suggestions.filter(s => !valeur.some(x => x.toLowerCase() === s.toLowerCase()))

    return (
        <div>
            {valeur.length > 0 && (
                <ul className="flex flex-wrap gap-1.5 mb-2">
                    {valeur.map(p => (
                        <li key={p} className="inline-flex items-center gap-1 rounded-full bg-panel-badge border border-panel-border py-0.5 pl-3 pr-0.5 text-[13px] font-medium text-panel-text">
                            <span className="max-w-[16rem] truncate" title={p}>{p}</span>
                            <button type="button" onClick={() => onChange(valeur.filter(x => x !== p))} className="grid place-items-center w-7 h-7 rounded-full text-panel-text hover:text-panel-heading hover:bg-panel-hover cursor-pointer"
                                aria-label={t('Retirer « {p} »', { p })}><X size={12} /></button>
                        </li>
                    ))}
                </ul>
            )}
            <div className="flex gap-2">
                <input id={id} value={saisie} maxLength={100} onChange={e => setSaisie(e.target.value)} onBlur={ajouter}
                    onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); ajouter() } }}
                    placeholder={t('Un équipement, puis entrée')} aria-describedby={decritPar} className={champ} />
                <button type="button" onClick={ajouter} disabled={!saisie.trim()} className={`${boutonDiscret} shrink-0`}><Plus size={13} /> <T>Ajouter</T></button>
            </div>
            {restantes.length > 0 && (
                <div className="mt-2" role="group" aria-label={t('Suggestions en un clic')}>
                    <p className="text-xs text-panel-text mb-1.5"><T>Suggestions, en un clic (rien n’est ajouté sans vous) :</T></p>
                    <div className="flex flex-wrap gap-1.5">
                        {restantes.map(s => (
                            <button key={s} type="button" onClick={() => onChange(ajouterPuces(valeur, s))}
                                className="inline-flex min-h-8 items-center gap-1 rounded-full border border-dashed border-panel-border-strong px-3 text-[13px] font-medium text-panel-text hover:border-panel-accent hover:text-panel-heading cursor-pointer">
                                <Plus size={11} aria-hidden /> {t(s)}
                            </button>
                        ))}
                    </div>
                </div>
            )}
        </div>
    )
}

// ─── Saisie : places d'un circuit ─────────────────────────────

/**
 * Formulaire d'un bus : places du circuit, jour par jour, une fois ce bus
 * enregistré. Circuit à départs : les places viennent des départs, et un
 * bus ne compte qu'une fois affecté à des départs.
 */
function CapaciteCircuit({ catalogue, evenement, edition, valeurs }: {
    catalogue: CatalogueInterne; evenement: SejourEvenement; edition: Edition; valeurs: Record<string, Valeur>
}) {
    const { t } = useTranslation()
    const nav = catalogue.navettes.find(n => n.id === valeurs.navette_id)
    if (!nav) return <p className="text-[13px] text-panel-text"><T>Choisissez un circuit pour voir ses places.</T></p>
    const departs = catalogue.departs
    const aDeparts = departsCircuit(departs, nav.id).length > 0
    const jours = capaciteAvecBus(nav, evenement, catalogue.vehicules ?? [], {
        id: edition.id,
        navette_id: nav.id,
        places: Number(valeurs.places) || 0,
        jours: Array.isArray(valeurs.jours) ? valeurs.jours : [],
        actif: valeurs.actif !== false,
    }, departs)
    if (!jours.length) return <p className="text-[13px] text-panel-text"><T>Ce circuit ne roule aucun jour de l’occasion.</T></p>
    const parJour = placesCircuit(nav, evenement, catalogue.vehicules, departs)
    const apres = jours.map((j, i) => ({ departs: parJour[i]?.departs ?? 0, places: j.apres }))
    const affecte = !!edition.id && (departs ?? []).some(d => d.navette_id === nav.id && d.vehicule_id === edition.id)

    return (
        <div>
            <p className="text-sm font-medium text-panel-heading">
                {t('« {circuit} » aura {p}.', { circuit: nav.circuit, p: resumePlaces(apres, aDeparts, t) })}
            </p>
            {aDeparts && !affecte && (
                <p className="mt-1 text-[13px] text-panel-text text-pretty">
                    <T>Ce circuit vend ses places par départ : ce bus ne compte qu’une fois affecté à des départs (fenêtre du circuit, « Affecter ce bus à tous les départs »).</T>
                </p>
            )}
            <ul className="mt-2 flex flex-wrap gap-1.5">
                {jours.map(j => (
                    <li key={j.jour} className={`rounded-lg px-2 py-1 text-xs tabular-nums ${j.apres !== j.avant ? 'bg-panel-accent-soft text-panel-heading font-medium' : 'bg-panel-badge text-panel-text'}`}>
                        {dateCourte(j.jour)} · {accord(t, j.apres, '1 place', '{n} places')}
                        {j.apres !== j.avant && <span className="font-normal text-panel-text"> {t('(avant : {p})', { p: j.avant })}</span>}
                    </li>
                ))}
            </ul>
        </div>
    )
}

// ─── Logement : aperçu des prix calculés ──────────────────────

function ApercuTarifs({ valeurs, devise }: { valeurs: Record<string, Valeur>; devise: string }) {
    const { t } = useTranslation()
    const tarifs = { prix_nuit: Number(valeurs.prix_nuit) || 0, prix_semaine: Number(valeurs.prix_semaine) || null, prix_mois: Number(valeurs.prix_mois) || null }
    const journee = valeurs.journee_possible === true && Number(valeurs.prix_journee) > 0 ? Number(valeurs.prix_journee) : 0
    if (!(tarifs.prix_nuit > 0)) return <p className="text-[13px] text-panel-text"><T>Saisissez le prix par nuit pour voir l’aperçu.</T></p>
    const semaineIgnoree = !!tarifs.prix_semaine && tarifs.prix_semaine >= 7 * tarifs.prix_nuit
    const moisIgnore = !!tarifs.prix_mois && prixLogement({ ...tarifs, prix_mois: null }, 30).total <= tarifs.prix_mois

    return (
        <div>
            <p className="text-sm font-medium text-panel-heading"><T>Ce que paiera le client, pour une unité</T></p>
            <ul className="mt-2 grid gap-1.5 text-[13px] tabular-nums text-panel-text">
                {[3, 7, 14].map(n => {
                    const x = prixLogement(tarifs, n)
                    return (
                        <li key={n}>
                            {t('{n} nuits = {p}', { n, p: montant(x.total, devise) })}
                            {x.economie > 0 && <span className="block text-panel-text">{detailTarif(x, t)} · {t('économie {e}', { e: montant(x.economie, devise) })}</span>}
                        </li>
                    )
                })}
                {journee > 0 && <li>{t('1 journée = {p}', { p: montant(journee, devise) })}{valeurs.heures_journee ? <span className="text-panel-text"> · {String(valeurs.heures_journee)}</span> : null}</li>}
            </ul>
            {semaineIgnoree && <p className="mt-2 text-xs text-panel-heading"><T>Le prix pour 7 nuits n’est pas plus bas que 7 nuits à l’unité : il ne sera jamais appliqué.</T></p>}
            {moisIgnore && <p className="mt-1 text-xs text-panel-heading"><T>Le prix pour 30 nuits n’est pas plus bas que les autres tarifs : il ne sera jamais appliqué.</T></p>}
        </div>
    )
}

// ─── Circuit : prix de la navette pour le client ──────────────

/** Le pass navette jour vit dans les options : on le montre (et on l'ouvre) depuis la fiche du circuit. */
function PrixNavette({ catalogue, devise, onOuvrir }: {
    catalogue: CatalogueInterne
    devise: string
    onOuvrir: (table: TableOffre, ligne?: { id: string }, defauts?: Record<string, Valeur>) => void
}) {
    const { t } = useTranslation()
    const id = useId()
    const opt = catalogue.options.find(o => o.type === 'navette_jour')
    return (
        <section className="sm:col-span-2 rounded-xl border border-panel-border p-4" aria-labelledby={id}>
            <div className="flex flex-wrap items-center justify-between gap-3">
                <h4 id={id} className="text-sm font-medium text-panel-heading"><T>Prix pour le client</T></h4>
                <button type="button" onClick={() => (opt ? onOuvrir('options', opt) : onOuvrir('options', undefined, { type: 'navette_jour', actif: true }))} className={boutonDiscret}>
                    {opt ? <><PencilSimple size={13} /> <T>Modifier le prix</T></> : <><Plus size={13} /> <T>Saisir le prix</T></>}
                </button>
            </div>
            {opt ? (
                <p className="mt-2 text-[13px] text-panel-text">
                    <span className="font-medium text-panel-heading">{opt.libelle}</span> : {montant(opt.prix, devise)} {opt.par_personne ? t('par personne') : t('par réservation')}, {t(LIBELLES_TARIF_NAVETTE[opt.tarif_navette ?? 'jour']).toLowerCase()}
                    {!opt.actif && <span className="ml-2 rounded-md bg-panel-badge px-2 py-0.5 text-xs font-medium text-panel-text"><T>Pas en vente</T></span>}
                </p>
            ) : (
                <p className="mt-2 text-[13px] text-panel-heading"><T>Aucun prix de navette : le client ne peut pas réserver la navette seule.</T></p>
            )}
            <p className="mt-1 text-xs text-panel-text"><T>Ce prix vaut pour tous les circuits de l’occasion.</T></p>
        </section>
    )
}

// ─── Circuit : départs (horaires), journée type, bus affecté ──

function SectionDeparts({ circuitId, catalogue, onOuvrir, onCreer, onAffecter }: {
    circuitId: string | undefined
    catalogue: CatalogueInterne | null
    onOuvrir: (table: TableOffre, ligne?: { id: string }, defauts?: Record<string, Valeur>) => void
    onCreer: (lignes: Record<string, unknown>[]) => Promise<void>
    onAffecter: (ids: string[], busId: string) => Promise<void>
}) {
    const { t } = useTranslation()
    const base = useId()
    const [ouvert, setOuvert] = useState(false)
    const [saisie, setSaisie] = useState({ allers: '', retours: '', vehicule_id: '', places: '' })
    const [envoi, setEnvoi] = useState(false)
    const [erreur, setErreur] = useState('')
    const [busAffecte, setBusAffecte] = useState('')
    const [remplacer, setRemplacer] = useState(false)
    const [annonce, setAnnonce] = useState('')
    const departs = [...(catalogue?.departs ?? [])].filter(d => d.navette_id === circuitId)
        .sort((a, b) => a.heure.localeCompare(b.heure) || a.sens.localeCompare(b.sens))
    const bus = (catalogue?.vehicules ?? []).filter(v => v.navette_id === circuitId)
    const nav = catalogue?.navettes.find(n => n.id === circuitId)
    const ev = catalogue?.evenement
    const plan = circuitId ? journeeType(circuitId, saisie, catalogue?.departs ?? []) : { lignes: [], illisibles: [], deja: [] }
    const maj = (cle: keyof typeof saisie, v: string) => setSaisie(s => ({ ...s, [cle]: v }))
    // Ni bus ni places : chaque départ créé aurait 0 place (le client le verrait complet).
    const sansPlaces = !saisie.vehicule_id && !(Number(saisie.places) > 0)
    // Départ sans aucune place sur tous les jours où il roule : marqué en rouge.
    const vide = (d: SejourDepart) => !!nav && !!ev && joursDepart(d, nav, ev).every(j => capaciteDepartJour(d, j, catalogue?.vehicules) === 0)
    const busCible = busAffecte || (bus.length === 1 ? bus[0].id : '')
    const aModifier = circuitId && busCible ? affectationBus(catalogue?.departs, circuitId, busCible, remplacer) : []

    const ouvrirType = () => {
        setOuvert(o => !o)
        // Un seul bus sur le circuit : il est choisi d'avance.
        if (!ouvert && !saisie.vehicule_id && bus.length === 1) maj('vehicule_id', bus[0].id)
    }

    const creer = async () => {
        if (!plan.lignes.length || plan.illisibles.length || sansPlaces) return
        setEnvoi(true)
        setErreur('')
        try {
            await onCreer(plan.lignes)
            setOuvert(false)
            setSaisie({ allers: '', retours: '', vehicule_id: '', places: '' })
        } catch (e) {
            setErreur(e instanceof Error ? e.message : t('Erreur'))
        } finally {
            setEnvoi(false)
        }
    }

    const affecter = async () => {
        if (!aModifier.length || !busCible) return
        setEnvoi(true)
        setErreur('')
        try {
            await onAffecter(aModifier, busCible)
            setAnnonce(accord(t, aModifier.length, '1 départ mis à jour.', '{n} départs mis à jour.'))
        } catch (e) {
            setErreur(e instanceof Error ? e.message : t('Erreur'))
        } finally {
            setEnvoi(false)
        }
    }

    return (
        <section className="sm:col-span-2 rounded-xl border border-panel-border p-4" aria-labelledby={`${base}-titre`}>
            <div className="flex flex-wrap items-center justify-between gap-3">
                <h4 id={`${base}-titre`} className="text-sm font-medium text-panel-heading flex items-center gap-2"><CalendarDots size={15} className="text-panel-text" aria-hidden /> <T>Départs</T></h4>
                {circuitId && (
                    <div className="flex flex-wrap gap-2">
                        <button type="button" onClick={() => onOuvrir('departs', undefined, { navette_id: circuitId })} className={boutonDiscret}><Plus size={13} /> <T>Ajouter un départ</T></button>
                        <button type="button" onClick={ouvrirType} aria-expanded={ouvert} aria-controls={`${base}-type`} className={boutonDiscret}><ListChecks size={13} /> <T>Créer une journée type</T></button>
                    </div>
                )}
            </div>
            {!circuitId ? (
                <p className="mt-2 text-[13px] text-panel-text text-pretty"><T>Enregistrez d’abord le circuit : la fenêtre reste ouverte pour lui ajouter ses départs.</T></p>
            ) : !departs.length ? (
                <>
                    <p className="mt-2 text-[13px] text-panel-text text-pretty"><T>Aucun départ : le client choisit seulement ses jours, et les places se comptent par jour. Ajoutez des départs pour qu’il choisisse son horaire.</T></p>
                    {/* Sans départ, avec des bus : la ligne des places (sans bus, la section Bus la donne déjà). */}
                    {nav && ev && bus.length > 0 && (
                        <p className="mt-3 text-[13px] text-panel-text">
                            {t('Places par jour')} : <span className="font-medium text-panel-heading">{resumePlaces(placesCircuit(nav, ev, catalogue?.vehicules, catalogue?.departs), false, t)}</span>
                        </p>
                    )}
                </>
            ) : (
                <>
                    <ul className="mt-3 space-y-1.5">
                        {departs.map(d => {
                            const b = bus.find(x => x.id === d.vehicule_id)
                            const zero = vide(d)
                            return (
                                <li key={d.id} className={`flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl px-3 py-2 ${zero ? 'bg-panel-badge ring-1 ring-inset ring-panel-border' : 'bg-panel-badge'}`}>
                                    <span className={`shrink-0 rounded-md px-2 py-0.5 text-xs font-medium ${d.sens === 'aller' ? 'bg-panel-accent-soft text-[color:var(--sej-aller)]' : 'bg-panel-badge text-[color:var(--sej-retour)]'}`}>{t(LIBELLES_SENS[d.sens])}</span>
                                    <span className="shrink-0 text-sm font-medium tabular-nums text-panel-heading">{d.heure}</span>
                                    <span className="flex-1 min-w-[10rem] text-[13px] text-panel-text">
                                        {[b ? `${b.nom} · ${accord(t, b.places, '1 place', '{n} places')}` : d.places ? t('{p} places sans bus', { p: d.places }) : t('Aucun bus, aucune place'),
                                            d.jours?.length ? d.jours.map(dateCourte).join(', ') : t('Tous les jours du circuit')].join(' · ')}
                                    </span>
                                    {zero && <span className="text-xs font-medium text-panel-retard"><T>Aucune place : le client le verra complet</T></span>}
                                    {!d.actif && <span className="shrink-0 text-xs font-medium text-panel-text"><T>Non proposé</T></span>}
                                    <button type="button" onClick={() => onOuvrir('departs', d)} className={boutonIcone} aria-label={t('Modifier le départ de {h}', { h: d.heure })} title={t('Modifier')}>
                                        <PencilSimple size={14} />
                                    </button>
                                </li>
                            )
                        })}
                    </ul>
                    {nav && ev && (
                        <p className="mt-3 text-[13px] text-panel-text">
                            {t('Places des départs')} : <span className="font-medium text-panel-heading">{resumePlaces(placesCircuit(nav, ev, catalogue?.vehicules, catalogue?.departs), true, t)}</span>
                        </p>
                    )}
                    {bus.length > 0 && (
                        <div className="mt-3 flex flex-wrap items-end gap-3 rounded-xl border border-panel-border p-3">
                            <div>
                                <label htmlFor={`${base}-affecter`} className={etiquette}><T>Bus à affecter</T></label>
                                <select id={`${base}-affecter`} value={busCible} onChange={e => setBusAffecte(e.target.value)} className={`${champ} sm:w-auto`}>
                                    {bus.length > 1 && <option value="">{t('Choisir un bus')}</option>}
                                    {bus.map(b => <option key={b.id} value={b.id}>{`${b.nom} · ${accord(t, b.places, '1 place', '{n} places')}`}</option>)}
                                </select>
                            </div>
                            <label className="flex min-h-10 items-center gap-2 text-[13px] text-panel-text cursor-pointer">
                                <input type="checkbox" checked={remplacer} onChange={e => setRemplacer(e.target.checked)} className="w-4 h-4 accent-[#008751]" />
                                <T>Remplacer aussi le bus des départs qui en ont déjà un</T>
                            </label>
                            <button type="button" onClick={affecter} disabled={envoi || !aModifier.length} aria-describedby={`${base}-affecter-aide`} className={boutonDiscret}>
                                {envoi ? <CircleNotch size={13} className="animate-spin" /> : <Bus size={13} />} <T>Affecter ce bus à tous les départs</T>
                            </button>
                            <p id={`${base}-affecter-aide`} className="basis-full text-[13px] text-panel-text" aria-live="polite">
                                {annonce || (!busCible
                                    ? t('Choisissez le bus à affecter.')
                                    : aModifier.length
                                        ? accord(t, aModifier.length, '1 départ sera modifié.', '{n} départs seront modifiés.')
                                        : departs.every(d => d.vehicule_id === busCible)
                                            ? t('Tous les départs ont déjà ce bus.')
                                            : t('Les autres départs ont déjà un bus : cochez « Remplacer » pour leur donner celui-ci.'))}
                            </p>
                        </div>
                    )}
                </>
            )}
            {ouvert && circuitId && (
                <div id={`${base}-type`} className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-3 rounded-xl border border-dashed border-panel-border p-3">
                    <p className="sm:col-span-2 text-[13px] text-panel-text text-pretty"><T>Tapez les heures, séparées par des virgules. Exemple : 06:30, 08:00, 10:00. Tous les départs sont créés d’un coup ; un départ déjà saisi n’est pas recréé.</T></p>
                    <div>
                        <label htmlFor={`${base}-allers`} className={etiquette}><T>Heures d’aller</T></label>
                        <input id={`${base}-allers`} value={saisie.allers} onChange={e => maj('allers', e.target.value)} inputMode="numeric" placeholder="06:30, 08:00, 10:00" className={champ} />
                    </div>
                    <div>
                        <label htmlFor={`${base}-retours`} className={etiquette}><T>Heures de retour</T></label>
                        <input id={`${base}-retours`} value={saisie.retours} onChange={e => maj('retours', e.target.value)} inputMode="numeric" placeholder="17:00, 20:00" className={champ} />
                    </div>
                    <div>
                        <label htmlFor={`${base}-bus`} className={etiquette}><T>Bus de ces départs</T></label>
                        <select id={`${base}-bus`} value={saisie.vehicule_id} onChange={e => maj('vehicule_id', e.target.value)} aria-describedby={sansPlaces ? `${base}-sans-places` : undefined} className={champ}>
                            <option value="">{t('Aucun bus : places ci-contre')}</option>
                            {bus.map(b => <option key={b.id} value={b.id}>{`${b.nom} · ${accord(t, b.places, '1 place', '{n} places')}`}</option>)}
                        </select>
                    </div>
                    <div>
                        <label htmlFor={`${base}-places`} className={etiquette}><T>Places sans bus</T></label>
                        <input id={`${base}-places`} value={saisie.places} onChange={e => maj('places', e.target.value)} type="number" min={0} inputMode="numeric"
                            aria-describedby={sansPlaces ? `${base}-sans-places` : undefined} className={champ} />
                    </div>
                    {sansPlaces && (
                        <p id={`${base}-sans-places`} className="sm:col-span-2 text-[13px] font-medium text-panel-heading">
                            <T>Choisissez un bus ou saisissez des places : sans places, le client verrait ces départs complets.</T>
                        </p>
                    )}
                    <div className="sm:col-span-2 text-[13px]" aria-live="polite">
                        {plan.illisibles.length > 0 && <p className="text-panel-retard font-medium">{t('Heure illisible : {h}. Écrivez par exemple 07:00.', { h: plan.illisibles.join(', ') })}</p>}
                        {plan.deja.length > 0 && <p className="text-panel-text">{t('Déjà saisis, non recréés : {liste}.', { liste: plan.deja.join(', ') })}</p>}
                        {plan.lignes.length > 0 && !plan.illisibles.length && (
                            <p className="text-panel-text">{accord(t, plan.lignes.length, '1 départ sera créé : {liste}.', '{n} départs seront créés : {liste}.', { liste: plan.lignes.map(l => `${l.heure} ${t(LIBELLES_SENS[l.sens as 'aller' | 'retour']).toLowerCase()}`).join(', ') })}</p>
                        )}
                    </div>
                    <div className="sm:col-span-2 flex flex-wrap justify-end gap-2">
                        <button type="button" onClick={() => setOuvert(false)} className={boutonDiscret}><T>Annuler</T></button>
                        <button type="button" onClick={creer} disabled={envoi || !plan.lignes.length || plan.illisibles.length > 0 || sansPlaces}
                            aria-describedby={sansPlaces ? `${base}-sans-places` : undefined} className={boutonVert}>
                            {envoi ? <CircleNotch size={14} className="animate-spin" /> : <Plus size={14} />} <T>Créer les départs</T>
                        </button>
                    </div>
                </div>
            )}
            {erreur && <p role="alert" className="mt-3 text-[13px] font-medium text-panel-retard">{erreur}</p>}
        </section>
    )
}

// ─── Formulaire de saisie (généré depuis CHAMPS_OFFRE) ────────

/**
 * Blocs titrés du formulaire (critique du 03/12) : l'ordre suit la pensée de
 * l'agent, du bien loué à son prix, puis aux photos ; les coûts internes sont
 * repliés. Les tables absentes gardent une liste simple de champs.
 */
const BLOCS: Partial<Record<TableOffre, { titre: string; champs: string[]; replie?: boolean }[]>> = {
    logements: [
        { titre: 'Le logement', champs: ['site', 'type', 'chambres', 'salles_de_bain', 'surface_m2', 'capacite_personnes', 'nombre_unites', 'temps_trajet', 'description'] },
        { titre: 'Les prix', champs: ['prix_nuit', 'prix_semaine', 'prix_mois', 'nuits_min'] },
        { titre: 'À la journée', champs: ['journee_possible', 'prix_journee', 'heures_journee'] },
        { titre: 'Photos et équipements', champs: ['photos', 'equipements'] },
        { titre: 'Coûts internes (non visibles du client)', champs: ['cout_bloc', 'cout_ameublement'], replie: true },
    ],
    vehicules: [
        { titre: 'Bus', champs: ['navette_id', 'nom', 'places', 'jours', 'immatriculation'] },
        { titre: 'Photos et équipements', champs: ['description', 'photos', 'equipements'] },
    ],
    navettes: [
        { titre: 'Circuit', champs: ['circuit', 'points_prise_en_charge', 'jours', 'horaires', 'capacite_places'] },
        { titre: 'Coûts internes (non visibles du client)', champs: ['transporteur', 'cout_jour'], replie: true },
    ],
}

/** Mise en vente par les deux boutons du pied (plus de case « En vente » décochée, perdue en bas du formulaire). */
const PUBLICATION: Partial<Record<TableOffre, [string, string]>> = {
    logements: ['Enregistrer et mettre en vente', 'Enregistrer sans publier'],
    navettes: ['Enregistrer et mettre en vente', 'Enregistrer sans publier'],
    // Critique 2 (point 7) : options et forfaits passent au même modèle.
    options: ['Enregistrer et mettre en vente', 'Enregistrer sans publier'],
    forfaits: ['Enregistrer et mettre en vente', 'Enregistrer sans publier'],
    vehicules: ['Enregistrer et mettre en service', 'Enregistrer hors service'],
}

function FormulaireOffre({ edition, evenement, catalogue, onFermer, onEnregistrer, onRouvrir, onOuvrirBus, onOuvrir, onCreerDeparts, onAffecterBus }: {
    edition: Edition
    evenement: SejourEvenement | null
    catalogue: CatalogueInterne | null
    onFermer: () => void
    onEnregistrer: (e: Edition) => Promise<Ligne | null>
    onRouvrir: (table: TableOffre, ligne: Ligne) => void
    onOuvrirBus: (bus?: SejourVehicule, navetteId?: string) => void
    onOuvrir: (table: TableOffre, ligne?: { id: string }, defauts?: Record<string, Valeur>) => void
    onCreerDeparts: (lignes: Record<string, unknown>[]) => Promise<void>
    onAffecterBus: (ids: string[], busId: string) => Promise<void>
}) {
    const { t } = useTranslation()
    const [valeurs, setValeurs] = useState(edition.valeurs)
    const [envoi, setEnvoi] = useState(false)
    const [envoiPhotos, setEnvoiPhotos] = useState(false)
    const [erreur, setErreur] = useState('')
    // Erreurs par champ : message affiché sous le champ (texte court de verifierChamps, ou message du serveur).
    const [erreurs, setErreurs] = useState<Record<string, string>>({})
    const [ouverts, setOuverts] = useState<Record<string, boolean>>({})
    const refErreur = useRef<HTMLParagraphElement>(null)
    const refResume = useRef<HTMLDivElement>(null)
    const base = useId()
    // Erreur générale du serveur : le focus va sur le message, une fois affiché.
    useEffect(() => { if (erreur) refErreur.current?.focus() }, [erreur])
    const table = edition.table
    const champs = CHAMPS_OFFRE[table]
    const maj = (cle: string, v: Valeur) => {
        setValeurs(x => ({ ...x, [cle]: v }))
        // L'erreur d'un champ s'efface dès qu'on le modifie.
        setErreurs(e => (cle in e ? Object.fromEntries(Object.entries(e).filter(([k]) => k !== cle)) : e))
    }
    const jours = evenement ? joursEvenement(evenement) : []
    const bloque = envoi || envoiPhotos
    const nouveauCircuit = table === 'navettes' && !edition.id
    const publication = PUBLICATION[table]
    const aDeparts = table === 'navettes' && !!edition.id && departsCircuit(catalogue?.departs, edition.id).length > 0

    /** Champs utiles à ce qui est saisi : les autres sont masqués (journée décochée, type d'option, circuit à départs). */
    const visible = (c: ChampOffre) => {
        if (publication && c.cle === 'actif') return false
        if (table === 'logements' && (c.cle === 'prix_journee' || c.cle === 'heures_journee')) return valeurs.journee_possible === true
        if (table === 'navettes' && (c.cle === 'horaires' || c.cle === 'capacite_places')) return !aDeparts
        if (table === 'options' && c.cle === 'tarif_navette') return valeurs.type === 'navette_jour'
        if (table === 'options' && c.cle === 'inclut_navette') return valeurs.type === 'pack'
        return true
    }

    const focaliser = (cle: string) => {
        const el = document.getElementById(`${base}-${cle}`)
        // Champ dans un bloc replié : on l'ouvre d'abord.
        const repli = el?.closest('details')
        if (repli && !repli.open) repli.open = true
        if (el) el.focus()
        else refResume.current?.focus()
    }

    const soumettre = async (actif?: boolean) => {
        const v = actif === undefined ? valeurs : { ...valeurs, actif }
        // Mêmes règles que le serveur (verifierChamps) : toutes les erreurs d'un coup, une sous chaque champ.
        const verif = verifierChamps(table, v, false)
        if (verif.erreurs.length) {
            setErreur('')
            setErreurs(Object.fromEntries(verif.erreurs.map(e => [e.cle, e.court])))
            setTimeout(() => focaliser(verif.erreurs[0].cle), 0)
            return
        }
        setEnvoi(true)
        setErreur('')
        setErreurs({})
        try {
            const ligne = await onEnregistrer({ ...edition, valeurs: v })
            // Un circuit neuf reste ouvert, en modification : on peut lui ajouter ses bus tout de suite.
            if (nouveauCircuit && ligne?.id) onRouvrir('navettes', ligne)
            else onFermer()
        } catch (e) {
            const err = e as ErreurApi
            const message = err.message || t('Erreur')
            // Erreur du serveur : sous le champ qu'elle désigne, sinon en pied de fenêtre, avec le focus.
            if (err.champ && champs.some(c => c.cle === err.champ)) {
                const cle = err.champ
                setErreurs({ [cle]: message })
                setTimeout(() => focaliser(cle), 0)
            } else {
                setErreur(message)
            }
        } finally {
            setEnvoi(false)
        }
    }

    const busDuCircuit = table === 'navettes' && edition.id ? (catalogue?.vehicules ?? []).filter(v => v.navette_id === edition.id) : []
    const fautes = Object.keys(erreurs)

    const rendreChamp = (c: ChampOffre) => {
        const v = valeurs[c.cle]
        const id = `${base}-${c.cle}`
        const idAide = c.aide ? `${id}-aide` : undefined
        const idErreur = erreurs[c.cle] ? `${id}-erreur` : undefined
        const decrit = [idAide, idErreur].filter(Boolean).join(' ') || undefined
        const invalide = idErreur ? true : undefined
        const large = c.type === 'texte_long' || c.type === 'liste'
        const aide = c.aide && <p id={idAide} className="mt-1.5 text-xs leading-snug text-panel-text text-pretty">{t(c.aide)}</p>
        const faute = idErreur && <p id={idErreur} className={erreurChamp}>{t(erreurs[c.cle])}</p>
        const titre = (
            <>
                {t(c.libelle)}{c.requis ? ' *' : ''}
                {c.interne && <span className="ml-2 font-normal text-panel-heading">(<T>interne, jamais affiché au public</T>)</span>}
            </>
        )
        if (c.type === 'booleen') {
            return (
                <div key={c.cle} className="sm:col-span-2">
                    <label className="flex min-h-10 items-center gap-2 text-sm font-medium text-panel-text cursor-pointer">
                        <input id={id} type="checkbox" checked={v === true} onChange={e => maj(c.cle, e.target.checked)} aria-describedby={decrit} className="w-4 h-4 accent-[#008751]" />
                        {t(c.libelle)}
                    </label>
                    {aide && <div className="pl-6">{aide}</div>}
                    {faute}
                </div>
            )
        }
        if (c.type === 'jours') {
            // Pas de <label> ici : il déclencherait le premier bouton au clic sur le titre.
            const liste = Array.isArray(v) ? v : []
            return (
                <div key={c.cle} id={id} tabIndex={-1} className="sm:col-span-2 focus:outline-none" role="group" aria-labelledby={`${id}-titre`} aria-describedby={decrit}>
                    <span id={`${id}-titre`} className={etiquette}>{titre}</span>
                    <div className="flex flex-wrap gap-2">
                        {!jours.length && <span className="text-[13px] text-panel-text"><T>Dates de l’événement à saisir d’abord.</T></span>}
                        {jours.map(j => {
                            const coche = liste.includes(j)
                            return (
                                <button type="button" key={j} aria-pressed={coche}
                                    onClick={() => maj(c.cle, coche ? liste.filter(x => x !== j) : [...liste, j])}
                                    className={`px-3 py-1.5 rounded-lg text-[13px] font-medium border cursor-pointer ${coche ? 'bg-panel-action border-panel-accent text-panel-on-action' : 'border-panel-border text-panel-text hover:text-panel-heading'}`}>
                                    {dateCourte(j)}
                                </button>
                            )
                        })}
                    </div>
                    {aide}
                    {faute}
                </div>
            )
        }
        if (c.saisie === 'photos') {
            return (
                <div key={c.cle} id={id} tabIndex={-1} className="sm:col-span-2 focus:outline-none" role="group" aria-labelledby={`${id}-titre`}>
                    <span id={`${id}-titre`} className={etiquette}>{titre}</span>
                    <GaleriePhotos
                        photos={Array.isArray(v) ? v : []}
                        setPhotos={f => setValeurs(x => ({ ...x, [c.cle]: f(Array.isArray(x[c.cle]) ? x[c.cle] as string[] : []) }))}
                        onEnvoi={setEnvoiPhotos}
                        nom={table === 'vehicules' ? String(valeurs.nom ?? '') : nomLogement({ site: String(valeurs.site ?? ''), type: String(valeurs.type ?? '') })}
                        sansPhoto={table === 'vehicules'
                            ? 'Sans photo, la fiche du bus s’affiche en texte seul, sans image.'
                            : 'Sans photo, le client voit « Photos à venir ».'}
                    />
                    {faute}
                </div>
            )
        }
        if (c.saisie === 'puces') {
            return (
                <div key={c.cle} className="sm:col-span-2">
                    <label htmlFor={id} className={etiquette}>{titre}</label>
                    <ChampPuces id={id} valeur={Array.isArray(v) ? v : []} onChange={x => maj(c.cle, x)} decritPar={`${id}-aide`}
                        suggestions={SUGGESTIONS_EQUIPEMENTS[table]} />
                    <p id={`${id}-aide`} className="mt-1.5 text-xs leading-snug text-panel-text text-pretty">
                        <T>Tapez un équipement puis Entrée. Plusieurs d’un coup : séparez-les par des virgules.</T>
                    </p>
                    {faute}
                </div>
            )
        }
        return (
            <div key={c.cle} className={large ? 'sm:col-span-2' : ''}>
                <label htmlFor={id} className={etiquette}>{titre}</label>
                {c.type === 'texte_long' || c.type === 'liste' ? (
                    <textarea id={id} rows={3} value={String(v ?? '')} onChange={e => maj(c.cle, e.target.value)} aria-describedby={decrit} aria-invalid={invalide} className={`${champ} resize-y`} />
                ) : c.type === 'navette' ? (
                    <select id={id} value={String(v ?? '')} onChange={e => maj(c.cle, e.target.value)} aria-describedby={decrit} aria-invalid={invalide} className={champ}>
                        <option value="">{t('Choisir un circuit')}</option>
                        {(catalogue?.navettes ?? []).map(n => <option key={n.id} value={n.id}>{n.circuit}</option>)}
                    </select>
                ) : c.type === 'vehicule' ? (
                    <select id={id} value={String(v ?? '')} onChange={e => maj(c.cle, e.target.value)} aria-describedby={decrit} aria-invalid={invalide} className={champ}>
                        <option value="">{t('Aucun bus : places ci-dessous')}</option>
                        {(catalogue?.vehicules ?? []).filter(b => b.navette_id === valeurs.navette_id).map(b => (
                            <option key={b.id} value={b.id}>{`${b.nom} · ${accord(t, b.places, '1 place', '{n} places')}${b.actif ? '' : ` · ${t('hors service')}`}`}</option>
                        ))}
                    </select>
                ) : c.type === 'choix' ? (
                    <select id={id} value={String(v ?? '')} onChange={e => maj(c.cle, e.target.value)} aria-describedby={decrit} aria-invalid={invalide} className={champ}>
                        {c.choix?.map(x => <option key={x} value={x}>{c.libellesChoix ? t(c.libellesChoix[x]) : x}</option>)}
                    </select>
                ) : (
                    <input
                        id={id}
                        type={c.type === 'date' || c.type === 'date_optionnelle' ? 'date' : c.type === 'heure' ? 'time' : c.type === 'texte' || c.type === 'slug' ? 'text' : 'number'}
                        inputMode={c.type === 'entier' || c.type === 'entier_optionnel' ? 'numeric' : c.type === 'montant' || c.type === 'montant_optionnel' ? 'decimal' : undefined}
                        min={c.type === 'date' ? evenement?.date_debut : c.type === 'texte' || c.type === 'slug' || c.type === 'heure' || c.type === 'date_optionnelle' ? undefined : c.positif ? 1 : 0}
                        max={c.type === 'date' ? evenement?.date_fin : undefined}
                        step={c.type === 'montant' || c.type === 'montant_optionnel' ? 'any' : undefined}
                        value={String(v ?? '')}
                        onChange={e => maj(c.cle, e.target.value)}
                        // « Facultatif » n'est écrit qu'une fois, dans le libellé ; seule la quantité garde son indication.
                        placeholder={c.cle === 'capacite' ? t('Sans limite') : undefined}
                        aria-describedby={decrit}
                        aria-invalid={invalide}
                        className={champ}
                    />
                )}
                {aide}
                {faute}
            </div>
        )
    }

    const grille = (liste: ChampOffre[]) => <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-5">{liste.map(rendreChamp)}</div>
    const champ_ = (cle: string) => champs.find(c => c.cle === cle)
    const blocs = BLOCS[table]
    const dansBlocs = new Set(blocs?.flatMap(b => b.champs) ?? [])
    const reste = champs.filter(c => !dansBlocs.has(c.cle) && visible(c))

    return (
        <Modale
            titre={`${edition.id ? t('Modifier') : t('Ajouter')} · ${t(TITRES_TABLE[table])}`}
            onFermer={onFermer}
            bloque={bloque}
            pied={<>
                {erreur && <p ref={refErreur} tabIndex={-1} role="alert" className="text-[13px] font-medium text-panel-retard bg-panel-badge p-3 rounded-xl focus:outline-none">{erreur}</p>}
                <div className="flex flex-wrap items-center justify-end gap-2">
                    {envoiPhotos && <span className="mr-auto text-[13px] text-panel-text" role="status"><T>Envoi des photos en cours…</T></span>}
                    {nouveauCircuit && !envoiPhotos && <span className="mr-auto text-[13px] text-panel-text"><T>La fenêtre reste ouverte pour ajouter les bus et les départs.</T></span>}
                    <button onClick={onFermer} disabled={bloque} className={boutonDiscret}><T>Annuler</T></button>
                    {publication ? (
                        <>
                            <button onClick={() => soumettre(false)} disabled={bloque} className={boutonDiscret}>{t(publication[1])}</button>
                            <button onClick={() => soumettre(true)} disabled={bloque} className={boutonVert}>
                                {envoi ? <CircleNotch size={14} className="animate-spin" /> : <FloppyDisk size={14} />}
                                {t(publication[0])}
                            </button>
                        </>
                    ) : (
                        <button onClick={() => soumettre()} disabled={bloque} className={boutonVert}>
                            {envoi ? <CircleNotch size={14} className="animate-spin" /> : <FloppyDisk size={14} />}
                            {t('Enregistrer')}
                        </button>
                    )}
                </div>
            </>}
        >
            {fautes.length > 0 && (
                <div ref={refResume} tabIndex={-1} role="alert" className="mb-5 rounded-xl border border-panel-border bg-panel-surface p-3 text-[13px] text-panel-retard focus:outline-none">
                    <p className="font-medium">{accord(t, fautes.length, '1 champ à corriger', '{n} champs à corriger')}</p>
                    <ul className="mt-1 flex flex-wrap gap-x-4 gap-y-1">
                        {fautes.map(cle => (
                            <li key={cle}>
                                <button type="button" onClick={() => focaliser(cle)} className="underline underline-offset-4 decoration-red-300/60 hover:decoration-current cursor-pointer">
                                    {t(champ_(cle)?.libelle ?? cle)}
                                </button>
                            </li>
                        ))}
                    </ul>
                </div>
            )}

            <div className="space-y-6">
                {blocs ? blocs.map((b, i) => {
                    const liste = b.champs.map(champ_).filter((c): c is ChampOffre => !!c && visible(c))
                    if (!liste.length) return null
                    const idBloc = `${base}-bloc-${i}-titre`
                    if (b.replie) {
                        const aFaute = b.champs.some(cle => erreurs[cle])
                        return (
                            <details key={b.titre} open={ouverts[b.titre] || aFaute} onToggle={e => { const ouvert = e.currentTarget.open; setOuverts(o => ({ ...o, [b.titre]: ouvert })) }}
                                className="rounded-2xl border border-panel-border">
                                <summary className="flex min-h-11 cursor-pointer items-center gap-2 px-4 text-sm font-medium text-panel-text">
                                    <CaretDown size={14} aria-hidden className="text-panel-text" />{t(b.titre)}
                                </summary>
                                <div className="px-4 pb-4">{grille(liste)}</div>
                            </details>
                        )
                    }
                    return (
                        <section key={b.titre} aria-labelledby={idBloc} className="space-y-4">
                            <h4 id={idBloc} className="text-sm font-medium text-panel-heading border-b border-panel-border pb-2">{t(b.titre)}</h4>
                            {table === 'logements' && b.champs.includes('prix_nuit') ? (
                                // Les prix et ce que paiera le client, côte à côte.
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                    <div className="grid grid-cols-1 gap-y-5">{liste.map(rendreChamp)}</div>
                                    <section className="self-start rounded-xl border border-panel-border bg-panel-surface p-4 sm:sticky sm:top-0" aria-label={t('Aperçu des prix')}>
                                        <ApercuTarifs valeurs={valeurs} devise={evenement?.devise ?? 'XOF'} />
                                    </section>
                                </div>
                            ) : grille(liste)}
                        </section>
                    )
                }) : null}

                {reste.length > 0 && grille(reste)}

                {table === 'navettes' && catalogue && (
                    <PrixNavette catalogue={catalogue} devise={evenement?.devise ?? 'XOF'} onOuvrir={onOuvrir} />
                )}

                {table === 'navettes' && (
                    <section className="rounded-xl border border-panel-border p-4" aria-labelledby={`${base}-bus`}>
                        <div className="flex flex-wrap items-center justify-between gap-3">
                            <h4 id={`${base}-bus`} className="text-sm font-medium text-panel-heading flex items-center gap-2"><Bus size={15} className="text-panel-text" aria-hidden /> <T>Bus de ce circuit</T></h4>
                            {edition.id && (
                                <button type="button" onClick={() => onOuvrirBus(undefined, edition.id)} className={boutonDiscret}><Plus size={13} /> <T>Ajouter un bus</T></button>
                            )}
                        </div>
                        {!edition.id ? (
                            <p className="mt-2 text-[13px] text-panel-text text-pretty"><T>Enregistrez d’abord le circuit : la fenêtre reste ouverte pour lui ajouter ses bus.</T></p>
                        ) : !busDuCircuit.length ? (
                            <p className="mt-2 text-[13px] text-panel-text text-pretty">
                                {aDeparts
                                    ? t('Aucun bus : chaque départ vend ses propres places.')
                                    : t('Aucun bus : le circuit vend {p} places par jour, d’après « Places par jour sans bus saisi ».', { p: Number(valeurs.capacite_places) || 0 })}
                            </p>
                        ) : (
                            <>
                                <ul className="mt-3 space-y-1.5">
                                    {busDuCircuit.map(b => (
                                        <li key={b.id} className="flex items-center gap-3 rounded-xl bg-panel-badge px-3 py-2">
                                            <div className="flex-1 min-w-0 text-[13px]">
                                                <span className="font-medium text-panel-heading">{b.nom}</span>
                                                <span className="text-panel-text"> · {accord(t, b.places, '1 place', '{n} places')} · {b.jours?.length ? b.jours.map(dateCourte).join(', ') : t('Tous les jours du circuit')}</span>
                                                {!b.actif && <span className="ml-2 text-xs font-medium text-panel-text"><T>hors service</T></span>}
                                            </div>
                                            <button type="button" onClick={() => onOuvrirBus(b)} className={boutonIcone} aria-label={t('Modifier {nom}', { nom: b.nom })} title={t('Modifier')}>
                                                <PencilSimple size={14} />
                                            </button>
                                        </li>
                                    ))}
                                </ul>
                                {/* Critique 2 (point 8) : les places s'écrivent une seule fois, sous « Départs ». */}
                            </>
                        )}
                    </section>
                )}

                {table === 'navettes' && (
                    <SectionDeparts circuitId={edition.id} catalogue={catalogue} onOuvrir={onOuvrir} onCreer={onCreerDeparts} onAffecter={onAffecterBus} />
                )}

                {table === 'vehicules' && catalogue && evenement && (
                    <section className="rounded-xl border border-panel-border p-4" aria-label={t('Places du circuit avec ce bus')}>
                        <CapaciteCircuit catalogue={catalogue} evenement={evenement} edition={edition} valeurs={valeurs} />
                    </section>
                )}
            </div>
        </Modale>
    )
}

// ─── Dupliquer une occasion ───────────────────────────────────

interface ReponseDuplication {
    evenement: SejourEvenement
    forfaits_hors_periode: number
}

function DupliquerOccasion({ offre, onFermer, onCree }: { offre: Offre; onFermer: () => void; onCree: (j: ReponseDuplication) => void }) {
    const { t } = useTranslation()
    const c = offre.catalogue
    const ev = c.evenement
    const base = useId()
    // Titre et adresse proposés : l'année suivante (ou « (copie) »), jamais l'adresse de l'occasion copiée.
    const [titre, setTitre] = useState(() => titreCopie(ev.titre))
    const [slugSaisi, setSlugSaisi] = useState<string | null>(null)
    const [debut, setDebut] = useState('')
    const [fin, setFin] = useState('')
    const [envoi, setEnvoi] = useState(false)
    const [erreur, setErreur] = useState('')
    const [erreurSlug, setErreurSlug] = useState('')
    const refErreur = useRef<HTMLParagraphElement>(null)
    useEffect(() => { if (erreur) refErreur.current?.focus() }, [erreur])
    const slug = slugSaisi ?? versSlug(titre)
    const memeAdresse = slug === ev.slug
    const datesOk = estDateIso(debut) && estDateIso(fin) && fin > debut
    const decalage = estDateIso(debut) ? ecartJours(ev.date_debut, debut) : null
    const dureeSource = ecartJours(ev.date_debut, ev.date_fin)
    const pret = !!titre.trim() && !!slug && !memeAdresse && datesOk && !envoi
    const messageSlug = memeAdresse ? t('C’est l’adresse de l’occasion copiée : changez-la.') : erreurSlug

    const soumettre = async () => {
        if (!pret) return
        setEnvoi(true)
        setErreur('')
        setErreurSlug('')
        try {
            const j = await appel(API, {
                method: 'POST',
                body: JSON.stringify({ action: 'dupliquer', source_id: ev.id, titre: titre.trim(), slug, date_debut: debut, date_fin: fin }),
            })
            onCree(j)
        } catch (e) {
            const err = e as ErreurApi
            if (err.champ === 'slug') {
                setErreurSlug(err.message)
                setTimeout(() => document.getElementById(`${base}-slug`)?.focus(), 0)
            } else {
                setErreur(err.message || t('Erreur'))
            }
            setEnvoi(false)
        }
    }

    const copies: [number, string, string][] = [
        [c.logements.length, '1 logement', '{n} logements'],
        [c.forfaits.length, '1 forfait', '{n} forfaits'],
        [c.options.length, '1 option', '{n} options'],
        [c.navettes.length, '1 circuit', '{n} circuits'],
        [(c.vehicules ?? []).length, '1 bus', '{n} bus'],
        [(c.departs ?? []).length, '1 départ de navette', '{n} départs de navette'],
    ]

    return (
        <Modale
            titre={t('Dupliquer « {titre} »', { titre: ev.titre })}
            onFermer={onFermer}
            bloque={envoi}
            pied={<>
                {erreur && <p ref={refErreur} tabIndex={-1} role="alert" className="text-[13px] font-medium text-panel-retard bg-panel-badge p-3 rounded-xl focus:outline-none">{erreur}</p>}
                <div className="flex justify-end gap-2">
                    <button onClick={onFermer} disabled={envoi} className={boutonDiscret}><T>Annuler</T></button>
                    <button onClick={soumettre} disabled={!pret} className={boutonVert}>
                        {envoi ? <CircleNotch size={14} className="animate-spin" /> : <Copy size={14} />} <T>Créer la copie</T>
                    </button>
                </div>
            </>}
        >
            <div className="space-y-5">
                <div className="rounded-2xl bg-panel-badge p-4 text-[13px] text-panel-text space-y-1.5">
                    <p>
                        <span className="font-medium text-panel-heading"><T>Copié :</T></span>{' '}
                        {copies.map(([n, un, plusieurs]) => accord(t, n, un, plusieurs)).join(', ')}.
                    </p>
                    <p><span className="font-medium text-panel-heading"><T>Jamais copié :</T></span> <T>les réservations.</T></p>
                    <p className="text-pretty"><T>Tout est créé hors vente : offre non visible, pré-réservations et paiement fermés. Les bus restent en service.</T></p>
                </div>

                <div>
                    <label htmlFor={`${base}-titre`} className={etiquette}><T>Titre de la nouvelle occasion</T> *</label>
                    <input id={`${base}-titre`} value={titre} maxLength={200} onChange={e => { setTitre(e.target.value); setErreurSlug('') }} className={champ} />
                </div>
                <div>
                    <label htmlFor={`${base}-slug`} className={etiquette}><T>Adresse de la page</T> *</label>
                    <input id={`${base}-slug`} value={slug} maxLength={80} onChange={e => { setSlugSaisi(e.target.value.toLowerCase()); setErreurSlug('') }}
                        aria-invalid={messageSlug ? true : undefined}
                        aria-describedby={[`${base}-slug-aide`, messageSlug ? `${base}-slug-erreur` : ''].filter(Boolean).join(' ')} className={`${champ} font-mono`} spellCheck={false} />
                    <p id={`${base}-slug-aide`} className="mt-1.5 text-xs leading-snug text-panel-text text-pretty">
                        <T>Remplie d’après le titre. Elle doit être différente de celle de l’occasion copiée : lettres minuscules, chiffres et tirets.</T>
                    </p>
                    {messageSlug && <p id={`${base}-slug-erreur`} className={erreurChamp}>{messageSlug}</p>}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                        <label htmlFor={`${base}-debut`} className={etiquette}><T>Première arrivée possible</T> *</label>
                        <input id={`${base}-debut`} type="date" value={debut} onChange={e => setDebut(e.target.value)} className={champ} />
                    </div>
                    <div>
                        <label htmlFor={`${base}-fin`} className={etiquette}><T>Dernier départ possible</T> *</label>
                        <input id={`${base}-fin`} type="date" value={fin} min={debut || undefined} onChange={e => setFin(e.target.value)} className={champ} />
                    </div>
                </div>

                <div className="text-[13px] text-panel-text space-y-1" aria-live="polite">
                    <p className="text-panel-text">{t('Occasion copiée : du {du} au {au}.', { du: dateLongue(ev.date_debut), au: dateLongue(ev.date_fin) })}</p>
                    {decalage !== null && (
                        <p className="font-medium text-panel-heading">
                            {decalage === 0
                                ? t('Mêmes dates : forfaits, circuits et bus gardent leurs jours.')
                                : decalage > 0
                                    ? accord(t, Math.abs(decalage), 'Forfaits, jours des circuits et des bus décalés de 1 jour plus tard.', 'Forfaits, jours des circuits et des bus décalés de {n} jours plus tard.')
                                    : accord(t, Math.abs(decalage), 'Forfaits, jours des circuits et des bus décalés de 1 jour plus tôt.', 'Forfaits, jours des circuits et des bus décalés de {n} jours plus tôt.')}
                        </p>
                    )}
                    {estDateIso(debut) && estDateIso(fin) && fin <= debut && (
                        <p className="font-medium text-panel-retard" role="alert"><T>Le dernier départ doit suivre la première arrivée.</T></p>
                    )}
                    {datesOk && ecartJours(debut, fin) !== dureeSource && (
                        <p className="flex items-start gap-1.5 text-panel-heading">
                            <Warning size={14} className="shrink-0 mt-px" aria-hidden />
                            {t('La nouvelle occasion dure {a} au lieu de {b} : vérifiez les forfaits après la copie.', {
                                a: accord(t, ecartJours(debut, fin), '1 jour', '{n} jours'),
                                b: accord(t, dureeSource, '1 jour', '{n} jours'),
                            })}
                        </p>
                    )}
                </div>
            </div>
        </Modale>
    )
}

// ─── Réservations et attribution des unités ───────────────────

function ReservationsVue({ offre, onMaj }: { offre: Offre; onMaj: (id: string, patch: Record<string, string>) => void }) {
    const { t } = useTranslation()
    const [statut, setStatut] = useState<'' | StatutReservation>('')
    const [logement, setLogement] = useState('')
    const [recherche, setRecherche] = useState('')
    const { catalogue, reservations } = offre
    const conflits = useMemo(() => conflitsAttribution(reservations), [reservations])
    const libelleLogement = (id: string | null) => {
        const l = catalogue.logements.find(x => x.id === id)
        return l ? `${l.site} · ${l.type}` : t('Non logé')
    }

    // Morceaux d'un dossier, communs au tableau (ordinateur) et aux cartes (téléphone).
    const sejour = (r: SejourReservation) => (
        <>
            <div>{libelleLogement(r.logement_id)}</div>
            {r.journees?.length
                ? <div className="text-panel-text">{t('À la journée : {jours}', { jours: r.journees.map(dateCourte).join(', ') })}</div>
                : r.date_arrivee && <div className="text-panel-text">{dateCourte(r.date_arrivee)} → {dateCourte(r.date_depart)}</div>}
            <div className="text-panel-text">
                {[accord(t, r.personnes, '1 personne', '{n} personnes'),
                    ...(r.logement_id ? [accord(t, r.unites, '1 unité', '{n} unités'), r.journees?.length
                        ? accord(t, r.journees.length, '1 journée', '{n} journées')
                        : accord(t, r.nuits, '1 nuit', '{n} nuits')] : [])].join(' · ')}
            </div>
        </>
    )
    // « Navette · 2 jours · 2 pers. » (critique 2, point 9), jamais « Navette × 4 ».
    const options = (r: SejourReservation) => (r.options || []).map((o, i) => (
        <div key={i}>{libelleLigneOption(o, r.personnes, catalogue.options.find(x => x.id === o.option_id), t)}</div>
    ))
    const selectStatut = (r: SejourReservation) => (
        <>
            <select value={r.statut} onChange={e => onMaj(r.id, { statut: e.target.value })} aria-label={t('Statut')}
                className="min-h-9 px-2.5 py-1.5 rounded-lg text-xs font-medium border bg-transparent cursor-pointer"
                style={{ color: COULEUR_STATUT[r.statut], borderColor: `color-mix(in srgb, ${COULEUR_STATUT[r.statut]} 35%, transparent)` }}>
                {STATUTS_RESERVATION.map(s => <option key={s} value={s}>{t(LIBELLES_STATUT[s])}</option>)}
            </select>
            {estExpiree(r) && <div className="text-xs text-panel-heading mt-1"><T>Délai de paiement dépassé : places libérées</T></div>}
        </>
    )
    const champUnite = (r: SejourReservation, id?: string) => (
        <>
            <input id={id} key={`${r.id}-${r.updated_at}`} defaultValue={r.unite_attribuee} placeholder={t('ex. bâtiment, n°')}
                onBlur={e => { if (e.target.value.trim() !== r.unite_attribuee) onMaj(r.id, { unite_attribuee: e.target.value }) }}
                className={`${champ} py-1.5 min-w-[9rem] ${conflits.has(r.id) ? 'border-panel-accent' : ''}`} aria-label={id ? undefined : t('Unité attribuée')} />
            {conflits.has(r.id) && <div className="text-xs text-panel-heading mt-1"><T>Unité déjà attribuée sur ces nuits</T></div>}
        </>
    )
    const champNotes = (r: SejourReservation, id?: string) => (
        <textarea id={id} key={`${r.id}-${r.updated_at}`} defaultValue={r.notes} rows={2}
            onBlur={e => { if (e.target.value.trim() !== r.notes) onMaj(r.id, { notes: e.target.value }) }}
            className={`${champ} py-1.5 min-w-[12rem] resize-y`} aria-label={id ? undefined : t('Notes internes')} />
    )

    const q = recherche.trim().toLowerCase()
    const visibles = reservations.filter(r =>
        (!statut || r.statut === statut)
        && (!logement || r.logement_id === logement)
        && (!q || [r.nom, r.prenom, r.email, r.telephone, r.code_qr].some(x => (x || '').toLowerCase().includes(q))))

    return (
        <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-2">
                <input value={recherche} onChange={e => setRecherche(e.target.value)} placeholder={t('Nom, e-mail, téléphone, code…')} aria-label={t('Rechercher une réservation')} className={`${champ} max-w-xs`} />
                <select value={statut} onChange={e => setStatut(e.target.value as '' | StatutReservation)} className={`${champ} sm:w-auto`} aria-label={t('Statut')}>
                    <option value="">{t('Tous les statuts')}</option>
                    {STATUTS_RESERVATION.map(s => <option key={s} value={s}>{t(LIBELLES_STATUT[s])}</option>)}
                </select>
                <select value={logement} onChange={e => setLogement(e.target.value)} className={`${champ} sm:w-auto`} aria-label={t('Logement')}>
                    <option value="">{t('Tous les logements')}</option>
                    {catalogue.logements.map(l => <option key={l.id} value={l.id}>{l.site} · {l.type}</option>)}
                </select>
                <a href={`${API}/export?evenement_id=${encodeURIComponent(catalogue.evenement.id)}&quoi=reservations`} className={`${boutonDiscret} ml-auto`}>
                    <DownloadSimple size={13} /> <T>Exporter en CSV</T>
                </a>
            </div>

            {conflits.size > 0 && (
                <p className="flex items-center gap-2 text-[13px] font-medium text-panel-heading bg-panel-badge p-3 rounded-xl">
                    <Warning size={14} aria-hidden /> {accord(t, conflits.size, '1 réservation partage une unité avec une autre sur des nuits communes.', '{n} réservations partagent une même unité sur des nuits communes.')}
                </p>
            )}

            {!visibles.length ? (
                <div className={`${carte} text-center py-14`}>
                    <Users size={34} className="mx-auto text-panel-muted mb-2" aria-hidden />
                    <p className="text-sm text-panel-text"><T>Aucune réservation.</T></p>
                </div>
            ) : (<>
                {/* Téléphone (sous md) : une carte par dossier, dans l'ordre nom, code, statut, dates, total, actions. */}
                <ul className="space-y-3 md:hidden">
                    {visibles.map(r => (
                        <li key={r.id} data-carte-reservation className={`${carte} p-4 text-xs`}>
                            <div className="text-sm font-medium text-panel-heading">{`${r.prenom} ${r.nom}`.trim()}</div>
                            <div className="mt-0.5 text-panel-text tabular-nums">{[r.code_qr, r.pays, jourMois(r.created_at)].filter(Boolean).join(' · ')}</div>
                            {(r.email || r.telephone) && <div className="text-panel-text break-words">{[r.email, r.telephone].filter(Boolean).join(' · ')}</div>}
                            {r.message_client && <div className="mt-1 text-panel-text whitespace-pre-line">{r.message_client}</div>}
                            <div className="mt-3">{selectStatut(r)}</div>
                            <div className="mt-3 text-panel-text">{sejour(r)}{options(r)}</div>
                            <div className="mt-3 text-sm font-medium text-panel-heading tabular-nums">{t('Total')} : {montant(r.montant_total, r.devise)}</div>
                            <div className="mt-3 grid gap-3">
                                {r.logement_id && <div><label htmlFor={`unite-${r.id}`} className={etiquette}><T>Unité attribuée</T></label>{champUnite(r, `unite-${r.id}`)}</div>}
                                <div><label htmlFor={`notes-${r.id}`} className={etiquette}><T>Notes internes</T></label>{champNotes(r, `notes-${r.id}`)}</div>
                            </div>
                        </li>
                    ))}
                </ul>
                <div className={`${carte} hidden overflow-x-auto md:block`}>
                    <table className="w-full text-xs">
                        <thead>
                            <tr className="border-b border-panel-border text-xs text-panel-text">
                                <th className="text-left font-medium px-4 py-3"><T>Client</T></th>
                                <th className="text-left font-medium px-4 py-3"><T>Séjour</T></th>
                                <th className="text-left font-medium px-4 py-3"><T>Options</T></th>
                                <th className="text-right font-medium px-4 py-3"><T>Montant</T></th>
                                <th className="text-left font-medium px-4 py-3"><T>Statut</T></th>
                                <th className="text-left font-medium px-4 py-3"><T>Unité attribuée</T></th>
                                <th className="text-left font-medium px-4 py-3"><T>Notes internes</T></th>
                            </tr>
                        </thead>
                        <tbody>
                            {visibles.map(r => (
                                <tr key={r.id} className="border-b border-panel-border align-top">
                                    <td className="px-4 py-3">
                                        <div className="font-medium text-panel-heading">{`${r.prenom} ${r.nom}`.trim()}</div>
                                        <div className="text-panel-text">{[r.email, r.telephone].filter(Boolean).join(' · ')}</div>
                                        <div className="text-panel-text">{[r.pays, r.code_qr, jourMois(r.created_at)].filter(Boolean).join(' · ')}</div>
                                        {r.message_client && <div className="text-panel-text mt-1 max-w-xs whitespace-pre-line">{r.message_client}</div>}
                                    </td>
                                    <td className="px-4 py-3 text-panel-text">{sejour(r)}</td>
                                    <td className="px-4 py-3 text-panel-text">{options(r)}</td>
                                    <td className="px-4 py-3 text-right font-medium text-panel-heading whitespace-nowrap tabular-nums">{montant(r.montant_total, r.devise)}</td>
                                    <td className="px-4 py-3">{selectStatut(r)}</td>
                                    <td className="px-4 py-3">{r.logement_id ? champUnite(r) : <span className="text-panel-text">-</span>}</td>
                                    <td className="px-4 py-3">{champNotes(r)}</td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            </>)}
        </div>
    )
}

// ─── Passagers par jour et par circuit ────────────────────────

function PassagersVue({ offre }: { offre: Offre }) {
    const { t } = useTranslation()
    const { catalogue, reservations } = offre
    const [navetteId, setNavetteId] = useState('')
    const navette = catalogue.navettes.find(n => n.id === navetteId) ?? catalogue.navettes[0]
    const jours = navette ? joursCircuit(navette, catalogue.evenement, catalogue.departs) : []
    const [jourChoisi, setJourChoisi] = useState('')
    const jour = jours.includes(jourChoisi) ? jourChoisi : (jours[0] ?? '')
    // Circuit à départs : liste par départ (heure, sens), ou tous les départs du jour.
    const departs = navette ? departsCircuit(catalogue.departs, navette.id).filter(d => joursDepart(d, navette, catalogue.evenement).includes(jour)) : []
    const [departChoisi, setDepartChoisi] = useState('')
    const depart = departs.find(d => d.id === departChoisi)
    const passagers = navette && jour ? listePassagers(reservations, navette.id, jour, depart?.id) : []
    const total = passagers.reduce((s, r) => s + r.personnes, 0)
    const trajets = (r: SejourReservation) => (r.options ?? []).filter(l => l.navette_id === navette?.id)
        .flatMap(l => (l.creneaux ?? []).filter(c => c.jour === jour))
        .map(c => departs.find(d => d.id === c.depart_id)).filter((d): d is SejourDepart => !!d)
        .map(d => `${d.heure} ${t(LIBELLES_SENS[d.sens]).toLowerCase()}`).join(', ')
    const lienExport = (params: string) => `${API}/export?evenement_id=${encodeURIComponent(catalogue.evenement.id)}&quoi=passagers${params}`
    const libelleLogement = (id: string | null) => {
        const l = catalogue.logements.find(x => x.id === id)
        return l ? `${l.site} · ${l.type}` : t('Non logé')
    }
    const [recherche, setRecherche] = useState('')
    const [scanner, setScanner] = useState(false)
    const visibles = passagers.filter(r => correspond(recherche, `${r.prenom} ${r.nom}`, r.code_qr))
    // Scanner ce départ : seulement le jour du trajet (le serveur contrôle la date du Bénin).
    // « Tous les départs » : le prochain départ de la journée.
    const aujourdhui = jourBenin()
    const departScan = depart ?? (departs.length ? prochainDepart(departs, heureBenin()) : null)

    if (!catalogue.navettes.length) {
        return (
            <div className={`${carte} text-center py-14`}>
                <Bus size={34} className="mx-auto text-panel-muted mb-2" aria-hidden />
                <p className="text-sm text-panel-text"><T>Aucun circuit de navette saisi. Ajoutez-en dans l’onglet Offre.</T></p>
            </div>
        )
    }

    return (
        <div className="space-y-4">
            {navette && jour === aujourdhui && (
                <button type="button" onClick={() => setScanner(true)} data-scanner-depart className={`${boutonVert} w-full justify-center sm:w-auto min-h-12 text-[15px]`}>
                    <QrCode size={18} /> {depart ? t('Scanner ce départ') : departs.length ? t('Scanner le prochain départ ({h})', { h: departScan?.heure ?? '' }) : t('Scanner ce circuit')}
                </button>
            )}
            {scanner && navette && (
                <TicketScanner cible={cibleNavette(catalogue.evenement, navette, departScan)} offre={offre} limiter="sejours"
                    onClose={() => setScanner(false)} />
            )}
            <div className="flex flex-wrap items-center gap-2">
                <select value={navette?.id ?? ''} onChange={e => setNavetteId(e.target.value)} className={`${champ} sm:w-auto`} aria-label={t('Circuit')}>
                    {catalogue.navettes.map(n => <option key={n.id} value={n.id}>{n.circuit}</option>)}
                </select>
                <select value={jour} onChange={e => setJourChoisi(e.target.value)} className={`${champ} sm:w-auto`} aria-label={t('Jour')}>
                    {jours.map(j => <option key={j} value={j}>{dateCourte(j)}</option>)}
                </select>
                {departs.length > 0 && (
                    <select value={depart?.id ?? ''} onChange={e => setDepartChoisi(e.target.value)} className={`${champ} sm:w-auto`} aria-label={t('Départ')}>
                        <option value="">{t('Tous les départs')}</option>
                        {departs.map(d => <option key={d.id} value={d.id}>{`${d.heure} · ${t(LIBELLES_SENS[d.sens])}`}</option>)}
                    </select>
                )}
                <span className="text-[13px] text-panel-text">
                    {depart
                        ? t('{p} sur {c}', { p: accord(t, total, '1 passager', '{n} passagers'), c: accord(t, capaciteDepartJour(depart, jour, catalogue.vehicules), '1 place', '{n} places') })
                        : departs.length
                            ? t('{p}, tous départs', { p: accord(t, total, '1 passager', '{n} passagers') })
                            : t('{p} sur {c}', { p: accord(t, total, '1 passager', '{n} passagers'), c: accord(t, navette ? capaciteNavetteJour(navette, jour, catalogue.vehicules) : 0, '1 place', '{n} places') })}
                </span>
                <div className="ml-auto flex flex-wrap gap-2">
                    {navette && jour && (
                        <a href={lienExport(`&navette_id=${encodeURIComponent(navette.id)}&jour=${jour}${depart ? `&depart_id=${encodeURIComponent(depart.id)}` : ''}`)} className={boutonDiscret}>
                            <DownloadSimple size={13} /> {depart ? t('Exporter ce départ') : t('Exporter ce jour')}
                        </a>
                    )}
                    <a href={lienExport('')} className={boutonDiscret}><DownloadSimple size={13} /> <T>Exporter tous les jours et circuits</T></a>
                </div>
            </div>

            {!passagers.length ? (
                <div className={`${carte} text-center py-14`}>
                    <Users size={34} className="mx-auto text-panel-muted mb-2" aria-hidden />
                    <p className="text-sm text-panel-text">{depart ? t('Aucun passager à ce départ.') : t('Aucun passager ce jour sur ce circuit.')}</p>
                </div>
            ) : (<>
                <RechercheListe valeur={recherche} onChange={setRecherche} />
                {/* Téléphone : une carte par réservation, appel et WhatsApp au pouce. */}
                <ul className="space-y-2 md:hidden" data-cartes-passagers>
                    {visibles.map(r => (
                        <CartePersonne key={r.id} nom={`${r.prenom} ${r.nom}`.trim()} code={r.code_qr} telephone={r.telephone}
                            etat={<span style={{ color: COULEUR_STATUT[r.statut] }}>{t(LIBELLES_STATUT[r.statut])}</span>}
                            lignes={[
                                accord(t, r.personnes, '1 personne', '{n} personnes'),
                                departs.length ? trajets(r) : '',
                                [libelleLogement(r.logement_id), r.unite_attribuee].filter(Boolean).join(' · '),
                            ]} />
                    ))}
                    {!visibles.length && <li className="text-sm text-panel-text py-6 text-center">{t('Personne ne correspond à « {q} ».', { q: recherche })}</li>}
                </ul>
                <div className={`${carte} overflow-x-auto hidden md:block`}>
                    <table className="w-full text-xs">
                        <thead>
                            <tr className="border-b border-panel-border text-xs text-panel-text">
                                <th className="text-left font-medium px-4 py-3"><T>Code</T></th>
                                <th className="text-left font-medium px-4 py-3"><T>Nom</T></th>
                                <th className="text-left font-medium px-4 py-3"><T>Téléphone</T></th>
                                <th className="text-right font-medium px-4 py-3"><T>Personnes</T></th>
                                {departs.length > 0 && <th className="text-left font-medium px-4 py-3"><T>Trajets du jour</T></th>}
                                <th className="text-left font-medium px-4 py-3"><T>Logement</T></th>
                                <th className="text-left font-medium px-4 py-3"><T>Unité</T></th>
                                <th className="text-left font-medium px-4 py-3"><T>Statut</T></th>
                            </tr>
                        </thead>
                        <tbody>
                            {visibles.map(r => (
                                <tr key={r.id} className="border-b border-panel-border">
                                    <td className="px-4 py-2.5 font-mono text-panel-text">{r.code_qr}</td>
                                    <td className="px-4 py-2.5 font-medium text-panel-heading">{`${r.prenom} ${r.nom}`.trim()}</td>
                                    <td className="px-4 py-2.5 text-panel-text">{r.telephone || '-'}</td>
                                    <td className="px-4 py-2.5 text-right text-panel-heading tabular-nums">{r.personnes}</td>
                                    {departs.length > 0 && <td className="px-4 py-2.5 text-panel-text tabular-nums whitespace-nowrap">{trajets(r) || '-'}</td>}
                                    <td className="px-4 py-2.5 text-panel-text">{libelleLogement(r.logement_id)}</td>
                                    <td className="px-4 py-2.5 text-panel-text">{r.unite_attribuee || '-'}</td>
                                    <td className="px-4 py-2.5" style={{ color: COULEUR_STATUT[r.statut] }}>{t(LIBELLES_STATUT[r.statut])}</td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            </>)}
        </div>
    )
}

// ─── Listes terrain sur téléphone : recherche et cartes ───────

function RechercheListe({ valeur, onChange }: { valeur: string; onChange: (v: string) => void }) {
    const { t } = useTranslation()
    return (
        <label className="block">
            <span className="sr-only">{t('Rechercher par nom ou code')}</span>
            <input type="search" value={valeur} onChange={e => onChange(e.target.value)} placeholder={t('Rechercher : nom ou code')}
                enterKeyHint="search" autoComplete="off" className={`${champ} min-h-12 text-base`} />
        </label>
    )
}

/** Une personne d'une liste terrain : nom, code, état, et les gestes d'appel. */
function CartePersonne({ nom, code, telephone, etat, lignes }: {
    nom: string; code: string; telephone: string; etat: React.ReactNode; lignes: string[]
}) {
    const { t } = useTranslation()
    const wa = telephone ? lienWhatsApp(telephone) : null
    return (
        <li className={`${carte} p-4`} data-carte-personne>
            <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                    <p className="text-base font-medium text-panel-heading truncate">{nom}</p>
                    <p className="font-mono text-[15px] text-panel-text truncate">{code}</p>
                </div>
                <span className="shrink-0 text-[15px] font-medium">{etat}</span>
            </div>
            {lignes.filter(Boolean).map(l => <p key={l} className="mt-1 text-[15px] text-panel-text">{l}</p>)}
            {telephone && (
                <div className="mt-3 grid grid-cols-2 gap-2">
                    <a href={lienAppel(telephone)} className={`${boutonDiscret} min-h-11 justify-center text-[15px]`}><Phone size={18} aria-hidden /> {t('Appeler')}</a>
                    {wa ? <a href={wa} target="_blank" rel="noopener noreferrer" className={`${boutonDiscret} min-h-11 justify-center text-[15px]`}><WhatsappLogo size={18} aria-hidden /> WhatsApp</a> : <span />}
                </div>
            )}
        </li>
    )
}

// ─── Arrivées au logement (accueil, Kevin 04/12) ──────────────

const heureBj = (iso: string) =>
    new Date(iso).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', timeZone: 'Africa/Porto-Novo' })

function ArriveesVue({ offre }: { offre: Offre }) {
    const { t } = useTranslation()
    const { catalogue, reservations } = offre
    const ev = catalogue.evenement
    const aujourdhui = jourBenin()
    const [arrivees, setArrivees] = useState<ArriveeConsignee[] | null>(null)
    const [erreur, setErreur] = useState('')
    const [version, setVersion] = useState(0)
    const [jourChoisi, setJourChoisi] = useState('')
    const [filtre, setFiltre] = useState<'tous' | 'manquants' | 'arrives'>('tous')
    const [recherche, setRecherche] = useState('')
    const [scanner, setScanner] = useState(false)
    const recharger = useCallback(() => setVersion(v => v + 1), [])

    useEffect(() => {
        let annule = false
        ;(async () => {
            try {
                const j = await appel(`${API}/arrivees?evenement_id=${encodeURIComponent(ev.id)}`)
                if (!annule) { setArrivees(j.arrivees || []); setErreur('') }
            } catch (e) {
                if (!annule) setErreur(e instanceof Error ? e.message : String(e))
            }
        })()
        return () => { annule = true }
    }, [ev.id, version])

    // Jours où quelqu'un arrive, et aujourd'hui. Par défaut : aujourd'hui s'il y a des arrivées, sinon la prochaine.
    const actives = reservations.filter(r => !estExpiree(r))
    const joursArrivee = [...new Set(actives.filter(r => r.statut === 'payee' && r.logement_id).map(jourArrivee).filter((j): j is string => !!j))]
    const jours = [...new Set([aujourdhui, ...joursArrivee])].sort()
    const jourDefaut = joursArrivee.includes(aujourdhui) ? aujourdhui : (joursArrivee.find(j => j > aujourdhui) ?? aujourdhui)
    const jour = jours.includes(jourChoisi) ? jourChoisi : jourDefaut
    const duJour = arriveesDuJour(actives, arrivees ?? [], jour)
    const manquants = duJour.attendus - duJour.arrives
    const libelleLogement = (id: string | null) => {
        const l = catalogue.logements.find(x => x.id === id)
        return l ? `${l.site} · ${l.type}` : ''
    }
    const lignes = duJour.lignes
        .filter(l => filtre === 'tous' || (filtre === 'arrives' ? !!l.arrivee : !l.arrivee))
        .filter(l => correspond(recherche, `${l.reservation.prenom} ${l.reservation.nom}`, l.reservation.code_qr))

    return (
        <div className="space-y-4" data-arrivees>
            <div className="flex flex-wrap items-center gap-2">
                <select value={jour} onChange={e => setJourChoisi(e.target.value)} className={`${champ} sm:w-auto`} aria-label={t('Jour')}>
                    {jours.map(j => <option key={j} value={j}>{dateCourte(j)}{j === aujourdhui ? ` (${t('aujourd’hui')})` : ''}</option>)}
                </select>
                <p className="text-[15px] text-panel-text" data-compteur-arrivees>
                    <span className="text-2xl font-medium text-panel-heading tabular-nums">{duJour.arrives} / {duJour.attendus}</span> {t('arrivés')}
                </p>
                <div className="ml-auto flex flex-wrap gap-2">
                    <button onClick={recharger} className={boutonDiscret}><T>Actualiser</T></button>
                    {jour === aujourdhui && (
                        <button onClick={() => setScanner(true)} className={boutonVert} data-scanner-arrivees><QrCode size={14} /> <T>Scanner les arrivées</T></button>
                    )}
                </div>
            </div>

            <div role="group" aria-label={t('Filtrer')} className="flex flex-wrap gap-2">
                {([['tous', t('Attendus'), duJour.attendus], ['arrives', t('Arrivés'), duJour.arrives], ['manquants', t('Manquants'), manquants]] as const).map(([f, libelle, n]) => (
                    <button key={f} type="button" aria-pressed={filtre === f} onClick={() => setFiltre(f)}
                        className={`inline-flex min-h-11 items-center gap-2 rounded-xl px-4 text-[15px] font-medium transition-colors ${filtre === f ? 'bg-panel-active text-panel-heading ring-1 ring-inset ring-panel-border' : 'text-panel-text hover:text-panel-heading hover:bg-panel-hover'}`}>
                        {libelle} <span className="tabular-nums">{n}</span>
                    </button>
                ))}
            </div>

            {erreur && <p role="alert" className="flex items-center gap-2 text-[13px] font-medium text-panel-retard bg-panel-badge p-3 rounded-xl"><Warning size={14} aria-hidden /> {erreur}</p>}

            {arrivees === null && !erreur ? (
                <div className="flex justify-center py-14"><CircleNotch size={24} className="animate-spin text-panel-accent" /></div>
            ) : !duJour.attendus ? (
                <div className={`${carte} text-center py-14`}>
                    <DoorOpen size={34} className="mx-auto text-panel-muted mb-2" aria-hidden />
                    <p className="text-sm text-panel-text"><T>Aucune arrivée attendue ce jour.</T></p>
                </div>
            ) : (<>
                <RechercheListe valeur={recherche} onChange={setRecherche} />
                <ul className="grid gap-2 md:grid-cols-2">
                    {lignes.map(({ reservation: r, arrivee }) => (
                        <CartePersonne key={r.id} nom={`${r.prenom} ${r.nom}`.trim()} code={r.code_qr} telephone={r.telephone}
                            etat={arrivee
                                ? <span className="text-[color:var(--sej-payee)]">{t('Arrivé à {h}', { h: heureBj(arrivee.created_at) })}</span>
                                : <span className="panel-etat panel-etat-attente">{t('Attendu')}</span>}
                            lignes={[
                                arrivee
                                    ? t('{n} sur {p} · validé par {a}', { n: arrivee.personnes, p: r.personnes, a: arrivee.par || t('l’équipe') })
                                    : accord(t, r.personnes, '1 personne', '{n} personnes'),
                                [libelleLogement(r.logement_id), r.unite_attribuee && t('Unité {u}', { u: r.unite_attribuee })].filter(Boolean).join(' · '),
                                jourArrivee(r) !== jour ? t('Arrivée prévue le {d}', { d: dateCourte(jourArrivee(r)) }) : '',
                            ]} />
                    ))}
                    {!lignes.length && <li className="text-sm text-panel-text py-6 text-center md:col-span-2">{t('Personne dans cette liste.')}</li>}
                </ul>
            </>)}

            {scanner && (
                <TicketScanner cible={{ type: 'accueil', evenement_id: ev.id, evenement_titre: ev.titre || ev.slug, heure: '' }}
                    offre={offre} limiter="sejours" onChange={recharger} onClose={() => { setScanner(false); recharger() }} />
            )}
        </div>
    )
}

// ─── Montées dans la navette (scan des justificatifs) ─────────

interface Montee { id: string; reservation_id: string; navette_id: string; depart_id?: string | null; jour: string; passager: number; created_at: string }

function MonteesVue({ offre }: { offre: Offre }) {
    const { t } = useTranslation()
    const { catalogue, reservations } = offre
    const ev = catalogue.evenement
    const [navetteId, setNavetteId] = useState('')
    const navette = catalogue.navettes.find(n => n.id === navetteId) ?? catalogue.navettes[0]
    const jours = navette ? joursCircuit(navette, ev, catalogue.departs) : []
    const aujourdhui = jourBenin()
    const [jourChoisi, setJourChoisi] = useState('')
    const jour = jours.includes(jourChoisi) ? jourChoisi : (jours.includes(aujourdhui) ? aujourdhui : (jours[0] ?? ''))
    // Circuit à départs : le scan se fait départ par départ ; par défaut, le prochain départ du jour.
    const departs = navette ? departsCircuit(catalogue.departs, navette.id).filter(d => joursDepart(d, navette, ev).includes(jour)) : []
    const [departChoisi, setDepartChoisi] = useState('')
    const depart = departs.find(d => d.id === departChoisi)
        ?? (jour === aujourdhui ? prochainDepart(departs, heureBenin()) : departs[0]) ?? null
    const [montees, setMontees] = useState<Montee[] | null>(null)
    const [erreur, setErreur] = useState('')
    const [scanner, setScanner] = useState(false)
    const [version, setVersion] = useState(0)
    const recharger = useCallback(() => setVersion(v => v + 1), [])

    useEffect(() => {
        let annule = false
        ;(async () => {
            try {
                const j = await appel(`${API}/montees?evenement_id=${encodeURIComponent(ev.id)}`)
                if (annule) return
                setMontees(j.montees || [])
                setErreur('')
            } catch (e) {
                if (!annule) setErreur(e instanceof Error ? e.message : String(e))
            }
        })()
        return () => { annule = true }
    }, [ev.id, version])

    if (!catalogue.navettes.length) {
        return (
            <div className={`${carte} text-center py-14`}>
                <Bus size={34} className="mx-auto text-panel-muted mb-2" aria-hidden />
                <p className="text-sm text-panel-text"><T>Aucun circuit de navette saisi. Ajoutez-en dans l’onglet Offre.</T></p>
            </div>
        )
    }

    const resa = (id: string) => reservations.find(r => r.id === id)
    const duJour = (montees ?? []).filter(m => navette && m.navette_id === navette.id && m.jour === jour && (!depart || m.depart_id === depart.id))
    const payees = navette && jour ? placesPayees(reservations, navette.id, jour, depart?.id) : 0

    return (
        <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-2">
                <select value={navette?.id ?? ''} onChange={e => setNavetteId(e.target.value)} className={`${champ} sm:w-auto`} aria-label={t('Circuit')}>
                    {catalogue.navettes.map(n => <option key={n.id} value={n.id}>{n.circuit}</option>)}
                </select>
                <select value={jour} onChange={e => setJourChoisi(e.target.value)} className={`${champ} sm:w-auto`} aria-label={t('Jour')}>
                    {jours.map(j => <option key={j} value={j}>{dateCourte(j)}{j === aujourdhui ? ` (${t('aujourd’hui')})` : ''}</option>)}
                </select>
                {departs.length > 0 && (
                    <select value={depart?.id ?? ''} onChange={e => setDepartChoisi(e.target.value)} className={`${champ} sm:w-auto`} aria-label={t('Départ')}
                        aria-describedby={jour === aujourdhui ? 'montee-depart-aide' : undefined}>
                        {departs.map(d => <option key={d.id} value={d.id}>{`${d.heure} · ${t(LIBELLES_SENS[d.sens])}`}</option>)}
                    </select>
                )}
                <span className="text-[13px] text-panel-text">{t('{m} sur {p}', { m: accord(t, duJour.length, '1 montée', '{n} montées'), p: accord(t, payees, '1 place payée', '{n} places payées') })}</span>
                <div className="ml-auto flex flex-wrap gap-2">
                    <button onClick={recharger} className={boutonDiscret}><T>Actualiser</T></button>
                    {navette && jours.includes(aujourdhui) && (
                        <button onClick={() => setScanner(true)} className={boutonVert}><QrCode size={14} /> <T>Scanner les montées</T></button>
                    )}
                </div>
            </div>

            {navette && !jours.includes(aujourdhui) && (
                <p className="text-[13px] text-panel-text"><T>Ce circuit ne roule pas aujourd’hui : le scan n’est possible que le jour du trajet.</T></p>
            )}
            {departs.length > 0 && jour === aujourdhui && depart && (
                <p id="montee-depart-aide" className="text-[13px] text-panel-text">
                    {t('Départ proposé : {h} ({s}), le prochain de la journée. Le scan vérifie que le passager a réservé ce départ.', { h: depart.heure, s: t(LIBELLES_SENS[depart.sens]).toLowerCase() })}
                </p>
            )}
            {erreur && <p className="flex items-center gap-2 text-[13px] font-medium text-panel-retard bg-panel-badge p-3 rounded-xl"><Warning size={14} aria-hidden /> {erreur}</p>}

            {montees === null ? (
                <div className="flex justify-center py-14"><CircleNotch size={24} className="animate-spin text-panel-accent" /></div>
            ) : !duJour.length ? (
                <div className={`${carte} text-center py-14`}>
                    <QrCode size={34} className="mx-auto text-panel-muted mb-2" aria-hidden />
                    <p className="text-sm text-panel-text"><T>Aucune montée enregistrée ce jour sur ce circuit.</T></p>
                </div>
            ) : (
                <div className={`${carte} overflow-x-auto`}>
                    <table className="w-full text-xs">
                        <thead>
                            <tr className="border-b border-panel-border text-xs text-panel-text">
                                <th className="text-left font-medium px-4 py-3"><T>Heure</T></th>
                                <th className="text-left font-medium px-4 py-3"><T>Nom</T></th>
                                <th className="text-left font-medium px-4 py-3"><T>Passager</T></th>
                                <th className="text-left font-medium px-4 py-3"><T>Code</T></th>
                                <th className="text-left font-medium px-4 py-3"><T>Téléphone</T></th>
                            </tr>
                        </thead>
                        <tbody>
                            {duJour.map(m => {
                                const r = resa(m.reservation_id)
                                return (
                                    <tr key={m.id} className="border-b border-panel-border">
                                        <td className="px-4 py-2.5 text-panel-text whitespace-nowrap">
                                            {new Date(m.created_at).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', timeZone: 'Africa/Porto-Novo' })}
                                        </td>
                                        <td className="px-4 py-2.5 font-medium text-panel-heading">{r ? `${r.prenom} ${r.nom}`.trim() : '-'}</td>
                                        <td className="px-4 py-2.5 text-panel-text">{m.passager} / {r?.personnes ?? '?'}</td>
                                        <td className="px-4 py-2.5 font-mono text-panel-text">{r?.code_qr ?? '-'}</td>
                                        <td className="px-4 py-2.5 text-panel-text">{r?.telephone || '-'}</td>
                                    </tr>
                                )
                            })}
                        </tbody>
                    </table>
                </div>
            )}

            {scanner && navette && (
                <TicketScanner
                    cible={cibleNavette(ev, navette, depart)}
                    offre={offre}
                    limiter="sejours"
                    onChange={recharger}
                    onClose={() => { setScanner(false); recharger() }}
                />
            )}
        </div>
    )
}
