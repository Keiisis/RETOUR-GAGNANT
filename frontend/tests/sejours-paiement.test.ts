// ══════════════════════════════════════════════════════════════
//  TESTS — SÉJOURS, phase 2 : paiement, justificatif QR, montées.
//
//  Aucune base, aucun réseau, aucun e-mail réels : Supabase est remplacé
//  par une petite base en mémoire (filtres eq/lt/in, contraintes
//  d'unicité), `fetch` par des réponses de prestataires simulées, et
//  `sendEmail` par un enregistreur. Montants et capacités : valeurs de
//  test, pas des tarifs.
// ══════════════════════════════════════════════════════════════
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { NextRequest } from 'next/server'
import Stripe from 'stripe'

vi.hoisted(() => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://exemple.supabase.co'
    process.env.SUPABASE_SERVICE_ROLE_KEY = 'cle-service-test'
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'cle-anon-test'
    process.env.TICKET_HMAC_SECRET = 'secret-de-test-sejours'
})

// ─── Base en mémoire ──────────────────────────────────────────

type Ligne = Record<string, unknown>
type Erreur = { code?: string; message: string }
const base = vi.hoisted(() => ({ tables: {} as Record<string, Ligne[]> }))
const UNIQUES: Record<string, string[][]> = {
    sejour_reservations: [['code_qr'], ['order_id']],
    // 20261204 : index unique (…, COALESCE(depart_id, zéro)) : un NULL compte comme une valeur.
    sejour_montees: [['reservation_id', 'passager', 'navette_id', 'jour', 'depart_id']],
    sejour_verrous: [['evenement_id']],
}
const NULL_COMME_VALEUR: Record<string, string[]> = { sejour_montees: ['depart_id'] }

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
                    const ajouts = (Array.isArray(e.valeurs) ? e.valeurs : [e.valeurs]) as Ligne[]
                    for (const v of ajouts) {
                        if (e.op === 'upsert' && lignes().some(l => l[e.conflit] === v[e.conflit])) {
                            if (e.ignorer) continue
                        }
                        const nulls = NULL_COMME_VALEUR[table] ?? []
                        const doublon = (UNIQUES[table] ?? []).some(cles =>
                            cles.every(c => v[c] != null || nulls.includes(c)) && lignes().some(l => cles.every(c => (l[c] ?? null) === (v[c] ?? null))))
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
                    const re = new RegExp(`^${motif.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/%/g, '.*')}$`, 'i')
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
    }
}

vi.mock('@supabase/supabase-js', () => ({ createClient: () => fauxClient() }))
vi.mock('@/lib/supabase-serveur', () => ({ supabaseServeur: fauxClient() }))

// ─── Effets de bord simulés ───────────────────────────────────

const courriels = vi.hoisted(() => ({ envois: [] as { to: string; subject: string; html: string; context?: string; attachments?: unknown[] }[] }))
vi.mock('@/lib/email', async (original) => ({
    ...(await original<typeof import('@/lib/email')>()),
    sendEmail: async (m: { to: string; subject: string; html: string; context?: string; attachments?: unknown[] }) => {
        courriels.envois.push(m)
        return { success: true }
    },
}))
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

const auth = vi.hoisted(() => ({ role: 'agent' as null | 'agent' | 'admin' }))
vi.mock('@/lib/api-auth', async () => {
    const { NextResponse } = await import('next/server')
    return {
        verifyApiAuth: async () => auth.role
            ? { authenticated: true, userId: 'agent-1', role: auth.role }
            : { authenticated: false, error: NextResponse.json({ error: 'Non authentifié' }, { status: 401 }) },
    }
})

/** Réponses des prestataires de paiement (aucun appel réseau). */
const prestataire = vi.hoisted(() => ({ montant: 0, appels: [] as string[] }))
vi.stubGlobal('fetch', async (url: string | URL) => {
    const u = String(url)
    prestataire.appels.push(u)
    let corps: unknown = {}
    if (u.includes('kkiapay.me')) corps = { status: 'SUCCESS', amount: prestataire.montant }
    else if (u.includes('fedapay.com')) corps = { 'v1/transaction': { status: 'approved', amount: prestataire.montant } }
    else if (u.includes('oauth2/token')) corps = { access_token: 'jeton-paypal' }
    else if (u.includes('verify-webhook-signature')) corps = { verification_status: 'SUCCESS' }
    return new Response(JSON.stringify(corps), { status: 200, headers: { 'content-type': 'application/json' } })
})

import {
    estActive, estExpiree, verifierCapacites, disponibilites, jourBenin, placesPayees,
    type LigneOption, type SejourReservation,
} from '@/lib/sejours'
import {
    signerPass, lirePass, jetonJustificatif, jetonValide, controlerMontee,
    confirmerPaiementSejour, commandePourReservation, chargerJustificatif, htmlJustificatif,
} from '@/lib/sejours-paiement'
import { POST as reserver } from '@/app/api/sejours/[slug]/reservation/route'
import { POST as verifier } from '@/app/api/checkout/verify/route'
import { POST as webhookKkiapay } from '@/app/api/webhooks/kkiapay/route'
import { POST as webhookFedapay } from '@/app/api/webhooks/fedapay/route'
import { POST as webhookStripe } from '@/app/api/webhooks/stripe/route'
import { POST as webhookPaypal } from '@/app/api/webhooks/paypal/route'
import { POST as valider } from '@/app/api/agent/sejours/valider/route'
import { createErpInvoiceForOrder } from '@/lib/erp-invoice'

