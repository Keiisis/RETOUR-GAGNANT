// ══════════════════════════════════════════════════════════════
//  TESTS — EFFACEMENT RGPD : LE COMPTE DE CONNEXION PART AUSSI
//
//  Défaut corrigé : le site et l'administration anonymisaient les données
//  mais laissaient le compte Supabase Auth ; la personne « effacée » pouvait
//  encore se connecter. Règles vérifiées ici :
//    · compte client supprimé, compte de l'équipe jamais ;
//    · compte cherché AVANT l'anonymisation (le profil sert à le trouver) ;
//    · facture d'un mois clos : suppression impossible, compte désactivé ;
//    · un échec se dit, il ne passe pas pour un succès.
//
//  Aucune base, aucun réseau réels : Supabase est une base en mémoire.
// ══════════════════════════════════════════════════════════════
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest, NextResponse } from 'next/server'

const etat = vi.hoisted(() => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://exemple.supabase.co'
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'cle-anon-test'
    process.env.SUPABASE_SERVICE_ROLE_KEY = 'cle-service-test'
    process.env.RGPD_TOKEN_SECRET = 'secret-test'
    return {
        tables: {} as Record<string, Record<string, unknown>[]>,
        comptes: [] as { id: string; email: string; ferme?: boolean }[],
        pannes: new Set<string>(),
        moisClos: false,
        suppressions: [] as [string, boolean][],
        admin: true,
    }
})

const motifVersRegex = (m: string) => new RegExp('^' + m.replace(/\\(.)/g, '$1').replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '$', 'i')

vi.mock('@supabase/supabase-js', () => ({
    createClient: () => ({
        from(table: string) {
            const filtres: ((l: Record<string, unknown>) => boolean)[] = []
            let action: 'lire' | 'supprimer' | 'modifier' | 'ajouter' = 'lire'
            let valeurs: Record<string, unknown> = {}
            let unique = false
            const executer = () => {
                if (etat.pannes.has(table)) return { data: null, error: { message: `panne ${table}` } }
                const lignes = etat.tables[table]
                if (action === 'ajouter') { (etat.tables[table] ??= []).push(valeurs); return { data: null, error: null } }
                if (!lignes) return { data: null, error: { message: 'table absente' } }
                const vus = lignes.filter(l => filtres.every(f => f(l)))
                if (action !== 'lire' && table === 'documents_financiers' && etat.moisClos && vus.length) {
                    return { data: null, error: { message: 'Periode comptable 2026-07 cloturee' } }
                }
                if (action === 'supprimer') etat.tables[table] = lignes.filter(l => !vus.includes(l))
                if (action === 'modifier') vus.forEach(l => Object.assign(l, valeurs))
                return { data: unique ? (vus[0] ?? null) : vus.map(l => ({ ...l })), error: null }
            }
            const q = {
                select: () => q, limit: () => q, order: () => q,
                is: (c: string, v: unknown) => { filtres.push(l => (l[c] ?? null) === v); return q },
                delete: () => { action = 'supprimer'; return q },
                update: (v: Record<string, unknown>) => { action = 'modifier'; valeurs = v; return q },
                insert: (v: Record<string, unknown>) => { action = 'ajouter'; valeurs = v; return q },
                eq: (c: string, v: unknown) => { filtres.push(l => l[c] === v); return q },
                ilike: (c: string, m: string) => { filtres.push(l => motifVersRegex(m).test(String(l[c] ?? ''))); return q },
                maybeSingle: () => { unique = true; return q },
                then: (ok: (r: unknown) => unknown, ko?: (e: unknown) => unknown) => Promise.resolve().then(executer).then(ok, ko),
            }
            return q
        },
        auth: {
            admin: {
                getUserById: async (id: string) => ({ data: { user: etat.comptes.find(c => c.id === id) ?? null }, error: null }),
                listUsers: async () => etat.pannes.has('auth')
                    ? { data: null, error: new Error('panne auth') }
                    : { data: { users: etat.comptes }, error: null },
                deleteUser: async (id: string, douce = false) => {
                    etat.suppressions.push([id, douce])
                    if (etat.pannes.has('suppression')) return { error: { message: 'panne suppression' } }
                    const lie = (etat.tables.documents_financiers ?? []).some(d => d.client_id === id)
                    if (!douce && lie) return { error: { message: 'Database error deleting user' } }
                    if (douce) Object.assign(etat.comptes.find(c => c.id === id)!, { email: 'x', ferme: true })
                    else etat.comptes = etat.comptes.filter(c => c.id !== id)
                    return { error: null }
                },
            },
        },
    }),
}))
vi.mock('@/lib/api-auth', () => ({
    verifyApiAuth: async () => etat.admin
        ? { authenticated: true, userId: 'patron', role: 'admin' }
        : { authenticated: false, error: NextResponse.json({ error: 'Accès non autorisé' }, { status: 403 }) },
}))
vi.mock('@/lib/mobile-auth', () => ({
    getMobileUserId: async () => 'awa',
    refusMobile: () => NextResponse.json({ error: 'refus' }, { status: 401 }),
}))
vi.mock('@/lib/rgpd/token', () => ({ verifyRgpdToken: (t: string) => t.startsWith('ok:') ? { email: t.slice(3) } : null }))

