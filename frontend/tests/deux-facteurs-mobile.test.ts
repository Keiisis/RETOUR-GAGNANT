// ══════════════════════════════════════════════════════════════
//  TESTS — double authentification côté serveur pour l'app mobile
//  (audit app 15/12/2026, I5).
//
//  Le jeton Supabase ne prouve que le mot de passe : pour un compte où la
//  2FA est active, chaque route qui identifie le client par jeton Bearer
//  (getMobileUserId, getClientUser) exige la preuve signée remise par
//  /api/client/2fa/verify. Sinon 401 { code: '2FA_REQUISE' }.
//
//  Aucune base, aucun réseau réels : Supabase est remplacé par un faux client
//  en mémoire, fetch est coupé. Valeurs de test uniquement.
// ══════════════════════════════════════════════════════════════
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { NextRequest } from 'next/server'

vi.hoisted(() => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://exemple.supabase.co'
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'cle-anon-test'
    process.env.SUPABASE_SERVICE_ROLE_KEY = 'cle-service-test'
    process.env.SIGNATURE_SECRET = 'secret-de-test-2fa-mobile'
})

const etat = vi.hoisted(() => ({
    jetons: {} as Record<string, { id: string; email: string }>,
    totp: {} as Record<string, { enabled: boolean; secret: string }>,
    erreurTotp: false,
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
            const q = {
                select() { return q },
                eq(c: string, v: unknown) { filtres.push([c, v]); return q },
                async maybeSingle() {
                    if (table !== 'totp_secrets') return { data: null, error: null }
                    if (etat.erreurTotp) return { data: null, error: { message: 'base injoignable' } }
                    const lignes = Object.entries(etat.totp).map(([user_id, v]) => ({ user_id, ...v }))
                    const l = lignes.find(x => filtres.every(([c, v]) => (x as Record<string, unknown>)[c] === v))
                    return { data: l ?? null, error: null }
                },
            }
            return q
        },
    }
}

vi.mock('@supabase/supabase-js', () => ({ createClient: () => fauxClient() }))
// Session du site : cookie « sb-test » = client avec 2FA.
vi.mock('@supabase/ssr', () => ({
    createServerClient: (_u: string, _k: string, o: { cookies: { getAll: () => Array<{ name: string }> } }) => ({
        auth: {
            getUser: async () => ({
                data: { user: o.cookies.getAll().some(c => c.name === 'sb-test') ? { id: 'client-2fa', email: 'a@exemple.test' } : null },
            }),
        },
    }),
}))
vi.mock('@/lib/encryption', () => ({ decryptString: () => 'SECRET-TOTP', encryptString: (s: string) => s }))
vi.mock('otplib', () => ({
    verifySync: ({ token }: { token: string }) => ({ valid: token === '123456' }),
    generateSecret: () => 'SECRET-TOTP',
    generateURI: () => 'otpauth://totp/test',
}))
vi.mock('@/lib/api-guard', () => ({ guardPublic: () => null }))

import { getMobileUserId, refusMobile, CODE_2FA_REQUISE, ENTETE_2FA } from '@/lib/mobile-auth'
import { getClientUser } from '@/lib/client-auth'
import { signer2FA, COOKIE_2FA } from '@/lib/totp-cookie'
import { POST as verifier } from '@/app/api/client/2fa/verify/route'
import { POST as configurer } from '@/app/api/client/2fa/setup/route'
import { GET as statut } from '@/app/api/client/2fa/status/route'

const AVEC_2FA = { id: 'client-2fa', email: 'a@exemple.test' }
const SANS_2FA = { id: 'client-simple', email: 'b@exemple.test' }

function requete(jeton: string, extra: Record<string, string> = {}, url = 'https://exemple.test/api/mobile/proposals') {
    return new NextRequest(url, { method: 'POST', headers: { authorization: `Bearer ${jeton}`, ...extra } })
}

beforeEach(() => {
    vi.stubGlobal('fetch', () => { throw new Error('réseau interdit dans ce test') })
    etat.jetons = { 'jeton-a': AVEC_2FA, 'jeton-b': SANS_2FA }
    etat.totp = { [AVEC_2FA.id]: { enabled: true, secret: 'chiffre' } }
    etat.erreurTotp = false
})

describe('getMobileUserId : compte avec 2FA', () => {
    it('sans preuve → null, puis 401 au code stable 2FA_REQUISE', async () => {
        const req = requete('jeton-a')
        expect(await getMobileUserId(req)).toBeNull()
        const res = refusMobile(req)
        expect(res.status).toBe(401)
        expect(await res.json()).toMatchObject({ code: CODE_2FA_REQUISE })
    })

    it('preuve expirée → 401 2FA_REQUISE', async () => {
        const vieille = await signer2FA('client', AVEC_2FA.id, Date.now() - 9 * 3600 * 1000)
        const req = requete('jeton-a', { [ENTETE_2FA]: vieille })
        expect(await getMobileUserId(req)).toBeNull()
        expect((await refusMobile(req).json()).code).toBe(CODE_2FA_REQUISE)
    })

    it("preuve d'un autre utilisateur (ou portée admin) → 401 2FA_REQUISE", async () => {
        for (const preuve of [await signer2FA('client', SANS_2FA.id), await signer2FA('admin', AVEC_2FA.id)]) {
            const req = requete('jeton-a', { [ENTETE_2FA]: preuve })
            expect(await getMobileUserId(req)).toBeNull()
            expect((await refusMobile(req).json()).code).toBe(CODE_2FA_REQUISE)
        }
    })

    it('preuve falsifiée (signature modifiée) → refus', async () => {
        const [exp] = (await signer2FA('client', AVEC_2FA.id)).split('.')
        const req = requete('jeton-a', { [ENTETE_2FA]: `${exp}.AAAA` })
        expect(await getMobileUserId(req)).toBeNull()
    })

    it('preuve valide en en-tête → identité rendue', async () => {
        const req = requete('jeton-a', { [ENTETE_2FA]: await signer2FA('client', AVEC_2FA.id) })
        expect(await getMobileUserId(req)).toBe(AVEC_2FA.id)
    })

    it('preuve valide en cookie du site (page web qui envoie le Bearer) → identité rendue', async () => {
        const preuve = await signer2FA('client', AVEC_2FA.id)
        const req = requete('jeton-a', { cookie: `autre=1; ${COOKIE_2FA.client}=${preuve}` })
        expect(await getMobileUserId(req)).toBe(AVEC_2FA.id)
    })
})

