// ══════════════════════════════════════════════════════════════
//  TESTS — RÉCAP MYAFROORIGINS : la demande gratuite ouvre un dossier.
//
//  Envoi depuis l'application (jeton) ou depuis le site, sans paiement : une
//  demande enregistrée, UN dossier de suivi rattaché au compte, l'équipe
//  prévenue. Un renvoi dans les 15 minutes n'en crée pas un second.
//
//  Aucune base, aucun réseau réels : Supabase est une base en mémoire, les
//  e-mails et l'analyse sont simulés, `fetch` est interdit.
// ══════════════════════════════════════════════════════════════
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { NextRequest } from 'next/server'

vi.hoisted(() => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://exemple.supabase.co'
    process.env.SUPABASE_SERVICE_ROLE_KEY = 'cle-service-test'
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'cle-anon-test'
})

type Ligne = Record<string, unknown>
const base = vi.hoisted(() => ({ tables: {} as Record<string, Ligne[]>, refuse: new Set<string>() }))
const courriers = vi.hoisted(() => [] as { to: string; html: string; context?: string }[])

function fauxClient() {
    return {
        from(table: string) {
            let op: 'select' | 'insert' | 'update' = 'select'
            let valeurs: Ligne = {}
            let unique = false
            const filtres: ((l: Ligne) => boolean)[] = []
            const executer = () => {
                const lignes = (base.tables[table] ??= [])
                if (op === 'insert') {
                    if (base.refuse.has(table)) return { data: null, error: { code: 'XX000', message: 'insertion refusée' } }
                    const l = { id: crypto.randomUUID(), created_at: new Date().toISOString(), ...valeurs }
                    lignes.push(l)
                    return { data: unique ? l : [l], error: null }
                }
                const res = lignes.filter(l => filtres.every(f => f(l)))
                if (op === 'update') for (const l of res) Object.assign(l, valeurs)
                return { data: unique ? res[0] ?? null : res, error: null }
            }
            const q: Record<string, unknown> = {
                select() { return q },
                insert(v: Ligne) { op = 'insert'; valeurs = v; return q },
                update(v: Ligne) { op = 'update'; valeurs = v; return q },
                eq(c: string, v: unknown) { filtres.push(l => l[c] === v); return q },
                gte(c: string, v: string) { filtres.push(l => String(l[c]) >= v); return q },
                order() { return q },
                limit() { return q },
                single() { unique = true; return q },
                maybeSingle() { unique = true; return q },
                then(ok: (v: unknown) => unknown, ko: (x: unknown) => unknown) { return Promise.resolve(executer()).then(ok, ko) },
            }
            return q
        },
    }
}

vi.mock('@supabase/supabase-js', () => ({ createClient: () => fauxClient() }))
vi.mock('@/lib/api-guard', async (original) => ({
    ...(await original<typeof import('@/lib/api-guard')>()),
    guardPublic: () => null,
}))
vi.mock('@/lib/auth-lookup', () => ({ idCompteParEmail: async (_db: unknown, email: string) => (email === 'awa@exemple.test' ? 'trouve-par-email' : null) }))
vi.mock('@/lib/mobile-auth', async (original) => ({
    ...(await original<typeof import('@/lib/mobile-auth')>()),
    preuveFacultative: async (req: Request) => {
        const jeton = req.headers.get('authorization')
        return jeton === null ? null : jeton === 'Bearer awa' ? { id: 'client-1', email: 'awa@exemple.test' } : 'invalide'
    },
}))
vi.mock('@/lib/recap-analyse', () => ({ genererRecap: async () => null }))
vi.mock('@/lib/service-invoice', () => ({ facturerPaiementService: async () => { throw new Error('aucune facture pour un récap gratuit') } }))
vi.mock('@/lib/email', () => ({
    sendEmail: async (m: { to: string; html: string; context?: string }) => { courriers.push(m) },
    EMAIL_WRAPPER: async (h: string) => h,
    emailInfoCard: (l: [string, string][]) => l.map(([a, b]) => `${a} = ${b}`).join('\n'),
}))
vi.stubGlobal('fetch', async () => { throw new Error('réseau interdit dans ce test') })

import { POST } from '@/app/api/services/recap-myafroorigins/route'

