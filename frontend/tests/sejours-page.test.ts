// ══════════════════════════════════════════════════════════════
//  TESTS — page « Séjours & navettes » : logique sans écran
//  (components/sejours/outils-sejours.ts). Valeurs de test, pas des tarifs.
// ══════════════════════════════════════════════════════════════
import { describe, it, expect } from 'vitest'
import {
    lireSelection, ecrireSelection, selectionDepart, normaliser, cartesLogement, trier, recommandation,
    appartementsNecessaires, minutesTrajet, besoinNavette, nuitsCalendrier, plageLibre, moisDe, etatJourNavette,
    fichierIcs, lienWhatsApp, numeroComplet, indicatifParLangue, devisDe, aUnChoix, erreursContact, type Offre, type Selection,
} from '@/components/sejours/outils-sejours'

const nuitsDe = (n: number, d = '2027-01-0') => Object.fromEntries(Array.from({ length: 7 }, (_, i) => [`${d}${i + 2}`, n]))
const joursDe = (n: number) => Object.fromEntries(Array.from({ length: 8 }, (_, i) => [`2027-01-0${i + 2}`, n]))

function offre(): Offre {
    return {
        evenement: {
            slug: 'vodun-days-2027', titre: 'Vodun Days 2027', lieu: 'Ouidah', date_debut: '2027-01-02', date_fin: '2027-01-09',
            preresa_active: true, paiement_actif: false, description: '', devise: 'XOF', nuits_a_la_carte: true,
            conditions_annulation: '', telephone_permanence: '+229 01 60 32 21 21',
        },
        logements: [
            { id: 'a1', site: 'Ouèdo', type: 'Appartement 2 chambres', description: '', capacite_personnes: 4, prix_nuit: 25000, equipements: [], photos: [], temps_trajet: '35 min', chambres: 2, salles_de_bain: 1, surface_m2: 65, restant_par_nuit: nuitsDe(8) },
            { id: 'a2', site: 'Ouidah', type: 'Appartement 3 chambres', description: '', capacite_personnes: 6, prix_nuit: 40000, equipements: [], photos: [], temps_trajet: 'Sur place', chambres: 3, salles_de_bain: 2, surface_m2: 90, restant_par_nuit: nuitsDe(2) },
            { id: 'a3', site: 'Pahou', type: 'Studio', description: '', capacite_personnes: 2, prix_nuit: 15000, equipements: [], photos: [], temps_trajet: '1 h 10', chambres: null, salles_de_bain: null, surface_m2: null, restant_par_nuit: nuitsDe(1) },
        ],
        forfaits: [
            { id: 'f1', libelle: 'Séjour complet', date_arrivee: '2027-01-02', date_depart: '2027-01-09', nuits: 7 },
            { id: 'f2', libelle: 'Temps forts', date_arrivee: '2027-01-06', date_depart: '2027-01-09', nuits: 3 },
        ],
        options: [
            { id: 'o1', type: 'navette_sejour', libelle: 'Pass navette séjour', description: '', prix: 15000, par_personne: true, inclut_navette: false, restant: null },
            { id: 'o2', type: 'transfert_aeroport', libelle: 'Transfert aéroport', description: '', prix: 20000, par_personne: false, inclut_navette: false, restant: 3 },
            { id: 'o3', type: 'navette_jour', libelle: 'Navette', description: '', prix: 3000, par_personne: true, inclut_navette: false, restant: null },
        ],
        navettes: [
            // Bus 1 (30 places) sur n1 ; Minibus 1 (18) + Minibus 2 (18, les 7 et 8) sur n2.
            { id: 'n1', circuit: 'Résidences → Ouidah', points_prise_en_charge: [], horaires: [], places_restantes_par_jour: joursDe(30), capacite_par_jour: joursDe(30) },
            {
                id: 'n2', circuit: 'Cotonou → Ouidah', points_prise_en_charge: [], horaires: [],
                places_restantes_par_jour: { ...joursDe(18), '2027-01-03': 3, '2027-01-04': 0, '2027-01-07': 36, '2027-01-08': 36 },
                capacite_par_jour: { ...joursDe(18), '2027-01-07': 36, '2027-01-08': 36 },
            },
        ],
    }
}

