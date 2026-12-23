// ══════════════════════════════════════════════════════════════
//  TESTS — Contrat de paiement fixé avec l'application (21/12/2026).
//
//    · /api/checkout/verify : 202 { pending } tant que le prestataire n'a pas
//      tranché ; 4xx avec `code` sur échec définitif ; succès seulement si la
//      commande est mise à jour ou déjà payée avec CETTE transaction.
//    · Webhook Kkiapay : montant dû converti en XOF ; `order_id` lu dans le
//      `data` du widget, même encodé deux fois ; relecture non finale = attente.
//    · /api/logements/dossier-fee/checkout puis /api/mobile/dossiers.
//    · Boutique : commande `pending` AVANT le widget ({ a_payer }), soldée par
//      verify OU le webhook, stock décrémenté une seule fois.
//    · Billet : webhook Kkiapay avec `data.registration_id`.
//    · Fa / Permis : dossier ouvert par le serveur au paiement, un seul.
//
//  Aucune base, aucun réseau, aucun fichier .env : Supabase est une base en
//  mémoire, `fetch` une réponse simulée du prestataire. Taux EUR et montants :
//  valeurs de test, pas des tarifs.
// ══════════════════════════════════════════════════════════════
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { NextRequest } from 'next/server'

vi.hoisted(() => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://exemple.supabase.co'
    process.env.SUPABASE_SERVICE_ROLE_KEY = 'cle-service-test'
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'cle-anon-test'
})

// ─── Base en mémoire ──────────────────────────────────────────

type Ligne = Record<string, unknown>
/* `masquerDossiers` : n prochaines lectures de dossier_tracking rendent vide (dossier écrit par
   un appel concurrent juste après la lecture : course que l'index unique ferme). */
/* `refusMaj`, `refusAjout` : erreur rendue par les mises à jour ou les ajouts d'une table. */
const base = vi.hoisted(() => ({
    tables: {} as Record<string, Ligne[]>, masquerDossiers: 0, refusMaj: {} as Record<string, { code: string; message: string }>,
    refusAjout: {} as Record<string, { code: string; message: string }>,
}))

function fauxClient() {
    return {
        from(table: string) {
            const e = {
                op: null as null | 'select' | 'insert' | 'update' | 'delete',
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
                if (e.op === 'select' || e.op === null) {
                    res = table === 'dossier_tracking' && base.masquerDossiers > 0 ? (base.masquerDossiers--, []) : filtrer()
                } else if (e.op === 'insert') {
                    if (base.refusAjout[table]) return { data: null, error: base.refusAjout[table] }
                    for (const v of (Array.isArray(e.valeurs) ? e.valeurs : [e.valeurs]) as Ligne[]) {
                        // Unicité de `source_ref` (encaissements idempotents par transaction).
                        if (v.source_ref && lignes().some(l => l.source_ref === v.source_ref)) {
                            return { data: null, error: { code: '23505', message: 'duplicate key' } }
                        }
                        // Index unique RGB-dossier-tx-unique-20261221.sql : un dossier par transaction.
                        if (table === 'dossier_tracking' && v.transaction_id && lignes().some(l => l.transaction_id === v.transaction_id)) {
                            return { data: null, error: { code: '23505', message: 'duplicate key dossier_tracking_transaction_unique' } }
                        }
                        const l = { id: crypto.randomUUID(), ...v }
                        lignes().push(l)
                        res.push(l)
                    }
                } else if (e.op === 'update') {
                    if (base.refusMaj[table]) return { data: null, error: base.refusMaj[table] }
                    res = filtrer()
                    for (const l of res) Object.assign(l, e.valeurs as Ligne)
                } else if (e.op === 'delete') {
                    const gardees = lignes().filter(l => !e.filtres.every(f => f(l)))
                    base.tables[table] = gardees
                }
                const count = res.length
                if (e.limite !== undefined) res = res.slice(0, e.limite)
                if (e.op !== 'select' && e.op !== null && !e.retour) return { data: null, error: null }
                if (e.unique === 'single') return res[0] ? { data: res[0], error: null } : { data: null, error: { code: 'PGRST116', message: 'aucune ligne' } }
                if (e.unique === 'maybe') return { data: res[0] ?? null, error: null }
                return { data: res, error: null, count }
            }
            const q: Record<string, unknown> = {
                select() { if (e.op === null) e.op = 'select'; else e.retour = true; return q },
                insert(v: unknown) { e.op = 'insert'; e.valeurs = v; return q },
                update(v: unknown) { e.op = 'update'; e.valeurs = v; return q },
                delete() { e.op = 'delete'; return q },
                eq(c: string, v: unknown) { e.filtres.push(l => l[c] === v); return q },
                neq(c: string, v: unknown) { e.filtres.push(l => l[c] !== v); return q },
                gte(c: string, v: unknown) { e.filtres.push(l => String(l[c] ?? '') >= String(v ?? '')); return q },
                in(c: string, vs: unknown[]) { e.filtres.push(l => vs.includes(l[c])); return q },
                is(c: string, v: unknown) { e.filtres.push(l => (l[c] ?? null) === v); return q },
                // Forme PostgREST « a.is.null,a.neq.x » : OU de conditions simples.
                or(expr: string) {
                    const conds = expr.split(',').map(s => s.split('.'))
                    e.filtres.push(l => conds.some(([c, op, v]) =>
                        op === 'is' && v === 'null' ? l[c] == null : op === 'neq' ? l[c] !== v : op === 'eq' ? l[c] === v : false))
                    return q
                },
                ilike(c: string, motif: string) {
                    const re = new RegExp(`^${motif.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/%/g, '.*')}$`, 'i')
                    e.filtres.push(l => re.test(String(l[c] ?? ''))); return q
                },
                // not(c, 'is', v) : la garde des mises à jour en dépend ; les autres formes ne filtrent pas.
                not(c: string, op: string, v: unknown) { if (op === 'is') e.filtres.push(l => (l[c] ?? null) !== v); return q },
                order() { return q },
                limit(n: number) { e.limite = n; return q },
                single() { e.unique = 'single'; return q },
                maybeSingle() { e.unique = 'maybe'; return q },
                then(ok: (v: unknown) => unknown, ko: (x: unknown) => unknown) { return Promise.resolve(executer()).then(ok, ko) },
            }
            return q
        },
        async rpc() { return { data: null, error: null } },
        auth: { admin: { getUserById: async (id: string) => ({ data: { user: comptes.parId[id] ?? null } }) } },
    }
}

vi.mock('@supabase/supabase-js', () => ({ createClient: () => fauxClient() }))
vi.mock('@/lib/supabase-serveur', () => ({ supabaseServeur: fauxClient() }))

// ─── Effets de bord simulés ───────────────────────────────────

/* Jetons : « ok » = compte avec e-mail, « sansmail » = compte sans e-mail, « 2fa » = second facteur activé,
   tout autre = jeton refusé, aucun = parcours anonyme. */
vi.mock('@/lib/mobile-auth', async (original) => {
    const m = await original<typeof import('@/lib/mobile-auth')>()
    const compte = (req: Request) => {
        const a = req.headers.get('authorization') || ''
        return a === 'Bearer ok' ? { id: 'client-1', email: 'client@test.bj' }
            : a === 'Bearer sansmail' ? { id: 'client-2', email: '' } : null
    }
    return {
        ...m,
        // « 2fa » : vrai contrôle du second facteur (totp_secrets de la base en mémoire), sans preuve = refus.
        getMobileUser: async (req: Request) => req.headers.get('authorization') === 'Bearer 2fa'
            ? (await m.deuxiemeFacteurValide(req, 'client-2fa') ? { id: 'client-2fa', email: 'client@test.bj' } : null)
            : compte(req),
        preuveFacultative: async (req: Request) => (req.headers.get('authorization') ? (compte(req) ?? 'invalide') : null),
    }
})
vi.mock('@/lib/tax', async (original) => {
    const m = await original<typeof import('@/lib/tax')>()
    return { ...m, fromHt: (ht: number, d?: string | null) => m.fromHt(ht, d, 18), ttcFromHt: (ht: number, d?: string | null) => m.fromHt(ht, d, 18).ttc }
})
const TAUX_EUR = 655.957
vi.mock('@/lib/server-rates', () => ({
    toXOFStrict: async (n: number, d?: string | null) => {
        const c = String(d || 'XOF').toUpperCase()
        return c === 'XOF' ? Math.round(Number(n)) : c === 'EUR' ? Math.round(Number(n) * 655.957) : null
    },
}))
vi.mock('@/lib/api-guard', () => ({ guardPublic: () => null, guardPublicBody: async (req: Request) => ({ body: await req.json(), rejection: null }), flowKey: () => 'cle-test', PUBLIC_FORM_LIMIT: {}, requireNationaliteManager: async () => ({ ok: true }) }))
/* Recettes de nationalité et de recherche ancestrale inscrites (références). */
const recettes = vi.hoisted(() => ({ refs: [] as string[] }))
vi.mock('@/lib/nationality-income', () => ({ recordNationalityIncome: async (_db: unknown, p: { ref: string }) => { recettes.refs.push(p.ref) } }))
vi.mock('@/lib/nationality-payment-emails', () => ({ notifyStaffNationalityPayment: async () => undefined }))
vi.mock('@/lib/waf', () => ({ scanRequestBody: async (req: Request) => ({ body: await req.json(), rejection: null }) }))
/* Adresses vers lesquelles une facture de commande serait partie (aucun envoi réel). */
const factures = vi.hoisted(() => ({ destinataires: [] as string[] }))
vi.mock('@/lib/send-invoice-email', () => ({ sendInvoiceEmail: async (o: { toEmail: string }) => { factures.destinataires.push(o.toEmail) } }))
vi.mock('@/lib/classement/track', () => ({ markClientConverted: async () => undefined }))
vi.mock('@/lib/moyen-paiement-detail', () => ({ detaillerMoyenPaiement: async () => null }))
vi.mock('@/lib/document-numbering', () => ({ nextDocumentNumber: async () => 'F-TEST-0001' }))
vi.mock('@/lib/event-ticket-email', () => ({ envoyerBilletParEmail: async () => ({ ok: true }) }))
vi.mock('@/lib/event-tickets', () => ({ createTicketForRegistration: async () => ({ ticket_code: 'T-TEST', qr_data: 'QR' }) }))
/* Compte portant l'e-mail d'une commande : aucun par défaut ; un test le fixe. */
const comptes = vi.hoisted(() => ({ parEmail: null as string | null, parId: {} as Record<string, { id: string; email: string }> }))
vi.mock('@/lib/auth-lookup', () => ({ idCompteParEmail: async () => comptes.parEmail }))
vi.mock('@/lib/erp-invoice', () => ({ createErpInvoiceForOrder: async () => undefined }))
/* Facture d'un paiement de service : établie, ou refusée quand un test pose `panne`. */
const factureService = vi.hoisted(() => ({ panne: false }))
vi.mock('@/lib/service-invoice', () => ({
    facturerPaiementService: async () => (factureService.panne ? { ok: false, erreur: 'base injoignable' } : { ok: true, id: 'facture-1', numero: 'F-TEST-1' }),
}))
vi.mock('@/lib/client-auth', () => ({ getClientUser: async () => ({ id: 'client-1', email: 'client@test.bj' }) }))
vi.mock('@supabase/ssr', () => ({
    createServerClient: () => ({ auth: { getUser: async () => ({ data: { user: { id: 'client-1', email: 'client@test.bj' } } }) } }),
}))
vi.mock('@/lib/email', async (original) => ({
    ...(await original<typeof import('@/lib/email')>()),
    sendEmail: async () => ({ success: true }),
}))
vi.mock('@/lib/sejours-paiement', async (original) => ({
    ...(await original<typeof import('@/lib/sejours-paiement')>()),
    confirmerPaiementSejour: async () => undefined,
}))

/** Réponse simulée des prestataires (aucun appel ne sort). */
const prestataire = vi.hoisted(() => ({ kk: { status: 'SUCCESS', amount: 0 } as Record<string, unknown>, feda: { status: 'approved', amount: 0 } as Record<string, unknown>, paypal: {} as Record<string, unknown> }))
/** Réponse forcée de la route interne « recherche ancestrale » appelée par le webhook ; null : la vraie route. */
const relais = vi.hoisted(() => ({ reponse: null as null | (() => Response) }))
vi.stubGlobal('fetch', async (url: string | URL, init?: RequestInit) => {
    const u = String(url)
    if (u.includes('/api/nationality/recherche-ancestrale')) {
        return relais.reponse ? relais.reponse() : rechercheAncestrale(requete('/api/nationality/recherche-ancestrale', JSON.parse(String(init?.body))))
    }
    const corps = u.includes('kkiapay.me') ? prestataire.kk
        : u.includes('fedapay.com') ? { 'v1/transaction': prestataire.feda }
            // PayPal : jeton puis vérification de signature du webhook, simulés.
            : u.includes('paypal.com') ? (u.includes('oauth2') ? { access_token: 'jeton-test' } : u.includes('/checkout/orders/') ? prestataire.paypal : { verification_status: 'SUCCESS' })
                : {}
    return new Response(JSON.stringify(corps), { status: 200, headers: { 'content-type': 'application/json' } })
})

import { POST as verifier } from '@/app/api/checkout/verify/route'
import { POST as webhookKkiapay } from '@/app/api/webhooks/kkiapay/route'
import { POST as commanderFrais } from '@/app/api/logements/dossier-fee/checkout/route'
import { POST as ouvrirDossier } from '@/app/api/mobile/dossiers/route'
import { PATCH as confirmerInscription, POST as inscrireApp } from '@/app/api/mobile/events/route'
import { POST as webhookFedapay } from '@/app/api/webhooks/fedapay/route'
import { POST as confirmerFactureClient } from '@/app/api/client/payment/confirm/route'
import { POST as commanderBoutique } from '@/app/api/mobile/orders/route'
import { POST as commanderFa } from '@/app/api/services/fa-checkout/route'
import { confirmDocumentPayment } from '@/lib/document-payment'
import { POST as creerCommande } from '@/app/api/checkout/route'
import { POST as propositionPayee } from '@/app/api/ai/proposal-paid/route'
import { POST as signerProposition } from '@/app/api/mobile/proposals/[id]/sign/route'
import { POST as webhookStripe } from '@/app/api/webhooks/stripe/route'
import { POST as webhookPaypal } from '@/app/api/webhooks/paypal/route'
import { POST as rechercheAncestrale } from '@/app/api/nationality/recherche-ancestrale/route'
import { POST as saisirNationalite } from '@/app/api/admin/nationalite/route'
import { POST as webhookZeyow } from '@/app/api/webhooks/zeyow/route'
import { POST as ouvrirDossierLogement } from '@/app/api/logements/dossier/route'
import { GET as lirePortail } from '@/app/api/portail/[id]/route'
import { POST as capturerPaypal } from '@/app/api/client/payment/paypal/capture/route'
import { POST as inscrireSite } from '@/app/api/events/[id]/register/route'
import Stripe from 'stripe'
import { montantStripe } from '@/lib/stripe-montant'

const ORDER = '66666666-6666-4666-8666-666666666666'
const AUTRE = '77777777-7777-4777-8777-777777777777'

