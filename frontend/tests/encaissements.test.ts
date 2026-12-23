// ══════════════════════════════════════════════════════════════
//  TESTS — Total encaissé d'une période (lib/encaissements) : le même montant
//  dans l'aperçu du tableau de bord, la clôture mensuelle et l'export FEC, et
//  chaque encaissement compté une seule fois.
//
//  Aucune base, aucun réseau, aucun fichier .env : Supabase est une base en
//  mémoire. Montants et taux : valeurs de test, pas des tarifs.
// ══════════════════════════════════════════════════════════════
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { NextRequest } from 'next/server'

vi.hoisted(() => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://exemple.supabase.co'
    process.env.SUPABASE_SERVICE_ROLE_KEY = 'cle-service-test'
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'cle-anon-test'
})

// ─── Base en mémoire ──────────────────────────────────────────

type Ligne = Record<string, unknown>
const base = vi.hoisted(() => ({ tables: {} as Record<string, Ligne[]>, panne: {} as Record<string, string> }))

function fauxClient() {
    return {
        from(table: string) {
            const e = {
                op: 'select' as 'select' | 'insert' | 'update', valeurs: null as null | Ligne, champs: null as null | string[],
                filtres: [] as ((l: Ligne) => boolean)[], une: false, de: 0, a: Infinity,
            }
            const lignes = () => (base.tables[table] ??= [])
            const executer = () => {
                if (base.panne[table]) return { data: null, error: { message: base.panne[table] } }
                let res: Ligne[]
                if (e.op === 'insert') { res = [{ id: crypto.randomUUID(), ...e.valeurs }]; lignes().push(res[0]) }
                else res = lignes().filter(l => e.filtres.every(f => f(l)))
                if (e.op === 'update') for (const l of res) Object.assign(l, e.valeurs)
                // Comme PostgREST : seules les colonnes demandées reviennent, 1 000 lignes au plus.
                res = res.slice(e.de, Math.min(e.a, e.de + 999) + 1)
                    .map(l => (e.champs ? Object.fromEntries(e.champs.map(c => [c, l[c] ?? null])) : { ...l }))
                return { data: e.une ? (res[0] ?? null) : res, error: null }
            }
            const compare = (v: unknown, w: unknown) => new Date(String(v)).getTime() - new Date(String(w)).getTime()
            const filtre = (f: (l: Ligne) => boolean) => { e.filtres.push(f); return q }
            const q: Record<string, unknown> = {
                select(c?: string) { e.champs = c && c.trim() !== '*' ? c.split(',').map(x => x.trim()) : null; return q },
                insert(v: Ligne) { e.op = 'insert'; e.valeurs = v; return q },
                update(v: Ligne) { e.op = 'update'; e.valeurs = v; return q },
                eq: (c: string, v: unknown) => filtre(l => l[c] === v),
                or: (expr: string) => {
                    const conds = expr.split(',').map(s => s.split('.'))
                    return filtre(l => conds.some(([c, op, v]) => (op === 'is' ? l[c] == null : l[c] === v)))
                },
                in: (c: string, vs: unknown[]) => filtre(l => vs.includes(l[c])),
                gte: (c: string, v: unknown) => filtre(l => l[c] != null && compare(l[c], v) >= 0),
                lt: (c: string, v: unknown) => filtre(l => l[c] != null && compare(l[c], v) < 0),
                order: () => q,
                limit: () => q,
                range(de: number, a: number) { e.de = de; e.a = a; return q },
                single() { e.une = true; return q },
                maybeSingle() { e.une = true; return q },
                then(ok: (v: unknown) => unknown, ko: (x: unknown) => unknown) { return Promise.resolve(executer()).then(ok, ko) },
            }
            return q
        },
    }
}
vi.mock('@supabase/supabase-js', () => ({ createClient: () => fauxClient() }))
const acces = vi.hoisted(() => ({ admin: true }))
vi.mock('@/lib/api-auth', () => ({
    verifyApiAuth: async () => (acces.admin
        ? { authenticated: true, userId: 'admin-1', role: 'admin' }
        : { authenticated: false, error: new Response(null, { status: 401 }) }),
}))
vi.mock('@/lib/api-guard', () => ({ requireStaff: async () => ({ ok: true, isAdmin: true, userId: 'agent-1' }) }))
vi.mock('@/lib/supabase-serveur', () => ({ supabaseServeur: fauxClient() }))
vi.mock('@/lib/cron-journal', () => ({ executerCron: (_nom: string, _req: Request, f: () => Promise<Response>) => f() }))
const courriel = vi.hoisted(() => ({ html: '' }))
vi.mock('@/lib/email', () => ({ sendEmail: async (m: { html: string }) => { courriel.html = m.html; return { success: true } } }))
const taux = vi.hoisted(() => ({ xof: {} as Record<string, number> }))
vi.mock('@/lib/server-rates', () => ({ getRatesXOF: async () => taux.xof }))

