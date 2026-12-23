// ══════════════════════════════════════════════════════════════
//  TESTS — État d'un paiement (GET /api/mobile/paiements/etat) et défauts de
//  la critique de sortie Android du 22/12/2026, côté site.
//
//  Différence avec paiement-contrat-app.test.ts : createErpInvoiceForOrder et
//  classifyProposalPayment sont RÉELS ici. Simulés là-bas, ils masquaient la
//  suppression de la commande d'une proposition soldée.
//
//  Aucune base, aucun réseau, aucun fichier .env : Supabase est une base en
//  mémoire, `fetch` une réponse simulée de Kkiapay, `sendEmail` un compteur.
//  Montants et taux : valeurs de test, pas des tarifs.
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
/* `colonnes` : dernière sélection demandée par table. `refus` : erreur rendue par les insertions dans une table. `panne` : erreur de lecture. `ecritures` : nombre d'écritures. */
const base = vi.hoisted(() => ({
    tables: {} as Record<string, Ligne[]>, refus: {} as Record<string, string>, panne: {} as Record<string, string>, ecritures: 0,
    colonnes: {} as Record<string, string>,
}))

function fauxClient() {
    return {
        from(table: string) {
            const e = {
                champs: null as null | string[],
                op: 'select' as 'select' | 'insert' | 'update' | 'delete', valeurs: null as unknown, retour: false,
                filtres: [] as ((l: Ligne) => boolean)[], unique: null as null | 'single' | 'maybe', limite: Infinity,
            }
            const lignes = () => (base.tables[table] ??= [])
            const filtrer = () => lignes().filter(l => e.filtres.every(f => f(l)))
            const executer = () => {
                if (e.op === 'select' && base.panne[table]) return { data: null, error: { code: 'XX000', message: base.panne[table] } }
                if (e.op !== 'select') base.ecritures++
                let res: Ligne[] = []
                if (e.op === 'select') res = filtrer()
                else if (e.op === 'insert') {
                    if (base.refus[table]) return { data: null, error: { code: '23514', message: base.refus[table] } }
                    for (const v of (Array.isArray(e.valeurs) ? e.valeurs : [e.valeurs]) as Ligne[]) {
                        if (v.source_ref && lignes().some(l => l.source_ref === v.source_ref)) return { data: null, error: { code: '23505', message: 'duplicate key' } }
                        const l = { id: crypto.randomUUID(), ...v }
                        lignes().push(l)
                        res.push(l)
                    }
                } else if (e.op === 'update') {
                    res = filtrer()
                    for (const l of res) Object.assign(l, e.valeurs as Ligne)
                } else base.tables[table] = lignes().filter(l => !e.filtres.every(f => f(l)))
                // Copies : une ligne lue ne change pas quand la base change ensuite.
                res = res.slice(0, e.limite).map(l => (e.champs ? Object.fromEntries(e.champs.map(c => [c, l[c] ?? null])) : { ...l }))
                if (e.op !== 'select' && !e.retour) return { data: null, error: null }
                if (e.unique) return res[0] ? { data: res[0], error: null }
                    : { data: null, error: e.unique === 'single' ? { code: 'PGRST116', message: 'aucune ligne' } : null }
                return { data: res, error: null }
            }
            const filtre = (f: (l: Ligne) => boolean) => { e.filtres.push(f); return q }
            const q: Record<string, unknown> = {
                select(c?: string) {
                    e.retour = true; if (c) base.colonnes[table] = c
                    // Comme PostgREST : seules les colonnes demandées reviennent (jointures et « * » : ligne entière).
                    e.champs = c && !/[*(]/.test(c) ? c.split(',').map(x => x.trim()) : null
                    return q
                },
                insert(v: unknown) { e.op = 'insert'; e.valeurs = v; return q },
                update(v: unknown) { e.op = 'update'; e.valeurs = v; return q },
                delete() { e.op = 'delete'; return q },
                eq: (c: string, v: unknown) => filtre(l => l[c] === v),
                neq: (c: string, v: unknown) => filtre(l => l[c] !== v),
                gte: (c: string, v: unknown) => filtre(l => String(l[c]) >= String(v)),
                lte: (c: string, v: unknown) => filtre(l => String(l[c]) <= String(v)),
                in: (c: string, vs: unknown[]) => filtre(l => vs.includes(l[c])),
                is: (c: string, v: unknown) => filtre(l => (l[c] ?? null) === v),
                or: (expr: string) => {
                    const conds = expr.split(',').map(s => s.split('.'))
                    return filtre(l => conds.some(([c, op, v]) => (op === 'is' ? l[c] == null : op === 'neq' ? l[c] !== v : l[c] === v)))
                },
                ilike: (c: string, motif: string) => {
                    const re = new RegExp(`^${motif.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/%/g, '.*')}$`, 'is')
                    return filtre(l => re.test(String(l[c] ?? '')))
                },
                order: () => q,
                limit(n: number) { e.limite = n; return q },
                single() { e.unique = 'single'; return q },
                maybeSingle() { e.unique = 'maybe'; return q },
                then(ok: (v: unknown) => unknown, ko: (x: unknown) => unknown) { return Promise.resolve(executer()).then(ok, ko) },
            }
            return q
        },
        async rpc() { return { data: null, error: null } },
        auth: { admin: { getUserById: async () => ({ data: { user: null } }) } },
    }
}
vi.mock('@supabase/supabase-js', () => ({ createClient: () => fauxClient() }))
vi.mock('@/lib/supabase-serveur', () => ({ supabaseServeur: fauxClient() }))

// ─── Effets de bord simulés ───────────────────────────────────

/* Jetons : « Bearer ok » = client-1, « Bearer autre » = client-2, « Bearer bavard » = client-3, tout autre = refusé. */
vi.mock('@/lib/mobile-auth', async (original) => {
    const compte = (req: Request) => {
        const a = req.headers.get('authorization') || ''
        return a === 'Bearer ok' ? { id: 'client-1', email: 'client@test.bj' } : a === 'Bearer autre' ? { id: 'client-2', email: 'autre@test.bj' }
            : a === 'Bearer bavard' ? { id: 'client-3', email: 'bavard@test.bj' } : null
    }
    return {
        ...(await original<typeof import('@/lib/mobile-auth')>()),
        getMobileUser: async (req: Request) => compte(req),
        preuveFacultative: async (req: Request) => (req.headers.get('authorization') ? (compte(req) ?? 'invalide') : null),
    }
})
vi.mock('@/lib/tax', async (original) => {
    const m = await original<typeof import('@/lib/tax')>()
    return { ...m, fromHt: (ht: number, d?: string | null) => m.fromHt(ht, d, 18), ttcFromHt: (ht: number, d?: string | null) => m.fromHt(ht, d, 18).ttc }
})
/* `pendant` : exécuté une fois, au milieu de l'appel en cours (course avec le webhook). verify convertit le montant
   juste après avoir lu la commande, puis interroge Kkiapay juste avant de la solder. */
const course = vi.hoisted(() => ({ apresLecture: null as null | (() => Promise<unknown>), avantSolde: null as null | (() => Promise<unknown>) }))
const jouer = vi.hoisted(() => async (c: Record<string, null | (() => Promise<unknown>)>, moment: string) => {
    const f = c[moment]
    c[moment] = null
    if (f) await f()
})
vi.mock('@/lib/server-rates', () => ({
    toXOFStrict: async (n: number, d?: string | null) => {
        await jouer(course, 'apresLecture')
        return String(d || 'XOF').toUpperCase() === 'XOF' ? Math.round(Number(n)) : null
    },
}))
vi.mock('@/lib/send-invoice-email', () => ({ sendInvoiceEmail: async () => undefined }))
vi.mock('@/lib/classement/track', () => ({ markClientConverted: async () => undefined }))
vi.mock('@/lib/moyen-paiement-detail', () => ({ detaillerMoyenPaiement: async () => null }))
vi.mock('@/lib/document-numbering', () => ({ nextDocumentNumber: async () => 'F-TEST-0001' }))
vi.mock('@/lib/invoice-pdf-generator', () => ({ generateInvoicePdf: () => '' }))
vi.mock('@/lib/event-ticket-email', () => ({ envoyerBilletParEmail: async () => ({ ok: true }) }))
vi.mock('@/lib/event-tickets', () => ({ createTicketForRegistration: async () => ({ ticket_code: 'T-TEST', qr_data: 'QR' }), qrDataUri: async () => '' }))
vi.mock('@/lib/auth-lookup', () => ({ idCompteParEmail: async () => null }))
vi.mock('@/lib/email', async (original) => ({
    ...(await original<typeof import('@/lib/email')>()), getEmailConfig: async () => ({ adminEmail: '' }),
    sendEmail: async (m: { to: string; subject: string; html: string }) => { courriels.push(m); return { success: true } },
}))
const courriels = vi.hoisted(() => [] as { to: string; subject: string; html: string }[])

const kk = vi.hoisted(() => ({ reponse: { status: 'SUCCESS', amount: 0 } as Record<string, unknown> }))
vi.stubGlobal('fetch', async (url: string | URL) => {
    if (!String(url).includes('kkiapay.me')) return new Response('{}', { status: 200 })
    const r = kk.reponse
    await jouer(course, 'avantSolde')
    return new Response(JSON.stringify(r), { status: 200, headers: { 'content-type': 'application/json' } })
})

import { GET as etatGet } from '@/app/api/mobile/paiements/etat/route'
import { GET as detailProposition } from '@/app/api/mobile/proposals/[id]/route'
import { POST as verifier } from '@/app/api/checkout/verify/route'
import { POST as webhookKkiapay } from '@/app/api/webhooks/kkiapay/route'
import { POST as propositionPayee } from '@/app/api/ai/proposal-paid/route'
import { POST as confirmerPortail } from '@/app/api/documents/confirm-payment/route'
import { typeEncaissement } from '@/lib/moyen-paiement-libelle'
import { classifyProposalPayment } from '@/lib/proposal-classify'
import { retirerStock } from '@/lib/stock-restore'
import { apresPaiementCommande } from '@/lib/commande-apres-paiement'

const ORDER = '66666666-6666-4666-8666-666666666666'
const AUTRE = '77777777-7777-4777-8777-777777777777'
const PROP = 'abababab-abab-4bab-8bab-abababababab'
const DOC = '99999999-9999-4999-8999-999999999999'
const REG = '88888888-8888-4888-8888-888888888888'
const INCONNU = '00000000-0000-4000-8000-000000000000'

let ip = 1
const requete = (url: string, corps?: unknown, auth: string | null = 'Bearer ok', entetes: Record<string, string> = {}) =>
    new NextRequest(`https://exemple.test${url}`, {
        method: corps === undefined ? 'GET' : 'POST',
        headers: { 'content-type': 'application/json', 'x-real-ip': `198.51.${100 + (ip >> 8)}.${ip++ & 255}`, ...(auth ? { authorization: auth } : {}), ...entetes },
        ...(corps === undefined ? {} : { body: JSON.stringify(corps) }),
    })
const lireEtat = (type: string, id: string, tx?: string, auth: string | null = 'Bearer ok') =>
    etatGet(requete(`/api/mobile/paiements/etat?type=${type}&id=${id}${tx ? `&tx=${tx}` : ''}`, undefined, auth))
const etat = async (type: string, id: string, tx?: string) => (await (await lireEtat(type, id, tx)).json())
const verify = (tx: string, order_id = ORDER, auth: string | null = 'Bearer ok') => verifier(requete('/api/checkout/verify', { order_id, transaction_id: tx }, auth))
const webhook = (stateData: unknown, tx: string) => webhookKkiapay(requete('/api/webhooks/kkiapay',
    { transactionId: tx, isPaymentSucces: true, event: 'transaction.success', stateData: JSON.stringify(stateData) }, null, { 'x-kkiapay-secret': 'secret-webhook' }))

const commande = (p: Ligne = {}) => base.tables.orders.push({
    id: ORDER, amount: 1180, currency: 'XOF', payment_method: 'kkiapay', payment_status: 'pending', transaction_id: null,
    cart_items: [], customer_email: 'client@test.bj', customer_name: 'Jane Doe', customer_phone: '', shipping_zone: null, shipping_address: null,
    shipping_fee: 0, product_id: null, quantity: 1, product_title: 'Test', ...p,
})
const proposition = (p: Ligne = {}, o: Ligne = {}) => {
    base.tables.ai_client_proposals.push({
        id: PROP, total_amount: 1000, currency: 'XOF', status: 'sent', client_id: null, client_email: 'client@test.bj',
        client_name: 'Jane Doe', destination: 'Ouidah', notes: null, ...p,
    })
    commande({ shipping_zone: 'proposal', shipping_address: PROP, ...o })
}
const facture = (p: Ligne = {}) => base.tables.documents_financiers.push({
    id: DOC, type: 'facture', numero: 'F-1', total: 100000, currency: 'XOF', status: 'envoye', client_id: 'client-1',
    client_email: 'client@test.bj', payment_transaction_id: null, source_ref: null, notes: null, items: [], ...p,
})
const inscription = (p: Ligne = {}) => {
    base.tables.events = [{ id: 'ev-1', slug: 'gala', title: 'Gala', price_standard: 1000, price_vip: null, currency: 'XOF' }]
    base.tables.event_registrations.push({
        id: REG, event_id: 'ev-1', email: 'client@test.bj', full_name: 'Jane Doe', payment_status: 'pending', ticket_type: 'standard', transaction_id: null, ...p,
    })
}
const traces = () => base.tables.webhook_failures
const payer = (montant: number) => { kk.reponse = { status: 'SUCCESS', amount: montant } }
const PAIEMENTS = '[CAT:paiements]'

beforeEach(() => {
    base.tables = {
        settings: ['private', 'public', 'secret'].map(k => ({ key: `kkiapay_${k}_key`, value: `cle-${k}` })).concat({ key: 'kkiapay_webhook_secret', value: 'secret-webhook' }),
        orders: [], documents_financiers: [], paiements_manuels: [], event_registrations: [], dossier_tracking: [], events: [],
        nationality_applications: [], myafro_recap_requests: [], webhook_failures: [], ai_client_proposals: [], ai_proposal_items: [],
        sejour_reservations: [], client_profiles: [], notifications: [], messages: [],
    }
    base.refus = {}
    base.panne = {}
    courriels.length = 0
    course.apresLecture = course.avantSolde = null
    payer(1180)
})

// ═══ Contrat de GET /api/mobile/paiements/etat ════════════════

describe('etat : accès', () => {
    it('sans jeton ou jeton refusé : 401 ; type inconnu : 400 ; identifiant mal formé : 404', async () => {
        expect((await lireEtat('commande', ORDER, undefined, null)).status).toBe(401)
        expect((await lireEtat('commande', ORDER, undefined, 'Bearer faux')).status).toBe(401)
        expect((await lireEtat('nationalite', ORDER)).status).toBe(400)
        expect((await lireEtat('commande', 'abc')).status).toBe(404)
    })

    it('cible d’un autre compte et cible inconnue : même 404, avec ou sans transaction', async () => {
        proposition({}, { payment_status: 'completed', transaction_id: 'tx-1' })
        facture({ status: 'paye', payment_transaction_id: 'tx-2' })
        inscription({ payment_status: 'completed', transaction_id: 'tx-3' })
        const inconnu = await lireEtat('commande', INCONNU)
        const corps = await inconnu.json()
        expect(inconnu.status).toBe(404)
        for (const [type, id, tx] of [['commande', ORDER, 'tx-1'], ['proposition', PROP, 'tx-1'], ['document', DOC, 'tx-2'], ['billet', REG, 'tx-3']]) {
            for (const t of [undefined, tx]) {
                const r = await lireEtat(type, id, t, 'Bearer autre')
                expect(r.status).toBe(404)
                expect(await r.json()).toEqual(corps)
            }
            expect((await lireEtat(type, INCONNU, tx)).status).toBe(404)
        }
    })

    it('lecture en panne : 503, jamais un état supposé', async () => {
        commande()
        base.panne.orders = 'base injoignable'
        expect((await lireEtat('commande', ORDER)).status).toBe(503)
    })

    it('limite de débit par compte : 429', async () => {
        const appel = () => etatGet(requete(`/api/mobile/paiements/etat?type=commande&id=${INCONNU}`, undefined, 'Bearer bavard'))
        let dernier = 0
        for (let i = 0; i < 25; i++) dernier = (await appel()).status
        expect(dernier).toBe(429)
    })
})

/* Une cible à 1 180 XOF par type, posée ouverte puis réglée par `tx`. */
const CIBLES: [string, string, (tx: string | null) => void][] = [
    ['commande', ORDER, tx => commande(tx ? { payment_status: 'completed', transaction_id: tx } : {})],
    ['proposition', PROP, tx => proposition(tx ? { status: 'paid' } : {}, tx ? { payment_status: 'completed', transaction_id: tx } : {})],
    ['document', DOC, tx => facture({ total: 1180, ...(tx ? { status: 'paye', payment_transaction_id: tx } : {}) })],
    ['billet', REG, tx => inscription(tx ? { payment_status: 'completed', transaction_id: tx } : {})],
]

vi.mock('@/lib/rate-limit', async (original) => {
    const m = await original<typeof import('@/lib/rate-limit')>()
    // Débit réel pour le compte « bavard » (testé plus haut) ; les autres enchaînent plus d'appels par minute qu'un téléphone.
    return { ...m, rateLimit: (cle: string, c: Parameters<typeof m.rateLimit>[1]) => m.rateLimit(/client-[12]$/.test(cle) ? `${cle}:${Math.random()}` : cle, c) }
})

describe.each(CIBLES)('etat : %s', (type, id, poser) => {
    it('paye : réglée par CETTE transaction ; sans transaction, réglée tout court', async () => {
        poser('tx-1')
        expect(await etat(type, id, 'tx-1')).toMatchObject({ etat: 'paye' })
        expect(await etat(type, id)).toMatchObject({ etat: 'paye' })
    })
    it('impaye : pas de transaction, rien d’encaissé', async () => {
        poser(null)
        expect(await etat(type, id)).toMatchObject({ etat: 'impaye' })
    })
    it('attente : opérateur pas fixé, Kkiapay muet, ou encaissée et pas encore soldée', async () => {
        poser(null)
        for (const r of [{ status: 'PENDING' }, { message: 'erreur' }, { status: 'SUCCESS', amount: 1180 }]) {
            kk.reponse = r
            expect(await etat(type, id, 'tx-1')).toMatchObject({ etat: 'attente' })
        }
    })
    it('refuse : FAILED chez Kkiapay, même si la cible est réglée autrement', async () => {
        poser('tx-ancienne')
        kk.reponse = { status: 'FAILED' }
        expect(await etat(type, id, 'tx-1')).toMatchObject({ etat: 'refuse' })
    })
    it('a_regulariser : encaissée, cible réglée par une autre transaction', async () => {
        poser('tx-ancienne')
        expect(await etat(type, id, 'tx-1')).toMatchObject({ etat: 'a_regulariser' })
    })
    it('a_regulariser : encaissée sous le dû, ou déjà consommée par un autre achat', async () => {
        poser(null)
        payer(500)
        expect(await etat(type, id, 'tx-1')).toMatchObject({ etat: 'a_regulariser' })
        payer(1180)
        base.tables.dossier_tracking.push({ id: 'dos-1', transaction_id: 'tx-1', client_email: 'client@test.bj' })
        expect(await etat(type, id, 'tx-1')).toMatchObject({ etat: 'a_regulariser' })
    })
    it('lecture seule : aucune écriture, quel que soit l’état', async () => {
        poser(null)
        base.ecritures = 0
        await etat(type, id); await etat(type, id, 'tx-1')
        payer(10); await etat(type, id, 'tx-1')
        expect(base.ecritures).toBe(0)
    })
})

describe('etat : cas propres à une cible', () => {
    it('commande abandonnée, argent encaissé : a_regulariser ; order_id rendu', async () => {
        commande({ payment_status: 'abandoned' })
        expect(await etat('commande', ORDER, 'tx-1')).toEqual({ etat: 'a_regulariser', order_id: ORDER })
    })

    it('commande abandonnée mais encore honorable, argent encaissé : attente (verify ou le webhook la soldera)', async () => {
        commande({ payment_status: 'abandoned', cart_items: [{ service: 'permis-conduire', quantity: 1 }] })
        expect(await etat('commande', ORDER, 'tx-1')).toEqual({ etat: 'attente', order_id: ORDER })
        expect((await verify('tx-1')).status).toBe(200)
        expect(await etat('commande', ORDER, 'tx-1')).toEqual({ etat: 'paye', order_id: ORDER })
    })

    it('acompte inscrit : sa transaction est « paye » ; le document, lui, reste « impaye » ; solde encaissé : attente', async () => {
        facture()
        base.tables.paiements_manuels.push({ id: 'pm', document_id: DOC, reference: 'tx-acompte', montant: 40000 })
        expect(await etat('document', DOC, 'tx-acompte')).toEqual({ etat: 'paye' })
        expect(await etat('document', DOC)).toEqual({ etat: 'impaye' })
        payer(60000)
        expect(await etat('document', DOC, 'tx-solde')).toEqual({ etat: 'attente' })
    })

    it('devis non signé, argent encaissé : a_regulariser', async () => {
        facture({ type: 'devis', total: 1180 })
        expect(await etat('document', DOC, 'tx-1')).toEqual({ etat: 'a_regulariser' })
    })

    it.each([['payee', 'paye'], ['attente_paiement', 'attente'], ['a_rembourser', 'a_regulariser'], ['annulee', 'a_regulariser']])('séjour réglé, réservation « %s » : %s, avec ou sans transaction', async (statut, attendu) => {
        commande({ shipping_zone: 'sejour', payment_status: 'completed', transaction_id: 'tx-1' })
        base.tables.sejour_reservations.push({ id: 'r', order_id: ORDER, statut })
        expect(await etat('commande', ORDER, 'tx-1')).toEqual({ etat: attendu, order_id: ORDER })
        expect(await etat('commande', ORDER)).toEqual({ etat: attendu, order_id: ORDER })
    })

    it.each([['facture', null], ['encaissement', PAIEMENTS]])('proposition soldée, commande supprimée (%s) : juste pour la proposition ET pour l’ancienne commande', async (_n, notes) => {
        proposition({ notes })
        await webhook({ order_id: ORDER }, 'tx-prop')
        expect(base.tables.orders).toHaveLength(0)
        expect(await etat('proposition', PROP, 'tx-prop')).toEqual({ etat: 'paye' })
        expect(await etat('proposition', PROP)).toEqual({ etat: 'paye' })
        expect(await etat('proposition', PROP, 'tx-double')).toEqual({ etat: 'a_regulariser' })
        expect(await etat('commande', ORDER, 'tx-prop')).toEqual({ etat: 'paye' })
        expect((await lireEtat('commande', ORDER)).status).toBe(404)
        expect((await lireEtat('commande', ORDER, 'tx-prop', 'Bearer autre')).status).toBe(404)
    })

    it('écriture comptable présente mais proposition pas marquée « payée » : paye', async () => {
        proposition()
        base.tables.orders = []
        base.tables.documents_financiers.push({ id: 'f', source_ref: `proposal:${PROP.slice(0, 12)}`, payment_transaction_id: 'tx-1', client_email: 'client@test.bj' })
        expect(await etat('proposition', PROP, 'tx-1')).toEqual({ etat: 'paye' })
    })
})

// ═══ B1 : webhook puis verify, commande supprimée ═════════════

describe('B1 : proposition soldée par le webhook, verify ensuite', () => {
    it.each([['factures', null], ['paiements', PAIEMENTS]])('catégorie %s : commande supprimée, verify répond succès, aucune trace', async (_c, notes) => {
        proposition({ notes })
        expect(await (await webhook({ order_id: ORDER }, 'tx-prop')).json()).toMatchObject({ ok: true })
        expect(base.tables.orders).toHaveLength(0)
        const r = await verify('tx-prop')
        expect(r.status).toBe(200)
        expect(await r.json()).toMatchObject({ success: true })
        expect(traces()).toHaveLength(0)
    })

    it('autre compte, sans jeton, ou transaction inconnue : 404 COMMANDE_INTROUVABLE', async () => {
        proposition()
        await webhook({ order_id: ORDER }, 'tx-prop')
        for (const r of [await verify('tx-prop', ORDER, 'Bearer autre'), await verify('tx-prop', ORDER, null), await verify('tx-inconnue')]) {
            expect(r.status).toBe(404)
            expect(await r.json()).toMatchObject({ success: false, code: 'COMMANDE_INTROUVABLE' })
        }
        expect((await verify('tx-prop', ORDER, 'Bearer faux')).status).toBe(401)
    })

    /* Page /p/[secret]/paiement, sans compte : elle nomme sa proposition. */
    const verifyPage = (tx: string, proposal_id: unknown) => verifier(requete('/api/checkout/verify', { order_id: ORDER, transaction_id: tx, proposal_id }, null))

    it.each([['facture', null], ['encaissement', PAIEMENTS]])('sans jeton, proposal_id de la proposition que cette transaction a réglée (%s) : succès', async (_n, notes) => {
        proposition({ notes })
        await webhook({ order_id: ORDER }, 'tx-prop')
        expect(base.tables.orders).toHaveLength(0)
        base.ecritures = 0
        const r = await verifyPage('tx-prop', PROP)
        expect(r.status).toBe(200)
        expect(await r.json()).toMatchObject({ success: true })
        expect(base.ecritures).toBe(0)
    })

    it('sans jeton, autre proposal_id, autre transaction ou identifiant détourné : 404 COMMANDE_INTROUVABLE', async () => {
        proposition()
        await webhook({ order_id: ORDER }, 'tx-prop')
        base.tables.ai_client_proposals.push({ id: AUTRE, status: 'sent', client_id: null, client_email: null })
        for (const r of [
            await verifyPage('tx-prop', AUTRE), await verifyPage('tx-inconnue', PROP), await verifyPage('tx-prop', PROP.slice(0, 12)),
            await verifyPage('tx-prop', true), await verifyPage('tx-prop', [PROP]), await verifyPage('tx-prop', ''),
        ]) {
            expect(r.status).toBe(404)
            expect(await r.json()).toMatchObject({ success: false, code: 'COMMANDE_INTROUVABLE' })
        }
    })

    it('jeton d’un autre compte : proposal_id n’ouvre rien', async () => {
        proposition()
        await webhook({ order_id: ORDER }, 'tx-prop')
        expect((await verifier(requete('/api/checkout/verify', { order_id: ORDER, transaction_id: 'tx-prop', proposal_id: PROP }, 'Bearer autre'))).status).toBe(404)
    })

    it('commande illisible (base en panne) : 503, pas un 404 définitif', async () => {
        proposition()
        base.panne.orders = 'base injoignable'
        expect((await verify('tx-prop')).status).toBe(503)
    })

    it.each(['apresLecture', 'avantSolde'] as const)('commande supprimée PENDANT verify (%s) : succès, une seule facture, aucune fausse trace', async (moment) => {
        proposition()
        course[moment] = () => webhook({ order_id: ORDER }, 'tx-prop')
        const r = await verify('tx-prop')
        expect(base.tables.orders).toHaveLength(0)
        expect(await r.json()).toMatchObject({ success: true })
        expect(base.tables.documents_financiers).toHaveLength(1)
        expect(traces()).toHaveLength(0)
    })

    it('course inverse (verify solde pendant le webhook) : le webhook ne laisse aucune fausse trace', async () => {
        proposition()
        course.avantSolde = () => verify('tx-prop')
        expect(await (await webhook({ order_id: ORDER }, 'tx-prop')).json()).toMatchObject({ ok: true })
        expect(await (await webhook({ order_id: ORDER }, 'tx-prop')).json()).toMatchObject({ ok: true }) // relivraison
        expect(traces()).toHaveLength(0)
    })
})

// ═══ Important 3 : la transaction reste sur l'écriture ════════

describe('Important 3 : transaction toujours écrite sur l’écriture comptable', () => {
    it('catégorie « paiements » : référence = transaction, qui ne solde plus une commande boutique', async () => {
        proposition({ notes: PAIEMENTS })
        await verify('tx-prop')
        expect(base.tables.paiements_manuels).toHaveLength(1)
        expect(base.tables.paiements_manuels[0]).toMatchObject({ reference: 'tx-prop', montant: 1180 })
        commande({ id: AUTRE })
        const r = await verify('tx-prop', AUTRE)
        expect(r.status).toBe(400)
        expect(await r.json()).toMatchObject({ code: 'TRANSACTION_DEJA_UTILISEE' })
    })

    it('proposal-paid classe avant le webhook : la facture porte la transaction et le moyen', async () => {
        proposition({}, { payment_status: 'completed', transaction_id: 'tx-prop' })
        expect((await propositionPayee(requete('/api/ai/proposal-paid', { proposal_id: PROP }))).status).toBe(200)
        expect(base.tables.documents_financiers[0]).toMatchObject({ payment_transaction_id: 'tx-prop', payment_provider: 'kkiapay' })
        expect(base.tables.orders).toHaveLength(0)
    })

    it('écriture ancienne sans transaction : elle la reçoit, puis la commande est retirée', async () => {
        proposition({ notes: PAIEMENTS }, { payment_status: 'completed', transaction_id: 'tx-prop' })
        base.tables.paiements_manuels.push({ id: 'pm', reference: 'Lien de paiement', notes: `[EXTERNE] Ouidah : Jane [PROP:${PROP.slice(0, 12)}]` })
        await classifyProposalPayment(fauxClient() as never, PROP, { ...base.tables.orders[0] } as never)
        expect(base.tables.paiements_manuels).toMatchObject([{ reference: 'tx-prop' }])
        expect(base.tables.orders).toHaveLength(0)
    })

    it('second débit de la même proposition : commande conservée, trace ; la transaction reste connue', async () => {
        proposition()
        await verify('tx-prop')
        commande({ id: AUTRE, shipping_zone: 'proposal', shipping_address: PROP })
        await verify('tx-double', AUTRE)
        expect(base.tables.orders).toMatchObject([{ id: AUTRE, transaction_id: 'tx-double' }])
        expect(base.tables.documents_financiers).toMatchObject([{ payment_transaction_id: 'tx-prop' }])
        expect(traces()).toMatchObject([{ event_type: 'proposition_double_paiement', reference: 'tx-double' }])
        expect(await etat('proposition', PROP, 'tx-double')).toMatchObject({ etat: 'a_regulariser' })
    })

    it.each([['documents_financiers', null], ['paiements_manuels', PAIEMENTS]])('écriture refusée par la base (%s) : la commande soldée est conservée, trace', async (table, notes) => {
        proposition({ notes })
        base.refus[table] = 'violates check constraint'
        await verify('tx-prop')
        expect(base.tables.orders).toMatchObject([{ payment_status: 'completed', transaction_id: 'tx-prop' }])
        expect(traces()).toMatchObject([{ event_type: 'proposition_non_comptabilisee', reference: 'tx-prop' }])
    })
})

// ═══ B3 : solde après acompte ═════════════════════════════════

describe('B3 : le webhook compare au reste dû', () => {
    const doc = () => base.tables.documents_financiers[0]
    const portail = (tx: string, expected_xof: number) => confirmerPortail(requete('/api/documents/confirm-payment', { doc_id: DOC, provider: 'kkiapay', transaction_id: tx, expected_xof }, null))

    it('acompte de 40 000 par le portail, solde de 60 000 par le webhook seul : facture payée, aucune trace', async () => {
        facture()
        payer(40000)
        expect(await (await portail('tx-acompte', 40000)).json()).toMatchObject({ success: true, partial: true, solde_xof: 60000 })
        payer(60000)
        expect(await (await webhook({ doc_id: DOC, type: 'facture' }, 'tx-solde')).json()).toMatchObject({ ok: true })
        expect(doc()).toMatchObject({ status: 'paye', payment_transaction_id: 'tx-solde' })
        expect(base.tables.paiements_manuels.map(p => p.montant)).toEqual([40000, 60000])
        expect(traces()).toHaveLength(0)
    })

    it('webhook d’un acompte déjà confirmé par le portail : succès, ni doublon ni fausse trace', async () => {
        facture()
        payer(40000)
        await portail('tx-acompte', 40000)
        expect(await (await webhook({ doc_id: DOC, type: 'facture' }, 'tx-acompte')).json()).toMatchObject({ ok: true })
        expect(base.tables.paiements_manuels).toHaveLength(1)
        expect(traces()).toHaveLength(0)
    })

    it('acompte annoncé par le portail, webhook AVANT la page (ou page fermée) : inscrit ; la page l’affiche comme acompte', async () => {
        facture()
        payer(40000)
        expect(await (await webhook({ doc_id: DOC, type: 'facture', expected_xof: 40000 }, 'tx-acompte')).json()).toMatchObject({ ok: true })
        expect(base.tables.paiements_manuels).toMatchObject([{ montant: 40000, reference: 'tx-acompte' }])
        expect(doc().status).toBe('envoye')
        expect(await (await portail('tx-acompte', 40000)).json()).toMatchObject({ success: true, partial: true, encaisse_xof: 40000, solde_xof: 60000 })
        expect(traces()).toHaveLength(0)
    })

    it('encaissé sous le reste dû : MONTANT_INCORRECT, rien d’inscrit, trace', async () => {
        facture()
        payer(30000)
        const r = await webhook({ doc_id: DOC, type: 'facture' }, 'tx-court')
        expect(r.status).toBe(200)
        expect(await r.json()).toMatchObject({ ok: false, code: 'MONTANT_INCORRECT' })
        expect(base.tables.paiements_manuels).toHaveLength(0)
        expect(doc().status).toBe('envoye')
        expect(traces()).toMatchObject([{ event_type: 'document_montant_insuffisant', reference: 'tx-court', payload: { encaisse_xof: 30000, attendu_xof: 100000 } }])
    })

    it('acompte refusé par la base (contrainte de type) : trace, jamais perdu en silence', async () => {
        facture()
        base.refus.paiements_manuels = 'violates check constraint'
        payer(40000)
        await portail('tx-acompte', 40000)
        expect(base.tables.paiements_manuels).toHaveLength(0)
        expect(traces()).toMatchObject([{ event_type: 'encaissement_non_inscrit', reference: 'tx-acompte' }])
    })

    it('type d’encaissement toujours admis par la base (paiements_manuels_type_check), jamais « kkiapay »', async () => {
        facture()
        payer(40000)
        await portail('tx-acompte', 40000)
        expect(['virement', 'especes', 'cheque', 'mobile_money', 'carte', 'autre']).toContain(base.tables.paiements_manuels[0].type)
        expect(['Carte bancaire Visa · Kkiapay', 'MTN Mobile Money · Kkiapay', 'Moov Money · Kkiapay', 'Kkiapay', ''].map(typeEncaissement))
            .toEqual(['carte', 'mobile_money', 'mobile_money', 'autre', 'autre'])
    })

    it('encaissement à régulariser : l’équipe est prévenue dans la messagerie de l’admin', async () => {
        facture()
        payer(30000)
        await webhook({ doc_id: DOC, type: 'facture' }, 'tx-court')
        const recus = (base.tables.messages ?? []).filter(m => String(m.sujet).startsWith('Paiement à régulariser'))
        expect(recus).toMatchObject([{ type: 'paiement', lu: false, sujet: 'Paiement à régulariser : tx-court' }])
        expect(String(recus[0].message)).toContain('30000')
    })

    it('encaissements illisibles : 503 (relivraison), jamais comparé au total', async () => {
        facture()
        base.panne.paiements_manuels = 'base injoignable'
        expect((await webhook({ doc_id: DOC, type: 'facture' }, 'tx-1')).status).toBe(503)
        expect(doc().status).toBe('envoye')
    })
})

// ═══ Important 5 : encaissements du webhook commande tracés ═══

describe('Important 5 : webhook commande, encaissement non rattaché = trace', () => {
    it('commande déjà soldée par une autre transaction : trace, commande intacte', async () => {
        commande({ payment_status: 'completed', transaction_id: 'tx-ancienne' })
        expect(await (await webhook({ order_id: ORDER }, 'tx-second')).json()).toMatchObject({ ok: false })
        expect(base.tables.orders[0].transaction_id).toBe('tx-ancienne')
        expect(traces()).toMatchObject([{ event_type: 'commande_deja_soldee', reference: 'tx-second' }])
    })

    it('relivraison de la bonne transaction, ou seconde transaction non encaissée : aucune trace', async () => {
        commande({ payment_status: 'completed', transaction_id: 'tx-1' })
        expect(await (await webhook({ order_id: ORDER }, 'tx-1')).json()).toMatchObject({ ok: true })
        kk.reponse = { status: 'FAILED' }
        await webhook({ order_id: ORDER }, 'tx-second')
        expect(traces()).toHaveLength(0)
    })

    it('Kkiapay muet sur la seconde transaction : 503, relivraison attendue', async () => {
        commande({ payment_status: 'completed', transaction_id: 'tx-1' })
        kk.reponse = { message: 'erreur' }
        expect((await webhook({ order_id: ORDER }, 'tx-second')).status).toBe(503)
    })

    it('second débit d’une proposition dont la commande a été supprimée : trace', async () => {
        proposition()
        await webhook({ order_id: ORDER }, 'tx-prop')
        expect(await (await webhook({ order_id: ORDER }, 'tx-second')).json()).toMatchObject({ ok: false })
        expect(traces()).toMatchObject([{ event_type: 'commande_introuvable', reference: 'tx-second' }])
    })

    it('montant insuffisant : commande en échec ET trace ; verify trace aussi', async () => {
        commande()
        payer(500)
        await webhook({ order_id: ORDER }, 'tx-court')
        expect(base.tables.orders[0].payment_status).toBe('failed')
        expect(traces()).toMatchObject([{ event_type: 'commande_montant_insuffisant', reference: 'tx-court', payload: { encaisse_xof: 500, attendu_xof: 1180 } }])
        expect((await verify('tx-court')).status).toBe(400)
        expect(traces()).toHaveLength(2)
    })
})

// ═══ I3, I10, I7 : commandes du site, facture, stock, rendez-vous ═══

it('stock : trois ventes à la même seconde retirent bien trois articles', async () => {
    base.tables.products = [{ id: 'p-1', title: 'Pagne', stock: 10 }]
    base.tables.inventory_items = [{ id: 'p-1', track_inventory: true, current_stock: 10 }]
    await Promise.all(['a', 'b', 'c'].map(id => retirerStock(fauxClient() as never, { id, cart_items: [{ product_id: 'p-1', quantity: 1, price: 1000 }] })))
    expect(base.tables.products[0].stock).toBe(7)
    expect(base.tables.inventory_items[0].current_stock).toBe(7)
})

/* Les deux chemins qui soldent une commande : la page (verify) ou le webhook, page fermée. */
const CHEMINS: [string, (tx: string) => Promise<Response>][] = [
    ['page', tx => verify(tx, ORDER, null)],
    ['webhook', tx => webhook({ order_id: ORDER }, tx)],
]
const PAGNE = '11111111-1111-4111-8111-111111111111'
const BOL = '22222222-2222-4222-8222-222222222222'
const LIGNES_SITE = [ // components/boutique/CartCheckoutModal.tsx, createOrder
    { product_id: PAGNE, product_title: 'Pagne', quantity: 2, unit_price: 1000 },
    { product_id: BOL, product_title: 'Bol', quantity: 1, unit_price: 2500 },
]

describe.each(CHEMINS)('I3, I10 : vrai panier du site soldé par : %s', (_c, solder) => {
    const stock = () => Object.fromEntries(base.tables.products.map(p => [p.title, p.stock]))
    const panier = (amount: number, p: Ligne = {}) => {
        base.tables.products = [{ id: PAGNE, title: 'Pagne', stock: 10 }, { id: BOL, title: 'Bol', stock: 10 }]
        base.tables.inventory_items = [{ id: BOL, track_inventory: true, current_stock: 8 }]
        commande({
            product_id: PAGNE, product_title: 'Pagne x2, Bol x1', quantity: 3, cart_items: LIGNES_SITE,
            amount, shipping_zone: 'benin', shipping_fee: 500, coupon_id: null, ...p,
        })
        payer(amount)
    }

    it('facture : articles nommés, à leur prix ; la TVA n’est que la TVA', async () => {
        panier(5810) // 4 500 HT + 810 de TVA (taux de test) + 500 de port
        expect((await solder('tx-panier')).status).toBe(200)
        expect(base.tables.documents_financiers).toHaveLength(1)
        expect(base.tables.documents_financiers[0]).toMatchObject({
            sous_total: 5000, total_tva: 810, remise: 0, total: 5810,
            items: [
                { description: 'Pagne', quantity: 2, unit_price: 1000 }, { description: 'Bol', quantity: 1, unit_price: 2500 },
                { description: 'Frais de livraison (benin)', quantity: 1, unit_price: 500 },
            ],
        })
    })

    it('code promo : la remise est inscrite, sous-total − remise + TVA = total payé', async () => {
        panier(4550, { coupon_id: 'cp-1' }) // 4 500 − 450 + 500 de port
        await solder('tx-promo')
        expect(base.tables.documents_financiers[0]).toMatchObject({ sous_total: 5000, remise: 450, total_tva: 0, total: 4550 })
    })

    it('stock : chaque article baisse de SA quantité, article suivi compris', async () => {
        panier(5000)
        await solder('tx-stock')
        expect(stock()).toEqual({ Pagne: 8, Bol: 9 })
        expect(base.tables.inventory_items[0].current_stock).toBe(7)
        expect(base.tables.inventory_movements).toMatchObject([{ item_id: BOL, movement_type: 'out_sale', quantity_changed: -1, stock_after: 7, reference_id: ORDER }])
    })

    it('achat direct d’un article (sans panier) : le port n’est pas compté deux fois', async () => {
        panier(2500, { cart_items: [], product_title: 'Pagne', quantity: 2 })
        await solder('tx-direct')
        expect(base.tables.documents_financiers[0]).toMatchObject({
            sous_total: 2500, total_tva: 0, total: 2500, items: [{ description: 'Pagne', quantity: 2, unit_price: 1000 }, { unit_price: 500 }],
        })
        expect(stock()).toEqual({ Pagne: 8, Bol: 10 })
    })

    it('stock illisible : trace, et l’expédition de la commande de l’application part quand même', async () => {
        panier(5000, { source: 'mobile', cart_items: LIGNES_SITE.map(l => ({ ...l, title: l.product_title })) })
        base.panne.products = 'panne'
        await solder('tx-panne')
        delete base.panne.products
        expect(traces().filter(t => t.event_type === 'stock_non_retire')).toHaveLength(1)
        expect(base.tables.orders[0].shipping_status).toBe('preparing')
    })

    it('commande de l’application : stock retiré une seule fois', async () => {
        panier(5000, {
            source: 'mobile', product_id: null, product_title: '2 articles',
            cart_items: LIGNES_SITE.map(l => ({ product_id: l.product_id, title: l.product_title, quantity: l.quantity, unit_price: l.unit_price, price: l.unit_price, currency: 'XOF' })),
        })
        await solder('tx-app')
        expect(stock()).toEqual({ Pagne: 8, Bol: 9 })
    })

    it('I7 : consultation Fa, le créneau payé entre au calendrier, une seule fois', async () => {
        commande({
            amount: 5000, product_title: 'Consultation Fa',
            cart_items: [{ title: 'Consultation Fa', quantity: 1, price: 5000, service: 'consultation-fa-racines', mode: 'visio', rdv_date: '2027-01-12', rdv_heure: '10:00', priest_name: 'Baba' }],
        })
        payer(5000)
        await solder('tx-fa')
        await webhook({ order_id: ORDER }, 'tx-fa')
        expect(base.tables.rdv_requests).toMatchObject([{ date: '2027-01-12', heure: '10:00', type: 'consultation-fa', statut: 'confirme', client_email: 'client@test.bj' }])
        expect(base.tables.dossier_tracking).toHaveLength(1)
    })
})

// ═══ I4 : proposition réglée « à la carte » ═══════════════════

/* Le client garde l'hôtel (400) et la visite (100), décoche le vol (500) : /api/checkout range le choix dans cart_items. */
describe.each<[string, (tx: string) => Promise<Response>]>([
    ...CHEMINS,
    ['proposal-paid', async tx => {
        Object.assign(base.tables.orders[0], { payment_status: 'completed', transaction_id: tx })
        return propositionPayee(requete('/api/ai/proposal-paid', { proposal_id: PROP }, null))
    }],
])('I4 : proposition à la carte soldée par : %s', (_c, solder) => {
    const aLaCarte = () => {
        const p = { proposal_id: PROP, type: 'hotel', original_price: 50, location: 'Ouidah' }
        base.tables.ai_proposal_items = [
            { ...p, id: 'i-vol', title: 'Vol', selling_price: 500, order_index: 0 },
            { ...p, id: 'i-hotel', title: 'Hôtel', selling_price: 400, order_index: 1 },
            { ...p, id: 'i-visite', title: 'Visite', selling_price: 100, order_index: 2 },
        ]
        proposition({}, {
            amount: 590, // 500 HT + 18 % (taux de test)
            cart_items: [{ proposal_item_id: 'i-hotel', title: 'Hôtel', price: 400 }, { proposal_item_id: 'i-visite', title: 'Visite', price: 100 }],
        })
        payer(590)
    }

    it('facture : les seules prestations choisies, total = montant payé', async () => {
        aLaCarte()
        expect((await solder('tx-carte')).status).toBe(200)
        expect(base.tables.documents_financiers).toMatchObject([{
            sous_total: 500, total_tva: 90, total: 590, payment_transaction_id: 'tx-carte',
            items: [{ description: 'Hôtel : Ouidah', unit_price: 400, unit_cost: 50 }, { description: 'Visite : Ouidah', unit_price: 100 }],
        }])
        expect(base.tables.orders).toHaveLength(0)
    })

    it('confirmation de voyage envoyée au client, une fois, au montant payé', async () => {
        aLaCarte()
        await solder('tx-carte')
        const confirmations = courriels.filter(m => m.subject.startsWith('Confirmation de réservation'))
        expect(confirmations).toMatchObject([{ to: 'client@test.bj', subject: 'Confirmation de réservation : Voyage Ouidah' }])
        expect(confirmations[0].html).toContain('590 FCFA')
    })
})

it('I4 : proposition réglée en entier, toutes les prestations facturées', async () => {
    base.tables.ai_proposal_items = [
        { id: 'a', proposal_id: PROP, type: 'hotel', title: 'Hôtel', selling_price: 600, order_index: 0 },
        { id: 'b', proposal_id: PROP, type: 'vol', title: 'Vol', selling_price: 400, order_index: 1 },
    ]
    proposition()
    await verify('tx-entier')
    expect(base.tables.documents_financiers).toMatchObject([{ sous_total: 1000, total: 1180, items: [{ description: 'Hôtel' }, { description: 'Vol' }] }])
})

// ═══ I6 : suites du paiement jamais perdues en silence ════════

describe('I6 : suites d’une commande soldée impossibles = trace', () => {
    it('commande illisible', async () => {
        base.panne.orders = 'base injoignable'
        await apresPaiementCommande(fauxClient() as never, ORDER)
        expect(traces()).toMatchObject([{ event_type: 'suites_paiement_interrompues', reference: ORDER }])
    })

    it('exception en cours de route', async () => {
        // Le stock a sa propre trace (« stock_non_retire ») : la coupure est placée sur le rendez-vous.
        commande({ payment_status: 'completed', transaction_id: 'tx-1', cart_items: [{ title: 'Consultation Fa', quantity: 1, price: 5000, service: 'consultation-fa-racines', rdv_date: '2027-01-12', rdv_heure: '10:00' }] })
        const vrai = fauxClient()
        await apresPaiementCommande({ ...vrai, from: (t: string) => { if (t === 'rdv_requests') throw new Error('coupure'); return vrai.from(t) } } as never, ORDER)
        expect(traces()).toMatchObject([{ event_type: 'suites_paiement_interrompues', reference: ORDER }])
        expect(String(traces()[0].error_message)).toContain('coupure')
    })
})

// ═══ Mineur : données internes d'une proposition ══════════════

describe('GET /api/mobile/proposals/[id] : rien d’interne', () => {
    it('ni coût d’achat, ni budget, ni notes ; ce que l’app affiche reste servi', async () => {
        proposition({ client_id: 'client-1' })
        expect((await detailProposition(requete(`/api/mobile/proposals/${PROP}`), { params: Promise.resolve({ id: PROP }) })).status).toBe(200)
        // PostgREST ne rend que les colonnes demandées : la sélection EST ce que le téléphone reçoit.
        const demandees = `${base.colonnes.ai_client_proposals},${base.colonnes.ai_proposal_items}`.split(',').map(c => c.trim())
        expect(demandees).toEqual(expect.arrayContaining(['secret_key', 'start_date', 'nb_voyageurs', 'selling_price', 'metadata']))
        for (const interdit of ['original_price', 'budget', 'notes']) expect(demandees).not.toContain(interdit)
    })
})