let ip = 1
const requete = (url: string, corps: unknown, entetes: Record<string, string> = {}) =>
    new NextRequest(`https://exemple.test${url}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-real-ip': `198.51.100.${ip++}`, ...entetes },
        body: JSON.stringify(corps),
    })

function commande(p: Ligne = {}) {
    const l = {
        id: ORDER, amount: 1000, currency: 'XOF', payment_method: 'kkiapay', payment_status: 'pending', transaction_id: null,
        cart_items: [], customer_email: 'client@test.bj', customer_name: 'Client', customer_phone: '',
        shipping_zone: null, shipping_fee: 0, product_id: null, quantity: 1, product_title: 'Test', ...p,
    }
    base.tables.orders.push(l)
    return l
}
const statut = (id = ORDER) => base.tables.orders.find(o => o.id === id)?.payment_status
const verify = (tx = 'tx-1', order_id = ORDER) => verifier(requete('/api/checkout/verify', { order_id, transaction_id: tx }))

beforeEach(() => {
    base.tables = {
        settings: [
            { key: 'kkiapay_private_key', value: 'cle-privee' },
            { key: 'kkiapay_public_key', value: 'cle-publique' },
            { key: 'kkiapay_secret_key', value: 'cle-secrete' },
            { key: 'kkiapay_webhook_secret', value: 'secret-webhook' },
            { key: 'fedapay_secret_key', value: 'cle-fedapay' },
        ],
        orders: [], documents_financiers: [], event_registrations: [], dossier_tracking: [],
        nationality_applications: [], myafro_recap_requests: [], webhook_failures: [],
        page_sections: [], client_profiles: [{ id: 'client-1', nom: 'Doe', prenom: 'Jane', phone: '+229 01' }],
        // Prospect Logement déposé avec l'e-mail du compte « ok » (/api/logements/lead).
        logement_leads: [{ id: 'lead-42', email: 'client@test.bj' }],
        paiements_manuels: [], ai_client_proposals: [], notifications: [],
    }
    prestataire.kk = { status: 'SUCCESS', amount: 1000 }
    prestataire.feda = { status: 'approved', amount: 1000 }
    base.masquerDossiers = 0
    base.refusMaj = {}
    base.refusAjout = {}
    comptes.parEmail = null
    comptes.parId = {}
    factureService.panne = false
    recettes.refs = []
    factures.destinataires = []
})

// ═══ /api/checkout/verify ═════════════════════════════════════

describe('/api/checkout/verify : contrat avec l’app', () => {
    it.each(['PENDING', 'TRANSACTION_NOT_FOUND'])('Kkiapay %s : 202 { pending }, commande intacte', async (s) => {
        commande()
        prestataire.kk = { status: s }
        const res = await verify()
        expect(res.status).toBe(202)
        expect(await res.json()).toEqual({ success: false, pending: true })
        expect(statut()).toBe('pending')
    })

    it('Kkiapay FAILED : 400 PAIEMENT_REFUSE', async () => {
        commande()
        prestataire.kk = { status: 'FAILED' }
        const res = await verify()
        expect(res.status).toBe(400)
        expect(await res.json()).toMatchObject({ success: false, code: 'PAIEMENT_REFUSE' })
        expect(statut()).toBe('pending')
    })

    it('Kkiapay sans statut : 502 (à réessayer), jamais pending ni refus', async () => {
        commande()
        prestataire.kk = { message: 'erreur' }
        expect((await verify()).status).toBe(502)
    })

    it('montant insuffisant : 400 MONTANT_INCORRECT', async () => {
        commande()
        prestataire.kk = { status: 'SUCCESS', amount: 10 }
        const res = await verify()
        expect(res.status).toBe(400)
        expect(await res.json()).toMatchObject({ code: 'MONTANT_INCORRECT' })
    })

    it('commande en EUR : comparée en XOF converti', async () => {
        commande({ amount: 10, currency: 'EUR' })
        prestataire.kk = { status: 'SUCCESS', amount: 10 }
        expect(await (await verify()).json()).toMatchObject({ code: 'MONTANT_INCORRECT' })
        prestataire.kk = { status: 'SUCCESS', amount: Math.round(10 * TAUX_EUR) }
        expect(await (await verify('tx-2')).json()).toEqual({ success: true })
        expect(statut()).toBe('completed')
    })

    it('transaction déjà payée sur une autre commande : 400 TRANSACTION_DEJA_UTILISEE', async () => {
        commande()
        commande({ id: AUTRE, payment_status: 'completed', transaction_id: 'tx-1' })
        const res = await verify()
        expect(res.status).toBe(400)
        expect(await res.json()).toMatchObject({ code: 'TRANSACTION_DEJA_UTILISEE' })
    })

    it('FedaPay pending : 202 ; declined : 400 PAIEMENT_REFUSE', async () => {
        commande({ payment_method: 'fedapay' })
        prestataire.feda = { status: 'pending' }
        const r1 = await verify()
        expect(r1.status).toBe(202)
        expect(await r1.json()).toEqual({ success: false, pending: true })
        prestataire.feda = { status: 'declined' }
        const r2 = await verify()
        expect(r2.status).toBe(400)
        expect(await r2.json()).toMatchObject({ code: 'PAIEMENT_REFUSE' })
    })

    it('commande abandonnée : plus de succès sans mise à jour (409 COMMANDE_NON_PAYABLE + trace)', async () => {
        commande({ payment_status: 'abandoned' })
        const res = await verify()
        expect(res.status).toBe(409)
        expect(await res.json()).toMatchObject({ success: false, code: 'COMMANDE_NON_PAYABLE', payment_status: 'abandoned' })
        expect(statut()).toBe('abandoned')
        expect(base.tables.webhook_failures).toHaveLength(1)
    })

    it('déjà payée par une AUTRE transaction : 409, pas succès', async () => {
        commande({ payment_status: 'completed', transaction_id: 'tx-ancienne' })
        expect((await verify()).status).toBe(409)
    })

    it('déjà payée par CETTE transaction : succès idempotent', async () => {
        commande({ payment_status: 'completed', transaction_id: 'tx-1' })
        expect(await (await verify()).json()).toMatchObject({ success: true })
    })

    it('commande « failed » (premier essai échoué) puis transaction vérifiée : payée', async () => {
        commande({ payment_status: 'failed', transaction_id: 'tx-echouee' })
        expect(await (await verify()).json()).toEqual({ success: true })
        expect(base.tables.orders[0]).toMatchObject({ payment_status: 'completed', transaction_id: 'tx-1' })
    })
})

// ═══ Webhook Kkiapay ══════════════════════════════════════════

describe('webhook Kkiapay : montant converti, order_id du widget', () => {
    const appel = (stateData: unknown, tx = 'tx-w') => webhookKkiapay(requete('/api/webhooks/kkiapay',
        { transactionId: tx, isPaymentSucces: true, event: 'transaction.success', stateData },
        { 'x-kkiapay-secret': 'secret-webhook' }))

    it('commande EUR : 10 XOF ne soldent pas 10 EUR', async () => {
        commande({ amount: 10, currency: 'EUR' })
        prestataire.kk = { status: 'SUCCESS', amount: 10 }
        await appel(JSON.stringify({ order_id: ORDER }))
        expect(statut()).not.toBe('completed')
    })

    it('commande EUR : montant converti encaissé → payée', async () => {
        commande({ amount: 10, currency: 'EUR' })
        prestataire.kk = { status: 'SUCCESS', amount: Math.round(10 * TAUX_EUR) }
        const res = await appel(JSON.stringify({ order_id: ORDER }))
        expect(await res.json()).toMatchObject({ ok: true })
        expect(statut()).toBe('completed')
    })

    it('data du widget encodé deux fois : order_id retrouvé', async () => {
        commande()
        await appel(JSON.stringify(JSON.stringify({ order_id: ORDER })))
        expect(statut()).toBe('completed')
    })

    it('relecture Kkiapay pas encore finale : commande laissée en attente', async () => {
        commande()
        prestataire.kk = { status: 'PENDING' }
        await appel(JSON.stringify({ order_id: ORDER }))
        expect(statut()).toBe('pending')
    })
})

// ═══ Frais de dossier Logement ════════════════════════════════

describe('/api/logements/dossier-fee/checkout puis /api/mobile/dossiers', () => {
    const frais = (auth?: string) => commanderFrais(requete('/api/logements/dossier-fee/checkout', {}, auth ? { authorization: auth } : {}))
    const fixer = (ht: number, devise = 'EUR') => base.tables.page_sections.push({
        page: 'logement', section_key: 'form_settings', content: { dossier_amount: ht, dossier_currency: devise },
    })
    const ttcXof = Math.round(118 * TAUX_EUR)

    it('sans jeton ou jeton refusé : 401 ; compte sans e-mail : 403', async () => {
        fixer(100)
        expect((await frais()).status).toBe(401)
        expect((await frais('Bearer mauvais')).status).toBe(401)
        const r = await frais('Bearer sansmail')
        expect(r.status).toBe(403)
        expect(await r.json()).toMatchObject({ code: 'COMPTE_SANS_EMAIL' })
        expect(base.tables.orders).toHaveLength(0)
    })

    it('frais non fixés : 409 FRAIS_NON_FIXES', async () => {
        const r = await frais('Bearer ok')
        expect(r.status).toBe(409)
        expect(await r.json()).toMatchObject({ code: 'FRAIS_NON_FIXES' })
    })

    it('commande pending au tarif serveur TTC en XOF, sans produit', async () => {
        fixer(100)
        const r = await frais('Bearer ok')
        expect(r.status).toBe(200)
        const j = await r.json()
        expect(j).toEqual({ order_id: expect.any(String), amount_xof: ttcXof })
        expect(base.tables.orders[0]).toMatchObject({
            id: j.order_id, amount: ttcXof, currency: 'XOF', payment_status: 'pending',
            customer_email: 'client@test.bj', product_id: null,
        })
        expect((base.tables.orders[0].cart_items as Ligne[])[0]).toMatchObject({ service: 'logement-dossier' })
    })

    const fraisProjet = () => commanderFrais(requete('/api/logements/dossier-fee/checkout',
        { formule: 'Mensualité', lead_id: 'lead-42', notes: '  Bien visé : F4   (Ouidah).  ' }, { authorization: 'Bearer ok' }))

    it('corps borné : formule hors liste et prospect invalide écartés, notes tronquées à 1000', async () => {
        fixer(100)
        await commanderFrais(requete('/api/logements/dossier-fee/checkout',
            { formule: 'Gratuit', lead_id: 'x; drop', notes: 'a'.repeat(5000) }, { authorization: 'Bearer ok' }))
        const l = (base.tables.orders[0].cart_items as Ligne[])[0]
        expect(l).toMatchObject({ formule: null, lead_id: null })
        expect(String(l.notes_client)).toHaveLength(1000)
    })

    it('parcours complet : verify ouvre le dossier Logement côté serveur ; ancienne app → 200 exists', async () => {
        fixer(100)
        const { order_id } = await (await fraisProjet()).json()
        prestataire.kk = { status: 'SUCCESS', amount: ttcXof }
        expect(await (await verify('tx-logement', order_id)).json()).toEqual({ success: true })
        expect(base.tables.dossier_tracking).toHaveLength(1)
        expect(base.tables.dossier_tracking[0]).toMatchObject({ service_type: 'Logement', transaction_id: 'tx-logement', source: 'mobile', client_email: 'client@test.bj' })
        expect(base.tables.dossier_tracking[0].notes).toBe('Frais de constitution de dossier réglés. Bien visé : F4 (Ouidah). Formule souhaitée : Mensualité. Prospect : lead-42.')
        const r = await ouvrirDossier(requete('/api/mobile/dossiers', { service_type: 'Logement', transaction_id: 'tx-logement' }, { authorization: 'Bearer ok' }))
        expect(r.status).toBe(200)
        expect(await r.json()).toMatchObject({ exists: true, id: base.tables.dossier_tracking[0].id })
        expect(base.tables.dossier_tracking).toHaveLength(1)
    })

    it('app sans confirmation : le webhook solde les frais et ouvre le dossier Logement', async () => {
        fixer(100)
        const { order_id } = await (await fraisProjet()).json()
        prestataire.kk = { status: 'SUCCESS', amount: ttcXof }
        await appelWebhook(JSON.stringify({ order_id }), 'tx-logement-w')
        expect(base.tables.dossier_tracking).toHaveLength(1)
        expect(base.tables.dossier_tracking[0]).toMatchObject({ service_type: 'Logement', transaction_id: 'tx-logement-w' })
    })

    it('la commande logement n’ouvre pas un autre service (409), dossier serveur pas encore lu', async () => {
        fixer(100)
        const { order_id } = await (await frais('Bearer ok')).json()
        prestataire.kk = { status: 'SUCCESS', amount: ttcXof }
        await verify('tx-logement', order_id)
        base.masquerDossiers = 1
        const r = await ouvrirDossier(requete('/api/mobile/dossiers', { service_type: 'Permis de Conduire', transaction_id: 'tx-logement' }, { authorization: 'Bearer ok' }))
        expect(r.status).toBe(409)
        expect(await r.json()).toMatchObject({ code: 'TRANSACTION_AUTRE_SERVICE' })
        expect(base.tables.dossier_tracking.filter(d => d.service_type === 'Permis de Conduire')).toHaveLength(0)
    })

    it('tarif toujours contrôlé : encaissement inférieur refusé par verify, aucun dossier', async () => {
        fixer(100)
        const { order_id } = await (await frais('Bearer ok')).json()
        prestataire.kk = { status: 'SUCCESS', amount: Math.round(ttcXof / 2) }
        const r = await verify('tx-logement', order_id)
        expect(r.status).toBe(400)
        expect(await r.json()).toMatchObject({ code: 'MONTANT_INCORRECT' })
        expect(base.tables.dossier_tracking).toHaveLength(0)
    })

    it('tarif relevé entre-temps : la voie de l’ancienne app refuse toujours (402)', async () => {
        fixer(100)
        const { order_id } = await (await frais('Bearer ok')).json()
        prestataire.kk = { status: 'SUCCESS', amount: ttcXof }
        await verify('tx-logement', order_id)
        base.tables.page_sections[0].content = { dossier_amount: 200, dossier_currency: 'EUR' } // tarif relevé entre-temps
        base.masquerDossiers = 1
        const r = await ouvrirDossier(requete('/api/mobile/dossiers', { service_type: 'logement', transaction_id: 'tx-logement' }, { authorization: 'Bearer ok' }))
        expect(r.status).toBe(402)
    })
})

// ═══ Succès seulement si CETTE transaction est rattachée ══════

describe('mobile/events PATCH : inscription déjà réglée', () => {
    const REG = '88888888-8888-4888-8888-888888888888'
    const inscription = (p: Ligne) => base.tables.event_registrations.push({
        id: REG, event_id: 'ev-1', email: 'client@test.bj', full_name: 'Jane Doe', phone: '', amount_paid: 1000,
        payment_status: 'completed', ticket_type: 'standard', transaction_id: null, ...p,
    })
    const patch = (tx = 'tx-1') => confirmerInscription(requete('/api/mobile/events', { registration_id: REG, transaction_id: tx }, { authorization: 'Bearer ok' }))

    it('réglée par CETTE transaction : succès idempotent', async () => {
        inscription({ transaction_id: 'tx-1' })
        const r = await patch()
        expect(r.status).toBe(200)
        expect(await r.json()).toMatchObject({ ok: true })
    })

    it('réglée sans transaction : paiement vérifié → 409 COMMANDE_NON_PAYABLE + trace', async () => {
        inscription({})
        const r = await patch()
        expect(r.status).toBe(409)
        expect(await r.json()).toMatchObject({ code: 'COMMANDE_NON_PAYABLE' })
        expect(base.tables.webhook_failures).toHaveLength(1)
    })

    it('réglée par une autre transaction, référence non encaissée : 409 sans trace', async () => {
        inscription({ transaction_id: 'tx-ancienne' })
        prestataire.kk = { status: 'FAILED' }
        expect((await patch()).status).toBe(409)
        expect(base.tables.webhook_failures).toHaveLength(0)
    })
})

describe('documents : alreadyPaid seulement pour la transaction du document', () => {
    const DOC = '99999999-9999-4999-8999-999999999999'
    const DOC_B = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
    const document = (p: Ligne) => base.tables.documents_financiers.push({
        id: DOC, type: 'facture', numero: 'F-1', total: 1000, currency: 'XOF', status: 'paye',
        client_id: 'client-1', client_email: 'client@test.bj', payment_transaction_id: 'tx-solde', notes: null, ...p,
    })
    const confirmer = (tx: string, docId = DOC) => confirmDocumentPayment({ docId, provider: 'kkiapay', transactionId: tx })

    it('payé par cette transaction (solde ou acompte inscrit) : alreadyPaid', async () => {
        document({})
        base.tables.paiements_manuels = [{ id: 'p1', document_id: DOC, reference: 'tx-acompte', montant: 400 }]
        expect(await confirmer('tx-solde')).toMatchObject({ success: true, alreadyPaid: true })
        expect(await confirmer('tx-acompte')).toMatchObject({ success: true, alreadyPaid: true })
    })

    it('payé par une autre transaction : 409 COMMANDE_NON_PAYABLE + trace', async () => {
        document({})
        expect(await confirmer('tx-autre')).toMatchObject({ success: false, status: 409, code: 'COMMANDE_NON_PAYABLE' })
        expect(base.tables.webhook_failures).toHaveLength(1)
    })

    // Contrat du 21/12 (Important 1) : un refus de l'opérateur n'est plus un 402.
    it('payé, référence refusée chez Kkiapay : 400 PAIEMENT_REFUSE, aucune trace', async () => {
        document({})
        prestataire.kk = { status: 'FAILED' }
        expect(await confirmer('tx-inventee')).toMatchObject({ success: false, status: 400, code: 'PAIEMENT_REFUSE' })
        expect(base.tables.webhook_failures).toHaveLength(0)
    })

    it('transaction déjà inscrite sur un AUTRE document : 409 TRANSACTION_DEJA_UTILISEE, B reste impayé', async () => {
        document({ id: DOC_B, status: 'envoye', payment_transaction_id: null })
        base.tables.paiements_manuels = [{ id: 'p1', document_id: DOC, reference: 'tx-1', montant: 1000, source_ref: 'payment:kkiapay:tx-1' }]
        expect(await confirmer('tx-1', DOC_B)).toMatchObject({ success: false, status: 409, code: 'TRANSACTION_DEJA_UTILISEE' })
        expect(base.tables.documents_financiers[0].status).toBe('envoye')
    })

    it('/api/client/payment/confirm : même règle (409 si autre transaction, succès si la sienne)', async () => {
        document({})
        const appel = (tx: string) => confirmerFactureClient(requete('/api/client/payment/confirm', { doc_id: DOC, provider: 'kkiapay', transaction_id: tx }))
        const r1 = await appel('tx-autre')
        expect(r1.status).toBe(409)
        expect(await r1.json()).toMatchObject({ code: 'COMMANDE_NON_PAYABLE' })
        expect(base.tables.webhook_failures).toHaveLength(1)
        expect(await (await appel('tx-solde')).json()).toMatchObject({ success: true, already_paid: true })
    })
})

describe('webhook FedaPay : failed accepté, commande non payable tracée', () => {
    const appel = () => webhookFedapay(requete('/api/webhooks/fedapay', { entity: 'transaction', object: { id: 'tx-f', meta: { order_id: ORDER } } }))

    it('commande « failed » puis transaction approuvée : payée', async () => {
        commande({ payment_method: 'fedapay', payment_status: 'failed' })
        await appel()
        expect(base.tables.orders[0]).toMatchObject({ payment_status: 'completed', transaction_id: 'tx-f' })
    })

    it('commande abandonnée : jamais « ok », trace, commande intacte', async () => {
        commande({ payment_method: 'fedapay', payment_status: 'abandoned' })
        const r = await appel()
        expect(await r.json()).toMatchObject({ ok: false })
        expect(statut()).toBe('abandoned')
        expect(base.tables.webhook_failures).toHaveLength(1)
    })
})

// ═══ Défauts du 21/12 : paiements soldés par le serveur ═══════

const appelWebhook = (stateData: unknown, tx: string) => webhookKkiapay(requete('/api/webhooks/kkiapay',
    { transactionId: tx, isPaymentSucces: true, event: 'transaction.success', stateData },
    { 'x-kkiapay-secret': 'secret-webhook' }))

describe('boutique : commande à payer AVANT le widget (POST /api/mobile/orders { a_payer })', () => {
    const PROD = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'
    const produit = () => { base.tables.products = [{ id: PROD, title: 'Pagne', price: 1000, sale_price: null, currency: 'XOF', stock: 5, is_active: true }] }
    const corps = (p: Ligne = {}) => ({
        a_payer: true, customer_name: 'Jane Doe', customer_phone: '+229 0102030405',
        cart_items: [{ product_id: PROD, quantity: 2 }],
        shipping: { zone: 'benin', country: 'Bénin', address: 'Rue 1', city: 'Cotonou' }, ...p,
    })
    const aPayer = (p: Ligne = {}, auth = 'Bearer ok') =>
        commanderBoutique(requete('/api/mobile/orders', corps(p), auth ? { authorization: auth } : {}))
    const stock = () => base.tables.products[0].stock

    it('sans jeton : 401, rien d’écrit', async () => {
        produit()
        expect((await aPayer({}, '')).status).toBe(401)
        expect(base.tables.orders).toHaveLength(0)
    })

    it('commande pending au total serveur, rend { order_id, amount_xof } ; stock intact', async () => {
        produit()
        const r = await aPayer({ amount: 1 })
        expect(r.status).toBe(200)
        const j = await r.json()
        // 2 × 1000 HT + TVA 18 %, livraison Bénin 0 ; le `amount` du corps est ignoré.
        expect(j).toEqual({ order_id: expect.any(String), amount_xof: 2360 })
        expect(base.tables.orders[0]).toMatchObject({
            id: j.order_id, amount: 2360, currency: 'XOF', payment_status: 'pending', payment_method: 'kkiapay',
            source: 'mobile', customer_email: 'client@test.bj', shipping_zone: 'benin',
        })
        expect(stock()).toBe(5)
    })

    it('coupon refusé : 400 COUPON_INVALIDE, aucune commande', async () => {
        produit()
        const r = await aPayer({ coupon_id: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc' })
        expect(r.status).toBe(400)
        expect(await r.json()).toMatchObject({ code: 'COUPON_INVALIDE' })
        expect(base.tables.orders).toHaveLength(0)
    })

    it('verify solde la commande : stock décrémenté une fois, expédition lancée, rejeu sans effet', async () => {
        produit()
        const { order_id, amount_xof } = await (await aPayer()).json()
        prestataire.kk = { status: 'SUCCESS', amount: amount_xof }
        expect(await (await verify('tx-b', order_id)).json()).toEqual({ success: true })
        expect(stock()).toBe(3)
        expect(base.tables.orders[0]).toMatchObject({ payment_status: 'completed', transaction_id: 'tx-b', shipping_status: 'preparing' })
        expect(base.tables.order_tracking_events).toHaveLength(1)
        expect(await (await verify('tx-b', order_id)).json()).toMatchObject({ success: true })
        expect(stock()).toBe(3)
        expect(base.tables.order_tracking_events).toHaveLength(1)
    })

    it('app sans confirmation : le webhook (data.order_id) solde ; verify ensuite ne redécrémente pas', async () => {
        produit()
        const { order_id, amount_xof } = await (await aPayer()).json()
        prestataire.kk = { status: 'SUCCESS', amount: amount_xof }
        await appelWebhook(JSON.stringify({ order_id }), 'tx-w-b')
        expect(base.tables.orders[0]).toMatchObject({ payment_status: 'completed', transaction_id: 'tx-w-b' })
        expect(stock()).toBe(3)
        await appelWebhook(JSON.stringify({ order_id }), 'tx-w-b') // relivraison
        expect(await (await verify('tx-w-b', order_id)).json()).toMatchObject({ success: true })
        expect(stock()).toBe(3)
    })

    it('montant encaissé inférieur : commande non soldée, stock intact', async () => {
        produit()
        const { order_id } = await (await aPayer()).json()
        prestataire.kk = { status: 'SUCCESS', amount: 100 }
        expect((await verify('tx-b', order_id)).status).toBe(400)
        expect(statut(order_id)).toBe('pending')
        expect(stock()).toBe(5)
    })
})

describe('boutique : ancienne app (c1dc1e11), commande envoyée APRÈS le paiement, sans zone', () => {
    const PROD = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'
    const traces = () => base.tables.webhook_failures
    // Corps exact de CheckoutScreen.tsx (c1dc1e11) : pays en texte libre, ni zone ni devis.
    const envoyer = (pays: string, tx = 'tx-vieille', p: Ligne = {}) => commanderBoutique(requete('/api/mobile/orders', {
        client_id: 'client-1', customer_name: 'Jane Doe', customer_phone: '+33 6 01 02 03 04', customer_email: 'client@test.bj',
        cart_items: [{ product_id: PROD, title: 'Pagne', quantity: 2, unit_price: 1000 }],
        amount: 2360, currency: 'XOF', transaction_id: tx,
        shipping: { address: '1 rue de la Paix', city: 'Paris', postal: '75002', country: pays, notes: null }, ...p,
    }, { authorization: 'Bearer ok' }))
    beforeEach(() => {
        base.tables.products = [{ id: PROD, title: 'Pagne', price: 1000, sale_price: null, currency: 'XOF', stock: 5, is_active: true }]
        prestataire.kk = { status: 'SUCCESS', amount: 2360 }
    })

    it.each(['France', 'République du Bénin'])('payée pour « %s » : commande enregistrée sans port, équipe prévenue une fois', async (pays) => {
        const r = await envoyer(pays)
        expect(r.status).toBe(200)
        expect(base.tables.orders).toMatchObject([{ payment_status: 'completed', transaction_id: 'tx-vieille', amount: 2360, shipping_zone: null, shipping_fee: 0, shipping_country: pays }])
        expect(base.tables.products[0].stock).toBe(3)
        expect(traces()).toMatchObject([{ event_type: 'port_non_percu', reference: 'tx-vieille', payload: { encaisse_xof: 2360, pays } }])
        expect(base.tables.messages).toHaveLength(1)
        expect(await (await envoyer(pays)).json()).toMatchObject({ ok: true }) // rejeu de la file
        expect(base.tables.orders).toHaveLength(1)
        expect(traces()).toHaveLength(1)
    })

    it('payée pour « Bénin » : livraison gratuite, aucune trace', async () => {
        expect((await envoyer('Bénin')).status).toBe(200)
        expect(base.tables.orders).toMatchObject([{ shipping_zone: 'benin', shipping_fee: 0 }])
        expect(traces()).toHaveLength(0)
    })

    it.each<[string, () => unknown, number]>([
        ['stock épuisé entre-temps', () => { base.tables.products[0].stock = 1 }, 400],
        ['montant insuffisant', () => { prestataire.kk = { status: 'SUCCESS', amount: 100 } }, 402],
        ['écriture refusée par la base', () => { base.refusAjout.orders = { code: 'XX000', message: 'panne' } }, 500],
    ])('payée puis refusée (%s) : une seule trace, même rejouée dix fois', async (_n, poser, http) => {
        poser()
        for (let i = 0; i < 10; i++) expect((await envoyer('France')).status).toBe(http)
        expect(base.tables.orders).toHaveLength(0)
        expect(traces()).toMatchObject([{ event_type: 'commande_mobile_non_enregistree', reference: 'tx-vieille', payload: { encaisse_xof: prestataire.kk.amount } }])
        expect(base.tables.messages).toHaveLength(1)
    })

    it('paiement non confirmé : 402, aucune trace', async () => {
        prestataire.kk = { status: 'FAILED' }
        expect((await envoyer('France')).status).toBe(402)
        expect(traces()).toHaveLength(0)
    })

    it('devis et commande à payer : la zone reste exigée hors Bénin', async () => {
        for (const p of [{ devis: true }, { a_payer: true }]) {
            const r = await envoyer('France', 'tx-neuve', p)
            expect(r.status).toBe(400)
            expect(await r.json()).toMatchObject({ code: 'ZONE_REQUISE' })
        }
        expect(base.tables.orders).toHaveLength(0)
    })
})

describe('billet : webhook Kkiapay avec data.registration_id', () => {
    const REG = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd'
    const inscription = (p: Ligne = {}) => {
        base.tables.events = [{ id: 'ev-1', slug: 'gala', title: 'Gala', price_standard: 1000, price_vip: null, currency: 'XOF' }]
        base.tables.event_registrations.push({
            id: REG, event_id: 'ev-1', email: 'client@test.bj', full_name: 'Jane Doe', phone: '', amount_paid: 0,
            payment_status: 'pending', ticket_type: 'standard', transaction_id: null, ...p,
        })
    }
    const donnees = JSON.stringify({ registration_id: REG, type: 'billet' })
    const reg = () => base.tables.event_registrations[0]

    it('paiement au prix TTC converti en XOF : inscription réglée par cette transaction', async () => {
        inscription()
        prestataire.kk = { status: 'SUCCESS', amount: 1180 }
        const r = await appelWebhook(donnees, 'tx-billet')
        expect(await r.json()).toMatchObject({ ok: true })
        expect(reg()).toMatchObject({ payment_status: 'completed', transaction_id: 'tx-billet', payment_method: 'kkiapay' })
        expect(base.tables.webhook_failures).toHaveLength(0)
    })

    it('montant insuffisant : inscription en attente, trace webhook_failures', async () => {
        inscription()
        prestataire.kk = { status: 'SUCCESS', amount: 1000 } // le HT, pas le TTC
        const r = await appelWebhook(donnees, 'tx-billet')
        expect(await r.json()).toMatchObject({ ok: false })
        expect(reg().payment_status).toBe('pending')
        expect(base.tables.webhook_failures).toHaveLength(1)
    })

    it('déjà réglée par une autre transaction : jamais un succès, une seule trace', async () => {
        inscription({ payment_status: 'completed', transaction_id: 'tx-ancienne' })
        prestataire.kk = { status: 'SUCCESS', amount: 1180 }
        expect(await (await appelWebhook(donnees, 'tx-billet')).json()).toMatchObject({ ok: false })
        expect(reg().transaction_id).toBe('tx-ancienne')
        expect(base.tables.webhook_failures).toHaveLength(1)
    })

    it('relivraison après le PATCH de l’app (même transaction) : succès idempotent', async () => {
        inscription({ payment_status: 'completed', transaction_id: 'tx-billet' })
        expect(await (await appelWebhook(donnees, 'tx-billet')).json()).toMatchObject({ ok: true })
        expect(base.tables.webhook_failures).toHaveLength(0)
    })

    it('relecture Kkiapay pas finale : inscription en attente, aucune trace', async () => {
        inscription()
        prestataire.kk = { status: 'PENDING' }
        await appelWebhook(donnees, 'tx-billet')
        expect(reg().payment_status).toBe('pending')
        expect(base.tables.webhook_failures).toHaveLength(0)
    })
})

describe('Fa / Permis : dossier ouvert par le serveur au paiement, un seul par commande', () => {
    const fa = () => commande({
        product_title: 'Consultation Fa & Racines : Visio', source: 'mobile',
        cart_items: [{ title: 'Consultation Fa', quantity: 1, price: 1000, service: 'consultation-fa-racines', mode: 'visio', priest_name: 'Bokonon Test', priest_id: null }],
    })
    const permis = () => commande({
        product_title: 'Permis B',
        cart_items: [{ title: 'Permis B', quantity: 1, price: 1000, service: 'permis-conduire', permis_label: 'Catégorie B', school_name: null }],
    })
    const dossiers = () => base.tables.dossier_tracking

    it('verify : dossier « Consultation Fa » ouvert avec la transaction ; rejeu sans second dossier', async () => {
        fa()
        expect(await (await verify('tx-fa')).json()).toEqual({ success: true })
        expect(dossiers()).toHaveLength(1)
        expect(dossiers()[0]).toMatchObject({
            service_type: 'Consultation Fa', transaction_id: 'tx-fa', client_email: 'client@test.bj', statut: 'reception', source: 'mobile',
        })
        expect(String(dossiers()[0].notes)).toContain('Bokonon Test')
        await verify('tx-fa')
        expect(dossiers()).toHaveLength(1)
    })

    it('ancienne app qui ouvre encore le dossier : 200 exists, toujours un seul dossier', async () => {
        fa()
        await verify('tx-fa')
        const r = await ouvrirDossier(requete('/api/mobile/dossiers', { service_type: 'Consultation Fa', transaction_id: 'tx-fa' }, { authorization: 'Bearer ok' }))
        expect(r.status).toBe(200)
        expect(await r.json()).toMatchObject({ exists: true, id: dossiers()[0].id })
        expect(dossiers()).toHaveLength(1)
    })

    /* Dossier ouvert avec un rendez-vous, avant tout paiement. */
    const surRdv = (p: Ligne = {}) => { dossiers().push({ id: 'dos-rdv', client_id: 'client-1', service_type: 'Consultation Fa', statut: 'reception', transaction_id: null, notes: 'Ouvert sur rendez-vous.', ...p }) }

    it('dossier déjà ouvert avec un rendez-vous : le paiement le règle, aucun second', async () => {
        comptes.parEmail = 'client-1'
        fa()
        surRdv()
        await verify('tx-fa')
        expect(dossiers()).toHaveLength(1)
        expect(dossiers()[0]).toMatchObject({ id: 'dos-rdv', transaction_id: 'tx-fa' })
        expect(String(dossiers()[0].notes)).toMatch(/^Ouvert sur rendez-vous\.\nPaiement reçu\.\n[\s\S]*Bokonon Test/)
    })

    it.each([
        ['d’un autre client', { client_id: 'client-2' }],
        ['d’un autre service', { service_type: 'Logement' }],
        ['terminé', { statut: 'termine' }],
        ['déjà réglé', { transaction_id: 'tx-ancien' }],
    ])('dossier %s : le paiement ouvre le sien', async (_cas, p) => {
        comptes.parEmail = 'client-1'
        fa()
        surRdv(p)
        await verify('tx-fa')
        expect(dossiers()).toHaveLength(2)
        expect(dossiers()[0].transaction_id ?? null).toBe((p as Ligne).transaction_id ?? null)
        expect(dossiers()[1]).toMatchObject({ service_type: 'Consultation Fa', transaction_id: 'tx-fa' })
    })

    it('mise à jour du dossier refusée par la base : un dossier payé s’ouvre quand même', async () => {
        comptes.parEmail = 'client-1'
        fa()
        surRdv()
        base.refusMaj = { dossier_tracking: { code: '57014', message: 'délai dépassé' } }
        await verify('tx-fa')
        expect(dossiers().some(d => d.transaction_id === 'tx-fa')).toBe(true)
    })

    it('app sans confirmation : le webhook solde le Permis et ouvre le dossier ; verify ensuite n’en ouvre pas un second', async () => {
        permis()
        await appelWebhook(JSON.stringify({ order_id: ORDER }), 'tx-permis')
        expect(statut()).toBe('completed')
        expect(dossiers()).toHaveLength(1)
        expect(dossiers()[0]).toMatchObject({ service_type: 'Permis de Conduire', transaction_id: 'tx-permis', source: 'web' })
        expect(await (await verify('tx-permis')).json()).toMatchObject({ success: true })
        expect(dossiers()).toHaveLength(1)
    })

    it('fa-checkout range le lieu du prêtre relu en base ; le dossier le reprend', async () => {
        const PRETRE = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee'
        base.tables.services = [{ slug: 'consultation-fa-racines', pricing_options: [{ label: 'Visio', price: '10 €' }] }]
        base.tables.fa_priests = [{ id: PRETRE, nom: 'Test', prenom: 'Bokonon', titre: null, localisation: 'Ouidah, Bénin', is_active: true }]
        const r = await commanderFa(requete('/api/services/fa-checkout', {
            mode: 'visio', priest_id: PRETRE, customer_name: 'Jane Doe', customer_phone: '+229 01', clause_accepted: true,
        }, { authorization: 'Bearer ok' }))
        const { order_id, amount_xof } = await r.json()
        expect((base.tables.orders[0].cart_items as Ligne[])[0]).toMatchObject({ priest_name: 'Bokonon Test', priest_localisation: 'Ouidah, Bénin' })
        expect(base.tables.orders[0].source).toBe('mobile')
        prestataire.kk = { status: 'SUCCESS', amount: amount_xof }
        await verify('tx-fa', order_id)
        expect(String(dossiers()[0].notes)).toContain('Prêtre demandé : Bokonon Test (Ouidah, Bénin).')
    })

    it('index unique (23505) : dossier écrit en concurrence après la lecture → aucun doublon, aucune trace', async () => {
        fa()
        dossiers().push({ id: 'dos-concurrent', transaction_id: 'tx-fa', service_type: 'Consultation Fa', client_email: 'client@test.bj' })
        base.masquerDossiers = 2 // usages de verify + contrôle avant ouverture
        expect(await (await verify('tx-fa')).json()).toEqual({ success: true })
        expect(dossiers()).toHaveLength(1)
        expect(base.tables.webhook_failures).toHaveLength(0)
    })

    it('index unique (23505) côté /api/mobile/dossiers : 200 exists avec le dossier existant', async () => {
        fa()
        await verify('tx-fa')
        base.masquerDossiers = 2 // usages + anti-doublon du service
        const r = await ouvrirDossier(requete('/api/mobile/dossiers', { service_type: 'Consultation Fa', transaction_id: 'tx-fa' }, { authorization: 'Bearer ok' }))
        expect(r.status).toBe(200)
        expect(await r.json()).toMatchObject({ exists: true, id: dossiers()[0].id })
        expect(dossiers()).toHaveLength(1)
    })

    it('commande boutique, ou paiement refusé : aucun dossier', async () => {
        commande({ cart_items: [{ product_id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', title: 'Pagne', quantity: 1, price: 1000 }] })
        await verify('tx-boutique')
        commande({ id: AUTRE, cart_items: [{ service: 'consultation-fa-racines', mode: 'visio', quantity: 1, price: 1000 }] })
        prestataire.kk = { status: 'FAILED' }
        await verify('tx-refus', AUTRE)
        expect(dossiers()).toHaveLength(0)
    })

    it('Important 6 : commande Permis ANONYME du site : dossier sans compte ni notification, même si l’e-mail saisi a un compte', async () => {
        comptes.parEmail = 'client-1'
        permis()
        expect(await (await verify('tx-permis')).json()).toEqual({ success: true })
        expect(dossiers()).toHaveLength(1)
        expect(dossiers()[0]).toMatchObject({ client_id: null, client_email: 'client@test.bj', source: 'web' })
        expect(base.tables.notifications).toHaveLength(0)
    })

    it('Important 6 : commande Fa de l’app (e-mail du jeton) : dossier rattaché au compte, notification', async () => {
        comptes.parEmail = 'client-1'
        fa()
        await verify('tx-fa')
        expect(dossiers()[0]).toMatchObject({ client_id: 'client-1', source: 'mobile' })
        expect(base.tables.notifications).toHaveLength(1)
    })

    it('Mineur : facture de la consultation Fa libellée « Consultation Fa », pas « Boutique en ligne »', async () => {
        fa()
        await verify('tx-fa')
        const notes = String(base.tables.documents_financiers[0]?.notes)
        expect(notes).toContain('Facture auto-générée : Consultation Fa')
        expect(notes).not.toContain('Boutique en ligne')
    })
})

// ═══ Critique avant iOS (21/12) : trous d'argent ══════════════

describe('B1 : proposition soldée par le serveur, jamais payée deux fois', () => {
    const PROP = 'abababab-abab-4bab-8bab-abababababab'
    const proposition = (p: Ligne = {}) => base.tables.ai_client_proposals.push({
        id: PROP, total_amount: 1000, currency: 'XOF', status: 'sent', client_id: null, client_email: 'client@test.bj',
        client_name: 'Jane Doe', destination: 'Ouidah', notes: null, ...p,
    })
    const commanderProposition = (auth = 'Bearer ok', p: Ligne = {}) => creerCommande(requete('/api/checkout', {
        product_id: PROP, is_proposal: true, amount: 1180, currency: 'EUR', customer_name: 'Jane Doe',
        customer_phone: '+229 01', payment_method: 'kkiapay', shipping_zone: 'digital', ...p,
    }, auth ? { authorization: auth } : {}))
    const statutProposition = () => base.tables.ai_client_proposals[0].status
    beforeEach(() => { base.tables.settings.push({ key: 'kkiapay_enabled', value: 'true' }) })

    it('webhook seul (app tuée) : proposition payée, nouveau checkout 409 DEJA_PAYEE, aucune seconde commande', async () => {
        proposition()
        const r = await commanderProposition()
        expect(r.status).toBe(200)
        const { order_id, amount_xof } = await r.json()
        expect(amount_xof).toBe(1180)
        // Devise de la proposition, pas celle du corps (« EUR »).
        expect(base.tables.orders[0]).toMatchObject({ currency: 'XOF', amount: 1180, shipping_zone: 'proposal', shipping_address: PROP })
        prestataire.kk = { status: 'SUCCESS', amount: 1180 }
        await appelWebhook(JSON.stringify({ order_id }), 'tx-prop')
        expect(statut(order_id)).toBe('completed')
        expect(statutProposition()).toBe('paid')

        const r2 = await commanderProposition()
        expect(r2.status).toBe(409)
        expect(await r2.json()).toMatchObject({ code: 'DEJA_PAYEE' })
        expect(base.tables.orders).toHaveLength(1)
    })

    it('verify (puis classification qui supprime la commande) : proposition payée ; proposal-paid de l’app répond succès sans rien rejouer', async () => {
        proposition()
        const { order_id } = await (await commanderProposition()).json()
        prestataire.kk = { status: 'SUCCESS', amount: 1180 }
        expect(await (await verify('tx-prop-v', order_id)).json()).toEqual({ success: true })
        expect(statutProposition()).toBe('paid')
        const rejeu = await propositionPayee(requete('/api/ai/proposal-paid', { proposal_id: PROP }, { authorization: 'Bearer ok' }))
        expect(rejeu.status).toBe(200)
        expect(await rejeu.json()).toMatchObject({ success: true })
        expect((await commanderProposition()).status).toBe(409)
    })

    it('commande déjà soldée, proposition pas encore marquée : 409 DEJA_PAYEE', async () => {
        proposition()
        commande({ id: AUTRE, payment_status: 'completed', transaction_id: 'tx-prop', shipping_zone: 'proposal', shipping_address: PROP, amount: 1180 })
        const r = await commanderProposition()
        expect(r.status).toBe(409)
        expect(await r.json()).toMatchObject({ code: 'DEJA_PAYEE' })
        expect(base.tables.orders).toHaveLength(1)
    })

    it('commande en attente du même compte : réutilisée ; sans jeton, rien n’est réutilisé', async () => {
        proposition()
        const a = await (await commanderProposition()).json()
        const b = await (await commanderProposition()).json()
        expect(b).toEqual({ order_id: a.order_id, amount_xof: 1180 })
        expect(base.tables.orders).toHaveLength(1)
        const anonyme = await (await commanderProposition('')).json()
        expect(anonyme.order_id).not.toBe(a.order_id)
        expect(base.tables.orders).toHaveLength(2)
    })

    it('proposal-paid sans commande payée ni proposition réglée : 402, proposition intacte', async () => {
        proposition()
        const r = await propositionPayee(requete('/api/ai/proposal-paid', { proposal_id: PROP }))
        expect(r.status).toBe(402)
        expect(statutProposition()).toBe('sent')
    })
})

describe('B2 : une transaction déjà consommée ne règle pas un devis ou une facture', () => {
    const DEVIS = 'cdcdcdcd-cdcd-4dcd-8dcd-cdcdcdcdcdcd'
    const devis = () => base.tables.documents_financiers.push({
        id: DEVIS, type: 'devis', numero: 'D-1', total: 1000, currency: 'XOF', status: 'accepte',
        client_id: 'client-1', client_email: 'client@test.bj', payment_transaction_id: null, notes: null,
    })

    it('transaction d’une commande boutique envoyée sur un devis : 409 TRANSACTION_DEJA_UTILISEE, rien d’inscrit', async () => {
        devis()
        commande({ payment_status: 'completed', transaction_id: 'tx-boutique', cart_items: [{ product_id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', quantity: 1 }] })
        const r = await confirmDocumentPayment({ docId: DEVIS, provider: 'kkiapay', transactionId: 'tx-boutique' })
        expect(r).toMatchObject({ success: false, status: 409, code: 'TRANSACTION_DEJA_UTILISEE' })
        expect(base.tables.documents_financiers[0]).toMatchObject({ status: 'accepte', type: 'devis' })
        expect(base.tables.paiements_manuels).toHaveLength(0)
    })

    it('transaction d’un billet ou d’un dossier : même refus', async () => {
        devis()
        base.tables.event_registrations.push({ id: 'reg-x', email: 'client@test.bj', transaction_id: 'tx-billet' })
        base.tables.dossier_tracking.push({ id: 'dos-x', client_id: 'client-1', client_email: 'client@test.bj', transaction_id: 'tx-dossier' })
        for (const tx of ['tx-billet', 'tx-dossier']) {
            expect(await confirmDocumentPayment({ docId: DEVIS, provider: 'kkiapay', transactionId: tx }))
                .toMatchObject({ status: 409, code: 'TRANSACTION_DEJA_UTILISEE' })
        }
        expect(base.tables.documents_financiers[0].status).toBe('accepte')
    })

    it('acompte inscrit sur un devis puis la même transaction sur une commande : verify 400 TRANSACTION_DEJA_UTILISEE', async () => {
        base.tables.paiements_manuels.push({ id: 'pm-1', document_id: DEVIS, reference: 'tx-acompte', montant: 400 })
        commande()
        const r = await verify('tx-acompte')
        expect(r.status).toBe(400)
        expect(await r.json()).toMatchObject({ code: 'TRANSACTION_DEJA_UTILISEE' })
        expect(statut()).toBe('pending')
    })

    it('devis payé avec une transaction neuve : réglé et converti en facture (aucune régression)', async () => {
        devis()
        prestataire.kk = { status: 'SUCCESS', amount: 1000 }
        expect(await confirmDocumentPayment({ docId: DEVIS, provider: 'kkiapay', transactionId: 'tx-neuve' })).toMatchObject({ success: true })
        expect(base.tables.documents_financiers[0]).toMatchObject({ status: 'paye', type: 'facture', payment_transaction_id: 'tx-neuve' })
    })
})

describe('B3 : la transaction d’une facture du client n’ouvre pas un dossier payant', () => {
    const dossier = (service_type: string, tx: string) => ouvrirDossier(requete('/api/mobile/dossiers', { service_type, transaction_id: tx }, { authorization: 'Bearer ok' }))

    it('facture voyage réglée par T : dossier Logement refusé (409), rien d’ouvert', async () => {
        base.tables.documents_financiers.push({
            id: 'f-voyage', type: 'facture', status: 'paye', client_id: 'client-1', client_email: 'client@test.bj',
            payment_transaction_id: 'tx-voyage', source_ref: null, total: 300000, currency: 'XOF',
        })
        prestataire.kk = { status: 'SUCCESS', amount: 300000 }
        const r = await dossier('logement', 'tx-voyage')
        expect(r.status).toBe(409)
        expect(base.tables.dossier_tracking).toHaveLength(0)
    })

    it('facture née de CE paiement (essai précédent, clé paiement:T) : le dossier s’ouvre', async () => {
        base.tables.documents_financiers.push({
            id: 'f-svc', type: 'facture', status: 'paye', client_id: 'client-1', client_email: 'client@test.bj',
            payment_transaction_id: 'tx-svc', source_ref: 'paiement:tx-svc', total: 1000, currency: 'XOF',
        })
        base.tables.page_sections.push({ page: 'logement', section_key: 'form_settings', content: { dossier_amount: 800, dossier_currency: 'XOF' } })
        const r = await dossier('Logement', 'tx-svc')
        expect(r.status).toBe(201)
        expect(base.tables.dossier_tracking).toHaveLength(1)
        expect(base.tables.dossier_tracking[0]).toMatchObject({ transaction_id: 'tx-svc', client_id: 'client-1' })
    })
})

describe('Important 1 : refus de l’opérateur distinct de l’attente (billet, devis)', () => {
    const REG = '12121212-1212-4212-8212-121212121212'
    const inscription = () => {
        base.tables.events = [{ id: 'ev-1', slug: 'gala', title: 'Gala', price_standard: 1000, price_vip: null, currency: 'XOF' }]
        base.tables.event_registrations.push({
            id: REG, event_id: 'ev-1', email: 'client@test.bj', full_name: 'Jane Doe', phone: '', amount_paid: 0,
            payment_status: 'pending', ticket_type: 'standard', transaction_id: null,
        })
    }
    const patch = (tx = 'tx-billet') => confirmerInscription(requete('/api/mobile/events', { registration_id: REG, transaction_id: tx }, { authorization: 'Bearer ok' }))
    const reg = () => base.tables.event_registrations[0]

    it('billet, Kkiapay FAILED : 400 PAIEMENT_REFUSE, inscription en attente, aucune trace', async () => {
        inscription()
        prestataire.kk = { status: 'FAILED' }
        const r = await patch()
        expect(r.status).toBe(400)
        expect(await r.json()).toMatchObject({ code: 'PAIEMENT_REFUSE' })
        expect(reg().payment_status).toBe('pending')
        expect(base.tables.webhook_failures).toHaveLength(0)
    })

    it('billet, Kkiapay PENDING : 202 { pending }, inscription intacte', async () => {
        inscription()
        prestataire.kk = { status: 'PENDING' }
        const r = await patch()
        expect(r.status).toBe(202)
        expect(await r.json()).toEqual({ success: false, pending: true })
        expect(reg().payment_status).toBe('pending')
    })

    it('billet, Kkiapay sans statut : 502 (à reprendre), ni refus ni attente', async () => {
        inscription()
        prestataire.kk = { message: 'erreur' }
        expect((await patch()).status).toBe(502)
    })

    it('billet, montant insuffisant : 400 MONTANT_INCORRECT', async () => {
        inscription()
        prestataire.kk = { status: 'SUCCESS', amount: 1000 } // le HT, pas le TTC
        const r = await patch()
        expect(r.status).toBe(400)
        expect(await r.json()).toMatchObject({ code: 'MONTANT_INCORRECT' })
        expect(reg().payment_status).toBe('pending')
    })

    it('devis : FAILED 400 PAIEMENT_REFUSE ; PENDING 202 pending ; sans statut 502 ; jamais d’encaissement', async () => {
        const DOC = 'efefefef-efef-4fef-8fef-efefefefefef'
        base.tables.documents_financiers.push({ id: DOC, type: 'facture', total: 1000, currency: 'XOF', status: 'envoye', client_id: 'client-1', client_email: 'client@test.bj', notes: null })
        const confirmer = () => confirmDocumentPayment({ docId: DOC, provider: 'kkiapay', transactionId: 'tx-doc' })
        prestataire.kk = { status: 'FAILED' }
        expect(await confirmer()).toMatchObject({ success: false, status: 400, code: 'PAIEMENT_REFUSE' })
        prestataire.kk = { status: 'PENDING' }
        expect(await confirmer()).toMatchObject({ success: false, status: 202, pending: true })
        prestataire.kk = { message: 'erreur' }
        expect(await confirmer()).toMatchObject({ success: false, status: 502 })
        prestataire.kk = { status: 'SUCCESS', amount: 10 }
        expect(await confirmer()).toMatchObject({ success: false, status: 400, code: 'MONTANT_INCORRECT' })
        expect(base.tables.paiements_manuels).toHaveLength(0)
        expect(base.tables.documents_financiers[0].status).toBe('envoye')
    })
})

describe('Important 6 : identité et devise fixées par le serveur', () => {
    const PROD = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'

    it('frais Logement : prospect d’un autre compte ignoré, celui du compte gardé', async () => {
        base.tables.page_sections.push({ page: 'logement', section_key: 'form_settings', content: { dossier_amount: 100, dossier_currency: 'EUR' } })
        base.tables.logement_leads.push({ id: 'lead-autrui', email: 'autre@test.bj' })
        const frais = (lead_id: string) => commanderFrais(requete('/api/logements/dossier-fee/checkout', { lead_id }, { authorization: 'Bearer ok' }))
        await frais('lead-autrui')
        await frais('lead-42')
        expect((base.tables.orders[0].cart_items as Ligne[])[0].lead_id).toBeNull()
        expect((base.tables.orders[1].cart_items as Ligne[])[0].lead_id).toBe('lead-42')
    })

    it('commande boutique du site : devise XOF imposée, même si le corps envoie EUR', async () => {
        base.tables.settings.push({ key: 'kkiapay_enabled', value: 'true' })
        base.tables.products = [{ id: PROD, title: 'Pagne', price: 1000, sale_price: null, currency: 'XOF', stock: 5, is_active: true }]
        const r = await creerCommande(requete('/api/checkout', {
            product_id: PROD, quantity: 1, amount: 1180, currency: 'EUR', customer_name: 'Jane Doe',
            customer_phone: '+229 01', payment_method: 'kkiapay', shipping_zone: 'benin',
        }))
        expect(r.status).toBe(200)
        expect(base.tables.orders[0]).toMatchObject({ amount: 1180, currency: 'XOF' })
    })

    it('ancien parcours mobile/orders : facture envoyée à l’e-mail du COMPTE, pas à l’adresse saisie', async () => {
        base.tables.products = [{ id: PROD, title: 'Pagne', price: 1000, sale_price: null, currency: 'XOF', stock: 5, is_active: true }]
        prestataire.kk = { status: 'SUCCESS', amount: 1180 }
        const r = await commanderBoutique(requete('/api/mobile/orders', {
            transaction_id: 'tx-ancien', customer_name: 'Jane Doe', customer_phone: '+229 01', customer_email: 'tiers@test.bj',
            cart_items: [{ product_id: PROD, quantity: 1 }],
            shipping: { zone: 'benin', country: 'Bénin', address: 'Rue 1', city: 'Cotonou' },
        }, { authorization: 'Bearer ok' }))
        expect(r.status).toBe(200)
        expect(factures.destinataires).toEqual(['client@test.bj'])
    })
})

// ═══ Points signalés le 21/12, corrigés ═══════════════════════

describe('client/payment/confirm : montant comparé en XOF, jamais vrai par défaut', () => {
    const FAC = '13131313-1313-4313-8313-131313131313'
    const facture = () => base.tables.documents_financiers.push({
        id: FAC, type: 'facture', numero: 'F-EUR', total: 100, currency: 'EUR', status: 'envoye',
        client_id: 'client-1', client_email: 'client@test.bj', payment_transaction_id: null,
    })
    const payer = (tx: string) => confirmerFactureClient(requete('/api/client/payment/confirm', { doc_id: FAC, provider: 'kkiapay', transaction_id: tx }))
    const doc = () => base.tables.documents_financiers[0]

    it('facture de 100 EUR soldée avec 1 000 XOF : 400 MONTANT_INCORRECT, facture impayée', async () => {
        facture()
        prestataire.kk = { status: 'SUCCESS', amount: 1000 }
        const r = await payer('tx-petit')
        expect(r.status).toBe(400)
        expect(await r.json()).toMatchObject({ code: 'MONTANT_INCORRECT' })
        expect(doc().status).toBe('envoye')
    })

    it('montant absent de la réponse Kkiapay : refusé', async () => {
        facture()
        prestataire.kk = { status: 'SUCCESS' }
        expect((await payer('tx-sans-montant')).status).toBe(400)
        expect(doc().status).toBe('envoye')
    })

    it('montant converti couvrant la facture : payée', async () => {
        facture()
        prestataire.kk = { status: 'SUCCESS', amount: Math.round(100 * TAUX_EUR) }
        const r = await payer('tx-juste')
        expect(r.status).toBe(200)
        expect(doc()).toMatchObject({ status: 'paye', payment_transaction_id: 'tx-juste' })
    })
})

// ═══ Pages du site (22/12) ════════════════════════════════════

/** Commande PayPal relue : `capture` absente tant que rien n'est débité. */
const commandePaypal = (status: string, capture?: Ligne, p: Ligne = {}) =>
    ({ status, purchase_units: [{ amount: { value: '60000', currency_code: 'XOF' }, ...(capture ? { payments: { captures: [capture] } } : {}), ...p }] })

describe('/client/payer : le reste dû après un acompte', () => {
    const FAC = '18181818-1818-4818-8818-181818181818'
    const facture = (p: Ligne = {}) => {
        base.tables.documents_financiers.push({
            id: FAC, type: 'facture', numero: 'F-RESTE', total: 100000, currency: 'XOF', status: 'envoye',
            client_id: 'client-1', client_email: 'client@test.bj', payment_transaction_id: null, ...p,
        })
        base.tables.paiements_manuels.push({ id: 'pm-1', document_id: FAC, reference: 'tx-acompte', montant: 40000 })
    }
    const payer = (tx = 'tx-solde', provider = 'kkiapay') => confirmerFactureClient(requete('/api/client/payment/confirm', { doc_id: FAC, provider, transaction_id: tx }))
    const portail = async () => (await lirePortail(new NextRequest(`https://exemple.test/api/portail/${FAC}`), { params: Promise.resolve({ id: FAC }) })).json()
    const doc = () => base.tables.documents_financiers[0]

    it('le serveur annonce 60 000 à la page ; 60 000 encaissés soldent la facture et sont inscrits', async () => {
        facture()
        expect(await portail()).toMatchObject({ reste_xof: 60000, deja_paye: 40000 })
        prestataire.kk = { status: 'SUCCESS', amount: 60000 }
        const r = await payer()
        expect(r.status).toBe(200)
        expect(await r.json()).toMatchObject({ success: true })
        expect(doc()).toMatchObject({ status: 'paye', payment_transaction_id: 'tx-solde' })
        expect(base.tables.paiements_manuels.map(p => p.montant)).toEqual([40000, 60000])
        expect(base.tables.webhook_failures).toHaveLength(0)
        expect(await portail()).toMatchObject({ reste_xof: 0 })
    })

    it('facture en EUR : reste converti en XOF ; taux inconnu : aucun montant annoncé', async () => {
        facture({ total: 100, currency: 'EUR' })
        expect((await portail()).reste_xof).toBe(Math.round(100 * TAUX_EUR) - 40000)
        Object.assign(doc(), { currency: 'ZZZ' })
        expect((await portail()).reste_xof).toBeNull()
    })

    it('sous le reste dû : MONTANT_INCORRECT, facture ouverte, trace', async () => {
        facture()
        prestataire.kk = { status: 'SUCCESS', amount: 50000 }
        const r = await payer()
        expect(r.status).toBe(400)
        expect(await r.json()).toMatchObject({ code: 'MONTANT_INCORRECT' })
        expect(doc().status).toBe('envoye')
        expect(base.tables.webhook_failures).toMatchObject([{ reference: 'tx-solde', payload: { encaisse_xof: 50000, attendu_xof: 60000 } }])
    })

    it.each([
        ['PENDING', { status: 'PENDING' }, 202, { pending: true }],
        ['FAILED', { status: 'FAILED' }, 400, { code: 'PAIEMENT_REFUSE' }],
        ['sans statut', { message: 'erreur' }, 502, {}],
    ])('Kkiapay %s : même contrat que verify, rien d’inscrit', async (_n, kk, status, corps) => {
        facture()
        prestataire.kk = kk
        const r = await payer()
        expect(r.status).toBe(status)
        expect(await r.json()).toMatchObject({ success: false, ...corps })
        expect(doc().status).toBe('envoye')
        expect(base.tables.paiements_manuels).toHaveLength(1)
    })

    it('PayPal : comparé au reste dû, pas au total', async () => {
        facture()
        base.tables.settings.push({ key: 'paypal_client_id', value: 'id-test' }, { key: 'paypal_client_secret', value: 'secret-test' })
        const paypal = (value: string) => { prestataire.paypal = commandePaypal('COMPLETED', { status: 'COMPLETED', amount: { value, currency_code: 'XOF' } }) }
        paypal('50000')
        expect((await payer('pp-court', 'paypal')).status).toBe(400)
        paypal('60000')
        expect((await payer('pp-solde', 'paypal')).status).toBe(200)
        expect(doc()).toMatchObject({ status: 'paye', payment_transaction_id: 'pp-solde' })
    })
})

