// ══════════════════════════════════════════════════════════════
//  TESTS — SÉJOURS : corrections après la critique du 03/12/2026.
//  Capacité d'un circuit à départs, affectation d'un bus à tous les
//  départs, saisie refusée sans places ni prix (logement, bus), bus plein
//  (19e passager refusé, « Complet », place libérée), copie d'une occasion,
//  calendrier et libellés de la page client.
//  Logique pure : aucun accès base, réseau ni e-mail. Montants, heures et
//  capacités : valeurs de test arbitraires, pas des tarifs.
// ══════════════════════════════════════════════════════════════
import { describe, it, expect } from 'vitest'
import {
    calculerDevis, disponibilites, nettoyerChamps, tableauDeBord, verifierCapacites, verifierChamps,
    type CatalogueInterne, type DemandeSejour, type SejourDepart, type SejourReservation,
} from '@/lib/sejours'
import {
    affectationBus, alertesOffre, capaciteAvecBus, grilleRemplissage, placesCircuit, placesCircuitJour, titreCopie, versSlug,
} from '@/components/sejours/outils-admin'
import {
    accord, departsOuverts, etatJourNavette, libelleJours, moisDe, nuitsCalendrier, resumeDeparts, type FormatsJours, type NavetteOffre, type Offre,
} from '@/components/sejours/outils-sejours'

const EV = {
    id: 'ev', slug: 'vodun-days-2027', titre: 'Vodun Days 2027', description: '', lieu: '',
    date_debut: '2027-01-06', date_fin: '2027-01-08', devise: 'XOF',
    publie: true, preresa_active: true, paiement_actif: false, nuits_a_la_carte: true,
    conditions_annulation: '', telephone_permanence: '',
}

const depart = (p: Partial<SejourDepart> & Pick<SejourDepart, 'id' | 'sens' | 'heure'>): SejourDepart => ({
    evenement_id: 'ev', navette_id: 'nav1', point_depart: '', jours: [], vehicule_id: null, places: null, actif: true, ...p,
})

/** nav1 : 5 départs (3 allers du Minibus de 18 places, 1 retour du même bus, 1 retour sans bus de 12 places) ; nav2 : sans départ, un bus de 18. */
const cat = (): CatalogueInterne => ({
    evenement: { ...EV },
    logements: [{
        id: 'lg', evenement_id: 'ev', site: 'S', type: 'T2', description: '', capacite_personnes: 4, nombre_unites: 3,
        prix_nuit: 100, equipements: [], photos: ['x.jpg'], temps_trajet: '', cout_bloc: 0, cout_ameublement: 0, actif: true,
    }],
    forfaits: [],
    options: [{ id: 'oJour', evenement_id: 'ev', type: 'navette_jour', libelle: 'Navette', description: '', prix: 10, par_personne: true, capacite: null, inclut_navette: false, actif: true }],
    navettes: [
        { id: 'nav1', evenement_id: 'ev', circuit: 'Cotonou → Ouidah', transporteur: '', points_prise_en_charge: [], horaires: [], jours: [], capacite_places: 30, cout_jour: 0, actif: true },
        { id: 'nav2', evenement_id: 'ev', circuit: 'Résidences → Ouidah', transporteur: '', points_prise_en_charge: [], horaires: [], jours: [], capacite_places: 30, cout_jour: 0, actif: true },
    ],
    vehicules: [
        { id: 'mini1', evenement_id: 'ev', navette_id: 'nav1', nom: 'Minibus 1', immatriculation: '', places: 18, jours: [], actif: true },
        { id: 'bus2', evenement_id: 'ev', navette_id: 'nav1', nom: 'Bus 2', immatriculation: '', places: 45, jours: [], actif: true },
        { id: 'bus3', evenement_id: 'ev', navette_id: 'nav2', nom: 'Bus 3', immatriculation: '', places: 18, jours: [], actif: true },
    ],
    departs: [
        depart({ id: 'a0630', sens: 'aller', heure: '06:30', vehicule_id: 'mini1' }),
        depart({ id: 'a0800', sens: 'aller', heure: '08:00', vehicule_id: 'mini1' }),
        depart({ id: 'a1000', sens: 'aller', heure: '10:00', vehicule_id: 'mini1', jours: ['2027-01-07'] }),
        depart({ id: 'r1700', sens: 'retour', heure: '17:00', vehicule_id: 'mini1' }),
        depart({ id: 'r2000', sens: 'retour', heure: '20:00', places: 12 }),
    ],
})

