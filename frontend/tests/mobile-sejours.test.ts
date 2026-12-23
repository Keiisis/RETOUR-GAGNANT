// ══════════════════════════════════════════════════════════════
//  TESTS — APPLICATION MOBILE : « Séjours & navettes ».
//
//    · POST /api/mobile/sejours : devis serveur (calculerDevis), sans
//      réservation ; montants envoyés par le téléphone ignorés ; navette
//      complète refusée ; sans jeton, 401.
//    · Parcours payant de l'app : devis, réservation par la route du site,
//      paiement Kkiapay inférieur au montant refusé par /api/checkout/verify,
//      paiement exact accepté, QR servis à l'app.
//    · GET /api/mobile/sejours : réservations du compte seulement.
//
//  Aucune base, aucun réseau, aucun e-mail réels : Supabase est remplacé par
//  une base en mémoire, `fetch` par une réponse Kkiapay simulée, `sendEmail`
//  par un enregistreur. Variables d'environnement factices posées ici (aucun
//  fichier .env lu). Prix et capacités : valeurs de test, pas des tarifs.
// ══════════════════════════════════════════════════════════════
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { NextRequest } from 'next/server'

vi.hoisted(() => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://exemple.supabase.co'
    process.env.SUPABASE_SERVICE_ROLE_KEY = 'cle-service-test'
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'cle-anon-test'
    process.env.TICKET_HMAC_SECRET = 'secret-de-test-sejours-mobile'
})

// ─── Base en mémoire ──────────────────────────────────────────

type Ligne = Record<string, unknown>
type Erreur = { code?: string; message: string }
const base = vi.hoisted(() => ({ tables: {} as Record<string, Ligne[]> }))
const UNIQUES: Record<string, string[][]> = {
    sejour_reservations: [['code_qr'], ['order_id']],
    sejour_verrous: [['evenement_id']],
}

