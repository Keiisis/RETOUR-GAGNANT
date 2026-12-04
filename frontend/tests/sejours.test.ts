// ══════════════════════════════════════════════════════════════
//  TESTS — SÉJOURS ÉVÉNEMENTIELS (lib/sejours.ts)
//  Logique pure : aucun accès base, réseau ni e-mail.
//  Les montants et capacités ci-dessous sont des valeurs de test
//  arbitraires, pas des tarifs.
// ══════════════════════════════════════════════════════════════
import { describe, it, expect } from 'vitest'
import {
    estDateIso, nombreNuits, nuitsEntre, joursEntre, joursServiceNavette,
    calculerDevis, verifierCapacites, disponibilites, tableauDeBord,
    listePassagers, conflitsAttribution, celluleCsv, versCsv,
    nettoyerChamps, validerContact, lireDemande, capaciteNavetteJour,
    type CatalogueInterne, type SejourReservation, type LigneOption, type Devis,
} from '@/lib/sejours'

const EV = {
    id: 'ev', slug: 'test', titre: 'Test', description: '', lieu: '',
    date_debut: '2027-01-02', date_fin: '2027-01-09', devise: 'XOF',
    publie: true, preresa_active: true, paiement_actif: false, nuits_a_la_carte: true,
    conditions_annulation: '', telephone_permanence: '',
}

const cat = (): CatalogueInterne => ({
    evenement: { ...EV },
    logements: [
        {
            id: 'lgA', evenement_id: 'ev', site: 'S1', type: 'T2', description: '', capacite_personnes: 4,
            nombre_unites: 2, prix_nuit: 100, equipements: [], photos: [], temps_trajet: '',
            cout_bloc: 500, cout_ameublement: 200, actif: true,
        },
        {
            id: 'lgOff', evenement_id: 'ev', site: 'S2', type: 'T3', description: '', capacite_personnes: 6,
            nombre_unites: 1, prix_nuit: 150, equipements: [], photos: [], temps_trajet: '',
            cout_bloc: 300, cout_ameublement: 0, actif: false,
        },
    ],
    forfaits: [
        { id: 'fComplet', evenement_id: 'ev', libelle: 'Complet', date_arrivee: '2027-01-02', date_depart: '2027-01-09', actif: true },
        { id: 'fForts', evenement_id: 'ev', libelle: 'Temps forts', date_arrivee: '2027-01-06', date_depart: '2027-01-09', actif: true },
        { id: 'fHors', evenement_id: 'ev', libelle: 'Mal saisi', date_arrivee: '2027-01-01', date_depart: '2027-01-04', actif: true },
        { id: 'fOff', evenement_id: 'ev', libelle: 'Fermé', date_arrivee: '2027-01-02', date_depart: '2027-01-04', actif: false },
    ],
    options: [
        { id: 'oJour', evenement_id: 'ev', type: 'navette_jour', libelle: 'Navette jour', description: '', prix: 10, par_personne: true, capacite: null, inclut_navette: false, actif: true },
        { id: 'oSejour', evenement_id: 'ev', type: 'navette_sejour', libelle: 'Navette séjour', description: '', prix: 50, par_personne: true, capacite: null, inclut_navette: false, actif: true },
        { id: 'oTransfert', evenement_id: 'ev', type: 'transfert_aeroport', libelle: 'Transfert', description: '', prix: 30, par_personne: false, capacite: 2, inclut_navette: false, actif: true },
        { id: 'oPack', evenement_id: 'ev', type: 'pack', libelle: 'Pack', description: '', prix: 80, par_personne: true, capacite: null, inclut_navette: true, actif: true },
        { id: 'oOff', evenement_id: 'ev', type: 'transfert_aeroport', libelle: 'Fermée', description: '', prix: 30, par_personne: false, capacite: null, inclut_navette: false, actif: false },
    ],
    navettes: [
        {
            id: 'nav1', evenement_id: 'ev', circuit: 'Résidence → Plage', transporteur: '', points_prise_en_charge: [],
            horaires: [], jours: ['2027-01-07', '2027-01-08', '2027-01-09'], capacite_places: 5, cout_jour: 40, actif: true,
        },
    ],
})

