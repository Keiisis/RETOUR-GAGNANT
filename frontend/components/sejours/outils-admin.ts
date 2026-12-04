// ══════════════════════════════════════════════════════════════
//  Séjours : logique du panneau Admin / Agent (sans React).
//
//  Grille de remplissage, alertes, photos et puces de la saisie,
//  capacité d'un circuit avec un bus. Aucun second calcul : les places
//  viennent de disponibilites, tableauDeBord et capaciteNavetteJour
//  (lib/sejours), le seuil « presque plein » de etatJourNavette, le même
//  que celui que voit le client. Testé dans tests/sejours-admin.test.ts.
// ══════════════════════════════════════════════════════════════
import {
    CHAMPS_OFFRE, LIBELLES_SENS, busDuDepart, capaciteDepartJour, capaciteNavetteJour, decalerDate, departsCircuit, disponibilites, estHeure, joursCircuit,
    joursDepart, joursEvenement, nuitsLocation, tableauDeBord,
    type CatalogueInterne, type DepartCalcul, type LigneOption, type ReservationCapacite, type SejourEvenement, type SejourNavette, type SejourOption,
    type SejourReservation, type SejourVehicule, type SensDepart, type TableOffre, type VehiculeCalcul,
} from '@/lib/sejours'
import { TAILLE_MAX_IMAGE_EVENEMENT_MO, TYPES_IMAGE_EVENEMENT } from '@/lib/upload-event'
import { accord, etatJourNavette, type EtatJour, type Traduire } from './outils-sejours'

type Reservations = (ReservationCapacite & Pick<SejourReservation, 'montant_total'>)[]

// ─── Grille de remplissage ────────────────────────────────────

export interface CaseRemplissage { jour: string; vendues: number; total: number; etat: EtatJour }

export interface GrilleRemplissage {
    /** Colonnes des logements : nuits de la période de location (date du soir). */
    nuits: string[]
    /** Colonnes des circuits : jours de l'événement. */
    jours: string[]
    logements: { id: string; nom: string; actif: boolean; cases: CaseRemplissage[] }[]
    circuits: {
        id: string
        nom: string
        actif: boolean
        /** null : le circuit ne roule pas ce jour-là. Circuit à départs : places-trajets du jour. */
        cases: (CaseRemplissage | null)[]
        /** Circuit à départs : allers et retours du jour, comptés à part (null : aucun départ de ce sens). */
        parSens: { aller: CaseRemplissage | null; retour: CaseRemplissage | null }[]
        /** Places de chaque bus par jour (0 : ne roule pas ou hors service). */
        bus: { id: string; nom: string; actif: boolean; places: number[] }[]
        /** Une ligne par départ en service, triés par heure (null : ne roule pas ce jour-là). */
        departs: { id: string; sens: SensDepart; heure: string; bus: string; cases: (CaseRemplissage | null)[] }[]
    }[]
}

export const nomLogement = (l: { site: string; type: string }) => [l.site, l.type].filter(Boolean).join(' · ')