import { POST as effacerSite } from '@/app/api/rgpd/delete/route'
import { POST as effacerApp } from '@/app/api/mobile/account/delete/route'
import { empreinteCodeSuppression } from '@/lib/suppression-compte'
import { GET as apercuAdmin, POST as effacerAdmin } from '@/app/api/admin/rgpd/route'

const requete = (url: string, corps: unknown) => new NextRequest(`https://exemple.test${url}`, { method: 'POST', body: JSON.stringify(corps) })
const parcours = {
    site: (email: string) => effacerSite(requete('/api/rgpd/delete', { token: `ok:${email}` })),
    admin: (email: string) => effacerAdmin(requete('/api/admin/rgpd', { email, confirm: true })),
}
const ids = () => etat.comptes.map(c => c.id)

beforeEach(() => {
    etat.pannes.clear(); etat.moisClos = false; etat.suppressions = []; etat.admin = true
    etat.comptes = [
        { id: 'awa', email: 'awa@exemple.test' }, { id: 'agent', email: 'agent@exemple.test' }, { id: 'autre', email: 'autre@exemple.test' },
    ]
    etat.tables = {
        client_profiles: [{ id: 'awa', email: 'awa@exemple.test', nom: 'Awa' }, { id: 'autre', email: 'autre@exemple.test', nom: 'Autre' }],
        user_profiles: [{ id: 'agent', role: 'agent' }],
        trees: [{ id: 't1', user_id: 'awa' }, { id: 't2', user_id: 'autre' }],
        account_deletion_codes: [{ id: 'c1', user_id: 'awa', code_hash: empreinteCodeSuppression('123456'), expires_at: new Date(Date.now() + 60_000).toISOString(), attempts: 0, used_at: null }],
        documents_financiers: [], messages: [{ id: 'm1', email: 'awa@exemple.test' }], security_logs: [],
    }
})

