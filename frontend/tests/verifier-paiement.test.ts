// ══════════════════════════════════════════════════════════════
//  TESTS — Ce que le client voit après le widget (22/12/2026).
//
//    · lib/verifier-paiement : chaque réponse de /api/checkout/verify, essais
//      espacés, une minute au plus ;
//    · lib/kkiapay : annulation permise seulement si aucun paiement n'a été lancé ;
//    · pages : aucune ne relit verify elle-même.
//
//  Aucun réseau, aucun navigateur : `fetch` et la fenêtre sont simulés.
// ══════════════════════════════════════════════════════════════
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { readFileSync, readdirSync } from 'node:fs'
import path from 'node:path'
import { verifierPaiement } from '@/lib/verifier-paiement'
import { ouvrirKkiapay } from '@/lib/kkiapay'

beforeEach(() => { vi.useFakeTimers() })
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals() })

const rep = (status: number, corps: unknown) => () => Promise.resolve(new Response(JSON.stringify(corps), { status }))
const coupure = () => Promise.reject(new TypeError('Failed to fetch'))

/** Joue les réponses dans l'ordre (la dernière se répète) ; rend l'issue, le nombre d'appels et la durée simulée. */
async function jouer(...reponses: (() => Promise<Response>)[]) {
    const appels: { url: string; corps: Record<string, unknown> }[] = []
    vi.stubGlobal('fetch', (url: string, init: RequestInit) => {
        appels.push({ url, corps: JSON.parse(String(init.body)) })
        return reponses[Math.min(appels.length, reponses.length) - 1]()
    })
    const debut = Date.now()
    const p = verifierPaiement({ order_id: 'o-1', transaction_id: 'tx-1' })
    await vi.runAllTimersAsync()
    return { ...(await p), appels, duree: Date.now() - debut }
}

describe('verifierPaiement : chaque réponse de verify', () => {
    it.each([
        ['succès', 200, { success: true }, 'confirme'],
        ['séjour confirmé', 200, { success: true, sejour: 'confirme' }, 'confirme'],
        ['séjour payé, place perdue', 200, { success: true, sejour: 'a_regulariser' }, 'a_regulariser'],
        ['refus de l’opérateur', 400, { success: false, code: 'PAIEMENT_REFUSE' }, 'refuse'],
        ['montant insuffisant', 400, { success: false, code: 'MONTANT_INCORRECT' }, 'a_regulariser'],
        ['transaction déjà utilisée', 400, { success: false, code: 'TRANSACTION_DEJA_UTILISEE' }, 'a_regulariser'],
        ['commande close', 409, { success: false, code: 'COMMANDE_NON_PAYABLE' }, 'a_regulariser'],
        ['commande introuvable', 404, { success: false, code: 'COMMANDE_INTROUVABLE' }, 'a_regulariser'],
        ['encaissé, tarif absent : tracé par le serveur', 503, { success: false, code: 'TARIF_INDISPONIBLE' }, 'a_regulariser'],
        ['session expirée : rien ne dit que le client n’est pas débité', 401, { error: 'Non authentifié' }, 'attente'],
        ['4xx sans code', 400, { success: false, error: 'Missing order_id' }, 'attente'],
    ])('%s (%i) : tranché au premier appel', async (_n, status, corps, issue) => {
        const r = await jouer(rep(status, corps))
        expect(r.issue).toBe(issue)
        expect(r.appels).toEqual([{ url: '/api/checkout/verify', corps: { order_id: 'o-1', transaction_id: 'tx-1' } }])
    })

    it.each([
        ['202 { pending }', rep(202, { success: false, pending: true })],
        ['502', rep(502, { success: false })],
        ['503', rep(503, { success: false })],
        ['429', rep(429, { success: false })],
        ['500', rep(500, { success: false, error: 'Server error' })],
        ['réseau coupé', coupure],
        ['réponse illisible', () => Promise.resolve(new Response('<html>', { status: 502 }))],
    ])('%s : pas tranché, cinq essais, une minute au plus, puis attente (jamais refus)', async (_n, reponse) => {
        const r = await jouer(reponse)
        expect(r.issue).toBe('attente')
        expect(r.appels).toHaveLength(5)
        expect(r.duree).toBeLessThanOrEqual(60_000)
    })

    it('en attente puis réseau coupé puis payé : confirmé, réponse rendue à la page', async () => {
        const r = await jouer(rep(202, { success: false, pending: true }), coupure, rep(200, { success: true, partial: true, solde_xof: 60000 }))
        expect(r).toMatchObject({ issue: 'confirme', corps: { partial: true, solde_xof: 60000 } })
        expect(r.appels).toHaveLength(3)
    })

    it('serveur qui ne répond jamais : coupé à une minute, attente', async () => {
        vi.stubGlobal('fetch', (_u: string, init: RequestInit) => new Promise((_ok, ko) => {
            init.signal?.addEventListener('abort', () => ko(new DOMException('coupé', 'AbortError')))
        }))
        const debut = Date.now()
        const p = verifierPaiement({ order_id: 'o-1', transaction_id: 'tx-1' })
        await vi.runAllTimersAsync()
        expect((await p).issue).toBe('attente')
        expect(Date.now() - debut).toBeLessThanOrEqual(60_000)
    })

    it('autre route au même contrat, par l’appel fourni', async () => {
        const appeler = vi.fn(async () => new Response(JSON.stringify({ success: true }), { status: 200 }))
        expect((await verifierPaiement({ ref: 'R' }, '/api/autre', appeler)).issue).toBe('confirme')
        expect(appeler).toHaveBeenCalledWith('/api/autre', expect.objectContaining({ method: 'POST', body: '{"ref":"R"}' }))
    })
})