let seq = 0
const resa = (p: Partial<SejourReservation>): SejourReservation => ({
    id: `r${++seq}`, evenement_id: 'ev', code_qr: `C${seq}`, statut: 'pre_reservation',
    nom: 'Nom', prenom: '', email: '', telephone: '', pays: '', personnes: 1,
    logement_id: null, unites: 0, forfait_id: null, date_arrivee: null, date_depart: null,
    nuits: 0, prix_nuit: 0, montant_logement: 0, options: [], montant_total: 0, devise: 'XOF',
    order_id: null, unite_attribuee: '', notes: '', message_client: '', created_at: '', updated_at: '',
    ...p,
})

const ligneNavette = (jours: string[], option_id = 'oJour'): LigneOption => ({
    option_id, type: 'navette_jour', libelle: '', prix_unitaire: 10, quantite: jours.length, jours, navette_id: 'nav1', total: 0,
})

const devisOk = (r: ReturnType<typeof calculerDevis>): Devis => {
    if (!r.ok) throw new Error(`devis refusé : ${r.erreur}`)
    return r.valeur
}
const erreur = (r: { ok: boolean; erreur?: string }) => (r.ok ? '' : r.erreur)

describe('dates', () => {
    it('valide les dates ISO réelles seulement', () => {
        expect(estDateIso('2027-01-02')).toBe(true)
        expect(estDateIso('2027-02-30')).toBe(false)
        expect(estDateIso('02/01/2027')).toBe(false)
        expect(estDateIso(20270102)).toBe(false)
    })

    it('compte les nuits, départ exclu', () => {
        expect(nombreNuits('2027-01-02', '2027-01-09')).toBe(7)
        expect(nombreNuits('2026-12-31', '2027-01-02')).toBe(2)
        expect(nombreNuits('2027-01-09', '2027-01-02')).toBe(0)
        expect(nombreNuits('x', '2027-01-02')).toBe(0)
        expect(nuitsEntre('2027-01-07', '2027-01-09')).toEqual(['2027-01-07', '2027-01-08'])
        expect(joursEntre('2027-01-07', '2027-01-09')).toEqual(['2027-01-07', '2027-01-08', '2027-01-09'])
        expect(joursEntre('2027-01-09', '2027-01-07')).toEqual([])
    })

    it('borne les jours de navette à l’événement ; aucun jour déclaré = tous les jours', () => {
        expect(joursServiceNavette({ jours: [] }, EV)).toHaveLength(8)
        expect(joursServiceNavette({ jours: ['2027-01-08', '2027-02-01'] }, EV)).toEqual(['2027-01-08'])
    })
})

