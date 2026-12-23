// ══════════════════════════════════════════════════════════════
//  TESTS — APPLICATION MOBILE : écarts de confiance côté paiement.
//
//    · /api/mobile/dossiers : un service payant ne s'ouvre plus sans
//      transaction vérifiée (402 PAIEMENT_REQUIS) ; nationalité, passeport
//      et récap MyAfroOrigins restent gratuits. Exception : un rendez-vous en
//      cours du client pour ce service ouvre un dossier marqué sans paiement.
//    · /api/mobile/orders : frais de port par zone (barème du web), montant
//      TTC exigé (le repli « au HT » est retiré), devis avant paiement.
//
//  Aucune base, aucun réseau réels : Supabase est remplacé par une base en
//  mémoire, Kkiapay par un montant simulé, `fetch` est interdit. La TVA est
//  forcée à 18 % (paramètre `taux` de lib/tax prévu pour les tests) pour que
//  HT et TTC diffèrent. Prix et montants : valeurs de test, pas des tarifs.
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
const base = vi.hoisted(() => ({
    tables: {} as Record<string, Ligne[]>,
    rpc: [] as { nom: string; args: unknown }[],
}))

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
                        const l = { id: crypto.randomUUID(), ...v }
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
                ilike(c: string, motif: string) {
                    const re = new RegExp(`^${motif.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/%/g, '.*')}$`, 'i')
                    e.filtres.push(l => re.test(String(l[c] ?? ''))); return q
                },
                is(c: string, v: unknown) { e.filtres.push(l => (l[c] ?? null) === v); return q },
                not() { return q },
                order() { return q },
                limit(n: number) { e.limite = n; return q },
                single() { e.unique = 'single'; return q },
                maybeSingle() { e.unique = 'maybe'; return q },
                then(ok: (v: unknown) => unknown, ko: (x: unknown) => unknown) { return Promise.resolve(executer()).then(ok, ko) },
            }
            return q
        },
        async rpc(nom: string, args: unknown) { base.rpc.push({ nom, args }); return { data: null, error: null } },
        auth: { admin: { getUserById: async () => ({ data: { user: null } }) } },
    }
}

vi.mock('@supabase/supabase-js', () => ({ createClient: () => fauxClient() }))
vi.mock('@/lib/supabase-serveur', () => ({ supabaseServeur: fauxClient() }))

// ─── Effets de bord simulés ───────────────────────────────────

const kkiapay = vi.hoisted(() => ({ ok: true, montant: 0 }))
vi.mock('@/lib/mobile-paiement', async (original) => ({
    ...(await original<typeof import('@/lib/mobile-paiement')>()),
    verifierKkiapay: async () => ({ ok: kkiapay.ok, status: kkiapay.ok ? 'SUCCESS' : 'FAILED', montant: kkiapay.montant }),
}))
// Jeton présent : client-1, e-mail de son compte d'authentification.
vi.mock('@/lib/mobile-auth', async (original) => ({
    ...(await original<typeof import('@/lib/mobile-auth')>()),
    getMobileUser: async (req: Request) => (req.headers.get('authorization') ? { id: 'client-1', email: 'client@test.bj' } : null),
    getMobileUserId: async (req: Request) => (req.headers.get('authorization') ? 'client-1' : null),
}))
vi.mock('@/lib/tax', async (original) => {
    const m = await original<typeof import('@/lib/tax')>()
    return {
        ...m,
        TVA_LABEL: 'TVA 18 %',
        fromHt: (ht: number, devise?: string | null) => m.fromHt(ht, devise, 18),
        ttcFromHt: (ht: number, devise?: string | null) => m.fromHt(ht, devise, 18).ttc,
    }
})
vi.mock('@/lib/waf', () => ({ scanRequestBody: async (req: Request) => ({ body: await req.json(), rejection: null }) }))
vi.mock('@/lib/server-rates', () => ({ toXOFStrict: async (n: number) => Math.round(Number(n)) }))
vi.mock('@/lib/service-invoice', () => ({ facturerPaiementService: async () => ({ ok: true, id: 'facture-1', numero: 'F-TEST-1' }) }))
vi.mock('@/lib/send-invoice-email', () => ({ sendInvoiceEmail: async () => undefined }))

vi.stubGlobal('fetch', async () => { throw new Error('réseau interdit dans ce test') })

import { POST as postDossier } from '@/app/api/mobile/dossiers/route'
import { POST as postCommande } from '@/app/api/mobile/orders/route'

