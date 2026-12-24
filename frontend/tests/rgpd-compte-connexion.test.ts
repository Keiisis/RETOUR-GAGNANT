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
        fichiers: {} as Record<string, string[]>,
        contenus: {} as Record<string, string>,
        purge: '',
        moisClos: false,
        plafond: 1000,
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
            let tri = ''
            let max = Infinity
            const executer = () => {
                if (etat.pannes.has(table)) return { data: null, error: { message: `panne ${table}` } }
                const lignes = etat.tables[table]
                if (action === 'ajouter') { (etat.tables[table] ??= []).push(valeurs); return { data: null, error: null } }
                if (!lignes) return { data: null, error: { code: '42P01', message: 'table absente' } }
                const vus = lignes.filter(l => filtres.every(f => f(l)))
                // Journal d'audit d'avant la migration 20261223 : il refuse toute écriture sur un arbre.
                if (action !== 'lire' && table === 'trees' && etat.pannes.has('journal-arbre') && vus.length) {
                    return { data: null, error: { code: '42703', message: 'record "old" has no field "tree_id"' } }
                }
                if (tri) vus.sort((a, b) => String(a[tri]) < String(b[tri]) ? -1 : 1)
                if (action !== 'lire' && table === 'documents_financiers' && etat.moisClos && vus.length) {
                    return { data: null, error: { message: 'Periode comptable 2026-07 cloturee' } }
                }
                if (action === 'supprimer') etat.tables[table] = lignes.filter(l => !vus.includes(l))
                if (action === 'modifier') vus.forEach(l => Object.assign(l, valeurs))
                return { data: unique ? (vus[0] ?? null) : vus.slice(0, Math.min(max, etat.plafond)).map(l => ({ ...l })), error: null }
            }
            const q = {
                select: () => q,
                limit: (n: number) => { max = n; return q },
                order: (c: string) => { tri = c; return q },
                gt: (c: string, v: unknown) => { filtres.push(l => String(l[c]) > String(v)); return q },
                is: (c: string, v: unknown) => { filtres.push(l => (l[c] ?? null) === v); return q },
                delete: () => { action = 'supprimer'; return q },
                update: (v: Record<string, unknown>) => { action = 'modifier'; valeurs = v; return q },
                insert: (v: Record<string, unknown>) => { action = 'ajouter'; valeurs = v; return q },
                // Fidèle à postgrest-js : un guillemet non échappé casse tout le filtre.
                in: (c: string, v: unknown[]) => { filtres.push(l => !v.some(x => String(x).includes('"')) && v.includes(l[c])); return q },
                not: (c: string) => { filtres.push(l => l[c] != null); return q },
                eq: (c: string, v: unknown) => { filtres.push(l => l[c] === v); return q },
                ilike: (c: string, m: string) => { filtres.push(l => motifVersRegex(m).test(String(l[c] ?? ''))); return q },
                maybeSingle: () => { unique = true; return q },
                then: (ok: (r: unknown) => unknown, ko?: (e: unknown) => unknown) => Promise.resolve().then(executer).then(ok, ko),
            }
            return q
        },
        storage: {
            from: (bucket: string) => ({
                list: async (dossier: string, { search = '', offset = 0, limit = 100 }: { search?: string; offset?: number; limit?: number } = {}) => {
                    if (etat.pannes.has('stockage-lecture')) return { data: null, error: { message: 'panne stockage' } }
                    const base = dossier ? dossier + '/' : ''
                    const noms = new Map<string, string | null>()
                    for (const c of etat.fichiers[bucket] ?? []) {
                        if (!c.startsWith(base + search)) continue
                        const [nom, ...suite] = c.slice(base.length).split('/')
                        noms.set(nom, suite.length ? null : c)
                    }
                    return { data: [...noms].slice(offset, offset + limit).map(([name, id]) => ({ name, id })), error: null }
                },
                download: async (c: string) => {
                    // Fidèle à storage-js : message illisible, seul le code d'origine renseigne.
                    const refus = (status: number) => ({ data: null, error: { message: '{}', originalError: { status } } })
                    if (etat.pannes.has('telechargement')) return refus(500)
                    if (c === etat.purge) { etat.fichiers[bucket] = etat.fichiers[bucket].filter(f => f !== c); return refus(400) }
                    return { data: new Blob([etat.contenus[c] ?? '{}']), error: null }
                },
                move: async (de: string, vers: string) => {
                    etat.fichiers[bucket] = (etat.fichiers[bucket] ?? []).map(c => c === de ? vers : c)
                    return { data: {}, error: null }
                },
                remove: async (chemins: string[]) => {
                    if (chemins.some(c => c.length > 1024)) return { data: null, error: { message: 'chemin refusé' } }
                    if (etat.pannes.has('stockage')) return { data: null, error: { message: 'panne stockage' } }
                    const vus = (etat.fichiers[bucket] ?? []).filter(c => chemins.includes(c))
                    etat.fichiers[bucket] = (etat.fichiers[bucket] ?? []).filter(c => !chemins.includes(c))
                    return { data: vus.map(name => ({ name })), error: null }
                },
            }),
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
                    else {
                        // ON DELETE CASCADE du schéma : l'arbre emporte son contenu, et chaque saisie suit son auteur.
                        const arbres = (etat.tables.trees ?? []).filter(t => t.user_id === id).map(t => t.id)
                        if (arbres.length && etat.pannes.has('journal-arbre')) return { error: { message: 'Database error deleting user' } }
                        etat.tables.trees = (etat.tables.trees ?? []).filter(t => t.user_id !== id)
                        for (const t of ['persons', 'genealogy_documents']) {
                            if (etat.tables[t]) etat.tables[t] = etat.tables[t].filter(l => l.user_id !== id && !arbres.includes(l.tree_id))
                        }
                        etat.comptes = etat.comptes.filter(c => c.id !== id)
                    }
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
import { mettreALaCorbeille } from '@/lib/nationality-corbeille'
import { createClient } from '@supabase/supabase-js'
import { empreinteCodeSuppression } from '@/lib/suppression-compte'
import { GET as apercuAdmin, POST as effacerAdmin } from '@/app/api/admin/rgpd/route'

const requete = (url: string, corps: unknown) => new NextRequest(`https://exemple.test${url}`, { method: 'POST', body: JSON.stringify(corps) })
const parcours = {
    site: (email: string) => effacerSite(requete('/api/rgpd/delete', { token: `ok:${email}` })),
    admin: (email: string) => effacerAdmin(requete('/api/admin/rgpd', { email, confirm: true })),
}
const ids = () => etat.comptes.map(c => c.id)

beforeEach(() => {
    etat.pannes.clear(); etat.moisClos = false; etat.plafond = 1000; etat.suppressions = []; etat.admin = true; etat.fichiers = {}; etat.contenus = {}; etat.purge = ''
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

describe.each(['site', 'admin', 'app'] as const)('fichiers envoyés, parcours %s', nom => {
    const effacer = nom === 'app'
        ? () => effacerApp(requete('/api/mobile/account/delete', { code: '123456' }))
        : () => parcours[nom]('awa@exemple.test')
    const AUTRUI = {
        'client-documents': ['autre/d9/acte.pdf', 'autre@exemple.test/1_passeport.pdf'],
        nationality_documents: ['nat-autre-1/passeport_0.pdf', 'corbeille/2026-12-01/nat-autre-1/ancien.pdf', 'brouillons/abc.json'],
        'genealogia-docs': ['agent/t2/acte.pdf'], 'genealogia-avatars': ['agent/t2/avatar_1.jpg'],
        'dossier-documents': ['autre/d9/acte.pdf'], avatars: ['autre/avatar.jpg'],
        'justificatifs-compta': ['2026/facture-awa.pdf'], sauvegardes: ['clients/awa.zip', 'manifeste.json'],
        'messages-vocaux': ['m9/du-client.m4a', 'm9/de-l-equipe.webm'],
    }
    const A_ELLE = {
        'client-documents': ['awa/d1/passeport.pdf', 'awa@exemple.test/1_acte.pdf', 'awa@exemple.test/suivi/RG-1/identite_1.pdf', 'recap/R-1/1_arbre.pdf'],
        nationality_documents: ['nat-awa-1/passeport_0.pdf', 'nat-awa-2/jamais-envoye.pdf', 'nat-1700-abc/naissance_0.pdf', 'corbeille/2026-12-01/nat-1700-abc/ancien.pdf', 'corbeille/2026-12-02/nat-awa-7/remplace.pdf'],
        'genealogia-docs': ['agent/t1/acte.pdf'], 'genealogia-avatars': ['agent/t1/avatar_1.jpg'],
        'dossier-documents': ['awa/d1/acte.pdf'], avatars: ['awa/avatar_1.jpg', 'awa/avatar_2.jpg'],
        'messages-vocaux': ['m1/du-client.m4a', 'm1/de-l-equipe.webm'],
    }
    const url = (b: string, c: string) => `https://exemple.supabase.co/storage/v1/object/public/${b}/${c}`

    beforeEach(() => {
        const tout: Record<string, string[]> = {}
        for (const jeu of [AUTRUI, A_ELLE]) for (const [b, l] of Object.entries(jeu)) (tout[b] ??= []).push(...l)
        tout['client-documents'].push('livrables/recap/analyse-awa.pdf')
        etat.fichiers = tout
        Object.assign(etat.tables, {
            client_documents: [
                { id: 'c1', client_id: 'awa', client_email: null, origine: 'client', storage_path: 'awa/d1/passeport.pdf' },
                { id: 'c2', client_id: null, client_email: 'awa@exemple.test', origine: 'client', storage_path: 'recap/R-1/1_arbre.pdf' },
                { id: 'c3', client_id: null, client_email: 'awa@exemple.test', origine: 'agence', storage_path: 'livrables/recap/analyse-awa.pdf' },
                { id: 'c9', client_id: 'autre', client_email: 'autre@exemple.test', origine: 'client', storage_path: 'autre/d9/acte.pdf' },
            ],
            nationality_applications: [
                { id: 'n1', email: 'awa@exemple.test', documents_uploaded: ['passeport:Passeport: nat-awa-1/passeport_0.pdf', 'naissance:Extrait : côté paternel: nat-1700-abc/naissance_0.pdf', 'Diplôme: [Erreur envoi]'] },
                { id: 'n9', email: 'autre@exemple.test', documents_uploaded: ['passeport:Passeport: nat-autre-1/passeport_0.pdf'] },
            ],
            genealogy_documents: [{ id: 'g1', tree_id: 't1', file_path: 'agent/t1/acte.pdf' }, { id: 'g2', tree_id: 't2', file_path: 'agent/t2/acte.pdf' }],
            persons: [{ id: 'p1', tree_id: 't1', avatar_url: url('genealogia-avatars', 'agent/t1/avatar_1.jpg') }, { id: 'p2', tree_id: 't2', avatar_url: url('genealogia-avatars', 'agent/t2/avatar_1.jpg') }],
            dossier_documents: [{ id: 'd1', client_id: 'awa' }, { id: 'd9', client_id: 'autre' }],
        })
    })
    const restants = () => Object.fromEntries(Object.entries(etat.fichiers).map(([b, l]) => [b, [...l].sort()]))
    const attendus = (plus: Record<string, string[]> = {}) => Object.fromEntries(Object.entries(AUTRUI)
        .map(([b, l]) => [b, [...l, ...(b === 'client-documents' ? ['livrables/recap/analyse-awa.pdf'] : []), ...(plus[b] ?? [])].sort()]))

    it('supprime toutes ses pièces, et rien d’autre (autres clients, comptabilité, sauvegardes, documents de l’agence)', async () => {
        const reponse = await effacer()
        expect(reponse.status).toBe(200)
        expect(restants()).toEqual(attendus())
        expect((await reponse.json()).report['Fichiers envoyés']).toBe('supprimé (16)')
        expect(etat.tables.nationality_applications.map(n => n.documents_uploaded)).toEqual([[], ['passeport:Passeport: nat-autre-1/passeport_0.pdf']])
        expect(etat.tables.dossier_documents.map(d => d.id)).toEqual(['d9'])
    })

    it('vocaux : conversation trouvée par l’e-mail ou par le compte, jamais celle d’un autre', async () => {
        etat.tables.messages.push(
            { id: 'm2', client_id: 'awa', email: 'ancienne-adresse@exemple.test' },
            { id: 'm3', client_id: null, email: 'Awa@exemple.test' },
            { id: 'm9', client_id: 'autre', email: 'autre@exemple.test' },
        )
        etat.fichiers['messages-vocaux'].push('m2/a.m4a', 'm3/a.ogg', 'orphelin/a.m4a')
        await effacer()
        expect(restants()).toEqual(attendus({ 'messages-vocaux': ['orphelin/a.m4a'] }))
    })

    it('une fiche falsifiée ne fait pas supprimer le fichier d’un autre', async () => {
        etat.tables.client_documents.push({ id: 'x1', client_id: 'awa', client_email: 'awa@exemple.test', origine: 'client', storage_path: 'autre/d9/acte.pdf' })
        ;(etat.tables.nationality_applications[0].documents_uploaded as string[]).push('x:Vol: nat-autre-1/passeport_0.pdf')
        etat.tables.genealogy_documents.push({ id: 'x2', tree_id: 't1', file_path: 'agent/t2/acte.pdf' })
        etat.tables.persons.push({ id: 'x3', tree_id: 't1', avatar_url: url('avatars', 'autre/avatar.jpg') })
        const reponse = await effacer()
        expect(restants()).toEqual(attendus())
        expect((await reponse.json()).report['Fichiers laissés en place, à vérifier']).toBe('4')
    })

    it('un guillemet glissé dans une fiche ne désarme pas la vérification, et ne bloque pas l’effacement', async () => {
        const f = (id: string, storage_path: string, file_url = '') => ({ id, client_id: 'awa', client_email: 'awa@exemple.test', origine: 'client', storage_path, file_url })
        etat.tables.client_documents.push(f('q1', '"'), f('q2', 'autre/d9/acte.pdf'), f('q3', 'z"'), f('q4', '', url('client-documents', '%')))
        const reponse = await effacer()
        expect(reponse.status).toBe(200)
        expect(restants()).toEqual(attendus())
        expect(Number((await reponse.json()).report['Fichiers laissés en place, à vérifier'])).toBeGreaterThan(0)
    })

    it('retrouve ses pièces mises en corbeille même si la demande a été supprimée', async () => {
        const sb = createClient('https://exemple.supabase.co', 'cle')
        etat.fichiers.nationality_documents.push('nat-1800-xyz/passeport_0.pdf', 'nat-1801-xyz/passeport_0.pdf')
        await mettreALaCorbeille(sb, ['nat-1800-xyz/passeport_0.pdf'], 'Awa@exemple.test', 'n-supprimee')
        await mettreALaCorbeille(sb, ['nat-1801-xyz/passeport_0.pdf'], 'autre@exemple.test', 'n9')
        const deLAutre = etat.fichiers.nationality_documents.filter(c => c.endsWith('nat-1801-xyz/passeport_0.pdf'))
        expect(deLAutre[0]).toMatch(/^corbeille\/\d{4}-\d\d-\d\d\/client-[a-f0-9]{24}-n9\//)
        await effacer()
        expect(restants()).toEqual(attendus({ nationality_documents: deLAutre }))
    })

    it('corbeille : l’e-mail corrigé depuis fait foi, dans les deux sens', async () => {
        const sb = createClient('https://exemple.supabase.co', 'cle')
        etat.fichiers.nationality_documents.push('nat-1810-x/passeport_0.pdf', 'nat-1811-x/passeport_0.pdf')
        await mettreALaCorbeille(sb, ['nat-1810-x/passeport_0.pdf'], 'faute@exemple.test', 'n1')
        await mettreALaCorbeille(sb, ['nat-1811-x/passeport_0.pdf'], 'awa@exemple.test', 'n9')
        const deLAutre = etat.fichiers.nationality_documents.filter(c => c.endsWith('nat-1811-x/passeport_0.pdf'))
        await effacer()
        expect(restants()).toEqual(attendus({ nationality_documents: deLAutre }))
    })

    it('corbeille : la pièce d’un autre, réinitialisée depuis une demande falsifiée, est gardée', async () => {
        const sb = createClient('https://exemple.supabase.co', 'cle')
        await mettreALaCorbeille(sb, ['nat-autre-1/passeport_0.pdf'], 'awa@exemple.test', 'n1')
        await effacer()
        expect(etat.fichiers.nationality_documents.some(c => c.endsWith('/nat-autre-1/passeport_0.pdf'))).toBe(true)
    })

    it('ancienne fiche d’un autre, sans chemin mais avec une adresse : son fichier est protégé', async () => {
        etat.tables.client_documents.push({ id: 'v1', client_id: 'autre', client_email: 'autre@exemple.test', origine: 'client', storage_path: null, file_url: url('client-documents', 'awa%40exemple.test/partage.pdf') })
        etat.fichiers['client-documents'].push('awa@exemple.test/partage.pdf')
        await effacer()
        expect(restants()).toEqual(attendus({ 'client-documents': ['awa@exemple.test/partage.pdf'] }))
    })

    it('un chemin démesuré glissé par un tiers ne bloque pas l’effacement', async () => {
        etat.tables.client_documents.push({ id: 'l1', client_id: 'autre', client_email: 'awa@exemple.test', origine: 'client', storage_path: 'x'.repeat(100_000) })
        expect((await effacer()).status).toBe(200)
        expect(restants()).toEqual(attendus())
    })

    it('les chemins gardés sont notés pour l’équipe, pas envoyés au client', async () => {
        etat.tables.client_documents.push({ id: 'x1', client_id: 'awa', client_email: 'awa@exemple.test', origine: 'client', storage_path: 'autre/d9/acte.pdf' })
        const reponse = await effacer()
        expect(JSON.stringify(await reponse.json())).not.toContain('autre/d9')
        expect(etat.tables.security_logs[0]).toMatchObject({ action: 'rgpd_fichiers_gardes', details: { fichiers: ['client-documents : autre/d9/acte.pdf'] } })
    })

    it('lit tout même si le serveur plafonne ses pages', async () => {
        etat.plafond = 1
        etat.tables.client_documents = etat.tables.client_documents.filter(d => d.id !== 'c1')
        etat.tables.client_documents.push({ id: 'z9', client_id: 'autre', client_email: 'autre@exemple.test', origine: 'client', storage_path: 'awa/d1/passeport.pdf' })
        await effacer()
        expect(etat.fichiers['client-documents']).toContain('awa/d1/passeport.pdf')
    })

    it('ce qu’elle a saisi dans l’arbre d’un proche reste à ce proche', async () => {
        etat.tables.persons.push({ id: 'p8', tree_id: 't2', user_id: 'awa' })
        etat.tables.genealogy_documents.push({ id: 'g8', tree_id: 't2', user_id: 'awa', file_path: 'awa/t2/acte.pdf' })
        etat.fichiers['genealogia-docs'].push('awa/t2/acte.pdf')
        expect((await effacer()).status).toBe(200)
        expect(ids()).not.toContain('awa')
        expect(etat.tables.persons.map(p => p.id)).toEqual(['p2', 'p8'])
        expect(etat.tables.genealogy_documents.map(g => g.id)).toEqual(['g2', 'g8'])
        expect(restants()).toEqual(attendus({ 'genealogia-docs': ['awa/t2/acte.pdf'] }))
    })

    it('la base refuse de supprimer l’arbre : il est vidé, le reste est effacé, et le rapport le dit', async () => {
        etat.pannes.add('journal-arbre')
        const reponse = await effacer()
        expect(reponse.status).toBe(200)
        expect((await reponse.json()).report['Arbre généalogique']).toContain('échec')
        expect(restants()).toEqual(attendus())
        expect(etat.tables.persons.map(p => p.id)).toEqual(['p2'])
        expect(etat.tables.messages).toEqual([])
        expect(etat.comptes.find(c => c.id === 'awa')).toMatchObject({ ferme: true })
    })

    it('brouillon purgé pendant l’effacement : sans conséquence ; brouillon illisible : on arrête', async () => {
        etat.pannes.add('telechargement')
        expect((await effacer()).status).toBe(500)
        expect(etat.fichiers.nationality_documents).toContain('nat-awa-1/passeport_0.pdf')
        etat.pannes.clear(); etat.purge = 'brouillons/abc.json'
        etat.tables.account_deletion_codes[0].used_at = null
        expect((await effacer()).status).toBe(200)
        expect(etat.fichiers.nationality_documents).not.toContain('nat-awa-1/passeport_0.pdf')
    })

    it('supprime son brouillon et ses pièces, pas ceux d’un autre', async () => {
        etat.fichiers.nationality_documents.push('brouillons/awa.json', 'nat-1900-b/passeport_0.pdf', 'brouillons/autre.json', 'nat-awa-8/pour-un-autre.pdf')
        etat.contenus['brouillons/awa.json'] = JSON.stringify({ form: { email: 'Awa@exemple.test' }, documents: ['p:Passeport: nat-1900-b/passeport_0.pdf'] })
        etat.contenus['brouillons/autre.json'] = JSON.stringify({ form: { email: 'autre@exemple.test' }, documents: ['p:Passeport: nat-awa-8/pour-un-autre.pdf'] })
        await effacer()
        expect(restants()).toEqual(attendus({ nationality_documents: ['brouillons/autre.json', 'nat-awa-8/pour-un-autre.pdf'] }))
    })

    it('supprime aussi l’arbre créé par l’équipe avec son seul e-mail', async () => {
        etat.tables.trees.push({ id: 't3', user_id: null, client_email: 'Awa@exemple.test' }, { id: 't4', user_id: null, client_email: 'autre@exemple.test' })
        etat.tables.genealogy_documents.push({ id: 'g3', tree_id: 't3', file_path: 'agent/t3/acte.pdf' })
        etat.fichiers['genealogia-docs'].push('agent/t3/acte.pdf')
        const reponse = await effacer()
        expect(restants()).toEqual(attendus())
        expect(etat.tables.trees.map(t => t.id)).toEqual(['t2', 't4'])
        expect((await reponse.json()).report['Arbre généalogique']).toBe('supprimé (2)')
    })

    it('fiche menant à un fichier rangé ailleurs : gardée et signalée', async () => {
        etat.tables.dossier_documents.push({ id: 'd2', client_id: 'awa', file_url: url('documents', 'ancien/acte.pdf') })
        const reponse = await effacer()
        expect((await reponse.json()).report['Fichiers laissés en place, à vérifier']).toBe('1')
        expect(etat.tables.dossier_documents.map(d => d.id)).toEqual(['d9', 'd2'])
    })

    it('compte seulement désactivé (mois clos) : aucune fiche de pièce ne survit', async () => {
        etat.moisClos = true
        etat.tables.documents_financiers = [{ id: 'f1', client_id: 'awa', client_email: 'awa@exemple.test' }]
        expect((await effacer()).status).toBe(200)
        expect(etat.tables.client_documents.map(d => d.id)).toEqual(['c9'])
    })

    it('garde les pièces qu’elle a déposées pour le dossier d’un proche', async () => {
        etat.tables.nationality_applications.push({ id: 'n5', email: 'proche@exemple.test', documents_uploaded: ['p:Passeport: nat-awa-5/passeport_0.pdf'] })
        const proche = ['nat-awa-5/passeport_0.pdf', 'corbeille/2026-12-02/nat-awa-5/ancien.pdf']
        etat.fichiers.nationality_documents.push(...proche)
        await effacer()
        expect(restants()).toEqual(attendus({ nationality_documents: proche }))
    })

    it.each(['stockage', 'stockage-lecture', 'client_documents', 'nationality_applications', 'messages'])('panne (%s) : fiches et compte restent, on peut recommencer', async panne => {
        etat.pannes.add(panne)
        expect((await effacer()).status).toBe(500)
        expect(etat.suppressions).toEqual([])
        expect(etat.tables.messages).toHaveLength(1)
        etat.pannes.clear()
        etat.tables.account_deletion_codes[0].used_at = null
        expect((await effacer()).status).toBe(200)
        expect(restants()).toEqual(attendus())
    })
})

describe('compte de l’équipe', () => {
    it('ses fichiers rangés par compte ne sont pas supprimés', async () => {
        etat.fichiers = { avatars: ['agent/avatar.jpg'], 'client-documents': ['agent/d1/piece.pdf'] }
        await parcours.site('agent@exemple.test')
        expect(etat.fichiers).toEqual({ avatars: ['agent/avatar.jpg'], 'client-documents': ['agent/d1/piece.pdf'] })
    })

    it('ni ceux d’un client sans adresse, enregistré avec celle de l’agent', async () => {
        const mail = 'agent@exemple.test'
        etat.fichiers = { nationality_documents: ['nat-1-a/passeport_0.pdf'], 'client-documents': [`${mail}/1_acte.pdf`], 'genealogia-docs': ['agent/t7/acte.pdf'] }
        const avant = structuredClone(etat.fichiers)
        etat.tables.nationality_applications = [{ id: 'n7', email: mail, documents_uploaded: ['p:Passeport: nat-1-a/passeport_0.pdf'] }]
        etat.tables.trees.push({ id: 't7', user_id: null, client_email: mail })
        etat.tables.genealogy_documents = [{ id: 'g7', tree_id: 't7', user_id: 'agent', file_path: 'agent/t7/acte.pdf' }]
        const reponse = await parcours.admin(mail)
        expect((await reponse.json()).report['Fichiers envoyés']).toContain('conservés')
        expect(etat.fichiers).toEqual(avant)
        expect(etat.tables.trees.map(t => t.id)).toContain('t7')
    })

    it('depuis l’application : refus, rien n’est touché, le code reste valable', async () => {
        etat.tables.user_profiles.push({ id: 'awa', role: 'agent' })
        etat.fichiers = { 'dossier-documents': ['awa/d1/piece.pdf'] }
        expect((await effacerApp(requete('/api/mobile/account/delete', { code: '123456' }))).status).toBe(403)
        expect(etat.suppressions).toEqual([])
        expect(etat.tables.account_deletion_codes[0].used_at).toBeNull()
        expect(etat.fichiers).toEqual({ 'dossier-documents': ['awa/d1/piece.pdf'] })
        expect(etat.tables.trees.map(t => t.id)).toContain('t1')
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
