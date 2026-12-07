// ══════════════════════════════════════════════════════════════
//  SÉJOURS ÉVÉNEMENTIELS (Vodun Days 2027 et suivants) — logique pure
//
//  RGB loue en bloc des appartements (SImAU), les meuble et les reloue à
//  la nuit ; elle vend aussi des passes navette, des transferts et des
//  packs. Ce module ne touche ni la base ni le réseau : il est importé par
//  les routes API (recalcul serveur, contrôle des capacités) ET par les
//  panneaux Admin/Agent (tableau de bord, liste de passagers).
//
//  Aucun prix, site, capacité ou horaire ici : tout vient des tables
//  sejour_* saisies dans les panneaux.
//
//  Règle de prix :
//   • logement : unités × prix du séjour d'une unité. Pour N nuits, le
//     prix le MOINS CHER parmi les combinaisons de mois (30 nuits), de
//     semaines (7 nuits) et de nuits, par recherche exacte (prixLogement).
//     Les unités valent au moins ⌈personnes / capacité de l'unité⌉ ;
//   • option : prix × (personnes si « par personne », sinon 1), × pour un
//     pass navette jour : jours choisis (tarif « jour ») ou trajets choisis
//     (tarif « trajet ») ;
//   • total = logement + options, recalculé côté serveur, prix figés dans
//     la réservation.
//
//  Départs de navette (rotations, Kevin 03/12/2026) : un circuit peut avoir
//  des départs à heure fixe, aller ou retour. Le client choisit alors ses
//  trajets jour par jour (au plus un aller et un retour par jour) et les
//  places se comptent par départ. Sans départ actif, le circuit garde la
//  capacité du jour (capaciteNavetteJour).
// ══════════════════════════════════════════════════════════════

/** `a_rembourser` : payée après l'échéance alors que la place a été revendue (Kevin, 02/12/2026). */
export const STATUTS_RESERVATION = ['pre_reservation', 'attente_paiement', 'payee', 'a_rembourser', 'annulee'] as const
export type StatutReservation = (typeof STATUTS_RESERVATION)[number]

/** Statuts qui retiennent une place (logement, navette, option à quantité limitée). */
export const STATUTS_ACTIFS: readonly StatutReservation[] = ['pre_reservation', 'attente_paiement', 'payee']

export const LIBELLES_STATUT: Record<StatutReservation, string> = {
    pre_reservation: 'Pré-réservation',
    attente_paiement: 'En attente de paiement',
    payee: 'Payée',
    a_rembourser: 'À rembourser',
    annulee: 'Annulée',
}

export const TYPES_OPTION = ['navette_jour', 'navette_sejour', 'transfert_aeroport', 'pack'] as const
export type TypeOption = (typeof TYPES_OPTION)[number]

export const LIBELLES_TYPE_OPTION: Record<TypeOption, string> = {
    navette_jour: 'Pass navette jour',
    navette_sejour: 'Pass navette séjour',
    transfert_aeroport: 'Transfert aéroport',
    pack: 'Pack',
}

export const DEVISES_SEJOUR = ['XOF', 'EUR', 'USD'] as const

export const SENS_DEPART = ['aller', 'retour'] as const
export type SensDepart = (typeof SENS_DEPART)[number]
export const LIBELLES_SENS: Record<SensDepart, string> = { aller: 'Aller', retour: 'Retour' }

/** Prix d'un pass navette jour : par jour (aller et retour compris, défaut) ou par trajet. */
export const TARIFS_NAVETTE = ['jour', 'trajet'] as const
export type TarifNavette = (typeof TARIFS_NAVETTE)[number]
export const LIBELLES_TARIF_NAVETTE: Record<TarifNavette, string> = {
    jour: 'Par jour, aller et retour compris',
    trajet: 'Par trajet',
}

/** Nuits d'un bloc « semaine » et d'un bloc « mois » des tarifs dégressifs. */
export const NUITS_SEMAINE = 7
export const NUITS_MOIS = 30

// ─── Modèle ───────────────────────────────────────────────────

export interface SejourEvenement {
    id: string
    slug: string
    titre: string
    description: string
    lieu: string
    date_debut: string
    date_fin: string
    devise: string
    publie: boolean
    preresa_active: boolean
    paiement_actif: boolean
    nuits_a_la_carte: boolean
    conditions_annulation: string
    telephone_permanence: string
    /** Phase 2 : délai pour payer une réservation, en minutes (0 = réservation payante fermée). */
    delai_paiement_minutes?: number
    /**
     * Période de location des appartements (Kevin, 03/12) : peut déborder
     * des dates de l'occasion. Vide : les dates de l'occasion.
     */
    location_debut?: string | null
    location_fin?: string | null
}

export interface SejourLogement {
    id: string
    evenement_id: string
    site: string
    type: string
    description: string
    capacite_personnes: number
    nombre_unites: number
    prix_nuit: number
    equipements: string[]
    photos: string[]
    temps_trajet: string
    /** Fiche (Kevin, 02/12) : affichées au client si renseignées. */
    chambres?: number | null
    salles_de_bain?: number | null
    surface_m2?: number | null
    /** Tarifs dégressifs (Kevin, 03/12) : prix d'un bloc de 7 et de 30 nuits, pour une unité. */
    prix_semaine?: number | null
    prix_mois?: number | null
    /** Séjour minimum, en nuits (vide : 1). */
    nuits_min?: number | null
    /**
     * Location à la journée, sans nuit (Kevin, 03/12). Une journée D occupe
     * l'unité D, comme la nuit qui commence le soir de D.
     */
    journee_possible?: boolean
    /** Prix d'une journée pour une unité. */
    prix_journee?: number | null
    /** Heures de la journée, affichées telles quelles (ex. « 10:00 – 18:00 »). */
    heures_journee?: string
    cout_bloc: number
    cout_ameublement: number
    actif: boolean
}

export interface SejourForfait {
    id: string
    evenement_id: string
    libelle: string
    date_arrivee: string
    date_depart: string
    actif: boolean
}

export interface SejourOption {
    id: string
    evenement_id: string
    type: TypeOption
    libelle: string
    description: string
    prix: number
    par_personne: boolean
    /** Quantité maximale vendable (null = sans limite). */
    capacite: number | null
    /** Pour un pack : donne accès à la navette pendant le séjour. */
    inclut_navette: boolean
    /** Pass navette jour : prix par jour (défaut) ou par trajet. */
    tarif_navette?: TarifNavette
    actif: boolean
}

/**
 * Un bus (ou minibus) affecté à un circuit (Kevin, 02/12) : ses places
 * s'additionnent pour faire la capacité du circuit, jour par jour. Sans
 * aucun véhicule saisi, le circuit garde sa capacité « places par jour ».
 */
export interface SejourVehicule {
    id: string
    evenement_id: string
    navette_id: string
    nom: string
    immatriculation: string
    places: number
    /** Jours de service ; vide = tous les jours du circuit. */
    jours: string[]
    actif: boolean
    /** Fiche montrée au client (Kevin, 03/12) : photos, caractéristiques, texte. */
    photos?: string[]
    equipements?: string[]
    description?: string
}

export interface SejourNavette {
    id: string
    evenement_id: string
    circuit: string
    transporteur: string
    points_prise_en_charge: string[]
    horaires: string[]
    /** Jours de service ; vide = tous les jours de l'événement. */
    jours: string[]
    /** Places par jour sur ce circuit. */
    capacite_places: number
    cout_jour: number
    actif: boolean
}

/**
 * Un départ de navette à heure fixe (rotation), aller ou retour. Ses places :
 * celles du bus affecté s'il est en service et roule ce jour-là, sinon ses
 * propres places. Un même bus peut faire plusieurs départs dans la journée.
 */
export interface SejourDepart {
    id: string
    evenement_id: string
    navette_id: string
    sens: SensDepart
    /** HH:MM, heure du Bénin. */
    heure: string
    /** Vide : les points de prise en charge du circuit. */
    point_depart: string
    /** Jours où il roule ; vide = tous les jours de service du circuit. */
    jours: string[]
    vehicule_id: string | null
    /** Places sans bus (ou bus absent ce jour-là). */
    places: number | null
    actif: boolean
}

/** Un trajet choisi : tel départ, tel jour. */
export interface Creneau {
    jour: string
    depart_id: string
}

/** Ligne d'option figée dans une réservation (prix unitaire au moment de la demande). */
export interface LigneOption {
    option_id: string
    type: TypeOption
    libelle: string
    prix_unitaire: number
    quantite: number
    /** Jours de navette couverts (vide pour les options sans navette). */
    jours: string[]
    navette_id: string | null
    /** Trajets choisis, quand le circuit a des départs (au plus un aller et un retour par jour). */
    creneaux?: Creneau[]
    total: number
}

export interface SejourReservation {
    id: string
    evenement_id: string
    code_qr: string
    statut: StatutReservation
    nom: string
    prenom: string
    email: string
    telephone: string
    pays: string
    personnes: number
    logement_id: string | null
    unites: number
    forfait_id: string | null
    date_arrivee: string | null
    date_depart: string | null
    nuits: number
    prix_nuit: number
    montant_logement: number
    options: LigneOption[]
    montant_total: number
    devise: string
    order_id: string | null
    unite_attribuee: string
    notes: string
    message_client: string
    created_at: string
    updated_at: string
    /** Phase 2 : échéance du paiement (attente_paiement) ; passée, la place est libérée. */
    expire_le?: string | null
    /**
     * Location à la journée : dates louées, sans nuit. date_arrivee et
     * date_depart encadrent alors ces journées (première, dernière + 1).
     */
    journees?: string[] | null
}

/** Bus vu par le calcul : l'id sert aux départs qui lui sont affectés. */
export type VehiculeCalcul = Pick<SejourVehicule, 'navette_id' | 'places' | 'jours' | 'actif'> & { id?: string }
export type DepartCalcul = Pick<SejourDepart, 'id' | 'navette_id' | 'sens' | 'heure' | 'jours' | 'vehicule_id' | 'places' | 'actif'>