const PRODUIT = '11111111-1111-4111-8111-111111111111'
const COUPON = '22222222-2222-4222-8222-222222222222'

function requete(chemin: string, corps: unknown) {
    return new NextRequest(`http://localhost${chemin}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: 'Bearer jeton-test' },
        body: JSON.stringify(corps),
    })
}

beforeEach(() => {
    base.rpc = []
    base.tables = {
        client_profiles: [{ id: 'client-1', email: 'client@test.bj', nom: 'Test', prenom: 'Client', phone: '+22900000000' }],
        products: [{ id: PRODUIT, title: 'Livre test', price: 10000, sale_price: null, currency: 'XOF', stock: 5, is_active: true }],
        coupons: [{
            id: COUPON, code: 'TEST10', is_active: true, expires_at: null, max_uses: 10, current_uses: 0,
            min_order_amount: 0, discount_type: 'percentage', discount_value: 10,
        }],
        page_sections: [{ page: 'logement', section_key: 'form_settings', content: { dossier_amount: 10000, dossier_currency: 'XOF' } }],
    }
    kkiapay.ok = true
    kkiapay.montant = 0
})

// ─── Dossiers ─────────────────────────────────────────────────

describe('POST /api/mobile/dossiers sans paiement', () => {
    it.each(['Création d\'Entreprise', 'Logement', 'Recherche Ancestrale', 'Langues & Racines'])(
        'service payant « %s » sans transaction : 402 PAIEMENT_REQUIS, aucun dossier',
        async (service) => {
            const res = await postDossier(requete('/api/mobile/dossiers', { service_type: service }))
            expect(res.status).toBe(402)
            expect((await res.json()).code).toBe('PAIEMENT_REQUIS')
            expect(base.tables.dossier_tracking ?? []).toHaveLength(0)
        },
    )

    it.each(['Nationalité béninoise', 'nationalite', 'Passeport béninois', 'Récap de dossier MyAfroOrigins'])(
        'service gratuit « %s » sans transaction : dossier ouvert',
        async (service) => {
            const res = await postDossier(requete('/api/mobile/dossiers', { service_type: service }))
            expect(res.status).toBe(201)
            expect(base.tables.dossier_tracking).toHaveLength(1)
            expect(base.tables.dossier_tracking[0]).toMatchObject({ service_type: service, transaction_id: null })
        },
    )

    it('un service_id gratuit ne rend pas gratuit un service_type payant', async () => {
        const res = await postDossier(requete('/api/mobile/dossiers', { service_type: 'Investissement', service_id: 'passeport' }))
        expect(res.status).toBe(402)
    })

    it('Logement payé au tarif serveur (TTC) : dossier ouvert', async () => {
        kkiapay.montant = 11800 // 10 000 HT + 18 %
        const res = await postDossier(requete('/api/mobile/dossiers', { service_type: 'Logement', payment_tx_id: 'tx-logement-ok' }))
        expect(res.status).toBe(201)
        expect(base.tables.dossier_tracking[0]).toMatchObject({ service_type: 'Logement', transaction_id: 'tx-logement-ok' })
    })

    it('Logement payé sous le tarif serveur : 402, aucun dossier', async () => {
        kkiapay.montant = 100
        const res = await postDossier(requete('/api/mobile/dossiers', { service_type: 'Logement', payment_tx_id: 'tx-logement-ko' }))
        expect(res.status).toBe(402)
        expect(base.tables.dossier_tracking ?? []).toHaveLength(0)
    })
})

describe('POST /api/mobile/dossiers avec un rendez-vous', () => {
    const rdv = (p: Ligne = {}) => { (base.tables.rdv_requests ??= []).push({ id: crypto.randomUUID(), client_id: 'client-1', motif: 'Investissement', statut: 'en_attente', ...p }) }
    const ouvrir = (service_type: string, extra: Ligne = {}) => postDossier(requete('/api/mobile/dossiers', { service_type, ...extra }))
    const dossiers = () => base.tables.dossier_tracking ?? []

    it.each(['en_attente', 'confirme'])('rendez-vous « %s » : dossier ouvert, marqué sans paiement', async (statut) => {
        rdv({ statut })
        const res = await ouvrir('Investissement', { notes: 'Motif : Investissement.' })
        expect(res.status).toBe(201)
        expect(dossiers()).toHaveLength(1)
        expect(dossiers()[0]).toMatchObject({
            client_id: 'client-1', service_type: 'Investissement', statut: 'reception', transaction_id: null, payment_method: null,
            notes: 'Ouvert sur rendez-vous, avant tout paiement.\nMotif : Investissement.',
            notes_internes: 'Ouvert sur rendez-vous, avant tout paiement.',
        })
    })

    it('second rendez-vous pour le même service : toujours un seul dossier', async () => {
        rdv()
        await ouvrir('Investissement')
        rdv()
        const res = await ouvrir('Investissement')
        expect(res.status).toBe(200)
        expect(dossiers()).toHaveLength(1)
    })

    it.each([
        ['d’un autre client', { client_id: 'client-2' }],
        ['pour un autre service', { motif: 'Consultation' }],
        ['annulé', { statut: 'annule' }],
        ['terminé', { statut: 'termine' }],
    ])('rendez-vous %s : 402, aucun dossier', async (_cas, p) => {
        rdv(p)
        const res = await ouvrir('Investissement')
        expect(res.status).toBe(402)
        expect(dossiers()).toHaveLength(0)
    })

    it('payé ensuite : le même dossier porte la transaction, aucun second', async () => {
        rdv({ motif: 'Logement' })
        await ouvrir('Logement')
        kkiapay.montant = 11800
        const res = await ouvrir('Logement', { payment_tx_id: 'tx-apres-rdv', notes: 'Bien visé : Villa.' })
        expect(res.status).toBe(200)
        expect(dossiers()).toHaveLength(1)
        expect(dossiers()[0]).toMatchObject({
            transaction_id: 'tx-apres-rdv', payment_method: 'kkiapay',
            notes: 'Ouvert sur rendez-vous, avant tout paiement.\nPaiement reçu.\nBien visé : Villa.',
        })
        expect(String(dossiers()[0].notes_internes)).toContain('tx-apres-rdv')
    })

    it('un rendez-vous ne remplace pas un paiement insuffisant : 402, dossier toujours sans paiement', async () => {
        rdv({ motif: 'Logement' })
        await ouvrir('Logement')
        kkiapay.montant = 100
        const res = await ouvrir('Logement', { payment_tx_id: 'tx-trop-bas' })
        expect(res.status).toBe(402)
        expect(dossiers()[0].transaction_id).toBeNull()
    })

    it('un second paiement ne remplace pas le premier', async () => {
        kkiapay.montant = 11800
        await ouvrir('Logement', { payment_tx_id: 'tx-premier' })
        await ouvrir('Logement', { payment_tx_id: 'tx-second' })
        expect(dossiers()[0].transaction_id).toBe('tx-premier')
    })
})

// ─── Commandes boutique ───────────────────────────────────────

const panier = [{ product_id: PRODUIT, quantity: 1 }]
const commande = (tx: string, shipping: Record<string, unknown>, extra: Record<string, unknown> = {}) => ({
    customer_name: 'Client Test', customer_phone: '+22900000000',
    cart_items: panier, transaction_id: tx,
    shipping: { address: '1 rue du test', city: 'Ville', ...shipping },
    ...extra,
})

describe('POST /api/mobile/orders : livraison et TVA', () => {
    it('devis hors Bénin : frais de port de la zone inclus dans le total', async () => {
        const res = await postCommande(requete('/api/mobile/orders', { devis: true, cart_items: panier, shipping: { zone: 'europe', country: 'France' } }))
        expect(res.status).toBe(200)
        const d = await res.json()
        expect(d).toMatchObject({ sous_total_ht: 10000, tva: 1800, frais_livraison: 15000, total: 26800, zone: 'europe' })
        expect(base.tables.orders ?? []).toHaveLength(0)
    })

    it('commande hors Bénin payée sans le port : 402, aucune commande', async () => {
        kkiapay.montant = 11800
        const res = await postCommande(requete('/api/mobile/orders', commande('tx-europe-sans-port', { zone: 'europe', country: 'France' })))
        expect(res.status).toBe(402)
        expect((await res.json()).code).toBe('MONTANT_INSUFFISANT')
        expect(base.tables.orders ?? []).toHaveLength(0)
    })

    it('commande hors Bénin payée port compris : enregistrée avec zone et frais', async () => {
        kkiapay.montant = 26800
        const res = await postCommande(requete('/api/mobile/orders', commande('tx-europe-ok', { zone: 'europe', country: 'France' })))
        expect(res.status).toBe(200)
        expect(base.tables.orders[0]).toMatchObject({ amount: 26800, shipping_zone: 'europe', shipping_fee: 15000, shipping_country: 'France' })
    })

    it('montant HT seul (sans la TVA) : refusé', async () => {
        kkiapay.montant = 10000
        const res = await postCommande(requete('/api/mobile/orders', commande('tx-ht', { zone: 'benin', country: 'Bénin' })))
        expect(res.status).toBe(402)
        expect(base.tables.orders ?? []).toHaveLength(0)
    })

    it('montant TTC exact : commande enregistrée au TTC', async () => {
        kkiapay.montant = 11800
        const res = await postCommande(requete('/api/mobile/orders', commande('tx-ttc', { zone: 'benin', country: 'Bénin' })))
        expect(res.status).toBe(200)
        expect(await res.json()).toMatchObject({ ok: true, amount: 11800 })
        expect(base.tables.orders[0]).toMatchObject({ amount: 11800, shipping_zone: 'benin', shipping_fee: 0 })
    })

    it('livraison gratuite (zone Bénin) demandée pour la France : 400', async () => {
        const res = await postCommande(requete('/api/mobile/orders', { devis: true, cart_items: panier, shipping: { zone: 'benin', country: 'France' } }))
        expect(res.status).toBe(400)
        expect((await res.json()).code).toBe('ZONE_INCOHERENTE')
    })

    it('sans zone (ancienne version) : Bénin déduit du pays, ailleurs refusé', async () => {
        const benin = await postCommande(requete('/api/mobile/orders', { devis: true, cart_items: panier, shipping: { country: 'Benin' } }))
        expect(benin.status).toBe(200)
        expect(await benin.json()).toMatchObject({ zone: 'benin', frais_livraison: 0, total: 11800 })

        const france = await postCommande(requete('/api/mobile/orders', { devis: true, cart_items: panier, shipping: { country: 'France' } }))
        expect(france.status).toBe(400)
        expect((await france.json()).code).toBe('ZONE_REQUISE')
    })

    it('zone inconnue : 400', async () => {
        const res = await postCommande(requete('/api/mobile/orders', { devis: true, cart_items: panier, shipping: { zone: 'lune', country: 'France' } }))
        expect(res.status).toBe(400)
        expect((await res.json()).code).toBe('ZONE_INVALIDE')
    })

    it('devis sans jeton : 401', async () => {
        const req = new NextRequest('http://localhost/api/mobile/orders', {
            method: 'POST', headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ devis: true, cart_items: panier, shipping: { zone: 'benin', country: 'Bénin' } }),
        })
        expect((await postCommande(req)).status).toBe(401)
    })
})

describe('POST /api/mobile/orders : coupon (lib/boutique-tarifs)', () => {
    it('remise sur le HT, TVA ensuite, puis usage compté après la commande', async () => {
        const devis = await postCommande(requete('/api/mobile/orders', { devis: true, cart_items: panier, coupon_id: COUPON, shipping: { zone: 'benin', country: 'Bénin' } }))
        // 10 000 − 10 % = 9 000 HT → 10 620 TTC, livraison offerte.
        expect(await devis.json()).toMatchObject({ remise: 1000, total: 10620, coupon_id: COUPON, coupon_erreur: null })

        kkiapay.montant = 10620
        const res = await postCommande(requete('/api/mobile/orders', commande('tx-coupon', { zone: 'benin', country: 'Bénin' }, { coupon_id: COUPON })))
        expect(res.status).toBe(200)
        expect(base.tables.orders[0]).toMatchObject({ amount: 10620, coupon_id: COUPON })
        expect(base.rpc).toEqual([{ nom: 'increment_coupon_use', args: { c_id: COUPON } }])
    })

    it('coupon épuisé : non appliqué, le paiement remisé est refusé', async () => {
        base.tables.coupons[0].current_uses = 10
        const devis = await postCommande(requete('/api/mobile/orders', { devis: true, cart_items: panier, coupon_id: COUPON, shipping: { zone: 'benin', country: 'Bénin' } }))
        const d = await devis.json()
        expect(d).toMatchObject({ remise: 0, total: 11800, coupon_id: null })
        expect(d.coupon_erreur).toBeTruthy()

        kkiapay.montant = 10620
        const res = await postCommande(requete('/api/mobile/orders', commande('tx-coupon-epuise', { zone: 'benin', country: 'Bénin' }, { coupon_id: COUPON })))
        expect(res.status).toBe(402)
        expect(base.rpc).toEqual([])
    })
})
