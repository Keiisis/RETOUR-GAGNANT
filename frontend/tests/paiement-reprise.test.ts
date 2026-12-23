// ══════════════════════════════════════════════════════════════
//  TESTS — Paiement pas encore tranché, page rechargée (22/12/2026).
//
//    · lib/verifier-paiement, useSuiviPaiement : garde locale par cible et reprise ;
//    · pages : pas de bouton « Payer » tant que le paiement est en vérification ;
//    · retour Zeyow : jamais « échoué » tant que rien n'est tranché ;
//    · page de paiement de l'application : un seul retour, jamais « annulé »
//      après un succès.
//
//  Aucun navigateur : les composants sont appelés comme des fonctions, avec
//  des hooks React réduits à l'essentiel. Fenêtre, réseau et stockage simulés.
// ══════════════════════════════════════════════════════════════
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { readFileSync, readdirSync } from 'node:fs'
import path from 'node:path'

// ─── React réduit : état, effets, dépendances ─────────────────

interface Cellule { v?: unknown; deps?: unknown[]; nettoyer?: void | (() => void) }
interface Instance { cellules: Cellule[]; i: number; effets: { c: Cellule; f: () => void | (() => void) }[]; sale: boolean; maj: () => void }
const hote = vi.hoisted(() => ({ courant: null as Instance | null }))

vi.mock('react', async (original) => {
    const m = await original<typeof import('react')>()
    const cellule = () => {
        const inst = hote.courant!
        return { inst, c: (inst.cellules[inst.i++] ??= {}) }
    }
    const change = (c: Cellule, deps?: unknown[]) => !c.deps || !deps || deps.some((d, k) => !Object.is(d, c.deps![k]))
    const useMemo = (f: () => unknown, deps?: unknown[]) => {
        const { c } = cellule()
        if (change(c, deps)) { c.v = f(); c.deps = deps ?? undefined }
        return c.v
    }
    const hooks = {
        useState: (initial: unknown) => {
            const { inst, c } = cellule()
            if (!('v' in c)) c.v = typeof initial === 'function' ? initial() : initial
            return [c.v, (n: unknown) => {
                const v = typeof n === 'function' ? n(c.v) : n
                if (Object.is(v, c.v)) return
                c.v = v
                inst.maj()
            }]
        },
        useRef: (initial: unknown) => { const { c } = cellule(); return (c.v ??= { current: initial }) },
        useMemo,
        useSyncExternalStore: (_abonner: unknown, lire: () => unknown) => lire(),
        use: (x: { valeur: unknown }) => x.valeur, // paramètres de page Next : promesse déjà résolue
        useCallback: (f: unknown, deps?: unknown[]) => useMemo(() => f, deps),
        useEffect: (f: () => void | (() => void), deps?: unknown[]) => {
            const { inst, c } = cellule()
            if (change(c, deps)) { c.deps = deps; inst.effets.push({ c, f }) }
        },
    }
    return { ...m, ...hooks, default: { ...m, ...hooks } }
})

type Noeud = { type: unknown; props: Record<string, unknown> }
const noeuds = (n: unknown): Noeud[] => {
    if (Array.isArray(n)) return n.flatMap(noeuds)
    if (!n || typeof n !== 'object' || !('props' in n)) return []
    const e = n as Noeud
    return [e, ...noeuds(e.props.children)]
}
const texte = (n: unknown): string => Array.isArray(n) ? n.map(texte).join(' ')
    : typeof n === 'string' || typeof n === 'number' ? String(n)
        : n && typeof n === 'object' && 'props' in n ? texte((n as Noeud).props.children) : ''

