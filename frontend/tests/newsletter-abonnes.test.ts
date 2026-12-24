// ══════════════════════════════════════════════════════════════
// Abonnés ajoutés à la main par l'équipe (api/agent/newsletter).
// Base simulée, aucun réseau, aucun .env.
// ══════════════════════════════════════════════════════════════
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

interface Abonne { id: string; email: string; status: string; source: string; subscribed_at: string }
const etat = vi.hoisted(() => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://exemple.supabase.co'
    process.env.SUPABASE_SERVICE_ROLE_KEY = 'cle-service-test'
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'cle-anon-test'
    return { role: null as string | null, abonnes: [] as Abonne[], panne: false }
})

function table(nom: string) {
    let lignes: Partial<Abonne>[] = nom === 'newsletter_subscribers' ? [...etat.abonnes].sort((a, b) => (a.id < b.id ? -1 : 1)) : []
    let limite = Infinity
    let error: { message: string } | null = null
    const q = {
        select: () => q,
        order: () => q,
        limit: (n: number) => { limite = n; return q },
        gt: (_c: string, v: string) => { lignes = lignes.filter(l => l.id! > v); return q },
        eq: () => q,
        neq: (c: 'status', v: string) => { lignes = lignes.filter(l => l[c] !== v); return q },
        in: (c: 'email', v: string[]) => { expect(v.length).toBeLessThanOrEqual(100); lignes = lignes.filter(l => v.includes(l[c]!)); return q },
        // Comme PostgREST : sans `ignoreDuplicates`, la ligne existante serait écrasée ; avec, elle n'est ni touchée ni rendue.
        upsert: (nouvelles: Omit<Abonne, 'id' | 'subscribed_at'>[], o: { onConflict: string; ignoreDuplicates?: boolean }) => {
            expect(o.onConflict).toBe('email')
            if (etat.panne) { error = { message: 'base indisponible' }; return q }
            lignes = []
            for (const n of nouvelles) {
                const la = etat.abonnes.find(a => a.email === n.email)
                if (la) { if (!o.ignoreDuplicates) { Object.assign(la, n); lignes.push(la) } continue }
                const l = { id: `id-${String(etat.abonnes.length).padStart(5, '0')}`, subscribed_at: '2026-12-24T12:00:00Z', ...n }
                etat.abonnes.push(l); lignes.push(l)
            }
            return q
        },
        maybeSingle: async () => ({ data: etat.role ? { role: etat.role, full_name: 'Awa Test' } : null, error: null }),
        then: (ok: (v: unknown) => unknown) => Promise.resolve({ data: error ? null : lignes.slice(0, limite), error }).then(ok),
    }
    return q
}
const client = () => ({ from: table, auth: { getUser: async () => ({ data: { user: etat.role ? { id: 'u-1' } : null }, error: null }) } })
vi.mock('@supabase/supabase-js', () => ({ createClient: () => client() }))
vi.mock('@supabase/ssr', () => ({ createServerClient: () => client() }))
vi.stubGlobal('fetch', async () => { throw new Error('réseau interdit dans ce test') })

import { GET, POST } from '@/app/api/agent/newsletter/route'
import { lireAdresses } from '@/lib/newsletter'

const URL_API = 'https://exemple.test/api/agent/newsletter'
const ajouter = async (corps: unknown) => {
    const r = await POST(new NextRequest(URL_API, { method: 'POST', body: JSON.stringify(corps) }))
    return { statut: r.status, corps: await r.json() }
}
const deja = (email: string, status = 'active'): Abonne => ({ id: `id-${String(etat.abonnes.length).padStart(5, '0')}`, email, status, source: 'site', subscribed_at: '2026-06-01T00:00:00Z' })

beforeEach(() => { etat.role = 'agent'; etat.abonnes = []; etat.panne = false })

describe('lecture des adresses collées', () => {
    it('lignes, virgules, points-virgules, « Nom <adresse> », tableur, mailto', () => {
        expect(lireAdresses('Awa@Exemple.com, koffi@exemple.bj;ruth@exemple.fr\nJean Dupont <jean.dupont@mail.exemple.com>\nMariam\tmariam+rgb@exemple.com\nmailto:info@exemple.org.'))
            .toEqual({ valides: ['awa@exemple.com', 'koffi@exemple.bj', 'ruth@exemple.fr', 'jean.dupont@mail.exemple.com', 'mariam+rgb@exemple.com', 'info@exemple.org'], invalides: [] })
    })
    it('un doublon ne compte qu’une fois, quelle que soit la casse', () => {
        expect(lireAdresses('a@b.com A@B.COM a@b.com').valides).toEqual(['a@b.com'])
    })
    it.each(['awa@', '@exemple.com', 'awa@exemple', 'awa@@exemple.com', 'awa..k@exemple.com', 'awa@-exemple.com', 'awa@exemple-.com', 'é@exemple.com', 'awa.exemple.com', `${'a'.repeat(250)}@b.com`])('refusée et signalée : %s', a => {
        expect(lireAdresses(a)).toEqual({ valides: [], invalides: [a] })
    })
    it('texte vide ou noms seuls : rien', () => {
        expect(lireAdresses(' \n Jean Dupont , ')).toEqual({ valides: [], invalides: [] })
    })
})

