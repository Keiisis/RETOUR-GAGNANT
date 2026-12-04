// ══════════════════════════════════════════════════════════════
//  TESTS — SÉJOURS : corrections après la critique n° 2 (03/12/2026).
//  Jour d'un circuit à départs lu sur ses départs (point 1), point
//  « 2 restants ou moins » (point 5), libellé des options dans la liste
//  des réservations (point 9), messages de saisie (point 10), alerte
//  « texte provisoire visible du client » (point 12).
//  Logique pure : aucun accès base, réseau ni e-mail. Montants, heures et
//  capacités : valeurs de test arbitraires, pas des tarifs.
// ══════════════════════════════════════════════════════════════
import { describe, it, expect } from 'vitest'
import { nettoyerChamps, verifierChamps, type CatalogueInterne } from '@/lib/sejours'
import { alertesOffre, libelleLigneOption } from '@/components/sejours/outils-admin'
import {
    jourDeparts, normaliser, peuRestants, selectionDepart, stockCalendrier, type DepartOffre, type NavetteOffre, type Offre,
} from '@/components/sejours/outils-sejours'

const t = (s: string, p?: Record<string, string | number>) => s.replace(/\{(\w+)\}/g, (_, k: string) => String(p?.[k] ?? ''))

const depart = (id: string, heure: string, restes: Record<string, number>): DepartOffre => ({
    id, sens: 'aller', heure, point_depart: '', vehicule_id: null, places_restantes_par_jour: restes,
    capacite_par_jour: Object.fromEntries(Object.keys(restes).map(j => [j, 18])),
})

// ─── Point 1 : jour d'un circuit à départs ────────────────────

describe('jour d’un circuit à départs, lu sur ses départs (point 1)', () => {
    // Le chiffre du circuit dit 18 partout : la page ne doit plus le lire.
    const nav: NavetteOffre = {
        id: 'n2', circuit: 'Cotonou → Ouidah', points_prise_en_charge: [], horaires: [],
        places_restantes_par_jour: { '2027-01-03': 18, '2027-01-04': 18, '2027-01-05': 18 },
        departs: [
            depart('d0630', '06:30', { '2027-01-03': 0, '2027-01-04': 0, '2027-01-05': 0 }),
            depart('d0800', '08:00', { '2027-01-03': 0, '2027-01-04': 1, '2027-01-05': 18 }),
            depart('d1700', '17:00', { '2027-01-03': 0, '2027-01-04': 0, '2027-01-05': 3 }),
        ],
    }

    it('aucun départ n’a de place : « Complet »', () => {
        expect(jourDeparts(nav, '2027-01-03', 2)).toEqual({ etat: 'complet', horaires: 0 })
    })

    it('un départ a de la place, mais moins que le groupe : « Pas assez »', () => {
        expect(jourDeparts(nav, '2027-01-04', 2)).toEqual({ etat: 'pas_assez', horaires: 0 })
        expect(jourDeparts(nav, '2027-01-04', 1)).toEqual({ etat: 'libre', horaires: 1 })
    })

    it('sinon : le nombre d’horaires où le groupe tient', () => {
        expect(jourDeparts(nav, '2027-01-05', 2)).toEqual({ etat: 'libre', horaires: 2 })
        expect(jourDeparts(nav, '2027-01-05', 4)).toEqual({ etat: 'libre', horaires: 1 })
        // Jour où aucun départ ne roule : complet.
        expect(jourDeparts(nav, '2027-01-09', 1)).toEqual({ etat: 'complet', horaires: 0 })
    })

    it('un jour devenu impossible est retiré de la sélection, même si le circuit dit 18', () => {
        const o: Offre = {
            evenement: {
                slug: 'x', titre: 'X', lieu: 'Ouidah', date_debut: '2027-01-02', date_fin: '2027-01-09', preresa_active: true, paiement_actif: false,
                description: '', devise: 'XOF', nuits_a_la_carte: true, conditions_annulation: '', telephone_permanence: '',
            },
            logements: [], forfaits: [], navettes: [nav],
            options: [{ id: 'o3', type: 'navette_jour', libelle: 'Navette', description: '', prix: 3000, par_personne: true, inclut_navette: false, restant: null }],
        }
        const s = { ...selectionDepart(o), mode: 'navette' as const, circuit: 'n2', jours: ['2027-01-03', '2027-01-05'] }
        const r = normaliser(s, o)
        expect(r.selection.jours).toEqual(['2027-01-05'])
        expect(r.retraits).toEqual([{ quoi: 'jour', libelle: '2027-01-03' }])
    })
})

