// ══════════════════════════════════════════════════════════════
//  TESTS — scanner terrain (04/12) : arrivées au logement, montée en
//  double avec le premier scan, billets « par » la session, verdicts.
//
//  Aucune base, aucun réseau réels : Supabase est remplacé par une petite
//  base en mémoire (filtres eq/in, contraintes d'unicité). Valeurs de test.
// ══════════════════════════════════════════════════════════════
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { NextRequest } from 'next/server'

vi.hoisted(() => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://exemple.supabase.co'
    process.env.SUPABASE_SERVICE_ROLE_KEY = 'cle-service-test'
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'cle-anon-test'
    process.env.TICKET_HMAC_SECRET = 'secret-de-test-terrain'
})

type Ligne = Record<string, unknown>
const base = vi.hoisted(() => ({ tables: {} as Record<string, Ligne[]> }))
const UNIQUES: Record<string, string[][]> = {
    sejour_arrivees: [['reservation_id']],
    sejour_montees: [['reservation_id', 'passager', 'navette_id', 'jour', 'depart_id']],
}

function fauxClient() {
    return {
        from(table: string) {
            const e = {
                op: null as null | 'select' | 'insert' | 'update',
                valeurs: null as unknown,
                filtres: [] as ((l: Ligne) => boolean)[],
                unique: null as null | 'single' | 'maybe',
                retour: false,
                limite: undefined as number | undefined,
            }
            const lignes = () => (base.tables[table] ??= [])
            const filtrer = () => lignes().filter(l => e.filtres.every(f => f(l)))
            const executer = () => {
                let res: Ligne[] = []
                if (e.op === 'select' || e.op === null) res = filtrer()
                else if (e.op === 'insert') {
                    for (const v of (Array.isArray(e.valeurs) ? e.valeurs : [e.valeurs]) as Ligne[]) {
                        if ((UNIQUES[table] ?? []).some(cles => lignes().some(l => cles.every(c => (l[c] ?? null) === (v[c] ?? null))))) {
                            return { data: null, error: { code: '23505', message: 'duplicate key' } }
                        }
                        const l = { id: crypto.randomUUID(), created_at: new Date().toISOString(), ...v }
                        lignes().push(l)
                        res.push(l)
                    }
                } else if (e.op === 'update') {
                    res = filtrer()
                    for (const l of res) Object.assign(l, e.valeurs as Ligne)
                }
                if (e.limite !== undefined) res = res.slice(0, e.limite)
                if (e.op !== 'select' && e.op !== null && !e.retour) return { data: null, error: null }
                if (e.unique === 'single') return res[0] ? { data: res[0], error: null } : { data: null, error: { code: 'PGRST116', message: 'aucune ligne' } }
                if (e.unique === 'maybe') return { data: res[0] ?? null, error: null }
                return { data: res, error: null }
            }
            const q: Record<string, unknown> = {
                select() { if (e.op === null) e.op = 'select'; else e.retour = true; return q },
                insert(v: unknown) { e.op = 'insert'; e.valeurs = v; return q },
                update(v: unknown) { e.op = 'update'; e.valeurs = v; return q },
                eq(c: string, v: unknown) { e.filtres.push(l => l[c] === v); return q },
                in(c: string, vs: unknown[]) { e.filtres.push(l => vs.includes(l[c])); return q },
                order() { return q },
                limit(n: number) { e.limite = n; return q },
                single() { e.unique = 'single'; return q },
                maybeSingle() { e.unique = 'maybe'; return q },
                then(ok: (v: unknown) => unknown, ko: (x: unknown) => unknown) { return Promise.resolve(executer()).then(ok, ko) },
            }
            return q
        },
    }
}

vi.mock('@supabase/supabase-js', () => ({ createClient: () => fauxClient() }))
vi.mock('@/lib/supabase-serveur', () => ({ supabaseServeur: fauxClient() }))

const auth = vi.hoisted(() => ({ role: 'agent' as null | 'agent' | 'admin', id: 'agent-1' }))
vi.mock('@/lib/api-auth', async () => {
    const { NextResponse } = await import('next/server')
    return {
        verifyApiAuth: async () => auth.role
            ? { authenticated: true, userId: auth.id, role: auth.role }
            : { authenticated: false, error: NextResponse.json({ error: 'Non authentifié' }, { status: 401 }) },
    }
})