/** Ce dont le calcul a besoin : jamais les coûts internes. */
export interface CatalogueVente {
    evenement: Pick<SejourEvenement, 'date_debut' | 'date_fin' | 'devise' | 'nuits_a_la_carte' | 'location_debut' | 'location_fin'>
    logements: Pick<SejourLogement, 'id' | 'type' | 'capacite_personnes' | 'nombre_unites' | 'prix_nuit' | 'prix_semaine' | 'prix_mois'
        | 'nuits_min' | 'journee_possible' | 'prix_journee' | 'actif'>[]
    forfaits: Pick<SejourForfait, 'id' | 'date_arrivee' | 'date_depart' | 'actif'>[]
    options: Pick<SejourOption, 'id' | 'type' | 'libelle' | 'prix' | 'par_personne' | 'capacite' | 'inclut_navette' | 'tarif_navette' | 'actif'>[]
    navettes: Pick<SejourNavette, 'id' | 'circuit' | 'jours' | 'capacite_places' | 'actif'>[]
    vehicules?: VehiculeCalcul[]
    departs?: DepartCalcul[]
}

/** Catalogue complet (panneaux internes) : coûts compris. */
export interface CatalogueInterne {
    evenement: SejourEvenement
    logements: SejourLogement[]
    forfaits: SejourForfait[]
    options: SejourOption[]
    navettes: SejourNavette[]
    vehicules?: SejourVehicule[]
    departs?: SejourDepart[]
}

export type ReservationCapacite = Pick<
    SejourReservation,
    'id' | 'statut' | 'personnes' | 'logement_id' | 'unites' | 'date_arrivee' | 'date_depart' | 'options' | 'expire_le' | 'journees'
>

export type Resultat<T> = { ok: true; valeur: T } | { ok: false; erreur: string }
const ko = <T>(erreur: string): Resultat<T> => ({ ok: false, erreur })

export const arrondi = (x: number) => Math.round(x * 100) / 100

/**
 * Réservation en attente de paiement dont l'échéance est passée : elle ne
 * retient plus de place. Le statut ne change pas en base ; un paiement qui
 * arrive quand même la fait passer à « payée ».
 */
export const estExpiree = (r: Pick<SejourReservation, 'statut' | 'expire_le'>, maintenant = Date.now()) =>
    r.statut === 'attente_paiement' && !!r.expire_le && Date.parse(r.expire_le) <= maintenant

/** Un seul argument : utilisable tel quel dans `.filter(estActive)`. */
export const estActive = (r: Pick<SejourReservation, 'statut' | 'expire_le'>) =>
    STATUTS_ACTIFS.includes(r.statut) && !estExpiree(r)

// ─── Dates (ISO AAAA-MM-JJ, calcul en UTC) ────────────────────

const RE_DATE = /^\d{4}-\d{2}-\d{2}$/
const JOUR_MS = 86_400_000

export function estDateIso(v: unknown): v is string {
    if (typeof v !== 'string' || !RE_DATE.test(v)) return false
    const [a, m, j] = v.split('-').map(Number)
    const d = new Date(Date.UTC(a, m - 1, j))
    return d.getUTCFullYear() === a && d.getUTCMonth() === m - 1 && d.getUTCDate() === j
}

const enJours = (iso: string) => Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10)) / JOUR_MS
const versIso = (jours: number) => new Date(jours * JOUR_MS).toISOString().slice(0, 10)

/** Date ISO décalée de `jours` jours (négatif : vers le passé). */
export const decalerDate = (iso: string, jours: number) => versIso(enJours(iso) + jours)

/** Jours de `de` à `a` (négatif si `a` précède `de`). Dates supposées valides. */
export const ecartJours = (de: string, a: string) => enJours(a) - enJours(de)

/** Nombre de nuits entre l'arrivée et le départ (0 si dates invalides ou inversées). */
export function nombreNuits(arrivee: string, depart: string): number {
    if (!estDateIso(arrivee) || !estDateIso(depart)) return 0
    return Math.max(0, enJours(depart) - enJours(arrivee))
}

/** Dates des nuits passées (date du soir), départ exclu. */
export function nuitsEntre(arrivee: string, depart: string): string[] {
    const n = nombreNuits(arrivee, depart)
    const d0 = n > 0 ? enJours(arrivee) : 0
    return Array.from({ length: n }, (_, i) => versIso(d0 + i))
}

/** Jours du premier au dernier, inclus. */
export function joursEntre(debut: string, fin: string): string[] {
    if (!estDateIso(debut) || !estDateIso(fin) || fin < debut) return []
    return [...nuitsEntre(debut, fin), fin]
}

export const joursEvenement = (ev: Pick<SejourEvenement, 'date_debut' | 'date_fin'>) => joursEntre(ev.date_debut, ev.date_fin)
export const nuitsEvenement = (ev: Pick<SejourEvenement, 'date_debut' | 'date_fin'>) => nuitsEntre(ev.date_debut, ev.date_fin)

type PeriodeEvenement = Pick<SejourEvenement, 'date_debut' | 'date_fin' | 'location_debut' | 'location_fin'>

/** Période où l'on peut louer les appartements : celle saisie, sinon les dates de l'occasion. */
export function periodeLocation(ev: PeriodeEvenement): { debut: string; fin: string } {
    const debut = estDateIso(ev.location_debut) ? ev.location_debut : ev.date_debut
    const fin = estDateIso(ev.location_fin) ? ev.location_fin : ev.date_fin
    return fin > debut ? { debut, fin } : { debut: ev.date_debut, fin: ev.date_fin }
}

/** Nuits louables (date du soir) : celles de la période de location. */
export const nuitsLocation = (ev: PeriodeEvenement) => {
    const p = periodeLocation(ev)
    return nuitsEntre(p.debut, p.fin)
}

// ─── Prix d'un séjour : nuits, semaines, mois ─────────────────

export interface TarifLogement {
    mois: number
    semaines: number
    nuits: number
    /** Prix du séjour pour une unité. */
    total: number
    /** Écart avec le prix à la nuit (N × prix par nuit), pour une unité ; 0 sans tarif dégressif. */
    economie: number
}

/**
 * Prix d'un séjour de `n` nuits pour une unité : le moins cher pour le
 * client parmi toutes les combinaisons de mois (30 nuits), de semaines
 * (7 nuits) et de nuits qui couvrent au moins `n` nuits. Recherche exacte
 * (jamais un découpage glouton) : un bloc plus cher que les nuits qu'il
 * remplace n'est jamais retenu, et deux semaines peuvent coûter moins que
 * 13 nuits. À prix égal, le moins de blocs possible.
 */
export function prixLogement(
    lg: Pick<SejourLogement, 'prix_nuit' | 'prix_semaine' | 'prix_mois'>,
    n: number,
): TarifLogement {
    const pn = Number(lg.prix_nuit) || 0
    const ps = Number(lg.prix_semaine) > 0 ? Number(lg.prix_semaine) : 0
    const pm = Number(lg.prix_mois) > 0 ? Number(lg.prix_mois) : 0
    const nuits = Math.max(0, Math.floor(n) || 0)
    let best = { mois: 0, semaines: 0, nuits, total: nuits * pn }
    for (let m = 0; m <= (pm ? Math.ceil(nuits / NUITS_MOIS) : 0); m++) {
        const apresMois = Math.max(0, nuits - m * NUITS_MOIS)
        for (let s = 0; s <= (ps ? Math.ceil(apresMois / NUITS_SEMAINE) : 0); s++) {
            const reste = Math.max(0, apresMois - s * NUITS_SEMAINE)
            const total = m * pm + s * ps + reste * pn
            if (total < best.total - 1e-9) best = { mois: m, semaines: s, nuits: reste, total }
        }
    }
    return { ...best, total: arrondi(best.total), economie: arrondi(Math.max(0, nuits * pn - best.total)) }
}

// ─── Départs de navette (rotations) ───────────────────────────

const RE_HEURE = /^([01]\d|2[0-3]):[0-5]\d$/
export const estHeure = (v: unknown): v is string => typeof v === 'string' && RE_HEURE.test(v)

const parHeure = (a: Pick<DepartCalcul, 'heure' | 'sens'>, b: Pick<DepartCalcul, 'heure' | 'sens'>) =>
    a.heure.localeCompare(b.heure) || a.sens.localeCompare(b.sens)

/** Départs en service d'un circuit, triés par heure. */
export function departsCircuit<D extends DepartCalcul>(departs: D[] | undefined, navetteId: string): D[] {
    return (departs ?? []).filter(d => d.navette_id === navetteId && d.actif).sort(parHeure)
}

/** Le circuit vend-il ses places par départ ? */
export const aDesDeparts = (departs: DepartCalcul[] | undefined, navetteId: string) =>
    (departs ?? []).some(d => d.navette_id === navetteId && d.actif)

const rouleLe = (dep: Pick<DepartCalcul, 'jours'>, jour: string) => !dep.jours?.length || dep.jours.includes(jour)

/** Jours où roule un départ : ses jours déclarés, parmi les jours de service du circuit. */
export function joursDepart(
    dep: Pick<DepartCalcul, 'jours'>,
    nav: Pick<SejourNavette, 'jours'>,
    ev: Pick<SejourEvenement, 'date_debut' | 'date_fin'>,
): string[] {
    return joursServiceNavette(nav, ev).filter(j => rouleLe(dep, j))
}

/**
 * Jours où l'on peut monter dans le circuit : ses jours de service ; s'il a
 * des départs, seulement ceux où au moins un départ roule.
 */
export function joursCircuit(
    nav: Pick<SejourNavette, 'id' | 'jours'>,
    ev: Pick<SejourEvenement, 'date_debut' | 'date_fin'>,
    departs?: DepartCalcul[],
): string[] {
    const service = joursServiceNavette(nav, ev)
    const deps = departsCircuit(departs, nav.id)
    return deps.length ? service.filter(j => deps.some(d => rouleLe(d, j))) : service
}

/** Bus affecté au départ, s'il est en service et roule ce jour-là. */
export function busDuDepart(
    dep: Pick<DepartCalcul, 'vehicule_id'>,
    jour: string,
    vehicules?: VehiculeCalcul[],
): VehiculeCalcul | null {
    if (!dep.vehicule_id) return null
    const bus = (vehicules ?? []).find(v => v.id === dep.vehicule_id)
    return bus && bus.actif && (!bus.jours?.length || bus.jours.includes(jour)) ? bus : null
}

