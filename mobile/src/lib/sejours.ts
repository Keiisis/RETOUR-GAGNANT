/* ═══════════════════════════════════════════════════════════
   « Séjours & navettes » : données et appels, miroir du site
   (frontend/components/sejours/outils-sejours.ts + routes /api/sejours).

   AUCUN PRIX N'EST CALCULÉ ICI. Le téléphone décrit le choix du client
   (demandeDe) ; le prix vient de POST /api/mobile/sejours, qui passe par
   calculerDevis, le moteur du serveur. Réserver et payer passent par les
   mêmes routes que le site : /api/sejours/[slug]/reservation (payant) ou
   /pre-reservation, puis /api/checkout/verify. Le montant payé est celui
   de la commande renvoyée par le serveur.

   Les états « Complet », « Pas assez pour {n} » ne servent qu'à l'affichage :
   le serveur refait le contrôle des places à chaque devis et réservation.
═══════════════════════════════════════════════════════════ */
import { CODE_COMPTE_SANS_EMAIL, fetchWithTimeout, phraseRefus } from './fetch'
import { authHeaders } from '../config/api'
import { localeActuelle, dateLongue } from './dates'

export const API_BASE = process.env.EXPO_PUBLIC_API_URL || 'https://www.retourgagnantbenin.bj'

// ─── Données publiques (GET /api/sejours, /api/sejours/[slug]) ──

export type SensDepart = 'aller' | 'retour'
export type TypeOption = 'navette_jour' | 'navette_sejour' | 'transfert_aeroport' | 'pack'
export interface Creneau { jour: string; depart_id: string }

export interface Occasion {
    slug: string; titre: string; lieu: string; date_debut: string; date_fin: string; preresa_active: boolean; paiement_actif: boolean
}

export interface LogementOffre {
    id: string; site: string; type: string; description: string; capacite_personnes: number; prix_nuit: number
    equipements: string[]; photos: string[]; temps_trajet: string
    chambres?: number | null; salles_de_bain?: number | null; surface_m2?: number | null
    prix_semaine?: number | null; prix_mois?: number | null; nuits_min?: number | null
    journee_possible?: boolean; prix_journee?: number | null; heures_journee?: string
    nombre_unites?: number
    restant_par_nuit: Record<string, number>
}

export interface OptionOffre {
    id: string; type: TypeOption; libelle: string; description: string; prix: number; par_personne: boolean
    inclut_navette: boolean; restant: number | null; tarif_navette?: 'jour' | 'trajet'
}

export interface DepartOffre {
    id: string; sens: SensDepart; heure: string; point_depart: string; vehicule_id: string | null
    places_restantes_par_jour: Record<string, number>
    capacite_par_jour: Record<string, number>
}

export interface BusOffre { id: string; nom: string; places: number; photos: string[]; equipements: string[]; description: string }

export interface NavetteOffre {
    id: string; circuit: string; points_prise_en_charge: string[]; horaires: string[]
    places_restantes_par_jour: Record<string, number>
    capacite_par_jour?: Record<string, number>
    departs?: DepartOffre[]
    bus?: BusOffre[]
}

export interface Offre {
    evenement: Occasion & {
        description: string; devise: string; nuits_a_la_carte: boolean; conditions_annulation: string; telephone_permanence: string
        location_debut?: string; location_fin?: string
    }
    logements: LogementOffre[]
    forfaits: { id: string; libelle: string; date_arrivee: string; date_depart: string; nuits: number }[]
    options: OptionOffre[]
    navettes: NavetteOffre[]
}

/** Devis renvoyé par le serveur (calculerDevis). */
export interface LigneDevis {
    option_id: string; type: TypeOption; libelle: string; prix_unitaire: number; quantite: number
    jours: string[]; navette_id: string | null; creneaux?: Creneau[]; total: number
}
export interface Devis {
    personnes: number; logement_id: string | null; unites: number; forfait_id: string | null
    date_arrivee: string | null; date_depart: string | null; nuits: number; prix_nuit: number; montant_logement: number
    tarif_logement?: { mois: number; semaines: number; nuits: number; total: number; economie: number }
    journees?: string[]
    options: LigneDevis[]
    montant_total: number
    devise: string
}

// ─── Choix du client ──────────────────────────────────────────