// ═══ Widget ═══════════════════════════════════════════════════

describe('ouvrirKkiapay : un seul retour, annulation seulement sans paiement lancé', () => {
    const KKIAPAY = 'https://widget-v3.kkiapay.me'

    /** Ouvre le widget ; `poste` = message de sa page, `sdk` = rappel de k.js. */
    function ouvrir() {
        const ecouteurs = new Set<(e: { origin: string; data: unknown }) => void>()
        const sdk: Record<string, (d?: unknown) => void> = {}
        vi.stubGlobal('window', {
            openKkiapayWidget: () => undefined,
            addKkiapayListener: (n: string, f: (d?: unknown) => void) => { sdk[n] = f },
            addEventListener: (_: string, f: (e: { origin: string; data: unknown }) => void) => ecouteurs.add(f),
            removeEventListener: (_: string, f: (e: { origin: string; data: unknown }) => void) => ecouteurs.delete(f),
        })
        const recus: string[] = []
        const ok = ouvrirKkiapay({ amount: 100, key: 'pk' }, {
            onTransaction: tx => recus.push(`transaction:${tx}`),
            onIncertain: () => recus.push('incertain'),
            onEchec: m => recus.push(`echec:${m ?? ''}`),
            onAnnule: () => recus.push('annule'),
        })
        const poste = (name: string, data?: unknown, origin = KKIAPAY) => [...ecouteurs].forEach(f => f({ origin, data: { name, data } }))
        return { ok, sdk, poste, recus, ecouteurs }
    }

    it('fermé sans rien lancer : annulé', async () => {
        const w = ouvrir()
        expect(w.ok).toBe(true)
        w.poste('INIT_WIDGET')
        w.poste('PAYMENT_ABORTED', { transactionId: 'tx-jamais-lancee' })
        await vi.runAllTimersAsync()
        expect(w.recus).toEqual(['annule'])
    })

    it('succès puis fermeture du widget : la transaction, jamais une annulation', async () => {
        const w = ouvrir()
        w.poste('PAYMENT_INIT')
        w.sdk.success({ transactionId: 'tx-1' })
        w.poste('PAYMENT_SUCCESS', { transactionId: 'tx-1' })
        w.sdk.aborted?.()
        w.poste('CLOSE_WIDGET')
        await vi.runAllTimersAsync()
        expect(w.recus).toEqual(['transaction:tx-1'])
        expect(w.ecouteurs.size).toBe(0)
    })

    it('fermeture quelques millisecondes AVANT le succès : le succès gagne', async () => {
        const w = ouvrir()
        w.poste('CLOSE_WIDGET')
        await vi.advanceTimersByTimeAsync(100)
        w.sdk.success({ transactionId: 'tx-1' })
        await vi.runAllTimersAsync()
        expect(w.recus).toEqual(['transaction:tx-1'])
    })

    it('paiement lancé puis fenêtre refermée : incertain, ou la transaction si elle est connue ; jamais annulé', async () => {
        const sans = ouvrir()
        sans.poste('PAYMENT_INIT')
        sans.sdk.aborted()
        await vi.runAllTimersAsync()
        expect(sans.recus).toEqual(['incertain'])

        const avec = ouvrir()
        avec.poste('PAYMENT_INIT')
        avec.poste('PENDING_PAYMENT', { transactionId: '' })
        avec.poste('PAYMENT_ABORTED', { transactionId: 'tx-2' })
        await vi.runAllTimersAsync()
        expect(avec.recus).toEqual(['transaction:tx-2'])
    })

    it('échec puis nouvel essai réussi dans la même fenêtre : seule la transaction payée remonte', async () => {
        const w = ouvrir()
        w.poste('PAYMENT_INIT')
        w.sdk.failed({ transactionId: 'tx-ko', reason: 'solde' })
        await vi.runAllTimersAsync()
        expect(w.recus).toEqual([])
        w.poste('PAYMENT_INIT')
        w.sdk.success({ transactionId: 'tx-ok' })
        await vi.runAllTimersAsync()
        expect(w.recus).toEqual(['transaction:tx-ok'])
    })

    it('échec puis fermeture : la transaction est revérifiée par le serveur ; sans transaction, échec simple', async () => {
        const avec = ouvrir()
        avec.poste('PAYMENT_INIT')
        avec.sdk.failed({ transactionId: 'tx-ko' })
        avec.poste('CLOSE_WIDGET')
        await vi.runAllTimersAsync()
        expect(avec.recus).toEqual(['transaction:tx-ko'])

        const sans = ouvrir()
        sans.poste('PAYMENT_INIT')
        sans.sdk.failed({ reason: 'numéro invalide' })
        sans.poste('CLOSE_WIDGET')
        await vi.runAllTimersAsync()
        expect(sans.recus).toEqual(['echec:numéro invalide'])
    })

    it('message d’une autre origine : ignoré', async () => {
        const w = ouvrir()
        for (const o of ['https://evil.test', 'https://kkiapay.me.evil.test', 'http://widget-v3.kkiapay.me']) w.poste('PAYMENT_SUCCESS', { transactionId: 'faux' }, o)
        w.sdk.aborted()
        await vi.runAllTimersAsync()
        expect(w.recus).toEqual(['annule'])
    })

    it('SDK absent : false, aucun retour', () => {
        vi.stubGlobal('window', {})
        expect(ouvrirKkiapay({ amount: 1, key: 'k' }, { onTransaction: () => { }, onIncertain: () => { }, onEchec: () => { }, onAnnule: () => { } })).toBe(false)
    })
})