// ─── Point 5 : point « 2 restants ou moins » ──────────────────

describe('point « 2 restants ou moins » (point 5)', () => {
    const offre = (): Offre => ({
        evenement: {
            slug: 'x', titre: 'X', lieu: 'Ouidah', date_debut: '2027-01-02', date_fin: '2027-01-09', preresa_active: true, paiement_actif: false,
            description: '', devise: 'XOF', nuits_a_la_carte: true, conditions_annulation: '', telephone_permanence: '',
        },
        logements: [
            { id: 'a1', site: 'S', type: 'T2', description: '', capacite_personnes: 4, prix_nuit: 25000, equipements: [], photos: [], temps_trajet: '', nombre_unites: 8, restant_par_nuit: {} },
            { id: 'a2', site: 'S', type: 'T3', description: '', capacite_personnes: 6, prix_nuit: 40000, equipements: [], photos: [], temps_trajet: '', nombre_unites: 2, restant_par_nuit: {} },
            { id: 'a3', site: 'S', type: 'Studio', description: '', capacite_personnes: 2, prix_nuit: 15000, journee_possible: true, prix_journee: 8000, equipements: [], photos: [], temps_trajet: '', nombre_unites: 1, restant_par_nuit: {} },
        ],
        forfaits: [], options: [], navettes: [],
    })

    it('stock : celui du logement choisi, sinon de tous les logements montrés', () => {
        expect(stockCalendrier(offre())).toBe(11)
        expect(stockCalendrier(offre(), false, 'a2')).toBe(2)
        // À la journée : seuls les logements qui s'y louent.
        expect(stockCalendrier(offre(), true)).toBe(1)
    })

    it('logement de 2 unités toutes libres : pas de point ; une vendue : point', () => {
        expect(peuRestants(2, 2)).toBe(false)
        expect(peuRestants(1, 2)).toBe(true)
    })

    it('studio d’une unité à la journée : jamais de point tant qu’il est libre', () => {
        expect(peuRestants(1, stockCalendrier(offre(), true))).toBe(false)
    })

    it('sans logement choisi : 2 restants ou moins sur un stock plus grand ; complet ou 3 et plus : pas de point', () => {
        expect(peuRestants(2, 11)).toBe(true)
        expect(peuRestants(3, 11)).toBe(false)
        expect(peuRestants(0, 11)).toBe(false)
    })
})

// ─── Point 9 : libellé d'une option dans la liste ─────────────

describe('option d’une réservation dans la liste de l’admin (point 9)', () => {
    const jours = ['2027-01-07', '2027-01-08']
    const creneaux = [
        { jour: '2027-01-07', depart_id: 'd0800' }, { jour: '2027-01-07', depart_id: 'd1700' },
        { jour: '2027-01-08', depart_id: 'd0800' }, { jour: '2027-01-08', depart_id: 'd1700' },
    ]

    it('navette au jour : « Navette · 2 jours · 2 pers. »', () => {
        expect(libelleLigneOption({ libelle: 'Navette', type: 'navette_jour', jours, creneaux }, 2, { par_personne: true, tarif_navette: 'jour' }, t))
            .toBe('Navette · 2 jours · 2 pers.')
    })

    it('navette au trajet : « Navette · 4 trajets · 1 pers. »', () => {
        expect(libelleLigneOption({ libelle: 'Navette', type: 'navette_jour', jours, creneaux }, 1, { par_personne: true, tarif_navette: 'trajet' }, t))
            .toBe('Navette · 4 trajets · 1 pers.')
    })

    it('option par réservation, sans jour : son libellé seul', () => {
        expect(libelleLigneOption({ libelle: 'Transfert aéroport', type: 'transfert_aeroport', jours: [] }, 3, { par_personne: false }, t)).toBe('Transfert aéroport')
    })
})

// ─── Point 10 : messages de saisie ────────────────────────────