describe('calculerDevis', () => {
    it('forfait : nuits × unités × prix, unités = ⌈personnes / capacité⌉', () => {
        const d = devisOk(calculerDevis({ personnes: 5, logement_id: 'lgA', forfait_id: 'fComplet' }, cat()))
        expect(d.nuits).toBe(7)
        expect(d.unites).toBe(2)
        expect(d.montant_logement).toBe(7 * 2 * 100)
        expect(d.montant_total).toBe(1400)
        expect(d.date_arrivee).toBe('2027-01-02')
        expect(d.devise).toBe('XOF')
    })

    it('accepte plus d’unités que le minimum, refuse moins', () => {
        expect(devisOk(calculerDevis({ personnes: 2, logement_id: 'lgA', unites: 2, forfait_id: 'fForts' }, cat())).montant_logement).toBe(3 * 2 * 100)
        expect(erreur(calculerDevis({ personnes: 5, logement_id: 'lgA', unites: 1, forfait_id: 'fForts' }, cat()))).toMatch(/au moins 2/)
    })

    it('nuits à la carte dans la période', () => {
        const d = devisOk(calculerDevis({ personnes: 1, logement_id: 'lgA', date_arrivee: '2027-01-05', date_depart: '2027-01-07' }, cat()))
        expect(d.nuits).toBe(2)
        expect(d.forfait_id).toBeNull()
    })

    it('refuse les dates hors événement (à la carte et forfait mal saisi)', () => {
        expect(erreur(calculerDevis({ personnes: 1, logement_id: 'lgA', date_arrivee: '2027-01-01', date_depart: '2027-01-03' }, cat()))).toMatch(/hors de la période/)
        expect(erreur(calculerDevis({ personnes: 1, logement_id: 'lgA', date_arrivee: '2027-01-08', date_depart: '2027-01-10' }, cat()))).toMatch(/hors de la période/)
        expect(erreur(calculerDevis({ personnes: 1, logement_id: 'lgA', forfait_id: 'fHors' }, cat()))).toMatch(/hors de la période/)
    })

    it('refuse des dates inversées ou invalides', () => {
        expect(erreur(calculerDevis({ personnes: 1, logement_id: 'lgA', date_arrivee: '2027-01-07', date_depart: '2027-01-05' }, cat()))).toMatch(/départ doit suivre/)
        expect(erreur(calculerDevis({ personnes: 1, logement_id: 'lgA', date_arrivee: '2027-01-32', date_depart: '2027-01-05' }, cat()))).toMatch(/invalides/)
    })

    it('refuse les nuits à la carte quand elles sont fermées', () => {
        const c = cat()
        c.evenement.nuits_a_la_carte = false
        expect(erreur(calculerDevis({ personnes: 1, logement_id: 'lgA', date_arrivee: '2027-01-05', date_depart: '2027-01-07' }, c))).toMatch(/forfait/)
    })

    it('refuse un logement, un forfait ou une option inactifs', () => {
        expect(erreur(calculerDevis({ personnes: 1, logement_id: 'lgOff', forfait_id: 'fComplet' }, cat()))).toMatch(/Logement indisponible/)
        expect(erreur(calculerDevis({ personnes: 1, logement_id: 'lgA', forfait_id: 'fOff' }, cat()))).toMatch(/Forfait indisponible/)
        expect(erreur(calculerDevis({ personnes: 1, options: [{ option_id: 'oOff' }] }, cat()))).toMatch(/Option indisponible/)
        expect(erreur(calculerDevis({ personnes: 1, options: [{ option_id: 'inconnue' }] }, cat()))).toMatch(/Option indisponible/)
    })

    it('refuse un logement sans prix ou sans capacité saisis', () => {
        const c = cat()
        c.logements[0].prix_nuit = 0
        expect(erreur(calculerDevis({ personnes: 1, logement_id: 'lgA', forfait_id: 'fComplet' }, c))).toMatch(/non configuré/)
    })

    it('pass navette jour : prix × personnes × jours, circuit unique choisi d’office', () => {
        const d = devisOk(calculerDevis({ personnes: 3, options: [{ option_id: 'oJour', jours: ['2027-01-08', '2027-01-07', '2027-01-08'] }] }, cat()))
        const l = d.options[0]
        expect(l.navette_id).toBe('nav1')
        expect(l.jours).toEqual(['2027-01-07', '2027-01-08'])
        expect(l.quantite).toBe(6)
        expect(l.total).toBe(60)
        expect(d.montant_total).toBe(60)
        expect(d.logement_id).toBeNull()
    })

    it('pass navette jour : jour hors service ou aucun jour refusés', () => {
        expect(erreur(calculerDevis({ personnes: 1, options: [{ option_id: 'oJour', jours: ['2027-01-03'] }] }, cat()))).toMatch(/hors service/)
        expect(erreur(calculerDevis({ personnes: 1, options: [{ option_id: 'oJour', jours: [] }] }, cat()))).toMatch(/au moins un jour/)
    })

    it('pass séjour : jours du séjour ∩ jours de service ; sans logement, tout l’événement', () => {
        const avecLogement = devisOk(calculerDevis({ personnes: 2, logement_id: 'lgA', date_arrivee: '2027-01-02', date_depart: '2027-01-07', options: [{ option_id: 'oSejour' }] }, cat()))
        expect(avecLogement.options[0].jours).toEqual(['2027-01-07'])
        expect(avecLogement.options[0].total).toBe(100)
        expect(avecLogement.montant_total).toBe(5 * 1 * 100 + 100)

        const sansLogement = devisOk(calculerDevis({ personnes: 1, options: [{ option_id: 'oSejour' }] }, cat()))
        expect(sansLogement.options[0].jours).toEqual(['2027-01-07', '2027-01-08', '2027-01-09'])
    })

    it('pass séjour sans aucun jour de service sur les dates : refusé', () => {
        expect(erreur(calculerDevis({ personnes: 1, logement_id: 'lgA', date_arrivee: '2027-01-02', date_depart: '2027-01-05', options: [{ option_id: 'oSejour' }] }, cat()))).toMatch(/Aucun jour de navette/)
    })

    it('navette : circuit à choisir quand plusieurs, refus quand aucun ouvert', () => {
        const c = cat()
        c.navettes.push({ ...c.navettes[0], id: 'nav2', circuit: 'Autre' })
        expect(erreur(calculerDevis({ personnes: 1, options: [{ option_id: 'oSejour' }] }, c))).toMatch(/Choisissez un circuit/)
        expect(devisOk(calculerDevis({ personnes: 1, options: [{ option_id: 'oSejour', navette_id: 'nav2' }] }, c)).options[0].navette_id).toBe('nav2')
        c.navettes.forEach(n => { n.actif = false })
        expect(erreur(calculerDevis({ personnes: 1, options: [{ option_id: 'oSejour' }] }, c))).toMatch(/Aucun circuit/)
    })

    it('option par réservation : quantité 1 quel que soit le groupe', () => {
        const d = devisOk(calculerDevis({ personnes: 4, options: [{ option_id: 'oTransfert' }] }, cat()))
        expect(d.options[0].quantite).toBe(1)
        expect(d.options[0].navette_id).toBeNull()
        expect(d.montant_total).toBe(30)
    })

    it('refuse une demande vide ou un nombre de personnes invalide', () => {
        expect(erreur(calculerDevis({ personnes: 2 }, cat()))).toMatch(/logement ou au moins une option/)
        expect(erreur(calculerDevis({ personnes: 0, options: [{ option_id: 'oTransfert' }] }, cat()))).toMatch(/personnes/)
        expect(erreur(calculerDevis({ personnes: 1.5, options: [{ option_id: 'oTransfert' }] }, cat()))).toMatch(/personnes/)
        expect(erreur(calculerDevis({ personnes: NaN, options: [{ option_id: 'oTransfert' }] }, cat()))).toMatch(/personnes/)
    })
})