describe('/api/logements/dossier : même contrat que verify', () => {
    const FRAIS = 65596 // 100 EUR
    const ouvrir = (tx = 'tx-lgt') => ouvrirDossierLogement(requete('/api/logements/dossier', {
        payment_provider: 'kkiapay', payment_tx_id: tx, lead_id: 'lead-42', nom: 'Doe', prenom: 'Jane', email: 'client@test.bj', telephone: '+229 01',
    }))
    beforeEach(() => {
        base.tables.page_sections.push({ page: 'logement', section_key: 'form_settings', content: { dossier_amount: 100, dossier_currency: 'EUR' } })
        prestataire.kk = { status: 'SUCCESS', amount: FRAIS }
    })

    it.each([
        [{ status: 'PENDING' }, 202, { pending: true }],
        [{ status: 'FAILED' }, 400, { code: 'PAIEMENT_REFUSE' }],
        [{ message: 'erreur' }, 502, {}],
    ])('%o : %i, aucun dossier, aucune trace', async (kk, status, corps) => {
        prestataire.kk = kk
        const r = await ouvrir()
        expect(r.status).toBe(status)
        expect(await r.json()).toMatchObject({ success: false, ...corps })
        expect(base.tables.dossier_tracking).toHaveLength(0)
        expect(base.tables.webhook_failures).toHaveLength(0)
    })

    it('encaissé sous le tarif : MONTANT_INCORRECT, aucun dossier, équipe prévenue', async () => {
        prestataire.kk = { status: 'SUCCESS', amount: 1000 }
        const r = await ouvrir()
        expect(r.status).toBe(400)
        expect(await r.json()).toMatchObject({ code: 'MONTANT_INCORRECT' })
        expect(base.tables.dossier_tracking).toHaveLength(0)
        expect(base.tables.webhook_failures).toMatchObject([{ event_type: 'logement_montant_insuffisant', reference: 'tx-lgt' }])
    })

    it('facture non établie : dossier ouvert quand même, équipe prévenue', async () => {
        factureService.panne = true
        expect((await ouvrir()).status).toBe(200)
        expect(base.tables.dossier_tracking).toHaveLength(1)
        expect(base.tables.webhook_failures).toMatchObject([{ event_type: 'facture_non_creee', reference: 'tx-lgt', payload: { encaisse_xof: FRAIS } }])
    })

    it('payé : un dossier ; redemandé, même écrit entre lecture et insertion : succès, toujours un seul', async () => {
        expect(await (await ouvrir()).json()).toMatchObject({ success: true })
        expect(await (await ouvrir()).json()).toMatchObject({ success: true, already: true })
        base.masquerDossiers = 1
        expect(await (await ouvrir()).json()).toMatchObject({ success: true, already: true })
        expect(base.tables.dossier_tracking).toHaveLength(1)
    })
})