let seq = 0
const resa = (p: Partial<SejourReservation>): SejourReservation => ({
    id: `r${++seq}`, evenement_id: 'ev', code_qr: `C${seq}`, statut: 'payee',
    nom: `Nom${seq}`, prenom: '', email: '', telephone: '', pays: '', personnes: 1,
    logement_id: null, unites: 0, forfait_id: null, date_arrivee: null, date_depart: null,
    nuits: 0, prix_nuit: 0, montant_logement: 0, options: [], montant_total: 0, devise: 'XOF',
    order_id: null, unite_attribuee: '', notes: '', message_client: '', created_at: '', updated_at: '',
    ...p,
})
const passager = (personnes: number, navette_id: string, jour: string, depart_id?: string, p: Partial<SejourReservation> = {}) => resa({
    personnes,
    options: [{ option_id: 'oJour', type: 'navette_jour', libelle: '', prix_unitaire: 10, quantite: personnes, jours: [jour], navette_id, total: 0, ...(depart_id ? { creneaux: [{ jour, depart_id }] } : {}) }],
    ...p,
})
const demande = (personnes: number, navette_id: string, jour: string, depart_id?: string): DemandeSejour => ({
    personnes, options: [{ option_id: 'oJour', navette_id, jours: [jour], ...(depart_id ? { creneaux: [{ jour, depart_id }] } : {}) }],
})
const devis = (d: DemandeSejour) => {
    const r = calculerDevis(d, cat())
    if (!r.ok) throw new Error(r.erreur)
    return r.valeur
}
const erreur = (r: { ok: boolean; erreur?: string }) => (r.ok ? '' : r.erreur)

// ─── Point 1 : capacité d'un circuit à départs ────────────────