describe('lireDemande', () => {
    it('ignore les montants envoyés par le navigateur et retype les champs', () => {
        const d = lireDemande({ personnes: '3', montant_total: 1, logement_id: ' lgA ', unites: '', options: [{ option_id: 'oJour', jours: ['2027-01-07', 'faux', 5] }, 'x', null] })
        expect(d).toEqual({
            personnes: 3, logement_id: 'lgA', unites: null, forfait_id: null, date_arrivee: null, date_depart: null,
            options: [{ option_id: 'oJour', jours: ['2027-01-07'], navette_id: null }],
        })
        expect(lireDemande(null).personnes).toBeNaN()
    })
})

describe('verifierCapacites', () => {
    const demande = (unites: number, arrivee = '2027-01-06', depart = '2027-01-08') =>
        ({ personnes: 1, logement_id: 'lgA', unites, date_arrivee: arrivee, date_depart: depart, options: [] })

    it('refuse quand le logement est complet une des nuits', () => {
        const existantes = [resa({ logement_id: 'lgA', unites: 2, date_arrivee: '2027-01-07', date_depart: '2027-01-09' })]
        expect(erreur(verifierCapacites(demande(1), existantes, cat()))).toMatch(/2027-01-07/)
        // Nuits qui ne se chevauchent pas : départ du 07 = arrivée du 07.
        expect(verifierCapacites(demande(2, '2027-01-02', '2027-01-07'), existantes, cat()).ok).toBe(true)
    })

    it('une réservation annulée ne retient plus de place ; ignorerId exclut la réservation elle-même', () => {
        const annulee = resa({ statut: 'annulee', logement_id: 'lgA', unites: 2, date_arrivee: '2027-01-02', date_depart: '2027-01-09' })
        expect(verifierCapacites(demande(2), [annulee], cat()).ok).toBe(true)
        const active = resa({ logement_id: 'lgA', unites: 2, date_arrivee: '2027-01-02', date_depart: '2027-01-09' })
        expect(verifierCapacites(demande(2), [active], cat()).ok).toBe(false)
        expect(verifierCapacites(demande(2), [active], cat(), active.id).ok).toBe(true)
    })

    it('refuse quand les unités demandées dépassent le bloc', () => {
        expect(erreur(verifierCapacites(demande(3), [], cat()))).toMatch(/Plus assez/)
    })

    it('places de navette par jour et par circuit', () => {
        const existantes = [resa({ personnes: 4, options: [ligneNavette(['2027-01-08'])] })]
        const deux = { personnes: 2, logement_id: null, unites: 0, date_arrivee: null, date_depart: null, options: [ligneNavette(['2027-01-07', '2027-01-08'])] }
        expect(erreur(verifierCapacites(deux, existantes, cat()))).toMatch(/complète le 2027-01-08/)
        const un = { ...deux, personnes: 1 }
        expect(verifierCapacites(un, existantes, cat()).ok).toBe(true)
    })

    // Bus saisis dans l'admin (Kevin, 02/12) : leurs places remplacent « places par jour ».
    it('bus du circuit : places additionnées, jours de service et bus hors service', () => {
        const nav = cat().navettes[0]
        const bus = [
            { navette_id: 'nav1', places: 3, jours: [], actif: true },
            { navette_id: 'nav1', places: 4, jours: ['2027-01-08'], actif: true },
            { navette_id: 'nav1', places: 50, jours: [], actif: false },
            { navette_id: 'autre', places: 99, jours: [], actif: true },
        ]
        expect(capaciteNavetteJour(nav, '2027-01-07', bus)).toBe(3)
        expect(capaciteNavetteJour(nav, '2027-01-08', bus)).toBe(7)
        expect(capaciteNavetteJour(nav, '2027-01-08', [])).toBe(5) // aucun bus : places par jour
        expect(capaciteNavetteJour(nav, '2027-01-08', [{ navette_id: 'nav1', places: 10, jours: [], actif: false }])).toBe(0) // bus saisis mais tous hors service

        const c = { ...cat(), vehicules: bus.map((b, i) => ({ id: `v${i}`, evenement_id: 'ev', nom: `Bus ${i}`, immatriculation: '', ...b })) }
        const existantes = [resa({ personnes: 3, options: [ligneNavette(['2027-01-07', '2027-01-08'])] })]
        const demande = (personnes: number, jours: string[]) => ({ personnes, logement_id: null, unites: 0, date_arrivee: null, date_depart: null, options: [ligneNavette(jours)] })
        expect(erreur(verifierCapacites(demande(1, ['2027-01-07']), existantes, c))).toMatch(/complète le 2027-01-07/) // 3 bus-places, 3 prises
        expect(verifierCapacites(demande(4, ['2027-01-08']), existantes, c).ok).toBe(true) // 7 places, 3 prises
        expect(erreur(verifierCapacites(demande(5, ['2027-01-08']), existantes, c))).toMatch(/complète/)
        expect(disponibilites(c, existantes).navettes.nav1['2027-01-08']).toBe(4)
        expect(tableauDeBord(c, existantes).navettes[0].jours.find(j => j.jour === '2027-01-08')?.capacite).toBe(7)
    })

    it('un même passager n’est compté qu’une fois par jour (pass + pack)', () => {
        const double = resa({ personnes: 5, options: [ligneNavette(['2027-01-07']), { ...ligneNavette(['2027-01-07'], 'oPack'), type: 'pack' }] })
        const r = verifierCapacites({ ...double, options: double.options }, [], cat())
        expect(r.ok).toBe(true)
    })

    it('option à quantité limitée', () => {
        const transfert = (quantite: number): LigneOption => ({ option_id: 'oTransfert', type: 'transfert_aeroport', libelle: '', prix_unitaire: 30, quantite, jours: [], navette_id: null, total: 0 })
        const existantes = [resa({ options: [transfert(1)] })]
        const base = { personnes: 1, logement_id: null, unites: 0, date_arrivee: null, date_depart: null }
        expect(verifierCapacites({ ...base, options: [transfert(1)] }, existantes, cat()).ok).toBe(true)
        expect(erreur(verifierCapacites({ ...base, options: [transfert(2)] }, existantes, cat()))).toMatch(/complète/)
    })

    it('capacité nulle saisie = rien à vendre', () => {
        const c = cat()
        c.navettes[0].capacite_places = 0
        const r = verifierCapacites({ personnes: 1, logement_id: null, unites: 0, date_arrivee: null, date_depart: null, options: [ligneNavette(['2027-01-07'])] }, [], c)
        expect(r.ok).toBe(false)
    })
})