/** Places d'un départ un jour donné : son bus s'il roule, sinon ses propres places, sinon 0. */
export function capaciteDepartJour(
    dep: Pick<DepartCalcul, 'vehicule_id' | 'places'>,
    jour: string,
    vehicules?: VehiculeCalcul[],
): number {
    const bus = busDuDepart(dep, jour, vehicules)
    return bus ? Number(bus.places) || 0 : Number(dep.places) || 0
}

/** Jours où le circuit roule : ses jours déclarés, bornés à l'événement. */
export function joursServiceNavette(
    nav: Pick<SejourNavette, 'jours'>,
    ev: Pick<SejourEvenement, 'date_debut' | 'date_fin'>,
): string[] {
    const jours = joursEvenement(ev)
    if (!nav.jours?.length) return jours
    const choisis = new Set(nav.jours)
    return jours.filter(j => choisis.has(j))
}

/**
 * Places d'un circuit un jour donné : somme des véhicules actifs qui roulent
 * ce jour-là ; sans véhicule saisi pour ce circuit, ses « places par jour ».
 */
export function capaciteNavetteJour(
    nav: Pick<SejourNavette, 'id' | 'capacite_places'>,
    jour: string,
    vehicules?: Pick<SejourVehicule, 'navette_id' | 'places' | 'jours' | 'actif'>[],
): number {
    const duCircuit = (vehicules ?? []).filter(v => v.navette_id === nav.id)
    if (!duCircuit.length) return Number(nav.capacite_places) || 0
    return duCircuit
        .filter(v => v.actif && (!v.jours?.length || v.jours.includes(jour)))
        .reduce((s, v) => s + (Number(v.places) || 0), 0)
}

export const donneAccesNavette = (o: Pick<SejourOption, 'type' | 'inclut_navette'>) =>
    o.type === 'navette_jour' || o.type === 'navette_sejour' || (o.type === 'pack' && o.inclut_navette)

// ─── Demande du client → devis recalculé ──────────────────────

export interface DemandeOption {
    option_id: string
    jours?: string[]
    navette_id?: string | null
    /** Trajets choisis jour par jour (circuit à départs). */
    creneaux?: Creneau[]
}

export interface DemandeSejour {
    personnes: number
    logement_id?: string | null
    unites?: number | null
    forfait_id?: string | null
    date_arrivee?: string | null
    date_depart?: string | null
    /** Location à la journée : dates choisies (remplace arrivée et départ). */
    journees?: string[]
    options?: DemandeOption[]
}

export interface Devis {
    personnes: number
    logement_id: string | null
    unites: number
    forfait_id: string | null
    date_arrivee: string | null
    date_depart: string | null
    nuits: number
    prix_nuit: number
    montant_logement: number
    /** Détail du prix du logement (mois, semaines, nuits, économie), pour une unité. */
    tarif_logement?: TarifLogement
    /** Location à la journée : dates louées (nuits = 0). */
    journees?: string[]
    options: LigneOption[]
    montant_total: number
    devise: string
}

const texteOuNull = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, 64) : null)

/**
 * Lit un corps JSON non fiable. Ne fait confiance à rien : chaque champ est
 * retypé. Les montants envoyés par le navigateur sont ignorés.
 */
export function lireDemande(corps: unknown): DemandeSejour {
    const c = (corps && typeof corps === 'object' ? corps : {}) as Record<string, unknown>
    const brutes = Array.isArray(c.options) ? c.options.slice(0, 20) : []
    const options: DemandeOption[] = []
    for (const o of brutes) {
        if (!o || typeof o !== 'object') continue
        const r = o as Record<string, unknown>
        const id = texteOuNull(r.option_id)
        if (!id) continue
        const creneaux = Array.isArray(r.creneaux)
            ? r.creneaux.slice(0, 120).flatMap(c => {
                const x = (c && typeof c === 'object' ? c : {}) as Record<string, unknown>
                const depart = texteOuNull(x.depart_id)
                return estDateIso(x.jour) && depart ? [{ jour: x.jour, depart_id: depart }] : []
            })
            : []
        options.push({
            option_id: id,
            jours: Array.isArray(r.jours) ? r.jours.filter(estDateIso).slice(0, 60) : [],
            navette_id: texteOuNull(r.navette_id),
            ...(creneaux.length ? { creneaux } : {}),
        })
    }
    const unites = c.unites === undefined || c.unites === null || c.unites === '' ? null : Number(c.unites)
    const journees = Array.isArray(c.journees) ? [...new Set(c.journees.filter(estDateIso))].sort().slice(0, 60) : []
    return {
        personnes: Number(c.personnes),
        logement_id: texteOuNull(c.logement_id),
        unites,
        forfait_id: texteOuNull(c.forfait_id),
        date_arrivee: texteOuNull(c.date_arrivee),
        date_depart: texteOuNull(c.date_depart),
        ...(journees.length ? { journees } : {}),
        options,
    }
}

/**
 * Recalcule le prix d'une demande à partir du catalogue. Refuse tout ce qui
 * n'est pas en vente (inactif, hors dates, mal configuré).
 */
export function calculerDevis(d: DemandeSejour, cat: CatalogueVente): Resultat<Devis> {
    const ev = cat.evenement
    const personnes = d.personnes
    if (!Number.isSafeInteger(personnes) || personnes < 1) return ko('Nombre de personnes invalide.')

    let logement_id: string | null = null
    let forfait_id: string | null = null
    let date_arrivee: string | null = null
    let date_depart: string | null = null
    let unites = 0
    let nuits = 0
    let prix_nuit = 0
    let tarif_logement: TarifLogement | undefined
    let journees: string[] = []
    let montant_journees = 0

    if (d.logement_id && d.journees?.length) {
        // Location à la journée : des dates précises, sans nuit.
        const lg = cat.logements.find(l => l.id === d.logement_id)
        if (!lg || !lg.actif) return ko('Logement indisponible.')
        if (!lg.journee_possible) return ko('Ce logement ne se loue pas à la journée.')
        if (!(lg.capacite_personnes > 0) || !(Number(lg.prix_journee) > 0)) {
            return ko('Logement non configuré : capacité ou prix de la journée manquant.')
        }
        if (d.forfait_id) return ko('Un forfait se réserve à la nuit, pas à la journée.')
        journees = [...new Set(d.journees)].sort()
        if (!journees.every(estDateIso)) return ko('Dates de journée invalides.')
        const periode = periodeLocation(ev)
        if (journees.some(j => j < periode.debut || j >= periode.fin)) return ko('Journée hors de la période de location.')
        const minimum = Math.ceil(personnes / lg.capacite_personnes)
        unites = d.unites == null ? minimum : d.unites
        if (!Number.isSafeInteger(unites) || unites < minimum) {
            return ko(`Il faut au moins ${minimum} logement(s) pour ${personnes} personne(s).`)
        }
        logement_id = lg.id
        date_arrivee = journees[0]
        date_depart = decalerDate(journees[journees.length - 1], 1)
        prix_nuit = lg.prix_nuit
        montant_journees = arrondi(unites * journees.length * Number(lg.prix_journee))
    } else if (d.logement_id) {
        const lg = cat.logements.find(l => l.id === d.logement_id)
        if (!lg || !lg.actif) return ko('Logement indisponible.')
        if (!(lg.capacite_personnes > 0) || !(lg.prix_nuit > 0)) {
            return ko('Logement non configuré : capacité ou prix manquant.')
        }

        if (d.forfait_id) {
            const f = cat.forfaits.find(x => x.id === d.forfait_id)
            if (!f || !f.actif) return ko('Forfait indisponible.')
            forfait_id = f.id
            date_arrivee = f.date_arrivee
            date_depart = f.date_depart
        } else {
            if (!ev.nuits_a_la_carte) return ko('Choisissez un forfait : les nuits à la carte ne sont pas ouvertes.')
            date_arrivee = d.date_arrivee ?? null
            date_depart = d.date_depart ?? null
        }

        if (!estDateIso(date_arrivee) || !estDateIso(date_depart)) return ko('Dates de séjour invalides.')
        if (date_depart <= date_arrivee) return ko('La date de départ doit suivre la date d’arrivée.')
        const periode = periodeLocation(ev)
        if (date_arrivee < periode.debut || date_depart > periode.fin) {
            return ko('Dates hors de la période de location.')
        }

        const minimum = Math.ceil(personnes / lg.capacite_personnes)
        unites = d.unites == null ? minimum : d.unites
        if (!Number.isSafeInteger(unites) || unites < minimum) {
            return ko(`Il faut au moins ${minimum} logement(s) pour ${personnes} personne(s).`)
        }
        logement_id = lg.id
        nuits = nombreNuits(date_arrivee, date_depart)
        const nuitsMin = Number(lg.nuits_min) || 0
        if (nuits < nuitsMin) return ko(`Séjour de ${nuitsMin} nuits minimum pour ce logement.`)
        prix_nuit = lg.prix_nuit
        tarif_logement = prixLogement(lg, nuits)
    }

    const montant_logement = tarif_logement ? arrondi(unites * tarif_logement.total) : montant_journees
    const navettesOuvertes = cat.navettes.filter(n => n.actif)
    const lignes: LigneOption[] = []

    for (const demande of d.options ?? []) {
        const opt = cat.options.find(o => o.id === demande.option_id)
        if (!opt || !opt.actif) return ko('Option indisponible.')
        if (!(opt.prix >= 0)) return ko('Option mal configurée.')

        let navette_id: string | null = null
        let jours: string[] = []
        let creneaux: Creneau[] = []
        if (donneAccesNavette(opt)) {
            const nav = demande.navette_id
                ? navettesOuvertes.find(n => n.id === demande.navette_id)
                : navettesOuvertes.length === 1 ? navettesOuvertes[0] : undefined
            if (!nav) return ko(navettesOuvertes.length ? 'Choisissez un circuit de navette.' : 'Aucun circuit de navette ouvert.')
            navette_id = nav.id
            const service = joursCircuit(nav, ev, cat.departs)
            if (opt.type === 'navette_jour') {
                jours = [...new Set(demande.jours ?? [])].sort()
                if (!jours.length) return ko('Choisissez au moins un jour de navette.')
                if (jours.some(j => !service.includes(j))) return ko('Jour de navette hors service.')
            } else {
                // Pass séjour ou pack : les jours du séjour (ses journées, à la journée), sinon tout l'événement.
                const a = date_arrivee
                const b = date_depart
                jours = journees.length ? service.filter(j => journees.includes(j))
                    : a && b ? service.filter(j => j >= a && j <= b) : service
                if (!jours.length) return ko('Aucun jour de navette sur ces dates.')
            }
            if (aDesDeparts(cat.departs, nav.id)) {
                const c = lireCreneaux(demande.creneaux ?? [], jours, nav, ev, cat.departs ?? [])
                if (!c.ok) return ko(c.erreur)
                creneaux = c.valeur
            } else if (opt.type === 'navette_jour' && opt.tarif_navette === 'trajet') {
                return ko(`Tarif au trajet : le circuit « ${nav.circuit} » n’a aucun horaire de départ.`)
            }
        }

        const parJourOuTrajet = opt.tarif_navette === 'trajet' ? creneaux.length : jours.length
        const quantite = (opt.par_personne ? personnes : 1) * (opt.type === 'navette_jour' ? parJourOuTrajet : 1)
        lignes.push({
            option_id: opt.id,
            type: opt.type,
            libelle: opt.libelle,
            prix_unitaire: opt.prix,
            quantite,
            jours,
            navette_id,
            ...(creneaux.length ? { creneaux } : {}),
            total: arrondi(opt.prix * quantite),
        })
    }

    if (!logement_id && !lignes.length) return ko('Choisissez un logement ou au moins une option.')

    return {
        ok: true,
        valeur: {
            personnes,
            logement_id,
            unites,
            forfait_id,
            date_arrivee,
            date_depart,
            nuits,
            prix_nuit,
            montant_logement,
            ...(tarif_logement ? { tarif_logement } : {}),
            ...(journees.length ? { journees } : {}),
            options: lignes,
            montant_total: arrondi(montant_logement + lignes.reduce((s, l) => s + l.total, 0)),
            devise: ev.devise,
        },
    }
}