const sel = (p: Partial<Selection> = {}): Selection => ({ ...selectionDepart(offre()), ...p })

describe('lien partageable : l’état de la recherche vit dans l’adresse', () => {
    it('aller-retour complet', () => {
        const s = sel({ forfait: '', du: '2027-01-03', au: '2027-01-06', voyageurs: 5, logement: 'a1', options: ['o1', 'o2'], circuit: 'n2' })
        const q = ecrireSelection('vodun-days-2027', s)
        expect(q).toContain('occasion=vodun-days-2027')
        expect(lireSelection(new URLSearchParams(q))).toMatchObject({ mode: 'logement', forfait: '', du: '2027-01-03', au: '2027-01-06', voyageurs: 5, logement: 'a1', options: ['o1', 'o2'], circuit: 'n2' })
        const n = sel({ mode: 'navette', circuit: 'n2', jours: ['2027-01-08', '2027-01-07'] })
        expect(lireSelection(new URLSearchParams(ecrireSelection('x', n)))).toMatchObject({ mode: 'navette', circuit: 'n2', jours: ['2027-01-07', '2027-01-08'] })
    })

    it('valeurs hostiles ignorées (dates fausses, voyageurs hors bornes, identifiants piégés)', () => {
        const s = lireSelection(new URLSearchParams('mode=admin&du=2027-02-31&voyageurs=500&logement=<script>&jours=2027-01-07,abc'))
        expect(s.mode).toBeUndefined()
        expect(s.du).toBeUndefined()
        expect(s.voyageurs).toBe(20)
        expect(s.logement).toBe('')
        expect(s.jours).toEqual(['2027-01-07'])
    })
})

describe('places en direct : un choix devenu impossible est retiré et signalé', () => {
    it('appartement complet sur les dates : retiré avec son nom', () => {
        const o = offre()
        o.logements[1].restant_par_nuit['2027-01-05'] = 0
        const { selection, retraits } = normaliser(sel({ logement: 'a2' }), o)
        expect(selection.logement).toBe('')
        expect(retraits).toEqual([{ quoi: 'logement', libelle: 'Appartement 3 chambres' }])
    })

    it('groupe trop grand pour les unités restantes : retiré ; dates en cours de choix : gardé', () => {
        expect(normaliser(sel({ logement: 'a3', voyageurs: 3 }), offre()).selection.logement).toBe('')
        expect(normaliser(sel({ logement: 'a3', forfait: '', du: '2027-01-03', au: '' }), offre()).selection.logement).toBe('a3')
    })

    it('option épuisée et jour de navette complet : retirés', () => {
        const o = offre()
        o.options[1].restant = 0
        const r = normaliser(sel({ voyageurs: 4, options: ['o1', 'o2'], mode: 'navette', circuit: 'n2', jours: ['2027-01-03', '2027-01-04', '2027-01-07'] }), o)
        expect(r.selection.options).toEqual(['o1'])
        expect(r.selection.jours).toEqual(['2027-01-07'])
        expect(r.retraits.map(x => x.quoi)).toEqual(['option', 'jour', 'jour'])
    })

    it('identifiants inconnus et dates hors période : corrigés sans bruit', () => {
        const r = normaliser(sel({ logement: 'zz', circuit: 'zz', forfait: '', du: '2026-01-01', au: '2026-01-05' }), offre())
        expect(r.selection).toMatchObject({ logement: '', circuit: '', du: '2027-01-02', au: '2027-01-09' })
        expect(r.retraits).toEqual([])
    })
})

