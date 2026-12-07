// ══════════════════════════════════════════════════════════════
//  TESTS — SÉJOURS : départs de navette (rotations) et tarifs flexibles
//  des appartements (demande de Kevin du 03/12/2026).
//  Logique pure : aucun accès base, réseau ni e-mail. Montants, heures et
//  capacités : valeurs de test arbitraires, pas des tarifs.
// ══════════════════════════════════════════════════════════════
import { describe, it, expect, vi } from 'vitest'

// lib/sejours-paiement charge lib/supabase-serveur, qui crée son client à
// l'import : sans adresse, le fichier échouait seul et ne passait que si un
// autre fichier de test l'avait fixée avant lui (ordre des fichiers, 04/12).
// Valeurs factices : aucun appel n'est fait.
vi.hoisted(() => {
    process.env.NEXT_PUBLIC_SUPABASE_URL ??= 'https://exemple.supabase.co'
    process.env.SUPABASE_SERVICE_ROLE_KEY ??= 'cle-service-test'
})
import {
    calculerDevis, capaciteDepartJour, disponibilites, joursCircuit, listePassagers, monteLe, nettoyerChamps,
    passagersNavette, periodeLocation, planDuplication, prixLogement, prochainDepart, tableauDeBord, verifierCapacites,
    type CatalogueInterne, type Creneau, type DemandeSejour, type LigneOption, type SejourDepart, type SejourReservation,
} from '@/lib/sejours'
import { controlerMontee } from '@/lib/sejours-paiement'
import { alertesOffre, grilleRemplissage, journeeType, lireHeures } from '@/components/sejours/outils-admin'
import {
    cartesLogement, detailTarif, devisDe, ecrireSelection, fichierIcs, heuresDe, joursHoraires, lireSelection, memeHoraire, normaliser,
    nuitsCalendrier, nuitsMinimum, selectionDepart, type NavetteOffre, type Offre, type Selection,
} from '@/components/sejours/outils-sejours'

const EV = {
    id: 'ev', slug: 'test', titre: 'Test', description: '', lieu: '',
    date_debut: '2027-01-06', date_fin: '2027-01-09', devise: 'XOF',
    publie: true, preresa_active: true, paiement_actif: false, nuits_a_la_carte: true,
    conditions_annulation: '', telephone_permanence: '',
}

const depart = (p: Partial<SejourDepart> & Pick<SejourDepart, 'id' | 'sens' | 'heure'>): SejourDepart => ({
    evenement_id: 'ev', navette_id: 'nav1', point_depart: '', jours: [], vehicule_id: null, places: null, actif: true, ...p,
})

const cat = (): CatalogueInterne => ({
    evenement: { ...EV },
    logements: [{
        id: 'lg', evenement_id: 'ev', site: 'S', type: 'T2', description: '', capacite_personnes: 4, nombre_unites: 3,
        prix_nuit: 100, equipements: [], photos: [], temps_trajet: '', cout_bloc: 0, cout_ameublement: 0, actif: true,
    }],
    forfaits: [],
    options: [
        { id: 'oJour', evenement_id: 'ev', type: 'navette_jour', libelle: 'Navette jour', description: '', prix: 10, par_personne: true, capacite: null, inclut_navette: false, actif: true },
        { id: 'oTrajet', evenement_id: 'ev', type: 'navette_jour', libelle: 'Navette trajet', description: '', prix: 4, par_personne: true, capacite: null, inclut_navette: false, tarif_navette: 'trajet', actif: true },
        { id: 'oSejour', evenement_id: 'ev', type: 'navette_sejour', libelle: 'Pass séjour', description: '', prix: 50, par_personne: true, capacite: null, inclut_navette: false, actif: true },
    ],
    navettes: [
        { id: 'nav1', evenement_id: 'ev', circuit: 'Cotonou → Ouidah', transporteur: '', points_prise_en_charge: [], horaires: [], jours: [], capacite_places: 99, cout_jour: 0, actif: true },
        { id: 'nav2', evenement_id: 'ev', circuit: 'Sans départ', transporteur: '', points_prise_en_charge: [], horaires: [], jours: [], capacite_places: 5, cout_jour: 0, actif: true },
    ],
    vehicules: [
        { id: 'bus1', evenement_id: 'ev', navette_id: 'nav1', nom: 'Bus 1', immatriculation: '', places: 3, jours: [], actif: true },
        { id: 'bus2', evenement_id: 'ev', navette_id: 'nav1', nom: 'Bus 2', immatriculation: '', places: 20, jours: ['2027-01-08'], actif: true },
    ],
    departs: [
        depart({ id: 'a07', sens: 'aller', heure: '07:00', vehicule_id: 'bus1' }),
        depart({ id: 'a10', sens: 'aller', heure: '10:00', vehicule_id: 'bus2', places: 6 }),
        depart({ id: 'r17', sens: 'retour', heure: '17:00', vehicule_id: 'bus1' }),
        depart({ id: 'r20', sens: 'retour', heure: '20:00', places: 8, jours: ['2027-01-07', '2027-01-08'] }),
        depart({ id: 'ferme', sens: 'aller', heure: '05:00', places: 10, actif: false }),
        depart({ id: 'autre', sens: 'aller', heure: '06:00', places: 10, navette_id: 'nav2', actif: false }),
    ],
})