import { POST as cloturer, DELETE as rouvrir } from '@/app/api/admin/comptabilite/cloture/route'
import { GET as exporter } from '@/app/api/admin/comptabilite/fec/route'
import { GET as donnees } from '@/app/api/admin/comptabilite/route'
import { GET as donneesAgent } from '@/app/api/agent/comptabilite/route'
import { GET as rapportMensuel } from '@/app/api/reports/monthly/route'
import { GET as rapportHebdo } from '@/app/api/cron/weekly-kpi/route'
import { bornesMois, encaissementsPeriode, commandesSansFacture } from '@/lib/encaissements'
import { rateOf, setRates } from '@/lib/currency-convert'

// ─── Jeux de données ──────────────────────────────────────────

const MOIS = '2026-10'
const CMD = 'a1b2c3d4-0000-4000-8000-000000000001'
const PROP = 'a976a4fc-0a2f-4000-8000-000000000009'

let n = 0
const facture = (l: Ligne = {}): Ligne => ({
    id: `f-${++n}`, numero: `FAC-${n}`, type: 'facture', status: 'paye', total: 10_000, total_tva: 0, sous_total: null, currency: 'XOF',
    exchange_rate_applied: 1, created_at: '2026-10-10T10:00:00Z', paid_at: '2026-10-10T10:00:00Z', notes: null, payment_transaction_id: null, ...l,
})
const saisi = (l: Ligne = {}): Ligne => ({ id: `p-${++n}`, document_id: null, montant: 5_000, type: 'virement', date_paiement: '2026-10-12', reference: null, notes: null, ...l })
const commande = (l: Ligne = {}): Ligne => ({ id: CMD, amount: 7_000, currency: 'XOF', payment_status: 'completed', created_at: '2026-10-15T09:00:00Z', transaction_id: 'tx-cmd', ...l })

const appel = (chemin: string, method = 'GET', corps?: unknown) =>
    new NextRequest(`https://exemple.bj${chemin}`, { method, ...(corps ? { body: JSON.stringify(corps) } : {}) })

async function cloture(periode = MOIS) {
    const r = await cloturer(appel('/api/admin/comptabilite/cloture', 'POST', { periode }))
    return { status: r.status, ...(await r.json()) as { error?: string; cloture?: Ligne } }
}
/** Total encaissé figé par la clôture d'un mois. */
const fige = async (periode = MOIS) => (await cloture(periode)).cloture?.total_encaisse

/** Somme des entrées de trésorerie de l'export .txt (journaux banque et caisse, comptes 521 et 571). */
async function exporte(periode = MOIS) {
    const txt = await (await exporter(appel(`/api/admin/comptabilite/fec?periode=${periode}&format=txt`))).text()
    return txt.split('\r\n').slice(1).map(l => l.split('\t'))
        .filter(c => ['BQ', 'CA'].includes(c[0]) && /^5[27]1/.test(c[4]))
        .reduce((s, c) => s + parseFloat(c[11].replace(',', '.')), 0)
}

/** Ce que montre l'écran avant clôture : données de la route admin, taux du navigateur. */
async function apercu(periode = MOIS) {
    const j = await (await donnees(appel('/api/admin/comptabilite'))).json()
    setRates(taux.xof)
    return encaissementsPeriode({ factures: j.docs, paiements: j.paiements, commandes: j.orders, taux: rateOf, ...bornesMois(periode) })
}

beforeEach(() => {
    n = 0
    acces.admin = true
    base.panne = {}
    base.tables = { documents_financiers: [], paiements_manuels: [], orders: [], depenses: [], clotures_mensuelles: [], clotures_audit: [] }
    taux.xof = { XOF: 1, FCFA: 1, EUR: 655.957, USD: 600 }
})