function fauxClient() {
    return {
        from(table: string) {
            const e = {
                op: null as null | 'select' | 'insert' | 'update' | 'delete' | 'upsert',
                valeurs: null as unknown,
                filtres: [] as ((l: Ligne) => boolean)[],
                unique: null as null | 'single' | 'maybe',
                retour: false,
                limite: undefined as number | undefined,
                conflit: '' as string,
                ignorer: false,
            }
            const lignes = () => (base.tables[table] ??= [])
            const filtrer = () => lignes().filter(l => e.filtres.every(f => f(l)))
            const executer = (): { data: unknown; error: Erreur | null } => {
                let res: Ligne[] = []
                if (e.op === 'select' || e.op === null) {
                    res = filtrer()
                } else if (e.op === 'insert' || e.op === 'upsert') {
                    for (const v of (Array.isArray(e.valeurs) ? e.valeurs : [e.valeurs]) as Ligne[]) {
                        if (e.op === 'upsert' && e.ignorer && lignes().some(l => l[e.conflit] === v[e.conflit])) continue
                        const doublon = (UNIQUES[table] ?? []).some(cles =>
                            cles.every(c => v[c] != null) && lignes().some(l => cles.every(c => l[c] === v[c])))
                        if (doublon) return { data: null, error: { code: '23505', message: 'duplicate key' } }
                        const l = { id: crypto.randomUUID(), created_at: new Date().toISOString(), ...v }
                        lignes().push(l)
                        res.push(l)
                    }
                } else if (e.op === 'update') {
                    res = filtrer()
                    for (const l of res) Object.assign(l, e.valeurs as Ligne)
                } else if (e.op === 'delete') {
                    res = filtrer()
                    base.tables[table] = lignes().filter(l => !res.includes(l))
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
                upsert(v: unknown, o?: { onConflict?: string; ignoreDuplicates?: boolean }) {
                    e.op = 'upsert'; e.valeurs = v; e.conflit = o?.onConflict ?? 'id'; e.ignorer = !!o?.ignoreDuplicates; return q
                },
                delete() { e.op = 'delete'; return q },
                eq(c: string, v: unknown) { e.filtres.push(l => l[c] === v); return q },
                neq(c: string, v: unknown) { e.filtres.push(l => l[c] !== v); return q },
                lt(c: string, v: unknown) { e.filtres.push(l => String(l[c]) < String(v)); return q },
                in(c: string, vs: unknown[]) { e.filtres.push(l => vs.includes(l[c])); return q },
                ilike(c: string, motif: string) {
                    const re = new RegExp(`^${motif.replace(/\\([\\%_])/g, '$1').replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i')
                    e.filtres.push(l => re.test(String(l[c] ?? ''))); return q
                },
                or() { return q },
                order() { return q },
                limit(n: number) { e.limite = n; return q },
                single() { e.unique = 'single'; return q },
                maybeSingle() { e.unique = 'maybe'; return q },
                then(ok: (v: unknown) => unknown, ko: (x: unknown) => unknown) { return Promise.resolve(executer()).then(ok, ko) },
            }
            return q
        },
        async rpc() { return { data: null, error: null } },
        // Comptes d'authentification (e-mail vérifié par Supabase Auth).
        auth: {
            admin: {
                getUserById: async (id: string) => {
                    const u = (base.tables.auth_users ?? []).find(x => x.id === id)
                    return { data: { user: u ? { id, email: u.email } : null }, error: null }
                },
            },
        },
    }
}

vi.mock('@supabase/supabase-js', () => ({ createClient: () => fauxClient() }))
vi.mock('@/lib/supabase-serveur', () => ({ supabaseServeur: fauxClient() }))

// ─── Effets de bord simulés ───────────────────────────────────

vi.mock('@/lib/mobile-auth', async (original) => ({
    ...(await original<typeof import('@/lib/mobile-auth')>()),
    getMobileUserId: async (req: Request) => {
        const a = req.headers.get('authorization') || ''
        return a === 'Bearer jeton-jane' ? 'client-1' : a === 'Bearer jeton-autre' ? 'client-2' : null
    },
}))
vi.mock('@/lib/email', async (original) => ({
    ...(await original<typeof import('@/lib/email')>()),
    sendEmail: async () => ({ success: true }),
}))
vi.mock('@/lib/whatsapp', () => ({ sendWhatsAppNotification: async () => undefined }))
vi.mock('@/lib/waf', () => ({ scanRequestBody: async (req: Request) => ({ body: await req.json(), rejection: null }) }))
vi.mock('@/lib/server-rates', () => ({
    toXOFStrict: async (n: number) => Math.round(Number(n)),
    fromXOFStrict: async (n: number) => Math.round(Number(n)),
}))
vi.mock('@/lib/send-invoice-email', () => ({ sendInvoiceEmail: async () => undefined }))
vi.mock('@/lib/classement/track', () => ({ markClientConverted: async () => undefined }))
vi.mock('@/lib/moyen-paiement-detail', () => ({ detaillerMoyenPaiement: async () => null }))
vi.mock('@/lib/document-numbering', () => ({ nextDocumentNumber: async () => 'F-TEST-0001' }))
vi.mock('@/lib/event-ticket-email', () => ({ envoyerBilletParEmail: async () => ({ ok: true }) }))
vi.mock('@/lib/stripe-montant', () => ({ chargerTauxServeur: async () => undefined, paiementStripeSuffisant: () => true }))

/** Réponse Kkiapay simulée : seul « appel réseau » permis, et il ne sort pas. */
const kkiapay = vi.hoisted(() => ({ montant: 0, appels: [] as string[] }))
vi.stubGlobal('fetch', async (url: string | URL) => {
    const u = String(url)
    kkiapay.appels.push(u)
    if (!u.includes('kkiapay.me')) throw new Error(`réseau interdit dans ce test : ${u}`)
    return new Response(JSON.stringify({ status: 'SUCCESS', amount: kkiapay.montant }), { status: 200, headers: { 'content-type': 'application/json' } })
})

import { GET as lister, POST as devis } from '@/app/api/mobile/sejours/route'
import { POST as reserver } from '@/app/api/sejours/[slug]/reservation/route'
import { POST as verifier } from '@/app/api/checkout/verify/route'

// ─── Jeu de données ───────────────────────────────────────────

const EV = '11111111-1111-4111-8111-111111111111'
const LG = '22222222-2222-4222-8222-222222222222'
const FO = '33333333-3333-4333-8333-333333333333'
const NA = '44444444-4444-4444-8444-444444444444'
const ONJ = '55555555-5555-4555-8555-555555555555'
const SLUG = 'vodun-days-2027'
const futur = () => new Date(Date.now() + 3_600_000).toISOString()

function semer() {
    base.tables = {
        settings: [
            { key: 'kkiapay_enabled', value: 'true' },
            { key: 'kkiapay_private_key', value: 'cle-privee' },
            { key: 'kkiapay_public_key', value: 'cle-publique' },
        ],
        auth_users: [
            { id: 'client-1', email: 'jane@exemple.test' },
            { id: 'client-2', email: 'autre@exemple.test' },
        ],
        client_profiles: [
            { id: 'client-1', email: 'jane@exemple.test' },
            { id: 'client-2', email: 'autre@exemple.test' },
        ],
        sejour_evenements: [{
            id: EV, slug: SLUG, titre: 'Vodun Days 2027', description: '', lieu: 'Ouidah',
            date_debut: '2027-01-02', date_fin: '2027-01-09', devise: 'XOF', publie: true, preresa_active: true,
            paiement_actif: true, nuits_a_la_carte: true, conditions_annulation: '', telephone_permanence: '',
            delai_paiement_minutes: 30,
        }],
        // 7 nuits à 100 la nuit, 600 la semaine ; 4 personnes par appartement.
        sejour_logements: [{
            id: LG, evenement_id: EV, site: 'S1', type: 'T2', description: '', capacite_personnes: 4, nombre_unites: 3,
            prix_nuit: 100, prix_semaine: 600, equipements: [], photos: [], temps_trajet: '', cout_bloc: 0, cout_ameublement: 0, actif: true,
        }],
        sejour_forfaits: [{ id: FO, evenement_id: EV, libelle: 'Semaine', date_arrivee: '2027-01-02', date_depart: '2027-01-09', actif: true }],
        sejour_options: [{
            id: ONJ, evenement_id: EV, type: 'navette_jour', libelle: 'Navette jour', description: '', prix: 50, par_personne: true,
            capacite: null, inclut_navette: false, tarif_navette: 'jour', actif: true,
        }],
        // 2 places par jour sur le circuit.
        sejour_navettes: [{
            id: NA, evenement_id: EV, circuit: 'Résidence → Plage', transporteur: '', points_prise_en_charge: [], horaires: [],
            jours: [], capacite_places: 2, cout_jour: 0, actif: true,
        }],
        sejour_vehicules: [],
        sejour_departs: [],
        sejour_reservations: [],
        sejour_verrous: [],
        orders: [],
    }
}

let ip = 1
const requete = (url: string, corps?: unknown, entetes: Record<string, string> = {}) =>
    new NextRequest(`https://exemple.test${url}`, {
        method: corps === undefined ? 'GET' : 'POST',
        headers: { 'content-type': 'application/json', 'x-real-ip': `203.0.113.${ip++}`, ...entetes },
        ...(corps === undefined ? {} : { body: JSON.stringify(corps) }),
    })
const jane = { authorization: 'Bearer jeton-jane' }
const demandeLogement = { slug: SLUG, personnes: 5, logement_id: LG, forfait_id: FO }

beforeEach(() => {
    semer()
    kkiapay.montant = 0
    kkiapay.appels = []
})

// ═══ Devis serveur ════════════════════════════════════════════

describe('POST /api/mobile/sejours (devis sans réservation)', () => {
    it('sans jeton : 401, aucun devis', async () => {
        const res = await devis(requete('/api/mobile/sejours', demandeLogement))
        expect(res.status).toBe(401)
        expect((await res.json()).devis).toBeUndefined()
    })

    it('prix calculé par le serveur : 2 appartements au tarif semaine, montants du téléphone ignorés', async () => {
        const res = await devis(requete('/api/mobile/sejours', { ...demandeLogement, montant_total: 1, prix_nuit: 1, montant_logement: 1 }, jane))
        expect(res.status).toBe(200)
        const { devis: d } = await res.json()
        // 5 personnes / 4 par appartement → 2 appartements ; 7 nuits = 1 semaine à 600.
        expect(d).toMatchObject({ unites: 2, nuits: 7, montant_logement: 1200, montant_total: 1200, devise: 'XOF' })
        expect(d.tarif_logement).toMatchObject({ semaines: 1, nuits: 0, total: 600, economie: 100 })
        expect(base.tables.sejour_reservations).toHaveLength(0)
        expect(base.tables.orders).toHaveLength(0)
    })

    it('navette seule : prix par personne et par jour', async () => {
        const res = await devis(requete('/api/mobile/sejours', {
            slug: SLUG, personnes: 2, options: [{ option_id: ONJ, navette_id: NA, jours: ['2027-01-03', '2027-01-04'] }],
        }, jane))
        expect(res.status).toBe(200)
        expect((await res.json()).devis).toMatchObject({ montant_total: 200, options: [{ option_id: ONJ, quantite: 4, total: 200 }] })
    })

    it('navette complète ce jour-là : 409 au devis, et refus à la réservation', async () => {
        base.tables.sejour_reservations.push({
            id: 'deja', evenement_id: EV, code_qr: 'SEJ-AAAAAAAAAAAA', statut: 'payee', personnes: 2, logement_id: null, unites: 0,
            date_arrivee: null, date_depart: null, expire_le: null, email: 'x@exemple.test',
            options: [{ option_id: ONJ, type: 'navette_jour', libelle: 'Navette jour', prix_unitaire: 50, quantite: 2, jours: ['2027-01-05'], navette_id: NA, total: 100 }],
        })
        const choix = { personnes: 1, options: [{ option_id: ONJ, navette_id: NA, jours: ['2027-01-05'] }] }
        const res = await devis(requete('/api/mobile/sejours', { slug: SLUG, ...choix }, jane))
        expect(res.status).toBe(409)
        expect((await res.json()).error).toMatch(/complète le 2027-01-05/)

        const resa = await reserver(requete(`/api/sejours/${SLUG}/reservation`, { ...choix, nom: 'Doe', email: 'jane@exemple.test', payment_method: 'kkiapay' }),
            { params: Promise.resolve({ slug: SLUG }) })
        expect(resa.status).toBe(409)
        expect(base.tables.sejour_reservations).toHaveLength(1)
        expect(base.tables.orders).toHaveLength(0)
    })

    it('offre non publiée : 404', async () => {
        base.tables.sejour_evenements[0].publie = false
        expect((await devis(requete('/api/mobile/sejours', demandeLogement, jane))).status).toBe(404)
    })
})

// ═══ Parcours payant de l'app ═════════════════════════════════

describe('parcours de l’app : devis, réservation, paiement Kkiapay', () => {
    async function reserverDepuisApp() {
        const d = await (await devis(requete('/api/mobile/sejours', demandeLogement, jane))).json()
        const res = await reserver(requete(`/api/sejours/${SLUG}/reservation`, {
            ...demandeLogement, prenom: 'Jane', nom: 'Doe', email: 'jane@exemple.test', payment_method: 'kkiapay',
        }), { params: Promise.resolve({ slug: SLUG }) })
        expect(res.status).toBe(201)
        return { devis: d.devis, commande: await res.json() }
    }

    it('la commande porte le montant du devis serveur', async () => {
        const { devis: d, commande } = await reserverDepuisApp()
        expect(commande).toMatchObject({ amount: d.montant_total, currency: 'XOF', requires_payment: true })
        expect(base.tables.orders[0]).toMatchObject({ amount: 1200, payment_status: 'pending' })
    })

    it('montant payé inférieur : refusé, réservation toujours en attente, aucun QR servi', async () => {
        const { commande } = await reserverDepuisApp()
        kkiapay.montant = 600
        const res = await verifier(requete('/api/checkout/verify', { order_id: commande.order_id, transaction_id: 'tx-trop-peu' }))
        expect(res.status).toBe(400)
        expect((await res.json()).success).toBe(false)
        expect(base.tables.sejour_reservations[0].statut).toBe('attente_paiement')

        const detail = await (await lister(requete(`/api/mobile/sejours?code=${commande.code}`, undefined, jane))).json()
        expect(detail.justificatif).toMatchObject({ statut: 'attente_paiement', passes: [], lien: null })
    })

    it('montant exact : payée, la liste et le justificatif QR arrivent dans l’app', async () => {
        const { commande } = await reserverDepuisApp()
        kkiapay.montant = 1200
        const res = await verifier(requete('/api/checkout/verify', { order_id: commande.order_id, transaction_id: 'tx-exact' }))
        expect((await res.json()).success).toBe(true)
        expect(base.tables.sejour_reservations[0].statut).toBe('payee')

        const liste = await (await lister(requete('/api/mobile/sejours', undefined, jane))).json()
        expect(liste.reservations).toHaveLength(1)
        expect(liste.reservations[0]).toMatchObject({ code: commande.code, statut: 'payee', montant_total: 1200, occasion: { slug: SLUG } })

        const { justificatif: j } = await (await lister(requete(`/api/mobile/sejours?code=${commande.code}`, undefined, jane))).json()
        expect(j.passes).toHaveLength(1)
        expect(j.passes[0].contenu).toMatch(new RegExp(`^${commande.code}-1-[0-9A-F]{16}$`))
        expect(j.passes[0].qr).toMatch(/^data:image\/png;base64,/)
        expect(j.lien).toContain(`/justificatif-sejour/${commande.code}?t=`)
    })
})

// ═══ Mes réservations : celles du compte seulement ═══════════

describe('GET /api/mobile/sejours', () => {
    it('sans jeton : 401', async () => {
        expect((await lister(requete('/api/mobile/sejours'))).status).toBe(401)
        expect((await lister(requete('/api/mobile/sejours?code=SEJ-AAAAAAAAAAAA'))).status).toBe(401)
    })

    it('la réservation d’un autre compte n’est ni listée ni lisible', async () => {
        base.tables.sejour_reservations.push({
            id: 'r1', evenement_id: EV, code_qr: 'SEJ-BBBBBBBBBBBB', statut: 'payee', nom: 'Doe', prenom: 'Jane', email: 'jane@exemple.test',
            telephone: '', personnes: 1, logement_id: null, unites: 0, date_arrivee: null, date_depart: null, nuits: 0, journees: null,
            options: [], montant_total: 0, devise: 'XOF', expire_le: null, unite_attribuee: '', created_at: new Date().toISOString(),
        })
        const autre = { authorization: 'Bearer jeton-autre' }
        expect((await (await lister(requete('/api/mobile/sejours', undefined, autre))).json()).reservations).toEqual([])
        expect((await lister(requete('/api/mobile/sejours?code=SEJ-BBBBBBBBBBBB', undefined, autre))).status).toBe(404)
        expect((await (await lister(requete('/api/mobile/sejours', undefined, jane))).json()).reservations).toHaveLength(1)
    })

    it('e-mail du profil changé pour celui d’un autre : rien de plus (e-mail du compte d’authentification)', async () => {
        base.tables.sejour_reservations.push({
            id: 'r2', evenement_id: EV, code_qr: 'SEJ-CCCCCCCCCCCC', statut: 'payee', nom: 'Doe', prenom: 'Jane', email: 'jane@exemple.test',
            telephone: '', personnes: 1, logement_id: null, unites: 0, date_arrivee: null, date_depart: null, nuits: 0, journees: null,
            options: [], montant_total: 0, devise: 'XOF', expire_le: null, unite_attribuee: '', created_at: new Date().toISOString(),
        })
        base.tables.client_profiles[1].email = 'jane@exemple.test'
        const autre = { authorization: 'Bearer jeton-autre' }
        expect((await (await lister(requete('/api/mobile/sejours', undefined, autre))).json()).reservations).toEqual([])
        expect((await lister(requete('/api/mobile/sejours?code=SEJ-CCCCCCCCCCCC', undefined, autre))).status).toBe(404)
    })
})