describe('messages de saisie sans jargon (point 10)', () => {
    it('« Au moins 1 » suivi de ce que compte le champ', () => {
        const r = verifierChamps('logements', { site: 'S', type: 'T', capacite_personnes: 0, nombre_unites: -2, prix_nuit: 15000 }, false)
        expect(r.erreurs.map(e => [e.cle, e.court])).toEqual([['capacite_personnes', 'Au moins 1 personne.'], ['nombre_unites', 'Au moins 1 unité.']])
        expect(verifierChamps('vehicules', { places: 0 }, true).erreurs.map(e => e.court)).toEqual(['Au moins 1 place.'])
    })

    it('prix négatif ou à 0 : « Saisissez un prix supérieur à 0. », même règle côté serveur', () => {
        expect(verifierChamps('logements', { prix_nuit: -5 }, true).erreurs.map(e => e.court)).toEqual(['Saisissez un prix supérieur à 0.'])
        expect(verifierChamps('logements', { prix_nuit: 0 }, true).erreurs.map(e => e.court)).toEqual(['Saisissez un prix supérieur à 0.'])
        expect(nettoyerChamps('options', { prix: -1 }, true)).toEqual({ ok: false, erreur: 'Prix : saisissez un prix supérieur à 0.' })
        // Prix d'option à 0 : permis (une alerte le signale).
        expect(nettoyerChamps('options', { prix: 0 }, true)).toEqual({ ok: true, valeur: { prix: 0 } })
    })
})

// ─── Point 12 : texte provisoire visible du client ────────────

describe('alerte « texte provisoire visible du client » (point 12)', () => {
    const cat = (): CatalogueInterne => ({
        evenement: {
            id: 'ev', slug: 'x', titre: 'X', description: '', lieu: 'Ouidah', date_debut: '2027-01-06', date_fin: '2027-01-08', devise: 'XOF',
            publie: true, preresa_active: true, paiement_actif: false, nuits_a_la_carte: true, conditions_annulation: '', telephone_permanence: '',
        },
        logements: [{
            id: 'lg', evenement_id: 'ev', site: 'Pahou', type: 'Studio', description: '', capacite_personnes: 2, nombre_unites: 1,
            prix_nuit: 100, equipements: [], photos: ['x.jpg'], temps_trajet: 'Trajet [à mesurer]', cout_bloc: 0, cout_ameublement: 0, actif: true,
        }],
        forfaits: [],
        options: [],
        navettes: [
            { id: 'n1', evenement_id: 'ev', circuit: 'Résidences → Ouidah', transporteur: '[interne]', points_prise_en_charge: ['Devant chaque résidence'], horaires: ['[programme officiel à venir]'], jours: [], capacite_places: 30, cout_jour: 0, actif: true },
            { id: 'n2', evenement_id: 'ev', circuit: 'Cotonou → Ouidah', transporteur: '', points_prise_en_charge: ['[point de départ à fournir]'], horaires: ['[programme officiel à venir]'], jours: [], capacite_places: 30, cout_jour: 0, actif: true },
        ],
        vehicules: [{ id: 'v1', evenement_id: 'ev', navette_id: 'n1', nom: 'Bus 1', immatriculation: '[à venir]', places: 30, jours: [], actif: true }],
        departs: [{ id: 'd1', evenement_id: 'ev', navette_id: 'n2', sens: 'aller', heure: '06:30', point_depart: '', jours: [], vehicule_id: null, places: 18, actif: true }],
    })
    const provisoires = (k: CatalogueInterne) => alertesOffre(k, []).filter(a => a.cle.startsWith('texte-provisoire-'))
        .map(a => [a.gravite, t(a.texte, a.params), 'table' in a.cible ? `${a.cible.table}:${a.cible.id}` : ''])

    it('un champ vu du client contenant « [ » donne une alerte qui ouvre l’élément', () => {
        expect(provisoires(cat())).toEqual([
            ['attention', 'Texte provisoire visible du client : « Trajet [à mesurer] » sur « Pahou · Studio ».', 'logements:lg'],
            ['attention', 'Texte provisoire visible du client : « [programme officiel à venir] » sur « Résidences → Ouidah ».', 'navettes:n1'],
            // Circuit à départs : ses horaires écrits ne sont pas montrés au client, seul le point de départ compte.
            ['attention', 'Texte provisoire visible du client : « [point de départ à fournir] » sur « Cotonou → Ouidah ».', 'navettes:n2'],
        ])
    })

    it('champs internes (transporteur, immatriculation) ignorés ; texte corrigé : plus d’alerte', () => {
        const k = cat()
        k.logements[0].temps_trajet = '35 min'
        k.navettes[0].horaires = ['08:00 départ']
        k.navettes[1].points_prise_en_charge = ['Place de l’Étoile rouge']
        expect(provisoires(k)).toEqual([])
    })

    it('texte long : seul le passage entre crochets est cité', () => {
        const k = cat()
        k.evenement.description = `${'Une semaine de cérémonies et de rencontres. '.repeat(3)}Programme : [à confirmer avec les organisateurs].`
        expect(provisoires(k)[0]).toEqual(['attention', 'Texte provisoire visible du client : « [à confirmer avec les organisateurs] » sur « X ».', 'evenements:ev'])
    })
})