// ─── Jeu de données ───────────────────────────────────────────

const EV = '11111111-1111-4111-8111-111111111111'
const LG = '22222222-2222-4222-8222-222222222222'
const FO = '33333333-3333-4333-8333-333333333333'
const NA = '44444444-4444-4444-8444-444444444444'
const NA2 = '55555555-5555-4555-8555-555555555555'
const ORDER = '66666666-6666-4666-8666-666666666666'
const RESA = '77777777-7777-4777-8777-777777777777'
const CODE = 'SEJ-0123456789AB'
const SLUG = 'vodun-days-2027'
const futur = () => new Date(Date.now() + 3_600_000).toISOString()
const passe = () => new Date(Date.now() - 60_000).toISOString()

function semer({ delai = 30, unites = 2 }: { delai?: number; unites?: number } = {}) {
    base.tables = {
        settings: [
            ...['kkiapay', 'fedapay', 'stripe', 'paypal'].map(m => ({ key: `${m}_enabled`, value: 'true' })),
            { key: 'kkiapay_private_key', value: 'cle-privee' },
            { key: 'kkiapay_public_key', value: 'cle-publique' },
            { key: 'kkiapay_webhook_secret', value: 'secret-webhook-kkiapay' },
            { key: 'fedapay_secret_key', value: 'cle-fedapay' },
            { key: 'stripe_secret_key', value: 'sk_test_factice' },
            { key: 'stripe_webhook_secret', value: 'whsec_factice' },
            { key: 'paypal_client_id', value: 'id-paypal' },
            { key: 'paypal_client_secret', value: 'secret-paypal' },
            { key: 'paypal_webhook_id', value: 'webhook-paypal' },
        ],
        sejour_evenements: [{
            id: EV, slug: SLUG, titre: 'Vodun Days 2027', description: '', lieu: 'Ouidah',
            date_debut: '2027-01-02', date_fin: '2027-01-09', devise: 'XOF', publie: true, preresa_active: true,
            paiement_actif: true, nuits_a_la_carte: false, conditions_annulation: '', telephone_permanence: '+229 00 00 00 00',
            delai_paiement_minutes: delai,
        }],
        sejour_logements: [{
            id: LG, evenement_id: EV, site: 'S1', type: 'T2', description: '', capacite_personnes: 4, nombre_unites: unites,
            prix_nuit: 100, equipements: [], photos: [], temps_trajet: '', cout_bloc: 500, cout_ameublement: 0, actif: true,
        }],
        sejour_forfaits: [{ id: FO, evenement_id: EV, libelle: 'Complet', date_arrivee: '2027-01-02', date_depart: '2027-01-09', actif: true }],
        sejour_options: [],
        sejour_navettes: [
            { id: NA, evenement_id: EV, circuit: 'Résidence → Plage', transporteur: '', points_prise_en_charge: [], horaires: [], jours: [], capacite_places: 10, cout_jour: 0, actif: true },
            { id: NA2, evenement_id: EV, circuit: 'Résidence → Centre', transporteur: '', points_prise_en_charge: [], horaires: [], jours: [], capacite_places: 10, cout_jour: 0, actif: true },
        ],
        sejour_reservations: [],
        sejour_verrous: [],
        sejour_montees: [],
        orders: [],
        documents_financiers: [],
    }
}

const ligneNavette = (jours: string[], navette_id = NA): LigneOption => ({
    option_id: 'o1', type: 'navette_jour', libelle: 'Navette jour', prix_unitaire: 10, quantite: jours.length, jours, navette_id, total: 0,
})

/** Réservation séjour liée à une commande de paiement en attente. */
function semerCommande(methode: string, statut = 'attente_paiement') {
    base.tables.orders.push({
        id: ORDER, amount: 1400, currency: 'XOF', payment_method: methode, payment_status: 'pending', transaction_id: null,
        cart_items: [], customer_email: 'jane@exemple.test', customer_name: 'Jane Doe', customer_phone: '',
        shipping_zone: 'sejour', shipping_fee: 0, product_id: null, quantity: 1, product_title: 'Séjour Vodun Days 2027 (SEJ-0123456789AB)',
    })
    base.tables.sejour_reservations.push({
        id: RESA, evenement_id: EV, code_qr: CODE, statut, nom: 'Doe', prenom: 'Jane', email: 'jane@exemple.test',
        telephone: '+229 01', pays: '', personnes: 2, logement_id: LG, unites: 1, forfait_id: FO,
        date_arrivee: '2027-01-02', date_depart: '2027-01-09', nuits: 7, prix_nuit: 100, montant_logement: 700,
        options: [ligneNavette(['2027-01-07', '2027-01-08'])], montant_total: 1400, devise: 'XOF', order_id: ORDER,
        unite_attribuee: '', notes: '', message_client: '', expire_le: futur(),
    })
}

const statutResa = () => base.tables.sejour_reservations.find(r => r.id === RESA)?.statut
const justificatifsEnvoyes = () => courriels.envois.filter(m => m.context === 'sejour_justificatif')