// ─── Chaque encaissement une fois ─────────────────────────────

describe('total encaissé figé par la clôture', () => {
    it('facture payée en ligne, sans encaissement saisi : comptée une fois', async () => {
        base.tables.documents_financiers = [facture({ total: 170_549 })]
        expect(await fige()).toBe(170_549)
    })

    it('facture payée AVEC son encaissement saisi : comptée une fois', async () => {
        const f = facture({ total: 60_000 })
        base.tables.documents_financiers = [f, facture({ total: 1_000 })]
        base.tables.paiements_manuels = [saisi({ document_id: f.id, montant: 60_000, type: 'carte', reference: 'tx-1' })]
        expect(await fige()).toBe(61_000)
    })

    it.each([
        ['par sa référence dans les notes', { notes: 'Facture auto-générée : Boutique en ligne\nCommande: A1B2C3D4\nMéthode: kkiapay' }],
        ['par la transaction en colonne', { payment_transaction_id: 'tx-cmd' }],
        ['par la transaction dans les notes', { notes: 'Paiement en ligne (kkiapay)\nTransaction: tx-cmd\nOrigine: mobile' }],
    ])('vente boutique facturée, reliée %s : comptée une fois', async (_, lien) => {
        base.tables.orders = [commande()]
        base.tables.documents_financiers = [facture({ total: 7_000, ...lien })]
        expect(await fige()).toBe(7_000)
    })

    it('ancienne commande réglée sans facture : comptée ; abandonnée ou remboursée : non', async () => {
        base.tables.orders = [
            commande({ transaction_id: null }),
            commande({ id: 'b1b2c3d4-0000-4000-8000-000000000002', payment_status: 'abandoned' }),
            commande({ id: 'c1b2c3d4-0000-4000-8000-000000000003', payment_status: 'refunded' }),
        ]
        expect(await fige()).toBe(7_000)
    })

    it('commande de fin de mois, facture datée du mois suivant : comptée une fois, au mois de la facture', async () => {
        base.tables.orders = [commande({ created_at: '2026-10-31T23:50:00Z' })]
        base.tables.documents_financiers = [facture({ total: 7_000, notes: 'Commande: A1B2C3D4', created_at: '2026-11-01T00:05:00Z', paid_at: '2026-11-01T00:05:00Z' })]
        expect(await fige('2026-10')).toBe(0)
        expect(await fige('2026-11')).toBe(7_000)
    })

    it('facture émise un mois et payée le suivant : au mois du paiement', async () => {
        base.tables.documents_financiers = [facture({ created_at: '2026-09-28T10:00:00Z', paid_at: '2026-10-03T10:00:00Z' })]
        expect(await fige('2026-09')).toBe(0)
        expect(await fige('2026-10')).toBe(10_000)
    })

    it('encaissement d’un autre mois : la facture payée ce mois-ci n’est pas recomptée', async () => {
        const f = facture({ total: 40_000 })
        base.tables.documents_financiers = [f]
        base.tables.paiements_manuels = [saisi({ document_id: f.id, montant: 40_000, date_paiement: '2026-09-30' }), saisi()]
        expect(await fige()).toBe(5_000)
    })

    it('devises : taux figé de la facture, sinon taux courant, arrondi au franc', async () => {
        base.tables.documents_financiers = [
            facture({ total: 250, currency: 'EUR', exchange_rate_applied: 655.957 }), // 163 989,25
            facture({ total: 10, currency: 'USD', exchange_rate_applied: 612.5 }),     // 6 125 (pas 6 000)
            facture({ total: 10, currency: 'USD', exchange_rate_applied: 1 }),         // 6 000 : 1 = aucun taux figé
        ]
        expect(await fige()).toBe(163_989 + 6_125 + 6_000)
    })

    it('taux inconnu : clôture refusée, rien de figé', async () => {
        delete taux.xof.USD
        base.tables.documents_financiers = [facture({ total: 10, currency: 'USD' })]
        const r = await cloture()
        expect(r.status).toBe(500)
        expect(r.error).toContain('USD')
        expect(base.tables.clotures_mensuelles).toHaveLength(0)
    })

    it('bornes du mois : première et dernière milliseconde UTC', async () => {
        base.tables.documents_financiers = [
            facture({ total: 1, paid_at: '2026-09-30T23:59:59.999Z' }),
            facture({ total: 10, paid_at: '2026-10-01T00:00:00Z' }),
            facture({ total: 100, paid_at: '2026-10-31T23:59:59.999Z' }),
            facture({ total: 1_000, paid_at: '2026-11-01T00:00:00Z' }),
        ]
        base.tables.paiements_manuels = [
            saisi({ montant: 10_000, date_paiement: '2026-10-01' }), saisi({ montant: 100_000, date_paiement: '2026-10-31' }),
            saisi({ montant: 1_000_000, date_paiement: '2026-11-01' }),
        ]
        expect(await fige()).toBe(110_110)
    })

    it('plus de 1 000 lignes : toutes lues (PostgREST en rend 1 000 par requête)', async () => {
        base.tables.paiements_manuels = Array.from({ length: 1_001 }, () => saisi({ montant: 1 }))
        base.tables.documents_financiers = [facture({ total: 5_000 })]
        expect((await apercu()).total).toBe(6_001)
        expect(await fige()).toBe(6_001)
    })
})