/** Monte un composant (ou un hook) ; chaque appel est une page rechargée. */
function monter<R>(composant: (p: never) => R, props: object = {}) {
    let rendu: R, occupe = false, demonte = false
    const inst: Instance = {
        cellules: [], i: 0, effets: [], sale: false,
        maj: () => { inst.sale = true; if (!occupe && !demonte) rendre() },
    }
    const rendre = () => {
        occupe = true
        for (let tours = 0; ; tours++) {
            if (tours > 40) throw new Error('rendu sans fin')
            Object.assign(inst, { sale: false, i: 0, effets: [] })
            hote.courant = inst
            rendu = composant(props as never)
            hote.courant = null
            for (const { c } of inst.effets) c.nettoyer?.()
            for (const { c, f } of inst.effets) c.nettoyer = f()
            if (!inst.sale) break
        }
        occupe = false
    }
    rendre()
    return {
        get rendu() { return rendu },
        get texte() { return texte(rendu) },
        trouver: (f: (n: Noeud) => boolean) => noeuds(rendu).find(f),
        cliquer: (libelle: RegExp) => {
            const b = noeuds(rendu).find(n => typeof n.props.onClick === 'function' && libelle.test(texte(n)))
            if (!b) throw new Error(`bouton absent : ${libelle}`)
            return (b.props.onClick as () => unknown)()
        },
        saisir: (libelle: string, value: string) => {
            const c = noeuds(rendu).find(n => n.props.placeholder === libelle)
            if (!c) throw new Error(`champ absent : ${libelle}`)
            ;(c.props.onChange as (e: unknown) => void)({ target: { value } })
        },
        demonter: () => { demonte = true; for (const c of inst.cellules) c.nettoyer?.() },
    }
}

// ─── Navigateur simulé ────────────────────────────────────────

vi.mock('@/lib/translation', () => ({
    useTranslation: () => ({ t: (s: string, v?: Record<string, unknown>) => s.replace(/\{(\w+)\}/g, (_, k) => String(v?.[k] ?? '')), lang: 'fr' }),
    T: ({ children }: { children: unknown }) => children,
}))
const adresse = vi.hoisted(() => ({ parametres: '' }))
vi.mock('next/navigation', () => ({ useSearchParams: () => new URLSearchParams(adresse.parametres), useRouter: () => ({}), useParams: () => ({ id: 'doc-1', slug: 'gala' }) }))
vi.mock('@/lib/ensurePaymentSDK', () => ({ ensureKkiapaySDK: async () => undefined, ensureFedaPaySDK: async () => undefined }))
/* Client du navigateur : client connecté, lectures rendues par table. */
const lectures = vi.hoisted(() => ({ tables: {} as Record<string, unknown> }))
vi.mock('@/lib/supabase', () => {
    const lire = (table: string) => {
        const q: Record<string, unknown> = { then: (ok: (v: unknown) => unknown) => Promise.resolve({ data: lectures.tables[table] ?? null, error: null }).then(ok) }
        for (const m of ['select', 'eq', 'or', 'single', 'maybeSingle']) q[m] = () => q
        return q
    }
    const session = { user: { id: 'client-1', email: 'client@test.bj' } }
    return { supabase: { from: lire, auth: { getSession: async () => ({ data: { session } }), onAuthStateChange: () => ({ data: { subscription: { unsubscribe: () => undefined } } }) } } }
})
vi.mock('@/app/actions/ai-proposals', () => ({
    getProposalBySecret: async () => ({ success: true, items: [], proposal: { id: 'prop-1', status: 'ready', client_name: 'Jane Doe', client_email: 'client@test.bj', destination: 'Ouidah', total_amount: 1000, currency: 'XOF' } }),
}))
vi.mock('@/lib/store/cartStore', () => ({ useCart: () => ({ items: [{ id: 'p-1', title: 'Pagne', price: 1000, quantity: 2 }], totalAmount: 2000, clearCart: () => undefined }) }))
vi.mock('@/lib/nationality-flow', () => ({ natFetch: (url: string, init: RequestInit) => fetch(url, init) }))
// framer-motion garde le vrai React : son seul hook appelé par la page Logement est remplacé.
vi.mock('framer-motion', async (original) => ({ ...(await original<typeof import('framer-motion')>()), useReducedMotion: () => false }))
vi.mock('@/lib/analytics', () => ({ trackEvent: () => undefined }))