describe('capacité d’un circuit à départs (point 1)', () => {
    it('somme des places de ses départs du jour, jamais les bus additionnés', () => {
        const k = cat()
        const nav1 = k.navettes[0]
        // Le 6 : 06:30, 08:00, 17:00 (Minibus 1, 18 chacun) + 20:00 (12) = 66 ; le 7, avec le 10:00 : 84.
        expect(placesCircuit(nav1, k.evenement, k.vehicules, k.departs)).toEqual([
            { jour: '2027-01-06', departs: 4, places: 66 },
            { jour: '2027-01-07', departs: 5, places: 84 },
            { jour: '2027-01-08', departs: 4, places: 66 },
        ])
        // Même chiffre que le tableau de bord (une seule règle).
        const tb = tableauDeBord(k, []).navettes.find(n => n.navette_id === 'nav1')!
        expect(tb.jours.map(j => j.capacite)).toEqual([66, 84, 66])
        // Circuit sans départ : les bus du circuit (18), comme avant.
        expect(placesCircuitJour(k.navettes[1], '2027-01-06', k.evenement, k.vehicules, k.departs)).toEqual({ departs: 0, places: 18 })
    })

    it('départs sans bus ni places : 0 place, et une alerte « le client le verra complet »', () => {
        const k = cat()
        k.departs = [depart({ id: 'x0630', sens: 'aller', heure: '06:30' }), depart({ id: 'x1700', sens: 'retour', heure: '17:00' })]
        expect(placesCircuit(k.navettes[0], k.evenement, k.vehicules, k.departs).map(j => j.places)).toEqual([0, 0, 0])
        const a = alertesOffre(k, []).filter(x => x.cle.startsWith('depart-vide-'))
        expect(a.map(x => [x.gravite, x.params.heure, x.params.du, x.params.au])).toEqual([['urgent', '06:30', '2027-01-06', '2027-01-08'], ['urgent', '17:00', '2027-01-06', '2027-01-08']])
        expect(a[0].texte).toMatch(/aucune place .*le client le verra complet/)
    })

    it('formulaire d’un bus : un bus neuf ne compte pas tant qu’il n’est affecté à aucun départ', () => {
        const k = cat()
        const nav1 = k.navettes[0]
        const neuf = capaciteAvecBus(nav1, k.evenement, k.vehicules!, { navette_id: 'nav1', places: 50, jours: [], actif: true }, k.departs)
        expect(neuf.map(j => [j.avant, j.apres])).toEqual([[66, 66], [84, 84], [66, 66]])
        // Minibus 1 passé à 20 places : ses 3 ou 4 départs du jour prennent 2 places chacun.
        const plus = capaciteAvecBus(nav1, k.evenement, k.vehicules!, { id: 'mini1', navette_id: 'nav1', places: 20, jours: [], actif: true }, k.departs)
        expect(plus.map(j => j.apres)).toEqual([72, 92, 72])
    })

    it('affecter un bus à tous les départs : ceux sans bus seulement, sauf « remplacer »', () => {
        const k = cat()
        expect(affectationBus(k.departs, 'nav1', 'bus2', false)).toEqual(['r2000'])
        expect(affectationBus(k.departs, 'nav1', 'bus2', true)).toEqual(['a0630', 'a0800', 'a1000', 'r1700', 'r2000'])
        // Un départ qui a déjà ce bus n'est pas renvoyé ; un autre circuit n'est jamais touché.
        expect(affectationBus(k.departs, 'nav1', 'mini1', true)).toEqual(['r2000'])
        expect(affectationBus(k.departs, 'nav2', 'bus3', true)).toEqual([])
    })

    it('grille : allers et retours du jour à part', () => {
        const k = cat()
        const g = grilleRemplissage(k, [passager(10, 'nav1', '2027-01-07', 'a0800'), passager(4, 'nav1', '2027-01-07', 'r2000')])
        const n1 = g.circuits.find(x => x.id === 'nav1')!
        expect(n1.parSens[1].aller).toMatchObject({ vendues: 10, total: 54 })
        expect(n1.parSens[1].retour).toMatchObject({ vendues: 4, total: 30 })
        expect(g.circuits.find(x => x.id === 'nav2')!.parSens[0]).toEqual({ aller: null, retour: null })
    })
})

// ─── Points 6 et 7 : saisie contrôlée champ par champ ─────────