// ─── Propositions : commande conservée ────────────────────────

describe('commande de proposition conservée', () => {
    const c = { ...commande({ shipping_zone: 'proposal', shipping_address: PROP }) } as unknown as Parameters<typeof commandesSansFacture>[0][number]
    const f = (l: Ligne) => [facture(l)] as unknown as Parameters<typeof commandesSansFacture>[1]
    const p = (l: Ligne) => [saisi(l)] as unknown as Parameters<typeof commandesSansFacture>[2]

    it('écriture sans transaction de la même proposition : déjà comptée', () => {
        expect(commandesSansFacture([c], f({ notes: 'Lien de paiement\nProposal: A976A4FC-0A2\nClient: X' }), [])).toHaveLength(0)
        expect(commandesSansFacture([c], [], p({ reference: 'Lien de paiement', notes: '[EXTERNE] Ouidah : X [PROP:a976a4fc-0a2]' }))).toHaveLength(0)
        expect(commandesSansFacture([c], [], p({ reference: 'tx-cmd' }))).toHaveLength(0)
    })

    it('proposition réglée par une AUTRE transaction : second débit réel, compté', () => {
        expect(commandesSansFacture([c], f({ payment_transaction_id: 'tx-autre', notes: 'Proposal: A976A4FC-0A2' }), [])).toHaveLength(1)
        expect(commandesSansFacture([c], [], p({ reference: 'tx-autre', notes: '[PROP:a976a4fc-0a2]' }))).toHaveLength(1)
    })
})

// ─── Aperçu = clôture = export ────────────────────────────────

describe('aperçu, clôture et export', () => {
    it('même total sur un mois qui mélange tous les cas', async () => {
        const reglee = facture({ total: 60_000 })
        base.tables.documents_financiers = [
            reglee,
            facture({ total: 250, currency: 'EUR', exchange_rate_applied: 655.957 }),
            facture({ total: 10, currency: 'USD', exchange_rate_applied: 612.5 }),
            facture({ total: 7_000, notes: 'Commande: A1B2C3D4' }),
            facture({ total: 90_000, status: 'envoye', paid_at: null }),
            facture({ total: 30_000, type: 'devis', status: 'accepte', paid_at: null }),
        ]
        base.tables.paiements_manuels = [saisi({ document_id: reglee.id, montant: 60_000 }), saisi({ montant: 5_000, type: 'especes' })]
        base.tables.orders = [commande(), commande({ id: 'ffffffff-0000-4000-8000-000000000004', amount: 3_000, transaction_id: 'tx-seule' })]

        const attendu = 60_000 + 5_000 + 163_989 + 6_125 + 7_000 + 3_000
        const vu = await apercu()
        expect(vu.total).toBe(attendu)
        expect(await exporte()).toBe(attendu)
        const { cloture: ligne } = await cloture()
        expect(ligne?.total_encaisse).toBe(attendu)
        expect(ligne?.nb_paiements).toBe(vu.lignes.length)
    })

    it('lecture en panne : clôture, export et aperçu refusés', async () => {
        base.panne.paiements_manuels = 'base injoignable'
        expect((await cloture()).status).toBe(500)
        expect((await exporter(appel(`/api/admin/comptabilite/fec?periode=${MOIS}&format=txt`))).status).toBe(500)
        expect((await donnees(appel('/api/admin/comptabilite'))).status).toBe(500)
        expect(base.tables.clotures_mensuelles).toHaveLength(0)
    })
})