/**
 * Trajets choisis pour un circuit à départs : chaque jour réservé a au
 * moins un trajet, au plus un aller et un retour ; chaque départ est en
 * service, de ce circuit, et roule ce jour-là. Triés par jour puis heure.
 */
function lireCreneaux(
    demandes: Creneau[],
    jours: string[],
    nav: Pick<SejourNavette, 'id' | 'jours'>,
    ev: Pick<SejourEvenement, 'date_debut' | 'date_fin'>,
    departs: DepartCalcul[],
): Resultat<Creneau[]> {
    const vus = new Set<string>()
    const choisis: (Creneau & { dep: DepartCalcul })[] = []
    for (const c of demandes) {
        if (vus.has(`${c.jour}|${c.depart_id}`)) continue
        vus.add(`${c.jour}|${c.depart_id}`)
        const dep = departs.find(x => x.id === c.depart_id)
        if (!dep) return ko('Horaire de navette inconnu : rechargez la page.')
        if (dep.navette_id !== nav.id) return ko('Cet horaire appartient à un autre circuit.')
        if (!dep.actif) return ko(`Le départ de ${dep.heure} n’est plus proposé : choisissez un autre horaire.`)
        if (!jours.includes(c.jour)) return ko(`Horaire choisi pour un jour non réservé (${c.jour}).`)
        if (!joursDepart(dep, nav, ev).includes(c.jour)) return ko(`Le départ de ${dep.heure} ne roule pas le ${c.jour}.`)
        choisis.push({ ...c, dep })
    }
    for (const jour of jours) {
        const duJour = choisis.filter(c => c.jour === jour)
        if (!duJour.length) return ko(`Choisissez un horaire de navette pour le ${jour}.`)
        if (duJour.filter(c => c.dep.sens === 'aller').length > 1) return ko(`Un seul aller par jour : le ${jour}.`)
        if (duJour.filter(c => c.dep.sens === 'retour').length > 1) return ko(`Un seul retour par jour : le ${jour}.`)
    }
    choisis.sort((a, b) => a.jour.localeCompare(b.jour) || parHeure(a.dep, b.dep))
    return { ok: true, valeur: choisis.map(c => ({ jour: c.jour, depart_id: c.depart_id })) }
}

// ─── Capacités ────────────────────────────────────────────────

/**
 * Places de navette tenues → personnes. Clé « navette|jour » (circuit sans
 * départ), ou « navette|jour|départ » pour chaque trajet choisi : un
 * passager compte une fois par jour et circuit, ou une fois par départ.
 */
export function passagersNavette(r: Pick<SejourReservation, 'personnes' | 'options'>): Map<string, number> {
    const m = new Map<string, number>()
    for (const l of r.options ?? []) {
        if (!l.navette_id) continue
        if (l.creneaux?.length) {
            for (const c of l.creneaux) m.set(`${l.navette_id}|${c.jour}|${c.depart_id}`, r.personnes)
        } else {
            for (const j of l.jours ?? []) m.set(`${l.navette_id}|${j}`, r.personnes)
        }
    }
    return m
}

/** La réservation monte-t-elle dans ce circuit ce jour-là (ou à ce départ, si précisé) ? */
export function monteLe(r: Pick<SejourReservation, 'personnes' | 'options'>, navetteId: string, jour: string, departId?: string | null): boolean {
    const p = passagersNavette(r)
    if (departId) return p.has(`${navetteId}|${jour}|${departId}`)
    return p.has(`${navetteId}|${jour}`) || [...p.keys()].some(k => k.startsWith(`${navetteId}|${jour}|`))
}

// ─── Accueil au logement (arrivées) ───────────────────────────

/** « 2 janv. » : date d'un message à l'agent. */
export const jourCourt = (iso: string) =>
    new Date(`${iso}T00:00:00Z`).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', timeZone: 'UTC' })

/** Jour d'arrivée au logement : première journée louée, sinon la date d'arrivée. */
export const jourArrivee = (r: Pick<SejourReservation, 'date_arrivee' | 'journees'>): string | null =>
    r.journees?.length ? [...r.journees].sort()[0] : r.date_arrivee

/** Premier jour APRÈS le séjour : lendemain de la dernière journée, sinon la date de départ. */
const finSejour = (r: Pick<SejourReservation, 'date_depart' | 'journees'>): string | null =>
    r.journees?.length ? decalerDate([...r.journees].sort().slice(-1)[0], 1) : r.date_depart

/**
 * L'arrivée au logement peut-elle être enregistrée ce jour-là (heure du
 * Bénin) ? Réservation payée de cet événement, avec un logement, pendant
 * le séjour. La veille de l'arrivée prévue : acceptée avec un avertissement
 * (décision de Kevin, 04/12) ; plus tôt ou après le séjour : refusée.
 * L'unicité (une arrivée par réservation) est vérifiée par la base.
 */
export function controlerArrivee(
    r: Pick<SejourReservation, 'evenement_id' | 'statut' | 'logement_id' | 'date_arrivee' | 'date_depart' | 'journees'>,
    evenementId: string,
    jour: string,
): { ok: true; avertissement: string } | { ok: false; erreur: string; statut: number } {
    const ko = (erreur: string, statut = 403) => ({ ok: false as const, erreur, statut })
    if (r.evenement_id !== evenementId) return ko('Justificatif d’un autre événement.')
    if (r.statut !== 'payee') return ko('Réservation non payée : arrivée refusée.')
    if (!r.logement_id) return ko('Aucun logement sur cette réservation.')
    const debut = jourArrivee(r)
    const fin = finSejour(r)
    if (!debut || !estDateIso(debut) || !fin || !estDateIso(fin)) return ko('Dates du séjour absentes : vérifiez la réservation.', 409)
    const avance = ecartJours(jour, debut)
    if (avance > 1) return ko(`Arrivée prévue le ${jourCourt(debut)} : trop tôt.`)
    if (jour >= fin) return ko(`Séjour terminé : départ le ${jourCourt(fin)}.`)
    return { ok: true, avertissement: avance === 1 ? `En avance d’un jour : arrivée prévue le ${jourCourt(debut)}.` : '' }
}

/** Arrivée consignée, telle que la renvoie /api/agent/sejours/arrivees. */
export interface ArriveeConsignee {
    id: string
    reservation_id: string
    jour: string
    personnes: number
    created_at: string
    /** Nom de l'agent qui l'a validée. */
    par: string
}

/**
 * Arrivées d'un jour : réservations payées avec logement attendues ce jour-là
 * (ou arrivées ce jour-là, en avance), chacune avec son arrivée si elle est
 * consignée. Manquants d'abord, puis par nom.
 */
export function arriveesDuJour<R extends Pick<SejourReservation, 'id' | 'statut' | 'logement_id' | 'date_arrivee' | 'journees' | 'nom'>>(
    reservations: R[],
    arrivees: ArriveeConsignee[],
    jour: string,
): { lignes: { reservation: R; arrivee: ArriveeConsignee | null }[]; attendus: number; arrives: number } {
    const parResa = new Map(arrivees.map(a => [a.reservation_id, a]))
    const lignes = reservations
        .filter(r => r.statut === 'payee' && r.logement_id && (jourArrivee(r) === jour || parResa.get(r.id)?.jour === jour))
        .map(reservation => ({ reservation, arrivee: parResa.get(reservation.id) ?? null }))
        .sort((a, b) => Number(!!a.arrivee) - Number(!!b.arrivee) || a.reservation.nom.localeCompare(b.reservation.nom, 'fr'))
    return { lignes, attendus: lignes.length, arrives: lignes.filter(l => l.arrivee).length }
}

/**
 * Dates où la réservation occupe ses unités : ses nuits (date du soir), ou
 * ses journées. Une journée D et la nuit qui commence le soir de D
 * occupent la même case : on ne vend pas les deux sur la même unité.
 */
export function datesOccupees(r: Pick<SejourReservation, 'date_arrivee' | 'date_depart' | 'journees'>): string[] {
    if (r.journees?.length) return r.journees
    return r.date_arrivee && r.date_depart ? nuitsEntre(r.date_arrivee, r.date_depart) : []
}

const unitesPrises = (actives: ReservationCapacite[], logementId: string, nuit: string) =>
    actives
        .filter(r => r.logement_id === logementId && datesOccupees(r).includes(nuit))
        .reduce((s, r) => s + r.unites, 0)

const placesPrises = (actives: ReservationCapacite[], cle: string) =>
    actives.reduce((s, r) => s + (passagersNavette(r).get(cle) ?? 0), 0)