describe('signature d’une proposition : jamais de retour de « paid » à « accepted »', () => {
    const PROP = '14141414-1414-4414-8414-141414141414'
    const signer = () => signerProposition(
        requete(`/api/mobile/proposals/${PROP}/sign`, { signature_data: 'data:image/png;base64,iVBORw0KGgo=' }, { authorization: 'Bearer ok' }),
        { params: Promise.resolve({ id: PROP }) },
    )
    const ligne = (p: Ligne = {}) => {
        const l: Ligne = { id: PROP, client_id: 'client-1', client_email: 'client@test.bj', sent_to_mobile: true, signed_at: null, status: 'sent', secret_key: 's', ...p }
        base.tables.ai_client_proposals.push(l)
        return l
    }

    it('proposition non payée : signée et « accepted »', async () => {
        const l = ligne()
        expect((await signer()).status).toBe(200)
        expect(l).toMatchObject({ status: 'accepted' })
        expect(l.signed_at).toBeTruthy()
    })

    it('proposition payée : signée, reste « paid »', async () => {
        const l = ligne({ status: 'paid' })
        expect((await signer()).status).toBe(200)
        expect(l.status).toBe('paid')
        expect(l.signed_at).toBeTruthy()
    })

    it('payée par le serveur ENTRE la lecture et l’écriture : signée, reste « paid »', async () => {
        const l = ligne()
        // 1re lecture (route) : « sent » ; ensuite (filtre de l'écriture) : « paid », payée entre-temps.
        let ecrit: unknown, lectures = 0
        Object.defineProperty(l, 'status', {
            get: () => ecrit ?? (lectures++ === 0 ? 'sent' : 'paid'),
            set: (v: unknown) => { ecrit = v },
            enumerable: true, configurable: true,
        })
        expect((await signer()).status).toBe(200)
        expect(l.status).toBe('paid')
        expect(l.signed_at).toBeTruthy()
    })
})