let seq = 0
const resa = (p: Partial<SejourReservation>): SejourReservation => ({
    id: `r${++seq}`, evenement_id: 'ev', code_qr: `C${seq}`, statut: 'pre_reservation',
    nom: `Nom${seq}`, prenom: '', email: '', telephone: '', pays: '', personnes: 1,
    logement_id: null, unites: 0, forfait_id: null, date_arrivee: null, date_depart: null,
    nuits: 0, prix_nuit: 0, montant_logement: 0, options: [], montant_total: 0, devise: 'XOF',
    order_id: null, unite_attribuee: '', notes: '', message_client: '', created_at: '', updated_at: '',
    ...p,
})

const ligne = (creneaux: Creneau[], navette_id = 'nav1'): LigneOption => ({
    option_id: 'oJour', type: 'navette_jour', libelle: '', prix_unitaire: 10, quantite: 1,
    jours: [...new Set(creneaux.map(c => c.jour))], navette_id, creneaux, total: 0,
})

const c = (jour: string, depart_id: string): Creneau => ({ jour, depart_id })
const navetteJour = (creneaux: Creneau[], option_id = 'oJour', personnes = 2): DemandeSejour => ({
    personnes, options: [{ option_id, navette_id: 'nav1', jours: [...new Set(creneaux.map(x => x.jour))], creneaux }],
})
const erreur = (r: { ok: boolean; erreur?: string }) => (r.ok ? '' : r.erreur)

// ─── Capacité d'un départ ─────────────────────────────────────

describe('capaciteDepartJour', () => {
    const k = cat()
    const dep = (id: string) => k.departs!.find(d => d.id === id)!

    it('bus affecté, en service, qui roule ce jour-là : ses places', () => {
        expect(capaciteDepartJour(dep('a07'), '2027-01-06', k.vehicules)).toBe(3)
        expect(capaciteDepartJour(dep('a10'), '2027-01-08', k.vehicules)).toBe(20)
    })

    it('bus qui ne roule pas ce jour-là : les places du départ, sinon 0', () => {
        expect(capaciteDepartJour(dep('a10'), '2027-01-07', k.vehicules)).toBe(6)
        expect(capaciteDepartJour({ vehicule_id: 'bus2', places: null }, '2027-01-07', k.vehicules)).toBe(0)
    })

    it('bus hors service : les places du départ ; sans bus : ses places, sinon 0', () => {
        const vs = k.vehicules!.map(v => ({ ...v, actif: false }))
        expect(capaciteDepartJour(dep('a07'), '2027-01-06', vs)).toBe(0)
        expect(capaciteDepartJour(dep('r20'), '2027-01-07', k.vehicules)).toBe(8)
        expect(capaciteDepartJour({ vehicule_id: null, places: null }, '2027-01-07', k.vehicules)).toBe(0)
    })

    it('un même bus fait plusieurs départs : chaque départ a ses propres places', () => {
        const existantes = [resa({ personnes: 3, options: [ligne([c('2027-01-06', 'a07')])] })]
        const d = disponibilites(k, existantes)
        expect(d.departs.a07['2027-01-06']).toBe(0)
        expect(d.departs.r17['2027-01-06']).toBe(3)
    })

    it('jours d’un circuit à départs : ceux où au moins un départ roule', () => {
        const k2 = cat()
        k2.departs = k2.departs!.map(d => ({ ...d, jours: d.navette_id === 'nav1' && d.actif ? ['2027-01-07'] : d.jours }))
        expect(joursCircuit(k2.navettes[0], k2.evenement, k2.departs)).toEqual(['2027-01-07'])
        expect(joursCircuit(k2.navettes[1], k2.evenement, k2.departs)).toEqual(['2027-01-06', '2027-01-07', '2027-01-08', '2027-01-09'])
    })
})

// ─── Réservation : créneaux ───────────────────────────────────