describe('saisie d’un logement et d’un bus (points 6 et 7)', () => {
    it('logement avec seulement le site et le type : personnes, unités et prix refusés, une erreur par champ', () => {
        const r = verifierChamps('logements', { site: 'Cotonou', type: 'Studio', capacite_personnes: '', nombre_unites: '', prix_nuit: '' }, false)
        expect(r.erreurs.map(e => [e.cle, e.court])).toEqual([
            ['capacite_personnes', 'À remplir.'], ['nombre_unites', 'À remplir.'], ['prix_nuit', 'À remplir.'],
        ])
        // L'API renvoie la première, avec le libellé.
        expect(erreur(nettoyerChamps('logements', { site: 'Cotonou', type: 'Studio' }, false))).toBe('Champ requis : Personnes par unité.')
    })

    it('0 n’est pas une valeur : supérieur à 0 exigé, à la création comme en modification', () => {
        const r = verifierChamps('logements', { site: 'S', type: 'T', capacite_personnes: 0, nombre_unites: '0', prix_nuit: 0 }, false)
        expect(r.erreurs.map(e => e.cle)).toEqual(['capacite_personnes', 'nombre_unites', 'prix_nuit'])
        // Critique 2 (point 10) : messages dans les mots du champ, sans jargon.
        expect(r.erreurs[2]).toMatchObject({ message: 'Prix par nuit et par unité : saisissez un prix supérieur à 0.', court: 'Saisissez un prix supérieur à 0.' })
        expect(erreur(nettoyerChamps('logements', { nombre_unites: 0 }, true))).toBe('Nombre d’unités louées : au moins 1 unité.')
        expect(nettoyerChamps('logements', { site: 'S', type: 'T', capacite_personnes: '2', nombre_unites: '1', prix_nuit: '15000' }, false))
            .toMatchObject({ ok: true, valeur: { capacite_personnes: 2, nombre_unites: 1, prix_nuit: 15000 } })
    })

    it('bus sans places ou à 0 place refusé (navigateur et serveur, même règle)', () => {
        const circuit = '44444444-4444-4444-8444-444444444444'
        expect(verifierChamps('vehicules', { navette_id: circuit, nom: 'Bus 2', places: '' }, false).erreurs.map(e => [e.cle, e.court])).toEqual([['places', 'À remplir.']])
        expect(erreur(nettoyerChamps('vehicules', { navette_id: circuit, nom: 'Bus 2', places: 0 }, false))).toBe('Places assises : au moins 1 place.')
        expect(erreur(nettoyerChamps('vehicules', { places: '0' }, true))).toMatch(/au moins 1 place/)
        expect(nettoyerChamps('vehicules', { navette_id: circuit, nom: 'Bus 2', places: '45' }, false)).toMatchObject({ ok: true, valeur: { places: 45 } })
    })

    it('incohérence entre deux champs : l’erreur va sous le second', () => {
        const r = verifierChamps('logements', { journee_possible: true, prix_journee: '' }, true)
        expect(r.erreurs).toEqual([{ cle: 'prix_journee', message: 'Prix d’une journée à saisir : la location à la journée est cochée.', court: 'À remplir : la location à la journée est cochée.' }])
        expect(verifierChamps('forfaits', { date_arrivee: '2027-01-04', date_depart: '2027-01-03' }, true).erreurs.map(e => e.cle)).toEqual(['date_depart'])
    })

    it('alerte « 0 unité » dans les points à vérifier', () => {
        const k = cat()
        k.logements[0].nombre_unites = 0
        const a = alertesOffre(k, []).find(x => x.cle === 'zero-unite-lg')
        expect(a).toMatchObject({ gravite: 'urgent', cible: { table: 'logements', id: 'lg' } })
        expect(a?.texte.replace('{nom}', String(a.params.nom))).toBe('Logement « S · T2 » : 0 unité, le client le verra complet.')
    })
})

// ─── Exigence de Kevin : un bus plein est « Complet » ─────────