export function grilleRemplissage(cat: CatalogueInterne, reservations: Reservations): GrilleRemplissage {
    const dispo = disponibilites(cat, reservations)
    const tb = tableauDeBord(cat, reservations)
    const nuits = nuitsLocation(cat.evenement)
    const jours = joursEvenement(cat.evenement)

    const logements = cat.logements.map(l => {
        const total = Number(l.nombre_unites) || 0
        return {
            id: l.id,
            nom: nomLogement(l),
            actif: l.actif,
            cases: nuits.map(n => {
                const reste = dispo.logements[l.id]?.[n] ?? total
                return { jour: n, vendues: total - reste, total, etat: etatJourNavette(reste, total) }
            }),
        }
    })

    const circuits = tb.navettes.map(n => {
        const nav = cat.navettes.find(x => x.id === n.navette_id) as SejourNavette
        const parJour = new Map(n.jours.map(j => [j.jour, j]))
        const sens = (jour: string, s: SensDepart): CaseRemplissage | null => {
            const deps = parJour.get(jour)?.departs?.filter(x => x.sens === s) ?? []
            if (!deps.length) return null
            const total = deps.reduce((t, x) => t + x.capacite, 0)
            const vendues = deps.reduce((t, x) => t + x.vendues, 0)
            return { jour, vendues, total, etat: etatJourNavette(total - vendues, total) }
        }
        return {
            id: nav.id,
            nom: n.circuit,
            actif: nav.actif,
            cases: jours.map(j => {
                const c = parJour.get(j)
                return c ? { jour: j, vendues: c.vendues, total: c.capacite, etat: etatJourNavette(c.capacite - c.vendues, c.capacite) } : null
            }),
            parSens: jours.map(j => ({ aller: sens(j, 'aller'), retour: sens(j, 'retour') })),
            bus: (cat.vehicules ?? []).filter(v => v.navette_id === nav.id).map(v => ({
                id: v.id,
                nom: v.nom,
                actif: v.actif,
                places: jours.map(j => (parJour.has(j) ? capaciteNavetteJour(nav, j, [v]) : 0)),
            })),
            departs: departsCircuit(cat.departs, nav.id).map(dep => ({
                id: dep.id,
                sens: dep.sens,
                heure: dep.heure,
                bus: (cat.vehicules ?? []).find(v => v.id === dep.vehicule_id)?.nom ?? '',
                cases: jours.map(j => {
                    const x = parJour.get(j)?.departs?.find(y => y.depart_id === dep.id)
                    return x ? { jour: j, vendues: x.vendues, total: x.capacite, etat: etatJourNavette(x.capacite - x.vendues, x.capacite) } : null
                }),
            })),
        }
    })

    return { nuits, jours, logements, circuits }
}

// ─── Alertes du tableau de bord ───────────────────────────────

export interface AlerteOffre {
    cle: string
    gravite: 'urgent' | 'attention'
    /** Modèle en français, passé à t() avec `params`. */
    texte: string
    params: Record<string, string | number>
    /** Élément à corriger : un formulaire de l'offre, ou l'onglet Offre. */
    cible: { table: TableOffre; id: string } | { onglet: 'offre' }
    /** Libellé du lien, passé à t(). */
    action: string
}

/** Dates regroupées en plages de jours qui se suivent. */
export function plagesConsecutives(jours: string[]): { du: string; au: string }[] {
    const plages: { du: string; au: string }[] = []
    for (const j of [...new Set(jours)].sort()) {
        const derniere = plages[plages.length - 1]
        if (derniere && decalerDate(derniere.au, 1) === j) derniere.au = j
        else plages.push({ du: j, au: j })
    }
    return plages
}

/**
 * Points à corriger, les urgents d'abord. Capacités (complet, presque
 * plein, circuit sans bus) : éléments en vente seulement. Saisie (photo,
 * prix à 0) : tous les logements et options, pour préparer avant la vente.
 * `date` met en forme une date ISO pour l'affichage.
 */
