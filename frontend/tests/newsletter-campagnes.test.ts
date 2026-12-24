// ══════════════════════════════════════════════════════════════
// Campagnes de la newsletter envoyées par l'équipe (api/agent/newsletter/campagnes).
// Base et messagerie simulées, aucun réseau, aucun .env.
// ══════════════════════════════════════════════════════════════
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

interface Mail { to: string; subject: string; html: string; context?: string }
const etat = vi.hoisted(() => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://exemple.supabase.co'
    process.env.SUPABASE_SERVICE_ROLE_KEY = 'cle-service-test'
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'cle-anon-test'
    return {
        role: null as string | null, panne: false, refuses: [] as string[], mails: [] as Mail[],
        tables: {} as Record<string, Record<string, unknown>[]>,
    }
})

function table(nom: string) {
    let lignes = etat.tables[nom] || []
    const q = {
        select: () => q, order: () => q, limit: () => q,
        eq: (c: string, v: unknown) => { lignes = lignes.filter(l => l[c] === v); return q },
        insert: (l: Record<string, unknown>) => { etat.tables[nom].push(l); return q },
        maybeSingle: async () => ({ data: etat.role ? { role: etat.role, full_name: 'Awa Test' } : null, error: null }),
        then: (ok: (v: unknown) => unknown) => Promise.resolve(etat.panne ? { data: null, count: null, error: { message: 'base indisponible' } } : { data: lignes, count: lignes.length, error: null }).then(ok),
    }
    return q
}
const client = () => ({ from: table, auth: { getUser: async () => ({ data: { user: etat.role ? { id: 'u-1' } : null }, error: null }) } })
vi.mock('@supabase/supabase-js', () => ({ createClient: () => client() }))
vi.mock('@supabase/ssr', () => ({ createServerClient: () => client() }))
vi.mock('@/lib/email', () => ({ sendEmail: async (m: Mail) => { etat.mails.push(m); return { success: !etat.refuses.includes(m.to) } } }))
vi.stubGlobal('fetch', async () => { throw new Error('réseau interdit dans ce test') })

import { GET, POST } from '@/app/api/agent/newsletter/campagnes/route'

const URL_API = 'https://exemple.test/api/agent/newsletter/campagnes'
const envoyer = async (corps: unknown) => {
    const r = await POST(new NextRequest(URL_API, { method: 'POST', body: JSON.stringify(corps) }))
    return { statut: r.status, corps: await r.json() }
}
const abonne = (n: number, status = 'active') => ({ email: `p${n}@exemple.com`, status, unsubscribe_token: `jeton-${n}` })
const bon = { subject: 'Nouvelles', html: 'Bonjour' }

beforeEach(() => {
    etat.role = 'agent'; etat.panne = false; etat.refuses = []; etat.mails = []
    etat.tables = { newsletter_subscribers: [abonne(1), abonne(2), abonne(3, 'unsubscribed')], newsletter_campaigns: [], user_profiles: [] }
})

describe('accès', () => {
    it.each([[null, 401], ['client', 403], ['inconnu', 403]])('rôle %s : %i, aucun e-mail, historique fermé', async (role, code) => {
        etat.role = role
        expect((await envoyer(bon)).statut).toBe(code)
        expect((await GET(new NextRequest(URL_API))).status).toBe(code)
        expect(etat.mails).toEqual([])
        expect(etat.tables.newsletter_campaigns).toEqual([])
    })
    it.each(['agent', 'admin', 'super_admin', 'superadmin'])('rôle %s : envoi accepté', async role => {
        etat.role = role
        expect((await envoyer(bon)).corps).toMatchObject({ sent: 2, failed: 0, recipients: 2, status: 'sent' })
    })
})

describe('envoi', () => {
    it('seuls les abonnés actifs reçoivent, chacun avec son lien de désinscription', async () => {
        await envoyer(bon)
        expect(etat.mails.map(m => m.to)).toEqual(['p1@exemple.com', 'p2@exemple.com'])
        etat.mails.forEach((m, i) => expect(m.html).toContain(`/api/newsletter/unsubscribe?token=jeton-${i + 1}"`))
    })
    it('l’historique garde qui a envoyé', async () => {
        await envoyer(bon)
        expect(etat.tables.newsletter_campaigns).toEqual([expect.objectContaining({ subject: 'Nouvelles', status: 'sent', sent_by: 'u-1', sent_by_nom: 'Awa Test', recipient_count: 2, sent_count: 2 })])
    })
    it('un refus de la messagerie : campagne « en partie », jamais « envoyée »', async () => {
        etat.refuses = ['p2@exemple.com']
        expect((await envoyer(bon)).corps).toMatchObject({ sent: 1, failed: 1, status: 'partial' })
    })
    it('texte simple : paragraphes et retours à la ligne gardés, signes échappés', async () => {
        await envoyer({ subject: 'S', html: 'Bonjour,\r\n\r\nPrix < 5 & plus\r\nÀ bientôt' })
        expect(etat.mails[0].html).toContain('<p style="margin:0 0 16px">Bonjour,</p><p style="margin:0 0 16px">Prix &lt; 5 &amp; plus<br>À bientôt</p>')
    })
    it('contenu HTML : envoyé tel quel', async () => {
        await envoyer({ subject: 'S', html: '<h2>Titre</h2>\n\n<p>Texte</p>' })
        expect(etat.mails[0].html).toContain('<h2>Titre</h2>\n\n<p>Texte</p>')
    })
    it('sujet ou contenu vide, corps illisible, aucun abonné actif : 400, aucun e-mail', async () => {
        for (const c of [{}, { subject: 'S' }, { subject: 'S', html: ' \n ' }, { subject: ' ', html: 'x' }]) expect((await envoyer(c)).statut).toBe(400)
        expect((await POST(new NextRequest(URL_API, { method: 'POST', body: '{' }))).status).toBe(400)
        etat.tables.newsletter_subscribers = [abonne(3, 'unsubscribed')]
        expect((await envoyer(bon)).statut).toBe(400)
        expect(etat.mails).toEqual([])
    })
})

describe('suivi', () => {
    it('rend les comptes et les campagnes', async () => {
        await envoyer(bon)
        expect(await (await GET(new NextRequest(URL_API))).json()).toMatchObject({ activeSubscribers: 2, totalSubscribers: 3, totalCampaigns: 1, campaigns: [{ subject: 'Nouvelles' }] })
    })
    it('base en panne : 500, jamais un faux zéro', async () => {
        etat.panne = true
        expect((await GET(new NextRequest(URL_API))).status).toBe(500)
    })
})