// ─── Page agent et rapports ───────────────────────────────────

describe('page agent et rapports', () => {
    it('page agent : commandes sans facture transmises, sans adresse ; facture d’un collègue reconnue', async () => {
        base.tables.documents_financiers = [facture({ agent_id: 'agent-2', total: 7_000, notes: 'Commande: A1B2C3D4' })]
        base.tables.orders = [commande(), commande({ id: 'ffffffff-0000-4000-8000-000000000004', transaction_id: 'tx-seule', shipping_address: 'Rue 12' })]
        base.tables.system_settings = [{ id: 'comptabilite_erp', value: { commission_rate: 0.05 } }]
        const j = await (await donneesAgent(appel('/api/agent/comptabilite'))).json()
        expect(j.commandes.map((c: Ligne) => c.id)).toEqual(['ffffffff-0000-4000-8000-000000000004'])
        expect(JSON.stringify(j.commandes)).not.toContain('Rue 12')
        expect(j.commission_rate).toBe(0.05)
    })

    it('acompte payé en ligne, inscrit sans agent : visible de l’agent du document et à son compte', async () => {
        const f = facture({ agent_id: 'agent-1', status: 'envoye', paid_at: null, total: 100_000 })
        base.tables.documents_financiers = [f, facture({ agent_id: 'agent-2' })]
        base.tables.paiements_manuels = [saisi({ document_id: f.id, montant: 40_000 }), saisi({ agent_id: 'agent-2', montant: 9 })]
        const j = await (await donneesAgent(appel('/api/agent/comptabilite'))).json()
        expect(j.paiements.map((p: Ligne) => p.montant)).toEqual([40_000])
        expect((await apercu()).lignes.map(l => [l.agent, l.xof])).toEqual([['agent-1', 40_000], ['agent-2', 9], ['agent-2', 10_000]])
    })

    it('rapport PDF mensuel : même « CA encaissé » que la clôture, daté du paiement', async () => {
        base.tables.documents_financiers = [facture({ total: 170_549, created_at: '2026-09-28T10:00:00Z', client_nom: 'X' })]
        base.tables.paiements_manuels = [saisi()]
        const pdf = Buffer.from(await (await rapportMensuel(appel(`/api/reports/monthly?month=${MOIS}`))).arrayBuffer()).toString('latin1')
        expect(pdf).toContain('(175.549)')
        expect(await fige()).toBe(175_549)
    })

    it('rapport PDF mensuel : refusé sans session administrateur', async () => {
        acces.admin = false
        expect((await rapportMensuel(appel(`/api/reports/monthly?month=${MOIS}`))).status).toBe(401)
    })

    it('rapport hebdomadaire : commande, facture et dossier du même paiement comptés une fois, encaissement du samedi compris', async () => {
        vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-10-17T09:00:00Z') }) // samedi, 10 h au Bénin
        try {
            base.tables.orders = [commande()]
            base.tables.nationality_applications = [{ created_at: '2026-10-14T10:00:00Z', payment_status: 'payé', amount: 260, currency: 'EUR' }]
            base.tables.documents_financiers = [
                facture({ total: 7_000, notes: 'Commande: A1B2C3D4', paid_at: '2026-10-15T09:01:00Z' }),
                facture({ total: 170_549, notes: 'Dossier: RG-NAT-2026-0001', paid_at: '2026-10-14T10:01:00Z' }),
            ]
            base.tables.paiements_manuels = [saisi({ date_paiement: '2026-10-10' }), saisi({ montant: 999, date_paiement: '2026-10-17' })]
            expect((await rapportHebdo(appel('/api/cron/weekly-kpi'))).status).toBe(200)
            expect(courriel.html.replace(/\s/g, ' ')).toContain('182 549 FCFA')
            expect(courriel.html).toContain('3 paiement(s) confirmé(s)')
        } finally { vi.useRealTimers() }
    })
})