import { arriveesDuJour, controlerArrivee, decalerDate, jourArrivee, jourBenin, type SejourReservation } from '@/lib/sejours'
import { signerPass } from '@/lib/sejours-paiement'
import { POST as arrivee, GET as listeArrivees } from '@/app/api/agent/sejours/arrivees/route'
import { POST as valider } from '@/app/api/agent/sejours/valider/route'
import { POST as validerBillet } from '@/app/api/events/[id]/validate/route'
import {
    cibleParDefaut, correspond, extraireCode, lienWhatsApp, lireReponse, premierScan, urlValidation, verdictReseau, type Cible,
} from '@/components/agent/scanner-outils'

const EV = '11111111-1111-4111-8111-111111111111'
const LG = '22222222-2222-4222-8222-222222222222'
const NA = '44444444-4444-4444-8444-444444444444'
const RESA = '77777777-7777-4777-8777-777777777777'
const CODE = 'SEJ-0123456789AB'
const J = jourBenin()

function semer(r: Partial<SejourReservation> = {}) {
    base.tables = {
        user_profiles: [{ id: 'agent-1', full_name: 'Awa Essai', role: 'agent' }, { id: 'agent-2', full_name: 'Koffi Essai', role: 'agent' }],
        sejour_logements: [{ id: LG, evenement_id: EV, site: 'Ouidah', type: 'T2' }],
        sejour_navettes: [{ id: NA, evenement_id: EV, circuit: 'Cotonou → Ouidah' }],
        sejour_departs: [],
        sejour_arrivees: [],
        sejour_montees: [],
        sejour_reservations: [{
            id: RESA, evenement_id: EV, code_qr: CODE, statut: 'payee', nom: 'Doe', prenom: 'Jane', telephone: '+229 01 00 00 00',
            personnes: 3, logement_id: LG, unite_attribuee: 'B12', date_arrivee: J, date_depart: decalerDate(J, 3), journees: null,
            options: [{ option_id: 'o', type: 'navette_jour', libelle: 'Navette', prix_unitaire: 0, quantite: 1, jours: [J], navette_id: NA, total: 0 }],
            ...r,
        }],
    }
}

const requete = (url: string, corps?: unknown) => new NextRequest(`https://exemple.test${url}`, corps === undefined
    ? { method: 'GET' }
    : { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(corps) })
const URL_ARRIVEE = `/api/agent/sejours/arrivees?evenement_id=${EV}`

beforeEach(() => {
    semer()
    auth.role = 'agent'
    auth.id = 'agent-1'
})