describe.each(['site', 'admin'] as const)('effacement depuis le parcours %s', nom => {
    const effacer = parcours[nom]

    it('supprime le compte du client, et lui seul', async () => {
        const r = await effacer('awa@exemple.test')
        expect(r.status).toBe(200)
        expect((await r.json()).report['Compte de connexion']).toBe('supprimé (1)')
        expect(ids()).toEqual(['agent', 'autre'])
        expect(etat.tables.messages).toEqual([])
    })

    it('retrouve le compte même si le profil a déjà été anonymisé', async () => {
        etat.tables.client_profiles[0].email = '[supprimé : RGPD]'
        expect((await effacer('awa@exemple.test')).status).toBe(200)
        expect(ids()).toEqual(['agent', 'autre'])
    })

    it.each(['agent', 'admin', 'super_admin', 'ceo', 'role-inconnu', null])('ne supprime jamais un compte de l’équipe (rôle %s)', async role => {
        etat.tables.user_profiles = [{ id: 'agent', role }]
        const r = await effacer('agent@exemple.test')
        expect(r.status).toBe(200)
        expect((await r.json()).report['Compte de connexion']).toContain('conservé')
        expect(etat.suppressions).toEqual([])
    })

    it('supprime un compte dont le rôle enregistré est « client »', async () => {
        etat.tables.user_profiles.push({ id: 'awa', role: 'client' })
        await effacer('awa@exemple.test')
        expect(ids()).toEqual(['agent', 'autre'])
        expect(etat.tables.user_profiles.map(p => p.id)).toEqual(['agent'])
    })

    it('facture d’un mois ouvert : détachée, puis compte supprimé', async () => {
        etat.tables.documents_financiers = [{ id: 'f1', client_id: 'awa', client_email: 'awa@exemple.test', total: 100 }]
        await effacer('awa@exemple.test')
        expect(ids()).toEqual(['agent', 'autre'])
        expect(etat.tables.documents_financiers[0]).toMatchObject({ client_id: null, total: 100 })
    })

    it('facture d’un mois clos : intacte, compte désactivé sans retour', async () => {
        etat.moisClos = true
        etat.tables.documents_financiers = [{ id: 'f1', client_id: 'awa', client_email: 'awa@exemple.test', total: 100 }]
        const r = await effacer('awa@exemple.test')
        expect(r.status).toBe(200)
        expect(etat.suppressions).toEqual([['awa', false], ['awa', true]])
        expect(etat.comptes.find(c => c.id === 'awa')).toMatchObject({ ferme: true })
        expect(etat.tables.trees.map(t => t.id)).toEqual(['t2'])
        expect(etat.tables.documents_financiers[0]).toMatchObject({ client_id: 'awa', total: 100 })
    })

    it('dit l’échec si le compte n’a pas pu être fermé, et le journalise', async () => {
        etat.pannes.add('suppression')
        const r = await effacer('awa@exemple.test')
        expect(r.status).toBe(500)
        expect((await r.json()).success).toBeUndefined()
        expect(JSON.stringify(etat.tables.security_logs)).toContain('échec')
    })

    it.each(['auth', 'user_profiles'])('n’efface rien si la vérification du compte échoue (%s)', async panne => {
        if (panne === 'auth') etat.tables.client_profiles = []
        etat.pannes.add(panne)
        const r = await effacer('awa@exemple.test')
        expect(r.status).toBe(500)
        expect(etat.tables.messages).toHaveLength(1)
        expect(etat.suppressions).toEqual([])
    })

    it('personne sans compte : données effacées, aucune erreur', async () => {
        etat.comptes = etat.comptes.filter(c => c.id !== 'awa')
        etat.tables.client_profiles = []
        expect((await effacer('awa@exemple.test')).status).toBe(200)
        expect(etat.tables.messages).toEqual([])
    })

    it('un profil portant l’adresse d’un autre ne fait pas supprimer le mauvais compte', async () => {
        etat.tables.client_profiles[1].email = 'awa@exemple.test'
        await effacer('awa@exemple.test')
        expect(ids()).toEqual(['agent', 'autre'])
    })
})

describe('suppression depuis l’application', () => {
    const effacer = () => effacerApp(requete('/api/mobile/account/delete', { code: '123456' }))

    it.each([false, true])('une facture ne bloque plus la suppression (mois clos : %s)', async clos => {
        etat.moisClos = clos
        etat.tables.documents_financiers = [{ id: 'f1', client_id: 'awa', client_email: 'awa@exemple.test', total: 100 }]
        expect((await effacer()).status).toBe(200)
        const reste = etat.comptes.find(c => c.id === 'awa')
        expect(clos ? reste?.ferme : reste).toBe(clos ? true : undefined)
        expect(etat.tables.documents_financiers[0]).toMatchObject({ total: 100 })
        expect(ids()).toEqual(expect.arrayContaining(['agent', 'autre']))
    })

    it('dit l’échec si le compte n’a pas pu être fermé', async () => {
        etat.pannes.add('suppression')
        expect((await effacer()).status).toBe(500)
    })
})

describe('accès', () => {
    it('jeton invalide ou admin refusé : rien n’est touché', async () => {
        etat.admin = false
        expect((await effacerSite(requete('/api/rgpd/delete', { token: 'faux' }))).status).toBe(401)
        expect((await parcours.admin('awa@exemple.test')).status).toBe(403)
        expect(ids()).toHaveLength(3)
    })

    it('l’aperçu montre un compte resté après un ancien effacement', async () => {
        etat.tables.client_profiles = []; etat.tables.messages = []
        const r = await apercuAdmin(new NextRequest('https://exemple.test/api/admin/rgpd?email=awa@exemple.test'))
        const j = await r.json()
        expect(j.found).toBe(true)
        expect(j.sections.map((s: { label: string }) => s.label)).toEqual(['Compte de connexion'])
    })
})