describe('calculerDevis, circuit à départs', () => {
    it('un trajet au moins par jour réservé ; aller et retour le même jour acceptés', () => {
        expect(erreur(calculerDevis({ personnes: 2, options: [{ option_id: 'oJour', navette_id: 'nav1', jours: ['2027-01-07'] }] }, cat())))
            .toBe('Choisissez un horaire de navette pour le 2027-01-07.')
        const r = calculerDevis(navetteJour([c('2027-01-07', 'r17'), c('2027-01-07', 'a07'), c('2027-01-08', 'a10')]), cat())
        if (!r.ok) throw new Error(r.erreur)
        expect(r.valeur.options[0].creneaux).toEqual([c('2027-01-07', 'a07'), c('2027-01-07', 'r17'), c('2027-01-08', 'a10')])
        expect(r.valeur.options[0].jours).toEqual(['2027-01-07', '2027-01-08'])
    })

    it('refuse deux allers le même jour, un départ d’un autre circuit, fermé, ou qui ne roule pas ce jour-là', () => {
        expect(erreur(calculerDevis(navetteJour([c('2027-01-07', 'a07'), c('2027-01-07', 'a10')]), cat()))).toBe('Un seul aller par jour : le 2027-01-07.')
        expect(erreur(calculerDevis(navetteJour([c('2027-01-07', 'r17'), c('2027-01-07', 'r20')]), cat()))).toBe('Un seul retour par jour : le 2027-01-07.')
        expect(erreur(calculerDevis(navetteJour([c('2027-01-07', 'autre')]), cat()))).toBe('Cet horaire appartient à un autre circuit.')
        expect(erreur(calculerDevis(navetteJour([c('2027-01-07', 'ferme')]), cat()))).toMatch(/05:00 n’est plus proposé/)
        expect(erreur(calculerDevis(navetteJour([c('2027-01-06', 'r20')]), cat()))).toBe('Le départ de 20:00 ne roule pas le 2027-01-06.')
        expect(erreur(calculerDevis(navetteJour([c('2027-01-07', 'inconnu')]), cat()))).toMatch(/inconnu/)
    })

    it('refuse un horaire pour un jour non réservé', () => {
        const d: DemandeSejour = { personnes: 1, options: [{ option_id: 'oJour', navette_id: 'nav1', jours: ['2027-01-07'], creneaux: [c('2027-01-07', 'a07'), c('2027-01-08', 'a07')] }] }
        expect(erreur(calculerDevis(d, cat()))).toBe('Horaire choisi pour un jour non réservé (2027-01-08).')
    })

    it('prix « jour » (défaut) : inchangé, aller et retour compris', () => {
        const r = calculerDevis(navetteJour([c('2027-01-07', 'a07'), c('2027-01-07', 'r17'), c('2027-01-08', 'a10')]), cat())
        expect(r.ok && r.valeur.options[0]).toMatchObject({ quantite: 4, total: 40 })
    })

    it('prix « trajet » : prix × personnes × nombre de trajets choisis', () => {
        const r = calculerDevis(navetteJour([c('2027-01-07', 'a07'), c('2027-01-07', 'r17'), c('2027-01-08', 'a10')], 'oTrajet'), cat())
        expect(r.ok && r.valeur.options[0]).toMatchObject({ quantite: 6, total: 24 })
    })

    it('tarif au trajet sur un circuit sans départ : refus clair', () => {
        const d: DemandeSejour = { personnes: 1, options: [{ option_id: 'oTrajet', navette_id: 'nav2', jours: ['2027-01-07'] }] }
        expect(erreur(calculerDevis(d, cat()))).toBe('Tarif au trajet : le circuit « Sans départ » n’a aucun horaire de départ.')
    })

    it('circuit SANS départ : comportement d’avant, aucun créneau', () => {
        const r = calculerDevis({ personnes: 2, options: [{ option_id: 'oJour', navette_id: 'nav2', jours: ['2027-01-07'] }] }, cat())
        expect(r.ok && r.valeur.options[0]).toMatchObject({ quantite: 2, total: 20, jours: ['2027-01-07'] })
        expect(r.ok && 'creneaux' in r.valeur.options[0]).toBe(false)
    })

    it('pass navette séjour : un horaire par jour du séjour', () => {
        const base = { personnes: 1, logement_id: 'lg', date_arrivee: '2027-01-07', date_depart: '2027-01-08' }
        expect(erreur(calculerDevis({ ...base, options: [{ option_id: 'oSejour', navette_id: 'nav1' }] }, cat())))
            .toBe('Choisissez un horaire de navette pour le 2027-01-07.')
        const r = calculerDevis({ ...base, options: [{ option_id: 'oSejour', navette_id: 'nav1', creneaux: [c('2027-01-07', 'a07'), c('2027-01-08', 'r20')] }] }, cat())
        expect(r.ok && r.valeur.options[0]).toMatchObject({ jours: ['2027-01-07', '2027-01-08'], quantite: 1, total: 50 })
    })
})

// ─── Capacité par départ ──────────────────────────────────────

describe('verifierCapacites par départ', () => {
    it('compte par départ, avec un message clair', () => {
        const k = cat()
        const existantes = [resa({ personnes: 2, options: [ligne([c('2027-01-08', 'a07')])] })]
        const demande = calculerDevis(navetteJour([c('2027-01-08', 'a07')]), k)
        if (!demande.ok) throw new Error(demande.erreur)
        expect(erreur(verifierCapacites(demande.valeur, existantes, k))).toBe('Départ de 07:00 (aller) complet le 2027-01-08.')
        // Autre départ du même jour : libre.
        const autre = calculerDevis(navetteJour([c('2027-01-08', 'a10')]), k)
        expect(autre.ok && verifierCapacites(autre.valeur, existantes, k).ok).toBe(true)
    })

    it('un passager compte une fois par départ, même avec deux lignes', () => {
        const r = resa({ personnes: 2, options: [ligne([c('2027-01-08', 'a07')]), { ...ligne([c('2027-01-08', 'a07')]), option_id: 'oSejour' }] })
        expect([...passagersNavette(r)]).toEqual([['nav1|2027-01-08|a07', 2]])
        expect(disponibilites(cat(), [r]).departs.a07['2027-01-08']).toBe(1)
    })

    it('disponibilites : chaque départ, et le jour vaut le départ le moins rempli', () => {
        const d = disponibilites(cat(), [resa({ personnes: 3, options: [ligne([c('2027-01-06', 'a07')])] })])
        expect(d.departs.a07).toEqual({ '2027-01-06': 0, '2027-01-07': 3, '2027-01-08': 3, '2027-01-09': 3 })
        expect(d.departs.r20).toEqual({ '2027-01-07': 8, '2027-01-08': 8 })
        expect(d.departs.ferme).toBeUndefined()
        expect(d.navettes.nav1['2027-01-06']).toBe(6)
        expect(d.navettes.nav1['2027-01-08']).toBe(20)
        // Circuit sans départ : inchangé.
        expect(d.navettes.nav2['2027-01-06']).toBe(5)
    })

    it('tableauDeBord : une ligne par départ et par jour, sommes au jour', () => {
        const rs = [resa({ statut: 'payee', personnes: 2, options: [ligne([c('2027-01-07', 'a07'), c('2027-01-07', 'r20')])] })]
        const j7 = tableauDeBord(cat(), rs).navettes[0].jours.find(j => j.jour === '2027-01-07')!
        expect(j7.departs).toEqual([
            { depart_id: 'a07', sens: 'aller', heure: '07:00', capacite: 3, vendues: 2 },
            { depart_id: 'a10', sens: 'aller', heure: '10:00', capacite: 6, vendues: 0 },
            { depart_id: 'r17', sens: 'retour', heure: '17:00', capacite: 3, vendues: 0 },
            { depart_id: 'r20', sens: 'retour', heure: '20:00', capacite: 8, vendues: 2 },
        ])
        expect(j7).toMatchObject({ capacite: 20, vendues: 4 })
        expect('departs' in tableauDeBord(cat(), rs).navettes[1].jours[0]).toBe(false)
    })
})

