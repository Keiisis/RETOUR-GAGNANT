// ══════════════════════════════════════════════════════════════
//  SÉJOURS ÉVÉNEMENTIELS — lectures en base (SERVEUR uniquement)
//
//  Client service role : à n'importer que depuis des routes API.
//  Deux lectures distinctes :
//   • chargerOffreVente : éléments en vente, colonnes de vente seulement,
//     jamais les coûts internes (cout_bloc, cout_ameublement, cout_jour,
//     transporteur) ;
//   • chargerOffreInterne : tout, pour les panneaux Admin et Agent.
// ══════════════════════════════════════════════════════════════
import { supabaseServeur as db } from '@/lib/supabase-serveur'
import {
    STATUTS_ACTIFS,
    type CatalogueInterne, type ReservationCapacite, type SejourDepart, type SejourEvenement, type SejourForfait,
    type SejourLogement, type SejourNavette, type SejourOption, type SejourReservation, type SejourVehicule,
} from '@/lib/sejours'

export type LogementVente = Omit<SejourLogement, 'evenement_id' | 'cout_bloc' | 'cout_ameublement'>
export type NavetteVente = Omit<SejourNavette, 'evenement_id' | 'transporteur' | 'cout_jour'>
export type DepartVente = Omit<SejourDepart, 'evenement_id'>

const COLONNES_VENTE = {
    evenement: 'id, slug, titre, description, lieu, date_debut, date_fin, devise, publie, preresa_active, paiement_actif, nuits_a_la_carte, conditions_annulation, telephone_permanence, delai_paiement_minutes, location_debut, location_fin',
    logements: 'id, site, type, description, capacite_personnes, nombre_unites, prix_nuit, prix_semaine, prix_mois, nuits_min, journee_possible, prix_journee, heures_journee, equipements, photos, temps_trajet, chambres, salles_de_bain, surface_m2, actif',
    forfaits: 'id, libelle, date_arrivee, date_depart, actif',
    options: 'id, type, libelle, description, prix, par_personne, capacite, inclut_navette, tarif_navette, actif',
    navettes: 'id, circuit, points_prise_en_charge, horaires, jours, capacite_places, actif',
    // Fiche publique du bus : jamais l'immatriculation.
    vehicules: 'id, navette_id, nom, places, jours, actif, photos, equipements, description',
    departs: 'id, navette_id, sens, heure, point_depart, jours, vehicule_id, places, actif',
} as const

const COLONNES_CAPACITE = 'id, statut, personnes, logement_id, unites, date_arrivee, date_depart, options, expire_le, journees'

export interface OffreVente {
    evenement: SejourEvenement
    catalogue: {
        evenement: SejourEvenement
        logements: LogementVente[]
        forfaits: Omit<SejourForfait, 'evenement_id'>[]
        options: Omit<SejourOption, 'evenement_id'>[]
        navettes: NavetteVente[]
        vehicules: Pick<SejourVehicule, 'id' | 'navette_id' | 'nom' | 'places' | 'jours' | 'actif' | 'photos' | 'equipements' | 'description'>[]
        departs: DepartVente[]
    }
    reservations: ReservationCapacite[]
}

const lignes = <T>(r: { data: unknown; error: { message: string } | null }): T[] => {
    if (r.error) throw new Error(r.error.message)
    return (r.data ?? []) as T[]
}

/** Offre EN VENTE (éléments actifs) et réservations qui retiennent une place. */
export async function chargerOffreVente(slug: string): Promise<OffreVente | null> {
    const ev = await db.from('sejour_evenements').select(COLONNES_VENTE.evenement).eq('slug', slug).maybeSingle()
    if (ev.error) throw new Error(ev.error.message)
    if (!ev.data) return null
    const evenement = ev.data as unknown as SejourEvenement
    const id = evenement.id

    const [lg, fo, op, na, re, ve, de] = await Promise.all([
        db.from('sejour_logements').select(COLONNES_VENTE.logements).eq('evenement_id', id).eq('actif', true).order('created_at'),
        db.from('sejour_forfaits').select(COLONNES_VENTE.forfaits).eq('evenement_id', id).eq('actif', true).order('date_arrivee'),
        db.from('sejour_options').select(COLONNES_VENTE.options).eq('evenement_id', id).eq('actif', true).order('created_at'),
        db.from('sejour_navettes').select(COLONNES_VENTE.navettes).eq('evenement_id', id).eq('actif', true).order('created_at'),
        db.from('sejour_reservations').select(COLONNES_CAPACITE).eq('evenement_id', id).in('statut', [...STATUTS_ACTIFS]),
        db.from('sejour_vehicules').select(COLONNES_VENTE.vehicules).eq('evenement_id', id),
        // Tous les départs (actifs ou non) : une réservation peut citer un départ fermé depuis.
        db.from('sejour_departs').select(COLONNES_VENTE.departs).eq('evenement_id', id).order('heure'),
    ])

    return {
        evenement,
        catalogue: {
            evenement,
            logements: lignes(lg),
            forfaits: lignes(fo),
            options: lignes(op),
            navettes: lignes(na),
            vehicules: lignes(ve),
            departs: lignes(de),
        },
        reservations: lignes(re),
    }
}

/** Noms des membres de l'équipe (user_profiles), pour « déjà scanné par X ». Échec de lecture : aucun nom. */
export async function nomsEquipe(ids: string[]): Promise<Map<string, string>> {
    const uniques = [...new Set(ids.filter(Boolean))]
    if (!uniques.length) return new Map()
    const { data } = await db.from('user_profiles').select('id, full_name').in('id', uniques)
    return new Map(((data ?? []) as { id: string; full_name: string | null }[]).map(p => [String(p.id), p.full_name || '']))
}

/** Offre complète (coûts compris) et toutes les réservations d'un événement. */
export async function chargerOffreInterne(
    evenementId: string,
): Promise<{ catalogue: CatalogueInterne; reservations: SejourReservation[] } | null> {
    const ev = await db.from('sejour_evenements').select('*').eq('id', evenementId).maybeSingle()
    if (ev.error) throw new Error(ev.error.message)
    if (!ev.data) return null

    const [lg, fo, op, na, re, ve, de] = await Promise.all([
        db.from('sejour_logements').select('*').eq('evenement_id', evenementId).order('created_at'),
        db.from('sejour_forfaits').select('*').eq('evenement_id', evenementId).order('date_arrivee'),
        db.from('sejour_options').select('*').eq('evenement_id', evenementId).order('created_at'),
        db.from('sejour_navettes').select('*').eq('evenement_id', evenementId).order('created_at'),
        db.from('sejour_reservations').select('*').eq('evenement_id', evenementId).order('created_at', { ascending: false }),
        db.from('sejour_vehicules').select('*').eq('evenement_id', evenementId).order('created_at'),
        db.from('sejour_departs').select('*').eq('evenement_id', evenementId).order('heure'),
    ])

    return {
        catalogue: {
            evenement: ev.data as unknown as SejourEvenement,
            logements: lignes(lg),
            forfaits: lignes(fo),
            options: lignes(op),
            navettes: lignes(na),
            vehicules: lignes(ve),
            departs: lignes(de),
        },
        reservations: lignes(re),
    }
}