// ─── Commission ───────────────────────────────────────────────

describe('commission des agents', () => {
    beforeEach(() => {
        base.tables.documents_financiers = [facture({ total: 100_000 })]
        base.tables.paiements_manuels = [saisi({ montant: 50_000 })]
        base.tables.orders = [commande()] // sans facture : hors base de commission
        base.tables.settings = [{ key: 'commission_rate', value: '0.10' }]
    })

    it('taux des Paramètres ERP, sur la facturation : même montant que le tableau de bord', async () => {
        base.tables.system_settings = [{ id: 'comptabilite_erp', value: { commission_rate: 0.05 } }]
        const { cloture: ligne } = await cloture()
        expect(ligne).toMatchObject({ total_encaisse: 157_000, total_commissions: 7_500, benefice_net: 157_000, benefice_net_final: 149_500 })
        const { commissionRate } = await (await donnees(appel('/api/admin/comptabilite'))).json()
        expect(Math.round((await apercu()).facturation * commissionRate)).toBe(7_500)
    })

    it('0 % enregistré : aucune commission', async () => {
        base.tables.system_settings = [{ id: 'comptabilite_erp', value: { commission_rate: 0 } }]
        expect((await cloture()).cloture?.total_commissions).toBe(0)
    })

    it('réglage ERP absent : ancienne clé', async () => {
        base.tables.settings = [{ key: 'commission_rate', value: '20' }]
        expect((await cloture()).cloture?.total_commissions).toBe(30_000)
    })
})

// ─── Clôtures passées ─────────────────────────────────────────

describe('clôture déjà figée', () => {
    const ancienne = () => ({ id: 'c-1', periode: MOIS, status: 'closed', total_encaisse: 5_000, hash_integrite: 'ancien', reopen_count: 0 })
    beforeEach(() => {
        base.tables.documents_financiers = [facture({ total: 170_549 })]
        base.tables.paiements_manuels = [saisi()]
        base.tables.clotures_mensuelles = [ancienne()]
    })

    it('reste telle quelle : reclôture directe refusée', async () => {
        expect((await cloture()).status).toBe(409)
        expect(base.tables.clotures_mensuelles).toEqual([ancienne()])
    })

    it('rouverte puis reclôturée : bon total, écart d’empreinte tracé', async () => {
        expect((await rouvrir(appel(`/api/admin/comptabilite/cloture?periode=${MOIS}`, 'DELETE'))).status).toBe(200)
        expect(base.tables.clotures_mensuelles[0]).toMatchObject({ status: 'reopened', total_encaisse: 5_000, hash_integrite: 'ancien' })

        expect((await cloture()).cloture).toMatchObject({ status: 'closed', total_encaisse: 175_549, reopen_count: 1 })
        expect(base.tables.clotures_mensuelles).toHaveLength(1)
        expect(base.tables.clotures_audit.map(a => a.action)).toEqual(['reopen', 're-cloture'])
        expect(base.tables.clotures_audit[1]).toMatchObject({
            hash_avant: 'ancien', details: { totalEncaisse: 175_549, nbSaisis: 1, nbFacturesEnLigne: 1, nbCommandesSansFacture: 0 },
        })
        expect(base.tables.clotures_audit[1].hash_apres).not.toBe('ancien')
    })

    it('empreinte : change si une facture en ligne ou une commande est remplacée par une autre de même montant', async () => {
        const empreinte = async (mutation: () => void) => {
            base.tables.clotures_mensuelles = []
            // Émise et créée le mois d'avant : absente des documents du mois, donc visible seulement par l'encaissement.
            base.tables.documents_financiers = [facture({ id: 'f-a', created_at: '2026-09-20T10:00:00Z' })]
            base.tables.orders = [commande({ transaction_id: null })]
            mutation()
            return (await cloture()).cloture?.hash_integrite
        }
        const reference = await empreinte(() => {})
        expect(await empreinte(() => {})).toBe(reference)
        expect(await empreinte(() => { base.tables.documents_financiers[0].id = 'f-b' })).not.toBe(reference)
        expect(await empreinte(() => { base.tables.orders[0].id = 'd1b2c3d4-0000-4000-8000-000000000005' })).not.toBe(reference)
    })
})