describe('webhook Kkiapay, branche document : devis non signé jamais réglé', () => {
    const DEVIS = '15151515-1515-4515-8515-151515151515'
    const devis = (status: string) => base.tables.documents_financiers.push({
        id: DEVIS, type: 'devis', numero: 'D-W', total: 1000, currency: 'XOF', status,
        client_id: 'client-1', client_email: 'client@test.bj', payment_transaction_id: null, notes: null,
    })

    it('devis « envoye », argent encaissé : trace + COMMANDE_NON_PAYABLE, ni payé ni converti', async () => {
        devis('envoye')
        const r = await appelWebhook(JSON.stringify({ doc_id: DEVIS }), 'tx-devis-w')
        expect(await r.json()).toMatchObject({ ok: false, code: 'COMMANDE_NON_PAYABLE' })
        expect(base.tables.documents_financiers[0]).toMatchObject({ type: 'devis', status: 'envoye', payment_transaction_id: null })
        expect(base.tables.paiements_manuels).toHaveLength(0)
        expect(base.tables.webhook_failures).toHaveLength(1)
    })

    it('devis signé (« accepte ») : réglé et converti en facture (aucune régression)', async () => {
        devis('accepte')
        const r = await appelWebhook(JSON.stringify({ doc_id: DEVIS }), 'tx-devis-ok')
        expect(await r.json()).toMatchObject({ ok: true })
        expect(base.tables.documents_financiers[0]).toMatchObject({ type: 'facture', status: 'paye', payment_transaction_id: 'tx-devis-ok' })
    })
})

describe('recherche ancestrale : seulement l’usage né de ce paiement', () => {
    const dossierNat = () => base.tables.nationality_applications.push({
        id: 'nat-1', application_ref: 'RG-NAT-2026-0001', email: 'client@test.bj', prenom: 'Jane', nom: 'Doe',
        payment_ref: 'tx-nat', recherche_ancestrale_paid: false, recherche_ancestrale_ref: null, missing_docs: [], telephone: '',
    })
    const demander = (tx: string) => rechercheAncestrale(requete('/api/nationality/recherche-ancestrale', {
        ref: 'RG-NAT-2026-0001', payment_provider: 'kkiapay', payment_tx_id: tx,
    }))

    it('transaction des frais du dossier nationalité (même e-mail) : 409, recherche non payée', async () => {
        dossierNat()
        const r = await demander('tx-nat')
        expect(r.status).toBe(409)
        expect(base.tables.nationality_applications[0].recherche_ancestrale_paid).toBe(false)
        expect(base.tables.dossier_tracking).toHaveLength(0)
    })

    it('facture réglée par T (même e-mail) : 409', async () => {
        dossierNat()
        base.tables.documents_financiers.push({ id: 'f-autre', client_email: 'client@test.bj', payment_transaction_id: 'tx-fac', source_ref: null })
        expect((await demander('tx-fac')).status).toBe(409)
        expect(base.tables.nationality_applications[0].recherche_ancestrale_paid).toBe(false)
    })
})