export function alertesOffre(cat: CatalogueInterne, reservations: Reservations, date: (iso: string) => string = iso => iso): AlerteOffre[] {
    const grille = grilleRemplissage(cat, reservations)
    const vehicules = cat.vehicules ?? []
    const alertes: AlerteOffre[] = []
    const plage = (du: string, au: string) => ({ du: date(du), au: date(au) })

    if (cat.evenement.publie && !cat.logements.some(l => l.actif)) {
        alertes.push({
            cle: 'offre-sans-logement', gravite: 'urgent',
            texte: 'Offre visible sur le site, mais aucun logement en vente.', params: {},
            cible: { onglet: 'offre' }, action: 'Voir les logements',
        })
    }

    for (const l of grille.logements) {
        if (!l.actif || !l.cases.some(c => c.total > 0)) continue
        for (const p of plagesConsecutives(l.cases.filter(c => c.etat === 'complet').map(c => c.jour))) {
            alertes.push({
                cle: `logement-complet-${l.id}-${p.du}`, gravite: 'urgent',
                // Dernière nuit complète + 1 : la date de départ.
                texte: 'Logement « {nom} » complet du {du} au {au}.', params: { nom: l.nom, ...plage(p.du, decalerDate(p.au, 1)) },
                cible: { table: 'logements', id: l.id }, action: 'Ajouter des unités',
            })
        }
    }

    for (const c of grille.circuits) {
        if (!c.actif) continue
        // Circuit à départs : ses places viennent des départs, pas du circuit.
        if (c.departs.length) {
            alertes.push(...alertesDeparts(c, cat.departs ?? [], vehicules, plage))
            continue
        }
        const actifs = vehicules.filter(v => v.navette_id === c.id && v.actif)
        if (!actifs.length) {
            const places = vehicules.some(v => v.navette_id === c.id) ? 0 : Number(cat.navettes.find(n => n.id === c.id)?.capacite_places) || 0
            alertes.push(places > 0
                ? {
                    cle: `circuit-sans-bus-${c.id}`, gravite: 'attention',
                    texte: 'Circuit « {nom} » sans bus : {places} places par jour, d’après la fiche du circuit.', params: { nom: c.nom, places },
                    cible: { table: 'navettes', id: c.id }, action: 'Ajouter un bus',
                }
                : {
                    cle: `circuit-sans-bus-${c.id}`, gravite: 'urgent',
                    texte: 'Circuit « {nom} » sans bus en service : aucune place en vente.', params: { nom: c.nom },
                    cible: { table: 'navettes', id: c.id }, action: 'Ajouter un bus',
                })
            continue
        }
        const cases = c.cases.filter((x): x is CaseRemplissage => !!x)
        const groupes: [string, CaseRemplissage[], 'urgent' | 'attention', string, string][] = [
            ['vide', cases.filter(x => x.total === 0), 'urgent', 'Aucun bus le {du} sur « {nom} ».', 'Aucun bus du {du} au {au} sur « {nom} ».'],
            ['complet', cases.filter(x => x.total > 0 && x.etat === 'complet'), 'urgent', 'Bus complet le {du} sur « {nom} ».', 'Bus complet du {du} au {au} sur « {nom} ».'],
            ['presque', cases.filter(x => x.etat === 'presque'), 'attention', 'Bus presque plein le {du} sur « {nom} ».', 'Bus presque plein du {du} au {au} sur « {nom} ».'],
        ]
        for (const [etat, choisies, gravite, unJour, plusieurs] of groupes) {
            for (const p of plagesConsecutives(choisies.map(x => x.jour))) {
                alertes.push({
                    cle: `circuit-${etat}-${c.id}-${p.du}`, gravite,
                    texte: p.du === p.au ? unJour : plusieurs, params: { nom: c.nom, ...plage(p.du, p.au) },
                    cible: { table: 'navettes', id: c.id }, action: 'Ajouter un bus',
                })
            }
        }
    }

    for (const l of cat.logements) {
        if (!l.photos?.length) {
            alertes.push({
                cle: `sans-photo-${l.id}`, gravite: 'attention',
                texte: 'Logement « {nom} » sans photo.', params: { nom: nomLogement(l) },
                cible: { table: 'logements', id: l.id }, action: 'Ajouter des photos',
            })
        }
        if (!(Number(l.nombre_unites) > 0)) {
            alertes.push({
                cle: `zero-unite-${l.id}`, gravite: l.actif ? 'urgent' : 'attention',
                texte: 'Logement « {nom} » : 0 unité, le client le verra complet.', params: { nom: nomLogement(l) },
                cible: { table: 'logements', id: l.id }, action: 'Saisir les unités',
            })
        }
        if (!(Number(l.prix_nuit) > 0)) {
            alertes.push({
                cle: `prix-zero-logement-${l.id}`, gravite: l.actif ? 'urgent' : 'attention',
                texte: 'Prix à 0 : logement « {nom} ».', params: { nom: nomLogement(l) },
                cible: { table: 'logements', id: l.id }, action: 'Saisir le prix',
            })
        }
    }
    for (const o of cat.options) {
        if (!(Number(o.prix) > 0)) {
            alertes.push({
                cle: `prix-zero-option-${o.id}`, gravite: o.actif ? 'urgent' : 'attention',
                texte: 'Prix à 0 : option « {nom} ».', params: { nom: o.libelle },
                cible: { table: 'options', id: o.id }, action: 'Saisir le prix',
            })
        }
    }

    alertes.push(...alertesTextesProvisoires(cat))

    return [...alertes.filter(a => a.gravite === 'urgent'), ...alertes.filter(a => a.gravite === 'attention')]
}

