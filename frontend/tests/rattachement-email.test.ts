// ══════════════════════════════════════════════════════════════
//  TESTS — RATTACHEMENT PAR E-MAIL : factures, billets, documents,
//  dossiers, récaps, commandes et propositions sont reliés au client par
//  l'e-mail de son COMPTE d'authentification, jamais par
//  client_profiles.email.
//
//  Faille corrigée : la règle client_profiles_proprietaire laisse un client
//  réécrire l'e-mail de SON profil (toutes colonnes). Les routes mobiles
//  lisaient cet e-mail : le client A qui y inscrivait l'adresse de B
//  recevait les données de B.
//
//  Aucune base, aucun réseau réels : Supabase (base ET Auth) est remplacé
//  par une base en mémoire, `fetch` lève une erreur, aucun `.env` n'est lu
//  (variables factices ci-dessous). Le contrôle du jeton est le VRAI
//  lib/mobile-auth, sur un Auth simulé. Valeurs de test uniquement.
// ══════════════════════════════════════════════════════════════
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { NextRequest } from 'next/server'

vi.hoisted(() => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://exemple.supabase.co'
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'cle-anon-test'
    process.env.SUPABASE_SERVICE_ROLE_KEY = 'cle-service-test'
})

// ─── Comptes d'authentification et base en mémoire ───────────

type Ligne = Record<string, unknown>
type Compte = { id: string; email: string; jeton: string }

const etat = vi.hoisted(() => ({
    comptes: [] as { id: string; email: string; jeton: string }[],
    tables: {} as Record<string, Record<string, unknown>[]>,
}))

/** Motif LIKE (avec échappements `\`) → expression régulière insensible à la casse. */
function likeVersRegex(motif: string): RegExp {
    const echap = (c: string) => c.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    let re = ''
    for (let i = 0; i < motif.length; i++) {
        const c = motif[i]
        if (c === '\\' && i + 1 < motif.length) re += echap(motif[++i])
        else if (c === '%') re += '.*'
        else if (c === '_') re += '.'
        else re += echap(c)
    }
    return new RegExp(`^${re}$`, 'i')
}

function fauxClient() {
    return {
        from(table: string) {
            const e = {
                filtres: [] as ((l: Ligne) => boolean)[],
                unique: null as null | 'single' | 'maybe',
                limite: undefined as number | undefined,
            }
            const executer = () => {
                let res = (etat.tables[table] ?? []).filter(l => e.filtres.every(f => f(l)))
                if (e.limite !== undefined) res = res.slice(0, e.limite)
                if (e.unique === 'maybe') {
                    // Comme PostgREST : plusieurs lignes pour un maybeSingle = erreur.
                    return res.length > 1
                        ? { data: null, error: { code: 'PGRST116', message: 'plusieurs lignes' } }
                        : { data: res[0] ?? null, error: null }
                }
                if (e.unique === 'single') {
                    return res.length === 1 ? { data: res[0], error: null } : { data: null, error: { code: 'PGRST116', message: 'pas une ligne' } }
                }
                return { data: res, error: null }
            }
            const q: Record<string, unknown> = {
                select() { return q },
                eq(c: string, v: unknown) { e.filtres.push(l => l[c] === v); return q },
                neq(c: string, v: unknown) { e.filtres.push(l => l[c] !== v); return q },
                is(c: string, v: unknown) { e.filtres.push(l => (l[c] ?? null) === v); return q },
                in(c: string, vs: unknown[]) { e.filtres.push(l => vs.includes(l[c])); return q },
                gte(c: string, v: unknown) { e.filtres.push(l => String(l[c] ?? '') >= String(v)); return q },
                not(c: string, op: string, v: unknown) {
                    e.filtres.push(l => (op === 'is' ? (l[c] ?? null) !== v : l[c] !== v)); return q
                },
                ilike(c: string, motif: string) {
                    const re = likeVersRegex(motif)
                    e.filtres.push(l => re.test(String(l[c] ?? ''))); return q
                },
                order() { return q },
                limit(n: number) { e.limite = n; return q },
                single() { e.unique = 'single'; return q },
                maybeSingle() { e.unique = 'maybe'; return q },
                then(ok: (v: unknown) => unknown, ko: (x: unknown) => unknown) { return Promise.resolve(executer()).then(ok, ko) },
            }
            return q
        },
        auth: {
            // Jeton → compte d'authentification (l'e-mail vérifié par Supabase Auth).
            async getUser(jeton?: string) {
                const c = etat.comptes.find(x => x.jeton === jeton)
                return c ? { data: { user: { id: c.id, email: c.email } }, error: null } : { data: { user: null }, error: { message: 'jeton invalide' } }
            },
            admin: {
                async getUserById(id: string) {
                    const c = etat.comptes.find(x => x.id === id)
                    return { data: { user: c ? { id: c.id, email: c.email } : null }, error: null }
                },
                async listUsers() {
                    return { data: { users: etat.comptes.map(c => ({ id: c.id, email: c.email })) }, error: null }
                },
            },
        },
    }
}

