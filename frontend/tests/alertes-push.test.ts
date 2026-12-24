// ══════════════════════════════════════════════════════════════
//  TESTS — ALERTES : l'envoi vers le téléphone porte sa cible.
//  Aucune base, aucun réseau réels : Supabase et Expo sont simulés.
// ══════════════════════════════════════════════════════════════
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { NextRequest } from 'next/server'

vi.hoisted(() => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://exemple.supabase.co'
    process.env.SUPABASE_SERVICE_ROLE_KEY = 'cle-service-test'
    process.env.PUSH_SECRET = 'secret-test'
})

type Ligne = Record<string, unknown>
const base = vi.hoisted(() => ({
    client_profiles: [] as Record<string, unknown>[],
    notifications: [] as Record<string, unknown>[],
}))

vi.mock('@supabase/supabase-js', () => ({
    createClient: () => ({
        from(table: 'client_profiles' | 'notifications') {
            let valeurs: Ligne | null = null
            const filtres: ((l: Ligne) => boolean)[] = []
            const lignes = () => base[table].filter(l => filtres.every(f => f(l)))
            const q = {
                select() { return q },
                update(v: Ligne) { valeurs = v; return q },
                eq(c: string, v: unknown) { filtres.push(l => l[c] === v); return q },
                maybeSingle: async () => ({ data: lignes()[0] ?? null, error: null }),
                then(ok: (v: unknown) => unknown) {
                    if (valeurs) for (const l of lignes()) Object.assign(l, valeurs)
                    return Promise.resolve({ data: lignes(), count: lignes().length, error: null }).then(ok)
                },
            }
            return q
        },
    }),
}))

import { POST } from '@/app/api/notifications/push/route'

const JETON = 'ExponentPushToken[awa]'
let recus: Ligne[] = []
let tickets: Ligne[] = []
const appeler = async (corps: Ligne, secret = 'secret-test') => {
    const r = await POST(new NextRequest('http://localhost/api/notifications/push', {
        method: 'POST', body: JSON.stringify(corps), headers: { 'x-push-secret': secret },
    }))
    return { statut: r.status, corps: await r.json() as Ligne }
}

beforeEach(() => {
    base.client_profiles = [{ id: 'awa', push_token: JETON }, { id: 'sans-app', push_token: null }]
    base.notifications = [
        { id: 1, user_id: 'awa', is_read: false }, { id: 2, user_id: 'awa', is_read: false },
        { id: 3, user_id: 'awa', is_read: true }, { id: 4, user_id: 'autre', is_read: false },
    ]
    recus = []
    tickets = [{ status: 'ok', id: 't1' }]
    vi.stubGlobal('fetch', async (_url: string, init: { body: string }) => {
        recus.push(...JSON.parse(init.body) as Ligne[])
        return new Response(JSON.stringify({ data: tickets }), { status: 200 })
    })
})

describe('alerte envoyée au téléphone', () => {
    it('porte la cible, le canal, le bouton Répondre et le nombre de non lues', async () => {
        const r = await appeler({
            user_id: 'awa', title: 'Message de l’équipe RGB', body: 'Bonjour Awa', type: 'message', id: 'n1',
            data: { conversation_id: 'c1', message_id: 'm1' },
        })
        expect(r).toEqual({ statut: 200, corps: { ok: true, sent: 1 } })
        expect(recus).toHaveLength(1)
        expect(recus[0]).toMatchObject({
            to: JETON, channelId: 'messages', categoryId: 'message', badge: 2,
            data: { conversation_id: 'c1', message_id: 'm1', type: 'message', id: 'n1' },
        })
    })

    it('ne propose « Répondre » que sur un message', async () => {
        await appeler({ user_id: 'awa', title: 'Facture à régler', body: '…', type: 'facture', data: { document_id: 'd1' } })
        expect(recus[0]).toMatchObject({ channelId: 'paiements', data: { document_id: 'd1', type: 'facture' } })
        expect(recus[0]).not.toHaveProperty('categoryId')
    })

    it('la cible ne peut pas remplacer le type ni l’identifiant de l’alerte', async () => {
        await appeler({ user_id: 'awa', title: 't', body: 'b', type: 'dossier', id: 'n9', data: { type: 'message', id: 'faux', dossier_id: 'd' } })
        expect(recus[0].data).toEqual({ dossier_id: 'd', type: 'dossier', id: 'n9' })
    })

    it('accepte une alerte sans cible (anciennes alertes)', async () => {
        const r = await appeler({ user_id: 'awa', title: 't', body: 'b', data: null })
        expect(r.corps.sent).toBe(1)
        expect(recus[0]).toMatchObject({ channelId: 'default', data: { type: 'general', id: null } })
    })

    it('oublie le jeton d’un téléphone où l’app n’est plus installée', async () => {
        tickets = [{ status: 'error', message: 'x', details: { error: 'DeviceNotRegistered' } }]
        const r = await appeler({ user_id: 'awa', title: 't', body: 'b' })
        expect(r.corps.sent).toBe(0)
        expect(base.client_profiles[0].push_token).toBeNull()
    })

    it('garde le jeton quand Expo refuse pour une autre raison, sans compter l’envoi', async () => {
        tickets = [{ status: 'error', message: 'trop de messages', details: { error: 'MessageRateExceeded' } }]
        const r = await appeler({ user_id: 'awa', title: 't', body: 'b' })
        expect(r.corps.sent).toBe(0)
        expect(base.client_profiles[0].push_token).toBe(JETON)
    })

    it('n’envoie rien sans téléphone, et refuse un mauvais secret', async () => {
        expect((await appeler({ user_id: 'sans-app', title: 't', body: 'b' })).corps).toMatchObject({ sent: 0, reason: 'no_token' })
        expect((await appeler({ user_id: 'awa', title: 't', body: 'b' }, 'autre')).statut).toBe(401)
        expect(recus).toHaveLength(0)
    })
})
