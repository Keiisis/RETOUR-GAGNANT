// ══════════════════════════════════════════════════════════════
//  Séjours & navettes : logique de la page de réservation (sans React).
//
//  Tout ce qui se calcule sans écran vit ici, testé dans
//  tests/sejours-page.test.ts : état de la recherche ↔ adresse de la
//  page, validation d'un choix contre l'offre (places en direct),
//  recommandation, calendrier, fichier .ics, liens WhatsApp.
//  Aucun prix ni aucune capacité : tout vient de GET /api/sejours/[slug].
// ══════════════════════════════════════════════════════════════
import {
    calculerDevis, donneAccesNavette, estDateIso, nuitsEntre, prixLogement,
    type CatalogueVente, type Creneau, type DemandeSejour, type SensDepart, type TarifLogement, type TypeOption,
} from '@/lib/sejours'

// ─── Données publiques (GET /api/sejours, /api/sejours/[slug]) ──

export interface Occasion {
    slug: string; titre: string; lieu: string; date_debut: string; date_fin: string; preresa_active: boolean; paiement_actif: boolean
}

export interface LogementOffre {
    id: string; site: string; type: string; description: string; capacite_personnes: number; prix_nuit: number
    equipements: string[]; photos: string[]; temps_trajet: string
    chambres?: number | null; salles_de_bain?: number | null; surface_m2?: number | null
    /** Tarifs dégressifs et séjour minimum (vides : non saisis). */
    prix_semaine?: number | null; prix_mois?: number | null; nuits_min?: number | null
    /** Location à la journée, sans nuit. */
    journee_possible?: boolean; prix_journee?: number | null; heures_journee?: string
    /** Unités louées (le stock de chaque nuit). */
    nombre_unites?: number
    restant_par_nuit: Record<string, number>
}

export interface OptionOffre {
    id: string; type: TypeOption; libelle: string; description: string; prix: number; par_personne: boolean; inclut_navette: boolean; restant: number | null
    tarif_navette?: 'jour' | 'trajet'
}

/** Un départ à heure fixe, places restantes par jour (seulement les jours où il roule). */
export interface DepartOffre {
    id: string; sens: SensDepart; heure: string; point_depart: string; vehicule_id: string | null
    places_restantes_par_jour: Record<string, number>
    capacite_par_jour: Record<string, number>
}

/** Fiche publique d'un bus du circuit. */
export interface BusOffre { id: string; nom: string; places: number; photos: string[]; equipements: string[]; description: string }

export interface NavetteOffre {
    id: string; circuit: string; points_prise_en_charge: string[]; horaires: string[]
    /**
     * Jours de service (les clés) et places restantes. Circuit à départs :
     * copie des places du départ le moins rempli ; la page n'en garde que les
     * jours et lit les places sur les départs eux-mêmes (jourDeparts).
     */
    places_restantes_par_jour: Record<string, number>
    /** Places totales du jour (somme des bus saisis dans l'admin). */
    capacite_par_jour?: Record<string, number>
    /** Départs en service : le client choisit son horaire jour par jour. */
    departs?: DepartOffre[]
    bus?: BusOffre[]
}

export interface Offre {
    evenement: Occasion & {
        description: string; devise: string; nuits_a_la_carte: boolean; conditions_annulation: string; telephone_permanence: string
        /** Période de location des appartements (dates de l'occasion si non saisie). */
        location_debut?: string; location_fin?: string
    }
    logements: LogementOffre[]
    forfaits: { id: string; libelle: string; date_arrivee: string; date_depart: string; nuits: number }[]
    options: OptionOffre[]
    navettes: NavetteOffre[]
}

/** Catalogue du moteur reconstruit depuis l'offre publique (mêmes règles de prix que le serveur). */
export function catalogue(o: Offre): CatalogueVente {
    const ev = o.evenement
    return {
        evenement: {
            date_debut: ev.date_debut, date_fin: ev.date_fin, devise: ev.devise, nuits_a_la_carte: ev.nuits_a_la_carte,
            location_debut: ev.location_debut ?? null, location_fin: ev.location_fin ?? null,
        },
        logements: o.logements.map(l => ({
            id: l.id, type: l.type, capacite_personnes: l.capacite_personnes, nombre_unites: 0, prix_nuit: l.prix_nuit,
            prix_semaine: l.prix_semaine ?? null, prix_mois: l.prix_mois ?? null, nuits_min: l.nuits_min ?? null,
            journee_possible: !!l.journee_possible, prix_journee: l.prix_journee ?? null, actif: true,
        })),
        forfaits: o.forfaits.map(f => ({ id: f.id, date_arrivee: f.date_arrivee, date_depart: f.date_depart, actif: true })),
        options: o.options.map(x => ({
            id: x.id, type: x.type, libelle: x.libelle, prix: x.prix, par_personne: x.par_personne, capacite: null, inclut_navette: x.inclut_navette,
            tarif_navette: x.tarif_navette ?? 'jour', actif: true,
        })),
        navettes: o.navettes.map(n => ({ id: n.id, circuit: n.circuit, jours: Object.keys(n.places_restantes_par_jour ?? {}), capacite_places: 0, actif: true })),
        departs: o.navettes.flatMap(n => (n.departs ?? []).map(d => ({
            id: d.id, navette_id: n.id, sens: d.sens, heure: d.heure, jours: Object.keys(d.places_restantes_par_jour ?? {}),
            vehicule_id: null, places: null, actif: true,
        }))),
    }
}