describe('bus plein : 18 places, 18 vendues (exigence de Kevin, 03/12)', () => {
    it('par départ : le 19e passager est refusé par le serveur, le client voit « Complet »', () => {
        const pleines = [passager(10, 'nav1', '2027-01-06', 'a0630'), passager(8, 'nav1', '2027-01-06', 'a0630')]
        const k = cat()
        expect(erreur(verifierCapacites(devis(demande(1, 'nav1', '2027-01-06', 'a0630')), pleines, k))).toBe('Départ de 06:30 (aller) complet le 2027-01-06.')
        // Ce sont les 18 places du Minibus 1 qui fixent la limite : 17 vendues, il en reste 1.
        expect(verifierCapacites(devis(demande(1, 'nav1', '2027-01-06', 'a0630')), [passager(17, 'nav1', '2027-01-06', 'a0630')], k).ok).toBe(true)
        const dispo = disponibilites(k, pleines)
        expect(dispo.departs.a0630['2027-01-06']).toBe(0)
        expect(etatJourNavette(dispo.departs.a0630['2027-01-06'], 18)).toBe('complet')
        // Les autres départs du jour restent ouverts.
        expect(dispo.departs.a0800['2027-01-06']).toBe(18)
    })

    it('par jour (circuit sans départ) : le 19e passager est refusé, le jour est « Complet »', () => {
        const pleines = [passager(18, 'nav2', '2027-01-07')]
        const k = cat()
        expect(erreur(verifierCapacites(devis(demande(1, 'nav2', '2027-01-07')), pleines, k))).toBe('Navette « Résidences → Ouidah » complète le 2027-01-07.')
        const reste = disponibilites(k, pleines).navettes.nav2['2027-01-07']
        expect(reste).toBe(0)
        expect(etatJourNavette(reste, 18)).toBe('complet')
    })

    it('une annulation ou un délai de paiement dépassé libère la place', () => {
        const k = cat()
        const annulee = passager(8, 'nav1', '2027-01-06', 'a0630', { statut: 'annulee' })
        const expiree = passager(8, 'nav2', '2027-01-07', undefined, { statut: 'attente_paiement', expire_le: '2020-01-01T00:00:00Z' })
        expect(verifierCapacites(devis(demande(1, 'nav1', '2027-01-06', 'a0630')), [passager(10, 'nav1', '2027-01-06', 'a0630'), annulee], k).ok).toBe(true)
        expect(verifierCapacites(devis(demande(1, 'nav2', '2027-01-07')), [passager(10, 'nav2', '2027-01-07'), expiree], k).ok).toBe(true)
        expect(disponibilites(k, [passager(10, 'nav1', '2027-01-06', 'a0630'), annulee]).departs.a0630['2027-01-06']).toBe(8)
    })
})

// ─── Point 17 : copie d'une occasion ──────────────────────────

describe('copie d’une occasion (point 17)', () => {
    it('titre de l’année suivante, sinon « (copie) » : l’adresse proposée diffère toujours de l’originale', () => {
        expect(titreCopie('Vodun Days 2027')).toBe('Vodun Days 2028')
        expect(titreCopie('Festival 2026 : édition 2027')).toBe('Festival 2026 : édition 2028')
        expect(titreCopie('Retour aux sources')).toBe('Retour aux sources (copie)')
        expect(versSlug(titreCopie(EV.titre))).not.toBe(EV.slug)
        expect(versSlug(titreCopie('Retour aux sources'))).toBe('retour-aux-sources-copie')
    })
})

// ─── Page client : calendrier, libellés, horaires ─────────────

const formats: FormatsJours = {
    locale: 'fr-FR',
    court: iso => new Date(`${iso}T12:00:00Z`).toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }),
    jourCourt: iso => new Date(`${iso}T12:00:00Z`).toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', timeZone: 'UTC' }),
    jourMoisCourt: iso => new Date(`${iso}T12:00:00Z`).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', timeZone: 'UTC' }),
    numero: iso => String(Number(iso.slice(8))),
}
const t = (s: string, p?: Record<string, string | number>) => s.replace(/\{(\w+)\}/g, (_, k: string) => String(p?.[k] ?? ''))

