// ══════════════════════════════════════════════════════════════
//  TESTS — APPLICATION MOBILE : signer et payer devis et factures
//  (documents_financiers) depuis l'app.
//
//    · GET  /api/mobile/invoices/[id]/payer   état calculé par le serveur
//    · POST /api/mobile/invoices/[id]/payer   confirmation Kkiapay
//    · POST /api/mobile/invoices/[id]/signer  signature d'un devis
//
//  La confirmation passe par la VRAIE fonction du site
//  (lib/document-payment → confirmDocumentPayment) : encaissement inscrit,
//  document soldé, devis converti en facture, reçu envoyé.
//
//  Aucune base, aucun réseau réels : Supabase est remplacé par une base en
//  mémoire ; `fetch` ne répond qu'à l'appel de statut Kkiapay, simulé, et
//  lève une erreur pour toute autre adresse ; e-mail, PDF, numérotation et
//  taux sont simulés. Montants : valeurs de test, pas des tarifs.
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
const base = vi.hoisted(() => ({ tables: {} as Record<string, Ligne[]> }))

function fauxClient() {
    return {
        from(table: string) {
            const e = {
                op: null as null | 'select' | 'insert' | 'update' | 'upsert',
                valeurs: null as unknown,
                conflit: '',
                filtres: [] as ((l: Ligne) => boolean)[],
                unique: null as null | 'single' | 'maybe',
                retour: false,
            }
            const lignes = () => (base.tables[table] ??= [])
            const filtrer = () => lignes().filter(l => e.filtres.every(f => f(l)))
            const executer = () => {
                let res: Ligne[] = []
                if (e.op === 'select' || e.op === null) res = filtrer()
                else if (e.op === 'insert') {
                    for (const v of (Array.isArray(e.valeurs) ? e.valeurs : [e.valeurs]) as Ligne[]) {
                        // Index unique sur source_ref (lib/payment-integrity)
                        if (v.source_ref && lignes().some(l => l.source_ref === v.source_ref)) {
                            return { data: null, error: { code: '23505', message: 'doublon' } }
                        }
                        const l = { id: crypto.randomUUID(), ...v }
                        lignes().push(l)
                        res.push(l)
                    }
                } else if (e.op === 'update') {
                    res = filtrer()
                    for (const l of res) Object.assign(l, e.valeurs as Ligne)
                } else if (e.op === 'upsert') {
                    const v = e.valeurs as Ligne
                    const existante = lignes().find(l => l[e.conflit] === v[e.conflit])
                    if (existante) Object.assign(existante, v)
                    else lignes().push({ id: crypto.randomUUID(), ...v })
                }
                if (e.op !== 'select' && e.op !== null && !e.retour) return { data: null, error: null }
                if (e.unique === 'single') return res[0] ? { data: res[0], error: null } : { data: null, error: { code: 'PGRST116', message: 'aucune ligne' } }
                if (e.unique === 'maybe') return { data: res[0] ?? null, error: null }
                return { data: res, error: null }
            }
            const q: Record<string, unknown> = {
                select() { if (e.op === null) e.op = 'select'; else e.retour = true; return q },
                insert(v: unknown) { e.op = 'insert'; e.valeurs = v; return q },
                update(v: unknown) { e.op = 'update'; e.valeurs = v; return q },
                upsert(v: unknown, o?: { onConflict?: string }) { e.op = 'upsert'; e.valeurs = v; e.conflit = o?.onConflict || 'id'; return q },
                eq(c: string, v: unknown) { e.filtres.push(l => l[c] === v); return q },
                neq(c: string, v: unknown) { e.filtres.push(l => l[c] !== v); return q },
                is(c: string, v: unknown) { e.filtres.push(l => (l[c] ?? null) === v); return q },
                in(c: string, vs: unknown[]) { e.filtres.push(l => vs.includes(l[c])); return q },
                order() { return q },
                limit() { return q },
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

// ─── Effets de bord simulés ───────────────────────────────────

/* Identité : le jeton « Bearer <id> » désigne le client ; l'e-mail est celui
   de son COMPTE d'authentification (client1@test.bj pour client-1). Sans jeton, aucune. */
vi.mock('@/lib/mobile-auth', async (original) => {
    const compte = (req: Request) => {
        const a = req.headers.get('authorization') || ''
        if (!a.startsWith('Bearer ')) return null
        const id = a.slice(7)
        return { id, email: `${id.replace('-', '')}@test.bj` }
    }
    return {
        ...(await original<typeof import('@/lib/mobile-auth')>()),
        getMobileUser: async (req: Request) => compte(req),
        getMobileUserId: async (req: Request) => compte(req)?.id ?? null,
    }
})
vi.mock('@/lib/waf', () => ({ scanRequestBody: async (req: Request) => ({ body: await req.json(), rejection: null }) }))
vi.mock('@/lib/server-rates', () => ({ toXOFStrict: async (n: number) => Math.round(Number(n)) }))
vi.mock('@/lib/moyen-paiement-detail', () => ({ detaillerMoyenPaiement: async () => 'Mobile Money · Kkiapay' }))
vi.mock('@/lib/document-numbering', () => ({ nextDocumentNumber: async () => 'FAC-TEST-0001' }))
vi.mock('@/lib/invoice-pdf-generator', () => ({ generateInvoicePdf: () => '' }))

const courriels = vi.hoisted(() => ({ envoyes: [] as { to: string; context?: string }[] }))
vi.mock('@/lib/email', () => ({
    getEmailConfig: async () => ({ adminEmail: '' }),
    sendEmail: async (o: { to: string; context?: string }) => { courriels.envoyes.push({ to: o.to, context: o.context }); return { success: true } },
}))

/* Kkiapay : seul l'appel de statut répond, avec un montant choisi par le test. */
const kkiapay = vi.hoisted(() => ({ statut: 'SUCCESS', montant: 0, appels: [] as string[] }))
vi.stubGlobal('fetch', async (url: unknown, init?: RequestInit) => {
    if (/kkiapay\.me\/api\/v1\/transactions\/status$/.test(String(url))) {
        kkiapay.appels.push(String(JSON.parse(String(init?.body || '{}')).transactionId))
        return new Response(JSON.stringify({ status: kkiapay.statut, amount: kkiapay.montant }), {
            status: 200, headers: { 'content-type': 'application/json' },
        })
    }
    throw new Error('réseau interdit dans ce test')
})

import { GET as etatGet, POST as payerPost } from '@/app/api/mobile/invoices/[id]/payer/route'
import { POST as signerPost } from '@/app/api/mobile/invoices/[id]/signer/route'

// ─── Jeu de données ───────────────────────────────────────────

const FACTURE = 'f0000000-0000-4000-8000-000000000001'
const FACTURE_ACOMPTE = 'f0000000-0000-4000-8000-000000000002'
const FACTURE_PAYEE = 'f0000000-0000-4000-8000-000000000003'
const FACTURE_AUTRUI = 'f0000000-0000-4000-8000-000000000004'
const FACTURE_SANS_COMPTE = 'f0000000-0000-4000-8000-000000000005'
const BROUILLON = 'f0000000-0000-4000-8000-000000000006'
const DEVIS_ENVOYE = 'd0000000-0000-4000-8000-000000000001'
const DEVIS_ACCEPTE = 'd0000000-0000-4000-8000-000000000002'
const DEVIS_AUTRUI = 'd0000000-0000-4000-8000-000000000003'
const DEVIS_REFUSE = 'd0000000-0000-4000-8000-000000000004'

const doc = (id: string, champs: Ligne): Ligne => ({
    id, type: 'facture', numero: `N-${id.slice(-2)}`, status: 'envoye', total: 100000, currency: 'XOF',
    client_id: 'client-1', client_email: 'client1@test.bj', client_nom: 'Un', client_prenom: 'Client',
    parent_devis_id: null, payment_transaction_id: null, items: [], notes: null, signed_at: null, signature_url: null,
    ...champs,
})

const docEnBase = (id: string) => base.tables.documents_financiers.find(d => d.id === id)!

const PNG = 'data:image/png;base64,iVBORw0KGgo='

function requete(methode: 'GET' | 'POST', chemin: string, client: string | null, corps?: unknown) {
    return new NextRequest(`http://localhost${chemin}`, {
        method: methode,
        headers: { 'content-type': 'application/json', ...(client ? { authorization: `Bearer ${client}` } : {}) },
        ...(corps !== undefined ? { body: JSON.stringify(corps) } : {}),
    })
}
const ctx = (id: string) => ({ params: Promise.resolve({ id }) })
const etat = (id: string, client: string | null = 'client-1') =>
    etatGet(requete('GET', `/api/mobile/invoices/${id}/payer`, client), ctx(id))
const payer = (id: string, corps: unknown, client: string | null = 'client-1') =>
    payerPost(requete('POST', `/api/mobile/invoices/${id}/payer`, client, corps), ctx(id))
const signer = (id: string, corps: unknown, client: string | null = 'client-1') =>
    signerPost(requete('POST', `/api/mobile/invoices/${id}/signer`, client, corps), ctx(id))

beforeEach(() => {
    courriels.envoyes = []
    kkiapay.statut = 'SUCCESS'
    kkiapay.montant = 0
    kkiapay.appels = []
    base.tables = {
        client_profiles: [
            { id: 'client-1', email: 'client1@test.bj' },
            { id: 'client-2', email: 'client2@test.bj' },
        ],
        settings: [],
        client_signatures: [],
        messages: [],
        paiements_manuels: [{ id: 'pm-1', document_id: FACTURE_ACOMPTE, montant: 40000, type: 'kkiapay', reference: 'tx-acompte' }],
        documents_financiers: [
            doc(FACTURE, {}),
            doc(FACTURE_ACOMPTE, { parent_devis_id: 'd-parent' }),
            doc(FACTURE_PAYEE, { status: 'paye', payment_transaction_id: 'tx-deja' }),
            doc(FACTURE_AUTRUI, { client_id: 'client-2', client_email: 'client2@test.bj' }),
            doc(FACTURE_SANS_COMPTE, { client_id: null, client_email: 'CLIENT1@test.bj' }),
            doc(BROUILLON, { status: 'brouillon' }),
            doc(DEVIS_ENVOYE, { type: 'devis' }),
            doc(DEVIS_ACCEPTE, { type: 'devis', status: 'accepte', total: 50000 }),
            doc(DEVIS_AUTRUI, { type: 'devis', client_id: 'client-2', client_email: 'client2@test.bj' }),
            doc(DEVIS_REFUSE, { type: 'devis', status: 'refuse' }),
        ],
    }
})

// ─── État calculé par le serveur ──────────────────────────────

describe('GET /api/mobile/invoices/[id]/payer : ce que le client peut faire', () => {
    it('sans jeton : 401', async () => {
        expect((await etat(FACTURE, null)).status).toBe(401)
    })

    it('facture d’un autre client, brouillon : 404, comme un document inexistant', async () => {
        expect((await etat(FACTURE_AUTRUI)).status).toBe(404)
        expect((await etat(BROUILLON)).status).toBe(404)
        expect((await etat('00000000-0000-4000-8000-000000000000')).status).toBe(404)
    })

    it('facture envoyée : payable pour son total ; émise sans devis, aucun lien vers le portail', async () => {
        const res = await etat(FACTURE)
        expect(res.status).toBe(200)
        expect(await res.json()).toMatchObject({
            statut: 'envoye', peut_payer: true, peut_signer: false, reste_xof: 100000, deja_paye_xof: 0, lien_public: null,
        })
    })

    it('facture avec acompte : seul le reste est demandé, lien public du portail', async () => {
        expect(await (await etat(FACTURE_ACOMPTE)).json()).toMatchObject({
            peut_payer: true, reste_xof: 60000, deja_paye_xof: 40000, lien_public: `/portail/${FACTURE_ACOMPTE}`,
        })
    })

    it('facture en retard : toujours payable', async () => {
        docEnBase(FACTURE).status = 'en_retard'
        expect(await (await etat(FACTURE)).json()).toMatchObject({ peut_payer: true, reste_xof: 100000 })
    })

    it('facture payée : rien à régler', async () => {
        expect(await (await etat(FACTURE_PAYEE)).json()).toMatchObject({ peut_payer: false, reste_xof: 0, lien_public: null })
    })

    it('devis envoyé : à signer, pas encore à payer ; devis signé : à payer', async () => {
        expect(await (await etat(DEVIS_ENVOYE)).json()).toMatchObject({ peut_signer: true, peut_payer: false, lien_public: null })
        expect(await (await etat(DEVIS_ACCEPTE)).json()).toMatchObject({
            peut_signer: false, peut_payer: true, reste_xof: 50000, lien_public: `/portail/${DEVIS_ACCEPTE}`,
        })
    })

    it('document sans compte : rattaché par l’email du compte du jeton, pas par un autre', async () => {
        expect((await etat(FACTURE_SANS_COMPTE)).status).toBe(200)
        expect((await etat(FACTURE_SANS_COMPTE, 'client-2')).status).toBe(404)
    })
})

// ─── Paiement ─────────────────────────────────────────────────

describe('POST /api/mobile/invoices/[id]/payer : confirmation serveur', () => {
    it('sans jeton : 401, rien n’est vérifié ni écrit', async () => {
        expect((await payer(FACTURE, { transaction_id: 'tx-1' }, null)).status).toBe(401)
        expect(kkiapay.appels).toEqual([])
    })

    it('sans transaction : 400', async () => {
        expect((await payer(FACTURE, {})).status).toBe(400)
    })

    it('facture d’un autre client : 404, aucune vérification, aucune écriture', async () => {
        kkiapay.montant = 100000
        const res = await payer(FACTURE_AUTRUI, { transaction_id: 'tx-autrui' })
        expect(res.status).toBe(404)
        expect(kkiapay.appels).toEqual([])
        expect(docEnBase(FACTURE_AUTRUI).status).toBe('envoye')
        expect(base.tables.paiements_manuels).toHaveLength(1)
    })

    /* Contrat du 21/12 (critique avant iOS, Important 1) : un échec définitif
       n'est plus un 402, que la file de l'app rejoue comme une attente. */
    it('montant encaissé inférieur au reste dû : 400 MONTANT_INCORRECT, facture inchangée, aucun encaissement', async () => {
        kkiapay.montant = 30000 // reste dû : 60 000
        const res = await payer(FACTURE_ACOMPTE, { transaction_id: 'tx-court' })
        expect(res.status).toBe(400)
        expect((await res.json()).code).toBe('MONTANT_INCORRECT')
        expect(kkiapay.appels).toEqual(['tx-court'])
        expect(docEnBase(FACTURE_ACOMPTE).status).toBe('envoye')
        expect(base.tables.paiements_manuels).toHaveLength(1)
    })

    it('transaction refusée par Kkiapay : 400 PAIEMENT_REFUSE, facture inchangée, aucune trace', async () => {
        kkiapay.statut = 'FAILED'
        kkiapay.montant = 100000
        const res = await payer(FACTURE, { transaction_id: 'tx-ko' })
        expect(res.status).toBe(400)
        expect((await res.json()).code).toBe('PAIEMENT_REFUSE')
        expect(docEnBase(FACTURE).status).toBe('envoye')
        expect(base.tables.webhook_failures ?? []).toHaveLength(0)
    })

    it('transaction encore en attente chez Kkiapay : 202 { pending }, rien d’écrit', async () => {
        kkiapay.statut = 'PENDING'
        const res = await payer(FACTURE, { transaction_id: 'tx-attente' })
        expect(res.status).toBe(202)
        expect(await res.json()).toEqual({ success: false, pending: true })
        expect(docEnBase(FACTURE).status).toBe('envoye')
        expect(base.tables.paiements_manuels).toHaveLength(1)
    })

    /* Important 5 : la route passe par la fonction partagée. Un paiement
       vérifié sur un document déjà réglé n'est plus un 409 muet. */
    it('facture déjà payée, autre transaction encaissée : 409 COMMANDE_NON_PAYABLE + trace pour l’équipe', async () => {
        kkiapay.montant = 100000
        const res = await payer(FACTURE_PAYEE, { transaction_id: 'tx-nouvelle' })
        expect(res.status).toBe(409)
        expect((await res.json()).code).toBe('COMMANDE_NON_PAYABLE')
        expect(kkiapay.appels).toEqual(['tx-nouvelle'])
        expect(base.tables.webhook_failures).toHaveLength(1)
        expect(docEnBase(FACTURE_PAYEE).payment_transaction_id).toBe('tx-deja')
    })

    it('facture déjà payée, référence refusée par Kkiapay : 400 PAIEMENT_REFUSE, aucune trace', async () => {
        kkiapay.statut = 'FAILED'
        const res = await payer(FACTURE_PAYEE, { transaction_id: 'tx-inventee' })
        expect(res.status).toBe(400)
        expect((await res.json()).code).toBe('PAIEMENT_REFUSE')
        expect(base.tables.webhook_failures ?? []).toHaveLength(0)
    })

    it('B2 : transaction d’une commande boutique envoyée sur une facture : 409 TRANSACTION_DEJA_UTILISEE, rien d’écrit', async () => {
        base.tables.orders = [{ id: 'o-boutique', customer_email: 'client1@test.bj', payment_status: 'completed', transaction_id: 'tx-boutique' }]
        kkiapay.montant = 100000
        const res = await payer(FACTURE, { transaction_id: 'tx-boutique' })
        expect(res.status).toBe(409)
        expect((await res.json()).code).toBe('TRANSACTION_DEJA_UTILISEE')
        expect(kkiapay.appels).toEqual([])
        expect(docEnBase(FACTURE).status).toBe('envoye')
        expect(base.tables.paiements_manuels).toHaveLength(1)
    })

    it('B2 : acompte inscrit sur une AUTRE facture : 409 TRANSACTION_DEJA_UTILISEE', async () => {
        kkiapay.montant = 100000
        const res = await payer(FACTURE, { transaction_id: 'tx-acompte' })
        expect(res.status).toBe(409)
        expect((await res.json()).code).toBe('TRANSACTION_DEJA_UTILISEE')
        expect(docEnBase(FACTURE).status).toBe('envoye')
    })

    it('rejeu de la transaction qui a soldé la facture : succès idempotent', async () => {
        const res = await payer(FACTURE_PAYEE, { transaction_id: 'tx-deja' })
        expect(res.status).toBe(200)
        expect(await res.json()).toMatchObject({ success: true, deja_payee: true })
    })

    it('devis non signé, référence non encaissée : 409 NON_PAYABLE, rien d’écrit, aucune trace', async () => {
        kkiapay.statut = 'FAILED'
        const res = await payer(DEVIS_ENVOYE, { transaction_id: 'tx-devis' })
        expect(res.status).toBe(409)
        expect((await res.json()).code).toBe('NON_PAYABLE')
        expect(docEnBase(DEVIS_ENVOYE).status).toBe('envoye')
        expect(base.tables.webhook_failures ?? []).toHaveLength(0)
    })

    it('devis non signé mais argent encaissé : 409 COMMANDE_NON_PAYABLE + trace, devis ni payé ni converti', async () => {
        kkiapay.montant = 100000
        const res = await payer(DEVIS_ENVOYE, { transaction_id: 'tx-devis' })
        expect(res.status).toBe(409)
        expect((await res.json()).code).toBe('COMMANDE_NON_PAYABLE')
        expect(kkiapay.appels).toEqual(['tx-devis'])
        expect(docEnBase(DEVIS_ENVOYE)).toMatchObject({ status: 'envoye', type: 'devis' })
        expect(base.tables.paiements_manuels).toHaveLength(1)
        expect(base.tables.webhook_failures).toHaveLength(1)
    })

    it('reste dû payé : facture soldée comme sur le site (encaissement, statut, reçu)', async () => {
        kkiapay.montant = 60000
        const res = await payer(FACTURE_ACOMPTE, { transaction_id: 'tx-solde' })
        expect(res.status).toBe(200)
        expect(await res.json()).toMatchObject({ success: true, partiel: false, encaisse_xof: 60000, reste_xof: 0 })

        expect(docEnBase(FACTURE_ACOMPTE)).toMatchObject({
            status: 'paye', payment_provider: 'kkiapay', payment_transaction_id: 'tx-solde', type: 'facture',
        })
        expect(base.tables.paiements_manuels).toHaveLength(2)
        expect(base.tables.paiements_manuels[1]).toMatchObject({
            document_id: FACTURE_ACOMPTE, montant: 60000, reference: 'tx-solde', source_ref: 'payment:kkiapay:tx-solde',
        })
        await vi.waitFor(() => expect(courriels.envoyes.map(c => c.context)).toContain('doc_payment_receipt'))
        expect(courriels.envoyes.find(c => c.context === 'doc_payment_receipt')?.to).toBe('client1@test.bj')

        // Même transaction rejouée : aucun second encaissement.
        const rejeu = await payer(FACTURE_ACOMPTE, { transaction_id: 'tx-solde' })
        expect(rejeu.status).toBe(200)
        expect(base.tables.paiements_manuels).toHaveLength(2)
    })

    it('devis signé payé : converti en facture, numéro de la série FAC', async () => {
        kkiapay.montant = 50000
        const res = await payer(DEVIS_ACCEPTE, { transaction_id: 'tx-devis-ok' })
        expect(res.status).toBe(200)
        expect(docEnBase(DEVIS_ACCEPTE)).toMatchObject({ type: 'facture', numero: 'FAC-TEST-0001', status: 'paye' })
    })
})

// ─── Signature ────────────────────────────────────────────────

describe('POST /api/mobile/invoices/[id]/signer', () => {
    it('sans jeton : 401', async () => {
        expect((await signer(DEVIS_ENVOYE, { signature_data: PNG }, null)).status).toBe(401)
        expect(docEnBase(DEVIS_ENVOYE).status).toBe('envoye')
    })

    it('devis d’un autre client : 404, rien n’est signé', async () => {
        expect((await signer(DEVIS_AUTRUI, { signature_data: PNG })).status).toBe(404)
        expect(docEnBase(DEVIS_AUTRUI)).toMatchObject({ status: 'envoye', signature_url: null })
    })

    it.each([
        ['devis déjà signé', DEVIS_ACCEPTE, 'accepte'],
        ['devis refusé', DEVIS_REFUSE, 'refuse'],
        ['facture', FACTURE, 'envoye'],
    ])('%s : 409 NON_SIGNABLE, document inchangé', async (_nom, id, statut) => {
        const res = await signer(id, { signature_data: PNG })
        expect(res.status).toBe(409)
        expect((await res.json()).code).toBe('NON_SIGNABLE')
        expect(docEnBase(id)).toMatchObject({ status: statut, signature_url: null })
    })

    it('sans tracé ni signature automatique : 400', async () => {
        const res = await signer(DEVIS_ENVOYE, {})
        expect(res.status).toBe(400)
        expect(docEnBase(DEVIS_ENVOYE).status).toBe('envoye')
    })

    it('tracé qui n’est pas une image : 400', async () => {
        expect((await signer(DEVIS_ENVOYE, { signature_data: 'javascript:alert(1)' })).status).toBe(400)
    })

    it('devis envoyé + tracé : accepté, signé, signature mémorisée sur demande', async () => {
        const res = await signer(DEVIS_ENVOYE, { signature_data: PNG, memoriser: true, auto_sign: 'auto' })
        expect(res.status).toBe(200)
        expect(await res.json()).toMatchObject({ success: true, automatique: false })
        expect(docEnBase(DEVIS_ENVOYE)).toMatchObject({ status: 'accepte', signature_url: PNG, type: 'devis' })
        expect(docEnBase(DEVIS_ENVOYE).signed_at).toBeTruthy()
        expect(base.tables.client_signatures).toEqual([
            expect.objectContaining({ client_id: 'client-1', signature_data: PNG, auto_sign: 'auto' }),
        ])
        // Aucune facture créée à la signature : elle naît au paiement.
        expect(base.tables.documents_financiers).toHaveLength(10)

        // Signé : le devis devient payable, il ne se signe plus.
        expect(await (await etat(DEVIS_ENVOYE)).json()).toMatchObject({ peut_signer: false, peut_payer: true })
        expect((await signer(DEVIS_ENVOYE, { signature_data: PNG })).status).toBe(409)
    })

    it('signature enregistrée en mode automatique : appliquée sans tracé', async () => {
        base.tables.client_signatures.push({ client_id: 'client-1', signature_data: PNG, auto_sign: 'auto' })
        const res = await signer(DEVIS_ENVOYE, {})
        expect(res.status).toBe(200)
        expect(await res.json()).toMatchObject({ success: true, automatique: true })
        expect(docEnBase(DEVIS_ENVOYE)).toMatchObject({ status: 'accepte', signature_url: PNG })
    })

    it('signature enregistrée en mode « jamais » : tracé exigé', async () => {
        base.tables.client_signatures.push({ client_id: 'client-1', signature_data: PNG, auto_sign: 'never' })
        expect((await signer(DEVIS_ENVOYE, {})).status).toBe(400)
    })
})