/**
 * Textes provisoires oubliés (« [à mesurer] ») dans les champs que le client
 * voit : tout champ de texte ou de liste qui n'est pas interne et contient
 * « [ ». Les horaires écrits d'un circuit à départs ne sont pas montrés au
 * client (il voit les départs) : ils ne comptent pas.
 */
function alertesTextesProvisoires(cat: CatalogueInterne): AlerteOffre[] {
    const nomCircuit = (id: string) => cat.navettes.find(n => n.id === id)?.circuit ?? ''
    const lignes: { table: TableOffre; ligne: { id: string }; nom: string }[] = [
        { table: 'evenements', ligne: cat.evenement, nom: cat.evenement.titre },
        ...cat.logements.map(l => ({ table: 'logements' as const, ligne: l, nom: nomLogement(l) })),
        ...cat.forfaits.map(f => ({ table: 'forfaits' as const, ligne: f, nom: f.libelle })),
        ...cat.options.map(o => ({ table: 'options' as const, ligne: o, nom: o.libelle })),
        ...cat.navettes.map(n => ({ table: 'navettes' as const, ligne: n, nom: n.circuit })),
        ...(cat.vehicules ?? []).map(v => ({ table: 'vehicules' as const, ligne: v, nom: v.nom })),
        ...(cat.departs ?? []).map(d => ({ table: 'departs' as const, ligne: d, nom: `${nomCircuit(d.navette_id)} · ${d.heure}` })),
    ]
    const alertes: AlerteOffre[] = []
    for (const { table, ligne, nom } of lignes) {
        const aDeparts = table === 'navettes' && departsCircuit(cat.departs, ligne.id).length > 0
        const valeurs = CHAMPS_OFFRE[table]
            .filter(c => !c.interne && c.saisie !== 'photos' && ['texte', 'texte_long', 'liste'].includes(c.type) && !(aDeparts && c.cle === 'horaires'))
            .flatMap(c => {
                const v = (ligne as Record<string, unknown>)[c.cle]
                return Array.isArray(v) ? v.map(String) : typeof v === 'string' ? [v] : []
            })
            .filter(v => v.includes('['))
        // Texte court : en entier (« Trajet [à mesurer] ») ; texte long : seulement le passage entre crochets.
        const extraits = [...new Set(valeurs.map(v => (v.length <= 60 ? v.trim() : (v.match(/\[[^\]\n]{0,60}\]?/g) ?? []).join(' … '))))]
        if (!extraits.length) continue
        alertes.push({
            cle: `texte-provisoire-${table}-${ligne.id}`, gravite: 'attention',
            texte: 'Texte provisoire visible du client : {textes} sur « {nom} ».', params: { textes: extraits.map(x => `« ${x} »`).join(', '), nom },
            cible: { table, id: ligne.id }, action: 'Corriger le texte',
        })
    }
    return alertes
}

/**
 * Points à corriger sur les départs d'un circuit : bus affecté qui ne roule
 * pas (urgent s'il ne reste aucune place ce jour-là), départ sans places,
 * complet, presque plein. `{sens}` vaut « Aller » ou « Retour » (à passer à t()).
 */