import { useSuiviPaiement } from '@/lib/verifier-paiement'
import FaConsultationBooking from '@/components/services/FaConsultationBooking'
import ProgrammeLogementsPage from '@/app/(routes)/services/logement/programme/page'
import ZeyowReturnPage from '@/app/boutique/payment/return/page'
import MobilePaymentPage from '@/app/mobile-payment/page'
import PermisBooking from '@/components/services/PermisBooking'
import EventDetailPage from '@/app/(routes)/evenements/[slug]/EventDetailClient'
import ComplementAncestralPage from '@/app/(routes)/nationalite/complement-ancestral/page'
import ClientPayerPage from '@/app/client/payer/[id]/page'
import ClientPortalPage from '@/app/portail/[id]/page'
import ProposalPaymentPage from '@/app/p/[secret]/paiement/page'
import { PaymentModal } from '@/components/boutique/PaymentModal'
import { CartCheckoutModal } from '@/components/boutique/CartCheckoutModal'
import { usePaiementSejour } from '@/components/sejours/paiement-sejour'
import ReglagesNationalitePage from '@/app/admin/nationalite/settings/page'
import AdminLogementsPage from '@/app/admin/logements/page'

const stock = new Map<string, string>()
const ATTENTE = { status: 202, corps: { success: false, pending: true } }
const PAYE = { status: 200, corps: { success: true } }
const FERMEE = { status: 409, corps: { success: false, code: 'COMMANDE_NON_PAYABLE' } }
const REFUS = { status: 400, corps: { success: false, code: 'PAIEMENT_REFUSE' } }
const serveur = { verify: ATTENTE as { status: number; corps: unknown }, appels: [] as { url: string; corps: Record<string, unknown> }[] }
/** Événements du widget Kkiapay, joués par le test. */
let widget: { config: Record<string, unknown>; sdk: Record<string, (d?: unknown) => void> }

const REPONSES: Record<string, unknown> = {
    '/api/settings/payment': { kkiapay_enabled: 'true', kkiapay_public_key: 'pk' },
    '/api/services/fa-checkout': { success: true, order_id: 'cmd-fa-0001', amount_xof: 1000 },
    '/api/events?admin=false': { events: [{ id: 'ev-1', slug: 'gala', title: 'Gala', price_standard: 1000, price_vip: 0, max_capacity: 0, start_date: '2999-01-01T18:00:00Z', currency: 'XOF' }] },
    '/api/portail/doc-1': { doc: { id: 'doc-1', type: 'devis', status: 'accepte', numero: 'D-1', total: 1000, currency: 'XOF', items: [], client_nom: 'Doe' }, deja_paye: 0, reste_xof: 1000 },
    '/api/logements/lead': { success: true, lead_id: 'lead-1' },
    '/api/logements/dossier-fee': { amount: 100, currency: 'EUR' },
    '/api/logements/dossier-fee/checkout': { order_id: 'cmd-lgt-0001', amount_xof: 65596 },
}
const verifs = () => serveur.appels.filter(a => ['/api/checkout/verify', '/api/checkout/zeyow/confirm', '/api/logements/dossier',
    '/api/client/payment/confirm', '/api/documents/confirm-payment', '/api/nationality/recherche-ancestrale'].includes(a.url))

beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-12-22T10:00:00Z'))
    stock.clear()
    serveur.verify = ATTENTE
    serveur.appels = []
    widget = { config: {}, sdk: {} }
    adresse.parametres = ''
    vi.stubGlobal('localStorage', {
        getItem: (k: string) => stock.get(k) ?? null,
        setItem: (k: string, v: string) => { stock.set(k, v) },
        removeItem: (k: string) => { stock.delete(k) },
    })
    vi.stubGlobal('window', {
        openKkiapayWidget: (c: Record<string, unknown>) => { widget.config = c },
        addKkiapayListener: (n: string, f: (d?: unknown) => void) => { widget.sdk[n] = f },
        addEventListener: () => undefined, removeEventListener: () => undefined,
        matchMedia: () => ({ matches: false, addEventListener: () => undefined, removeEventListener: () => undefined }),
        location: { href: '', search: '', origin: 'https://exemple.test', pathname: '/' },
    })
    lectures.tables = { documents_financiers: { id: 'doc-1', numero: 'F-1', type: 'facture', status: 'envoye', total: 1000, currency: 'XOF', client_email: 'client@test.bj' } }
    vi.stubGlobal('alert', () => undefined)
    // Chargement des modules de paiement : balises ignorées.
    vi.stubGlobal('document', { createElement: () => ({}), querySelector: () => null, getElementById: () => null, head: { appendChild: () => undefined }, body: { appendChild: () => undefined, removeChild: () => undefined } })
    vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
        const u = String(url)
        serveur.appels.push({ url: u, corps: init?.body ? JSON.parse(String(init.body)) : {} })
        const verif = verifs().some(a => a.url === u)
        return new Response(JSON.stringify(verif ? serveur.verify.corps : REPONSES[u] ?? {}), { status: verif ? serveur.verify.status : 200 })
    })
})
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals() })
const attendre = (ms = 61_000) => vi.advanceTimersByTimeAsync(ms)