describe('POST /api/agent/sejours/arrivees', () => {
    it('lecture : la réservation sans rien écrire, puis arrivée valide enregistrée', async () => {
        const lu = await arrivee(requete(URL_ARRIVEE, { ticket_code: signerPass(CODE, 1) }))
        expect(lu.status).toBe(200)
        const j = await lu.json()
        expect(j).toMatchObject({ valid: true, a_confirmer: true, fiche: { nom: 'Jane Doe', statut: 'payee', personnes: 3, logement: 'Ouidah · T2', unite: 'B12' } })
        expect(j.fiche.trajets).toEqual([`Cotonou → Ouidah · ${new Date(`${J}T00:00:00Z`).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', timeZone: 'UTC' })}`])
        expect(base.tables.sejour_arrivees).toHaveLength(0)

        const ok = await arrivee(requete(URL_ARRIVEE, { ticket_code: signerPass(CODE, 2), enregistrer: true, personnes: 2 }))
        expect(ok.status).toBe(200)
        expect(await ok.json()).toMatchObject({ valid: true, enregistree: true, personnes: 2 })
        expect(base.tables.sejour_arrivees).toHaveLength(1)
        expect(base.tables.sejour_arrivees[0]).toMatchObject({ evenement_id: EV, reservation_id: RESA, jour: J, personnes: 2, agent: 'agent-1' })
    })

    it('personnes hors bornes : toute la réservation', async () => {
        await arrivee(requete(URL_ARRIVEE, { ticket_code: signerPass(CODE, 1), enregistrer: true, personnes: 9 }))
        expect(base.tables.sejour_arrivees[0].personnes).toBe(3)
    })

    it('arrivée en double : 409, heure et agent du premier scan, une seule ligne', async () => {
        await arrivee(requete(URL_ARRIVEE, { ticket_code: signerPass(CODE, 1), enregistrer: true }))
        auth.id = 'agent-2'
        const r = await arrivee(requete(URL_ARRIVEE, { ticket_code: signerPass(CODE, 3), enregistrer: true }))
        expect(r.status).toBe(409)
        const j = await r.json()
        expect(j).toMatchObject({ valid: false, already_used: true, premier: { par: 'Awa Essai' } })
        expect(j.error).toMatch(/^Déjà arrivé le .+ à \d\d:\d\d par Awa Essai\.$/)
        expect(base.tables.sejour_arrivees).toHaveLength(1)
        // La simple lecture le dit aussi, avant tout bouton.
        expect((await arrivee(requete(URL_ARRIVEE, { ticket_code: signerPass(CODE, 1) }))).status).toBe(409)
    })

    it('réservation non payée : refusée, rien d’écrit', async () => {
        semer({ statut: 'attente_paiement' })
        const r = await arrivee(requete(URL_ARRIVEE, { ticket_code: signerPass(CODE, 1), enregistrer: true }))
        expect(r.status).toBe(403)
        expect((await r.json()).error).toBe('Réservation non payée : arrivée refusée.')
        expect(base.tables.sejour_arrivees).toHaveLength(0)
    })

    it('la veille : acceptée avec un avertissement ; plus tôt ou après le séjour : refusée', async () => {
        semer({ date_arrivee: decalerDate(J, 1), date_depart: decalerDate(J, 4) })
        const veille = await arrivee(requete(URL_ARRIVEE, { ticket_code: signerPass(CODE, 1), enregistrer: true }))
        expect(veille.status).toBe(200)
        expect((await veille.json()).avertissement).toMatch(/^En avance d’un jour : arrivée prévue le /)

        semer({ date_arrivee: decalerDate(J, 2), date_depart: decalerDate(J, 4) })
        const tot = await arrivee(requete(URL_ARRIVEE, { ticket_code: signerPass(CODE, 1), enregistrer: true }))
        expect(tot.status).toBe(403)
        expect((await tot.json()).error).toMatch(/trop tôt/)

        semer({ date_arrivee: decalerDate(J, -3), date_depart: J })
        const fini = await arrivee(requete(URL_ARRIVEE, { ticket_code: signerPass(CODE, 1), enregistrer: true }))
        expect(fini.status).toBe(403)
        expect((await fini.json()).error).toMatch(/^Séjour terminé : départ le /)
        expect(base.tables.sejour_arrivees).toHaveLength(0)
    })

    it('code inconnu : signature fausse (403) ou réservation absente (404)', async () => {
        const faux = signerPass(CODE, 1).replace(/.$/, c => (c === 'A' ? 'B' : 'A'))
        expect((await arrivee(requete(URL_ARRIVEE, { ticket_code: faux }))).status).toBe(403)
        expect((await arrivee(requete(URL_ARRIVEE, { ticket_code: signerPass('SEJ-FFFFFFFFFFFF', 1) }))).status).toBe(404)
        expect((await arrivee(requete(URL_ARRIVEE, { ticket_code: 'n’importe quoi' }))).status).toBe(403)
    })

    it('autre événement, sans logement : refusées', async () => {
        const autre = await arrivee(requete(`/api/agent/sejours/arrivees?evenement_id=99999999-9999-4999-8999-999999999999`, { ticket_code: signerPass(CODE, 1), enregistrer: true }))
        expect(autre.status).toBe(403)
        semer({ logement_id: null })
        expect((await arrivee(requete(URL_ARRIVEE, { ticket_code: signerPass(CODE, 1), enregistrer: true }))).status).toBe(403)
        expect(base.tables.sejour_arrivees).toHaveLength(0)
    })

    it('route refusée sans session agent (401), rien d’écrit', async () => {
        auth.role = null
        expect((await arrivee(requete(URL_ARRIVEE, { ticket_code: signerPass(CODE, 1), enregistrer: true }))).status).toBe(401)
        expect((await listeArrivees(requete(URL_ARRIVEE))).status).toBe(401)
        expect(base.tables.sejour_arrivees).toHaveLength(0)
    })

    it('GET : arrivées de l’événement avec le nom de l’agent', async () => {
        await arrivee(requete(URL_ARRIVEE, { ticket_code: signerPass(CODE, 1), enregistrer: true }))
        const r = await listeArrivees(requete(URL_ARRIVEE))
        expect(r.status).toBe(200)
        expect((await r.json()).arrivees).toMatchObject([{ reservation_id: RESA, jour: J, personnes: 3, par: 'Awa Essai' }])
    })
})