function alertesDeparts(
    c: GrilleRemplissage['circuits'][number],
    departs: DepartCalcul[],
    vehicules: SejourVehicule[],
    plage: (du: string, au: string) => { du: string; au: string },
): AlerteOffre[] {
    const alertes: AlerteOffre[] = []
    for (const d of c.departs) {
        const dep = departs.find(x => x.id === d.id)
        if (!dep) continue
        const cases = d.cases.filter((x): x is CaseRemplissage => !!x)
        const absent = (x: CaseRemplissage) => !!dep.vehicule_id && !busDuDepart(dep, x.jour, vehicules)
        const params = { nom: c.nom, heure: d.heure, sens: LIBELLES_SENS[d.sens], bus: d.bus, places: Number(dep.places) || 0 }
        const surDepart = { table: 'departs' as const, id: d.id }
        const surCircuit = { table: 'navettes' as const, id: c.id }
        const groupes: [string, CaseRemplissage[], AlerteOffre['gravite'], string, string, AlerteOffre['cible'], string][] = [
            ['bus-absent', cases.filter(x => absent(x) && x.total === 0), 'urgent',
                '{sens} de {heure} sur « {nom} » : le bus « {bus} » ne roule pas le {du}, aucune place.',
                '{sens} de {heure} sur « {nom} » : le bus « {bus} » ne roule pas du {du} au {au}, aucune place.', surDepart, 'Modifier le départ'],
            ['bus-relais', cases.filter(x => absent(x) && x.total > 0), 'attention',
                '{sens} de {heure} sur « {nom} » : le bus « {bus} » ne roule pas le {du}, {places} places sans bus.',
                '{sens} de {heure} sur « {nom} » : le bus « {bus} » ne roule pas du {du} au {au}, {places} places sans bus.', surDepart, 'Modifier le départ'],
            ['vide', cases.filter(x => !absent(x) && x.total === 0), 'urgent',
                '{sens} de {heure} sur « {nom} » : aucune place le {du}, le client le verra complet.',
                '{sens} de {heure} sur « {nom} » : aucune place du {du} au {au}, le client le verra complet.', surDepart, 'Modifier le départ'],
            ['complet', cases.filter(x => x.total > 0 && x.etat === 'complet'), 'urgent',
                '{sens} de {heure} complet le {du} sur « {nom} ».',
                '{sens} de {heure} complet du {du} au {au} sur « {nom} ».', surCircuit, 'Voir les départs'],
            ['presque', cases.filter(x => x.etat === 'presque'), 'attention',
                '{sens} de {heure} presque plein le {du} sur « {nom} ».',
                '{sens} de {heure} presque plein du {du} au {au} sur « {nom} ».', surCircuit, 'Voir les départs'],
        ]
        for (const [etat, choisies, gravite, unJour, plusieurs, cible, action] of groupes) {
            for (const p of plagesConsecutives(choisies.map(x => x.jour))) {
                alertes.push({
                    cle: `depart-${etat}-${d.id}-${p.du}`, gravite,
                    texte: p.du === p.au ? unJour : plusieurs, params: { ...params, ...plage(p.du, p.au) },
                    cible, action,
                })
            }
        }
    }
    return alertes
}

// ─── Réservations : libellé d'une option ──────────────────────

/**
 * Option d'une réservation dans la liste de l'admin : « Navette · 2 jours ·
 * 4 pers. », « Navette · 4 trajets · 2 pers. » (tarif au trajet),
 * « Transfert aéroport ». Jamais « × quantité », qui mêle jours et personnes.
 */
export function libelleLigneOption(
    o: Pick<LigneOption, 'libelle' | 'type' | 'jours' | 'creneaux'>,
    personnes: number,
    opt: Pick<SejourOption, 'par_personne' | 'tarif_navette'> | undefined,
    t: Traduire,
): string {
    const morceaux = [o.libelle]
    if (o.type === 'navette_jour' && opt?.tarif_navette === 'trajet') morceaux.push(accord(t, o.creneaux?.length ?? 0, '1 trajet', '{n} trajets'))
    else if (o.jours?.length) morceaux.push(accord(t, o.jours.length, '1 jour', '{n} jours'))
    if (opt?.par_personne) morceaux.push(accord(t, personnes, '1 pers.', '{n} pers.'))
    return morceaux.join(' · ')
}

// ─── Départs : « journée type » ───────────────────────────────

/** « 06:30, 8h, 10h15 » → heures « HH:MM » triées sans doublon, et ce qui n'a pas pu être lu. */
export function lireHeures(saisie: string): { heures: string[]; illisibles: string[] } {
    const heures = new Set<string>()
    const illisibles: string[] = []
    for (const brut of saisie.split(/[\s,;]+/).map(x => x.trim()).filter(Boolean)) {
        const m = /^(\d{1,2})(?:[:hH.](\d{2})?)?$/.exec(brut)
        const h = m ? `${m[1].padStart(2, '0')}:${m[2] ?? '00'}` : ''
        if (estHeure(h)) heures.add(h)
        else illisibles.push(brut)
    }
    return { heures: [...heures].sort(), illisibles }
}