// ─── Exploitation ─────────────────────────────────────────────

describe('passagers et montée par départ', () => {
    const r1 = resa({ statut: 'payee', nom: 'Bio', personnes: 2, options: [ligne([c('2027-01-07', 'a07'), c('2027-01-07', 'r17')])] })
    const r2 = resa({ statut: 'payee', nom: 'Adjo', personnes: 1, options: [ligne([c('2027-01-07', 'a10')])] })

    it('liste par circuit et jour, ou par départ', () => {
        expect(listePassagers([r1, r2], 'nav1', '2027-01-07').map(r => r.nom)).toEqual(['Adjo', 'Bio'])
        expect(listePassagers([r1, r2], 'nav1', '2027-01-07', 'r17').map(r => r.nom)).toEqual(['Bio'])
        expect(monteLe(r2, 'nav1', '2027-01-07', 'a07')).toBe(false)
    })

    it('controlerMontee : refuse un passager réservé sur un autre départ, et dit lequel', () => {
        const deps = cat().departs!
        const a07 = deps.find(d => d.id === 'a07')!
        expect(controlerMontee(r1, 1, 'ev', 'nav1', '2027-01-07', a07, deps)).toEqual({ ok: true })
        const v = controlerMontee(r2, 1, 'ev', 'nav1', '2027-01-07', a07, deps)
        expect(v).toMatchObject({ ok: false, statut: 403, erreur: 'Pas réservé sur le départ de 07:00 (aller). Réservé : 10:00 (aller).' })
    })

    it('prochainDepart : le prochain du jour, sinon le dernier parti', () => {
        const deps = cat().departs!.filter(d => d.navette_id === 'nav1' && d.actif)
        expect(prochainDepart(deps, '08:30')?.id).toBe('a10')
        expect(prochainDepart(deps, '06:00')?.id).toBe('a07')
        expect(prochainDepart(deps, '22:00')?.id).toBe('r20')
        expect(prochainDepart([], '08:00')).toBeNull()
    })
})

// ─── Saisie et copie ──────────────────────────────────────────

describe('saisie des départs et de la période de location', () => {
    it('heure HH:MM validée, bus facultatif, sens dans la liste', () => {
        const nav = '44444444-4444-4444-8444-444444444444'
        expect(nettoyerChamps('departs', { navette_id: nav, sens: 'aller', heure: '7:05', vehicule_id: '' }, false))
            .toEqual({ ok: true, valeur: { navette_id: nav, sens: 'aller', heure: '07:05', vehicule_id: null } })
        expect(erreur(nettoyerChamps('departs', { navette_id: nav, sens: 'aller', heure: '25:00' }, false))).toMatch(/07:00/)
        expect(erreur(nettoyerChamps('departs', { navette_id: nav, sens: 'aller-retour', heure: '07:00' }, false))).toMatch(/Sens/)
        expect(erreur(nettoyerChamps('departs', { vehicule_id: 'bus' }, true))).toMatch(/bus inconnu/)
    })

    it('période de location : facultative, fin après début', () => {
        expect(nettoyerChamps('evenements', { location_debut: '', location_fin: '' }, true)).toEqual({ ok: true, valeur: { location_debut: null, location_fin: null } })
        expect(erreur(nettoyerChamps('evenements', { location_debut: '2027-01-10', location_fin: '2027-01-02' }, true))).toMatch(/fin de la location/)
        expect(periodeLocation({ ...EV })).toEqual({ debut: '2027-01-06', fin: '2027-01-09' })
        expect(periodeLocation({ ...EV, location_debut: '2026-12-30', location_fin: null })).toEqual({ debut: '2026-12-30', fin: '2027-01-09' })
    })

    it('dupliquer : départs copiés, jours décalés, circuit et bus remappés vers leurs copies', () => {
        let n = 0
        const k = cat()
        k.evenement.location_debut = '2027-01-01'
        const r = planDuplication(k, { titre: 'Bis', slug: 'bis', date_debut: '2028-01-05', date_fin: '2028-01-08' }, () => `id${++n}`)
        if (!r.ok) throw new Error(r.erreur)
        const p = r.valeur
        expect(p.evenement).toMatchObject({ location_debut: '2027-12-31' })
        const [nav1] = p.navettes as { id: string }[]
        const bus2 = (p.vehicules as { id: string; nom: string }[]).find(v => v.nom === 'Bus 2')!
        const a10 = p.departs.find(d => d.heure === '10:00')!
        expect(a10).toMatchObject({ navette_id: nav1.id, vehicule_id: bus2.id, sens: 'aller', places: 6, evenement_id: p.evenement.id })
        expect(p.departs.find(d => d.heure === '20:00')).toMatchObject({ jours: ['2028-01-06', '2028-01-07'], vehicule_id: null })
        expect(p.departs).toHaveLength(6)
        expect(JSON.stringify(p.departs)).not.toMatch(/"(a07|bus1|nav1)"/)
    })
})