// ═══ Le hook ══════════════════════════════════════════════════

describe('useSuiviPaiement : garde par cible, reprise au chargement', () => {
    const ouvrir = (cible: string | null = 'document:1') => {
        const conclu: string[] = []
        const page = monter(() => useSuiviPaiement(cible, issue => { conclu.push(issue) }))
        return { page, conclu }
    }
    const DEMANDE = { order_id: 'o-1', transaction_id: 'tx-1' }
    const lancer = async () => {
        const a = ouvrir()
        void a.page.rendu.verifier(DEMANDE, 'tx-1')
        await attendre()
        return a
    }

    it('en vérification, page rechargée : suivi affiché aussitôt, même demande renvoyée, puis confirmée une fois', async () => {
        const a = await lancer()
        expect(a.page.rendu.suivi).toEqual({ issue: 'attente', ref: 'tx-1' })
        a.page.demonter()
        serveur.appels = []

        const b = ouvrir()
        await attendre(0)
        expect(b.page.rendu.suivi).toEqual({ issue: 'attente', ref: 'tx-1' })
        serveur.verify = PAYE
        await attendre()
        expect(verifs().every(v => JSON.stringify(v.corps) === JSON.stringify(DEMANDE))).toBe(true)
        expect(b.conclu).toEqual(['confirme'])
        expect(b.page.rendu.suivi).toBeNull()
        expect(stock.size).toBe(0)
    })

    it('page fermée PENDANT la vérification : gardée quand même', async () => {
        const a = ouvrir()
        void a.page.rendu.verifier(DEMANDE, 'tx-1')
        a.page.demonter()
        serveur.verify = PAYE
        await attendre()
        expect(a.conclu).toEqual([]) // personne à qui le dire : la garde reste
        const b = ouvrir()
        await attendre()
        expect(b.conclu).toEqual(['confirme'])
    })

    it('refus : nouvel essai permis tout de suite et après rechargement', async () => {
        await lancer()
        serveur.verify = REFUS
        const b = ouvrir()
        await attendre()
        expect(b.conclu).toEqual(['refuse'])
        expect(b.page.rendu.suivi).toBeNull()
        const c = ouvrir()
        await attendre()
        expect(c.page.rendu.suivi).toBeNull()
    })

    it('à régulariser : affiché au rechargement sans rappeler le serveur (l’équipe serait prévenue deux fois), oublié après 24 h', async () => {
        serveur.verify = FERMEE
        await lancer()
        serveur.appels = []
        const b = ouvrir()
        await attendre()
        expect(b.page.rendu.suivi).toEqual({ issue: 'a_regulariser', ref: 'tx-1' })
        expect(verifs()).toHaveLength(0)
        vi.setSystemTime(Date.now() + 24 * 3_600_000)
        const c = ouvrir()
        await attendre()
        expect(c.page.rendu.suivi).toBeNull()
    })

    it('toujours pas tranché au bout de 90 min : le serveur est redemandé, puis le bouton revient', async () => {
        await lancer()
        vi.setSystemTime(Date.now() + 91 * 60_000)
        serveur.appels = []
        const b = ouvrir()
        await attendre(0)
        expect(b.page.rendu.suivi?.issue).toBe('attente')
        await attendre()
        expect(verifs().length).toBeGreaterThan(0)
        expect(b.page.rendu.suivi).toBeNull()
        expect(b.conclu).toEqual([])
    })

    it('fenêtre refermée sans transaction : attente affichée, commande relue, confirmée dès que le webhook l’a soldée', async () => {
        const a = ouvrir()
        a.page.rendu.garder({ order_id: 'o-1' }, 'O-1')
        expect(a.page.rendu.suivi).toEqual({ issue: 'attente', ref: 'O-1' })
        await attendre(4_000)
        serveur.verify = PAYE
        await attendre()
        expect(a.conclu).toEqual(['confirme'])
    })

    it('une autre cible, ou aucune, n’est pas bloquée', async () => {
        await lancer()
        for (const cible of ['document:2', null]) {
            const b = ouvrir(cible)
            await attendre()
            expect(b.page.rendu.suivi).toBeNull()
        }
    })

    it('stockage interdit (navigation privée) : la vérification marche, sans reprise', async () => {
        vi.stubGlobal('localStorage', { getItem: () => { throw new Error('refusé') }, setItem: () => { throw new Error('refusé') }, removeItem: () => { throw new Error('refusé') } })
        serveur.verify = PAYE
        expect((await lancer()).conclu).toEqual(['confirme'])
    })
})