const DEMANDE = {
    prenom: 'Awa', nom: 'Test', email: 'awa@exemple.test', telephone: '+22900000000',
    situation: 'Dossier déposé il y a plusieurs mois, plus aucune nouvelle depuis.',
    consentement: true, payment_method: 'gratuit', payment_status: 'gratuit', amount: 0, source: 'mobile',
}
const envoyer = (corps: Ligne, jeton?: string) => POST(new NextRequest('http://localhost/api/services/recap-myafroorigins', {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...(jeton ? { authorization: `Bearer ${jeton}` } : {}) },
    body: JSON.stringify(corps),
}))
const dossiers = () => base.tables.dossier_tracking ?? []
const demandes = () => base.tables.myafro_recap_requests ?? []
const equipe = () => courriers.find(m => m.context === 'recap-myafroorigins-staff')?.html ?? ''

beforeEach(() => {
    base.tables = { settings: [{ key: 'contact_email', value: 'equipe@exemple.test' }] }
    base.refuse.clear()
    courriers.length = 0
})

describe('POST /api/services/recap-myafroorigins, demande gratuite', () => {
    it('application : une demande, un dossier du compte, client et équipe prévenus', async () => {
        const res = await envoyer(DEMANDE, 'awa')
        expect(res.status).toBe(200)
        expect(dossiers()).toHaveLength(1)
        expect(dossiers()[0]).toMatchObject({
            service_type: 'Récap MyAfroOrigins', client_id: 'client-1', client_email: 'awa@exemple.test',
            statut: 'reception', source: 'mobile', transaction_id: null,
        })
        expect(demandes()).toHaveLength(1)
        expect(demandes()[0]).toMatchObject({ dossier_id: dossiers()[0].id, paiement_statut: 'gratuit', montant: 0 })
        expect(base.tables.notifications).toMatchObject([{ user_id: 'client-1', title: 'Dossier ouvert' }])
        expect(equipe()).toContain('Dossier de suivi = Ouvert')
        expect(equipe()).toContain('Origine = Application mobile')
    })

    it('application : le dossier va au compte du jeton, pas à l\'e-mail du formulaire', async () => {
        await envoyer({ ...DEMANDE, email: 'autre@exemple.test' }, 'awa')
        expect(dossiers()[0]).toMatchObject({ client_id: 'client-1', client_email: 'awa@exemple.test' })
    })

    it('site, sans compte : dossier ouvert quand même, sans rattachement', async () => {
        const res = await envoyer({ ...DEMANDE, email: 'visiteur@exemple.test', source: 'web' })
        expect(res.status).toBe(200)
        expect(dossiers()).toMatchObject([{ client_id: null, client_email: 'visiteur@exemple.test', source: 'web' }])
        expect(equipe()).toContain('Origine = Page publique du service')
    })

    it('site, e-mail d\'un compte existant : dossier rattaché à ce compte', async () => {
        await envoyer({ ...DEMANDE, source: 'web' })
        expect(dossiers()).toMatchObject([{ client_id: 'trouve-par-email', source: 'web' }])
    })

    it('renvoi dans les 15 minutes : même référence, aucun second dossier', async () => {
        const un = await (await envoyer(DEMANDE, 'awa')).json()
        const deux = await (await envoyer(DEMANDE, 'awa')).json()
        expect(deux).toMatchObject({ reference: un.reference, deja_enregistre: true })
        expect(dossiers()).toHaveLength(1)
        expect(demandes()).toHaveLength(1)
    })

    it('dossier refusé par la base : la demande est gardée et l\'équipe le lit', async () => {
        base.refuse.add('dossier_tracking')
        const res = await envoyer(DEMANDE, 'awa')
        expect(res.status).toBe(200)
        expect(demandes()).toHaveLength(1)
        expect(equipe()).toContain('Dossier de suivi = NON OUVERT')
    })

    it.each([
        ['sans consentement', { consentement: false }],
        ['sans prénom', { prenom: '' }],
        ['récit trop court', { situation: 'Bloqué.' }],
    ])('%s : 400, rien n\'est écrit', async (_cas, manque) => {
        const res = await envoyer({ ...DEMANDE, ...manque }, 'awa')
        expect(res.status).toBe(400)
        expect(demandes()).toHaveLength(0)
        expect(dossiers()).toHaveLength(0)
    })

    it('jeton refusé : 401, rien n\'est écrit', async () => {
        const res = await envoyer(DEMANDE, 'perime')
        expect(res.status).toBe(401)
        expect(demandes()).toHaveLength(0)
    })
})
