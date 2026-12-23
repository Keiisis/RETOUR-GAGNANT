// ══════════════════════════════════════════════════════════════
//  TESTS — /client/payer par Stripe et PayPal : le montant demandé est le
//  reste dû (acomptes déduits), plus le total. Kkiapay et FedaPay :
//  tests/paiement-contrat-app.test.ts.
//
//  Aucune base, aucun réseau : Supabase, Stripe et PayPal sont simulés.
//  Montants et taux : valeurs de test, pas des tarifs.
// ══════════════════════════════════════════════════════════════
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { NextRequest } from 'next/server'

vi.hoisted(() => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://exemple.supabase.co'
    process.env.SUPABASE_SERVICE_ROLE_KEY = 'cle-service-test'
})

type Ligne = Record<string, unknown>
const base = vi.hoisted(() => ({ tables: {} as Record<string, Ligne[]> }))

vi.mock('@supabase/supabase-js', () => ({
    createClient: () => ({
        from(table: string) {
            const filtres: ((l: Ligne) => boolean)[] = []
            let maj: Ligne | null = null
            let unique = false
            const q: Record<string, unknown> = {
                select: () => q,
                update(v: Ligne) { maj = v; return q },
                eq(c: string, v: unknown) { filtres.push(l => l[c] === v); return q },
                neq(c: string, v: unknown) { filtres.push(l => l[c] !== v); return q },
                in(c: string, vs: unknown[]) { filtres.push(l => vs.includes(l[c])); return q },
                single() { unique = true; return q },
                then(ok: (r: unknown) => unknown) {
                    const res = (base.tables[table] ?? []).filter(l => filtres.every(f => f(l)))
                    if (maj) for (const l of res) Object.assign(l, maj)
                    return Promise.resolve({ data: unique ? res[0] ?? null : res, error: null }).then(ok)
                },
            }
            return q
        },
    }),
}))
vi.mock('@/lib/client-auth', () => ({ getClientUser: async () => ({ id: 'client-1', email: 'client@test.bj' }) }))
vi.mock('@/lib/api-guard', () => ({ guardPublic: () => null }))
const TAUX: Record<string, number> = { XOF: 1, EUR: 600 }
vi.mock('@/lib/server-rates', () => ({
    toXOFStrict: async (n: number, d?: string | null) => { const t = TAUX[d || 'XOF']; return t ? Math.round(Number(n) * t) : null },
    fromXOFStrict: async (n: number, d?: string | null) => { const t = TAUX[d || 'XOF']; return t ? Math.round(Number(n) / t * 100) / 100 : null },
}))

const stripe = vi.hoisted(() => ({ cree: [] as { line_items: { price_data: { currency: string; unit_amount: number } }[] }[], session: {} as Ligne }))
vi.mock('stripe', () => ({
    default: class {
        checkout = { sessions: { create: async (p: never) => { stripe.cree.push(p); return { id: 'cs_1', url: 'https://stripe.test' } }, retrieve: async () => stripe.session } }
    },
}))
const paypal = vi.hoisted(() => ({ montants: [] as unknown[] }))
vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    if (String(url).includes('oauth2')) return new Response('{"access_token":"jeton"}')
    paypal.montants.push(JSON.parse(String(init?.body)).purchase_units[0].amount)
    return new Response('{"id":"pp-1","links":[]}')
})

import { POST as creerStripe, GET as retourStripe } from '@/app/api/client/payment/stripe/route'
import { POST as creerPaypal } from '@/app/api/client/payment/paypal/create/route'

const FAC = '19191919-1919-4919-8919-191919191919'
const post = (url: string) => new NextRequest(`https://exemple.test${url}`, { method: 'POST', body: JSON.stringify({ doc_id: FAC }) })
const doc = () => base.tables.documents_financiers[0]
const facture = (total: number, currency: string, acompte: number) => {
    base.tables.documents_financiers = [{ id: FAC, numero: 'F-1', total, currency, type: 'facture', status: 'envoye', client_id: 'client-1', client_email: null }]
    base.tables.paiements_manuels = acompte ? [{ id: 'pm', document_id: FAC, montant: acompte }] : []
}

beforeEach(() => {
    base.tables = { settings: ['stripe_secret_key', 'paypal_client_id', 'paypal_client_secret'].map(key => ({ key, value: 'test' })) }
    stripe.cree = []
    paypal.montants = []
})

describe('Stripe', () => {
    const demande = async () => { const r = await creerStripe(post('/api/client/payment/stripe')); return { r, prix: stripe.cree[0]?.line_items[0].price_data } }
    const retour = (amount_total: number) => {
        stripe.session = { payment_status: 'paid', metadata: { doc_id: FAC }, amount_total, payment_intent: 'pi_1' }
        return retourStripe(new NextRequest(`https://exemple.test/api/client/payment/stripe?session_id=cs_1&doc_id=${FAC}`))
    }

    it.each([
        ['sans acompte, XOF : le total', 100000, 'XOF', 0, 'xof', 100000],
        ['acompte de 40 000 XOF : le reste', 100000, 'XOF', 40000, 'xof', 60000],
        ['facture de 100 EUR, acompte de 30 000 XOF (50 EUR) : 50 EUR en centimes', 100, 'EUR', 30000, 'eur', 5000],
    ])('%s', async (_n, total, devise, acompte, currency, unit_amount) => {
        facture(total, devise, acompte)
        expect((await demande()).prix).toMatchObject({ currency, unit_amount })
    })

    it('taux inconnu : 503 ; versements qui couvrent tout : 400 ; aucune session créée', async () => {
        facture(100, 'ZZZ', 0)
        expect((await demande()).r.status).toBe(503)
        facture(100000, 'XOF', 100000)
        expect((await demande()).r.status).toBe(400)
        expect(stripe.cree).toHaveLength(0)
    })

    it('retour de Stripe : comparé au reste dû', async () => {
        facture(100000, 'XOF', 40000)
        expect((await retour(50000)).status).toBe(409)
        expect(doc().status).toBe('envoye')
        expect((await retour(60000)).status).toBe(200)
        expect(doc()).toMatchObject({ status: 'paye', payment_transaction_id: 'pi_1' })
    })
})

describe('PayPal', () => {
    it.each([
        ['XOF, acompte de 40 000 : 60 000 XOF = 100 EUR', 100000, 'XOF', 40000, '100.00'],
        ['facture en EUR : convertie en XOF avant PayPal, plus lue comme des XOF', 100, 'EUR', 30000, '50.00'],
    ])('%s', async (_n, total, devise, acompte, value) => {
        facture(total, devise, acompte)
        expect((await creerPaypal(post('/api/client/payment/paypal/create'))).status).toBe(200)
        expect(paypal.montants).toEqual([{ currency_code: 'EUR', value }])
    })
})