// ═══ Pages ════════════════════════════════════════════════════

describe('Consultation Fa : du paiement au rechargement', () => {
    const options = [{ label: 'Présentiel', price: '350 €' }]
    const PAYER = /^Payer/

    it('en vérification puis rechargée : plus aucun bouton « Payer », puis « réservée » quand le serveur confirme', async () => {
        const a = monter(FaConsultationBooking, { options })
        await attendre(0)
        a.saisir('Nom complet', 'Jane Doe'); a.saisir('Email', 'jane@test.bj'); a.saisir('Téléphone (WhatsApp)', '+229 01')
        ;(a.trouver(n => n.props.type === 'checkbox')!.props.onChange as (e: unknown) => void)({ target: { checked: true } })
        void a.cliquer(PAYER)
        await attendre(0)
        expect(widget.config).toMatchObject({ data: JSON.stringify({ order_id: 'cmd-fa-0001' }) })
        widget.sdk.success({ transactionId: 'tx-fa' })
        await attendre()
        expect(a.texte).toContain('Paiement en cours de vérification')
        a.demonter()

        const b = monter(FaConsultationBooking, { options })
        await attendre(0)
        expect(b.texte).toContain('Paiement en cours de vérification')
        expect(b.texte).toContain('tx-fa')
        expect(b.trouver(n => typeof n.props.onClick === 'function' && PAYER.test(texte(n)))).toBeUndefined()
        serveur.verify = PAYE
        await attendre()
        expect(b.texte).toContain('Consultation réservée')
    })
})

describe('chaque page de paiement, rechargée pendant une vérification', () => {
    const inclus = (racine: unknown, nom: string) => noeuds(racine).find(n => (n.type as { name?: string })?.name === nom)!.type as () => unknown
    const PAGES: [string, string, string, () => { texte: string }, string][] = [
        ['permis', 'service:permis', '/api/checkout/verify', () => monter(PermisBooking), 'Inscription confirmée'],
        ['événement', 'evenement:gala', '/api/checkout/verify', () => monter(EventDetailPage), 'Inscription confirmée'],
        ['recherche ancestrale', 'ancestral:RG-NAT-1', '/api/nationality/recherche-ancestrale', () => { adresse.parametres = 'ref=RG-NAT-1'; return monter(inclus(ComplementAncestralPage(), 'ComplementAncestralContent')) }, 'Demande confirmée'],
        ['facture client', 'document:doc-1', '/api/client/payment/confirm', () => monter(ClientPayerPage), 'Paiement confirmé !'],
        ['portail', 'document:doc-1', '/api/documents/confirm-payment', () => monter(ClientPortalPage), ''],
        ['proposition', 'proposition:sec', '/api/checkout/verify', () => monter(ProposalPaymentPage, { params: { valeur: { secret: 'sec' } } }), 'Réservation confirmée !'],
        ['produit', 'produit:p-1', '/api/checkout/verify', () => monter(PaymentModal, { product: { id: 'p-1', title: 'Pagne', price: 1000 }, quantity: 1, isOpen: true, onClose: () => undefined }), 'Votre commande a été confirmée'],
        ['panier', 'panier:p-1x2', '/api/checkout/verify', () => monter(CartCheckoutModal, { isOpen: true, onClose: () => undefined }), 'Votre commande a été confirmée'],
    ]
    const BOUTON_PAYER = /^\s*(Payer|PAYER|Procéder|Continuer|Kkiapay|Réserver|Valider et payer)/

    it.each(PAGES)('%s : « en vérification », aucun bouton de paiement, puis confirmé', async (_n, cible, url, ouvrir, confirme) => {
        stock.set(`rgb-paiement:${cible}`, JSON.stringify({ demande: { order_id: 'o-1', transaction_id: 'tx-garde' }, url, ref: 'tx-garde', issue: 'attente', le: Date.now() }))
        const p = ouvrir() as ReturnType<typeof monter>
        await attendre(10)
        expect(p.texte).toContain('Paiement en cours de vérification')
        expect(p.texte).toContain('tx-garde')
        expect(p.trouver(n => typeof n.props.onClick === 'function' && BOUTON_PAYER.test(texte(n)))).toBeUndefined()
        expect(verifs()[0]).toMatchObject({ url, corps: { transaction_id: 'tx-garde' } })
        serveur.verify = PAYE
        await attendre()
        expect(p.texte).not.toContain('Paiement en cours de vérification')
        expect(p.texte.toLowerCase()).toContain(confirme.toLowerCase())
        expect(stock.size).toBe(0)
    })

    it('séjour : repris par occasion, sans bouton, puis « payé »', async () => {
        stock.set('rgb-paiement:sejour:vodun', JSON.stringify({ demande: { order_id: 'o-1', transaction_id: 'tx-garde' }, url: '/api/checkout/verify', ref: 'tx-garde', issue: 'attente', le: Date.now() }))
        const p = monter(() => usePaiementSejour('vodun'))
        await attendre(10)
        expect(p.rendu).toMatchObject({ etat: 'suivi', occupe: false })
        expect(p.rendu.message).toContain('tx-garde')
        serveur.verify = PAYE
        await attendre()
        expect(p.rendu.etat).toBe('paye')
    })
})