// ─── Panneau Admin / Agent : grille, alertes, journée type ────

describe('grille de remplissage et alertes des départs', () => {
    const rs = () => [
        // 07:00 (bus 1, 3 places) : complet le 7 ; 20:00 (8 places) : 7 vendues le 8 (≤ 20 %).
        resa({ statut: 'payee', personnes: 3, options: [ligne([c('2027-01-07', 'a07')])] }),
        resa({ statut: 'payee', personnes: 7, options: [ligne([c('2027-01-08', 'r20')])] }),
    ]

    it('une ligne par départ en service, triée par heure, avec son bus', () => {
        const g = grilleRemplissage(cat(), rs())
        const n1 = g.circuits.find(x => x.id === 'nav1')!
        expect(n1.departs.map(d => [d.heure, d.sens, d.bus])).toEqual([['07:00', 'aller', 'Bus 1'], ['10:00', 'aller', 'Bus 2'], ['17:00', 'retour', 'Bus 1'], ['20:00', 'retour', '']])
        expect(n1.departs[0].cases.map(x => x && [x.vendues, x.total, x.etat])).toEqual([[0, 3, 'libre'], [3, 3, 'complet'], [0, 3, 'libre'], [0, 3, 'libre']])
        expect(n1.departs[3].cases.map(x => x?.etat ?? null)).toEqual([null, 'libre', 'presque', null])
        expect(g.circuits.find(x => x.id === 'nav2')!.departs).toEqual([])
    })

    it('alertes : bus qui ne roule pas, départ sans places, complet, presque plein', () => {
        const k = cat()
        k.departs!.push(depart({ id: 'vide', sens: 'retour', heure: '22:00', jours: ['2027-01-09'] }))
        const textes = alertesOffre(k, rs()).filter(a => a.cle.startsWith('depart-'))
            .map(a => [a.gravite, a.texte.replace(/\{(\w+)\}/g, (_, x: string) => String(a.params[x])), 'table' in a.cible ? `${a.cible.table}:${a.cible.id}` : ''])
        expect(textes).toEqual([
            ['urgent', 'Aller de 07:00 complet le 2027-01-07 sur « Cotonou → Ouidah ».', 'navettes:nav1'],
            // Critique du 03/12 : le texte dit ce que verra le client (« aucune place…, le client le verra complet »).
            ['urgent', 'Retour de 22:00 sur « Cotonou → Ouidah » : aucune place le 2027-01-09, le client le verra complet.', 'departs:vide'],
            ['attention', 'Aller de 10:00 sur « Cotonou → Ouidah » : le bus « Bus 2 » ne roule pas du 2027-01-06 au 2027-01-07, 6 places sans bus.', 'departs:a10'],
            ['attention', 'Aller de 10:00 sur « Cotonou → Ouidah » : le bus « Bus 2 » ne roule pas le 2027-01-09, 6 places sans bus.', 'departs:a10'],
            ['attention', 'Retour de 20:00 presque plein le 2027-01-08 sur « Cotonou → Ouidah ».', 'navettes:nav1'],
        ])
        // Circuit à départs : plus d'alerte « sans bus » au niveau du circuit.
        expect(alertesOffre(k, rs()).some(a => a.cle.startsWith('circuit-') && a.params.nom === 'Cotonou → Ouidah')).toBe(false)
    })

    it('bus affecté absent sans places de secours : urgent', () => {
        const k = cat()
        k.departs = k.departs!.map(d => (d.id === 'a10' ? { ...d, places: null } : d))
        const a = alertesOffre(k, []).filter(x => x.cle.startsWith('depart-bus-absent-a10'))
        expect(a.map(x => [x.gravite, x.params.du, x.params.au])).toEqual([['urgent', '2027-01-06', '2027-01-07'], ['urgent', '2027-01-09', '2027-01-09']])
    })

    it('journée type : 3 allers et 2 retours créés d’un coup, sans doublon', () => {
        expect(lireHeures('6:30, 08:00 10h ; 10:00 25:00 midi')).toEqual({ heures: ['06:30', '08:00', '10:00'], illisibles: ['25:00', 'midi'] })
        const r = journeeType('nav1', { allers: '06:30, 08:00, 10:00', retours: '17:00 20:00', vehicule_id: 'bus1', places: '' }, cat().departs!)
        expect(r.lignes.map(l => `${l.sens} ${l.heure}`)).toEqual(['aller 06:30', 'aller 08:00'])
        expect(r.deja).toEqual(['10:00 (aller)', '17:00 (retour)', '20:00 (retour)'])
        const neuf = journeeType('nav2', { allers: '06:30, 08:00, 10:00', retours: '17:00, 20:00', vehicule_id: '', places: '30' }, cat().departs!)
        expect(neuf.lignes).toHaveLength(5)
        expect(neuf.lignes[4]).toMatchObject({ sens: 'retour', heure: '20:00', places: '30', vehicule_id: '' })
        expect(r.lignes[0]).toMatchObject({ navette_id: 'nav1', vehicule_id: 'bus1', actif: true, jours: [] })
        // Chaque ligne passe la liste blanche de l'API.
        const nav = '44444444-4444-4444-8444-444444444444'
        expect(nettoyerChamps('departs', { ...r.lignes[0], navette_id: nav, vehicule_id: '' }, false).ok).toBe(true)
    })
})

// ─── Location à la journée, sans nuit (ajout de Kevin) ─────────