/** Période de location affichée au client (dates de l'occasion si non saisie). */
export const periodeOffre = (o: Offre) => ({ debut: o.evenement.location_debut || o.evenement.date_debut, fin: o.evenement.location_fin || o.evenement.date_fin })

// ─── Sélection du client ──────────────────────────────────────

export type Mode = 'logement' | 'navette'

export interface Selection {
    mode: Mode
    /** Id du forfait ; vide = « mes dates » (du, au). */
    forfait: string
    du: string
    au: string
    voyageurs: number
    logement: string
    /** Options cochées en mode appartement (hors pass navette jour). */
    options: string[]
    circuit: string
    /** Jours de navette (mode navette seule). */
    jours: string[]
    /** Appartement à la nuit (défaut) ou à la journée, sans nuit. */
    formule: 'nuit' | 'journee'
    /** Journées choisies (formule « journée »). */
    journees: string[]
    /** Horaires choisis jour par jour, sur un circuit à départs. */
    creneaux: Creneau[]
}

export const VOYAGEURS_MAX = 20

const liste = (v: string | null) => (v ? v.split(',').map(x => x.trim()).filter(Boolean).slice(0, 60) : [])
const id = (v: string | null) => (v && /^[\w-]{1,64}$/.test(v) ? v : '')

/** État lu dans l'adresse de la page (lien partagé). Rien n'est validé contre l'offre ici. */
export function lireSelection(q: URLSearchParams): Partial<Selection> {
    const s: Partial<Selection> = {}
    const mode = q.get('mode')
    if (mode === 'logement' || mode === 'navette') s.mode = mode
    if (q.has('forfait')) s.forfait = id(q.get('forfait'))
    if (estDateIso(q.get('du'))) s.du = q.get('du') as string
    if (estDateIso(q.get('au'))) s.au = q.get('au') as string
    if ((s.du || s.au) && !q.has('forfait')) s.forfait = ''
    const v = Number(q.get('voyageurs'))
    if (Number.isSafeInteger(v) && v >= 1) s.voyageurs = Math.min(VOYAGEURS_MAX, v)
    if (q.has('logement')) s.logement = id(q.get('logement'))
    if (q.has('options')) s.options = liste(q.get('options')).map(id).filter(Boolean)
    if (q.has('circuit')) s.circuit = id(q.get('circuit'))
    if (q.has('jours')) s.jours = liste(q.get('jours')).filter(estDateIso).sort()
    if (q.get('formule') === 'journee') s.formule = 'journee'
    if (q.has('journees')) s.journees = liste(q.get('journees')).filter(estDateIso).sort()
    // « 2027-01-08~id » : un horaire par jour.
    if (q.has('horaires')) {
        s.creneaux = liste(q.get('horaires')).flatMap(x => {
            const [jour, depart] = x.split('~')
            return estDateIso(jour) && id(depart) ? [{ jour, depart_id: depart }] : []
        })
    }
    return s
}

/** Adresse de la page pour cette sélection : le lien « Partager avec mon groupe ». */
export function ecrireSelection(occasion: string, s: Selection): string {
    const q = new URLSearchParams()
    if (occasion) q.set('occasion', occasion)
    q.set('mode', s.mode)
    if (s.mode === 'logement' && s.formule === 'journee') {
        q.set('formule', 'journee')
        if (s.journees.length) q.set('journees', s.journees.join(','))
    } else if (s.mode === 'logement') {
        if (s.forfait) q.set('forfait', s.forfait)
        else {
            if (s.du) q.set('du', s.du)
            if (s.au) q.set('au', s.au)
        }
    }
    q.set('voyageurs', String(s.voyageurs))
    if (s.mode === 'logement' && s.logement) q.set('logement', s.logement)
    if (s.mode === 'logement' && s.options.length) q.set('options', s.options.join(','))
    if (s.circuit) q.set('circuit', s.circuit)
    if (s.mode === 'navette' && s.jours.length) q.set('jours', s.jours.join(','))
    if (s.creneaux?.length) q.set('horaires', s.creneaux.map(c => `${c.jour}~${c.depart_id}`).join(','))
    return q.toString()
}

/** Une sélection contient-elle un vrai choix (à mémoriser, à proposer de reprendre) ? */
export const aUnChoix = (s: Pick<Selection, 'logement' | 'options' | 'jours'>) => !!s.logement || s.options.length > 0 || s.jours.length > 0

/** Point de départ pour une offre : premier forfait, toute la période, 2 voyageurs. */
export function selectionDepart(o: Offre): Selection {
    const navetteJour = o.options.some(x => x.type === 'navette_jour')
    return {
        mode: o.logements.length || !navetteJour ? 'logement' : 'navette',
        forfait: o.forfaits[0]?.id ?? '',
        du: o.evenement.date_debut,
        au: o.evenement.date_fin,
        voyageurs: 2,
        logement: '',
        options: [],
        circuit: o.navettes.length === 1 ? o.navettes[0].id : '',
        jours: [],
        formule: 'nuit',
        journees: [],
        creneaux: [],
    }
}

/** Un logement au moins se loue-t-il à la journée ? (bascule « À la nuit / À la journée ») */
export const journeePossible = (o: Offre) => o.logements.some(l => l.journee_possible && Number(l.prix_journee) > 0)