describe('recherche ancestrale : le bouton suit le tarif de l’admin', () => {
    const tarif = (recherche_ancestrale_amount?: unknown, recherche_ancestrale_currency?: string) => {
        lectures.tables.page_sections = { content: { recherche_ancestrale_amount, recherche_ancestrale_currency } }
    }
    const ouvrir = async () => {
        adresse.parametres = 'ref=RG-NAT-1'
        const contenu = noeuds(ComplementAncestralPage()).find(n => (n.type as { name?: string })?.name === 'ComplementAncestralContent')!
        const p = monter(contenu.type as () => unknown)
        await attendre(0)
        return p
    }
    const bouton = (p: Awaited<ReturnType<typeof ouvrir>>, libelle: RegExp) => p.trouver(n => n.type === 'button' && libelle.test(texte(n)))!
    afterEach(() => { delete REPONSES['/api/settings/currency'] })

    it.each([
        ['non saisi', () => undefined],
        ['à zéro', () => tarif(0)],
        ['devise sans taux', () => tarif(100, 'USD')],
    ])('tarif %s : « Prix indisponible », aucun moyen de paiement cliquable', async (_n, regler) => {
        regler()
        const p = await ouvrir()
        expect(p.texte).toContain('Prix indisponible')
        expect(p.texte).not.toMatch(/250|NaN|undefined/)
        expect(bouton(p, /Kkiapay/).props.disabled).toBe(true)
        expect(bouton(p, /^\s*Prix indisponible/).props.disabled).toBe(true)
    })

    it.each([
        ['EUR, parité fixe', 100, 'EUR', null, '100 €', 65596],
        ['XOF', 70000, 'XOF', null, '70000 FCFA', 70000],
        ['USD au taux de la table', 100, 'USD', [{ code: 'USD', exchange_rate_to_base: 600 }], '100 USD', 60000],
    ])('tarif en %s : bouton actif, montant converti remis au widget', async (_n, montant, devise, taux, affiche, xof) => {
        tarif(montant, devise)
        REPONSES['/api/settings/currency'] = taux
        const p = await ouvrir()
        expect(p.texte).toContain(affiche.split(' ')[1])
        expect(p.texte).not.toContain('Prix indisponible')
        expect(bouton(p, /Kkiapay/).props.disabled).toBe(false)
        p.cliquer(/Kkiapay/)
        expect(widget.config).toMatchObject({ amount: xof })
    })
})