const quantiteOption = (actives: ReservationCapacite[], optionId: string) =>
    actives.reduce((s, r) => s + (r.options ?? []).filter(l => l.option_id === optionId).reduce((a, l) => a + l.quantite, 0), 0)

/**
 * Vérifie qu'une demande tient dans les capacités restantes : unités de
 * logement par nuit, places de navette par jour et par circuit, quantité
 * des options plafonnées. `ignorerId` exclut la réservation elle-même
 * (réactivation d'une réservation annulée).
 */
export function verifierCapacites(
    demande: Pick<Devis, 'personnes' | 'logement_id' | 'unites' | 'date_arrivee' | 'date_depart' | 'options'> & { journees?: string[] | null },
    existantes: ReservationCapacite[],
    cat: Pick<CatalogueVente, 'logements' | 'navettes' | 'options' | 'vehicules' | 'departs'>,
    ignorerId?: string,
): Resultat<null> {
    const actives = existantes.filter(r => estActive(r) && r.id !== ignorerId)

    if (demande.logement_id) {
        const lg = cat.logements.find(l => l.id === demande.logement_id)
        if (!lg) return ko('Logement inconnu.')
        for (const date of datesOccupees(demande)) {
            if (unitesPrises(actives, lg.id, date) + demande.unites > lg.nombre_unites) {
                return ko(demande.journees?.length
                    ? `Plus assez de logements « ${lg.type} » le ${date}.`
                    : `Plus assez de logements « ${lg.type} » la nuit du ${date}.`)
            }
        }
    }

    for (const [cle, personnes] of passagersNavette(demande)) {
        const [navId, jour, departId] = cle.split('|')
        const nav = cat.navettes.find(n => n.id === navId)
        if (!nav) return ko('Circuit de navette inconnu.')
        if (departId) {
            const dep = (cat.departs ?? []).find(x => x.id === departId)
            if (!dep) return ko('Horaire de navette inconnu.')
            if (placesPrises(actives, cle) + personnes > capaciteDepartJour(dep, jour, cat.vehicules)) {
                return ko(`Départ de ${dep.heure} (${dep.sens}) complet le ${jour}.`)
            }
        } else if (placesPrises(actives, cle) + personnes > capaciteNavetteJour(nav, jour, cat.vehicules)) {
            return ko(`Navette « ${nav.circuit} » complète le ${jour}.`)
        }
    }

    const demandees = new Map<string, number>()
    for (const l of demande.options) demandees.set(l.option_id, (demandees.get(l.option_id) ?? 0) + l.quantite)
    for (const [optionId, quantite] of demandees) {
        const opt = cat.options.find(o => o.id === optionId)
        if (!opt || opt.capacite == null) continue
        if (quantiteOption(actives, optionId) + quantite > opt.capacite) {
            return ko(`Option « ${opt.libelle} » complète.`)
        }
    }

    return { ok: true, valeur: null }
}

/** Ce qui reste à vendre, pour la page publique (aucune donnée personnelle). */
/** Places vendues sur un départ, ce jour-là. */
const placesDepart = (actives: ReservationCapacite[], navId: string, jour: string, depId: string) =>
    placesPrises(actives, `${navId}|${jour}|${depId}`)

/**
 * Ce qui reste à vendre, pour la page publique (aucune donnée personnelle).
 * Logements : par nuit de la période de location. Circuits : par jour ; pour
 * un circuit à départs, le jour vaut le départ le moins rempli (le groupe
 * peut-il encore monter ce jour-là ?), et `departs` donne chaque départ.
 */
export function disponibilites(cat: CatalogueVente, existantes: ReservationCapacite[]) {
    const actives = existantes.filter(estActive)
    const nuits = nuitsLocation(cat.evenement)
    const logements: Record<string, Record<string, number>> = {}
    for (const lg of cat.logements) {
        logements[lg.id] = Object.fromEntries(nuits.map(n => [n, Math.max(0, lg.nombre_unites - unitesPrises(actives, lg.id, n))]))
    }
    const navettes: Record<string, Record<string, number>> = {}
    const departs: Record<string, Record<string, number>> = {}
    for (const nav of cat.navettes) {
        const deps = departsCircuit(cat.departs, nav.id)
        for (const dep of deps) {
            departs[dep.id] = Object.fromEntries(joursDepart(dep, nav, cat.evenement)
                .map(j => [j, Math.max(0, capaciteDepartJour(dep, j, cat.vehicules) - placesDepart(actives, nav.id, j, dep.id))]))
        }
        navettes[nav.id] = Object.fromEntries(joursCircuit(nav, cat.evenement, cat.departs).map(j => [j, deps.length
            ? Math.max(0, ...deps.map(dep => departs[dep.id][j] ?? 0))
            : Math.max(0, capaciteNavetteJour(nav, j, cat.vehicules) - placesPrises(actives, `${nav.id}|${j}`))]))
    }
    const options: Record<string, number | null> = {}
    for (const o of cat.options) {
        options[o.id] = o.capacite == null ? null : Math.max(0, o.capacite - quantiteOption(actives, o.id))
    }
    return { logements, navettes, departs, options }
}

// ─── Tableau de bord ──────────────────────────────────────────

export interface DepartJour {
    depart_id: string
    sens: SensDepart
    heure: string
    capacite: number
    vendues: number
}

export interface NavetteJour {
    navette_id: string
    circuit: string
    capacite: number
    /**
     * capacite du jour : somme des véhicules qui roulent ce jour-là ; pour un
     * circuit à départs, somme des places de ses départs (places-trajets), et
     * `departs` détaille chaque départ.
     */
    jours: { jour: string; capacite: number; vendues: number; departs?: DepartJour[] }[]
}

export interface TableauDeBord {
    parStatut: Record<StatutReservation, number>
    personnes: number
    ca_prevu: number
    ca_encaisse: number
    nuits_disponibles: number
    nuits_vendues: number
    nuits_payees: number
    taux_occupation: number
    taux_occupation_paye: number
    cout_bloc: number
    cout_ameublement: number
    cout_navettes: number
    cout_total: number
    marge_prevue: number
    marge_encaissee: number
    navettes: NavetteJour[]
}

/** Unités × dates occupées (nuits, ou journées pour la location à la journée). */
const nuitsVendues = (rs: Pick<SejourReservation, 'unites' | 'date_arrivee' | 'date_depart' | 'journees'>[]) =>
    rs.reduce((s, r) => s + r.unites * datesOccupees(r).length, 0)

/**
 * Indicateurs de l'offre. « Prévu » = réservations actives (pré-réservées,
 * en attente, payées) ; « encaissé » = payées. Les coûts comptent toutes
 * les lignes saisies : désactiver un logement le retire de la vente, pas
 * du coût engagé.
 *
 * Marge = chiffre d'affaires − coût du bloc − ameublement − navettes.
 */
export function tableauDeBord(
    cat: CatalogueInterne,
    reservations: (ReservationCapacite & Pick<SejourReservation, 'montant_total'>)[],
): TableauDeBord {
    const parStatut = Object.fromEntries(STATUTS_RESERVATION.map(s => [s, 0])) as Record<StatutReservation, number>
    for (const r of reservations) if (r.statut in parStatut) parStatut[r.statut]++

    const actives = reservations.filter(estActive)
    const payees = reservations.filter(r => r.statut === 'payee')
    const somme = (rs: { montant_total: number }[]) => arrondi(rs.reduce((s, r) => s + (Number(r.montant_total) || 0), 0))

    const nbNuits = nuitsLocation(cat.evenement).length
    const nuits_disponibles = cat.logements.reduce((s, l) => s + l.nombre_unites * nbNuits, 0)
    const nuits_vendues = nuitsVendues(actives)
    const nuits_payees = nuitsVendues(payees)

    const cout_bloc = arrondi(cat.logements.reduce((s, l) => s + (Number(l.cout_bloc) || 0), 0))
    const cout_ameublement = arrondi(cat.logements.reduce((s, l) => s + (Number(l.cout_ameublement) || 0), 0))
    const cout_navettes = arrondi(cat.navettes.reduce(
        (s, n) => s + (Number(n.cout_jour) || 0) * joursServiceNavette(n, cat.evenement).length, 0))
    const cout_total = arrondi(cout_bloc + cout_ameublement + cout_navettes)

    const ca_prevu = somme(actives)
    const ca_encaisse = somme(payees)

    return {
        parStatut,
        personnes: actives.reduce((s, r) => s + r.personnes, 0),
        ca_prevu,
        ca_encaisse,
        nuits_disponibles,
        nuits_vendues,
        nuits_payees,
        taux_occupation: nuits_disponibles ? nuits_vendues / nuits_disponibles : 0,
        taux_occupation_paye: nuits_disponibles ? nuits_payees / nuits_disponibles : 0,
        cout_bloc,
        cout_ameublement,
        cout_navettes,
        cout_total,
        marge_prevue: arrondi(ca_prevu - cout_total),
        marge_encaissee: arrondi(ca_encaisse - cout_total),
        navettes: cat.navettes.map(n => {
            const deps = departsCircuit(cat.departs, n.id)
            return {
                navette_id: n.id,
                circuit: n.circuit,
                capacite: n.capacite_places,
                jours: joursCircuit(n, cat.evenement, cat.departs).map(jour => {
                    if (!deps.length) {
                        return { jour, capacite: capaciteNavetteJour(n, jour, cat.vehicules), vendues: placesPrises(actives, `${n.id}|${jour}`) }
                    }
                    const departs = deps.filter(dep => joursDepart(dep, n, cat.evenement).includes(jour)).map(dep => ({
                        depart_id: dep.id,
                        sens: dep.sens,
                        heure: dep.heure,
                        capacite: capaciteDepartJour(dep, jour, cat.vehicules),
                        vendues: placesDepart(actives, n.id, jour, dep.id),
                    }))
                    return {
                        jour,
                        capacite: departs.reduce((s, x) => s + x.capacite, 0),
                        vendues: departs.reduce((s, x) => s + x.vendues, 0),
                        departs,
                    }
                }),
            }
        }),
    }
}

// ─── Exploitation ─────────────────────────────────────────────

/** Date du jour au Bénin (AAAA-MM-JJ) : le jour de service d'une navette, quel que soit l'appareil. */
export const jourBenin = (d = new Date()) =>
    new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Porto-Novo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d)