vi.mock('@supabase/supabase-js', () => ({ createClient: () => fauxClient() }))
vi.mock('@/lib/supabase-serveur', () => ({ supabaseServeur: fauxClient() }))
vi.mock('@/lib/server-rates', () => ({ toXOFStrict: async (n: number) => Math.round(Number(n)) }))
vi.mock('@/lib/invoice-pdf-generator', () => ({ generateInvoicePdfLangue: async () => '' }))
vi.mock('@/lib/email', () => ({ sendEmail: async () => ({ success: true }), getEmailConfig: async () => ({}) }))
vi.stubGlobal('fetch', async () => { throw new Error('réseau interdit dans ce test') })

import { getMobileUser } from '@/lib/mobile-auth'
import { idCompteParEmail, trouverUtilisateurParEmail } from '@/lib/auth-lookup'
import { supabaseServeur } from '@/lib/supabase-serveur'
import { GET as factures } from '@/app/api/mobile/invoices/route'
import { GET as facturePdf } from '@/app/api/mobile/invoices/[id]/pdf/route'
import { GET as factureEtat } from '@/app/api/mobile/invoices/[id]/payer/route'
import { GET as factureDeTransaction } from '@/app/api/mobile/facture/route'
import { GET as evenements } from '@/app/api/mobile/events/route'
import { GET as billets } from '@/app/api/mobile/events/tickets/route'
import { GET as documents } from '@/app/api/mobile/documents/route'
import { GET as dossiers } from '@/app/api/mobile/dossiers/route'
import { GET as recaps } from '@/app/api/mobile/recaps/route'
import { GET as commandes } from '@/app/api/mobile/orders/route'
import { GET as propositions } from '@/app/api/mobile/proposals/route'
import { GET as proposition } from '@/app/api/mobile/proposals/[id]/route'

// ─── Jeu de données ───────────────────────────────────────────

const A: Compte = { id: 'compte-a', email: 'a@exemple.test', jeton: 'jeton-a' }
const B: Compte = { id: 'compte-b', email: 'b@exemple.test', jeton: 'jeton-b' }

const FAC_A = 'fa000000-0000-4000-8000-00000000000a'
const FAC_B = 'fb000000-0000-4000-8000-00000000000b'
const DEV_B = 'db000000-0000-4000-8000-00000000000b'
const EV_A = 'ea000000-0000-4000-8000-00000000000a'
const EV_B = 'eb000000-0000-4000-8000-00000000000b'
const CMD_A = 'ca000000-0000-4000-8000-00000000000a'
const CMD_B = 'cb000000-0000-4000-8000-00000000000b'
const PROP_A = 'pa000000-0000-4000-8000-00000000000a'
const PROP_B = 'pb000000-0000-4000-8000-00000000000b'

const futur = new Date(Date.now() + 30 * 86_400_000).toISOString()

/* Données nées d'un formulaire web : AUCUN compte (client_id null), le seul
   lien est l'e-mail — exactement le cas où le repli par e-mail s'applique. */