describe('POST /api/agent/sejours/valider : montée en double', () => {
    it('409 avec l’heure et l’agent du premier scan', async () => {
        const url = `/api/agent/sejours/valider?evenement_id=${EV}&navette_id=${NA}`
        expect((await valider(requete(url, { ticket_code: signerPass(CODE, 1) }))).status).toBe(200)
        auth.id = 'agent-2'
        const r = await valider(requete(url, { ticket_code: signerPass(CODE, 1) }))
        expect(r.status).toBe(409)
        const j = await r.json()
        expect(j).toMatchObject({ already_used: true, premier: { par: 'Awa Essai' }, nom: 'Jane Doe', passager: 1, personnes: 3 })
        expect(j.error).toMatch(/déjà monté aujourd’hui sur ce circuit à \d\d:\d\d par Awa Essai\.$/)
    })
})

describe('POST /api/events/[id]/validate : « par » vient de la session', () => {
    const EVT = 'e5a10000-0000-4000-8000-000000000001'
    beforeEach(() => {
        base.tables.event_tickets = [{ id: 't1', event_id: EVT, ticket_code: 'RGB-ESSA-00000001', is_used: false, used_at: null, used_by: null }]
    })
    const scanner = (corps: unknown) => validerBillet(requete(`/api/events/${EVT}/validate`, corps), { params: Promise.resolve({ id: EVT }) })

    it('le nom envoyé par le navigateur est ignoré', async () => {
        expect((await scanner({ ticket_code: 'RGB-ESSA-00000001', validated_by: 'Quelqu’un d’autre' })).status).toBe(200)
        expect(base.tables.event_tickets[0]).toMatchObject({ is_used: true, used_by: 'Awa Essai' })
        const r = await scanner({ ticket_code: 'RGB-ESSA-00000001' })
        expect(r.status).toBe(409)
        expect(await r.json()).toMatchObject({ already_used: true, premier: { par: 'Awa Essai' } })
    })
})

describe('controlerArrivee, jourArrivee, arriveesDuJour (logique pure)', () => {
    const r = (x: Partial<SejourReservation>) => ({
        id: 'r', evenement_id: EV, statut: 'payee' as const, logement_id: LG, date_arrivee: '2027-01-02', date_depart: '2027-01-05', journees: null, nom: 'A', ...x,
    })
    it('journées : la première journée est le jour d’arrivée, le lendemain de la dernière est la fin', () => {
        expect(jourArrivee(r({ journees: ['2027-01-04', '2027-01-03'] }))).toBe('2027-01-03')
        expect(controlerArrivee(r({ journees: ['2027-01-03'] }), EV, '2027-01-03')).toEqual({ ok: true, avertissement: '' })
        expect(controlerArrivee(r({ journees: ['2027-01-03'] }), EV, '2027-01-04')).toMatchObject({ ok: false })
    })
    it('arrivées du jour : attendus, arrivés, manquants d’abord', () => {
        const liste = [r({ id: 'a', nom: 'Zed' }), r({ id: 'b', nom: 'Abe' }), r({ id: 'c', nom: 'Non payée', statut: 'attente_paiement' }), r({ id: 'd', nom: 'Tôt', date_arrivee: '2027-01-03' })]
        const arrivees = [{ id: '1', reservation_id: 'b', jour: '2027-01-02', personnes: 1, created_at: '', par: '' }, { id: '2', reservation_id: 'd', jour: '2027-01-02', personnes: 1, created_at: '', par: '' }]
        const j = arriveesDuJour(liste, arrivees, '2027-01-02')
        expect(j.attendus).toBe(3)
        expect(j.arrives).toBe(2)
        expect(j.lignes.map(l => l.reservation.id)).toEqual(['a', 'b', 'd'])
    })
})