describe('location à la journée', () => {
    const avecJournee = () => {
        const k = cat()
        Object.assign(k.logements[0], { journee_possible: true, prix_journee: 40, heures_journee: '10:00 – 18:00' })
        return k
    }

    it('journée seule : dates choisies, aucune nuit', () => {
        const r = calculerDevis({ personnes: 2, logement_id: 'lg', journees: ['2027-01-07'] }, avecJournee())
        if (!r.ok) throw new Error(r.erreur)
        expect(r.valeur).toMatchObject({ journees: ['2027-01-07'], nuits: 0, unites: 1, montant_logement: 40, montant_total: 40, date_arrivee: '2027-01-07', date_depart: '2027-01-08' })
        expect(r.valeur.tarif_logement).toBeUndefined()
    })

    it('prix × nombre de journées × nombre d’unités', () => {
        const r = calculerDevis({ personnes: 6, logement_id: 'lg', journees: ['2027-01-08', '2027-01-06', '2027-01-08'] }, avecJournee())
        expect(r.ok && r.valeur).toMatchObject({ journees: ['2027-01-06', '2027-01-08'], unites: 2, montant_logement: 160 })
    })

    it('une journée sur une unité déjà prise la nuit du même jour : refusée (même case)', () => {
        const k = avecJournee()
        k.logements[0].nombre_unites = 1
        const nuit = resa({ logement_id: 'lg', unites: 1, date_arrivee: '2027-01-07', date_depart: '2027-01-08' })
        const d = calculerDevis({ personnes: 1, logement_id: 'lg', journees: ['2027-01-07'] }, k)
        if (!d.ok) throw new Error(d.erreur)
        expect(erreur(verifierCapacites(d.valeur, [nuit], k))).toBe('Plus assez de logements « T2 » le 2027-01-07.')
        // La veille et le lendemain restent libres.
        const autre = calculerDevis({ personnes: 1, logement_id: 'lg', journees: ['2027-01-06', '2027-01-08'] }, k)
        expect(autre.ok && verifierCapacites(autre.valeur, [nuit], k).ok).toBe(true)
        // Et dans l'autre sens : la nuit du 7 ne se vend plus après la journée du 7.
        const journee = resa({ logement_id: 'lg', unites: 1, date_arrivee: '2027-01-07', date_depart: '2027-01-08', journees: ['2027-01-07'] })
        const nuitDemandee = calculerDevis({ personnes: 1, logement_id: 'lg', date_arrivee: '2027-01-07', date_depart: '2027-01-08' }, k)
        expect(nuitDemandee.ok && erreur(verifierCapacites(nuitDemandee.valeur, [journee], k))).toMatch(/la nuit du 2027-01-07/)
    })

    it('journées non consécutives : seules ces dates sont prises', () => {
        const k = avecJournee()
        const r = resa({ logement_id: 'lg', unites: 2, date_arrivee: '2027-01-06', date_depart: '2027-01-09', journees: ['2027-01-06', '2027-01-08'] })
        expect(disponibilites(k, [r]).logements.lg).toEqual({ '2027-01-06': 1, '2027-01-07': 3, '2027-01-08': 1 })
        expect(tableauDeBord(k, [{ ...r, montant_total: 0 }]).nuits_vendues).toBe(4)
    })

    it('refus : logement qui n’accepte pas la journée, forfait, hors période', () => {
        expect(erreur(calculerDevis({ personnes: 1, logement_id: 'lg', journees: ['2027-01-07'] }, cat()))).toBe('Ce logement ne se loue pas à la journée.')
        expect(erreur(calculerDevis({ personnes: 1, logement_id: 'lg', forfait_id: 'f', journees: ['2027-01-07'] }, avecJournee()))).toMatch(/forfait/)
        expect(erreur(calculerDevis({ personnes: 1, logement_id: 'lg', journees: ['2027-01-09'] }, avecJournee()))).toBe('Journée hors de la période de location.')
        const sansPrix = avecJournee()
        sansPrix.logements[0].prix_journee = null
        expect(erreur(calculerDevis({ personnes: 1, logement_id: 'lg', journees: ['2027-01-07'] }, sansPrix))).toMatch(/prix de la journée/)
        expect(erreur(nettoyerChamps('logements', { journee_possible: true, prix_journee: '' }, true))).toMatch(/Prix d’une journée/)
    })

    it('pass navette séjour à la journée : les jours de navette sont les journées', () => {
        const k = avecJournee()
        const r = calculerDevis({ personnes: 1, logement_id: 'lg', journees: ['2027-01-06', '2027-01-08'], options: [{ option_id: 'oSejour', navette_id: 'nav2' }] }, k)
        expect(r.ok && r.valeur.options[0].jours).toEqual(['2027-01-06', '2027-01-08'])
    })
})

// ─── Page client : horaires, journées, tarifs ─────────────────