describe('I2 : recherche ancestrale, une seule vente par dossier', () => {
    const REF = 'RG-NAT-2026-0010'
    const traces = () => base.tables.webhook_failures
    const app = () => base.tables.nationality_applications[0]
    const demander = (tx: string) => rechercheAncestrale(requete('/api/nationality/recherche-ancestrale', { ref: REF, payment_provider: 'kkiapay', payment_tx_id: tx }))
    beforeEach(() => {
        relais.reponse = null
        base.tables.nationality_applications = [{
            id: 'nat-10', application_ref: REF, email: 'client@test.bj', prenom: 'Jane', nom: 'Doe', payment_ref: 'tx-frais',
            recherche_ancestrale_paid: false, recherche_ancestrale_ref: null, missing_docs: [], telephone: '',
        }]
        base.tables.page_sections = [{ page: 'nationalite', section_key: 'form_settings', content: { recherche_ancestrale_amount: 800, recherche_ancestrale_currency: 'XOF' } }]
    })

    it('page et relais du webhook en même temps : une référence, un suivi, une recette, aucune trace', async () => {
        const reponses = await Promise.all([demander('tx-anc'), demander('tx-anc')])
        for (const r of reponses) expect(await r.json()).toMatchObject({ success: true, search_ref: app().recherche_ancestrale_ref })
        expect(recettes.refs).toEqual([app().recherche_ancestrale_ref])
        expect(base.tables.dossier_tracking).toMatchObject([{ num_dossier: app().recherche_ancestrale_ref, transaction_id: 'tx-anc' }])
        expect(traces()).toHaveLength(0)
    })

    it('même transaction rejouée : succès, même référence, une seule recette', async () => {
        const { search_ref } = await (await demander('tx-anc')).json()
        expect(await (await demander('tx-anc')).json()).toMatchObject({ success: true, search_ref })
        expect(recettes.refs).toHaveLength(1)
        expect(traces()).toHaveLength(0)
    })

    it('autre transaction sur une recherche déjà payée : 409 COMMANDE_NON_PAYABLE, une seule trace (page puis webhook)', async () => {
        await demander('tx-anc')
        const r = await demander('tx-second')
        expect(r.status).toBe(409)
        expect(await r.json()).toMatchObject({ success: false, code: 'COMMANDE_NON_PAYABLE' })
        await appelWebhook(JSON.stringify({ context: 'recherche-ancestrale', ref: REF }), 'tx-second')
        expect(traces()).toMatchObject([{ event_type: 'recherche_ancestrale_deja_payee', reference: 'tx-second', payload: { ref: REF, encaisse_xof: 1000 } }])
        expect(recettes.refs).toHaveLength(1)
        expect(base.tables.dossier_tracking).toHaveLength(1)
    })
})

describe('webhook Kkiapay → recherche ancestrale : un refus de la route interne laisse une trace', () => {
    const REF = 'RG-NAT-2026-0002'
    const dossierNat = (p: Ligne = {}) => base.tables.nationality_applications.push({
        id: 'nat-2', application_ref: REF, email: 'client@test.bj', prenom: 'Jane', nom: 'Doe',
        payment_ref: 'tx-frais', recherche_ancestrale_paid: false, recherche_ancestrale_ref: null, missing_docs: [], telephone: '', ...p,
    })
    const recu = (tx: string) => appelWebhook(JSON.stringify({ context: 'recherche-ancestrale', ref: REF }), tx)
    const traces = () => base.tables.webhook_failures
    beforeEach(() => { relais.reponse = null })

    it('route interne d’accord : recherche payée, aucune trace ; relivraison sans second suivi', async () => {
        dossierNat()
        base.tables.page_sections.push({ page: 'nationalite', section_key: 'form_settings', content: { recherche_ancestrale_amount: 800, recherche_ancestrale_currency: 'XOF' } })
        expect(await (await recu('tx-anc')).json()).toMatchObject({ ok: true })
        expect(await (await recu('tx-anc')).json()).toMatchObject({ ok: true })
        expect(base.tables.nationality_applications[0].recherche_ancestrale_paid).toBe(true)
        expect(base.tables.dossier_tracking).toHaveLength(1)
        expect(traces()).toHaveLength(0)
    })

    it.each([
        ['transaction des frais du dossier', () => dossierNat(), 'tx-frais', 409, 'TRANSACTION_DEJA_UTILISEE'],
        ['dossier introuvable', () => 0, 'tx-anc', 404, 'COMMANDE_INTROUVABLE'],
        ['sous le tarif', () => { dossierNat(); base.tables.page_sections.push({ page: 'nationalite', section_key: 'form_settings', content: { recherche_ancestrale_amount: 250 } }) }, 'tx-anc', 400, 'MONTANT_INCORRECT'],
    ])('%s : tracé une fois, pas de relivraison', async (_n, poser, tx, http, motif) => {
        poser()
        const r = await recu(tx)
        expect(r.status).toBe(200)
        expect(await r.json()).toMatchObject({ ok: false })
        expect(traces()).toMatchObject([{ event_type: 'recherche_ancestrale_non_enregistree', reference: tx, payload: { ref: REF, encaisse_xof: 1000, http, motif } }])
    })

    it.each([
        ['panne (500)', () => new Response('{"error":"Erreur interne"}', { status: 500 })],
        ['débit limité (429)', () => new Response('{"error":"Trop de requêtes"}', { status: 429 })],
        ['route injoignable', () => { throw new Error('ECONNRESET') }],
    ])('%s : tracé ET relivraison demandée (503)', async (_n, reponse) => {
        dossierNat()
        relais.reponse = reponse
        expect((await recu('tx-anc')).status).toBe(503)
        expect(traces()).toMatchObject([{ event_type: 'recherche_ancestrale_non_enregistree', reference: 'tx-anc' }])
    })

    it.each([
        [{ status: 'PENDING' }, 503, { pending: true }], // jamais 2xx : l'application publiée y lirait un succès
        [{ status: 'FAILED' }, 400, { code: 'PAIEMENT_REFUSE' }],
        [{ message: 'erreur' }, 502, {}],
    ])('la route rend à la page le contrat de verify : %o → %i', async (kk, status, corps) => {
        dossierNat()
        prestataire.kk = kk
        const r = await rechercheAncestrale(requete('/api/nationality/recherche-ancestrale', { ref: REF, payment_provider: 'kkiapay', payment_tx_id: 'tx-anc' }))
        expect(r.status).toBe(status)
        expect(await r.json()).toMatchObject({ success: false, ...corps })
        expect(base.tables.nationality_applications[0].recherche_ancestrale_paid).toBe(false)
    })
})

// ═══ Ancienne app (c1dc1e11) : dossiers après paiement ════════

describe('/api/mobile/dossiers appelé par l’ancienne app', () => {
    const traces = () => base.tables.webhook_failures
    const dossiers = () => base.tables.dossier_tracking
    // Corps d'AncestralProposalScreen.tsx (c1dc1e11).
    const ouvrir = (auth: string, service_type = 'Recherche Ancestrale', tx = 'tx-app', p: Ligne = {}) => ouvrirDossier(requete('/api/mobile/dossiers', {
        service_type, payment_tx_id: tx, payment_amount: 1000, payment_currency: 'XOF', notes: 'Recherche ancestrale souscrite depuis l’app.', ...p,
    }, { authorization: auth }))
    const tarif = (page: string, champ: string, montant = 800) => base.tables.page_sections.push({ page, section_key: 'form_settings', content: { [champ + '_amount']: montant, [champ + '_currency']: 'XOF' } })

    describe('I1 : second facteur activé, l’ancienne app n’envoie pas la preuve', () => {
        beforeEach(() => { base.tables.totp_secrets = [{ user_id: 'client-2fa', enabled: true }] })

        it('paiement vérifié et inutilisé : toujours 401, rien d’ouvert, équipe prévenue une fois', async () => {
            for (let i = 0; i < 2; i++) {
                const r = await ouvrir('Bearer 2fa')
                expect(r.status).toBe(401)
                expect(await r.json()).toMatchObject({ code: '2FA_REQUISE' })
            }
            expect(dossiers()).toHaveLength(0)
            expect(traces()).toMatchObject([{ event_type: 'dossier_2fa_manquante', reference: 'tx-app', payload: { encaisse_xof: 1000, service_type: 'Recherche Ancestrale' } }])
        })

        it('paiement refusé, déjà employé, ou absent : 401 sans trace', async () => {
            prestataire.kk = { status: 'FAILED' }
            expect((await ouvrir('Bearer 2fa')).status).toBe(401)
            prestataire.kk = { status: 'SUCCESS', amount: 1000 }
            commande({ payment_status: 'completed', transaction_id: 'tx-app' })
            expect((await ouvrir('Bearer 2fa')).status).toBe(401)
            expect((await ouvrir('Bearer 2fa', 'Recherche Ancestrale', '')).status).toBe(401)
            expect(traces()).toHaveLength(0)
        })

        it('jeton refusé ou absent : 401 sans interroger le paiement', async () => {
            expect((await ouvrir('Bearer mauvais')).status).toBe(401)
            expect(traces()).toHaveLength(0)
        })
    })

    describe('I8 : dossier ouvert au paiement d’une commande passée sans jeton', () => {
        const permisAnonyme = async () => {
            commande({
                customer_email: 'autre-adresse@test.bj', product_title: 'Permis B',
                cart_items: [{ title: 'Permis B', quantity: 1, price: 1000, service: 'permis-conduire', permis_label: 'Catégorie B', school_name: null }],
            })
            expect((await verify('tx-permis')).status).toBe(200)
            expect(dossiers()).toMatchObject([{ client_id: null, client_email: 'autre-adresse@test.bj' }])
        }

        it('l’app connectée le réclame avec sa transaction : rattaché au compte, un seul dossier', async () => {
            await permisAnonyme()
            const r = await ouvrir('Bearer ok', 'Permis de Conduire', 'tx-permis')
            expect(r.status).toBe(200)
            expect(await r.json()).toMatchObject({ exists: true, id: dossiers()[0].id })
            expect(dossiers()).toHaveLength(1)
            expect(dossiers()[0].client_id).toBe('client-1')
        })

        it('dossier d’un autre compte, ou ouvert sans commande : ni rattaché ni révélé', async () => {
            await permisAnonyme()
            dossiers()[0].client_id = 'client-9'
            expect(await (await ouvrir('Bearer ok', 'Permis de Conduire', 'tx-permis')).json()).toEqual({ exists: true, message: 'Already created' })
            expect(dossiers()[0].client_id).toBe('client-9')
            dossiers().push({ id: 'dos-anc', client_id: null, client_email: 'nationalite@test.bj', service_type: 'Recherche Ancestrale', transaction_id: 'tx-anc' })
            expect(await (await ouvrir('Bearer ok', 'Recherche Ancestrale', 'tx-anc')).json()).toEqual({ exists: true, message: 'Already created' })
            expect(dossiers()[1].client_id).toBeNull()
        })
    })

    describe('I9 : anciens frais de nationalité', () => {
        beforeEach(() => { base.tables.nationality_applications.push({ id: 'nat-9', application_ref: 'RG-NAT-2025-0009', email: 'client@test.bj', payment_ref: 'tx-nat9' }) })

        it('n’ouvrent pas un service payant, même au tarif', async () => {
            tarif('logement', 'dossier')
            const r = await ouvrir('Bearer ok', 'Logement', 'tx-nat9')
            expect(r.status).toBe(409)
            expect(dossiers()).toHaveLength(0)
        })

        it('ouvrent toujours le dossier de nationalité', async () => {
            expect((await ouvrir('Bearer ok', 'Nationalité béninoise', 'tx-nat9')).status).toBe(201)
        })
    })

    it('facture non établie : dossier ouvert quand même, équipe prévenue', async () => {
        tarif('nationalite', 'recherche_ancestrale')
        factureService.panne = true
        expect((await ouvrir('Bearer ok')).status).toBe(201)
        expect(traces()).toMatchObject([{ event_type: 'facture_non_creee', reference: 'tx-app', payload: { encaisse_xof: 1000 } }])
    })
})

// ═══ Inscription à un événement depuis l'application ══════════

describe('/api/mobile/events : identité du jeton, facture manquante tracée', () => {
    const EV = '13131313-1313-4313-8313-131313131313'
    const REG = '14141414-1414-4414-8414-141414141414'
    const CLIENT = '15151515-1515-4515-8515-151515151515'
    const inscriptions = () => base.tables.event_registrations
    const traces = () => base.tables.webhook_failures
    beforeEach(() => {
        base.tables.events = [{ id: EV, slug: 'gala', title: 'Gala', price_standard: 1000, price_vip: null, currency: 'XOF', status: 'published' }]
        prestataire.kk = { status: 'SUCCESS', amount: 1180 }
    })
    // Corps réel de l'app (c1dc1e11, EventDetailScreen) : client_id envoyé en plus du jeton.
    const inscrire = (client_id: string, entetes: Record<string, string>, p: Ligne = {}) =>
        inscrireApp(requete('/api/mobile/events', { event_id: EV, client_id, ticket_type: 'standard', quantity: 1, ...p }, entetes))

    it('client_id d’un vrai compte, sans jeton : 401, personne n’est inscrit', async () => {
        base.tables.client_profiles.push({ id: CLIENT, nom: 'Tiers', prenom: 'Paul', phone: '' })
        comptes.parId[CLIENT] = { id: CLIENT, email: 'tiers@test.bj' }
        expect((await inscrire(CLIENT, {})).status).toBe(401)
        expect(inscriptions()).toHaveLength(0)
    })

    it('jeton valide : l’inscrit est le porteur du jeton, pas le client_id du corps', async () => {
        comptes.parId[CLIENT] = { id: CLIENT, email: 'tiers@test.bj' }
        expect((await inscrire(CLIENT, { authorization: 'Bearer ok' })).status).toBe(201)
        expect(inscriptions()).toMatchObject([{ email: 'client@test.bj', payment_status: 'pending' }])
    })

    it('POST payé, facture non établie : place confirmée, équipe prévenue', async () => {
        factureService.panne = true
        expect((await inscrire('client-1', { authorization: 'Bearer ok' }, { transaction_id: 'tx-place' })).status).toBe(201)
        expect(inscriptions()).toMatchObject([{ payment_status: 'completed', transaction_id: 'tx-place' }])
        expect(traces()).toMatchObject([{ event_type: 'facture_non_creee', reference: 'tx-place', payload: { encaisse_xof: 1180 } }])
    })

    it('PATCH payé, facture non établie : place confirmée, équipe prévenue', async () => {
        inscriptions().push({
            id: REG, event_id: EV, email: 'client@test.bj', full_name: 'Jane Doe', phone: '', amount_paid: 0,
            payment_status: 'pending', ticket_type: 'standard', transaction_id: null,
        })
        factureService.panne = true
        const r = await confirmerInscription(requete('/api/mobile/events', { registration_id: REG, transaction_id: 'tx-place' }, { authorization: 'Bearer ok' }))
        expect(r.status).toBe(200)
        expect(inscriptions()[0].payment_status).toBe('completed')
        expect(traces()).toMatchObject([{ event_type: 'facture_non_creee', reference: 'tx-place', payload: { registration_id: REG, encaisse_xof: 1180 } }])
    })
})

// ═══ Forfait absent, taux inconnu, montant absent ═════════════