function donnees(): Record<string, Ligne[]> {
    const fin = (id: string, type: string, numero: string, email: string, tx: string | null): Ligne => ({
        id, type, numero, status: 'envoye', total: 50000, currency: 'XOF', client_id: null, client_email: email,
        client_nom: 'Test', client_prenom: 'Client', items: [], notes: null, parent_devis_id: null,
        payment_transaction_id: tx, paid_at: null, signed_at: null, signature_url: null, created_at: '2026-12-01T10:00:00Z',
    })
    return {
        client_profiles: [
            // A a réécrit l'e-mail de SON profil avec celui de B (règle client_profiles_proprietaire).
            { id: A.id, email: B.email, prenom: 'Awa', nom: 'A', phone: '' },
            { id: B.id, email: B.email, prenom: 'Bio', nom: 'B', phone: '' },
        ],
        documents_financiers: [
            fin(FAC_A, 'facture', 'FAC-A', A.email, 'tx-a'),
            fin(FAC_B, 'facture', 'FAC-B', B.email, 'tx-b'),
            fin(DEV_B, 'devis', 'DEV-B', B.email, null),
        ],
        events: [
            { id: EV_A, title: 'Événement A', slug: 'ev-a', status: 'published', start_date: futur, price_standard: 0, currency: 'XOF' },
            { id: EV_B, title: 'Événement B', slug: 'ev-b', status: 'published', start_date: futur, price_standard: 0, currency: 'XOF' },
        ],
        event_registrations: [
            { id: 'reg-a', event_id: EV_A, email: A.email, ticket_type: 'standard', payment_status: 'completed', created_at: '2026-12-02T10:00:00Z' },
            { id: 'reg-b', event_id: EV_B, email: B.email, ticket_type: 'vip', payment_status: 'completed', created_at: '2026-12-02T10:00:00Z' },
        ],
        event_tickets: [
            { id: 't-a', registration_id: 'reg-a', event_id: EV_A, ticket_code: 'BIL-A', qr_data: 'QR-SIGNE-A', ticket_type: 'standard', is_used: false },
            { id: 't-b', registration_id: 'reg-b', event_id: EV_B, ticket_code: 'BIL-B', qr_data: 'QR-SIGNE-B', ticket_type: 'vip', is_used: true },
        ],
        client_documents: [
            { id: 'cd-a', origine: 'agence', titre: 'Fiche A', client_id: null, client_email: A.email, storage_path: null, created_at: '2026-12-03T10:00:00Z' },
            { id: 'cd-b', origine: 'agence', titre: 'Fiche B', client_id: null, client_email: B.email, storage_path: null, created_at: '2026-12-03T10:00:00Z' },
        ],
        dossier_tracking: [
            { id: 'dos-a', client_id: null, client_email: A.email, statut: 'reception', progression: 10, service_type: 'Nationalité', created_at: '2026-12-04T10:00:00Z' },
            { id: 'dos-b', client_id: null, client_email: B.email, statut: 'reception', progression: 10, service_type: 'Logement', created_at: '2026-12-04T10:00:00Z' },
        ],
        myafro_recap_requests: [
            { id: 'rec-a', reference: 'REC-A', email: A.email, statut: 'recu', recap_ia: null, created_at: '2026-12-05T10:00:00Z' },
            { id: 'rec-b', reference: 'REC-B', email: B.email, statut: 'traite', recap_ia: 'Analyse de B', created_at: '2026-12-05T10:00:00Z' },
        ],
        orders: [
            { id: CMD_A, customer_email: A.email, amount: 1000, payment_status: 'completed', created_at: '2026-12-06T10:00:00Z' },
            { id: CMD_B, customer_email: B.email, amount: 2000, payment_status: 'completed', created_at: '2026-12-06T10:00:00Z' },
        ],
        ai_client_proposals: [
            { id: PROP_A, client_id: null, client_email: A.email, sent_to_mobile: true, destination: 'Ouidah', status: 'sent', created_at: '2026-12-07T10:00:00Z' },
            { id: PROP_B, client_id: null, client_email: B.email, sent_to_mobile: true, destination: 'Abomey', status: 'sent', created_at: '2026-12-07T10:00:00Z' },
        ],
    }
}