export interface Selection {
    mode: 'logement' | 'navette'
    formule: 'nuit' | 'journee'
    /** Id du forfait ; vide = « mes dates » (du, au). */
    forfait: string
    du: string
    au: string
    journees: string[]
    voyageurs: number
    logement: string
    /** Options cochées en mode appartement (hors pass navette jour). */
    options: string[]
    circuit: string
    /** Jours de navette (mode navette seule). */
    jours: string[]
    creneaux: Creneau[]
}

export const VOYAGEURS_MAX = 20

export const optionNavetteJour = (o: Offre) => o.options.find(x => x.type === 'navette_jour')
export const optionsSejour = (o: Offre) => o.options.filter(x => x.type !== 'navette_jour')
export const donneAccesNavette = (o: Pick<OptionOffre, 'type' | 'inclut_navette'>) =>
    o.type === 'navette_jour' || o.type === 'navette_sejour' || (o.type === 'pack' && o.inclut_navette)
export const journeePossible = (o: Offre) => o.logements.some(l => l.journee_possible && Number(l.prix_journee) > 0)
export const periodeOffre = (o: Offre) => ({
    debut: o.evenement.location_debut || o.evenement.date_debut,
    fin: o.evenement.location_fin || o.evenement.date_fin,
})

/* Rien de présélectionné (g-sejour.html) : ni forfait, ni dates, un voyageur. Seule exception : une occasion
   sans forfait ni nuits à la carte n'a qu'une période possible, celle de l'occasion. */
export function selectionDepart(o: Offre): Selection {
    const periodeUnique = !o.forfaits.length && !o.evenement.nuits_a_la_carte
    return {
        mode: o.logements.length || !optionNavetteJour(o) ? 'logement' : 'navette',
        formule: 'nuit',
        forfait: '',
        du: periodeUnique ? o.evenement.date_debut : '',
        au: periodeUnique ? o.evenement.date_fin : '',
        journees: [],
        voyageurs: 1,
        logement: '',
        options: [],
        circuit: o.navettes.length === 1 ? o.navettes[0].id : '',
        jours: [],
        creneaux: [],
    }
}

/** Dates retenues : celles du forfait, sinon « mes dates ». */
export function datesDe(s: Pick<Selection, 'forfait' | 'du' | 'au'>, o: Offre): { a: string; b: string } {
    const f = o.forfaits.find(x => x.id === s.forfait)
    return f ? { a: f.date_arrivee, b: f.date_depart } : { a: s.du, b: s.au }
}

/** Jours où un horaire de navette est à choisir (circuit à départs), comme le site. */
export function joursHoraires(s: Selection, o: Offre): string[] {
    const nav = o.navettes.find(n => n.id === s.circuit)
    if (!nav?.departs?.length) return []
    if (s.mode === 'navette') return s.jours
    if (!optionsSejour(o).some(x => s.options.includes(x.id) && donneAccesNavette(x))) return []
    const service = Object.keys(nav.places_restantes_par_jour ?? {}).sort()
    if (s.formule === 'journee') return service.filter(j => s.journees.includes(j))
    const d = datesDe(s, o)
    return d.a && d.b ? service.filter(j => j >= d.a && j <= d.b) : service
}

/** Ce que le serveur reçoit pour calculer le prix (même forme que le site). */
export function demandeDe(s: Selection, o: Offre) {
    const creneaux = s.creneaux
    if (s.mode === 'navette') {
        const nj = optionNavetteJour(o)
        return { personnes: s.voyageurs, options: nj ? [{ option_id: nj.id, jours: s.jours, navette_id: s.circuit || null, creneaux }] : [] }
    }
    const options = optionsSejour(o).filter(x => s.options.includes(x.id))
        .map(x => (donneAccesNavette(x) ? { option_id: x.id, navette_id: s.circuit || null, creneaux } : { option_id: x.id, navette_id: null }))
    if (s.formule === 'journee') return { personnes: s.voyageurs, logement_id: s.logement || null, journees: s.journees, options }
    const f = o.forfaits.find(x => x.id === s.forfait)
    const d = datesDe(s, o)
    return {
        personnes: s.voyageurs,
        logement_id: s.logement || null,
        forfait_id: f ? f.id : null,
        date_arrivee: f ? null : d.a,
        date_depart: f ? null : d.b,
        options,
    }
}

