// ══════════════════════════════════════════════════════════════
//  TESTS — « Retrouver ma réservation » (GET /api/sejours/reservation).
//
//  Base en mémoire (aucune base réelle) : la route doit répondre
//  seulement si le code ET l'e-mail correspondent, avec la même 404
//  pour un code inconnu et pour un mauvais e-mail, sans jamais renvoyer
//  de coût interne ni de donnée de l'équipe. Valeurs de test.
// ══════════════════════════════════════════════════════════════
import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.hoisted(() => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://exemple.supabase.co'
    process.env.SUPABASE_SERVICE_ROLE_KEY = 'cle-service-test'
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'cle-anon-test'
})

type Ligne = Record<string, unknown>
const base = vi.hoisted(() => ({ tables: {} as Record<string, Ligne[]> }))

function fauxClient() {
    return {
        from(table: string) {
            const filtres: ((l: Ligne) => boolean)[] = []
            let unique = false
            const executer = () => {
                const res = (base.tables[table] ?? []).filter(l => filtres.every(f => f(l)))
                return unique ? { data: res[0] ?? null, error: null } : { data: res, error: null }
            }
            const q: Record<string, unknown> = {
                select() { return q },
                eq(c: string, v: unknown) { filtres.push(l => l[c] === v); return q },
                maybeSingle() { unique = true; return q },
                then(ok: (v: unknown) => unknown, ko: (x: unknown) => unknown) { return Promise.resolve(executer()).then(ok, ko) },
            }
            return q
        },
    }
}
vi.mock('@/lib/supabase-serveur', () => ({ supabaseServeur: fauxClient() }))

import { GET as retrouver } from '@/app/api/sejours/reservation/route'

const EV = '11111111-1111-4111-8111-111111111111'
const LG = '22222222-2222-4222-8222-222222222222'
const NA = '44444444-4444-4444-8444-444444444444'
// Dates fixes : aucun chiffre aléatoire ne doit croiser la liste des fuites.
const futur = () => '2099-01-01T00:00:00.000Z'
const passe = () => '2000-01-01T00:00:00.000Z'

/** Un code par test : le plafond « par code » ne mélange pas les cas. */
let n = 0
const nouveauCode = () => `SEJ-${(0xA00000000000 + n++).toString(16).toUpperCase()}`

function semer(code: string, p: Ligne = {}) {
    base.tables = {
        sejour_evenements: [{
            id: EV, slug: 'vodun-days-2027', titre: 'Vodun Days 2027', lieu: 'Ouidah', date_debut: '2027-01-02', date_fin: '2027-01-09',
            publie: true, paiement_actif: true, delai_paiement_minutes: 30, telephone_permanence: '+229 00 00 00 00', conditions_annulation: '',
        }],
        sejour_logements: [{ id: LG, evenement_id: EV, type: 'T2', site: 'S1', temps_trajet: '', cout_bloc: 999, cout_ameublement: 888 }],
        sejour_navettes: [{ id: NA, evenement_id: EV, circuit: 'Résidence → Plage', transporteur: 'Transporteur secret', cout_jour: 777 }],
        sejour_reservations: [{
            id: 'resa-1', evenement_id: EV, code_qr: code, statut: 'attente_paiement', nom: 'Doe', prenom: 'Jane',
            email: 'jane@exemple.test', telephone: '+229 01 02 03 04', pays: 'France', personnes: 2, logement_id: LG, unites: 1,
            forfait_id: null, date_arrivee: '2027-01-02', date_depart: '2027-01-09', nuits: 7, prix_nuit: 100, montant_logement: 700,
            options: [{ option_id: 'o1', type: 'navette_jour', libelle: 'Navette', prix_unitaire: 10, quantite: 4, jours: ['2027-01-07', '2027-01-08'], navette_id: NA, total: 40 }],
            montant_total: 740, devise: 'XOF', order_id: 'commande-interne', unite_attribuee: 'B12', notes: 'note équipe',
            message_client: 'message privé', expire_le: futur(), created_at: '2026-12-02T10:00:00Z', ...p,
        }],
    }
}

let ip = 1
const appel = (code: string, email: string) => retrouver(new Request(
    `https://exemple.test/api/sejours/reservation?code=${encodeURIComponent(code)}&email=${encodeURIComponent(email)}`,
    { headers: { 'x-real-ip': `203.0.113.${ip++}` } },
))