beforeEach(() => {
    etat.comptes = [A, B]
    etat.tables = donnees()
})

// ─── Appels ───────────────────────────────────────────────────

function requete(chemin: string, c: Compte) {
    return new NextRequest(`http://localhost${chemin}`, { headers: { authorization: `Bearer ${c.jeton}` } })
}
const ctx = (id: string) => ({ params: Promise.resolve({ id }) })
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const json = async (r: Response): Promise<any> => r.json()

/** Tout ce que les routes servent au client `c`, en une liste d'identifiants lisibles. */
async function toutCeQueVoit(c: Compte) {
    const f = await json(await factures(requete('/api/mobile/invoices', c)))
    const ev = await json(await evenements(requete('/api/mobile/events', c)))
    const bi = await json(await billets(requete('/api/mobile/events/tickets', c)))
    const docs = await json(await documents(requete('/api/mobile/documents', c)))
    const dos = await json(await dossiers(requete('/api/mobile/dossiers', c)))
    const rec = await json(await recaps(requete('/api/mobile/recaps', c)))
    const cmd = await json(await commandes(requete('/api/mobile/orders', c)))
    const pro = await json(await propositions(requete('/api/mobile/proposals', c)))
    return {
        factures: [...(f.invoices ?? []), ...(f.devis ?? [])].map((d: { numero: string }) => d.numero).sort(),
        inscriptions: (ev.events ?? []).filter((e: { my_registration: unknown }) => e.my_registration).map((e: { slug: string }) => e.slug),
        billets: (bi.tickets ?? []).map((t: { ticket_code: string }) => t.ticket_code),
        documents: (docs.documents ?? []).map((d: { id: string }) => d.id).sort(),
        dossiers: (dos.dossiers ?? []).map((d: { id: string }) => d.id),
        recaps: (rec.recaps ?? []).map((r: { reference: string }) => r.reference),
        commandes: (cmd.orders ?? []).map((o: { id: string }) => o.id),
        propositions: (pro.proposals ?? []).map((p: { id: string }) => p.id),
    }
}

// ─── Identité ─────────────────────────────────────────────────

describe('getMobileUser : l’e-mail vient du compte, pas du profil', () => {
    it('profil réécrit avec l’adresse de B → l’e-mail rendu reste celui du compte de A', async () => {
        expect(await getMobileUser(requete('/', A))).toEqual({ id: A.id, email: A.email })
    })
})

// ─── Le scénario de la faille ─────────────────────────────────