describe('forfait indisponible : aucun montant n’ouvre une prestation', () => {
    const REF = 'RG-NAT-2026-0003'
    const DU = Math.round(118 * TAUX_EUR) // forfait de test : 100 EUR HT, TVA 18 %
    const dossierNat = (p: Ligne = {}) => base.tables.nationality_applications.push({
        id: 'nat-3', application_ref: REF, email: 'client@test.bj', prenom: 'Jane', nom: 'Doe',
        payment_ref: 'tx-frais', recherche_ancestrale_paid: false, recherche_ancestrale_ref: null, missing_docs: [], telephone: '', ...p,
    })
    const fixer = (montant: unknown = 100, devise = 'EUR') => {
        base.tables.page_sections = [
            { page: 'nationalite', section_key: 'form_settings', content: { recherche_ancestrale_amount: montant, recherche_ancestrale_currency: devise } },
            { page: 'logement', section_key: 'form_settings', content: { dossier_amount: montant, dossier_currency: devise } },
        ]
    }
    const encaisse = (amount?: number) => {
        prestataire.kk = { status: 'SUCCESS', ...(amount === undefined ? {} : { amount }) }
        prestataire.feda = { status: 'approved', ...(amount === undefined ? {} : { amount }) }
    }
    const demander = (provider: string, tx = 'tx-anc', extra: Ligne = {}) => rechercheAncestrale(requete('/api/nationality/recherche-ancestrale', {
        ref: REF, payment_provider: provider, payment_tx_id: tx, amount: 250, amount_xof: 163989, ...extra,
    }))
    const dossier = (service_type: string, tx = 'tx-dos') => ouvrirDossier(requete('/api/mobile/dossiers', { service_type, transaction_id: tx }, { authorization: 'Bearer ok' }))
    const traces = () => base.tables.webhook_failures
    const rienOuvert = () => {
        expect(base.tables.dossier_tracking).toHaveLength(0)
        expect(base.tables.nationality_applications.every(a => a.recherche_ancestrale_paid === false)).toBe(true)
    }

    describe.each(['kkiapay', 'fedapay'])('recherche ancestrale, %s', (provider) => {
        it.each([
            ['tarif non saisi', () => undefined],
            ['tarif à zéro', () => fixer(0)],
            ['taux de change inconnu', () => fixer(100, 'USD')],
        ])('%s : 503 TARIF_INDISPONIBLE, rien d’ouvert, une seule trace malgré les reprises', async (_n, regler) => {
            dossierNat(); regler(); encaisse(DU)
            for (let i = 0; i < 2; i++) {
                const r = await demander(provider)
                expect(r.status).toBe(503)
                expect(await r.json()).toMatchObject({ success: false, code: 'TARIF_INDISPONIBLE' })
            }
            rienOuvert()
            expect(traces()).toMatchObject([{ provider, event_type: 'tarif_indisponible', reference: 'tx-anc', payload: { ref: REF, service: 'recherche-ancestrale', encaisse_xof: DU } }])
        })

        it('payé, montant absent de la réponse : 502, rien d’ouvert, aucune trace', async () => {
            dossierNat(); fixer(); encaisse()
            const r = await demander(provider)
            expect(r.status).toBe(502)
            expect(await r.json()).toMatchObject({ success: false })
            rienOuvert()
            expect(traces()).toHaveLength(0)
        })

        it('tolérance des autres routes (couvreDuXof) : 98 % du dû passe, un franc de moins non', async () => {
            dossierNat(); fixer()
            encaisse(Math.floor(DU * 0.98) - 1)
            const r = await demander(provider)
            expect(r.status).toBe(400)
            expect(await r.json()).toMatchObject({ code: 'MONTANT_INCORRECT' })
            rienOuvert()
            encaisse(Math.floor(DU * 0.98))
            expect(await (await demander(provider)).json()).toMatchObject({ success: true, search_ref: expect.any(String) })
            expect(base.tables.dossier_tracking).toHaveLength(1)
        })
    })

    it('paiement non confirmé, tarif absent : réponse du prestataire, aucune trace', async () => {
        dossierNat()
        prestataire.kk = { status: 'FAILED' }
        expect((await demander('kkiapay')).status).toBe(400)
        prestataire.kk = { status: 'PENDING' }
        expect(await (await demander('kkiapay')).json()).toMatchObject({ pending: true })
        expect(traces()).toHaveLength(0)
    })

    it('recherche déjà ouverte, tarif retiré depuis : succès, aucune trace', async () => {
        dossierNat({ recherche_ancestrale_paid: true, recherche_ancestrale_ref: 'RG-ANC-2026-1234' })
        encaisse(DU)
        expect(await (await demander('kkiapay')).json()).toMatchObject({ success: true, search_ref: 'RG-ANC-2026-1234' })
        expect(traces()).toHaveLength(0)
    })

    it('offerte par code d’invitation, tarif absent : ouverte, rien d’encaissé', async () => {
        dossierNat()
        base.tables.nationality_invitation_codes = [{ code: 'RGB-AAAA-BBBB-CCCC', couvre_ancestrale: true, utilise_par_ref: REF }]
        const r = await demander('', '', { invitation_code: 'RGB-AAAA-BBBB-CCCC' })
        expect(await r.json()).toMatchObject({ success: true })
        expect(base.tables.dossier_tracking).toMatchObject([{ transaction_id: null, notes_internes: expect.stringContaining('Montant (tarif) : non saisi') }])
        expect(traces()).toHaveLength(0)
    })

    it('webhook Kkiapay : relivraison demandée, une seule trace ; tarif saisi, la relivraison ouvre', async () => {
        dossierNat(); encaisse(DU); relais.reponse = null
        const recu = () => appelWebhook(JSON.stringify({ context: 'recherche-ancestrale', ref: REF }), 'tx-anc')
        expect((await recu()).status).toBe(503)
        expect((await recu()).status).toBe(503)
        expect(traces().map(t => t.event_type)).toEqual(['tarif_indisponible'])
        rienOuvert()
        fixer()
        expect(await (await recu()).json()).toMatchObject({ ok: true })
        expect(base.tables.nationality_applications[0].recherche_ancestrale_paid).toBe(true)
    })

    it.each(['Logement', 'Recherche Ancestrale', 'recherche  ancestrale', 'Recherche-Ancestrale'])(
        '/api/mobile/dossiers « %s », tarif absent : 503, rien d’ouvert, une trace ; tarif saisi, la file aboutit', async (service) => {
            encaisse(DU)
            for (let i = 0; i < 2; i++) {
                const r = await dossier(service)
                expect(r.status).toBe(503)
                expect(await r.json()).toMatchObject({ code: 'TARIF_INDISPONIBLE' })
            }
            rienOuvert()
            expect(traces()).toMatchObject([{ event_type: 'tarif_indisponible', reference: 'tx-dos', payload: { encaisse_xof: DU } }])
            fixer()
            expect((await dossier(service)).status).toBe(201)
            expect(base.tables.dossier_tracking).toMatchObject([{ transaction_id: 'tx-dos', notes_internes: null }])
        })

    it('/api/mobile/dossiers, payé sans montant : 502, rien d’ouvert', async () => {
        encaisse()
        expect((await dossier('Investissement')).status).toBe(502)
        fixer()
        expect((await dossier('Logement')).status).toBe(502)
        rienOuvert()
    })

    it('/api/mobile/dossiers, service sans forfait en base : dossier ouvert, montant à rapprocher (inchangé)', async () => {
        encaisse(5000)
        expect((await dossier('Investissement')).status).toBe(201)
        expect(base.tables.dossier_tracking[0].notes_internes).toContain('5000 XOF')
        expect(traces()).toHaveLength(0)
    })

    it('/api/mobile/dossiers, commande Logement déjà réglée, tarif retiré depuis : dossier ouvert (inchangé)', async () => {
        fixer()
        const { order_id } = await (await commanderFrais(requete('/api/logements/dossier-fee/checkout', {}, { authorization: 'Bearer ok' }))).json()
        encaisse(DU)
        await verify('tx-lgt', order_id)
        base.tables.dossier_tracking = [] // ouverture serveur manquée
        base.tables.page_sections = []
        expect((await dossier('Logement', 'tx-lgt')).status).toBe(201)
        expect(traces()).toHaveLength(0)
    })
})

describe('webhooks Stripe et PayPal : suites lancées une fois au solde', () => {
    const PROP = '16161616-1616-4616-8616-161616161616'
    const proposition = () => base.tables.ai_client_proposals.push({
        id: PROP, total_amount: 1000, currency: 'XOF', status: 'sent', client_id: null, client_email: 'client@test.bj',
        client_name: 'Jane Doe', destination: 'Ouidah', notes: null,
    })
    const stripe = new Stripe('sk_test_fictif')
    const appelStripe = (orderId: string) => {
        // Montant que Stripe encaisse pour 1 180 XOF (frais de service compris, lib/stripe-montant).
        const { mineur } = montantStripe(1180, 'XOF', 'XOF')
        const payload = JSON.stringify({
            id: 'evt_test', object: 'event', type: 'payment_intent.succeeded',
            data: { object: { id: 'pi_test', object: 'payment_intent', amount: mineur, amount_received: mineur, currency: 'xof', metadata: { order_id: orderId } } },
        })
        const signature = stripe.webhooks.generateTestHeaderString({ payload, secret: 'whsec_test' })
        return webhookStripe(new NextRequest('https://exemple.test/api/webhooks/stripe', {
            method: 'POST', headers: { 'content-type': 'application/json', 'stripe-signature': signature }, body: payload,
        }))
    }
    const appelPaypal = (valeur: string) => webhookPaypal(requete('/api/webhooks/paypal', {
        event_type: 'PAYMENT.CAPTURE.COMPLETED',
        resource: { id: 'cap-test', custom_id: ORDER, amount: { value: valeur, currency_code: 'XOF' } },
    }))
    beforeEach(() => {
        base.tables.settings.push(
            { key: 'stripe_secret_key', value: 'sk_test_fictif' }, { key: 'stripe_webhook_secret', value: 'whsec_test' },
            { key: 'paypal_client_id', value: 'id-test' }, { key: 'paypal_client_secret', value: 'secret-test' }, { key: 'paypal_webhook_id', value: 'wh-test' },
        )
    })

    it('Stripe : commande de proposition soldée → proposition « paid »', async () => {
        proposition()
        commande({ payment_method: 'stripe', amount: 1180, shipping_zone: 'proposal', shipping_address: PROP })
        expect((await appelStripe(ORDER)).status).toBe(200)
        expect(statut()).toBe('completed')
        expect(base.tables.ai_client_proposals[0].status).toBe('paid')
    })

    it('Stripe : Permis soldé → un seul dossier, même à la relivraison', async () => {
        commande({ payment_method: 'stripe', amount: 1180, cart_items: [{ service: 'permis-conduire', quantity: 1, price: 1000, permis_label: 'Catégorie B' }] })
        await appelStripe(ORDER)
        await appelStripe(ORDER)
        expect(base.tables.dossier_tracking).toHaveLength(1)
        expect(base.tables.dossier_tracking[0]).toMatchObject({ service_type: 'Permis de Conduire', transaction_id: 'pi_test' })
    })

    it('PayPal : capture couvrant la commande → soldée, dossier Fa ouvert une fois', async () => {
        commande({ payment_method: 'paypal', amount: 1180, cart_items: [{ service: 'consultation-fa-racines', mode: 'visio', quantity: 1, price: 1000 }] })
        await appelPaypal('1180')
        await appelPaypal('1180')
        expect(statut()).toBe('completed')
        expect(base.tables.dossier_tracking).toHaveLength(1)
    })

    it('PayPal : capture inférieure au dû → commande non soldée, trace, aucun dossier', async () => {
        commande({ payment_method: 'paypal', amount: 1180, cart_items: [{ service: 'consultation-fa-racines', mode: 'visio', quantity: 1, price: 1000 }] })
        await appelPaypal('10')
        expect(statut()).toBe('pending')
        expect(base.tables.dossier_tracking).toHaveLength(0)
        expect(base.tables.webhook_failures).toHaveLength(1)
    })
})

describe('proposal-paid : rattachement au compte même après le solde serveur', () => {
    const PROP = '17171717-1717-4717-8717-171717171717'
    const appel = () => propositionPayee(requete('/api/ai/proposal-paid', { proposal_id: PROP }, { authorization: 'Bearer ok' }))

    it('proposition déjà payée portant l’e-mail du compte : client_id posé', async () => {
        base.tables.ai_client_proposals.push({ id: PROP, status: 'paid', client_id: null, client_email: 'client@test.bj' })
        expect(await (await appel()).json()).toMatchObject({ success: true, deja_payee: true })
        expect(base.tables.ai_client_proposals[0].client_id).toBe('client-1')
    })

    it('proposition déjà payée SANS e-mail : jamais offerte au porteur du jeton', async () => {
        base.tables.ai_client_proposals.push({ id: PROP, status: 'paid', client_id: null, client_email: null })
        await appel()
        expect(base.tables.ai_client_proposals[0].client_id).toBeNull()
    })
})

describe('admin nationalité : un règlement groupé couvre plusieurs dossiers', () => {
    const saisir = (prenom: string) => saisirNationalite(requete('/api/admin/nationalite', {
        nom: 'Doe', prenom, email: `${prenom.toLowerCase()}@test.bj`, payment_method: 'autre', payment_ref: 'VIR-FAMILLE',
    }))

    it('même référence pour deux personnes : deux suivis, référence gardée dans la note du second', async () => {
        expect(await (await saisir('Jane')).json()).toMatchObject({ suivi: true })
        expect(await (await saisir('John')).json()).toMatchObject({ suivi: true })
        const suivis = base.tables.dossier_tracking
        expect(suivis).toHaveLength(2)
        expect(suivis.map(s => s.transaction_id)).toEqual(['VIR-FAMILLE', null])
        expect(String(suivis[1].notes_internes)).toContain('VIR-FAMILLE')
    })
})

// ═══ Derniers défauts de paiement (22/12, second passage) ═════

describe('commande close après 90 min, puis payée : soldée si encore honorable, sinon trace', () => {
    const PROD = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'
    const EV = 'ev-close'
    const PROP = '19191919-1919-4919-8919-191919191919'
    const close = (p: Ligne = {}) => commande({ payment_status: 'abandoned', created_at: '2026-12-22T10:00:00Z', ...p })
    const produit = (p: Ligne = {}) => {
        base.tables.products = [{ id: PROD, stock: 2, is_active: true, ...p }]
        close({ cart_items: [{ product_id: PROD, quantity: 2 }], product_title: 'Pagne x2' })
    }
    const evenement = (p: Ligne = {}, autres: Ligne[] = []) => {
        base.tables.events = [{ id: EV, slug: 'gala', title: 'Gala', status: 'published', start_date: '2999-01-01T18:00:00Z', end_date: null, max_capacity: 2, max_vip_seats: 0, ...p }]
        close()
        base.tables.event_registrations.push({ id: 'reg-1', event_id: EV, order_id: ORDER, email: 'client@test.bj', ticket_type: 'standard', payment_status: 'pending' }, ...autres)
    }
    const proposition = (status: string) => {
        base.tables.ai_client_proposals.push({ id: PROP, status, total_amount: 1000, currency: 'XOF', client_email: 'client@test.bj', client_name: 'Jane Doe', destination: 'Ouidah', notes: null })
        close({ shipping_zone: 'proposal', shipping_address: PROP })
    }
    const place = (id: string, p: Ligne = {}): Ligne => ({ id, event_id: EV, email: `${id}@test.bj`, ticket_type: 'standard', payment_status: 'completed', ...p })

    it.each<[string, () => unknown]>([
        ['boutique, stock suffisant', () => produit()],
        ['produit seul (sans panier)', () => { base.tables.products = [{ id: PROD, stock: 1, is_active: true }]; close({ product_id: PROD }) }],
        ['service (Permis) : rien à réserver', () => close({ cart_items: [{ service: 'permis-conduire', quantity: 1, price: 1000 }] })],
        ['événement à venir, place libre', () => evenement({}, [place('a')])],
        ['proposition pas encore réglée', () => proposition('ready')],
    ])('%s : verify la solde, aucune trace', async (_n, poser) => {
        poser()
        const r = await verify()
        expect(r.status).toBe(200)
        expect(await r.json()).toMatchObject({ success: true })
        expect(base.tables.orders.find(o => o.id === ORDER)?.payment_status ?? 'completed').toBe('completed') // proposition : commande supprimée après classification
        expect(base.tables.webhook_failures).toHaveLength(0)
    })

    it.each<[string, () => unknown]>([
        ['stock insuffisant', () => produit({ stock: 1 })],
        ['article retiré de la vente', () => produit({ is_active: false })],
        ['même commande refaite et payée depuis', () => { produit(); commande({ id: AUTRE, payment_status: 'completed', transaction_id: 'tx-autre', product_title: 'Pagne x2', created_at: '2026-12-22T11:00:00Z' }) }],
        ['événement complet', () => evenement({}, [place('a'), place('b')])],
        ['événement passé', () => evenement({ start_date: '2020-01-01T18:00:00Z' })],
        ['client déjà inscrit et payé', () => evenement({ max_capacity: 0 }, [place('a', { email: 'client@test.bj' })])],
        ['proposition déjà réglée', () => proposition('paid')],
    ])('%s : 409 et trace, commande laissée close', async (_n, poser) => {
        poser()
        const r = await verify()
        expect(r.status).toBe(409)
        expect(await r.json()).toMatchObject({ code: 'COMMANDE_NON_PAYABLE' })
        expect(statut()).toBe('abandoned')
        expect(base.tables.webhook_failures).toHaveLength(1)
    })

    it('webhook Kkiapay et FedaPay : même règle, stock décompté une fois', async () => {
        produit()
        expect(await (await appelWebhook(JSON.stringify({ order_id: ORDER }), 'tx-tard')).json()).toMatchObject({ ok: true })
        expect(base.tables.orders[0]).toMatchObject({ payment_status: 'completed', transaction_id: 'tx-tard' })
        base.tables.orders = []
        produit()
        Object.assign(base.tables.orders[0], { payment_method: 'fedapay' })
        await webhookFedapay(requete('/api/webhooks/fedapay', { entity: 'transaction', object: { id: 'tx-f', meta: { order_id: ORDER } } }))
        expect(statut()).toBe('completed')
        expect(base.tables.webhook_failures).toHaveLength(0)
    })
})