let ip = 1
const requete = (url: string, corps: unknown, entetes: Record<string, string> = {}) =>
    new NextRequest(`https://exemple.test${url}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-real-ip': `198.51.100.${ip++}`, ...entetes },
        body: typeof corps === 'string' ? corps : JSON.stringify(corps),
    })

beforeEach(() => {
    semer()
    courriels.envois = []
    prestataire.montant = 1400
    prestataire.appels = []
    auth.role = 'agent'
})

// ═══ Expiration des réservations non payées ═══════════════════

describe('expiration des réservations en attente de paiement', () => {
    const resa = (p: Partial<SejourReservation>) => ({
        id: 'r', statut: 'attente_paiement' as const, personnes: 1, logement_id: LG, unites: 1,
        date_arrivee: '2027-01-02', date_depart: '2027-01-09', options: [] as LigneOption[], expire_le: futur(), ...p,
    })
    const catalogue = () => ({
        logements: [{ id: LG, type: 'T2', capacite_personnes: 4, nombre_unites: 1, prix_nuit: 100, actif: true }],
        navettes: [], options: [],
    })
    const demande = { personnes: 1, logement_id: LG, unites: 1, date_arrivee: '2027-01-02', date_depart: '2027-01-09', options: [] }

    it('échéance passée : la place n’est plus retenue ; payée : toujours retenue', () => {
        expect(estExpiree(resa({ expire_le: passe() }))).toBe(true)
        expect(estActive(resa({ expire_le: passe() }))).toBe(false)
        expect(estActive(resa({ expire_le: futur() }))).toBe(true)
        expect(estActive(resa({ expire_le: null }))).toBe(true)
        expect(estActive(resa({ statut: 'payee', expire_le: passe() }))).toBe(true)
    })

    it('les places reviennent : contrôle des capacités et disponibilités publiques', () => {
        expect(verifierCapacites(demande, [resa({ expire_le: futur() })], catalogue()).ok).toBe(false)
        expect(verifierCapacites(demande, [resa({ expire_le: passe() })], catalogue()).ok).toBe(true)
        const cat = {
            evenement: { date_debut: '2027-01-02', date_fin: '2027-01-09', devise: 'XOF', nuits_a_la_carte: false },
            forfaits: [], ...catalogue(),
        }
        expect(disponibilites(cat, [resa({ expire_le: futur() })]).logements[LG]['2027-01-03']).toBe(0)
        expect(disponibilites(cat, [resa({ expire_le: passe() })]).logements[LG]['2027-01-03']).toBe(1)
    })

    it('route : une réservation en attente non échue bloque, une échue libère la place', async () => {
        semer({ unites: 1 })
        const bloquante = {
            id: 'bloquante', evenement_id: EV, code_qr: 'SEJ-AAAAAAAAAAAA', statut: 'attente_paiement', personnes: 1,
            logement_id: LG, unites: 1, date_arrivee: '2027-01-02', date_depart: '2027-01-09', options: [], expire_le: futur(),
        }
        base.tables.sejour_reservations.push(bloquante)
        const corps = { personnes: 1, logement_id: LG, forfait_id: FO, nom: 'Doe', email: 'jane@exemple.test', payment_method: 'kkiapay' }
        expect((await reserver(requete(`/api/sejours/${SLUG}/reservation`, corps), { params: Promise.resolve({ slug: SLUG }) })).status).toBe(409)

        bloquante.expire_le = passe()
        expect((await reserver(requete(`/api/sejours/${SLUG}/reservation`, corps), { params: Promise.resolve({ slug: SLUG }) })).status).toBe(201)
    })
})

// ═══ Réservation payante : montant relu en base ═══════════════

describe('POST /api/sejours/[slug]/reservation', () => {
    const appel = (corps: Record<string, unknown>) =>
        reserver(requete(`/api/sejours/${SLUG}/reservation`, corps), { params: Promise.resolve({ slug: SLUG }) })
    const corps = {
        personnes: 5, logement_id: LG, forfait_id: FO, nom: 'Doe', prenom: 'Jane', email: 'jane@exemple.test',
        payment_method: 'kkiapay', montant_total: 1, amount: 1, prix_nuit: 1,
    }

    it('montant de la commande relu dans la réservation en base ; celui du navigateur est ignoré', async () => {
        const res = await appel(corps)
        expect(res.status).toBe(201)
        const j = await res.json()
        const [resa] = base.tables.sejour_reservations
        const [commande] = base.tables.orders
        // 7 nuits × 2 logements (5 personnes / 4 par unité) × 100
        expect(resa.montant_total).toBe(1400)
        expect(commande.amount).toBe(1400)
        expect(commande.currency).toBe('XOF')
        expect(commande.payment_status).toBe('pending')
        expect(commande.shipping_zone).toBe('sejour')
        expect(resa.statut).toBe('attente_paiement')
        expect(resa.order_id).toBe(commande.id)
        expect(j).toMatchObject({ order_id: commande.id, amount: 1400, currency: 'XOF', requires_payment: true, code: resa.code_qr })
    })

    it('échéance = maintenant + délai saisi dans le panneau', async () => {
        const avant = Date.now()
        await appel(corps)
        const echeance = Date.parse(String(base.tables.sejour_reservations[0].expire_le))
        expect(echeance - avant).toBeGreaterThanOrEqual(30 * 60_000 - 1000)
        expect(echeance - avant).toBeLessThanOrEqual(30 * 60_000 + 5000)
    })

    it('fermée sans délai saisi (aucune durée par défaut dans le code)', async () => {
        semer({ delai: 0 })
        expect((await appel(corps)).status).toBe(403)
        expect(base.tables.orders).toHaveLength(0)
    })

    it('moyen de paiement inconnu ou désactivé refusé ; e-mail exigé', async () => {
        expect((await appel({ ...corps, payment_method: 'zeyow' })).status).toBe(400)
        base.tables.settings = base.tables.settings.filter(s => s.key !== 'kkiapay_enabled')
        expect((await appel(corps)).status).toBe(400)
        expect((await appel({ ...corps, email: '', telephone: '+229 01 02 03 04', payment_method: 'fedapay' })).status).toBe(400)
        expect(base.tables.sejour_reservations).toHaveLength(0)
    })

    it('relance : commande en cours réutilisée, commande échouée remplacée, échéance passée refusée', async () => {
        const premiere = await (await appel(corps)).json()
        const relance = (m = 'kkiapay') => appel({ code: premiere.code, payment_method: m })

        const r1 = await (await relance()).json()
        expect(r1.order_id).toBe(premiere.order_id)
        expect(base.tables.orders).toHaveLength(1)

        base.tables.orders[0].payment_status = 'failed'
        const r2 = await (await relance('fedapay')).json()
        expect(r2.order_id).not.toBe(premiere.order_id)
        expect(r2.amount).toBe(1400)
        expect(base.tables.sejour_reservations[0].order_id).toBe(r2.order_id)

        base.tables.sejour_reservations[0].expire_le = passe()
        expect((await relance()).status).toBe(410)
    })

    it('commandePourReservation lit montant et devise en base', async () => {
        semerCommande('kkiapay')
        base.tables.sejour_reservations[0].order_id = null
        base.tables.sejour_reservations[0].montant_total = 2500
        base.tables.sejour_reservations[0].devise = 'EUR'
        const c = await commandePourReservation(fauxClient() as never, RESA, 'stripe')
        expect(c).toMatchObject({ ok: true, montant: 2500, devise: 'EUR', payment_method: 'stripe' })
        expect(base.tables.orders.find(o => o.id === (c as { order_id: string }).order_id)?.amount).toBe(2500)
    })
})

// ═══ Confirmation du paiement : idempotence ═══════════════════

describe('confirmerPaiementSejour', () => {
    it('commande non payée : rien ne change, aucun e-mail', async () => {
        semerCommande('kkiapay')
        expect((await confirmerPaiementSejour(fauxClient() as never, ORDER)).etat).toBe('non_payee')
        expect(statutResa()).toBe('attente_paiement')
        expect(justificatifsEnvoyes()).toHaveLength(0)
    })

    it('payée : réservation « payee » et un seul justificatif, même appelée deux fois', async () => {
        semerCommande('kkiapay')
        base.tables.orders[0].payment_status = 'completed'
        expect((await confirmerPaiementSejour(fauxClient() as never, ORDER)).etat).toBe('payee')
        expect((await confirmerPaiementSejour(fauxClient() as never, ORDER)).etat).toBe('deja')
        expect(statutResa()).toBe('payee')
        const envois = justificatifsEnvoyes()
        expect(envois).toHaveLength(1)
        expect(envois[0].to).toBe('jane@exemple.test')
        // un QR par personne (la réservation comprend la navette), en image inline
        expect(envois[0].attachments).toHaveLength(2)
        expect(envois[0].html).toContain('Vodun Days 2027')
    })

    it('commande sans séjour : aucune action', async () => {
        expect((await confirmerPaiementSejour(fauxClient() as never, ORDER)).etat).toBe('aucune')
    })
})

// ═══ Paiement tardif (règle de Kevin du 02/12/2026) ═══════════

describe('confirmerPaiementSejour : paiement reçu après l’échéance', () => {
    const alertes = () => courriels.envois.filter(m => m.context === 'admin_notification')

    it('place encore libre : confirmée « payee », justificatif envoyé, aucune alerte', async () => {
        semerCommande('kkiapay')
        base.tables.orders[0].payment_status = 'completed'
        base.tables.sejour_reservations[0].expire_le = passe()
        const res = await confirmerPaiementSejour(fauxClient() as never, ORDER)
        expect(res).toMatchObject({ etat: 'payee', tardive: true })
        expect(statutResa()).toBe('payee')
        expect(justificatifsEnvoyes()).toHaveLength(1)
        expect(alertes()).toHaveLength(0)
    })

    it('place revendue : « a_rembourser », pas de justificatif, équipe alertée, une seule fois', async () => {
        semer({ unites: 1 })
        semerCommande('kkiapay')
        base.tables.orders[0].payment_status = 'completed'
        base.tables.sejour_reservations[0].expire_le = passe()
        // L'unique logement a été repris par un autre client pendant que le premier tardait.
        base.tables.sejour_reservations.push({
            ...base.tables.sejour_reservations[0], id: 'autre', code_qr: 'SEJ-AUTRE0000000', order_id: null,
            statut: 'payee', email: 'autre@exemple.test', expire_le: null, options: [],
        })
        base.tables.settings.push({ key: 'email_admin_destination', value: 'equipe@exemple.test', category: 'email' })

        const res = await confirmerPaiementSejour(fauxClient() as never, ORDER)
        expect(res).toMatchObject({ etat: 'a_rembourser', tardive: true })
        expect(statutResa()).toBe('a_rembourser')
        expect(String(base.tables.sejour_reservations[0].notes)).toContain('À rembourser')
        expect(justificatifsEnvoyes()).toHaveLength(0)
        expect(alertes()).toHaveLength(1)
        expect(alertes()[0].to).toBe('equipe@exemple.test')
        expect(alertes()[0].subject).toContain('À rembourser')

        // Retour navigateur + webhook : la seconde confirmation ne change rien et n'alerte pas deux fois.
        const nbAlertes = alertes().length
        expect((await confirmerPaiementSejour(fauxClient() as never, ORDER)).etat).toBe('deja')
        expect(alertes()).toHaveLength(nbAlertes)
        expect(statutResa()).toBe('a_rembourser')
    })

    it('« a_rembourser » ne retient aucune place', async () => {
        semer({ unites: 1 })
        semerCommande('kkiapay', 'a_rembourser')
        const cat = { logements: [{ id: LG, type: 'T2', capacite_personnes: 4, nombre_unites: 1, prix_nuit: 100, actif: true }], navettes: [], options: [] }
        const demande = { personnes: 2, logement_id: LG, unites: 1, date_arrivee: '2027-01-02', date_depart: '2027-01-09', options: [] as LigneOption[] }
        expect(verifierCapacites(demande, base.tables.sejour_reservations as never, cat as never).ok).toBe(true)
    })
})

// ═══ Important 6 (22/12/2026) : la réponse dit si la place est confirmée ═══

describe('séjour réglé : verify et le webhook rendent l’état réel de la réservation', () => {
    const payerParVerify = async () => (await verifier(requete('/api/checkout/verify', { order_id: ORDER, transaction_id: 'tx-1' }))).json()
    const payerParWebhook = async () => (await webhookKkiapay(requete('/api/webhooks/kkiapay',
        { transactionId: 'tx-1', isPaymentSucces: true, event: 'transaction.success', stateData: { order_id: ORDER } },
        { 'x-kkiapay-secret': 'secret-webhook-kkiapay' }))).json()
    const traces = () => base.tables.webhook_failures ?? []
    const placeRevendue = () => {
        semer({ unites: 1 })
        semerCommande('kkiapay')
        base.tables.sejour_reservations[0].expire_le = passe()
        base.tables.sejour_reservations.push({
            ...base.tables.sejour_reservations[0], id: 'autre', code_qr: 'SEJ-AUTRE0000000', order_id: null, statut: 'payee', expire_le: null, options: [],
        })
    }

    it.each([['verify', payerParVerify], ['webhook', payerParWebhook]])('%s : place confirmée → sejour « confirme », aucune trace', async (_n, payer) => {
        semerCommande('kkiapay')
        expect(await payer()).toMatchObject({ sejour: 'confirme' })
        expect(await payerParVerify()).toMatchObject({ success: true, sejour: 'confirme' })
        expect(statutResa()).toBe('payee')
        expect(traces()).toHaveLength(0)
    })

    it.each([['verify', payerParVerify], ['webhook', payerParWebhook]])('%s : payé après l’échéance, place revendue → « a_regulariser » et une seule trace', async (_n, payer) => {
        placeRevendue()
        expect(await payer()).toMatchObject({ sejour: 'a_regulariser' })
        expect(await payerParVerify()).toMatchObject({ success: true, sejour: 'a_regulariser' }) // rejeu
        expect(statutResa()).toBe('a_rembourser')
        expect(base.tables.orders[0]).toMatchObject({ payment_status: 'completed', transaction_id: 'tx-1' })
        expect(traces()).toMatchObject([{ event_type: 'sejour_a_regulariser', reference: 'tx-1' }])
        expect(justificatifsEnvoyes()).toHaveLength(0)
    })

    it('commande close par le cron, place encore libre : soldée et confirmée ; place revendue : à rembourser', async () => {
        semerCommande('kkiapay')
        base.tables.orders[0].payment_status = 'abandoned'
        base.tables.sejour_reservations[0].expire_le = passe()
        expect(await payerParVerify()).toMatchObject({ success: true, sejour: 'confirme' })
        expect(statutResa()).toBe('payee')
        expect(traces()).toHaveLength(0)

        placeRevendue()
        base.tables.orders[0].payment_status = 'abandoned'
        expect(await payerParWebhook()).toMatchObject({ sejour: 'a_regulariser' })
        expect(statutResa()).toBe('a_rembourser')
        expect(traces()).toHaveLength(1)
    })

    it('réservation annulée avant le paiement : « a_regulariser » et trace', async () => {
        semerCommande('kkiapay', 'annulee')
        expect(await payerParVerify()).toMatchObject({ success: true, sejour: 'a_regulariser' })
        expect(traces()).toHaveLength(1)
    })
})

describe('POST /api/checkout/verify (séjour)', () => {
    const appel = () => verifier(requete('/api/checkout/verify', { order_id: ORDER, transaction_id: 'tx-1', payment_method: 'kkiapay' }))

    it('idempotent : deux retours navigateur, une seule confirmation et un seul justificatif', async () => {
        semerCommande('kkiapay')
        const r1 = await (await appel()).json()
        expect(r1.success).toBe(true)
        expect(base.tables.orders[0].payment_status).toBe('completed')
        expect(statutResa()).toBe('payee')

        const r2 = await (await appel()).json()
        expect(r2).toMatchObject({ success: true, message: 'Already verified' })
        expect(statutResa()).toBe('payee')
        expect(justificatifsEnvoyes()).toHaveLength(1)
    })

    it('webhook arrivé avant le navigateur : verify confirme quand même la réservation', async () => {
        semerCommande('kkiapay')
        Object.assign(base.tables.orders[0], { payment_status: 'completed', transaction_id: 'tx-1' })
        expect((await (await appel()).json()).message).toBe('Already verified')
        expect(statutResa()).toBe('payee')
        expect(justificatifsEnvoyes()).toHaveLength(1)
    })

    it('facture comptable étiquetée « Séjour »', async () => {
        semerCommande('kkiapay')
        await appel()
        expect(String(base.tables.documents_financiers[0]?.notes)).toContain('Séjour')
    })

    it('paiement refusé par le prestataire : réservation toujours en attente', async () => {
        semerCommande('kkiapay')
        prestataire.montant = 10
        expect((await appel()).status).toBe(400)
        expect(statutResa()).toBe('attente_paiement')
        expect(justificatifsEnvoyes()).toHaveLength(0)
    })
})

// ═══ Webhooks ═════════════════════════════════════════════════

describe('webhooks : la réservation passe à « payee »', () => {
    it('Kkiapay', async () => {
        semerCommande('kkiapay')
        const res = await webhookKkiapay(requete('/api/webhooks/kkiapay',
            { transactionId: 'kk-1', isPaymentSucces: true, stateData: { order_id: ORDER } },
            { 'x-kkiapay-secret': 'secret-webhook-kkiapay' }))
        expect(res.status).toBe(200)
        expect(statutResa()).toBe('payee')
        expect(justificatifsEnvoyes()).toHaveLength(1)
        expect(String(base.tables.documents_financiers[0]?.notes)).toContain('Séjour')
    })

    it('FedaPay', async () => {
        semerCommande('fedapay')
        const res = await webhookFedapay(requete('/api/webhooks/fedapay', { entity: 'transaction', object: { id: 4242, meta: { order_id: ORDER } } }))
        expect(res.status).toBe(200)
        expect(statutResa()).toBe('payee')
        expect(justificatifsEnvoyes()).toHaveLength(1)
    })

    it('Stripe', async () => {
        semerCommande('stripe')
        const charge = JSON.stringify({
            id: 'evt_1', object: 'event', type: 'payment_intent.succeeded',
            data: { object: { id: 'pi_1', object: 'payment_intent', amount: 1400, amount_received: 1400, currency: 'xof', metadata: { order_id: ORDER } } },
        })
        const signature = new Stripe('sk_test_factice').webhooks.generateTestHeaderString({ payload: charge, secret: 'whsec_factice' })
        const res = await webhookStripe(requete('/api/webhooks/stripe', charge, { 'stripe-signature': signature }))
        expect(res.status).toBe(200)
        expect(statutResa()).toBe('payee')
        expect(justificatifsEnvoyes()).toHaveLength(1)
    })

    it('PayPal', async () => {
        semerCommande('paypal')
        const res = await webhookPaypal(requete('/api/webhooks/paypal', {
            // Une capture PayPal réelle porte toujours son montant ; le webhook le compare au dû (21/12).
            event_type: 'PAYMENT.CAPTURE.COMPLETED', resource: { id: 'CAP-1', custom_id: ORDER, amount: { value: '1400', currency_code: 'XOF' } },
        }))
        expect(res.status).toBe(200)
        expect(statutResa()).toBe('payee')
        expect(justificatifsEnvoyes()).toHaveLength(1)
    })

    it('facture ERP du chemin webhook étiquetée « Séjour »', async () => {
        semerCommande('kkiapay')
        base.tables.orders[0].payment_status = 'completed'
        await createErpInvoiceForOrder({ orderId: ORDER, method: 'kkiapay', transactionId: 'kk-2' })
        expect(String(base.tables.documents_financiers[0]?.notes)).toContain('Facture auto-générée : Séjour')
    })
})

// ═══ QR : signature et contrôle à la montée ═══════════════════

describe('pass QR signé', () => {
    it('signature valide, saisie en minuscules acceptée', () => {
        const pass = signerPass(CODE, 2)
        expect(pass).toMatch(/^SEJ-0123456789AB-2-[0-9A-F]{16}$/)
        expect(lirePass(pass)).toEqual({ code: CODE, passager: 2 })
        expect(lirePass(` ${pass.toLowerCase()} `)).toEqual({ code: CODE, passager: 2 })
    })

    it('QR falsifié refusé : code, rang ou signature modifiés, format libre', () => {
        const pass = signerPass(CODE, 2)
        const sig = pass.split('-').pop() as string
        expect(lirePass(pass.replace('0123456789AB', '0123456789AC'))).toBeNull()
        expect(lirePass(`${CODE}-3-${sig}`)).toBeNull()
        expect(lirePass(`${pass.slice(0, -1)}${pass.endsWith('0') ? '1' : '0'}`)).toBeNull()
        expect(lirePass(`${CODE}-02-${sig}`)).toBeNull()
        expect(lirePass('{"ticket_code":"RGB-XXXX-0000"}')).toBeNull()
        expect(lirePass(CODE)).toBeNull()
    })

    it('autre secret : signature refusée ; secret absent : rien n’est signé', () => {
        const pass = signerPass(CODE, 1)
        process.env.TICKET_HMAC_SECRET = 'un-autre-secret'
        expect(lirePass(pass)).toBeNull()
        delete process.env.TICKET_HMAC_SECRET
        expect(() => signerPass(CODE, 1)).toThrow(/TICKET_HMAC_SECRET/)
        expect(jetonValide(CODE, 'x')).toBe(false)
        process.env.TICKET_HMAC_SECRET = 'secret-de-test-sejours'
    })

    it('jeton du justificatif : propre au code', () => {
        expect(jetonValide(CODE, jetonJustificatif(CODE))).toBe(true)
        expect(jetonValide('SEJ-AAAAAAAAAAAA', jetonJustificatif(CODE))).toBe(false)
    })

    it('justificatif : un pass par personne avec navette, un seul sinon', async () => {
        semerCommande('kkiapay')
        const avec = await chargerJustificatif(fauxClient() as never, { code: CODE })
        expect(avec?.passes.map(p => p.passager)).toEqual([1, 2])
        expect(avec?.navettes[0]).toMatchObject({ circuit: 'Résidence → Plage', jours: ['2027-01-07', '2027-01-08'] })
        base.tables.sejour_reservations[0].options = []
        expect((await chargerJustificatif(fauxClient() as never, { code: CODE }))?.passes).toHaveLength(1)
    })

    it('justificatif et e-mail : heure et sens de chaque trajet réservé', async () => {
        semerCommande('kkiapay')
        base.tables.sejour_departs = [
            { id: 'd-aller', evenement_id: EV, navette_id: NA, sens: 'aller', heure: '07:00', point_depart: 'Gare routière', jours: [], vehicule_id: null, places: 10, actif: true },
            { id: 'd-retour', evenement_id: EV, navette_id: NA, sens: 'retour', heure: '17:30', point_depart: '', jours: [], vehicule_id: null, places: 10, actif: true },
        ]
        base.tables.sejour_reservations[0].options = [{
            ...ligneNavette(['2027-01-07', '2027-01-08']),
            creneaux: [{ jour: '2027-01-08', depart_id: 'd-aller' }, { jour: '2027-01-07', depart_id: 'd-retour' }, { jour: '2027-01-07', depart_id: 'd-aller' }],
        }]
        const j = await chargerJustificatif(fauxClient() as never, { code: CODE })
        expect(j?.navettes[0].trajets).toEqual([
            { jour: '2027-01-07', heure: '07:00', sens: 'aller', point_depart: 'Gare routière' },
            { jour: '2027-01-07', heure: '17:30', sens: 'retour', point_depart: '' },
            { jour: '2027-01-08', heure: '07:00', sens: 'aller', point_depart: 'Gare routière' },
        ])
        const html = htmlJustificatif(j!, 'https://exemple.test/j')
        expect(html).toContain('jeudi 7 janvier : aller 07:00 (Gare routière), retour 17:30')
        expect(html).toContain('vendredi 8 janvier : aller 07:00 (Gare routière)')
    })
})

describe('controlerMontee', () => {
    const r = { evenement_id: EV, statut: 'payee' as const, personnes: 2, options: [ligneNavette(['2027-01-07'])] }

    it('accepte le bon circuit le bon jour', () => {
        expect(controlerMontee(r, 2, EV, NA, '2027-01-07').ok).toBe(true)
    })

    it('refuse : non payée, mauvais jour, mauvais circuit, autre événement, passager inconnu', () => {
        expect(controlerMontee({ ...r, statut: 'attente_paiement' }, 1, EV, NA, '2027-01-07')).toMatchObject({ ok: false, statut: 403 })
        expect(controlerMontee(r, 1, EV, NA, '2027-01-08')).toMatchObject({ ok: false, erreur: expect.stringMatching(/aujourd/) })
        expect(controlerMontee(r, 1, EV, NA2, '2027-01-07').ok).toBe(false)
        expect(controlerMontee(r, 1, 'autre', NA, '2027-01-07').ok).toBe(false)
        expect(controlerMontee(r, 3, EV, NA, '2027-01-07').ok).toBe(false)
    })

    it('jour de service à l’heure du Bénin (UTC+1)', () => {
        expect(jourBenin(new Date('2027-01-06T23:30:00Z'))).toBe('2027-01-07')
        expect(jourBenin(new Date('2027-01-07T22:59:00Z'))).toBe('2027-01-07')
    })

    it('places payées : seules les réservations payées comptent', () => {
        const base2 = { logement_id: null, unites: 0, date_arrivee: null, date_depart: null, nom: 'N', options: [ligneNavette(['2027-01-07'])] }
        const liste = [
            { ...base2, id: 'a', statut: 'payee' as const, personnes: 2 },
            { ...base2, id: 'b', statut: 'attente_paiement' as const, personnes: 3, expire_le: futur() },
        ]
        expect(placesPayees(liste, NA, '2027-01-07')).toBe(2)
    })
})

describe('POST /api/agent/sejours/valider', () => {
    const url = `/api/agent/sejours/valider?evenement_id=${EV}&navette_id=${NA}`
    const scanner = (contenu: string, u = url) => valider(requete(u, { ticket_code: contenu, validated_by: 'ignoré' }))
    const semerPayee = (jours = [jourBenin()]) => {
        semerCommande('kkiapay', 'payee')
        base.tables.sejour_reservations[0].options = [ligneNavette(jours)]
    }

    it('montée enregistrée, puis refusée au second passage (déjà monté)', async () => {
        semerPayee()
        const r1 = await scanner(signerPass(CODE, 1))
        expect(r1.status).toBe(200)
        expect(await r1.json()).toMatchObject({ valid: true })
        expect(base.tables.sejour_montees).toHaveLength(1)
        expect(base.tables.sejour_montees[0]).toMatchObject({ reservation_id: RESA, navette_id: NA, jour: jourBenin(), passager: 1, agent: 'agent-1' })

        const r2 = await scanner(signerPass(CODE, 1))
        expect(r2.status).toBe(409)
        expect(await r2.json()).toMatchObject({ valid: false, already_used: true })
        expect(base.tables.sejour_montees).toHaveLength(1)

        // l'autre personne du groupe monte avec son propre pass
        expect((await scanner(signerPass(CODE, 2))).status).toBe(200)
    })

    it('QR falsifié refusé (403), rien d’enregistré', async () => {
        semerPayee()
        const r = await scanner(signerPass(CODE, 1).replace(/.$/, c => (c === 'A' ? 'B' : 'A')))
        expect(r.status).toBe(403)
        expect(base.tables.sejour_montees).toHaveLength(0)
    })

    it('réservation non payée refusée', async () => {
        semerCommande('kkiapay')
        base.tables.sejour_reservations[0].options = [ligneNavette([jourBenin()])]
        expect((await scanner(signerPass(CODE, 1))).status).toBe(403)
        expect(base.tables.sejour_montees).toHaveLength(0)
    })

    it('mauvais jour et mauvais circuit refusés', async () => {
        semerPayee(['2020-01-01'])
        expect((await scanner(signerPass(CODE, 1))).status).toBe(403)
        semer()
        semerPayee()
        expect((await scanner(signerPass(CODE, 1), `/api/agent/sejours/valider?evenement_id=${EV}&navette_id=${NA2}`)).status).toBe(403)
        expect(base.tables.sejour_montees).toHaveLength(0)
    })

    it('réservé aux agents et administrateurs', async () => {
        semerPayee()
        auth.role = null
        expect((await scanner(signerPass(CODE, 1))).status).toBe(401)
    })

    describe('circuit à départs (rotations)', () => {
        const ALLER = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
        const RETOUR = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'
        const avecDepart = (id: string) => `${url}&depart_id=${id}`
        const semerDeparts = (creneaux: string[]) => {
            semerCommande('kkiapay', 'payee')
            base.tables.sejour_departs = [
                { id: ALLER, evenement_id: EV, navette_id: NA, sens: 'aller', heure: '07:00', point_depart: '', jours: [], vehicule_id: null, places: 20, actif: true },
                { id: RETOUR, evenement_id: EV, navette_id: NA, sens: 'retour', heure: '17:00', point_depart: '', jours: [], vehicule_id: null, places: 20, actif: true },
            ]
            base.tables.sejour_reservations[0].options = [{
                ...ligneNavette([jourBenin()]), creneaux: creneaux.map(depart_id => ({ jour: jourBenin(), depart_id })),
            }]
        }

        it('sans départ choisi : refusé, l’écran doit en proposer un', async () => {
            semerDeparts([ALLER])
            const r = await scanner(signerPass(CODE, 1))
            expect(r.status).toBe(400)
            expect((await r.json()).error).toMatch(/Choisissez le départ/)
            expect(base.tables.sejour_montees).toHaveLength(0)
        })

        it('vérifie CE départ ; un aller puis un retour le même jour sont deux montées', async () => {
            semerDeparts([ALLER])
            const refuse = await scanner(signerPass(CODE, 1), avecDepart(RETOUR))
            expect(refuse.status).toBe(403)
            expect((await refuse.json()).error).toBe('Pas réservé sur le départ de 17:00 (retour). Réservé : 07:00 (aller).')

            expect((await scanner(signerPass(CODE, 1), avecDepart(ALLER))).status).toBe(200)
            expect(base.tables.sejour_montees[0]).toMatchObject({ depart_id: ALLER, passager: 1 })
            const deja = await scanner(signerPass(CODE, 1), avecDepart(ALLER))
            expect(deja.status).toBe(409)
            expect((await deja.json()).error).toMatch(/07:00/)

            semer()
            semerDeparts([ALLER, RETOUR])
            expect((await scanner(signerPass(CODE, 1), avecDepart(ALLER))).status).toBe(200)
            expect((await scanner(signerPass(CODE, 1), avecDepart(RETOUR))).status).toBe(200)
            expect(base.tables.sejour_montees).toHaveLength(2)
        })

        it('départ d’un autre circuit ou id invalide : 400', async () => {
            semerDeparts([ALLER])
            expect((await scanner(signerPass(CODE, 1), `/api/agent/sejours/valider?evenement_id=${EV}&navette_id=${NA2}&depart_id=${ALLER}`)).status).toBe(400)
            expect((await scanner(signerPass(CODE, 1), avecDepart('pas-un-id'))).status).toBe(400)
            expect(base.tables.sejour_montees).toHaveLength(0)
        })
    })
})