/**
 * Départs à créer d'un coup pour un circuit : une ligne par heure d'aller
 * et de retour. Un départ qui existe déjà (même sens, même heure) n'est pas
 * recréé. Bus et places facultatifs, communs à toute la journée.
 */
export function journeeType(
    navetteId: string,
    saisie: { allers: string; retours: string; vehicule_id: string; places: string },
    existants: Pick<DepartCalcul, 'navette_id' | 'sens' | 'heure'>[],
): { lignes: Record<string, unknown>[]; illisibles: string[]; deja: string[] } {
    const lignes: Record<string, unknown>[] = []
    const deja: string[] = []
    const illisibles: string[] = []
    for (const [sens, texte] of [['aller', saisie.allers], ['retour', saisie.retours]] as const) {
        const lu = lireHeures(texte)
        illisibles.push(...lu.illisibles)
        for (const heure of lu.heures) {
            if (existants.some(d => d.navette_id === navetteId && d.sens === sens && d.heure === heure)) {
                deja.push(`${heure} (${sens})`)
                continue
            }
            lignes.push({
                navette_id: navetteId, sens, heure, point_depart: '', jours: [], actif: true,
                vehicule_id: saisie.vehicule_id || '', places: saisie.places.trim(),
            })
        }
    }
    return { lignes, illisibles, deja }
}

// ─── Formulaire : photos, puces, bus ──────────────────────────

/** Contrôle avant envoi, mêmes règles que /api/upload/event. Renvoie un modèle de message pour t(), ou null. */
export function erreurPhoto(f: { type: string; size: number }): string | null {
    if (!TYPES_IMAGE_EVENEMENT.includes(f.type)) return 'Format refusé : JPG, PNG, WebP ou GIF seulement.'
    if (f.size > TAILLE_MAX_IMAGE_EVENEMENT_MO * 1024 * 1024) return 'Photo trop lourde : {mo} Mo au plus.'
    return null
}

/** Déplace un élément d'une liste (réordonner les photos). */
export function deplacer<T>(liste: T[], de: number, vers: number): T[] {
    if (de === vers || de < 0 || de >= liste.length || vers < 0 || vers >= liste.length) return liste
    const copie = [...liste]
    const [element] = copie.splice(de, 1)
    copie.splice(vers, 0, element)
    return copie
}

/**
 * Ajoute une ou plusieurs puces (séparées par virgule, point-virgule ou
 * retour à la ligne), sans doublon et sans plafond de nombre (Kevin, 03/12).
 */
export function ajouterPuces(liste: string[], saisie: string): string[] {
    const vues = new Set(liste.map(x => x.toLowerCase()))
    const ajout: string[] = []
    for (const brut of saisie.split(/[,;\n]/)) {
        const puce = brut.trim().slice(0, 100)
        if (!puce || vues.has(puce.toLowerCase())) continue
        vues.add(puce.toLowerCase())
        ajout.push(puce)
    }
    return [...liste, ...ajout]
}

/**
 * Suggestions en un clic sous le champ des équipements. Ce ne sont que des
 * propositions d'interface : rien n'est imposé ni enregistré tant que
 * l'agent ne clique pas, et toute autre puce reste possible.
 */
export const SUGGESTIONS_EQUIPEMENTS: Partial<Record<TableOffre, readonly string[]>> = {
    logements: ['Climatisation', 'Meublé', 'Wi-Fi', 'Eau chaude', 'Cuisine équipée', 'Réfrigérateur', 'Télévision', 'Lave-linge',
        'Parking', 'Groupe électrogène', 'Gardiennage', 'Balcon', 'Linge de maison fourni'],
    vehicules: ['Climatisation', 'Wi-Fi', 'Prises USB', 'Soute à bagages', 'Sièges inclinables', 'Accès PMR', 'Eau à bord'],
}