describe('Logement : commande créée avant le widget', () => {
    /** Ouvre la fenêtre « Composer mon dossier », rendue à part. */
    const fenetre = async () => {
        const page = monter(ProgrammeLogementsPage)
        await attendre(0)
        page.cliquer(/^Composer$/)
        const n = page.trouver(x => (x.type as { name?: string })?.name === 'LeadModal')!
        return monter(n.type as () => unknown, n.props)
    }

    it('le widget porte la commande et le montant du serveur ; rechargée, la fenêtre dit « en vérification »', async () => {
        const a = await fenetre()
        await attendre(0)
        a.saisir('Nom *', 'Doe'); a.saisir('Email', 'jane@test.bj')
        void a.cliquer(/^Envoyer/)
        await attendre(0)
        void a.cliquer(/^Kkiapay/)
        await attendre(0)
        expect(serveur.appels.find(x => x.url === '/api/logements/dossier-fee/checkout')?.corps).toMatchObject({ nom: 'Doe', email: 'jane@test.bj', lead_id: 'lead-1', payment_method: 'kkiapay' })
        expect(widget.config).toMatchObject({ amount: 65596, data: JSON.stringify({ order_id: 'cmd-lgt-0001' }) })
        widget.sdk.success({ transactionId: 'tx-lgt' })
        await attendre()
        expect(verifs()[0]).toMatchObject({ url: '/api/checkout/verify', corps: { order_id: 'cmd-lgt-0001', transaction_id: 'tx-lgt' } })
        a.demonter()

        const b = await fenetre()
        await attendre(0)
        expect(b.texte).toContain('Paiement en cours de vérification')
        expect(b.texte).not.toMatch(/Kkiapay|Envoyer/)
        serveur.verify = PAYE
        await attendre()
        expect(b.texte).toContain('Dossier ouvert.')
    })

    it('tarif non saisi par l’admin : aucun prix inventé, demande enregistrée, aucun bouton de paiement', async () => {
        const saisi = REPONSES['/api/logements/dossier-fee']
        REPONSES['/api/logements/dossier-fee'] = { amount: null, currency: 'EUR', defini: false }
        try {
            const a = await fenetre()
            await attendre(0)
            expect(a.texte).toContain('Tarif pas encore disponible')
            expect(a.texte).not.toMatch(/250|€|FCFA/)
            a.saisir('Nom *', 'Doe'); a.saisir('Email', 'jane@test.bj')
            void a.cliquer(/^Envoyer/)
            await attendre(0)
            expect(a.texte).toContain('Votre demande est bien enregistrée')
            expect(a.texte).not.toMatch(/250|€|FCFA|Kkiapay/)
        } finally {
            REPONSES['/api/logements/dossier-fee'] = saisi
        }
    })
})

describe('réglages admin : un tarif absent de la base ne s’affiche jamais comme enregistré', () => {
    const montants = (p: { rendu: unknown }) => noeuds(p.rendu).filter(n => n.type === 'input' && n.props.type === 'number').map(n => n.props.value)

    it.each<[string, unknown, (number | '')[]]>([
        ['aucun réglage', null, ['', '']],
        ['recherche ancestrale jamais saisie', { id: 's-1', content: { amount: 100, currency: 'EUR' } }, [100, '']],
        ['tarifs enregistrés', { id: 's-1', content: { amount: 100, currency: 'EUR', recherche_ancestrale_amount: 300 } }, [100, 300]],
    ])('nationalité, %s', async (_cas, ligne, attendu) => {
        lectures.tables.page_sections = ligne
        const p = monter(ReglagesNationalitePage)
        await attendre(0)
        expect(montants(p)).toEqual(attendu)
        expect(p.texte).not.toContain('250')
        expect(p.texte.includes('Non enregistré')).toBe(attendu.includes(''))
    })

    it('logement : champ vide tant que rien n’est saisi, sinon le tarif enregistré', async () => {
        const saisi = REPONSES['/api/logements/dossier-fee']
        const lu = async () => { const p = monter(AdminLogementsPage); await attendre(0); return montants(p)[0] }
        expect(await lu()).toBe(100)
        REPONSES['/api/logements/dossier-fee'] = { amount: null, currency: 'EUR', defini: false }
        try { expect(await lu()).toBe('') } finally { REPONSES['/api/logements/dossier-fee'] = saisi }
    })
})