describe('accès', () => {
    it.each([[null, 401], ['client', 403], ['inconnu', 403]])('rôle %s : %i, rien écrit, liste fermée', async (role, code) => {
        etat.role = role
        expect((await ajouter({ adresses: 'a@b.com', accord: true })).statut).toBe(code)
        expect((await GET(new NextRequest(URL_API))).status).toBe(code)
        expect(etat.abonnes).toEqual([])
    })
    it.each(['agent', 'admin', 'super_admin', 'superadmin'])('rôle %s : ajout accepté', async role => {
        etat.role = role
        expect((await ajouter({ adresses: 'a@b.com', accord: true })).statut).toBe(200)
        expect(etat.abonnes).toHaveLength(1)
    })
})

describe('ajout', () => {
    it('la fiche garde qui a ajouté la personne', async () => {
        await ajouter({ adresses: 'a@b.com', accord: true })
        expect(etat.abonnes[0]).toMatchObject({ email: 'a@b.com', status: 'active', source: 'Ajout manuel, Awa Test' })
    })
    it('sans l’accord des personnes : refus, rien écrit', async () => {
        for (const accord of [undefined, false, 'true', 1]) expect((await ajouter({ adresses: 'a@b.com', accord })).statut).toBe(400)
        expect(etat.abonnes).toEqual([])
    })
    it('une personne désabonnée reste désabonnée ; un abonné garde son origine', async () => {
        etat.abonnes.push(deja('la@b.com')); etat.abonnes.push(deja('partie@b.com', 'unsubscribed'))
        const { statut, corps } = await ajouter({ adresses: 'neuve@b.com la@b.com partie@b.com rate@', accord: true })
        expect(statut).toBe(200)
        expect(corps).toEqual({ ajoutees: ['neuve@b.com'], dejaInscrites: ['la@b.com'], desabonnees: ['partie@b.com'], invalides: ['rate@'] })
        expect(etat.abonnes.map(a => [a.email, a.status, a.source])).toEqual([
            ['la@b.com', 'active', 'site'], ['partie@b.com', 'unsubscribed', 'site'], ['neuve@b.com', 'active', 'Ajout manuel, Awa Test'],
        ])
    })
    it('500 adresses passent, 501 sont refusées en bloc', async () => {
        const liste = (n: number) => Array.from({ length: n }, (_, i) => `p${i}@exemple.com`).join('\n')
        expect((await ajouter({ adresses: liste(501), accord: true })).statut).toBe(400)
        expect(etat.abonnes).toHaveLength(0)
        expect((await ajouter({ adresses: liste(500), accord: true })).corps.ajoutees).toHaveLength(500)
        expect((await ajouter({ adresses: liste(500), accord: true })).corps).toMatchObject({ ajoutees: [], desabonnees: [] })
        expect(etat.abonnes).toHaveLength(500)
    })
    it('corps illisible, vide ou sans adresse valide : 400', async () => {
        expect((await POST(new NextRequest(URL_API, { method: 'POST', body: '{' }))).status).toBe(400)
        for (const adresses of [undefined, 7, '', 'Jean Dupont', 'rate@']) expect((await ajouter({ adresses, accord: true })).statut).toBe(400)
    })
    it('base en panne : 500 dit clairement, aucun faux succès', async () => {
        etat.panne = true
        const { statut, corps } = await ajouter({ adresses: 'a@b.com', accord: true })
        expect(statut).toBe(500)
        expect(corps.error).toMatch(/rien n’a été enregistré/)
    })
})

describe('liste', () => {
    it('rend tous les abonnés, au-delà de 1 000', async () => {
        for (let i = 0; i < 1203; i++) etat.abonnes.push(deja(`p${i}@exemple.com`))
        const { abonnes } = await (await GET(new NextRequest(URL_API))).json()
        expect(abonnes).toHaveLength(1203)
    })
})