/**
 * Jours où le client doit choisir un horaire : navette seule, ses jours ;
 * pass ou pack, les jours de son séjour où le circuit roule (comme le
 * serveur : arrivée et départ compris, ou les journées louées). Vide si le
 * circuit n'a pas de départ ou si aucune option navette n'est prise.
 */
export function joursHoraires(s: Selection, o: Offre): string[] {
    const nav = o.navettes.find(n => n.id === s.circuit)
    if (!nav?.departs?.length) return []
    if (s.mode === 'navette') return s.jours
    const pass = optionsSejour(o).some(x => s.options.includes(x.id) && donneAccesNavette(x))
    if (!pass) return []
    const service = Object.keys(nav.places_restantes_par_jour ?? {}).sort()
    if (s.formule === 'journee') return service.filter(j => s.journees.includes(j))
    const d = datesDe(s, o)
    return d.a && d.b ? service.filter(j => j >= d.a && j <= d.b) : service
}

export const optionNavetteJour = (o: Offre) => o.options.find(x => x.type === 'navette_jour')
export const optionsSejour = (o: Offre) => o.options.filter(x => x.type !== 'navette_jour')

/** Dates retenues : celles du forfait, sinon « mes dates ». */
export function datesDe(s: Pick<Selection, 'forfait' | 'du' | 'au'>, o: Offre): { a: string; b: string } {
    const f = o.forfaits.find(x => x.id === s.forfait)
    return f ? { a: f.date_arrivee, b: f.date_depart } : { a: s.du, b: s.au }
}