describe('résultats : totaux, tri, recommandation', () => {
    it('unités, places restantes et total pour le groupe', () => {
        const c = cartesLogement(offre(), sel({ voyageurs: 5 }))
        expect(c.find(x => x.id === 'a1')).toMatchObject({ unites: 2, restant: 8, dispo: true, total: 7 * 2 * 25000 })
        expect(c.find(x => x.id === 'a3')).toMatchObject({ unites: 3, dispo: false })
        expect(appartementsNecessaires(offre(), 5)).toBe(1)
        expect(appartementsNecessaires(offre(), 13)).toBe(3)
    })

    it('meilleur choix = disponible au total le plus bas ; aucun badge s’il n’y a qu’un disponible', () => {
        expect(recommandation(cartesLogement(offre(), sel({ voyageurs: 2 })))?.id).toBe('a3')
        // 5 voyageurs : un 3 chambres (280 000) coûte moins que deux 2 chambres (350 000).
        expect(recommandation(cartesLogement(offre(), sel({ voyageurs: 5 })))?.id).toBe('a2')
        expect(recommandation(cartesLogement(offre(), sel({ voyageurs: 13 })))).toBeNull()
    })

    it('tri par prix, trajet, places ; disponibles toujours en tête', () => {
        const c = cartesLogement(offre(), sel({ voyageurs: 3 }))
        expect(trier(c, 'prix').map(x => x.id)).toEqual(['a1', 'a2', 'a3'])
        expect(trier(c, 'trajet').map(x => x.id)).toEqual(['a2', 'a1', 'a3'])
        expect(trier(c, 'places').map(x => x.id)).toEqual(['a1', 'a2', 'a3'])
    })

    it('temps de trajet lu dans le texte saisi ; navette proposée hors « sur place »', () => {
        expect([minutesTrajet('Sur place'), minutesTrajet('25 min'), minutesTrajet('1 h 10'), minutesTrajet('2h'), minutesTrajet('Trajet [à mesurer]')])
            .toEqual([0, 25, 70, 120, Number.POSITIVE_INFINITY])
        expect([besoinNavette('Sur place'), besoinNavette(''), besoinNavette('35 min')]).toEqual([false, false, true])
    })

    it('prix identique au moteur du serveur (2 appartements de 4 pour 5, pass navette par personne)', () => {
        const d = devisDe(sel({ voyageurs: 5, logement: 'a1', options: ['o1'], circuit: 'n1' }), offre())
        expect(d.ok && d.valeur.montant_total).toBe(7 * 2 * 25000 + 5 * 15000)
        expect(aUnChoix(sel())).toBe(false)
        expect(aUnChoix(sel({ jours: ['2027-01-07'] }))).toBe(true)
    })
})

describe('calendrier de disponibilité', () => {
    it('appartements libres et prix le plus bas par nuit ; nuit complète repérée', () => {
        const o = offre()
        for (const l of o.logements) l.restant_par_nuit['2027-01-05'] = 0
        o.logements[2].restant_par_nuit['2027-01-03'] = 0
        const n = nuitsCalendrier(o)
        expect(Object.keys(n)).toHaveLength(7)
        expect(n['2027-01-02']).toEqual({ restant: 11, prixMin: 15000 })
        expect(n['2027-01-03']).toEqual({ restant: 10, prixMin: 25000 })
        expect(n['2027-01-05']).toEqual({ restant: 0, prixMin: null })
        expect(plageLibre(n, '2027-01-02', '2027-01-05')).toBe(true)
        expect(plageLibre(n, '2027-01-04', '2027-01-07')).toBe(false)
        expect(plageLibre(n, '2027-01-06', '2027-01-06')).toBe(false)
    })

    it('mois affichés, semaines du lundi au dimanche', () => {
        const m = moisDe('2027-01-02', '2027-01-09')
        expect(m).toHaveLength(1)
        expect(m[0].semaines[0]).toEqual([null, null, null, null, '2027-01-01', '2027-01-02', '2027-01-03'])
        expect(moisDe('2026-12-28', '2027-01-05').map(x => x.cle)).toEqual(['2026-12', '2027-01'])
    })
})