describe('page client (outils-sejours)', () => {
    const navette: NavetteOffre = {
        id: 'n2', circuit: 'Cotonou → Ouidah', points_prise_en_charge: [], horaires: [],
        places_restantes_par_jour: { '2027-01-07': 18, '2027-01-08': 18 },
        departs: [
            { id: 'd1', sens: 'aller', heure: '06:30', point_depart: '', vehicule_id: null, places_restantes_par_jour: { '2027-01-07': 18, '2027-01-08': 1 }, capacite_par_jour: { '2027-01-07': 18, '2027-01-08': 18 } },
            { id: 'd2', sens: 'aller', heure: '08:00', point_depart: '', vehicule_id: null, places_restantes_par_jour: { '2027-01-07': 18, '2027-01-08': 18 }, capacite_par_jour: { '2027-01-07': 18, '2027-01-08': 18 } },
            { id: 'd3', sens: 'retour', heure: '17:00', point_depart: '', vehicule_id: null, places_restantes_par_jour: { '2027-01-07': 18 }, capacite_par_jour: { '2027-01-07': 18 } },
        ],
    }
    const offre = (): Offre => ({
        evenement: {
            slug: 'x', titre: 'X', lieu: 'Ouidah', date_debut: '2027-01-06', date_fin: '2027-01-09', preresa_active: true, paiement_actif: false,
            description: '', devise: 'XOF', nuits_a_la_carte: true, conditions_annulation: '', telephone_permanence: '',
            location_debut: '2027-01-01', location_fin: '2027-01-20',
        },
        logements: [
            { id: 'a', site: 'S', type: 'T2', description: '', capacite_personnes: 4, prix_nuit: 100, prix_semaine: 600, nuits_min: 3, equipements: [], photos: [], temps_trajet: '', restant_par_nuit: Object.fromEntries(Array.from({ length: 19 }, (_, i) => [`2027-01-${String(i + 1).padStart(2, '0')}`, 2])) },
            { id: 'b', site: 'S', type: 'Studio', description: '', capacite_personnes: 2, prix_nuit: 50, journee_possible: true, prix_journee: 20, heures_journee: '10:00 – 18:00', equipements: [], photos: [], temps_trajet: '', restant_par_nuit: { '2027-01-07': 1, '2027-01-08': 0 } },
        ],
        forfaits: [],
        options: [{ id: 'nj', type: 'navette_jour', libelle: 'Navette', description: '', prix: 4, par_personne: true, inclut_navette: false, restant: null, tarif_navette: 'trajet' }],
        navettes: [navette],
    })
    const base = (p: Partial<Selection>): Selection => ({ ...selectionDepart(offre()), forfait: '', ...p })

    it('prix semaine sur la carte, séjour minimum, période de location', () => {
        const [a] = cartesLogement(offre(), base({ du: '2027-01-01', au: '2027-01-09', voyageurs: 2 }))
        expect(a).toMatchObject({ total: 700, tarif: { semaines: 1, nuits: 1, economie: 100 }, dispo: true })
        expect(cartesLogement(offre(), base({ du: '2027-01-06', au: '2027-01-08' }))[0]).toMatchObject({ tropCourt: true, dispo: false })
        expect(nuitsMinimum(offre(), 'a')).toBe(3)
        expect(nuitsMinimum(offre(), '')).toBe(1)
        expect(Object.keys(nuitsCalendrier(offre()))).toHaveLength(19)
        expect(detailTarif({ mois: 0, semaines: 2, nuits: 1 }, (s, p) => s.replace('{n}', String(p?.n ?? '')))).toBe('2 semaines + 1 nuit')
    })

    it('à la journée : seuls les logements qui l’acceptent, prix × journées × unités', () => {
        const cartes = cartesLogement(offre(), base({ formule: 'journee', journees: ['2027-01-07'], voyageurs: 2 }))
        expect(cartes.find(c => c.id === 'b')).toMatchObject({ dispo: true, total: 20 })
        expect(cartes.find(c => c.id === 'a')).toMatchObject({ dispo: false, sansJournee: true })
        expect(cartesLogement(offre(), base({ formule: 'journee', journees: ['2027-01-08'] })).find(c => c.id === 'b')?.dispo).toBe(false)
        const d = devisDe(base({ formule: 'journee', journees: ['2027-01-07'], logement: 'b', voyageurs: 2 }), offre())
        expect(d.ok && d.valeur).toMatchObject({ journees: ['2027-01-07'], montant_logement: 20 })
    })

    it('horaires : retrait d’un départ devenu trop plein, « même horaire tous les jours », prix au trajet', () => {
        const s = base({ mode: 'navette', circuit: 'n2', voyageurs: 2, jours: ['2027-01-07', '2027-01-08'], creneaux: [{ jour: '2027-01-08', depart_id: 'd1' }, { jour: '2027-01-07', depart_id: 'd1' }] })
        const { selection, retraits } = normaliser(s, offre())
        expect(selection.creneaux).toEqual([{ jour: '2027-01-07', depart_id: 'd1' }])
        expect(retraits).toEqual([{ quoi: 'horaire', libelle: '06:30', jour: '2027-01-08' }])
        // Même horaire : 06:30 n'a plus la place le 8 → signalé, rien d'imposé.
        expect(memeHoraire(navette, selection.jours, selection.creneaux, 2)).toEqual({ creneaux: [{ jour: '2027-01-07', depart_id: 'd1' }], impossibles: ['2027-01-08'] })
        const r = memeHoraire(navette, selection.jours, [{ jour: '2027-01-07', depart_id: 'd2' }, { jour: '2027-01-07', depart_id: 'd3' }], 2)
        expect(r).toEqual({ creneaux: [{ jour: '2027-01-07', depart_id: 'd2' }, { jour: '2027-01-07', depart_id: 'd3' }], impossibles: ['2027-01-08'] })
        const d = devisDe({ ...selection, creneaux: [{ jour: '2027-01-07', depart_id: 'd2' }, { jour: '2027-01-07', depart_id: 'd3' }, { jour: '2027-01-08', depart_id: 'd2' }] }, offre())
        expect(d.ok && d.valeur.options[0]).toMatchObject({ quantite: 6, total: 24 })
        expect(joursHoraires(selection, offre())).toEqual(['2027-01-07', '2027-01-08'])
        const q = ecrireSelection('x', { ...selection, creneaux: [{ jour: '2027-01-07', depart_id: 'd2' }] })
        expect(lireSelection(new URLSearchParams(q)).creneaux).toEqual([{ jour: '2027-01-07', depart_id: 'd2' }])
    })

    it('.ics : un événement par trajet à son heure (UTC+1), journées à leurs heures', () => {
        const ics = fichierIcs({
            code: 'SEJ-0123456789AB', titre: 'Séjour', lieu: 'Ouidah', debut: '', fin: '', description: 'Code', url: 'https://x.test', maintenant: new Date('2026-12-02T10:00:00Z'),
            trajets: [{ jour: '2027-01-08', heure: '07:00', titre: 'Navette aller 07:00' }],
            journees: [{ jour: '2027-01-07', heures: '10:00 – 18:00', titre: 'Studio' }, { jour: '2027-01-09', heures: 'toute la journée', titre: 'Studio' }],
        })
        expect(ics).toContain('DTSTART:20270108T060000Z')
        expect(ics).toContain('DTSTART:20270107T090000Z\r\nDTEND:20270107T170000Z')
        expect(ics).toContain('DTSTART;VALUE=DATE:20270109\r\nDTEND;VALUE=DATE:20270110')
        expect(ics).not.toContain('UID:SEJ-0123456789AB@')
        expect(ics.match(/BEGIN:VEVENT/g)).toHaveLength(3)
        expect(heuresDe('10h - 18h')).toEqual(['10:00', '18:00'])
        expect(heuresDe('18:00 – 10:00')).toBeNull()
    })
})