describe('getMobileUserId : autres cas', () => {
    it('compte sans 2FA → identité rendue sans preuve', async () => {
        expect(await getMobileUserId(requete('jeton-b'))).toBe(SANS_2FA.id)
    })

    it('jeton invalide → null, 401 sans code 2FA', async () => {
        const req = requete('jeton-inconnu')
        expect(await getMobileUserId(req)).toBeNull()
        const corps = await refusMobile(req).json()
        expect(corps.code).toBeUndefined()
        expect(corps.error).toBe('Non authentifié')
    })

    it('base 2FA injoignable → refus (fail-closed), sans renvoyer au défi', async () => {
        etat.erreurTotp = true
        const req = requete('jeton-b')
        expect(await getMobileUserId(req)).toBeNull()
        expect((await refusMobile(req).json()).code).toBeUndefined()
    })
})

describe('getClientUser (jeton Bearer)', () => {
    it('compte 2FA sans preuve → null ; route du défi (sans2FA) → identité', async () => {
        expect(await getClientUser(requete('jeton-a'))).toBeNull()
        expect((await getClientUser(requete('jeton-a'), { sans2FA: true }))?.id).toBe(AVEC_2FA.id)
    })

    it('compte 2FA avec preuve → identité', async () => {
        const req = requete('jeton-a', { [ENTETE_2FA]: await signer2FA('client', AVEC_2FA.id) })
        expect((await getClientUser(req))?.id).toBe(AVEC_2FA.id)
    })
})

describe('routes du défi', () => {
    it('/2fa/status répond sans preuve (c’est lui qui dit si le défi est dû)', async () => {
        const res = await statut(new NextRequest('https://exemple.test/api/client/2fa/status', {
            headers: { authorization: 'Bearer jeton-a' },
        }))
        expect(res.status).toBe(200)
        expect(await res.json()).toEqual({ enabled: true })
    })

    it('/2fa/verify (app) rend une preuve signée que getMobileUserId accepte ; code faux → 401', async () => {
        const url = 'https://exemple.test/api/client/2fa/verify'
        const faux = await verifier(new NextRequest(url, {
            method: 'POST', headers: { authorization: 'Bearer jeton-a', 'content-type': 'application/json' },
            body: JSON.stringify({ code: '000000', action: 'login' }),
        }))
        expect(faux.status).toBe(401)

        const res = await verifier(new NextRequest(url, {
            method: 'POST', headers: { authorization: 'Bearer jeton-a', 'content-type': 'application/json' },
            body: JSON.stringify({ code: '123456', action: 'login' }),
        }))
        expect(res.status).toBe(200)
        const { preuve } = await res.json() as { preuve: string }
        expect(typeof preuve).toBe('string')
        // Même jeton que le cookie httpOnly du site.
        expect(res.cookies.get(COOKIE_2FA.client)?.value).toBe(preuve)
        expect(await getMobileUserId(requete('jeton-a', { [ENTETE_2FA]: preuve }))).toBe(AVEC_2FA.id)
    })

    it('/2fa/verify (site, session cookie) : comportement inchangé, preuve en cookie httpOnly seulement', async () => {
        const res = await verifier(new NextRequest('https://exemple.test/api/client/2fa/verify', {
            method: 'POST', headers: { cookie: 'sb-test=1', 'content-type': 'application/json' },
            body: JSON.stringify({ code: '123456', action: 'login' }),
        }))
        expect(res.status).toBe(200)
        expect(await res.json()).toEqual({ success: true })
        expect(res.cookies.get(COOKIE_2FA.client)?.value).toBeTruthy()
    })

    it('site : session cookie seule, getClientUser inchangé (pas de nouvelle exigence)', async () => {
        const req = new NextRequest('https://exemple.test/api/client/sejours', { headers: { cookie: 'sb-test=1' } })
        expect((await getClientUser(req))?.id).toBe(AVEC_2FA.id)
    })

    it('/2fa/setup sur un compte 2FA sans preuve → 401 2FA_REQUISE (plus de remise à zéro par mot de passe seul)', async () => {
        const res = await configurer(new NextRequest('https://exemple.test/api/client/2fa/setup', {
            method: 'POST', headers: { authorization: 'Bearer jeton-a' },
        }))
        expect(res.status).toBe(401)
        expect((await res.json()).code).toBe(CODE_2FA_REQUISE)
        expect(etat.totp[AVEC_2FA.id].enabled).toBe(true)
    })
})