describe('navette : places sur la capacité des bus', () => {
    it('presque complet à 20 % ou moins, complet à 0', () => {
        expect(etatJourNavette(30, 30)).toBe('libre')
        expect(etatJourNavette(7, 36)).toBe('presque')
        expect(etatJourNavette(4, 18)).toBe('libre')
        expect(etatJourNavette(3, 18)).toBe('presque')
        expect(etatJourNavette(0, 18)).toBe('complet')
        expect(etatJourNavette(5)).toBe('libre')
    })
})

describe('coordonnées : validation au fil de la saisie', () => {
    const ok = { prenom: 'Awa', nom: 'Houngbo', email: 'awa@exemple.test', indicatif: '+33', telephone: '06 12 34 56 78', pays: 'France', message: '' }
    it('contact complet : aucune erreur ; nom et e-mail obligatoires ; formats contrôlés', () => {
        expect(erreursContact(ok)).toEqual({})
        expect(Object.keys(erreursContact({ ...ok, nom: ' ', email: '' }))).toEqual(['nom', 'email'])
        expect(erreursContact({ ...ok, email: 'awa@' }).email).toMatch(/incomplète/)
        expect(erreursContact({ ...ok, telephone: 'abc' }).telephone).toMatch(/invalide/)
        expect(erreursContact({ ...ok, telephone: '' })).toEqual({})
        expect(erreursContact({ ...ok, message: 'x'.repeat(2001) }).message).toMatch(/trop long/)
    })
})

describe('après la réservation', () => {
    it('fichier agenda : journée entière, départ exclu, texte échappé, lignes ≤ 75 octets', () => {
        const ics = fichierIcs({
            code: 'SEJ-0123456789AB', titre: 'Séjour Vodun Days 2027, Ouidah', lieu: 'Ouidah; Bénin', debut: '2027-01-02', fin: '2027-01-09',
            description: 'Code SEJ-0123456789AB\nAppartement 2 chambres', url: 'https://www.retourgagnantbenin.bj/services/sejours', maintenant: new Date('2026-12-02T10:00:00Z'),
        })
        expect(ics).toContain('DTSTART;VALUE=DATE:20270102\r\n')
        expect(ics).toContain('DTEND;VALUE=DATE:20270109\r\n')
        expect(ics).toContain('UID:SEJ-0123456789AB@retourgagnantbenin.bj')
        expect(ics).toContain('SUMMARY:Séjour Vodun Days 2027\\, Ouidah')
        expect(ics).toContain('LOCATION:Ouidah\\; Bénin')
        expect(ics).toContain('DTSTAMP:20261202T100000Z')
        expect(ics.endsWith('END:VCALENDAR\r\n')).toBe(true)
        for (const l of ics.split('\r\n')) expect(new TextEncoder().encode(l).length).toBeLessThanOrEqual(75)
    })

    it('WhatsApp, indicatif selon la langue, numéro complet', () => {
        expect(lienWhatsApp('+229 01 60 32 21 21', 'Code SEJ-1')).toBe('https://wa.me/2290160322121?text=Code%20SEJ-1')
        expect(lienWhatsApp('', 'Bonjour')).toBe('https://wa.me/?text=Bonjour')
        expect([indicatifParLangue('fr'), indicatifParLangue('en'), indicatifParLangue('ht'), indicatifParLangue('xx')]).toEqual(['+33', '+1', '+509', '+229'])
        expect(numeroComplet('+33', '06 12 34 56 78')).toBe('+33 06 12 34 56 78')
        expect(numeroComplet('+33', '+229 01 60 00 00 00')).toBe('+229 01 60 00 00 00')
        expect(numeroComplet('+33', '0033612345678')).toBe('+33612345678')
        expect(numeroComplet('+33', '  ')).toBe('')
    })
})