// ─── Tarifs flexibles des appartements ────────────────────────

describe('prixLogement : le moins cher, par recherche exacte', () => {
    const lg = { prix_nuit: 100, prix_semaine: null, prix_mois: null }

    it('6 nuits sans prix semaine : 6 × prix par nuit', () => {
        expect(prixLogement(lg, 6)).toEqual({ mois: 0, semaines: 0, nuits: 6, total: 600, economie: 0 })
    })

    it('7 nuits avec un prix semaine plus bas : 1 semaine', () => {
        expect(prixLogement({ ...lg, prix_semaine: 600 }, 7)).toEqual({ mois: 0, semaines: 1, nuits: 0, total: 600, economie: 100 })
    })

    it('8 nuits : 1 semaine + 1 nuit', () => {
        expect(prixLogement({ ...lg, prix_semaine: 600 }, 8)).toEqual({ mois: 0, semaines: 1, nuits: 1, total: 700, economie: 100 })
    })

    it('13 nuits quand 2 semaines coûtent moins que 1 semaine + 6 nuits : 2 semaines', () => {
        // 1 semaine + 6 nuits = 450 + 600 = 1 050 ; 2 semaines = 900.
        expect(prixLogement({ ...lg, prix_semaine: 450 }, 13)).toEqual({ mois: 0, semaines: 2, nuits: 0, total: 900, economie: 400 })
    })

    it('prix semaine plus cher que 7 nuits : ignoré', () => {
        expect(prixLogement({ ...lg, prix_semaine: 800 }, 7)).toEqual({ mois: 0, semaines: 0, nuits: 7, total: 700, economie: 0 })
        expect(prixLogement({ ...lg, prix_semaine: 700 }, 14)).toMatchObject({ semaines: 0, nuits: 14, total: 1400 })
    })

    it('un mois : 30 nuits au prix du mois, puis le reste au mieux', () => {
        const tarifs = { ...lg, prix_semaine: 600, prix_mois: 2000 }
        expect(prixLogement(tarifs, 30)).toEqual({ mois: 1, semaines: 0, nuits: 0, total: 2000, economie: 1000 })
        expect(prixLogement(tarifs, 38)).toEqual({ mois: 1, semaines: 1, nuits: 1, total: 2700, economie: 1100 })
        // 25 nuits : 3 semaines + 4 nuits (2 200) > 1 mois (2 000).
        expect(prixLogement(tarifs, 25)).toMatchObject({ mois: 1, semaines: 0, nuits: 0, total: 2000 })
    })

    it('le devis applique le tarif par unité et refuse sous le séjour minimum', () => {
        const k = cat()
        Object.assign(k.logements[0], { prix_semaine: 600, nuits_min: 3 })
        k.evenement.location_debut = '2027-01-01'
        k.evenement.location_fin = '2027-01-15'
        const d = calculerDevis({ personnes: 5, logement_id: 'lg', date_arrivee: '2027-01-01', date_depart: '2027-01-09' }, k)
        if (!d.ok) throw new Error(d.erreur)
        expect(d.valeur).toMatchObject({ nuits: 8, unites: 2, montant_logement: 1400, prix_nuit: 100, tarif_logement: { semaines: 1, nuits: 1, economie: 100 } })
        expect(erreur(calculerDevis({ personnes: 1, logement_id: 'lg', date_arrivee: '2027-01-06', date_depart: '2027-01-08' }, k)))
            .toBe('Séjour de 3 nuits minimum pour ce logement.')
        // Hors de la période de location : refusé.
        expect(erreur(calculerDevis({ personnes: 1, logement_id: 'lg', date_arrivee: '2027-01-10', date_depart: '2027-01-16' }, k))).toMatch(/hors de la période/)
        // Disponibilités sur la période de location.
        expect(Object.keys(disponibilites(k, []).logements.lg)).toHaveLength(14)
    })
})