describe('disponibilites', () => {
    it('restant par nuit, par jour de navette et par option', () => {
        const existantes = [
            resa({ logement_id: 'lgA', unites: 1, date_arrivee: '2027-01-07', date_depart: '2027-01-09', personnes: 3, options: [ligneNavette(['2027-01-07'])] }),
            resa({ statut: 'annulee', logement_id: 'lgA', unites: 1, date_arrivee: '2027-01-02', date_depart: '2027-01-09' }),
        ]
        const d = disponibilites(cat(), existantes)
        expect(d.logements.lgA['2027-01-02']).toBe(2)
        expect(d.logements.lgA['2027-01-08']).toBe(1)
        expect(Object.keys(d.logements.lgA)).toHaveLength(7)
        expect(d.navettes.nav1).toEqual({ '2027-01-07': 2, '2027-01-08': 5, '2027-01-09': 5 })
        expect(d.options.oTransfert).toBe(2)
        expect(d.options.oJour).toBeNull()
    })
})

describe('tableauDeBord', () => {
    it('CA prévu et encaissé, occupation, coûts, marge, navettes par jour', () => {
        const rs = [
            resa({ statut: 'payee', personnes: 2, logement_id: 'lgA', unites: 1, date_arrivee: '2027-01-02', date_depart: '2027-01-09', montant_total: 900, options: [ligneNavette(['2027-01-07'])] }),
            resa({ statut: 'pre_reservation', personnes: 3, logement_id: 'lgA', unites: 1, date_arrivee: '2027-01-06', date_depart: '2027-01-09', montant_total: 300 }),
            resa({ statut: 'annulee', personnes: 4, logement_id: 'lgA', unites: 1, date_arrivee: '2027-01-02', date_depart: '2027-01-09', montant_total: 700 }),
        ]
        const t = tableauDeBord(cat(), rs)
        expect(t.parStatut).toEqual({ pre_reservation: 1, attente_paiement: 0, payee: 1, a_rembourser: 0, annulee: 1 })
        expect(t.personnes).toBe(5)
        expect(t.ca_prevu).toBe(1200)
        expect(t.ca_encaisse).toBe(900)
        // 7 nuits × (2 + 1) unités, logement désactivé compris
        expect(t.nuits_disponibles).toBe(21)
        expect(t.nuits_vendues).toBe(10)
        expect(t.nuits_payees).toBe(7)
        expect(t.taux_occupation).toBeCloseTo(10 / 21)
        expect(t.taux_occupation_paye).toBeCloseTo(7 / 21)
        expect(t.cout_bloc).toBe(800)
        expect(t.cout_ameublement).toBe(200)
        expect(t.cout_navettes).toBe(3 * 40)
        expect(t.cout_total).toBe(1120)
        expect(t.marge_prevue).toBe(80)
        expect(t.marge_encaissee).toBe(-220)
        expect(t.navettes[0].jours).toEqual([
            { jour: '2027-01-07', capacite: 5, vendues: 2 },
            { jour: '2027-01-08', capacite: 5, vendues: 0 },
            { jour: '2027-01-09', capacite: 5, vendues: 0 },
        ])
    })

    it('offre vide : aucune division par zéro', () => {
        const c = cat()
        c.logements = []
        c.navettes = []
        const t = tableauDeBord(c, [])
        expect(t.taux_occupation).toBe(0)
        expect(t.marge_prevue).toBe(0)
    })
})