/** Le client a-t-il choisi de quoi demander un prix ? */
export const aUnChoix = (s: Selection) =>
    s.mode === 'navette' ? s.jours.length > 0 : !!s.logement || s.options.length > 0

// ─── Places (affichage seulement) ─────────────────────────────

/** « Presque complet » à 20 % des places ou moins, « Complet » à 0 (règle du site). */
export function etatPlaces(reste: number, capacite?: number | null): 'complet' | 'presque' | 'libre' {
    if (!(reste > 0)) return 'complet'
    if (capacite && capacite > 0 && reste / capacite <= 0.2) return 'presque'
    return 'libre'
}

/** Un jour d'un circuit à départs, lu sur ses départs (règle du site). */
export function jourDeparts(nav: NavetteOffre, jour: string, voyageurs: number): { etat: 'complet' | 'pas_assez' | 'libre'; horaires: number } {
    const restes = (nav.departs ?? []).map(d => d.places_restantes_par_jour?.[jour]).filter((x): x is number => x !== undefined)
    const horaires = restes.filter(r => r >= voyageurs).length
    if (horaires) return { etat: 'libre', horaires }
    return { etat: restes.some(r => r > 0) ? 'pas_assez' : 'complet', horaires: 0 }
}

// ─── Dates (ISO AAAA-MM-JJ) ───────────────────────────────────

const enDate = (iso: string) => new Date(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10))
const versIso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

export function decalerJour(iso: string, n: number): string {
    const d = enDate(iso)
    d.setDate(d.getDate() + n)
    return versIso(d)
}

/** Dates des nuits (date du soir), départ exclu. */
export function nuitsEntre(a: string, b: string): string[] {
    const r: string[] = []
    if (!/^\d{4}-\d{2}-\d{2}$/.test(a) || !/^\d{4}-\d{2}-\d{2}$/.test(b)) return r
    for (let j = a; j < b && r.length < 400; j = decalerJour(j, 1)) r.push(j)
    return r
}

/** « sam. 2 janv. » dans la langue de l'application. */
export const jourCourt = (iso: string) =>
    iso ? enDate(iso).toLocaleDateString(localeActuelle(), { weekday: 'short', day: 'numeric', month: 'short' }) : ''
/** « samedi 2 janvier » */
export const jourLong = (iso: string) =>
    iso ? dateLongue(enDate(iso), { weekday: 'long', day: 'numeric', month: 'long' }) : ''
export const majuscule = (s: string) => s.charAt(0).toLocaleUpperCase() + s.slice(1)

export const montant = (n: number, devise: string) =>
    `${Number(n || 0).toLocaleString(localeActuelle(), { maximumFractionDigits: 2 })} ${devise === 'XOF' ? 'FCFA' : devise}`

// ─── Appels serveur ───────────────────────────────────────────

type Reponse<T> = { ok: true; valeur: T } | { ok: false; erreur: string; statut: number }

async function lireJson(res: Response): Promise<Record<string, unknown>> {
    const j: unknown = await res.json().catch(() => ({}))
    return j && typeof j === 'object' ? (j as Record<string, unknown>) : {}
}

/* Refus métier 4xx des routes séjours (phrases françaises rédigées côté site : « Offre introuvable. »,
   « La réservation payante n’est pas ouverte. ») ; 5xx et réponses illisibles : phrase de l'app. */
const erreurDe = (j: Record<string, unknown>, repli: string, statut: number) => {
    if (__DEV__ && typeof j.error === 'string') console.warn('[sejours]', statut, j.error)
    return statut >= 400 && statut < 500 && typeof j.error === 'string' && j.error ? j.error : repli
}

/** GET public : occasions ouvertes, ou offre d'une occasion. */
export async function lirePublic<T>(chemin: string): Promise<T> {
    const res = await fetchWithTimeout(`${API_BASE}${chemin}`, { timeoutMs: 15000 })
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    return (await res.json()) as T
}

/** Prix calculé par le serveur, places vérifiées ; rien n'est enregistré. */
export async function demanderDevis(slug: string, demande: object): Promise<Reponse<Devis>> {
    const res = await fetchWithTimeout(`${API_BASE}/api/mobile/sejours`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(await authHeaders()) },
        body: JSON.stringify({ slug, ...demande }),
        timeoutMs: 15000,
    })
    const j = await lireJson(res)
    if (res.ok && j.devis) return { ok: true, valeur: j.devis as Devis }
    return { ok: false, erreur: erreurDe(j, 'Envoi impossible. Réessayez.', res.status), statut: res.status }
}