beforeEach(() => { base.tables = {} })

describe('GET /api/sejours/reservation', () => {
    it('code et e-mail justes : statut, dates, logement, options, montant et échéance', async () => {
        const code = nouveauCode()
        semer(code)
        const res = await appel(code.toLowerCase(), '  Jane@Exemple.TEST ')
        expect(res.status).toBe(200)
        expect(res.headers.get('cache-control')).toBe('no-store')
        const j = await res.json()
        expect(j).toMatchObject({
            code, statut: 'attente_paiement', paiement_possible: true, personnes: 2,
            date_arrivee: '2027-01-02', date_depart: '2027-01-09', nuits: 7, montant_total: 740, devise: 'XOF',
            logement: { type: 'T2', site: 'S1', unites: 1 },
            occasion: { slug: 'vodun-days-2027', titre: 'Vodun Days 2027' },
        })
        expect(j.options).toEqual([{ libelle: 'Navette', type: 'navette_jour', quantite: 4, jours: ['2027-01-07', '2027-01-08'], total: 40, circuit: 'Résidence → Plage' }])
        expect(typeof j.echeance).toBe('string')
    })

    it('aucune donnée interne ni personnelle en trop dans la réponse', async () => {
        const code = nouveauCode()
        semer(code)
        const texte = await (await appel(code, 'jane@exemple.test')).text()
        for (const interdit of ['cout_bloc', 'cout_ameublement', 'cout_jour', 'transporteur', 'Transporteur secret', '999', '888', '777',
            'order_id', 'commande-interne', 'unite_attribuee', 'B12', 'notes', 'note équipe', 'message privé',
            'jane@exemple.test', 'Doe', '+229 01 02 03 04', 'resa-1', EV, LG, NA]) {
            expect(texte).not.toContain(interdit)
        }
    })

    it('mauvais e-mail : 404, même réponse qu’un code inconnu, aucune fuite', async () => {
        const code = nouveauCode()
        semer(code)
        const faux = await appel(code, 'autre@exemple.test')
        expect(faux.status).toBe(404)
        const corpsFaux = await faux.text()
        const inconnu = await appel(nouveauCode(), 'jane@exemple.test')
        expect(inconnu.status).toBe(404)
        expect(corpsFaux).toBe(await inconnu.text())
        for (const fuite of ['Vodun', 'T2', 'attente', '740', '2027']) expect(corpsFaux).not.toContain(fuite)
    })

    it('réservation sans e-mail (pré-réservation par téléphone) : 404', async () => {
        const code = nouveauCode()
        semer(code, { email: '' })
        expect((await appel(code, 'jane@exemple.test')).status).toBe(404)
    })

    it('code ou e-mail mal formés : 400 sans lecture de la base', async () => {
        semer(nouveauCode())
        expect((await appel('SEJ-123', 'jane@exemple.test')).status).toBe(400)
        expect((await appel(nouveauCode(), 'pas-un-email')).status).toBe(400)
        expect((await appel('', '')).status).toBe(400)
    })

    it('échéance passée ou paiement fermé : plus de relance proposée', async () => {
        const code = nouveauCode()
        semer(code, { expire_le: passe() })
        const j = await (await appel(code, 'jane@exemple.test')).json()
        expect(j).toMatchObject({ expiree: true, paiement_possible: false })

        const code2 = nouveauCode()
        semer(code2)
        base.tables.sejour_evenements[0].paiement_actif = false
        expect((await (await appel(code2, 'jane@exemple.test')).json()).paiement_possible).toBe(false)

        const code3 = nouveauCode()
        semer(code3, { statut: 'payee' })
        const payee = await (await appel(code3, 'jane@exemple.test')).json()
        expect(payee).toMatchObject({ statut: 'payee', paiement_possible: false, echeance: null })
    })

    it('essais d’e-mails sur un même code : plafonnés (429), même depuis plusieurs adresses IP', async () => {
        const code = nouveauCode()
        semer(code)
        const statuts: number[] = []
        for (let i = 0; i < 6; i++) statuts.push((await appel(code, `essai${i}@exemple.test`)).status)
        expect(statuts.slice(0, 5)).toEqual([404, 404, 404, 404, 404])
        expect(statuts[5]).toBe(429)
        // Le bon e-mail reste bloqué tant que le plafond court.
        expect((await appel(code, 'jane@exemple.test')).status).toBe(429)
    })
})