describe('client A dont le profil porte l’e-mail de B', () => {
    it('ne reçoit AUCUNE donnée de B, sur aucune route ; reçoit les siennes', async () => {
        expect(await toutCeQueVoit(A)).toEqual({
            factures: ['FAC-A'],
            inscriptions: ['ev-a'],
            billets: ['BIL-A'],
            documents: ['doc-cd-a', `fin-${FAC_A}`, 'prop-' + PROP_A, 'rec-rec-a'].sort(),
            dossiers: ['dos-a'],
            recaps: ['REC-A'],
            commandes: [CMD_A],
            propositions: [PROP_A],
        })
    })

    it('document de B demandé par son identifiant : 404 (liste, PDF, règlement), 403 (proposition)', async () => {
        expect((await factures(requete(`/api/mobile/invoices?id=${FAC_B}`, A))).status).toBe(404)
        expect((await facturePdf(requete(`/api/mobile/invoices/${FAC_B}/pdf`, A), ctx(FAC_B))).status).toBe(404)
        expect((await factureEtat(requete(`/api/mobile/invoices/${FAC_B}/payer`, A), ctx(FAC_B))).status).toBe(404)
        expect((await commandes(requete(`/api/mobile/orders?order_id=${CMD_B}`, A))).status).toBe(404)
        expect((await proposition(requete(`/api/mobile/proposals/${PROP_B}`, A), ctx(PROP_B))).status).toBe(403)
    })

    it('facture retrouvée par la transaction de B : rien', async () => {
        expect((await json(await factureDeTransaction(requete('/api/mobile/facture?tx=tx-b', A)))).facture).toBeNull()
    })

    it('ses propres documents, eux, restent servis par l’e-mail de son compte', async () => {
        expect((await factures(requete(`/api/mobile/invoices?id=${FAC_A}`, A))).status).toBe(200)
        expect((await facturePdf(requete(`/api/mobile/invoices/${FAC_A}/pdf`, A), ctx(FAC_A))).status).toBe(200)
        expect(await json(await factureEtat(requete(`/api/mobile/invoices/${FAC_A}/payer`, A), ctx(FAC_A))))
            .toMatchObject({ id: FAC_A, peut_payer: true })
        expect((await json(await factureDeTransaction(requete('/api/mobile/facture?tx=tx-a', A)))).facture)
            .toMatchObject({ numero: 'FAC-A' })
        expect((await proposition(requete(`/api/mobile/proposals/${PROP_A}`, A), ctx(PROP_A))).status).toBe(200)
    })
})

describe('QR signé des billets (lu hors réseau par l’app)', () => {
    const qr = async (c: Compte) => ((await json(await billets(requete('/api/mobile/events/tickets', c)))).tickets as { qr_data: string | null }[]).map(b => b.qr_data)
    it('rendu à son propriétaire seulement', async () => { expect(await qr(A)).toEqual(['QR-SIGNE-A']) })
    it('billet déjà scanné : plus de QR', async () => { expect(await qr(B)).toEqual([null]) })
})

describe('client B, propriétaire légitime', () => {
    it('voit toutes ses données : les refus faits à A ne sont pas des listes vides', async () => {
        expect(await toutCeQueVoit(B)).toEqual({
            factures: ['DEV-B', 'FAC-B'],
            inscriptions: ['ev-b'],
            billets: ['BIL-B'],
            documents: ['doc-cd-b', `fin-${DEV_B}`, `fin-${FAC_B}`, 'prop-' + PROP_B, 'rec-rec-b'].sort(),
            dossiers: ['dos-b'],
            recaps: ['REC-B'],
            commandes: [CMD_B],
            propositions: [PROP_B],
        })
    })
})

// ─── Sens inverse : à quel compte rattacher une facture, un dossier, une
//     proposition, une notification nés d'une adresse saisie ? ──────────

describe('idCompteParEmail (checkout/verify, facture ERP, dossiers, logement, envoi en app, réponse RDV, paraphe)', () => {
    it('adresse d’un acheteur sans compte, inscrite dans le profil de A → aucun compte (et surtout pas A)', async () => {
        etat.tables.client_profiles[0].email = 'invite@exemple.test'
        expect(await idCompteParEmail(supabaseServeur, 'invite@exemple.test')).toBeNull()
    })

    it('adresse de B portée aussi par le profil réécrit de A → le compte de B', async () => {
        expect(await idCompteParEmail(supabaseServeur, 'B@Exemple.test')).toBe(B.id)
    })
})

// ─── Recherche d'un compte par adresse (création d'agent, invitations) ──

describe('trouverUtilisateurParEmail : le profil n’est qu’un index', () => {
    it('profil de A réécrit avec l’adresse d’un futur agent → aucun compte rendu (et surtout pas A)', async () => {
        etat.tables.client_profiles[0].email = 'agent@exemple.test'
        expect(await trouverUtilisateurParEmail(supabaseServeur, 'agent@exemple.test')).toBeNull()
    })

    it('adresse de B portée par deux profils (A et B) → le compte de B, jamais celui de A', async () => {
        expect(await trouverUtilisateurParEmail(supabaseServeur, B.email)).toMatchObject({ id: B.id })
    })
})