describe('scanner-outils', () => {
    const ev: Cible = { type: 'evenement', id: 'e', titre: 'Gala', heure: '19:00' }
    const d = (heure: string): Cible => ({ type: 'navette', evenement_id: 'x', evenement_titre: 'X', navette_id: 'n', circuit: 'C', depart_id: heure, heure, sens: 'Aller' })
    const acc: Cible = { type: 'accueil', evenement_id: 'x', evenement_titre: 'X', heure: '' }

    it('cible par défaut : la prochaine de la journée, sinon la dernière ; jamais l’accueil d’office', () => {
        expect(cibleParDefaut([acc, d('06:00'), ev, d('12:00')], '10:30')).toEqual(d('12:00'))
        expect(cibleParDefaut([acc, d('06:00'), ev], '20:00')).toEqual(ev)
        expect(cibleParDefaut([acc], '20:00')).toEqual(acc)
        expect(cibleParDefaut([], '20:00')).toBeNull()
    })
    it('URL de validation par cible', () => {
        expect(urlValidation(ev)).toBe('/api/events/e/validate')
        expect(urlValidation(d('06:00'))).toBe('/api/agent/sejours/valider?evenement_id=x&navette_id=n&depart_id=06%3A00')
        expect(urlValidation(acc)).toBe('/api/agent/sejours/arrivees?evenement_id=x')
    })
    it('verdicts : valide, déjà, refus, session expirée, réseau', () => {
        expect(lireReponse('montee', 200, { valid: true, nom: 'Jane Doe', passager: 2, personnes: 4 }, 'C')).toMatchObject({ etat: 'ok', titre: 'VALIDE', nom: 'Jane Doe', ligne: 'Passager 2 / 4' })
        const deja = lireReponse('entree', 409, { already_used: true, premier: { le: '2026-12-04T16:42:00Z', par: 'Koffi' } }, 'C')
        expect(deja).toMatchObject({ etat: 'deja', titre: 'DÉJÀ SCANNÉ', detail: 'Premier scan le 4 déc. à 17:42 par Koffi.' })
        expect(lireReponse('accueil', 403, { error: 'Réservation non payée : arrivée refusée.' }, 'C')).toMatchObject({ etat: 'refus', titre: 'REFUSÉ', detail: 'Réservation non payée : arrivée refusée.' })
        expect(lireReponse('accueil', 200, { valid: true, a_confirmer: true, fiche: { nom: 'Jane', personnes: 3 } }, 'C')).toMatchObject({ etat: 'confirmer', ligne: '3 personnes' })
        expect(lireReponse('montee', 401, {}, 'C').detail).toBe('Session expirée : reconnectez-vous.')
        expect(verdictReseau('C')).toMatchObject({ etat: 'reseau', titre: 'PAS DE RÉSEAU' })
        expect(premierScan(null)).toBe('')
    })
    it('codes, WhatsApp, recherche', () => {
        expect(extraireCode(' rgb-essa-1 ')).toBe('RGB-ESSA-1')
        expect(extraireCode('{"ticket_code":"RGB-X"}')).toBe('RGB-X')
        expect(lienWhatsApp('+229 01 97 00 00 00')).toBe('https://wa.me/2290197000000')
        expect(lienWhatsApp('01 97 00 00 00')).toBe('https://wa.me/2290197000000')
        expect(lienWhatsApp('0033 6 12 34 56 78')).toBe('https://wa.me/33612345678')
        expect(lienWhatsApp('')).toBeNull()
        expect(correspond('sena', 'Sènan Fictif')).toBe(true)
        expect(correspond('a00000000006', 'X', 'SEJ-A00000000006')).toBe(true)
        expect(correspond('Bello', 'Afiwa Test', 'SEJ-A00000000001')).toBe(false)
        expect(correspond('', 'X')).toBe(true)
    })
})
