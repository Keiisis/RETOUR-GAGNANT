import { NextResponse } from 'next/server'
import { guardPublic, TELEMETRY_LIMIT } from '@/lib/api-guard'
import { chargerOffreVente } from '@/lib/sejours-serveur'
import {
    capaciteDepartJour, capaciteNavetteJour, departsCircuit, disponibilites, joursCircuit, joursDepart, nombreNuits, periodeLocation,
} from '@/lib/sejours'

const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/

// GET /api/sejours/[slug] : offre publique d'un séjour événementiel.
// Colonnes de vente seulement (aucun coût interne, aucun transporteur) et
// disponibilités restantes ; aucune donnée personnelle. 404 tant que
// l'offre n'est pas marquée « visible sur le site ».
export async function GET(request: Request, { params }: { params: Promise<{ slug: string }> }) {
    const trop = guardPublic(request, 'sejours-offre', TELEMETRY_LIMIT)
    if (trop) return trop

    const { slug } = await params
    if (!SLUG.test(slug)) return NextResponse.json({ error: 'Offre introuvable.' }, { status: 404 })

    try {
        const offre = await chargerOffreVente(slug)
        if (!offre || !offre.evenement.publie) {
            return NextResponse.json({ error: 'Offre introuvable.' }, { status: 404 })
        }
        const ev = offre.evenement
        const cat = offre.catalogue
        const dispo = disponibilites(cat, offre.reservations)
        const location = periodeLocation(ev)

        return NextResponse.json({
            evenement: {
                slug: ev.slug,
                titre: ev.titre,
                description: ev.description,
                lieu: ev.lieu,
                date_debut: ev.date_debut,
                date_fin: ev.date_fin,
                devise: ev.devise,
                preresa_active: ev.preresa_active,
                paiement_actif: ev.paiement_actif,
                nuits_a_la_carte: ev.nuits_a_la_carte,
                conditions_annulation: ev.conditions_annulation,
                telephone_permanence: ev.telephone_permanence,
                // Période de location des appartements (dates de l'occasion si non saisie).
                location_debut: location.debut,
                location_fin: location.fin,
            },
            logements: cat.logements.map(l => ({
                id: l.id,
                site: l.site,
                type: l.type,
                description: l.description,
                capacite_personnes: l.capacite_personnes,
                prix_nuit: l.prix_nuit,
                prix_semaine: Number(l.prix_semaine) > 0 ? Number(l.prix_semaine) : null,
                prix_mois: Number(l.prix_mois) > 0 ? Number(l.prix_mois) : null,
                nuits_min: Number(l.nuits_min) > 1 ? Number(l.nuits_min) : null,
                journee_possible: !!l.journee_possible && Number(l.prix_journee) > 0,
                prix_journee: Number(l.prix_journee) > 0 ? Number(l.prix_journee) : null,
                heures_journee: l.heures_journee ?? '',
                equipements: l.equipements,
                photos: l.photos,
                temps_trajet: l.temps_trajet,
                chambres: l.chambres ?? null,
                salles_de_bain: l.salles_de_bain ?? null,
                surface_m2: l.surface_m2 ?? null,
                // Stock de chaque nuit : le calendrier ne marque « 2 restants ou moins » que s'il en manque.
                nombre_unites: l.nombre_unites,
                restant_par_nuit: dispo.logements[l.id],
            })),
            forfaits: cat.forfaits.map(f => ({
                id: f.id,
                libelle: f.libelle,
                date_arrivee: f.date_arrivee,
                date_depart: f.date_depart,
                nuits: nombreNuits(f.date_arrivee, f.date_depart),
            })),
            options: cat.options.map(o => ({
                id: o.id,
                type: o.type,
                libelle: o.libelle,
                description: o.description,
                prix: o.prix,
                par_personne: o.par_personne,
                inclut_navette: o.inclut_navette,
                tarif_navette: o.tarif_navette === 'trajet' ? 'trajet' : 'jour',
                restant: dispo.options[o.id],
            })),
            navettes: cat.navettes.map(n => {
                const departs = departsCircuit(cat.departs, n.id).map(d => ({
                    id: d.id,
                    sens: d.sens,
                    heure: d.heure,
                    point_depart: d.point_depart,
                    vehicule_id: d.vehicule_id,
                    places_restantes_par_jour: dispo.departs[d.id] ?? {},
                    capacite_par_jour: Object.fromEntries(joursDepart(d, n, ev).map(j => [j, capaciteDepartJour(d, j, cat.vehicules)])),
                }))
                return {
                    id: n.id,
                    circuit: n.circuit,
                    points_prise_en_charge: n.points_prise_en_charge,
                    horaires: n.horaires,
                    // Circuit à départs : places du départ le moins rempli, gardées pour les jours de service ;
                    // la page lit les places sur `departs` (jourDeparts), une seule source.
                    places_restantes_par_jour: dispo.navettes[n.id],
                    // Places totales du jour (somme des bus), pour afficher « 12 places sur 50 ».
                    // Circuit à départs : places du départ le plus grand ce jour-là ; le détail est dans `departs`.
                    capacite_par_jour: Object.fromEntries(joursCircuit(n, ev, cat.departs).map(j => [j, departs.length
                        ? Math.max(0, ...departs.map(d => d.capacite_par_jour[j] ?? 0))
                        : capaciteNavetteJour(n, j, cat.vehicules)])),
                    departs,
                    // Fiche des bus en service (jamais l'immatriculation) : photos, équipements, places.
                    bus: cat.vehicules.filter(v => v.navette_id === n.id && v.actif).map(v => ({
                        id: v.id,
                        nom: v.nom,
                        places: v.places,
                        photos: v.photos ?? [],
                        equipements: v.equipements ?? [],
                        description: v.description ?? '',
                    })),
                }
            }),
        }, { headers: { 'Cache-Control': 'no-store' } })
    } catch (e) {
        console.error('[sejours/offre]', e)
        return NextResponse.json({ error: 'Offre momentanément indisponible.' }, { status: 500 })
    }
}
