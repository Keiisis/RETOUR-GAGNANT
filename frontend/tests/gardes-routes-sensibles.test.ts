// ══════════════════════════════════════════════════════════════
//  TESTS — Trois routes qui croyaient l'appelant sur parole (22/12/2026).
//    · /api/notifications/order : billet et reçu seulement pour une commande réglée ;
//    · /api/reports/monthly : noms et montants des clients, réservés aux admins ;
//    · /api/logements/dossier : aucun dossier « payé » sans vérification serveur.
//  Aucune base, aucun réseau, aucun .env : tout est simulé.
// ══════════════════════════════════════════════════════════════
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { NextRequest } from 'next/server'

vi.hoisted(() => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://exemple.supabase.co'
    process.env.SUPABASE_SERVICE_ROLE_KEY = 'cle-service-test'
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'cle-anon-test'
})

type Ligne = Record<string, unknown>
const etat = vi.hoisted(() => ({
    commande: null as Record<string, unknown> | null,
    role: null as string | null,
    ecritures: [] as string[],
    lectures: [] as string[],
    reglages: [] as Record<string, unknown>[],
    messages: [] as Record<string, unknown>[],
}))

/* Client factice : rend la commande, l'inscription et le rôle du test, et note chaque lecture et écriture. */
function faux() {
    const requete = (table: string) => {
        let ecrit = false
        const lire = (): Ligne | null =>
            table === 'orders' ? etat.commande
                : table === 'event_registrations' ? { id: 'insc-1', payment_status: 'pending', events: { slug: 'gala', title: 'Gala' } }
                    : table === 'event_tickets' && etat.reglages.length ? { ticket_code: 'RGB-GALA-1', qr_data: 'texte-signe' }
                    : table === 'user_profiles' ? (etat.role ? { role: etat.role } : null)
                        : null
        const q: Record<string, unknown> = {}
        for (const m of ['eq', 'neq', 'in', 'is', 'gte', 'lt', 'lte', 'gt', 'order', 'limit', 'ilike', 'or', 'not', 'range']) q[m] = () => q
        q.select = () => { if (!ecrit) etat.lectures.push(table); return q }
        for (const m of ['insert', 'update', 'upsert', 'delete']) q[m] = () => { ecrit = true; etat.ecritures.push(`${m}:${table}`); return q }
        q.single = async () => ({ data: lire(), error: lire() ? null : { code: 'PGRST116', message: 'aucune ligne' } })
        q.maybeSingle = async () => ({ data: lire(), error: null })
        q.then = (ok: (v: unknown) => unknown) => Promise.resolve({ data: table === 'settings' ? etat.reglages : [], error: null }).then(ok)
        return q
    }
    return { from: requete, auth: { getUser: async () => ({ data: { user: etat.role ? { id: 'u-1' } : null }, error: null }) } }
}
vi.mock('@supabase/supabase-js', () => ({ createClient: () => faux() }))
vi.mock('@supabase/ssr', () => ({ createServerClient: () => faux() }))
vi.mock('@/lib/supabase-serveur', () => ({ supabaseServeur: faux() }))
vi.mock('nodemailer', () => ({ default: { createTransport: () => ({ sendMail: async (m: Ligne) => { etat.messages.push(m); return {} } }) } }))
vi.mock('@/lib/api-guard', async (original) => ({
    ...(await original<typeof import('@/lib/api-guard')>()),
    guardPublicBody: async (req: Request) => ({ body: await req.json(), rejection: null }),
}))
vi.stubGlobal('fetch', async () => { throw new Error('réseau interdit dans ce test') })

import { POST as notifier } from '@/app/api/notifications/order/route'
import { GET as rapport } from '@/app/api/reports/monthly/route'
import { POST as dossierLogement } from '@/app/api/logements/dossier/route'

const poster = (url: string, corps: unknown) => new NextRequest(`https://exemple.test${url}`, {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(corps),
})
const CMD = '66666666-6666-4666-8666-666666666666'

beforeEach(() => { etat.commande = null; etat.role = null; etat.ecritures = []; etat.lectures = []; etat.reglages = []; etat.messages = [] })

describe('notifications/order', () => {
    it.each(['pending', 'failed', 'abandoned'])('commande %s annoncée payée : 409, aucun billet, rien d’écrit', async (statut) => {
        etat.commande = { id: CMD, payment_status: statut, customer_email: 'c@test.bj' }
        expect((await notifier(poster('/api/notifications/order', { order_id: CMD, type: 'payment_success' }))).status).toBe(409)
        expect(etat.ecritures).toEqual([])
    })
    it('commande réglée : la notification suit son cours', async () => {
        etat.commande = { id: CMD, payment_status: 'completed', customer_email: null, amount: 1000 }
        expect((await notifier(poster('/api/notifications/order', { order_id: CMD, type: 'payment_success' }))).status).not.toBe(409)
        expect(etat.ecritures).toContain('update:event_registrations')
    })
    it('billet par e-mail : QR joint au message, aucune image demandée à un service externe', async () => {
        etat.commande = { id: CMD, payment_status: 'completed', customer_email: 'c@test.bj', product_title: 'Gala', amount: 1000 }
        etat.reglages = Object.entries({ smtp_host: 'h', smtp_user: 'u', smtp_pass: 'p' }).map(([key, value]) => ({ key, value }))
        await notifier(poster('/api/notifications/order', { order_id: CMD, type: 'payment_success' }))
        const m = etat.messages.find(x => x.to === 'c@test.bj') as { html: string; attachments: { cid: string; path: string }[] }
        expect(m.html).toContain('src="cid:qr-billet-rgb"')
        expect(m.html).not.toContain('qrserver')
        expect(m.html).not.toContain('texte-signe')
        expect(m.attachments).toHaveLength(1)
        expect(m.attachments[0].cid).toBe('qr-billet-rgb')
        expect(m.attachments[0].path).toMatch(/^data:image\/png;base64,/)
    })
})

describe('reports/monthly', () => {
    const appel = () => rapport(new NextRequest('https://exemple.test/api/reports/monthly?month=2026-07'))
    it.each([[null, 401], ['agent', 403], ['client', 403]])('rôle %s : %i, aucun document lu', async (role, code) => {
        etat.role = role
        expect((await appel()).status).toBe(code)
        expect(etat.lectures).not.toContain('documents_financiers')
    })
    it('admin : le rapport est produit', async () => {
        etat.role = 'admin'
        expect((await appel()).status).toBe(200)
        expect(etat.lectures).toContain('documents_financiers')
    })
})

describe('logements/dossier', () => {
    it.each(['stripe', 'paypal', 'zeyow', 'inconnu', ''])('prestataire « %s » non vérifié : refus, aucun dossier', async (payment_provider) => {
        const r = await dossierLogement(poster('/api/logements/dossier', { payment_provider, payment_tx_id: 'tx-inventee', nom: 'Doe', email: 'c@test.bj' }))
        expect(r.status).toBeGreaterThanOrEqual(400)
        expect(r.status).toBeLessThan(500)
        expect(etat.ecritures).not.toContain('insert:dossier_tracking')
    })
})