describe('retour Zeyow : « échoué » seulement quand c’est tranché', () => {
    const page = () => {
        const racine = ZeyowReturnPage()
        const contenu = noeuds(racine).find(n => (n.type as { name?: string })?.name === 'ZeyowReturnContent')!
        return monter(contenu.type as () => unknown)
    }
    beforeEach(() => { adresse.parametres = 'order_id=cmd-zy-0001' })

    it.each([['webhook pas arrivé', ATTENTE], ['serveur en panne', { status: 503, corps: { success: false } }]])('%s après une minute : en cours de vérification', async (_n, r) => {
        serveur.verify = r
        const p = page()
        await attendre()
        expect(p.texte).toContain('Paiement en cours de vérification')
        expect(p.texte).toContain('CMD-ZY-0')
        expect(p.texte).not.toContain('Paiement échoué')
    })

    it('confirmé, puis refusé par le prestataire', async () => {
        serveur.verify = PAYE
        const ok = page()
        await attendre()
        expect(ok.texte).toContain('Paiement confirmé')
        serveur.verify = REFUS
        const ko = page()
        await attendre()
        expect(ko.texte).toContain('Paiement échoué')
    })
})

describe('page de paiement de l’application : un seul retour', () => {
    let retours: string[]
    let script: { onload?: () => void }
    const ouvrir = (parametres: string) => {
        adresse.parametres = parametres
        vi.stubEnv('NEXT_PUBLIC_KKIAPAY_PUBLIC_KEY', 'pk')
        retours = []
        script = {}
        vi.stubGlobal('document', { createElement: () => script, querySelector: () => null, body: { appendChild: () => undefined, removeChild: () => undefined } })
        Object.defineProperty(window, 'location', { value: { set href(v: string) { retours.push(v) } } })
        const contenu = noeuds(MobilePaymentPage()).find(n => (n.type as { name?: string })?.name === 'MobilePaymentContent')!
        const p = monter(contenu.type as () => unknown)
        script.onload!()
        return p
    }
    afterEach(() => { vi.unstubAllEnvs() })

    it('succès puis fermeture de la fenêtre : « success » seul, jamais « canceled »', async () => {
        const p = ouvrir('amount=1000&service=Fa&callbackUrl=https://app.test/retour')
        widget.sdk.success({ transactionId: 'tx-1' })
        widget.sdk.close?.()
        widget.sdk.aborted?.()
        await attendre()
        expect(retours).toEqual(['https://app.test/retour?status=success&transactionId=tx-1'])
        expect(p.texte).toContain('Paiement réussi')
    })

    it('fermée sans payer : « canceled » ; échec : « failed »', async () => {
        ouvrir('amount=1000')
        widget.sdk.aborted()
        await attendre()
        expect(retours).toEqual(['retourgagnant://payment-canceled'])
        ouvrir('amount=1000')
        widget.sdk.failed({ reason: 'solde' })
        widget.sdk.aborted()
        await attendre()
        expect(retours).toEqual(['retourgagnant://payment-failed'])
    })

    it('adresse de retour en `javascript:` : jamais suivie', async () => {
        ouvrir('amount=1000&callbackUrl=javascript:alert(1)//')
        widget.sdk.success({ transactionId: 'tx-1' })
        await attendre()
        expect(retours).toEqual(['retourgagnant://payment-success?transactionId=tx-1'])
    })
})

describe('toutes les pages qui font payer', () => {
    it('passent par useSuiviPaiement (seul le retour Zeyow, sans bouton, vérifie directement)', () => {
        const racine = path.resolve(__dirname, '..')
        const directes = ['app', 'components'].flatMap(d => readdirSync(path.join(racine, d), { recursive: true, encoding: 'utf8' })
            .map(f => path.join(d, f).replace(/\\/g, '/')))
            .filter(f => /\.tsx?$/.test(f) && !f.startsWith('app/api/'))
            .filter(f => /ouvrirKkiapay|verifierPaiement\(/.test(readFileSync(path.join(racine, f), 'utf8')))
            .filter(f => !readFileSync(path.join(racine, f), 'utf8').includes('useSuiviPaiement('))
        expect(directes.sort()).toEqual(['app/boutique/payment/return/page.tsx', 'app/mobile-payment/page.tsx'])
    })
})