export interface Commande { order_id: string; amount: number; currency: string; code: string; expire_le: string | null }

/**
 * Réservation payante (nouvelle, ou relance par `code`) ou pré-réservation,
 * par les routes du site. Montant de la commande relu en base par le serveur.
 */
export async function envoyerReservation(
    slug: string, payante: boolean, corps: object,
): Promise<Reponse<{ code: string; commande: Commande | null }>> {
    const res = await fetchWithTimeout(`${API_BASE}/api/sejours/${slug}/${payante ? 'reservation' : 'pre-reservation'}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(await authHeaders()) },
        body: JSON.stringify(payante ? { ...corps, payment_method: 'kkiapay' } : corps),
        timeoutMs: 25000,
    })
    const j = await lireJson(res)
    if (!res.ok) {
        const repli = res.status === 429 ? 'Trop d’essais en peu de temps. Réessayez dans quelques minutes.' : 'Envoi impossible. Réessayez.'
        /* 401 et compte sans e-mail : phrase de l'app. Autre 403 (réservation pas ouverte) : refus métier du site, jamais une phrase de paiement. */
        const refus = res.status === 401 || j.code === CODE_COMPTE_SANS_EMAIL ? phraseRefus(res.status, j.code) : null
        return { ok: false, erreur: refus ?? (res.status === 429 ? repli : erreurDe(j, repli, res.status)), statut: res.status }
    }
    const code = String(j.code ?? '')
    const commande = payante && j.order_id
        ? { order_id: String(j.order_id), amount: Number(j.amount), currency: String(j.currency || ''), code, expire_le: typeof j.expire_le === 'string' ? j.expire_le : null }
        : null
    return { ok: true, valeur: { code, commande } }
}

// ─── Mes réservations (GET /api/mobile/sejours) ───────────────

export interface ReservationClient {
    code: string; statut: string; statut_libelle: string; expiree: boolean; paiement_possible: boolean; echeance: string | null
    occasion: { slug: string; titre: string; lieu: string } | null
    personnes: number; logement: { type: string; site: string; unites: number } | null
    date_arrivee: string | null; date_depart: string | null; nuits: number; journees: string[]
    options: { libelle: string; type: TypeOption; quantite: number; jours: string[]; total: number; circuit: string | null }[]
    montant_total: number; devise: string; cree_le: string
}

export interface Justificatif {
    code: string; statut: string; statut_libelle: string; nom: string; prenom: string; personnes: number; unites: number
    date_arrivee: string | null; date_depart: string | null; nuits: number; journees: string[]; unite_attribuee: string
    montant_total: number; devise: string
    evenement: { titre: string; lieu: string; date_debut: string; date_fin: string; telephone_permanence: string; conditions_annulation: string }
    logement: { site: string; type: string; temps_trajet: string; heures_journee?: string } | null
    options: { libelle: string; type: TypeOption; type_libelle: string; quantite: number; jours: string[]; circuit: string }[]
    navettes: { circuit: string; points_prise_en_charge: string[]; horaires: string[]; jours: string[]; trajets: { jour: string; heure: string; sens: SensDepart; point_depart: string }[] }[]
    passes: { passager: number; contenu: string; qr: string }[]
    lien: string | null
}

export async function lireMesReservations(): Promise<ReservationClient[]> {
    const res = await fetchWithTimeout(`${API_BASE}/api/mobile/sejours`, { headers: { ...(await authHeaders()) }, timeoutMs: 15000 })
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    const j = await lireJson(res)
    return Array.isArray(j.reservations) ? (j.reservations as ReservationClient[]) : []
}

export async function lireJustificatif(code: string): Promise<Justificatif> {
    const res = await fetchWithTimeout(`${API_BASE}/api/mobile/sejours?code=${encodeURIComponent(code)}`, {
        headers: { ...(await authHeaders()) }, timeoutMs: 20000,
    })
    const j = await lireJson(res)
    if (!res.ok || !j.justificatif) throw new Error(erreurDe(j, 'Le justificatif ne se charge pas pour le moment. Réessayez.', res.status))
    return j.justificatif as Justificatif
}
