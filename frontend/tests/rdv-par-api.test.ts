// ══════════════════════════════════════════════════════════════
//  TESTS — rendez-vous écrits par le serveur seulement
//  (audit app 15/12/2026, I6 et I8).
//
//  · PATCH /api/rdv/[id] : l'app annule par cette route (jeton Bearer).
//    Le client n'annule que SES rendez-vous, encore à venir.
//  · POST /api/rendez-vous : l'espace client du site y passe désormais ;
//    le créneau y est contrôlé, et un jeton refusé ne retombe pas en
//    « visiteur ».
//
//  Aucune base, aucun réseau réels : Supabase en mémoire, fetch coupé,
//  emails / IA / WhatsApp remplacés. Valeurs de test uniquement.
// ══════════════════════════════════════════════════════════════
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { NextRequest } from 'next/server'

vi.hoisted(() => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://exemple.supabase.co'
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'cle-anon-test'
    process.env.SUPABASE_SERVICE_ROLE_KEY = 'cle-service-test'
    process.env.SIGNATURE_SECRET = 'secret-de-test-rdv'
})

type Ligne = Record<string, unknown>
const etat = vi.hoisted(() => ({
    jetons: {} as Record<string, { id: string; email: string }>,
    tables: {} as Record<string, Ligne[]>,
    creneauLibre: true,
}))

function fauxClient() {
    return {
        auth: {
            async getUser(jeton?: string) {
                const u = jeton ? etat.jetons[jeton] : undefined
                return u
                    ? { data: { user: { id: u.id, email: u.email } }, error: null }
                    : { data: { user: null }, error: { message: 'jeton invalide' } }
            },
        },
        from(table: string) {
            const filtres: Array<[string, unknown]> = []
            let maj: Ligne | null = null
            let ajout: Ligne[] | null = null
            const lignes = () => (etat.tables[table] ??= [])
            const filtrer = () => lignes().filter(l => filtres.every(([c, v]) => l[c] === v))
            const executer = () => {
                if (ajout) {
                    const faites = ajout.map(v => ({ id: crypto.randomUUID(), ...v }))
                    lignes().push(...faites)
                    return faites
                }
                const res = filtrer()
                if (maj) res.forEach(l => Object.assign(l, maj))
                return res
            }
            const q = {
                select() { return q },
                update(v: Ligne) { maj = v; return q },
                insert(v: Ligne | Ligne[]) { ajout = Array.isArray(v) ? v : [v]; return q },
                eq(c: string, v: unknown) { filtres.push([c, v]); return q },
                async maybeSingle() { return { data: executer()[0] ?? null, error: null } },
                async single() {
                    const r = executer()[0]
                    return r ? { data: r, error: null } : { data: null, error: { message: 'aucune ligne' } }
                },
                then(ok: (v: unknown) => unknown, ko: (e: unknown) => unknown) {
                    return Promise.resolve({ data: executer(), error: null }).then(ok, ko)
                },
            }
            return q
        },
        async rpc() { return { data: null, error: null } },
    }
}

vi.mock('@supabase/supabase-js', () => ({ createClient: () => fauxClient() }))
vi.mock('@supabase/ssr', () => ({
    createServerClient: () => ({ auth: { getUser: async () => ({ data: { user: null } }) } }),
}))
vi.mock('@/lib/api-auth', () => ({ verifyApiAuth: async () => ({ authenticated: false }) }))
vi.mock('@/lib/api-guard', () => ({ guardPublic: () => null, PUBLIC_FORM_LIMIT: {} }))
vi.mock('@/lib/availability', () => ({
    isSlotBookable: async () => (etat.creneauLibre ? { ok: true } : { ok: false, reason: 'Créneau complet' }),
}))
vi.mock('@/lib/email', () => ({ sendEmail: async () => undefined, getEmailTemplates: async () => ({}) }))
vi.mock('@/lib/staff-recipients', () => ({ getStaffToLine: async () => '' }))
vi.mock('@/lib/groq', () => ({ fetchWithGroqRotation: async () => { throw new Error('IA coupée') }, GROQ_KEYS: [], GROQ_MODEL: '' }))
vi.mock('@/lib/whatsapp', () => ({ sendWhatsAppNotification: async () => undefined }))
vi.mock('@/lib/classement/track', () => ({ trackClient: async () => undefined }))

import { PATCH as annuler } from '@/app/api/rdv/[id]/route'
import { POST as demander } from '@/app/api/rendez-vous/route'
import { signer2FA } from '@/lib/totp-cookie'
import { ENTETE_2FA, CODE_2FA_REQUISE } from '@/lib/mobile-auth'

const MOI = { id: 'client-moi', email: 'moi@exemple.test' }
const AUTRE = { id: 'client-autre', email: 'autre@exemple.test' }
const PROTEGE = { id: 'client-2fa', email: 'deux@exemple.test' }
const jour = (decalageJours: number) => new Date(Date.now() + decalageJours * 864e5).toISOString().slice(0, 10)