/** Places payées sur ce circuit ce jour-là (à ce départ, si précisé) : la base du compte des montées. */
export function placesPayees(
    reservations: (ReservationCapacite & Pick<SejourReservation, 'nom'>)[],
    navetteId: string,
    jour: string,
    departId?: string | null,
): number {
    return listePassagers(reservations.filter(r => r.statut === 'payee'), navetteId, jour, departId)
        .reduce((s, r) => s + r.personnes, 0)
}

/** Réservations actives qui montent dans ce circuit ce jour-là (à ce départ, si précisé), triées par nom. */
export function listePassagers<R extends ReservationCapacite & Pick<SejourReservation, 'nom'>>(
    reservations: R[],
    navetteId: string,
    jour: string,
    departId?: string | null,
): R[] {
    return reservations
        .filter(r => estActive(r) && monteLe(r, navetteId, jour, departId))
        .sort((a, b) => a.nom.localeCompare(b.nom, 'fr'))
}

/**
 * Départ proposé à l'agent qui scanne : le prochain du jour (heure du
 * Bénin ≥ maintenant), sinon le dernier parti. `maintenant` : « HH:MM ».
 */
export function prochainDepart<D extends Pick<DepartCalcul, 'heure' | 'sens'>>(departs: D[], maintenant: string): D | null {
    const tries = [...departs].sort(parHeure)
    return tries.find(d => d.heure >= maintenant) ?? tries[tries.length - 1] ?? null
}

/** Heure du Bénin, « HH:MM ». */
export const heureBenin = (d = new Date()) =>
    new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Porto-Novo', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(d)

/**
 * Ids des réservations actives à qui la même unité est attribuée sur des
 * nuits qui se chevauchent, dans le même logement. Plusieurs unités
 * peuvent être saisies, séparées par des virgules.
 */
export function conflitsAttribution(
    reservations: (ReservationCapacite & Pick<SejourReservation, 'unite_attribuee'>)[],
): Set<string> {
    const unites = (s: string) => new Set((s || '').split(',').map(u => u.trim().toLowerCase()).filter(Boolean))
    const candidates = reservations
        .filter(r => estActive(r) && r.logement_id && r.date_arrivee && r.date_depart)
        .map(r => ({ id: r.id, logement: r.logement_id, dates: new Set(datesOccupees(r)), unites: unites(r.unite_attribuee) }))
        .filter(r => r.unites.size)
    const conflits = new Set<string>()
    for (let i = 0; i < candidates.length; i++) {
        for (let k = i + 1; k < candidates.length; k++) {
            const a = candidates[i]
            const b = candidates[k]
            if (a.logement !== b.logement || ![...a.dates].some(x => b.dates.has(x))) continue
            if ([...b.unites].some(u => a.unites.has(u))) {
                conflits.add(a.id)
                conflits.add(b.id)
            }
        }
    }
    return conflits
}

// ─── Export CSV (Excel, séparateur « ; ») ─────────────────────

/**
 * Une cellule CSV. Les noms et messages viennent du public : une valeur qui
 * commence par = + - @ serait exécutée comme formule par le tableur
 * (injection CSV). On la préfixe d'une apostrophe, sauf un simple nombre ou
 * numéro de téléphone.
 */