/** Ce que le moteur de prix reçoit (même calcul que le serveur). */
export function demandeDe(s: Selection, o: Offre): DemandeSejour {
    const creneaux = s.creneaux ?? []
    if (s.mode === 'navette') {
        const nj = optionNavetteJour(o)
        return { personnes: s.voyageurs, options: nj ? [{ option_id: nj.id, jours: s.jours, navette_id: s.circuit || null, creneaux }] : [] }
    }
    const options = optionsSejour(o).filter(x => s.options.includes(x.id))
        .map(x => (donneAccesNavette(x) ? { option_id: x.id, navette_id: s.circuit || null, creneaux } : { option_id: x.id, navette_id: null }))
    if (s.formule === 'journee') {
        return { personnes: s.voyageurs, logement_id: s.logement || null, journees: s.journees, options }
    }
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

export const devisDe = (s: Selection, o: Offre) => calculerDevis(demandeDe(s, o), catalogue(o))

export type Traduire = (s: string, p?: Record<string, string | number>) => string

/**
 * Singulier ou pluriel selon le nombre : « 1 nuit », « 7 nuits ». Les deux
 * modèles passent par t() ; `{n}` reçoit le nombre. Sert aussi à l'anglais
 * (même règle : singulier pour 1 seulement).
 */
export const accord = (t: Traduire, n: number, un: string, plusieurs: string, p: Record<string, string | number> = {}) =>
    t(n === 1 ? un : plusieurs, { ...p, n })

/** Formats de date de la langue du visiteur (elements.tsx, useDates). */
export interface FormatsJours {
    locale: string; court: (iso: string) => string; jourCourt: (iso: string) => string; jourMoisCourt: (iso: string) => string; numero: (iso: string) => string
}

/**
 * Jours choisis en une ligne (récapitulatif de la navette, barre des
 * dates) : « jeu. 7 janv. », « jeu. 7 et ven. 8 janv. », au-delà de deux
 * « 3 jours, du 4 au 8 janv. ». Le mois n'est dit qu'une fois en français.
 */
export function libelleJours(jours: string[], f: FormatsJours, t: Traduire, journees = false): string {
    const j = [...new Set(jours)].sort()
    if (!j.length) return ''
    if (j.length === 1) return f.court(j[0])
    const memeMois = f.locale.startsWith('fr') && j[0].slice(0, 7) === j[j.length - 1].slice(0, 7)
    if (j.length === 2) return t('{a} et {b}', { a: memeMois ? f.jourCourt(j[0]) : f.court(j[0]), b: f.court(j[1]) })
    return t(journees ? '{n} journées, du {du} au {au}' : '{n} jours, du {du} au {au}', {
        n: j.length, du: memeMois ? f.numero(j[0]) : f.jourMoisCourt(j[0]), au: f.jourMoisCourt(j[j.length - 1]),
    })
}

/** Première lettre en capitale (début de phrase, en-tête). */
export const majuscule = (s: string) => s.charAt(0).toLocaleUpperCase() + s.slice(1)

/** « 1 semaine + 2 nuits » : le découpage retenu par prixLogement. */
export function detailTarif(x: Pick<TarifLogement, 'mois' | 'semaines' | 'nuits'>, t: Traduire): string {
    return [
        x.mois ? (x.mois === 1 ? t('1 mois') : t('{n} mois', { n: x.mois })) : '',
        x.semaines ? (x.semaines === 1 ? t('1 semaine') : t('{n} semaines', { n: x.semaines })) : '',
        x.nuits ? (x.nuits === 1 ? t('1 nuit') : t('{n} nuits', { n: x.nuits })) : '',
    ].filter(Boolean).join(' + ')
}

// ─── Appartements : places, totaux, tri, recommandation ───────

export interface CarteLogement extends LogementOffre {
    /** Appartements nécessaires pour le groupe. */
    unites: number
    /** Appartements libres sur TOUTES les nuits (ou journées) choisies. */
    restant: number
    dispo: boolean
    total: number
    minutes: number
    /** Détail du prix à la nuit (semaines, mois, économie) pour une unité ; absent à la journée. */
    tarif?: TarifLogement
    /** Séjour trop court pour ce logement (nuits minimum). */
    tropCourt: boolean
    /** À la journée : ce logement ne se loue pas ainsi. */
    sansJournee: boolean
}

/** « Sur place », vide ou une durée : minutes de trajet (Infinity si illisible). */
export function minutesTrajet(t: string): number {
    const s = (t || '').toLowerCase()
    if (/sur place/.test(s)) return 0
    const h = /(\d+)\s*h/.exec(s)
    const m = /(\d+)\s*(?:min|mn|')/.exec(s) ?? (h ? /h\s*(\d+)/.exec(s) : null)
    if (!h && !m) return Number.POSITIVE_INFINITY
    return (h ? Number(h[1]) * 60 : 0) + (m ? Number(m[1]) : 0)
}

/** Le logement est loin du lieu (temps de trajet renseigné, pas « sur place ») : on propose la navette. */
export const besoinNavette = (t: string) => !!(t || '').trim() && !/sur place/i.test(t)

export const unitesPour = (voyageurs: number, capacite: number) => Math.max(1, Math.ceil(voyageurs / Math.max(1, capacite)))

export function cartesLogement(o: Offre, s: Selection): CarteLogement[] {
    const journee = s.formule === 'journee'
    const d = datesDe(s, o)
    // Une journée D occupe la même case que la nuit D : mêmes places restantes.
    const dates = journee ? s.journees : nuitsEntre(d.a, d.b)
    return o.logements.map(l => {
        const unites = unitesPour(s.voyageurs, l.capacite_personnes)
        const restant = dates.length ? Math.min(...dates.map(n => l.restant_par_nuit?.[n] ?? 0)) : 0
        const minutes = minutesTrajet(l.temps_trajet)
        if (journee) {
            const sansJournee = !(l.journee_possible && Number(l.prix_journee) > 0)
            const total = dates.length * unites * (Number(l.prix_journee) || 0)
            return { ...l, unites, restant, minutes, total, tropCourt: false, sansJournee, dispo: dates.length > 0 && !sansJournee && restant >= unites }
        }
        const tarif = prixLogement(l, dates.length)
        const tropCourt = dates.length > 0 && dates.length < (Number(l.nuits_min) || 0)
        return { ...l, unites, restant, minutes, tarif, total: unites * tarif.total, tropCourt, sansJournee: false, dispo: dates.length > 0 && !tropCourt && restant >= unites }
    })
}

export type Tri = 'prix' | 'trajet' | 'places'

/** Disponibles d'abord, puis selon le tri choisi (prix total à égalité). */
export function trier(cartes: CarteLogement[], tri: Tri): CarteLogement[] {
    const cle = (c: CarteLogement) => (tri === 'trajet' ? c.minutes : tri === 'places' ? -c.restant : c.total)
    return [...cartes].sort((x, y) => Number(y.dispo) - Number(x.dispo) || cle(x) - cle(y) || x.total - y.total)
}

/** Le meilleur choix : l'appartement disponible au total le plus bas (au moins deux disponibles). */
export function recommandation(cartes: CarteLogement[]): CarteLogement | null {
    const dispo = cartes.filter(c => c.dispo)
    if (dispo.length < 2) return null
    return dispo.reduce((a, b) => (b.total < a.total ? b : a))
}

/** Le moins d'appartements possible pour le groupe, d'après les capacités saisies. */
export function appartementsNecessaires(o: Offre, voyageurs: number): number {
    const cap = Math.max(0, ...o.logements.map(l => l.capacite_personnes))
    return cap > 0 ? unitesPour(voyageurs, cap) : 0
}

// ─── Calendrier ───────────────────────────────────────────────

export interface Nuit { restant: number; prixMin: number | null }

/**
 * Pour chaque nuit de la période de location : appartements libres (tous
 * types) et prix par nuit le plus bas. `journee` : seulement les logements
 * loués à la journée, au prix de la journée. `logementId` : une fois un
 * logement choisi, seulement lui (ses unités restantes, son prix).
 */
export function nuitsCalendrier(o: Offre, journee = false, logementId = ''): Record<string, Nuit> {
    const r: Record<string, Nuit> = {}
    const p = periodeOffre(o)
    const logements = logementsCalendrier(o, journee, logementId)
    for (const n of nuitsEntre(p.debut, p.fin)) {
        let restant = 0
        let prixMin: number | null = null
        for (const l of logements) {
            const x = l.restant_par_nuit?.[n] ?? 0
            const prix = journee ? Number(l.prix_journee) : l.prix_nuit
            restant += x
            if (x > 0 && (prixMin === null || prix < prixMin)) prixMin = prix
        }
        r[n] = { restant, prixMin }
    }
    return r
}

/** Logements que montre le calendrier : le logement choisi, sinon tous (à la journée : ceux qui s'y louent). */
function logementsCalendrier(o: Offre, journee: boolean, logementId: string): LogementOffre[] {
    const aLaJournee = (l: LogementOffre) => !!l.journee_possible && Number(l.prix_journee) > 0
    const choisi = o.logements.find(l => l.id === logementId && (!journee || aLaJournee(l)))
    return choisi ? [choisi] : journee ? o.logements.filter(aLaJournee) : o.logements
}

/** Unités louées des logements que montre le calendrier (mêmes logements que nuitsCalendrier). */
export const stockCalendrier = (o: Offre, journee = false, logementId = '') =>
    logementsCalendrier(o, journee, logementId).reduce((s, l) => s + (Number(l.nombre_unites) || 0), 0)

/** Seuil du point « peu de places » sur une case du calendrier. */
export const PEU_RESTANTS = 2

/**
 * Point « 2 restants ou moins » : il en reste peu ET une partie du stock est
 * déjà vendue. Un logement de 2 unités encore libres n'est pas presque complet.
 */
export const peuRestants = (restant: number, stock: number) => restant > 0 && restant <= PEU_RESTANTS && restant < stock

/** Nuits minimum que le calendrier impose : celles du logement choisi, sinon le plus petit minimum. */
export function nuitsMinimum(o: Offre, logementId: string): number {
    const min = (l: LogementOffre) => Math.max(1, Number(l.nuits_min) || 1)
    const choisi = o.logements.find(l => l.id === logementId)
    if (choisi) return min(choisi)
    return o.logements.length ? Math.min(...o.logements.map(min)) : 1
}

/** Une plage arrivée → départ est-elle réservable (au moins un appartement libre chaque nuit) ? */
export function plageLibre(nuits: Record<string, Nuit>, du: string, au: string): boolean {
    const liste = nuitsEntre(du, au)
    return liste.length > 0 && liste.every(n => (nuits[n]?.restant ?? 0) > 0)
}

/**
 * Jours affichés : la période de l'occasion, mois par mois, semaines
 * commençant le lundi. Seules les semaines qui recoupent la période sont
 * gardées (pas de rangées entières de cases grises).
 */
export function moisDe(debut: string, fin: string): { cle: string; semaines: (string | null)[][] }[] {
    if (!estDateIso(debut) || !estDateIso(fin) || fin < debut) return []
    const mois: { cle: string; semaines: (string | null)[][] }[] = []
    let annee = +debut.slice(0, 4)
    let m = +debut.slice(5, 7) - 1
    const derniere = +fin.slice(0, 4) * 12 + (+fin.slice(5, 7) - 1)
    while (annee * 12 + m <= derniere && mois.length < 13) {
        const premier = new Date(Date.UTC(annee, m, 1))
        const total = new Date(Date.UTC(annee, m + 1, 0)).getUTCDate()
        const decalage = (premier.getUTCDay() + 6) % 7
        const cases: (string | null)[] = Array.from({ length: decalage }, () => null)
        for (let j = 1; j <= total; j++) cases.push(`${annee}-${String(m + 1).padStart(2, '0')}-${String(j).padStart(2, '0')}`)
        while (cases.length % 7) cases.push(null)
        const semaines: (string | null)[][] = []
        for (let i = 0; i < cases.length; i += 7) {
            const semaine = cases.slice(i, i + 7)
            if (semaine.some(j => j !== null && j >= debut && j <= fin)) semaines.push(semaine)
        }
        mois.push({ cle: `${annee}-${String(m + 1).padStart(2, '0')}`, semaines })
        m++
        if (m > 11) { m = 0; annee++ }
    }
    return mois
}

export const decalerJour = (iso: string, jours: number) => {
    const d = new Date(`${iso}T00:00:00Z`)
    d.setUTCDate(d.getUTCDate() + jours)
    return d.toISOString().slice(0, 10)
}

// ─── Navette : places du jour ─────────────────────────────────

export type EtatJour = 'complet' | 'presque' | 'libre'

/** « Presque complet » quand il reste 20 % des places ou moins, « Complet » à 0. */
export function etatJourNavette(reste: number, capacite?: number | null): EtatJour {
    if (!(reste > 0)) return 'complet'
    if (capacite && capacite > 0 && reste / capacite <= 0.2) return 'presque'
    return 'libre'
}

/**
 * Horaires d'un circuit à départs, pour le client, calculés à partir des
 * départs (jamais du champ libre « horaires ») : départs par jour (le moins
 * et le plus) et première et dernière heure. null : circuit sans départ.
 */
export function resumeDeparts(nav: Pick<NavetteOffre, 'departs'>): { min: number; max: number; premiere: string; derniere: string } | null {
    const deps = nav.departs ?? []
    if (!deps.length) return null
    const jours = [...new Set(deps.flatMap(d => Object.keys(d.places_restantes_par_jour ?? {})))]
    const parJour = jours.map(j => deps.filter(d => d.places_restantes_par_jour?.[j] !== undefined).length)
    const heures = deps.map(d => d.heure).sort()
    return { min: Math.min(...parJour), max: Math.max(...parJour), premiere: heures[0], derniere: heures[heures.length - 1] }
}

/**
 * Un jour d'un circuit à départs, lu sur ses départs (le serveur refuse de
 * même : verifierCapacites, départ par départ). « complet » : aucun départ
 * n'a de place ; « pas_assez » : un départ a de la place, mais moins que le
 * groupe ; « libre » : `horaires` départs prennent le groupe.
 */
export function jourDeparts(nav: Pick<NavetteOffre, 'departs'>, jour: string, voyageurs: number): { etat: 'complet' | 'pas_assez' | 'libre'; horaires: number } {
    const restes = (nav.departs ?? []).map(d => d.places_restantes_par_jour?.[jour]).filter((x): x is number => x !== undefined)
    const horaires = restes.filter(r => r >= voyageurs).length
    if (horaires) return { etat: 'libre', horaires }
    return { etat: restes.some(r => r > 0) ? 'pas_assez' : 'complet', horaires: 0 }
}

/** Le circuit a-t-il au moins un départ avec des places, un jour au moins ? (Sinon : « Aucun départ ouvert ».) */
export const departsOuverts = (nav: Pick<NavetteOffre, 'departs'>) =>
    (nav.departs ?? []).some(d => Object.values(d.capacite_par_jour ?? {}).some(c => c > 0))

// ─── Places en direct : un choix devenu impossible est retiré ──

export interface Retrait { quoi: 'logement' | 'option' | 'jour' | 'forfait' | 'horaire'; libelle: string; jour?: string }

/**
 * Remet une sélection d'accord avec l'offre : ce qui n'existe plus ou n'a
 * plus de place est retiré, avec la liste de ce qui a été retiré pour le
 * dire au client. Une plage de dates en cours de choix (départ manquant)
 * ne retire pas l'appartement.
 */
export function normaliser(s: Selection, o: Offre): { selection: Selection; retraits: Retrait[] } {
    const retraits: Retrait[] = []
    const ev = o.evenement
    const periode = periodeOffre(o)
    const r: Selection = {
        ...s, options: [...s.options], jours: [...s.jours],
        formule: s.formule === 'journee' ? 'journee' : 'nuit', journees: [...(s.journees ?? [])], creneaux: [...(s.creneaux ?? [])],
    }
    r.voyageurs = Math.min(VOYAGEURS_MAX, Math.max(1, Math.floor(Number(r.voyageurs)) || 1))

    const nj = optionNavetteJour(o)
    if (r.mode === 'navette' && !nj) r.mode = 'logement'
    if (r.mode === 'logement' && !o.logements.length && nj) r.mode = 'navette'
    if (r.formule === 'journee' && !journeePossible(o)) r.formule = 'nuit'
    // Journées : dans la période de location (une case par jour louable), sans doublon.
    r.journees = [...new Set(r.journees)].sort().filter(j => estDateIso(j) && j >= periode.debut && j < periode.fin)

    if (r.forfait && !o.forfaits.some(f => f.id === r.forfait)) {
        retraits.push({ quoi: 'forfait', libelle: '' })
        r.forfait = o.forfaits[0]?.id ?? ''
    }
    if (!r.forfait && !ev.nuits_a_la_carte) r.forfait = o.forfaits[0]?.id ?? ''
    if (!r.forfait) {
        const dans = (d: string) => estDateIso(d) && d >= periode.debut && d <= periode.fin
        if (!dans(r.du)) { r.du = ev.date_debut; r.au = ev.date_fin }
        if (r.au && (!dans(r.au) || r.au <= r.du)) r.au = ''
    }

    const d = datesDe(r, o)
    const datesCompletes = r.formule === 'journee' ? r.journees.length > 0 : nuitsEntre(d.a, d.b).length > 0
    if (r.logement) {
        const carte = cartesLogement(o, r).find(c => c.id === r.logement)
        if (!carte) r.logement = ''
        else if (datesCompletes && !carte.dispo) {
            retraits.push({ quoi: 'logement', libelle: carte.type })
            r.logement = ''
        }
    }

    r.options = r.options.filter(idOption => {
        const opt = optionsSejour(o).find(x => x.id === idOption)
        if (!opt) return false
        const besoin = opt.par_personne ? r.voyageurs : 1
        if (opt.restant !== null && opt.restant < besoin) {
            retraits.push({ quoi: 'option', libelle: opt.libelle })
            return false
        }
        return true
    })

    if (r.circuit && !o.navettes.some(n => n.id === r.circuit)) r.circuit = ''
    if (!r.circuit && o.navettes.length === 1) r.circuit = o.navettes[0].id
    const nav = o.navettes.find(n => n.id === r.circuit)
    r.jours = [...new Set(r.jours)].sort().filter(j => {
        const reste = nav?.places_restantes_par_jour?.[j]
        if (!nav || reste === undefined) return false
        if (nav.departs?.length ? jourDeparts(nav, j, r.voyageurs).etat !== 'libre' : reste < r.voyageurs) {
            retraits.push({ quoi: 'jour', libelle: j })
            return false
        }
        return true
    })

    // Horaires : de ce circuit, d'un jour où il faut en choisir, qui roulent ce jour-là et ont la place ;
    // au plus un aller et un retour par jour.
    const jours = new Set(joursHoraires(r, o))
    const vus = new Set<string>()
    r.creneaux = r.creneaux.filter(c => {
        const dep = nav?.departs?.find(x => x.id === c.depart_id)
        const reste = dep?.places_restantes_par_jour?.[c.jour]
        if (!dep || reste === undefined || !jours.has(c.jour) || vus.has(`${c.jour}|${dep.sens}`)) return false
        if (reste < r.voyageurs) {
            retraits.push({ quoi: 'horaire', libelle: dep.heure, jour: c.jour })
            return false
        }
        vus.add(`${c.jour}|${dep.sens}`)
        return true
    }).sort((a, b) => a.jour.localeCompare(b.jour) || heureDe(nav, a).localeCompare(heureDe(nav, b)))
    return { selection: r, retraits }
}

const heureDe = (nav: NavetteOffre | undefined, c: Creneau) => nav?.departs?.find(x => x.id === c.depart_id)?.heure ?? ''

// ─── Navette : horaires (départs) ─────────────────────────────

/**
 * « Même horaire tous les jours » : les horaires du premier jour qui en a
 * sont repris (même heure, même sens) sur les autres jours, quand ce départ
 * roule ce jour-là et a la place. Renvoie aussi les jours où ce n'est pas
 * possible, pour le dire au client.
 */
export function memeHoraire(nav: NavetteOffre, jours: string[], creneaux: Creneau[], voyageurs: number): { creneaux: Creneau[]; impossibles: string[] } {
    const deps = nav.departs ?? []
    const premier = jours.find(j => creneaux.some(c => c.jour === j))
    if (!premier) return { creneaux, impossibles: [] }
    const modeles = creneaux.filter(c => c.jour === premier).map(c => deps.find(d => d.id === c.depart_id)).filter((d): d is DepartOffre => !!d)
    const resultat = creneaux.filter(c => c.jour === premier)
    const impossibles: string[] = []
    for (const jour of jours.filter(j => j !== premier)) {
        const trouves = modeles.map(m => deps.find(d => d.heure === m.heure && d.sens === m.sens && (d.places_restantes_par_jour?.[jour] ?? -1) >= voyageurs))
        if (trouves.every(Boolean)) resultat.push(...trouves.map(dep => ({ jour, depart_id: (dep as DepartOffre).id })))
        else {
            // Pas possible ce jour-là : on garde ce que le client y avait choisi.
            impossibles.push(jour)
            resultat.push(...creneaux.filter(c => c.jour === jour))
        }
    }
    return { creneaux: resultat, impossibles }
}

// ─── Après la réservation : agenda, partage, équipe ───────────

const echapperIcs = (s: string) => s.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n')
const dateIcs = (iso: string) => iso.replace(/-/g, '')

/** Replie les lignes à 75 octets (RFC 5545), en coupant entre deux caractères. */
function plier(ligne: string): string {
    const morceaux: string[] = []
    let courant = ''
    let octets = 0
    for (const c of ligne) {
        const taille = new TextEncoder().encode(c).length
        if (octets + taille > (morceaux.length ? 74 : 75)) {
            morceaux.push(courant)
            courant = ''
            octets = 0
        }
        courant += c
        octets += taille
    }
    morceaux.push(courant)
    return morceaux.join('\r\n ')
}

/** Heure du Bénin (UTC+1, sans heure d'été) → instant UTC au format iCalendar. */
function instantIcs(jour: string, heure: string): string {
    const [h, m] = heure.split(':').map(Number)
    return new Date(Date.UTC(+jour.slice(0, 4), +jour.slice(5, 7) - 1, +jour.slice(8, 10), h - 1, m)).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '')
}

/** « 10:00 – 18:00 » (ou « 10h-18h ») → deux heures HH:MM ; null si illisible. */
export function heuresDe(texte: string): [string, string] | null {
    const m = /(\d{1,2})\s*[:hH]\s*(\d{2})?\D+(\d{1,2})\s*[:hH]\s*(\d{2})?/.exec(texte || '')
    if (!m) return null
    const a = `${m[1].padStart(2, '0')}:${m[2] ?? '00'}`
    const b = `${m[3].padStart(2, '0')}:${m[4] ?? '00'}`
    return /^([01]\d|2[0-3]):[0-5]\d$/.test(a) && /^([01]\d|2[0-3]):[0-5]\d$/.test(b) && b > a ? [a, b] : null
}

/**
 * Fichier agenda (.ics) d'une réservation : un événement « journée entière »
 * de l'arrivée au départ (le départ est exclu, comme le veut le format) ;
 * un événement par trajet de navette, à son heure ; un par journée louée,
 * à ses heures si elles sont lisibles, sinon sur la journée entière.
 */
export function fichierIcs(e: {
    code: string; titre: string; lieu: string; debut: string; fin: string; description: string; url: string; maintenant?: Date
    trajets?: { jour: string; heure: string; titre: string }[]
    journees?: { jour: string; heures: string; titre: string }[]
}): string {
    const stamp = (e.maintenant ?? new Date()).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '')
    const evenement = (uid: string, debut: string, fin: string | null, titre: string) => [
        'BEGIN:VEVENT',
        `UID:${uid}@retourgagnantbenin.bj`,
        `DTSTAMP:${stamp}`,
        debut,
        ...(fin ? [fin] : []),
        `SUMMARY:${echapperIcs(titre)}`,
        `LOCATION:${echapperIcs(e.lieu)}`,
        `DESCRIPTION:${echapperIcs(e.description)}`,
        `URL:${e.url}`,
        'END:VEVENT',
    ]
    const lignes = [
        'BEGIN:VCALENDAR',
        'VERSION:2.0',
        'PRODID:-//Retour Gagnant Benin//Sejours et navettes//FR',
        'CALSCALE:GREGORIAN',
        'METHOD:PUBLISH',
        ...(e.debut && e.fin ? evenement(e.code, `DTSTART;VALUE=DATE:${dateIcs(e.debut)}`, `DTEND;VALUE=DATE:${dateIcs(e.fin)}`, e.titre) : []),
        ...(e.journees ?? []).flatMap((j, i) => {
            const h = heuresDe(j.heures)
            return h
                ? evenement(`${e.code}-j${i + 1}`, `DTSTART:${instantIcs(j.jour, h[0])}`, `DTEND:${instantIcs(j.jour, h[1])}`, j.titre)
                : evenement(`${e.code}-j${i + 1}`, `DTSTART;VALUE=DATE:${dateIcs(j.jour)}`, `DTEND;VALUE=DATE:${dateIcs(decalerJour(j.jour, 1))}`, j.titre)
        }),
        ...(e.trajets ?? []).flatMap((x, i) => evenement(`${e.code}-t${i + 1}`, `DTSTART:${instantIcs(x.jour, x.heure)}`, null, x.titre)),
        'END:VCALENDAR',
    ]
    return lignes.map(plier).join('\r\n') + '\r\n'
}