describe('page client (points 2, 4, 10, 11, 15)', () => {
    const offre = (): Offre => ({
        evenement: {
            slug: 'x', titre: 'X', lieu: 'Ouidah', date_debut: '2027-01-02', date_fin: '2027-01-09', preresa_active: true, paiement_actif: false,
            description: '', devise: 'XOF', nuits_a_la_carte: true, conditions_annulation: '', telephone_permanence: '',
            location_debut: '2026-12-26', location_fin: '2027-01-16',
        },
        logements: [
            { id: 'a1', site: 'S', type: 'T2', description: '', capacite_personnes: 4, prix_nuit: 25000, equipements: [], photos: [], temps_trajet: '', restant_par_nuit: { '2027-01-05': 8 } },
            { id: 'a3', site: 'S', type: 'Studio', description: '', capacite_personnes: 2, prix_nuit: 15000, journee_possible: true, prix_journee: 8000, equipements: [], photos: [], temps_trajet: '', restant_par_nuit: { '2027-01-05': 1 } },
        ],
        forfaits: [],
        options: [],
        navettes: [],
    })

    it('calendrier : sans logement le prix le plus bas et le total ; avec un logement, seulement le sien', () => {
        expect(nuitsCalendrier(offre())['2027-01-05']).toEqual({ restant: 9, prixMin: 15000 })
        expect(nuitsCalendrier(offre(), false, 'a1')['2027-01-05']).toEqual({ restant: 8, prixMin: 25000 })
        expect(nuitsCalendrier(offre(), true, 'a3')['2027-01-05']).toEqual({ restant: 1, prixMin: 8000 })
        // Logement qui ne se loue pas à la journée : le calendrier « journée » garde les logements qui s'y louent.
        expect(nuitsCalendrier(offre(), true, 'a1')['2027-01-05']).toEqual({ restant: 1, prixMin: 8000 })
    })

    it('calendrier : seules les semaines qui recoupent la période de location sont dessinées', () => {
        const m = moisDe('2026-12-26', '2027-01-16')
        expect(m.map(x => x.cle)).toEqual(['2026-12', '2027-01'])
        expect(m[0].semaines).toHaveLength(2)
        expect(m[0].semaines[0][5]).toBe('2026-12-26')
        expect(m[1].semaines).toHaveLength(3)
        expect(m[1].semaines[2][6]).toBe('2027-01-17')
    })

    it('singulier et pluriel ; jours choisis en une ligne', () => {
        expect(accord(t, 1, '1 nuit', '{n} nuits')).toBe('1 nuit')
        expect(accord(t, 7, '1 nuit', '{n} nuits')).toBe('7 nuits')
        expect(accord(t, 1, '1 journée choisie : {dates}.', '{n} journées choisies : {dates}.', { dates: 'mardi' })).toBe('1 journée choisie : mardi.')
        expect(libelleJours(['2027-01-07'], formats, t)).toBe('jeu. 7 janv.')
        expect(libelleJours(['2027-01-08', '2027-01-07'], formats, t)).toBe('jeu. 7 et ven. 8 janv.')
        expect(libelleJours(['2027-01-04', '2027-01-06', '2027-01-08'], formats, t)).toBe('3 jours, du 4 au 8 janv.')
        expect(libelleJours(['2026-12-31', '2027-01-01'], formats, t)).toBe('jeu. 31 déc. et ven. 1 janv.')
    })

    it('horaires d’un circuit calculés à partir des départs ; aucun départ ouvert repéré', () => {
        const d = (id: string, heure: string, jours: string[], capacite = 18) => ({
            id, sens: 'aller' as const, heure, point_depart: '', vehicule_id: null,
            places_restantes_par_jour: Object.fromEntries(jours.map(j => [j, capacite])), capacite_par_jour: Object.fromEntries(jours.map(j => [j, capacite])),
        })
        const nav: NavetteOffre = {
            id: 'n2', circuit: 'C', points_prise_en_charge: [], horaires: ['[programme officiel à venir]'], places_restantes_par_jour: {},
            departs: [d('d1', '06:30', ['2027-01-07', '2027-01-08']), d('d2', '20:00', ['2027-01-07', '2027-01-08']), d('d3', '10:00', ['2027-01-08'])],
        }
        expect(resumeDeparts(nav)).toEqual({ min: 2, max: 3, premiere: '06:30', derniere: '20:00' })
        expect(resumeDeparts({ departs: [] })).toBeNull()
        expect(departsOuverts(nav)).toBe(true)
        expect(departsOuverts({ departs: [d('z', '06:30', ['2027-01-07'], 0)] })).toBe(false)
    })
})