// ═══ Pages : une seule lecture du contrat ═════════════════════

describe('pages de paiement', () => {
    const racine = path.resolve(__dirname, '..')
    const sources = ['app', 'components'].flatMap(d => readdirSync(path.join(racine, d), { recursive: true, encoding: 'utf8' })
        .map(f => path.join(d, f).replace(/\\/g, '/')))
        .filter(f => /\.tsx?$/.test(f) && !f.startsWith('app/api/'))
        .map(f => ({ f, s: readFileSync(path.join(racine, f), 'utf8') }))
    // Routes de confirmation : seule lib/verifier-paiement les appelle pour une page.
    const ROUTES = ['/api/checkout/verify', '/api/client/payment/confirm', '/api/documents/confirm-payment', '/api/logements/dossier', '/api/nationality/recherche-ancestrale']

    it('aucune page n’appelle elle-même une route de confirmation', () => {
        const appels = sources.filter(({ s }) => ROUTES.some(r => new RegExp(`etch\\(['"\`]${r}['"\`]`).test(s))).map(x => x.f)
        expect(appels).toEqual([])
    })

    it('aucune page qui annule une commande n’utilise la surveillance qui ignore si un paiement est lancé', () => {
        const fautives = sources.filter(({ s }) => s.includes('/api/checkout/cancel') && s.includes('surveillerAbandonKkiapay')).map(x => x.f)
        expect(fautives).toEqual([])
    })
})