/**
 * Titre proposé pour la copie d'une occasion : l'année suivante s'il y a une
 * année dans le titre (« Vodun Days 2027 » → « Vodun Days 2028 »), sinon
 * « (copie) ». L'adresse de page, tirée de ce titre, diffère alors de l'originale.
 */
export function titreCopie(titre: string): string {
    const annees = [...titre.matchAll(/\b(19|20)\d{2}\b/g)]
    const derniere = annees[annees.length - 1]
    if (!derniere || derniere.index === undefined) return `${titre.trim()} (copie)`
    return titre.slice(0, derniere.index) + String(Number(derniere[0]) + 1) + titre.slice(derniere.index + 4)
}

/** Adresse de page tirée d'un titre : minuscules, sans accent, mots reliés par des tirets. */
export const versSlug = (titre: string) =>
    titre.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
        .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80).replace(/-+$/, '')

type BusSaisi = Pick<SejourVehicule, 'navette_id' | 'places' | 'jours' | 'actif'> & { id?: string }
type NavetteCalcul = Pick<SejourNavette, 'id' | 'capacite_places' | 'jours'>
type Periode = Pick<SejourEvenement, 'date_debut' | 'date_fin'>

/**
 * Places qu'un circuit vend un jour donné, comme le client les achète (même
 * règle que tableauDeBord) : circuit à départs, somme des places de ses
 * départs qui roulent ce jour-là (un bus qui fait trois départs compte trois
 * fois) ; sinon capaciteNavetteJour. Jamais capaciteNavetteJour pour un
 * circuit à départs : ses bus n'y comptent qu'à travers les départs.
 */
export function placesCircuitJour(
    nav: NavetteCalcul,
    jour: string,
    ev: Periode,
    vehicules: VehiculeCalcul[] | undefined,
    departs: DepartCalcul[] | undefined,
): { departs: number; places: number } {
    const deps = departsCircuit(departs, nav.id)
    if (!deps.length) return { departs: 0, places: capaciteNavetteJour(nav, jour, vehicules) }
    const duJour = deps.filter(d => joursDepart(d, nav, ev).includes(jour))
    return { departs: duJour.length, places: duJour.reduce((s, d) => s + capaciteDepartJour(d, jour, vehicules), 0) }
}

/** Places du circuit pour chaque jour où il roule (placesCircuitJour). */
export const placesCircuit = (nav: NavetteCalcul, ev: Periode, vehicules: VehiculeCalcul[] | undefined, departs: DepartCalcul[] | undefined) =>
    joursCircuit(nav, ev, departs).map(jour => ({ jour, ...placesCircuitJour(nav, jour, ev, vehicules, departs) }))

/**
 * Places du circuit par jour où il roule, avant et après l'enregistrement de
 * ce bus. Circuit à départs : un bus neuf ne change rien tant qu'il n'est
 * affecté à aucun départ.
 */
export function capaciteAvecBus(
    nav: NavetteCalcul,
    ev: Periode,
    vehicules: (Pick<SejourVehicule, 'navette_id' | 'places' | 'jours' | 'actif'> & { id: string })[],
    bus: BusSaisi,
    departs?: DepartCalcul[],
): { jour: string; avant: number; apres: number }[] {
    const apres = [...vehicules.filter(v => !bus.id || v.id !== bus.id), bus]
    return joursCircuit(nav, ev, departs).map(jour => ({
        jour,
        avant: placesCircuitJour(nav, jour, ev, vehicules, departs).places,
        apres: placesCircuitJour(nav, jour, ev, apres, departs).places,
    }))
}

/**
 * « Affecter ce bus à tous les départs » du circuit : ids des départs à
 * modifier. Un départ qui a déjà un bus garde le sien, sauf si `remplacer`.
 */
export function affectationBus(
    departs: Pick<DepartCalcul, 'id' | 'navette_id' | 'vehicule_id'>[] | undefined,
    navetteId: string,
    busId: string,
    remplacer: boolean,
): string[] {
    return (departs ?? [])
        .filter(d => d.navette_id === navetteId && d.vehicule_id !== busId && (remplacer || !d.vehicule_id))
        .map(d => d.id)
}