/** Lien WhatsApp : vers un numéro (chiffres seuls) ou, sans numéro, vers le choix d'un contact. */
export function lienWhatsApp(numero: string, texte: string): string {
    const chiffres = (numero || '').replace(/\D/g, '').replace(/^00/, '')
    return `https://wa.me/${chiffres}?text=${encodeURIComponent(texte)}`
}

// ─── Coordonnées : validation au fil de la saisie ─────────────

export interface Contact { prenom: string; nom: string; email: string; indicatif: string; telephone: string; pays: string; message: string }
export type ChampContact = keyof Contact

const RE_EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

/**
 * Erreurs par champ (textes en français, traduits à l'affichage). Mêmes
 * règles que le serveur (validerContact), plus l'e-mail obligatoire : le
 * justificatif y est envoyé.
 */
export function erreursContact(c: Contact): Partial<Record<ChampContact, string>> {
    const e: Partial<Record<ChampContact, string>> = {}
    const nom = c.nom.trim()
    if (!nom) e.nom = 'Indiquez votre nom.'
    else if (nom.length > 100) e.nom = 'Nom trop long : 100 caractères au plus.'
    if (c.prenom.trim().length > 100) e.prenom = 'Prénom trop long : 100 caractères au plus.'
    const email = c.email.trim()
    if (!email) e.email = 'Indiquez votre adresse e-mail : le justificatif y est envoyé.'
    else if (email.length > 254 || !RE_EMAIL.test(email)) e.email = 'Adresse e-mail incomplète. Exemple : nom@exemple.com'
    if (c.telephone.trim() && !/^\+?[\d\s().-]{6,30}$/.test(numeroComplet(c.indicatif, c.telephone))) e.telephone = 'Numéro invalide : chiffres, espaces et + seulement.'
    if (c.pays.trim().length > 80) e.pays = 'Pays trop long : 80 caractères au plus.'
    if (c.message.length > 2000) e.message = 'Message trop long : 2 000 caractères au plus.'
    return e
}