export function celluleCsv(v: unknown): string {
    let s = v == null ? '' : String(v)
    if (/^[=@\t\r]/.test(s) || (/^[+-]/.test(s) && !/^[+-][\d\s().]*$/.test(s))) s = `'${s}`
    return /[";\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

export function versCsv(entetes: string[], lignes: unknown[][]): string {
    // BOM UTF-8 : sans lui, Excel lit les accents de travers.
    return '\uFEFF' + [entetes, ...lignes].map(l => l.map(celluleCsv).join(';')).join('\r\n') + '\r\n'
}

// ─── Saisie de l'offre (panneaux Admin et Agent) ──────────────

export type TableOffre = 'evenements' | 'logements' | 'forfaits' | 'options' | 'navettes' | 'vehicules' | 'departs'

export const TABLES_OFFRE: Record<TableOffre, string> = {
    evenements: 'sejour_evenements',
    logements: 'sejour_logements',
    forfaits: 'sejour_forfaits',
    options: 'sejour_options',
    navettes: 'sejour_navettes',
    vehicules: 'sejour_vehicules',
    departs: 'sejour_departs',
}

export const estTableOffre = (t: unknown): t is TableOffre => typeof t === 'string' && Object.hasOwn(TABLES_OFFRE, t)

export type TypeChamp =
    | 'texte' | 'texte_long' | 'slug' | 'entier' | 'entier_optionnel' | 'montant' | 'montant_optionnel'
    | 'booleen' | 'date' | 'date_optionnelle' | 'liste' | 'jours' | 'choix'
    /** Heure « HH:MM ». */
    | 'heure'
    /** Référence à un circuit de navette de l'événement (liste déroulante). */
    | 'navette'
    /** Référence facultative à un bus du circuit (liste déroulante). */
    | 'vehicule'

export interface ChampOffre {
    cle: string
    type: TypeChamp
    libelle: string
    requis?: boolean
    /** Donnée interne (coût) : jamais servie par les routes publiques. */
    interne?: boolean
    choix?: readonly string[]
    libellesChoix?: Record<string, string>
    /** Phrase d'aide affichée sous le champ, pour un agent non technique. */
    aide?: string
    /** Liste saisie autrement qu'en texte multiligne : puces ou galerie de photos. */
    saisie?: 'puces' | 'photos'
    /** Nombre ou montant strictement supérieur à 0 (logement sans place ni prix refusé, Kevin 03/12). */
    positif?: boolean
    /** Nombre positif : ce qu'il compte, au singulier, pour le message « Au moins 1 personne. ». */
    unite?: string
}

/** Liste blanche des colonnes éditables, avec leur type. Source unique pour l'API et les formulaires. */
export const CHAMPS_OFFRE: Record<TableOffre, ChampOffre[]> = {
    evenements: [
        { cle: 'titre', type: 'texte', libelle: 'Titre', requis: true },
        { cle: 'slug', type: 'slug', libelle: 'Adresse de la page', requis: true,
            aide: 'Fin de l’adresse de l’offre sur le site : lettres minuscules, chiffres et tirets, sans espace ni accent.' },
        { cle: 'lieu', type: 'texte', libelle: 'Lieu' },
        { cle: 'date_debut', type: 'date', libelle: 'Première arrivée possible', requis: true },
        { cle: 'date_fin', type: 'date', libelle: 'Dernier départ possible', requis: true },
        { cle: 'devise', type: 'choix', libelle: 'Devise', choix: DEVISES_SEJOUR, requis: true,
            aide: 'Tous les prix de cette occasion sont dans cette devise.' },
        { cle: 'description', type: 'texte_long', libelle: 'Description' },
        { cle: 'conditions_annulation', type: 'texte_long', libelle: 'Conditions d’annulation et de remboursement' },
        { cle: 'telephone_permanence', type: 'texte', libelle: 'Numéro de permanence',
            aide: 'Numéro que le client peut appeler pendant son séjour.' },
        { cle: 'nuits_a_la_carte', type: 'booleen', libelle: 'Nuits à la carte ouvertes',
            aide: 'Le client choisit lui-même ses dates. Décoché : il choisit un forfait.' },
        { cle: 'location_debut', type: 'date_optionnelle', libelle: 'Location des appartements : à partir du',
            aide: 'Premier soir où l’on peut dormir dans un appartement. Peut être avant l’occasion (arriver une semaine plus tôt, par exemple). Vide : première arrivée possible.' },
        { cle: 'location_fin', type: 'date_optionnelle', libelle: 'Location des appartements : départ au plus tard le',
            aide: 'Dernier jour de départ d’un appartement. Peut être après l’occasion. Vide : dernier départ possible.' },
        { cle: 'publie', type: 'booleen', libelle: 'Offre visible sur le site' },
        { cle: 'preresa_active', type: 'booleen', libelle: 'Pré-réservations ouvertes',
            aide: 'Le client envoie une demande sans payer.' },
        { cle: 'paiement_actif', type: 'booleen', libelle: 'Paiement en ligne ouvert',
            aide: 'Le client paie en ligne pour confirmer sa place. Il faut aussi un délai pour payer.' },
        { cle: 'delai_paiement_minutes', type: 'entier', libelle: 'Délai pour payer (minutes)',
            aide: 'Temps laissé au client pour payer. Passé ce délai, sa place est libérée. 0 ferme le paiement en ligne.' },
    ],
    logements: [
        { cle: 'site', type: 'texte', libelle: 'Site', requis: true },
        { cle: 'type', type: 'texte', libelle: 'Type de logement', requis: true },
        { cle: 'capacite_personnes', type: 'entier', libelle: 'Personnes par unité', requis: true, positif: true, unite: 'personne',
            aide: 'Une unité est un appartement ou une chambre de ce bloc. Combien de personnes y dorment ?' },
        { cle: 'chambres', type: 'entier_optionnel', libelle: 'Chambres' },
        { cle: 'salles_de_bain', type: 'entier_optionnel', libelle: 'Salles de bain' },
        { cle: 'surface_m2', type: 'entier_optionnel', libelle: 'Surface (m²)' },
        { cle: 'nombre_unites', type: 'entier', libelle: 'Nombre d’unités louées', requis: true, positif: true, unite: 'unité',
            aide: 'Combien d’unités de ce type sont louées pour la période : c’est le stock vendu chaque nuit.' },
        { cle: 'prix_nuit', type: 'montant', libelle: 'Prix par nuit et par unité', requis: true, positif: true,
            aide: 'Ce que paie le client pour une unité et une nuit.' },
        { cle: 'prix_semaine', type: 'montant_optionnel', libelle: 'Prix pour 7 nuits (facultatif)',
            aide: 'Prix d’une semaine complète pour une unité. Le site prend toujours le total le moins cher pour le client : s’il est plus cher que 7 nuits, il est ignoré. Vide : pas de tarif semaine.' },
        { cle: 'prix_mois', type: 'montant_optionnel', libelle: 'Prix pour 30 nuits (facultatif)',
            aide: 'Prix d’un mois (30 nuits) pour une unité. Même règle : seulement s’il fait baisser le total. Vide : pas de tarif mois.' },
        { cle: 'nuits_min', type: 'entier_optionnel', libelle: 'Séjour minimum (nuits)',
            aide: 'Le client ne peut pas réserver moins de nuits. Vide : une nuit suffit.' },
        { cle: 'journee_possible', type: 'booleen', libelle: 'Se loue aussi à la journée, sans nuit',
            aide: 'Le client peut choisir une ou plusieurs journées. Une journée prend l’unité pour ce jour-là : la nuit qui suit ne peut plus être vendue sur la même unité.' },
        { cle: 'prix_journee', type: 'montant_optionnel', libelle: 'Prix d’une journée et par unité',
            aide: 'Ce que paie le client pour une unité et une journée. Obligatoire si la location à la journée est cochée.' },
        { cle: 'heures_journee', type: 'texte', libelle: 'Heures de la journée',
            aide: 'Affichées telles quelles au client, par exemple 10:00 – 18:00.' },
        { cle: 'temps_trajet', type: 'texte', libelle: 'Temps de trajet affiché',
            aide: 'Temps jusqu’au lieu de l’événement, affiché tel quel au client.' },
        { cle: 'description', type: 'texte_long', libelle: 'Description' },
        { cle: 'equipements', type: 'liste', libelle: 'Équipements', saisie: 'puces' },
        { cle: 'photos', type: 'liste', libelle: 'Photos', saisie: 'photos' },
        { cle: 'cout_bloc', type: 'montant', libelle: 'Coût du bloc pour la période', interne: true,
            aide: 'Loyer payé pour tout le bloc et toute la période.' },
        { cle: 'cout_ameublement', type: 'montant', libelle: 'Coût d’ameublement', interne: true },
        { cle: 'actif', type: 'booleen', libelle: 'En vente',
            aide: 'Décoché : le client ne le voit pas, mais ses coûts restent comptés.' },
    ],
    forfaits: [
        { cle: 'libelle', type: 'texte', libelle: 'Libellé', requis: true },
        { cle: 'date_arrivee', type: 'date', libelle: 'Date d’arrivée', requis: true },
        { cle: 'date_depart', type: 'date', libelle: 'Date de départ', requis: true },
        { cle: 'actif', type: 'booleen', libelle: 'En vente' },
    ],
    options: [
        { cle: 'type', type: 'choix', libelle: 'Type', choix: TYPES_OPTION, libellesChoix: LIBELLES_TYPE_OPTION, requis: true },
        { cle: 'libelle', type: 'texte', libelle: 'Libellé', requis: true },
        { cle: 'description', type: 'texte_long', libelle: 'Description' },
        { cle: 'prix', type: 'montant', libelle: 'Prix' },
        { cle: 'par_personne', type: 'booleen', libelle: 'Prix par personne',
            aide: 'Décoché : un seul prix pour toute la réservation.' },
        { cle: 'tarif_navette', type: 'choix', libelle: 'Pass navette jour : le prix vaut', choix: TARIFS_NAVETTE, libellesChoix: LIBELLES_TARIF_NAVETTE,
            aide: 'Pour un pass navette jour seulement. « Par trajet » : le client paie chaque aller et chaque retour choisi ; il faut des horaires de départ sur le circuit.' },
        { cle: 'capacite', type: 'entier_optionnel', libelle: 'Quantité maximale (vide : sans limite)' },
        { cle: 'inclut_navette', type: 'booleen', libelle: 'Le pack inclut la navette',
            aide: 'Pour un pack seulement : il donne accès à la navette et occupe des places dans le bus.' },
        { cle: 'actif', type: 'booleen', libelle: 'En vente' },
    ],
    navettes: [
        { cle: 'circuit', type: 'texte', libelle: 'Circuit', requis: true },
        { cle: 'transporteur', type: 'texte', libelle: 'Transporteur', interne: true },
        { cle: 'points_prise_en_charge', type: 'liste', libelle: 'Points de prise en charge (un par ligne)' },
        { cle: 'horaires', type: 'liste', libelle: 'Horaires (un par ligne)' },
        { cle: 'jours', type: 'jours', libelle: 'Jours de service (aucun coché : tous les jours)' },
        { cle: 'capacite_places', type: 'entier', libelle: 'Places par jour sans bus saisi',
            aide: 'Sert seulement tant qu’aucun bus n’est ajouté à ce circuit. Dès qu’un bus existe, les places viennent des bus.' },
        { cle: 'cout_jour', type: 'montant', libelle: 'Coût par jour (véhicule et chauffeur)', interne: true },
        { cle: 'actif', type: 'booleen', libelle: 'En vente' },
    ],
    vehicules: [
        { cle: 'navette_id', type: 'navette', libelle: 'Circuit', requis: true },
        { cle: 'nom', type: 'texte', libelle: 'Nom du véhicule (ex. Bus 1)', requis: true },
        { cle: 'immatriculation', type: 'texte', libelle: 'Immatriculation', interne: true },
        { cle: 'places', type: 'entier', libelle: 'Places assises', requis: true, positif: true, unite: 'place',
            aide: 'Places vendues aux clients dans ce bus. Quand elles sont toutes achetées, le client voit « Complet ».' },
        { cle: 'jours', type: 'jours', libelle: 'Jours de service (aucun coché : tous les jours du circuit)' },
        { cle: 'description', type: 'texte_long', libelle: 'Description',
            aide: 'Affichée au client avec les photos du bus.' },
        { cle: 'equipements', type: 'liste', libelle: 'Équipements', saisie: 'puces' },
        { cle: 'photos', type: 'liste', libelle: 'Photos', saisie: 'photos' },
        { cle: 'actif', type: 'booleen', libelle: 'En service',
            aide: 'Décoché : ses places ne comptent plus dans le circuit.' },
    ],
    departs: [
        { cle: 'navette_id', type: 'navette', libelle: 'Circuit', requis: true },
        { cle: 'sens', type: 'choix', libelle: 'Sens', choix: SENS_DEPART, libellesChoix: LIBELLES_SENS, requis: true },
        { cle: 'heure', type: 'heure', libelle: 'Heure de départ', requis: true,
            aide: 'Heure du Bénin, par exemple 07:00.' },
        { cle: 'point_depart', type: 'texte', libelle: 'Point de départ (facultatif)',
            aide: 'Vide : les points de prise en charge du circuit.' },
        { cle: 'vehicule_id', type: 'vehicule', libelle: 'Bus qui fait ce départ',
            aide: 'Ses places font celles du départ. Un même bus peut faire plusieurs départs dans la journée : chacun a ses propres places.' },
        { cle: 'places', type: 'entier_optionnel', libelle: 'Places sans bus',
            aide: 'Sert seulement si aucun bus n’est choisi, ou les jours où le bus ne roule pas.' },
        { cle: 'jours', type: 'jours', libelle: 'Jours (aucun coché : tous les jours du circuit)' },
        { cle: 'actif', type: 'booleen', libelle: 'Proposé au client',
            aide: 'Décoché : le client ne peut plus choisir ce départ.' },
    ],
}

const RE_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

const LONGUEUR_MAX: Partial<Record<TypeChamp, number>> = { texte: 200, texte_long: 5000 }

/** Éléments au plus dans une liste (photos, horaires, jours…) ; les équipements (puces) n'ont pas de plafond. */
export const LISTE_MAX = 60

/**
 * Erreur de saisie sur un champ : `message` (phrase complète, celle que
 * renvoie l'API) et `court` (sous le champ du formulaire, sans son libellé).
 */
export interface ErreurChamp { cle: string; message: string; court: string }

const vide = (v: unknown) => v === null || v === undefined || v === ''

/**
 * Contrôle un corps de requête selon CHAMPS_OFFRE, champ par champ : la
 * même règle sert l'API (nettoyerChamps, première erreur) et le formulaire
 * du navigateur (toutes les erreurs, une sous chaque champ). `partiel` :
 * mise à jour (seuls les champs présents sont contrôlés).
 */
export function verifierChamps(
    table: TableOffre,
    corps: Record<string, unknown>,
    partiel: boolean,
): { valeurs: Record<string, unknown>; erreurs: ErreurChamp[] } {
    const valeurs: Record<string, unknown> = {}
    const erreurs: ErreurChamp[] = []
    const requis = (c: ChampOffre) => erreurs.push({ cle: c.cle, message: `Champ requis : ${c.libelle}.`, court: 'À remplir.' })
    // « texte » : la fin de phrase après le libellé (« texte trop long »).
    const faute = (c: ChampOffre, texte: string) =>
        erreurs.push({ cle: c.cle, message: `${c.libelle} : ${texte}.`, court: `${texte.charAt(0).toUpperCase()}${texte.slice(1)}.` })
    for (const c of CHAMPS_OFFRE[table]) {
        if (!Object.hasOwn(corps, c.cle)) {
            if (!partiel && c.requis) requis(c)
            continue
        }
        const v = corps[c.cle]
        switch (c.type) {
            case 'texte':
            case 'texte_long': {
                const s = String(v ?? '').trim()
                if (s.length > (LONGUEUR_MAX[c.type] ?? 200)) faute(c, 'texte trop long')
                else if (c.requis && !s) requis(c)
                else valeurs[c.cle] = s
                break
            }
            case 'slug': {
                const s = String(v ?? '').trim().toLowerCase()
                if (s.length > 80 || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(s)) faute(c, 'lettres minuscules, chiffres et tirets seulement')
                else valeurs[c.cle] = s
                break
            }
            case 'entier':
            case 'entier_optionnel': {
                if (c.type === 'entier_optionnel' && vide(v)) { valeurs[c.cle] = null; break }
                if (c.requis && vide(v)) { requis(c); break }
                const n = Number(v)
                // Critique 2 (03/12) : la règle dite dans les mots du champ, « Au moins 1 personne. », plus de jargon.
                if (Number.isSafeInteger(n) && c.positif && n < 1) faute(c, `au moins 1 ${c.unite ?? ''}`.trim())
                else if (!Number.isSafeInteger(n) || n < 0) faute(c, 'nombre entier positif attendu')
                else valeurs[c.cle] = n
                break
            }
            case 'montant':
            case 'montant_optionnel': {
                if (c.type === 'montant_optionnel' && vide(v)) { valeurs[c.cle] = null; break }
                if (c.requis && vide(v)) { requis(c); break }
                const n = Number(v)
                // Prix vu du client : « supérieur à 0 » ; coût interne : 0 reste permis.
                if (!Number.isFinite(n) || n < 0 || (c.positif && !(arrondi(n) > 0))) faute(c, c.interne ? 'saisissez un montant de 0 ou plus' : 'saisissez un prix supérieur à 0')
                else valeurs[c.cle] = arrondi(n)
                break
            }
            case 'booleen':
                valeurs[c.cle] = v === true || v === 'true'
                break
            case 'date':
            case 'date_optionnelle':
                if (c.type === 'date_optionnelle' && vide(v)) { valeurs[c.cle] = null; break }
                if (!estDateIso(v)) faute(c, 'date invalide')
                else valeurs[c.cle] = v
                break
            case 'heure': {
                const s = String(v ?? '').trim().padStart(5, '0')
                if (!estHeure(s)) faute(c, 'heure au format 07:00 attendue')
                else valeurs[c.cle] = s
                break
            }
            case 'vehicule': {
                const s = String(v ?? '').trim()
                if (!s) valeurs[c.cle] = null
                else if (!RE_UUID.test(s)) faute(c, 'bus inconnu')
                else valeurs[c.cle] = s
                break
            }
            case 'liste':
            case 'jours': {
                const brut = Array.isArray(v) ? v : String(v ?? '').split('\n')
                const liste = brut.map(x => String(x).trim()).filter(Boolean)
                // Caractéristiques (puces) : sans plafond de nombre (Kevin, 03/12) ; chaque puce reste courte.
                if ((c.saisie !== 'puces' && liste.length > LISTE_MAX) || liste.some(x => x.length > 500)) faute(c, 'liste trop longue')
                else if (c.type === 'jours' && !liste.every(estDateIso)) faute(c, 'date invalide')
                else valeurs[c.cle] = c.type === 'jours' ? [...new Set(liste)].sort() : liste
                break
            }
            case 'choix': {
                const s = String(v ?? '')
                if (!c.choix?.includes(s)) faute(c, 'valeur non permise')
                else valeurs[c.cle] = s
                break
            }
            case 'navette': {
                const s = String(v ?? '').trim()
                if (!RE_UUID.test(s)) faute(c, 'circuit à choisir')
                else valeurs[c.cle] = s
                break
            }
        }
    }

    // Incohérences entre deux champs : l'erreur va sous le second.
    const ordre = (a: string, b: string, message: string, court: string) => {
        if (typeof valeurs[a] === 'string' && typeof valeurs[b] === 'string' && (valeurs[b] as string) <= (valeurs[a] as string)) {
            erreurs.push({ cle: b, message, court })
        }
    }
    if (table === 'evenements') {
        ordre('date_debut', 'date_fin', 'Le dernier départ doit suivre la première arrivée.', 'Doit suivre la première arrivée.')
        ordre('location_debut', 'location_fin', 'La fin de la location doit suivre son début.', 'Doit suivre le début de la location.')
    } else if (table === 'forfaits') {
        ordre('date_arrivee', 'date_depart', 'La date de départ doit suivre la date d’arrivée.', 'Doit suivre la date d’arrivée.')
    } else if (table === 'logements' && valeurs.journee_possible === true && Object.hasOwn(corps, 'prix_journee') && !(Number(valeurs.prix_journee) > 0)
        && !erreurs.some(e => e.cle === 'prix_journee')) {
        erreurs.push({ cle: 'prix_journee', message: 'Prix d’une journée à saisir : la location à la journée est cochée.', court: 'À remplir : la location à la journée est cochée.' })
    }

    return { valeurs, erreurs }
}

/**
 * Filtre et retype un corps de requête selon CHAMPS_OFFRE (verifierChamps) :
 * la première erreur, ou les valeurs retypées.
 */
export function nettoyerChamps(
    table: TableOffre,
    corps: Record<string, unknown>,
    partiel: boolean,
): Resultat<Record<string, unknown>> {
    const { valeurs, erreurs } = verifierChamps(table, corps, partiel)
    return erreurs.length ? ko(erreurs[0].message) : { ok: true, valeur: valeurs }
}

// ─── Dupliquer une occasion (panneaux Admin et Agent) ─────────

export interface PlanDuplication {
    evenement: Record<string, unknown> & { id: string }
    logements: Record<string, unknown>[]
    forfaits: Record<string, unknown>[]
    options: Record<string, unknown>[]
    navettes: Record<string, unknown>[]
    vehicules: Record<string, unknown>[]
    departs: Record<string, unknown>[]
    /** Jours entre l'ancienne et la nouvelle première arrivée. */
    decalage: number
    /** Forfaits dont les dates décalées sortent de la nouvelle période : à revoir. */
    forfaits_hors_periode: number
}

/** Colonnes de la liste blanche seulement : ni id, ni dates de création, ni réservations. */
const copierChamps = (table: TableOffre, ligne: object) => {
    const source = ligne as Record<string, unknown>
    return Object.fromEntries(CHAMPS_OFFRE[table].filter(c => Object.hasOwn(source, c.cle)).map(c => [c.cle, source[c.cle]]))
}

/**
 * Prépare la copie d'une occasion : logements, forfaits, options, circuits,
 * bus et départs, vers un nouvel événement saisi (titre, adresse, dates).
 * Les dates des forfaits, la période de location et les jours des circuits,
 * des bus et des départs sont décalés de l'écart entre les deux premières
 * arrivées ; chaque départ est rattaché à la copie de son circuit et de son
 * bus. Tout ce qui se vend est créé hors vente, l'offre n'est pas visible
 * et ses réservations sont fermées. Les bus et les départs gardent leur
 * état : sans eux, le circuit remis en vente n'aurait aucune place. Les
 * réservations ne sont jamais copiées.
 */
export function planDuplication(
    cat: CatalogueInterne,
    saisie: Record<string, unknown>,
    nouvelId: () => string = () => crypto.randomUUID(),
): Resultat<PlanDuplication> {
    const champs = nettoyerChamps('evenements', {
        ...copierChamps('evenements', cat.evenement),
        titre: saisie.titre,
        slug: saisie.slug,
        date_debut: saisie.date_debut,
        date_fin: saisie.date_fin,
        publie: false,
        preresa_active: false,
        paiement_actif: false,
    }, false)
    if (!champs.ok) return ko(champs.erreur)

    const debut = champs.valeur.date_debut as string
    const fin = champs.valeur.date_fin as string
    const decalage = ecartJours(cat.evenement.date_debut, debut)
    const decaler = (d: unknown) => (estDateIso(d) ? decalerDate(d, decalage) : d)
    const decalerJours = (jours: unknown) => (Array.isArray(jours) ? jours.map(decaler) : [])

    const evenement: Record<string, unknown> & { id: string } = { ...champs.valeur, id: nouvelId() }
    for (const cle of ['location_debut', 'location_fin']) {
        if (Object.hasOwn(evenement, cle)) evenement[cle] = decaler(evenement[cle])
    }
    const rattacher = (table: TableOffre, ligne: object) => ({ ...copierChamps(table, ligne), evenement_id: evenement.id })

    const forfaits = cat.forfaits.map(f => ({
        ...rattacher('forfaits', f),
        date_arrivee: decaler(f.date_arrivee),
        date_depart: decaler(f.date_depart),
        actif: false,
    }))

    const nouveauxCircuits = new Map(cat.navettes.map(n => [n.id, nouvelId()]))
    const busCopies = (cat.vehicules ?? []).filter(v => nouveauxCircuits.has(v.navette_id))
    const nouveauxBus = new Map(busCopies.map(v => [v.id, nouvelId()]))
    const vehicules = busCopies.map(v => ({
        ...rattacher('vehicules', v),
        id: nouveauxBus.get(v.id),
        navette_id: nouveauxCircuits.get(v.navette_id),
        jours: decalerJours(v.jours),
    }))
    const departs = (cat.departs ?? []).filter(d => nouveauxCircuits.has(d.navette_id)).map(d => ({
        ...rattacher('departs', d),
        navette_id: nouveauxCircuits.get(d.navette_id),
        vehicule_id: d.vehicule_id ? nouveauxBus.get(d.vehicule_id) ?? null : null,
        jours: decalerJours(d.jours),
    }))

    return {
        ok: true,
        valeur: {
            evenement,
            logements: cat.logements.map(l => ({ ...rattacher('logements', l), actif: false })),
            forfaits,
            options: cat.options.map(o => ({ ...rattacher('options', o), actif: false })),
            navettes: cat.navettes.map(n => ({
                ...rattacher('navettes', n),
                id: nouveauxCircuits.get(n.id),
                jours: decalerJours(n.jours),
                actif: false,
            })),
            vehicules,
            departs,
            decalage,
            forfaits_hors_periode: forfaits.filter(f =>
                String(f.date_arrivee) < debut || String(f.date_depart) > fin).length,
        },
    }
}

// ─── Contact du client (formulaire public) ────────────────────

export interface ContactClient {
    nom: string
    prenom: string
    email: string
    telephone: string
    pays: string
    message_client: string
}

export function validerContact(corps: unknown): Resultat<ContactClient> {
    const c = (corps && typeof corps === 'object' ? corps : {}) as Record<string, unknown>
    const s = (k: string) => String(c[k] ?? '').trim()
    const contact: ContactClient = {
        nom: s('nom'),
        prenom: s('prenom'),
        email: s('email').toLowerCase(),
        telephone: s('telephone'),
        pays: s('pays'),
        message_client: s('message'),
    }
    if (!contact.nom) return ko('Nom requis.')
    if (contact.nom.length > 100 || contact.prenom.length > 100) return ko('Nom trop long (100 caractères au plus).')
    if (!contact.email && !contact.telephone) return ko('Un e-mail ou un téléphone est requis.')
    if (contact.email && (contact.email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contact.email))) {
        return ko('Adresse e-mail invalide.')
    }
    if (contact.telephone && !/^\+?[\d\s().-]{6,30}$/.test(contact.telephone)) return ko('Numéro de téléphone invalide.')
    if (contact.pays.length > 80) return ko('Pays trop long.')
    if (contact.message_client.length > 2000) return ko('Message trop long (2 000 caractères au plus).')
    return { ok: true, valeur: contact }
}