describe('exploitation', () => {
    it('liste des passagers d’un circuit pour un jour, réservations actives seulement', () => {
        const rs = [
            resa({ nom: 'Zoé', options: [ligneNavette(['2027-01-07'])] }),
            resa({ nom: 'Abel', options: [ligneNavette(['2027-01-07', '2027-01-08'])] }),
            resa({ nom: 'Annulé', statut: 'annulee', options: [ligneNavette(['2027-01-07'])] }),
            resa({ nom: 'Autre jour', options: [ligneNavette(['2027-01-09'])] }),
        ]
        expect(listePassagers(rs, 'nav1', '2027-01-07').map(r => r.nom)).toEqual(['Abel', 'Zoé'])
        expect(listePassagers(rs, 'nav1', '2027-01-03')).toEqual([])
    })

    it('signale une même unité attribuée à deux séjours qui se chevauchent', () => {
        const a = resa({ logement_id: 'lgA', date_arrivee: '2027-01-02', date_depart: '2027-01-07', unite_attribuee: 'B12' })
        const b = resa({ logement_id: 'lgA', date_arrivee: '2027-01-06', date_depart: '2027-01-09', unite_attribuee: 'b12, B13' })
        const c = resa({ logement_id: 'lgA', date_arrivee: '2027-01-07', date_depart: '2027-01-09', unite_attribuee: 'B11' })
        const d = resa({ logement_id: 'lgA', date_arrivee: '2027-01-07', date_depart: '2027-01-09', unite_attribuee: 'B12', statut: 'annulee' })
        expect([...conflitsAttribution([a, b, c, d])].sort()).toEqual([a.id, b.id].sort())
        // Départ le 07, arrivée le 07 : pas de chevauchement.
        const e = resa({ logement_id: 'lgA', date_arrivee: '2027-01-07', date_depart: '2027-01-09', unite_attribuee: 'B12' })
        expect(conflitsAttribution([a, e]).size).toBe(0)
    })
})