// ─── Téléphone : indicatif selon la langue ────────────────────

export const INDICATIFS: { code: string; pays: string }[] = [
    { code: '+229', pays: 'Bénin' }, { code: '+33', pays: 'France' }, { code: '+32', pays: 'Belgique' },
    { code: '+41', pays: 'Suisse' }, { code: '+352', pays: 'Luxembourg' }, { code: '+1', pays: 'États-Unis, Canada' },
    { code: '+44', pays: 'Royaume-Uni' }, { code: '+49', pays: 'Allemagne' }, { code: '+39', pays: 'Italie' },
    { code: '+34', pays: 'Espagne' }, { code: '+351', pays: 'Portugal' }, { code: '+55', pays: 'Brésil' },
    { code: '+590', pays: 'Guadeloupe' }, { code: '+596', pays: 'Martinique' }, { code: '+594', pays: 'Guyane' },
    { code: '+262', pays: 'La Réunion' }, { code: '+509', pays: 'Haïti' }, { code: '+225', pays: 'Côte d’Ivoire' },
    { code: '+228', pays: 'Togo' }, { code: '+221', pays: 'Sénégal' }, { code: '+234', pays: 'Nigeria' },
    { code: '+237', pays: 'Cameroun' }, { code: '+241', pays: 'Gabon' }, { code: '+242', pays: 'Congo' },
    { code: '+243', pays: 'RD Congo' }, { code: '+226', pays: 'Burkina Faso' }, { code: '+227', pays: 'Niger' },
]

const INDICATIF_LANGUE: Record<string, string> = { fr: '+33', en: '+1', es: '+34', pt: '+55', cr: '+590', ht: '+509' }
export const indicatifParLangue = (lang: string) => INDICATIF_LANGUE[lang] ?? '+229'

/** Numéro saisi + indicatif choisi. Un numéro déjà international (+…, 00…) est gardé tel quel. */
export function numeroComplet(indicatif: string, numero: string): string {
    const n = numero.trim()
    if (!n) return ''
    if (n.startsWith('+')) return n
    if (n.startsWith('00')) return `+${n.slice(2)}`
    return `${indicatif} ${n}`
}