function patch(id: string, jeton: string, extra: Record<string, string> = {}) {
    return annuler(
        new NextRequest(`https://exemple.test/api/rdv/${id}`, {
            method: 'PATCH',
            headers: { authorization: `Bearer ${jeton}`, 'content-type': 'application/json', ...extra },
            body: JSON.stringify({ statut: 'annule' }),
        }),
        { params: Promise.resolve({ id }) },
    )
}

beforeEach(() => {
    vi.stubGlobal('fetch', () => { throw new Error('réseau interdit dans ce test') })
    etat.jetons = { 'jeton-moi': MOI, 'jeton-autre': AUTRE, 'jeton-2fa': PROTEGE }
    etat.creneauLibre = true
    etat.tables = {
        totp_secrets: [{ user_id: PROTEGE.id, enabled: true }],
        client_profiles: [
            { id: MOI.id, email: MOI.email, prenom: 'Awa', nom: 'Test', phone: '' },
            { id: PROTEGE.id, email: PROTEGE.email, prenom: 'Koffi', nom: 'Test', phone: '' },
        ],
        rdv_requests: [
            { id: 'rdv-a-venir', client_id: MOI.id, client_email: MOI.email, date: jour(7), heure: '10:00', statut: 'en_attente' },
            { id: 'rdv-passe', client_id: MOI.id, client_email: MOI.email, date: '2020-01-15', heure: '10:00', statut: 'confirme' },
            { id: 'rdv-2fa', client_id: PROTEGE.id, client_email: PROTEGE.email, date: jour(7), heure: '10:00', statut: 'en_attente' },
        ],
    }
})

const statutDe = (id: string) => etat.tables.rdv_requests.find(r => r.id === id)?.statut

describe('PATCH /api/rdv/[id] avec le jeton de l’app', () => {
    it('refuse le RDV d’un autre client (403), sans le toucher', async () => {
        const res = await patch('rdv-a-venir', 'jeton-autre')
        expect(res.status).toBe(403)
        expect(statutDe('rdv-a-venir')).toBe('en_attente')
    })

    it('refuse un RDV passé (409), sans le toucher', async () => {
        const res = await patch('rdv-passe', 'jeton-moi')
        expect(res.status).toBe(409)
        expect(statutDe('rdv-passe')).toBe('confirme')
    })

    it('annule SON RDV à venir (200, statut « annule »)', async () => {
        const res = await patch('rdv-a-venir', 'jeton-moi')
        expect(res.status).toBe(200)
        expect(statutDe('rdv-a-venir')).toBe('annule')
    })

    it('compte 2FA sans preuve → 401 2FA_REQUISE ; avec preuve → 200', async () => {
        const refus = await patch('rdv-2fa', 'jeton-2fa')
        expect(refus.status).toBe(401)
        expect((await refus.json()).code).toBe(CODE_2FA_REQUISE)
        expect(statutDe('rdv-2fa')).toBe('en_attente')

        const ok = await patch('rdv-2fa', 'jeton-2fa', { [ENTETE_2FA]: await signer2FA('client', PROTEGE.id) })
        expect(ok.status).toBe(200)
        expect(statutDe('rdv-2fa')).toBe('annule')
    })

    it('sans jeton → 401', async () => {
        const res = await annuler(
            new NextRequest('https://exemple.test/api/rdv/rdv-a-venir', {
                method: 'PATCH', headers: { 'content-type': 'application/json' },
                body: JSON.stringify({ statut: 'annule' }),
            }),
            { params: Promise.resolve({ id: 'rdv-a-venir' }) },
        )
        expect(res.status).toBe(401)
    })
})

describe('POST /api/rendez-vous (espace client du site et app)', () => {
    const corps = { date: jour(10), heure: '10:00', timeSlot: '10:00', contactMethod: 'visio', service: 'Renseignements généraux', message: '' }
    const poster = (jeton: string | null, extra: Record<string, string> = {}) => demander(new NextRequest('https://exemple.test/api/rendez-vous', {
        method: 'POST',
        headers: { 'content-type': 'application/json', ...(jeton ? { authorization: `Bearer ${jeton}` } : {}), ...extra },
        body: JSON.stringify(corps),
    }))

    it('créneau complet → 409, aucun RDV écrit', async () => {
        etat.creneauLibre = false
        const avant = etat.tables.rdv_requests.length
        const res = await poster('jeton-moi')
        expect(res.status).toBe(409)
        expect(etat.tables.rdv_requests.length).toBe(avant)
    })

    it('créneau libre → RDV écrit au nom du compte (client_id, email du compte)', async () => {
        const res = await poster('jeton-moi')
        expect(res.status).toBe(200)
        const cree = etat.tables.rdv_requests.at(-1)
        expect(cree).toMatchObject({ client_id: MOI.id, client_email: MOI.email, statut: 'en_attente', type: 'visio', heure: '10:00' })
    })

    it('jeton refusé (compte 2FA sans preuve) → 401 2FA_REQUISE, pas de repli « visiteur »', async () => {
        const avant = etat.tables.rdv_requests.length
        const res = await poster('jeton-2fa')
        expect(res.status).toBe(401)
        expect((await res.json()).code).toBe(CODE_2FA_REQUISE)
        expect(etat.tables.rdv_requests.length).toBe(avant)
    })
})