describe('export CSV', () => {
    it('neutralise les formules, garde les téléphones lisibles', () => {
        expect(celluleCsv('=HYPERLINK("x")')).toBe(`"'=HYPERLINK(""x"")"`)
        expect(celluleCsv('@SUM(A1)')).toBe(`'@SUM(A1)`)
        expect(celluleCsv('+cmd|calc')).toBe(`'+cmd|calc`)
        expect(celluleCsv('-2+3')).toBe(`'-2+3`)
        expect(celluleCsv('+229 01 23 45 67')).toBe('+229 01 23 45 67')
        expect(celluleCsv('a;b')).toBe('"a;b"')
        expect(celluleCsv(null)).toBe('')
        expect(celluleCsv(12)).toBe('12')
    })

    it('BOM UTF-8, séparateur « ; », fins de ligne CRLF', () => {
        const csv = versCsv(['Nom', 'Montant'], [['Éa', 10]])
        expect(csv.charCodeAt(0)).toBe(0xfeff)
        expect(csv.slice(1)).toBe('Nom;Montant\r\nÉa;10\r\n')
    })
})

describe('nettoyerChamps', () => {
    it('liste blanche : les colonnes inconnues sont ignorées', () => {
        const r = nettoyerChamps('forfaits', { libelle: 'A', date_arrivee: '2027-01-02', date_depart: '2027-01-04', id: 'x', cout_bloc: 9, evenement_id: 'y' }, false)
        expect(r).toEqual({ ok: true, valeur: { libelle: 'A', date_arrivee: '2027-01-02', date_depart: '2027-01-04' } })
    })

    it('champs requis à la création, pas à la mise à jour', () => {
        expect(erreur(nettoyerChamps('logements', { site: 'S' }, false))).toMatch(/Type de logement/)
        expect(nettoyerChamps('logements', { prix_nuit: '120.5' }, true)).toEqual({ ok: true, valeur: { prix_nuit: 120.5 } })
        expect(erreur(nettoyerChamps('logements', { site: '  ' }, true))).toMatch(/requis/)
    })

    it('refuse montants négatifs, entiers invalides, slug et choix hors liste', () => {
        // Critique 2 (point 10) : coût interne négatif, message sans jargon ; prix client négatif, « supérieur à 0 ».
        expect(erreur(nettoyerChamps('logements', { cout_bloc: -1 }, true))).toBe('Coût du bloc pour la période : saisissez un montant de 0 ou plus.')
        expect(erreur(nettoyerChamps('logements', { prix_nuit: -5 }, true))).toBe('Prix par nuit et par unité : saisissez un prix supérieur à 0.')
        expect(erreur(nettoyerChamps('logements', { nombre_unites: 1.5 }, true))).toMatch(/entier/)
        expect(erreur(nettoyerChamps('evenements', { slug: 'Vodun Days' }, true))).toMatch(/minuscules/)
        expect(erreur(nettoyerChamps('options', { type: 'helicoptere' }, true))).toMatch(/non permise/)
    })

    it('quantité maximale vide = sans limite ; listes et jours retypés', () => {
        expect(nettoyerChamps('options', { capacite: '' }, true)).toEqual({ ok: true, valeur: { capacite: null } })
        expect(nettoyerChamps('options', { capacite: '4' }, true)).toEqual({ ok: true, valeur: { capacite: 4 } })
        expect(nettoyerChamps('navettes', { horaires: '08:00 départ\n\n18:00 retour', jours: ['2027-01-08', '2027-01-07', '2027-01-08'] }, true))
            .toEqual({ ok: true, valeur: { horaires: ['08:00 départ', '18:00 retour'], jours: ['2027-01-07', '2027-01-08'] } })
        expect(erreur(nettoyerChamps('navettes', { jours: ['demain'] }, true))).toMatch(/date invalide/)
    })

    it('refuse des dates incohérentes', () => {
        expect(erreur(nettoyerChamps('evenements', { titre: 'T', slug: 't', devise: 'XOF', date_debut: '2027-01-09', date_fin: '2027-01-02' }, false))).toMatch(/dernier départ/)
        expect(erreur(nettoyerChamps('forfaits', { date_arrivee: '2027-01-04', date_depart: '2027-01-04' }, true))).toMatch(/départ doit suivre/)
    })
})

describe('validerContact', () => {
    it('exige un nom et un moyen de contact valide', () => {
        expect(erreur(validerContact({ email: 'a@b.co' }))).toMatch(/Nom requis/)
        expect(erreur(validerContact({ nom: 'A' }))).toMatch(/e-mail ou un téléphone/)
        expect(erreur(validerContact({ nom: 'A', email: 'pas-un-email' }))).toMatch(/e-mail invalide/)
        expect(erreur(validerContact({ nom: 'A', telephone: 'abc' }))).toMatch(/téléphone invalide/)
        expect(erreur(validerContact({ nom: 'A'.repeat(101), telephone: '+229 01 02 03 04' }))).toMatch(/trop long/)
        const ok = validerContact({ nom: ' Dossou ', email: 'A@B.CO', message: 'Bonjour' })
        expect(ok).toEqual({ ok: true, valeur: { nom: 'Dossou', prenom: '', email: 'a@b.co', telephone: '', pays: '', message_client: 'Bonjour' } })
    })
})