describe('verify sans transaction (fenêtre refermée) : lecture seule de la commande', () => {
    it('soldée par le webhook : succès ; encore ouverte ou inconnue : 202, rien d’écrit', async () => {
        commande()
        for (const id of [ORDER, AUTRE]) {
            const r = await verifier(requete('/api/checkout/verify', { order_id: id }))
            expect(r.status).toBe(202)
            expect(await r.json()).toEqual({ success: false, pending: true })
        }
        expect(base.tables.orders).toMatchObject([{ payment_status: 'pending', transaction_id: null }])
        Object.assign(base.tables.orders[0], { payment_status: 'completed', transaction_id: 'tx-w' })
        expect(await (await verifier(requete('/api/checkout/verify', { order_id: ORDER }))).json()).toMatchObject({ success: true })
    })
})

describe('Logement sur le site : commande avant le widget, visiteur sans compte', () => {
    const VISITEUR = { nom: 'Doe', prenom: 'John', email: 'John@Test.bj', telephone: '+229 02', formule: 'Location-accession', notes: 'Bien visé : F4.' }
    const commander = (p: Ligne = {}) => commanderFrais(requete('/api/logements/dossier-fee/checkout', { ...VISITEUR, ...p }))
    beforeEach(() => {
        base.tables.page_sections.push({ page: 'logement', section_key: 'form_settings', content: { dossier_amount: 100, dossier_currency: 'EUR' } })
        base.tables.logement_leads.push({ id: 'lead-7', email: 'john@test.bj', telephone: '+229 02', statut: 'nouveau' })
    })

    it('page fermée après le débit : le webhook solde la commande, ouvre le dossier et traite le prospect', async () => {
        comptes.parEmail = 'client-tiers' // un compte porte l'e-mail SAISI : le dossier ne lui est pas rattaché
        const { order_id, amount_xof } = await (await commander({ lead_id: 'lead-7' })).json()
        expect(base.tables.orders[0]).toMatchObject({ payment_status: 'pending', customer_name: 'John Doe', customer_email: 'john@test.bj' })
        prestataire.kk = { status: 'SUCCESS', amount: amount_xof }
        await appelWebhook(JSON.stringify({ order_id }), 'tx-site')
        expect(base.tables.dossier_tracking).toMatchObject([{ service_type: 'Logement', transaction_id: 'tx-site', source: 'web', client_id: null, client_email: 'john@test.bj' }])
        expect(base.tables.dossier_tracking[0].notes).toBe('Frais de constitution de dossier réglés. Bien visé : F4. Formule souhaitée : Location-accession. Prospect : lead-7.')
        expect(base.tables.logement_leads.find(l => l.id === 'lead-7')?.statut).toBe('traite')
        expect(base.tables.webhook_failures).toHaveLength(0)
    })

    it('prospect d’un tiers ignoré ; téléphone seul accepté ; e-mail mal formé 400 ; sans coordonnées 401', async () => {
        await commander({ lead_id: 'lead-42' })
        expect((base.tables.orders[0].cart_items as Ligne[])[0].lead_id).toBeNull()
        await commander({ email: '', lead_id: 'lead-7' })
        expect((base.tables.orders[1].cart_items as Ligne[])[0].lead_id).toBe('lead-7')
        expect((await commander({ email: 'pas-un-mail' })).status).toBe(400)
        expect((await commander({ email: '', telephone: '' })).status).toBe(401)
        expect(base.tables.orders).toHaveLength(2)
    })

    it('page ouverte avant cette version (widget sans commande) : le webhook laisse une trace', async () => {
        const r = await appelWebhook(JSON.stringify({ context: 'logement-dossier', lead: 'lead-7' }), 'tx-vieux')
        expect(r.status).toBe(200)
        expect(base.tables.webhook_failures).toMatchObject([{ event_type: 'logement_sans_commande', reference: 'tx-vieux', payload: { lead_id: 'lead-7' } }])
    })
})

describe('/api/logements/dossier : jamais ouvert sur le nom d’un prestataire', () => {
    const ouvrir = (payment_provider: string, tx = 'tx-l', p: Ligne = {}) => ouvrirDossierLogement(requete('/api/logements/dossier', {
        payment_provider, payment_tx_id: tx, nom: 'Doe', email: 'client@test.bj', ...p,
    }))
    beforeEach(() => {
        base.tables.page_sections.push({ page: 'logement', section_key: 'form_settings', content: { dossier_amount: 100, dossier_currency: 'EUR' } })
        prestataire.kk = { status: 'SUCCESS', amount: 65596 }
        prestataire.feda = { status: 'approved', amount: 65596 }
    })

    it.each(['zeyow', 'stripe', 'paypal', ''])('« %s », référence inventée : 402, aucun dossier', async (p) => {
        expect((await ouvrir(p)).status).toBe(402)
        expect(base.tables.dossier_tracking).toHaveLength(0)
    })

    it('FedaPay : relu chez FedaPay, statut et montant', async () => {
        prestataire.feda = { status: 'pending' }
        expect((await ouvrir('fedapay')).status).toBe(202)
        prestataire.feda = { status: 'declined' }
        expect(await (await ouvrir('fedapay')).json()).toMatchObject({ code: 'PAIEMENT_REFUSE' })
        prestataire.feda = { status: 'approved', amount: 100 }
        expect(await (await ouvrir('fedapay')).json()).toMatchObject({ code: 'MONTANT_INCORRECT' })
        expect(base.tables.dossier_tracking).toHaveLength(0)
        prestataire.feda = { status: 'approved', amount: 65596 }
        expect(await (await ouvrir('fedapay')).json()).toMatchObject({ success: true })
        expect(base.tables.dossier_tracking).toHaveLength(1)
    })

    it.each<[string, () => unknown]>([
        ['une commande', () => commande({ payment_status: 'completed', transaction_id: 'tx-l' })],
        ['un autre dossier', () => base.tables.dossier_tracking.push({ id: 'd', transaction_id: 'tx-l', service_type: 'Permis de Conduire', client_email: 'client@test.bj' })],
        ['une facture', () => base.tables.documents_financiers.push({ id: 'f', payment_transaction_id: 'tx-l', client_email: 'client@test.bj', source_ref: null })],
    ])('transaction qui a déjà payé %s : 409, aucun dossier Logement', async (_n, poser) => {
        poser()
        const r = await ouvrir('kkiapay')
        expect(r.status).toBe(409)
        expect(await r.json()).toMatchObject({ code: 'TRANSACTION_DEJA_UTILISEE' })
        expect(base.tables.dossier_tracking.filter(d => d.service_type === 'Logement')).toHaveLength(0)
    })

    it('tarif dans une devise sans taux : 503, jamais comparé au même nombre de francs', async () => {
        base.tables.page_sections[0].content = { dossier_amount: 250, dossier_currency: 'USD' }
        prestataire.kk = { status: 'SUCCESS', amount: 250 }
        expect((await ouvrir('kkiapay')).status).toBe(503)
        expect(base.tables.dossier_tracking).toHaveLength(0)
    })

    it('dossier déjà ouvert, demandé par un tiers : son identifiant n’est pas rendu', async () => {
        const { dossier_id } = await (await ouvrir('kkiapay')).json()
        expect(await (await ouvrir('kkiapay')).json()).toMatchObject({ already: true, dossier_id })
        expect(await (await ouvrir('kkiapay', 'tx-l', { email: 'tiers@test.bj' })).json()).toEqual({ success: true, already: true })
    })
})

describe('PayPal : seule une capture terminée est un encaissement', () => {
    const FAC = '20202020-2020-4020-8020-202020202020'
    const doc = () => base.tables.documents_financiers[0]
    const confirmer = () => confirmerFactureClient(requete('/api/client/payment/confirm', { doc_id: FAC, provider: 'paypal', transaction_id: 'pp-1' }))
    const capturer = () => capturerPaypal(requete('/api/client/payment/paypal/capture', { doc_id: FAC, paypal_order_id: 'pp-1' }))
    const PAYE = { status: 'COMPLETED', amount: { value: '60000', currency_code: 'XOF' } }
    beforeEach(() => {
        base.tables.settings.push({ key: 'paypal_client_id', value: 'id-test' }, { key: 'paypal_client_secret', value: 'secret-test' })
        base.tables.documents_financiers.push({ id: FAC, type: 'facture', total: 60000, currency: 'XOF', status: 'envoye', client_id: 'client-1', client_email: 'client@test.bj', payment_transaction_id: null })
    })

    it.each([
        ['approuvée, rien de débité', commandePaypal('APPROVED')],
        ['capture en attente', commandePaypal('COMPLETED', { ...PAYE, status: 'PENDING' })],
        ['capture refusée', commandePaypal('COMPLETED', { ...PAYE, status: 'DECLINED' })],
        ['sans capture', commandePaypal('COMPLETED')],
    ])('%s : facture impayée', async (_n, reponse) => {
        prestataire.paypal = reponse
        expect((await confirmer()).status).toBe(402)
        expect(doc().status).toBe('envoye')
    })

    it('capture demandée par la page : terminée et suffisante → payée ; en attente → 202 ; sous le dû → refus et trace', async () => {
        const unite = { reference_id: FAC }
        prestataire.paypal = commandePaypal('COMPLETED', { ...PAYE, status: 'PENDING' }, unite)
        expect((await capturer()).status).toBe(202)
        prestataire.paypal = commandePaypal('COMPLETED', { ...PAYE, amount: { value: '100', currency_code: 'XOF' } }, unite)
        expect(await (await capturer()).json()).toMatchObject({ code: 'MONTANT_INCORRECT' })
        expect(base.tables.webhook_failures).toHaveLength(1)
        expect(doc().status).toBe('envoye')
        prestataire.paypal = commandePaypal('COMPLETED', PAYE, unite)
        expect(await (await capturer()).json()).toMatchObject({ success: true })
        expect(doc()).toMatchObject({ status: 'paye', payment_transaction_id: 'pp-1' })
    })
})

describe('facture d’un mois comptable clos, réglée en ligne', () => {
    const FAC = '21212121-2121-4121-8121-212121212121'
    const confirmer = () => confirmDocumentPayment({ docId: FAC, provider: 'kkiapay', transactionId: 'tx-clos' })
    beforeEach(() => {
        base.tables.documents_financiers.push({ id: FAC, type: 'facture', total: 1000, currency: 'XOF', status: 'envoye', client_id: 'client-1', client_email: 'client@test.bj', payment_transaction_id: null, notes: null })
    })

    it('verrou de la base : encaissement inscrit, 409 COMMANDE_NON_PAYABLE et une trace, plus de 500', async () => {
        base.refusMaj.documents_financiers = { code: '23514', message: 'Periode comptable 2026-10 cloturee : ecriture refusee. Rouvrez la cloture avant de modifier.' }
        expect(await confirmer()).toMatchObject({ success: false, status: 409, code: 'COMMANDE_NON_PAYABLE' })
        expect(base.tables.paiements_manuels).toMatchObject([{ reference: 'tx-clos', montant: 1000 }])
        expect(base.tables.webhook_failures).toMatchObject([{ event_type: 'document_mois_clos', reference: 'tx-clos', payload: { document_id: FAC } }])
    })

    it('autre refus de la base : 500 comme avant, mais tracé (la reprise répondrait succès)', async () => {
        base.refusMaj.documents_financiers = { code: '08006', message: 'connexion perdue' }
        expect(await confirmer()).toMatchObject({ success: false, status: 500 })
        expect(base.tables.webhook_failures).toMatchObject([{ event_type: 'document_non_solde', reference: 'tx-clos' }])
    })
})

describe('inscription du site à un événement payant', () => {
    it('« vip » sans offre VIP : au prix de la place, jamais gratuit', async () => {
        base.tables.events = [{ id: 'ev-p', slug: 'gala', title: 'Gala', status: 'published', price_standard: 1000, price_vip: 0, currency: 'XOF', max_capacity: 0, max_vip_seats: 0 }]
        await inscrireSite(requete('/api/events/ev-p/register', { full_name: 'Jane Doe', email: 'client@test.bj', phone: '+229 01', ticket_type: 'vip', payment_method: 'kkiapay' }), { params: Promise.resolve({ id: 'ev-p' }) })
        expect(base.tables.orders).toMatchObject([{ payment_status: 'pending', amount: 1180 }])
        expect(base.tables.event_registrations).toMatchObject([{ payment_status: 'pending' }])
    })

    const inscrire = async (payment_method: string, evenement: Ligne = {}) => {
        base.tables.events = [{ id: 'ev-p', slug: 'gala', title: 'Gala', status: 'published', price_standard: 1000, price_vip: 0, currency: 'XOF', max_capacity: 0, max_vip_seats: 0, ...evenement }]
        const r = await inscrireSite(requete('/api/events/ev-p/register', { full_name: 'Jane Doe', email: 'client@test.bj', phone: '+229 01', whatsapp: '', ticket_type: 'standard', payment_method }), { params: Promise.resolve({ id: 'ev-p' }) })
        return r.json()
    }

    it.each(['', 'stripe', 'paypal', 'fedapay'])('moyen « %s » non géré ou coupé : commande et inscription en Kkiapay, la transaction la solde', async (moyen) => {
        const j = await inscrire(moyen)
        expect(j).toMatchObject({ payment_method: 'kkiapay', amount_xof: 1180 })
        expect(base.tables.orders).toMatchObject([{ payment_method: 'kkiapay' }])
        expect(base.tables.event_registrations).toMatchObject([{ payment_method: 'kkiapay' }])
        prestataire.kk = { status: 'SUCCESS', amount: j.amount_xof }
        expect((await verify('tx-ev', j.order_id)).status).toBe(200)
        expect(statut(j.order_id)).toBe('completed')
    })

    it('FedaPay demandé et activé : gardé sur la commande et l’inscription', async () => {
        base.tables.settings.push({ key: 'fedapay_enabled', value: 'true' })
        expect(await inscrire('fedapay')).toMatchObject({ payment_method: 'fedapay' })
        expect(base.tables.orders).toMatchObject([{ payment_method: 'fedapay' }])
        expect(base.tables.event_registrations).toMatchObject([{ payment_method: 'fedapay' }])
    })

    it('événement en EUR : montant à encaisser rendu en XOF ; taux inconnu : rien d’enregistré', async () => {
        expect(await inscrire('kkiapay', { price_standard: 10, currency: 'EUR' })).toMatchObject({ amount: 11.8, amount_xof: Math.round(11.8 * TAUX_EUR) })
        base.tables.orders = []
        expect(await inscrire('kkiapay', { price_standard: 10, currency: 'USD' })).toHaveProperty('error')
        expect(base.tables.orders).toHaveLength(0)
    })

    it('billet gratuit : aucun moyen de paiement imposé', async () => {
        await inscrire('', { price_standard: 0 })
        expect(base.tables.orders).toMatchObject([{ payment_status: 'completed', payment_method: 'pending' }])
    })
})

describe('webhook Zeyow : suit l’interrupteur de l’admin', () => {
    const appel = () => webhookZeyow(requete('/api/webhooks/zeyow',
        { order_id: ORDER, transaction_id: 'zy-1', status: 'success', amount: 1000 }, { 'x-zeyow-secret': 'secret-zeyow' }))
    beforeEach(() => { base.tables.settings.push({ key: 'zeyow_webhook_secret', value: 'secret-zeyow' }) })

    it('jamais activé : 403 et commande en attente, même avec le bon secret', async () => {
        commande({ payment_method: 'zeyow' })
        expect((await appel()).status).toBe(403)
        expect(statut()).toBe('pending')
    })

    it('coupé dans l’admin : 403 et commande en attente', async () => {
        commande({ payment_method: 'zeyow' })
        base.tables.settings.push({ key: 'zeyow_enabled', value: 'false' })
        expect((await appel()).status).toBe(403)
        expect(statut()).toBe('pending')
    })

    it('activé : la commande est soldée comme avant', async () => {
        commande({ payment_method: 'zeyow' })
        base.tables.settings.push({ key: 'zeyow_enabled', value: 'true' })
        expect((await appel()).status).toBe(200)
        expect(statut()).toBe('completed')
    })
})
