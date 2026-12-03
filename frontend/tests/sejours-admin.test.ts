// ══════════════════════════════════════════════════════════════
//  TESTS — SÉJOURS, panneau Admin / Agent : dupliquer une occasion,
//  grille de remplissage, alertes, outils de saisie (photos, puces, bus).
//
//  Aucune base ni réseau réels : Supabase est remplacé par une petite base
//  en mémoire. Montants, capacités et dates : valeurs de test, pas des
//  tarifs ni le vrai calendrier.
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
const base = vi.hoisted(() => ({ tables: {} as Record<string, Ligne[]>, echec: '' }))
const UNIQUES: Record<string, string[]> = { sejour_evenements: ['slug'] }

function fauxClient() {
    return {
        from(table: string) {
            const e = {
                op: 'select' as 'select' | 'insert' | 'delete',
                valeurs: null as unknown,
                filtres: [] as ((l: Ligne) => boolean)[],
                unique: null as null | 'single' | 'maybe',
            }
            const lignes = () => (base.tables[table] ??= [])
            const executer = () => {
                let res: Ligne[] = []
                if (e.op === 'insert') {
                    if (base.echec === table) return { data: null, error: { code: '23514', message: 'échec simulé' } }
                    const ajouts = (Array.isArray(e.valeurs) ? e.valeurs : [e.valeurs]) as Ligne[]
                    for (const v of ajouts) {
                        if ((UNIQUES[table] ?? []).some(c => lignes().some(l => l[c] === v[c]))) {
                            return { data: null, error: { code: '23505', message: 'duplicate key' } }
                        }
                    }
                    res = ajouts.map(v => ({ id: crypto.randomUUID(), created_at: new Date().toISOString(), ...v }))
                    lignes().push(...res)
                } else {
                    res = lignes().filter(l => e.filtres.every(f => f(l)))
                    if (e.op === 'delete') {
                        base.tables[table] = lignes().filter(l => !res.includes(l))
                        // ON DELETE CASCADE des tables de l'offre.
                        if (table === 'sejour_evenements') {
                            for (const t of ['sejour_logements', 'sejour_forfaits', 'sejour_options', 'sejour_navettes', 'sejour_vehicules', 'sejour_departs']) {
                                base.tables[t] = (base.tables[t] ?? []).filter(l => !res.some(r => r.id === l.evenement_id))
                            }
                        }
                    }
                }
                if (e.unique === 'single') return res[0] ? { data: res[0], error: null } : { data: null, error: { code: 'PGRST116', message: 'aucune ligne' } }
                if (e.unique === 'maybe') return { data: res[0] ?? null, error: null }
                return { data: res, error: null }
            }
            const q: Record<string, unknown> = {
                select() { return q },
                insert(v: unknown) { e.op = 'insert'; e.valeurs = v; return q },
                delete() { e.op = 'delete'; return q },
                eq(c: string, v: unknown) { e.filtres.push(l => l[c] === v); return q },
                order() { return q },
                single() { e.unique = 'single'; return q },
                maybeSingle() { e.unique = 'maybe'; return q },
                then(ok: (v: unknown) => unknown, ko: (x: unknown) => unknown) { return Promise.resolve(executer()).then(ok, ko) },
            }
            return q
        },
    }
}

vi.mock('@supabase/supabase-js', () => ({ createClient: () => fauxClient() }))
vi.mock('@/lib/supabase-serveur', () => ({ supabaseServeur: fauxClient() }))

const auth = vi.hoisted(() => ({ role: 'agent' as null | 'agent' | 'admin' }))
vi.mock('@/lib/api-auth', async () => {
    const { NextResponse } = await import('next/server')
    return {
        verifyApiAuth: async () => auth.role
            ? { authenticated: true, userId: 'agent-1', role: auth.role }
            : { authenticated: false, error: NextResponse.json({ error: 'Non authentifié' }, { status: 401 }) },
    }
})

import {
    planDuplication, decalerDate, ecartJours, tableauDeBord,
    type CatalogueInterne, type LigneOption, type SejourReservation,
} from '@/lib/sejours'
import {
    grilleRemplissage, alertesOffre, plagesConsecutives, erreurPhoto, deplacer, ajouterPuces, versSlug, capaciteAvecBus,
} from '@/components/sejours/outils-admin'
import { POST } from '@/app/api/agent/sejours/route'

// ─── Jeu de données ───────────────────────────────────────────

const EV = '11111111-1111-4111-8111-111111111111'
const LG = '22222222-2222-4222-8222-222222222222'
const FO = '33333333-3333-4333-8333-333333333333'
const NA = '44444444-4444-4444-8444-444444444444'
const OP = '55555555-5555-4555-8555-555555555555'
const VE = '66666666-6666-4666-8666-666666666666'
const RESA = '77777777-7777-4777-8777-777777777777'

const evenementSource = {
    id: EV, slug: 'occasion-test', titre: 'Occasion test', description: 'Texte', lieu: 'Ouidah',
    date_debut: '2027-01-02', date_fin: '2027-01-09', devise: 'XOF',
    publie: true, preresa_active: true, paiement_actif: true, nuits_a_la_carte: true,
    conditions_annulation: 'Conditions', telephone_permanence: '+229 00 00 00 00', delai_paiement_minutes: 30,
}

function semer() {
    base.echec = ''
    base.tables = {
        sejour_evenements: [{ ...evenementSource }],
        sejour_logements: [{
            id: LG, evenement_id: EV, site: 'Site A', type: 'Studio', description: '', capacite_personnes: 2, nombre_unites: 3,
            prix_nuit: 100, equipements: ['Wi-Fi'], photos: ['https://exemple.test/a.jpg'], temps_trajet: '', chambres: 1,
            salles_de_bain: 1, surface_m2: null, cout_bloc: 500, cout_ameublement: 50, actif: true,
        }],
        sejour_forfaits: [{ id: FO, evenement_id: EV, libelle: 'Séjour complet', date_arrivee: '2027-01-02', date_depart: '2027-01-09', actif: true }],
        sejour_options: [{ id: OP, evenement_id: EV, type: 'navette_jour', libelle: 'Navette', description: '', prix: 10, par_personne: true, capacite: null, inclut_navette: false, actif: true }],
        sejour_navettes: [{
            id: NA, evenement_id: EV, circuit: 'Circuit A', transporteur: 'T', points_prise_en_charge: ['Place'], horaires: ['08:00'],
            jours: ['2027-01-07', '2027-01-08'], capacite_places: 0, cout_jour: 5, actif: true,
        }],
        sejour_vehicules: [{ id: VE, evenement_id: EV, navette_id: NA, nom: 'Bus 1', immatriculation: 'X', places: 30, jours: ['2027-01-08'], actif: true }],
        sejour_reservations: [{ id: RESA, evenement_id: EV, statut: 'payee', personnes: 2, logement_id: LG, unites: 1, date_arrivee: '2027-01-02', date_depart: '2027-01-04', options: [] }],
    }
}

const catalogueSource = (): CatalogueInterne => ({
    evenement: base.tables.sejour_evenements[0] as never,
    logements: base.tables.sejour_logements as never,
    forfaits: base.tables.sejour_forfaits as never,
    options: base.tables.sejour_options as never,
    navettes: base.tables.sejour_navettes as never,
    vehicules: base.tables.sejour_vehicules as never,
})

const nouvelle = { titre: 'Occasion test bis', slug: 'occasion-test-bis', date_debut: '2028-01-01', date_fin: '2028-01-08' }

const requete = (corps: unknown) => new NextRequest('https://exemple.test/api/agent/sejours', {
    method: 'POST', body: JSON.stringify(corps), headers: { 'content-type': 'application/json' },
})

beforeEach(() => {
    semer()
    auth.role = 'agent'
})

// ─── Dupliquer : plan (logique pure) ──────────────────────────

describe('planDuplication', () => {
    it('décale forfaits, jours des circuits et des bus de l’écart entre les deux premières arrivées', () => {
        const ids = ['nouvel-ev', 'nouveau-circuit']
        const r = planDuplication(catalogueSource(), nouvelle, () => ids.shift() as string)
        expect(r.ok).toBe(true)
        if (!r.ok) return
        const p = r.valeur
        expect(p.decalage).toBe(ecartJours('2027-01-02', '2028-01-01'))
        expect(p.decalage).toBe(364)
        expect(p.forfaits[0]).toMatchObject({ date_arrivee: '2028-01-01', date_depart: '2028-01-08', evenement_id: 'nouvel-ev' })
        expect(p.navettes[0]).toMatchObject({ id: 'nouveau-circuit', jours: ['2028-01-06', '2028-01-07'], evenement_id: 'nouvel-ev' })
        expect(p.vehicules[0]).toMatchObject({ navette_id: 'nouveau-circuit', jours: ['2028-01-07'], places: 30, evenement_id: 'nouvel-ev' })
        expect(p.forfaits_hors_periode).toBe(0)
    })

    it('crée tout hors vente, offre non visible, réservations fermées ; ni id source ni coût perdu', () => {
        const r = planDuplication(catalogueSource(), nouvelle)
        if (!r.ok) throw new Error(r.erreur)
        const p = r.valeur
        expect(p.evenement).toMatchObject({ publie: false, preresa_active: false, paiement_actif: false, titre: 'Occasion test bis', slug: 'occasion-test-bis', devise: 'XOF', delai_paiement_minutes: 30 })
        for (const l of [...p.logements, ...p.forfaits, ...p.options, ...p.navettes]) expect(l.actif).toBe(false)
        expect(p.logements[0]).toMatchObject({ cout_bloc: 500, photos: ['https://exemple.test/a.jpg'], equipements: ['Wi-Fi'] })
        expect(p.logements[0].id).toBeUndefined()
        expect(p.evenement.id).not.toBe(EV)
        expect(JSON.stringify(p)).not.toContain(RESA)
    })

    it('compte les forfaits qui sortent de la nouvelle période', () => {
        const r = planDuplication(catalogueSource(), { ...nouvelle, date_fin: '2028-01-05' })
        expect(r.ok && r.valeur.forfaits_hors_periode).toBe(1)
    })

    it('refuse une saisie invalide', () => {
        expect(planDuplication(catalogueSource(), { ...nouvelle, slug: 'Avec Espace' })).toMatchObject({ ok: false })
        expect(planDuplication(catalogueSource(), { ...nouvelle, date_fin: '2027-12-31' })).toMatchObject({ ok: false })
        expect(planDuplication(catalogueSource(), { ...nouvelle, titre: '' })).toMatchObject({ ok: false })
    })
})

// ─── Dupliquer : route POST { action: 'dupliquer' } ────────────

describe('POST /api/agent/sejours, action dupliquer', () => {
    const dupliquer = (corps: Record<string, unknown> = {}) =>
        POST(requete({ action: 'dupliquer', source_id: EV, ...nouvelle, ...corps }))

    it('refuse sans connexion d’agent ou d’admin (requireStaff)', async () => {
        auth.role = null
        const res = await dupliquer()
        expect(res.status).toBe(401)
        expect(base.tables.sejour_evenements).toHaveLength(1)
    })

    it('copie l’offre décalée, hors vente, sans aucune réservation', async () => {
        const res = await dupliquer()
        expect(res.status).toBe(200)
        const j = await res.json()
        const id = j.evenement.id as string
        // 03/12 : la copie compte aussi les départs de navette (aucun dans ce jeu de données).
        expect(j.copies).toEqual({ logements: 1, forfaits: 1, options: 1, navettes: 1, vehicules: 1, departs: 0 })
        expect(j.decalage).toBe(364)

        const de = (t: string) => base.tables[t].filter(l => l.evenement_id === id)
        expect(base.tables.sejour_evenements.find(e => e.id === id)).toMatchObject({ publie: false, preresa_active: false, paiement_actif: false, date_debut: '2028-01-01' })
        for (const t of ['sejour_logements', 'sejour_forfaits', 'sejour_options', 'sejour_navettes']) {
            expect(de(t)).toHaveLength(1)
            expect(de(t)[0].actif).toBe(false)
        }
        expect(de('sejour_forfaits')[0]).toMatchObject({ date_arrivee: '2028-01-01', date_depart: '2028-01-08' })
        const circuit = de('sejour_navettes')[0]
        expect(circuit.jours).toEqual(['2028-01-06', '2028-01-07'])
        expect(de('sejour_vehicules')[0]).toMatchObject({ navette_id: circuit.id, jours: ['2028-01-07'], actif: true })

        // Réservations : jamais copiées, l'ancienne est intacte.
        expect(base.tables.sejour_reservations).toHaveLength(1)
        expect(base.tables.sejour_reservations.some(r => r.evenement_id === id)).toBe(false)
        // La source n'a pas bougé.
        expect(base.tables.sejour_evenements.find(e => e.id === EV)).toMatchObject({ publie: true, date_debut: '2027-01-02' })
        expect(base.tables.sejour_logements.find(l => l.id === LG)?.actif).toBe(true)
    })

    it('copie les départs, jours décalés, rattachés aux copies du circuit et du bus', async () => {
        base.tables.sejour_departs = [{
            id: 'dep-source', evenement_id: EV, navette_id: NA, sens: 'aller', heure: '07:00', point_depart: 'Gare',
            jours: ['2027-01-08'], vehicule_id: VE, places: null, actif: true,
        }]
        const res = await dupliquer()
        expect(res.status).toBe(200)
        const j = await res.json()
        expect(j.copies.departs).toBe(1)
        const id = j.evenement.id as string
        const circuit = base.tables.sejour_navettes.find(l => l.evenement_id === id)!
        const bus = base.tables.sejour_vehicules.find(l => l.evenement_id === id)!
        const copie = base.tables.sejour_departs.find(l => l.evenement_id === id)
        expect(copie).toMatchObject({ navette_id: circuit.id, vehicule_id: bus.id, heure: '07:00', sens: 'aller', point_depart: 'Gare', jours: ['2028-01-07'], actif: true })
        expect(copie?.id).not.toBe('dep-source')
    })

    it('adresse déjà prise : 409, rien n’est créé', async () => {
        const res = await dupliquer({ slug: 'occasion-test' })
        expect(res.status).toBe(409)
        expect(base.tables.sejour_evenements).toHaveLength(1)
        // Critique du 03/12 : message sans jargon « (slug) », et le champ fautif pour le formulaire.
        expect(await res.json()).toEqual({ error: 'Cette adresse de page est déjà prise.', champ: 'slug' })
    })

    it('saisie refusée : le message et le champ qu’il désigne (logement sans places ni prix)', async () => {
        const res = await POST(requete({ table: 'logements', evenement_id: EV, site: 'Cotonou', type: 'Studio', capacite_personnes: '2', nombre_unites: '', prix_nuit: '0' }))
        expect(res.status).toBe(400)
        expect(await res.json()).toEqual({ error: 'Champ requis : Nombre d’unités louées.', champ: 'nombre_unites' })
        expect(base.tables.sejour_logements).toHaveLength(1)
    })

    it('échec en cours de copie : l’événement créé et ses copies sont supprimés', async () => {
        base.echec = 'sejour_vehicules'
        const res = await dupliquer()
        expect(res.status).toBe(400)
        expect(base.tables.sejour_evenements).toHaveLength(1)
        expect(base.tables.sejour_logements).toHaveLength(1)
        expect(base.tables.sejour_navettes).toHaveLength(1)
    })

    it('source inconnue ou saisie invalide', async () => {
        expect((await dupliquer({ source_id: '99999999-9999-4999-8999-999999999999' })).status).toBe(404)
        expect((await dupliquer({ source_id: 'pas-un-id' })).status).toBe(400)
        expect((await dupliquer({ date_debut: 'demain' })).status).toBe(400)
    })
})

// ─── Grille de remplissage et alertes ─────────────────────────

const ligneNavette = (navette_id: string, jours: string[]): LigneOption => ({
    option_id: 'o', type: 'navette_jour', libelle: '', prix_unitaire: 1, quantite: jours.length, jours, navette_id, total: 0,
})
const resa = (r: Partial<SejourReservation>): SejourReservation => ({
    id: crypto.randomUUID(), evenement_id: 'ev', code_qr: '', statut: 'payee', nom: '', prenom: '', email: '', telephone: '', pays: '',
    personnes: 1, logement_id: null, unites: 0, forfait_id: null, date_arrivee: null, date_depart: null, nuits: 0, prix_nuit: 0,
    montant_logement: 0, options: [], montant_total: 0, devise: 'XOF', order_id: null, unite_attribuee: '', notes: '',
    message_client: '', created_at: '', updated_at: '', ...r,
})

function catalogueAlertes(): CatalogueInterne {
    const ev = { ...evenementSource, id: 'ev', date_debut: '2027-01-06', date_fin: '2027-01-09' }
    const logement = { evenement_id: 'ev', description: '', capacite_personnes: 2, equipements: [], temps_trajet: '', cout_bloc: 0, cout_ameublement: 0 }
    const navette = { evenement_id: 'ev', transporteur: '', points_prise_en_charge: [], horaires: [], jours: [], cout_jour: 0 }
    return {
        evenement: ev,
        logements: [
            { ...logement, id: 'L1', site: 'Site A', type: 'Studio', nombre_unites: 2, prix_nuit: 100, photos: [], actif: true },
            { ...logement, id: 'L2', site: 'Site B', type: 'Villa', nombre_unites: 1, prix_nuit: 0, photos: ['x.jpg'], actif: false },
        ],
        forfaits: [],
        options: [{ id: 'O1', evenement_id: 'ev', type: 'transfert_aeroport', libelle: 'Transfert', description: '', prix: 0, par_personne: false, capacite: null, inclut_navette: false, actif: true }],
        navettes: [
            { ...navette, id: 'N1', circuit: 'Circuit 1', capacite_places: 0, actif: true },
            { ...navette, id: 'N2', circuit: 'Circuit 2', capacite_places: 20, actif: true },
            { ...navette, id: 'N3', circuit: 'Circuit 3', capacite_places: 50, actif: true },
            { ...navette, id: 'N4', circuit: 'Circuit 4', capacite_places: 0, actif: false },
            { ...navette, id: 'N5', circuit: 'Circuit 5', capacite_places: 0, actif: true },
        ],
        vehicules: [
            { id: 'B1', evenement_id: 'ev', navette_id: 'N1', nom: 'Bus 1', immatriculation: '', places: 30, jours: [], actif: true },
            { id: 'B3', evenement_id: 'ev', navette_id: 'N3', nom: 'Bus 3', immatriculation: '', places: 40, jours: [], actif: false },
            { id: 'B5', evenement_id: 'ev', navette_id: 'N5', nom: 'Bus 5', immatriculation: '', places: 10, jours: ['2027-01-06'], actif: true },
        ],
    }
}

const reservationsAlertes = () => [
    // L1 : 2 unités sur 2 les nuits du 6 et du 7 → complet du 6 au 8.
    resa({ logement_id: 'L1', unites: 2, personnes: 4, date_arrivee: '2027-01-06', date_depart: '2027-01-08' }),
    // N1 : 25 places sur 30 le 7 (5 restantes, ≤ 20 %), 30 sur 30 le 8.
    resa({ personnes: 25, options: [ligneNavette('N1', ['2027-01-07'])] }),
    resa({ personnes: 30, options: [ligneNavette('N1', ['2027-01-08'])] }),
    // Annulée : ne compte pas.
    resa({ statut: 'annulee', personnes: 30, options: [ligneNavette('N1', ['2027-01-06'])] }),
]

describe('grilleRemplissage', () => {
    it('reprend les places de disponibilites et tableauDeBord, avec l’état vu par le client', () => {
        const cat = catalogueAlertes()
        const g = grilleRemplissage(cat, reservationsAlertes())
        expect(g.nuits).toEqual(['2027-01-06', '2027-01-07', '2027-01-08'])
        expect(g.jours).toEqual(['2027-01-06', '2027-01-07', '2027-01-08', '2027-01-09'])
        expect(g.logements[0].cases.map(c => [c.vendues, c.total, c.etat])).toEqual([[2, 2, 'complet'], [2, 2, 'complet'], [0, 2, 'libre']])

        const n1 = g.circuits.find(c => c.id === 'N1')!
        expect(n1.cases.map(c => c && [c.vendues, c.total, c.etat])).toEqual([[0, 30, 'libre'], [25, 30, 'presque'], [30, 30, 'complet'], [0, 30, 'libre']])
        const tb = tableauDeBord(cat, reservationsAlertes()).navettes.find(n => n.navette_id === 'N1')!
        expect(n1.cases.map(c => c?.vendues)).toEqual(tb.jours.map(j => j.vendues))
        expect(n1.bus).toEqual([{ id: 'B1', nom: 'Bus 1', actif: true, places: [30, 30, 30, 30] }])

        const n5 = g.circuits.find(c => c.id === 'N5')!
        expect(n5.cases.map(c => c?.total)).toEqual([10, 0, 0, 0])
        expect(n5.bus[0].places).toEqual([10, 0, 0, 0])
    })

    it('jours hors service d’un circuit : case vide', () => {
        const cat = catalogueAlertes()
        cat.navettes[0].jours = ['2027-01-07']
        const n1 = grilleRemplissage(cat, []).circuits[0]
        expect(n1.cases.map(c => c?.jour ?? null)).toEqual([null, '2027-01-07', null, null])
        expect(n1.bus[0].places).toEqual([0, 30, 0, 0])
    })
})

describe('alertesOffre', () => {
    const textes = (cat: CatalogueInterne, rs = reservationsAlertes()) =>
        alertesOffre(cat, rs).map(a => [a.gravite, a.texte.replace(/\{(\w+)\}/g, (_, k: string) => String(a.params[k])), 'table' in a.cible ? `${a.cible.table}:${a.cible.id}` : a.cible.onglet])

    it('liste chaque point à corriger avec son lien, les urgents d’abord', () => {
        expect(textes(catalogueAlertes())).toEqual([
            ['urgent', 'Logement « Site A · Studio » complet du 2027-01-06 au 2027-01-08.', 'logements:L1'],
            ['urgent', 'Bus complet le 2027-01-08 sur « Circuit 1 ».', 'navettes:N1'],
            ['urgent', 'Circuit « Circuit 3 » sans bus en service : aucune place en vente.', 'navettes:N3'],
            ['urgent', 'Aucun bus du 2027-01-07 au 2027-01-09 sur « Circuit 5 ».', 'navettes:N5'],
            ['urgent', 'Prix à 0 : option « Transfert ».', 'options:O1'],
            ['attention', 'Bus presque plein le 2027-01-07 sur « Circuit 1 ».', 'navettes:N1'],
            ['attention', 'Circuit « Circuit 2 » sans bus : 20 places par jour, d’après la fiche du circuit.', 'navettes:N2'],
            ['attention', 'Logement « Site A · Studio » sans photo.', 'logements:L1'],
            ['attention', 'Prix à 0 : logement « Site B · Villa ».', 'logements:L2'],
        ])
    })

    it('offre visible sans aucun logement en vente', () => {
        const cat = catalogueAlertes()
        cat.logements = cat.logements.map(l => ({ ...l, actif: false }))
        expect(textes(cat, [])[0]).toEqual(['urgent', 'Offre visible sur le site, mais aucun logement en vente.', 'offre'])
        cat.evenement.publie = false
        expect(textes(cat, []).some(([, t]) => t.startsWith('Offre visible'))).toBe(false)
    })

    it('met les dates en forme avec la fonction fournie', () => {
        const a = alertesOffre(catalogueAlertes(), reservationsAlertes(), iso => `«${iso.slice(8)}»`)[0]
        expect(a.params).toMatchObject({ du: '«06»', au: '«08»' })
    })
})

// ─── Outils de saisie ─────────────────────────────────────────

describe('outils de saisie', () => {
    it('plagesConsecutives regroupe les jours qui se suivent, même en fin de mois', () => {
        expect(plagesConsecutives(['2027-01-08', '2026-12-31', '2027-01-01', '2027-01-03', '2027-01-01'])).toEqual([
            { du: '2026-12-31', au: '2027-01-01' }, { du: '2027-01-03', au: '2027-01-03' }, { du: '2027-01-08', au: '2027-01-08' },
        ])
        expect(decalerDate('2028-02-28', 1)).toBe('2028-02-29')
    })

    it('erreurPhoto applique les formats et le poids de /api/upload/event', () => {
        expect(erreurPhoto({ type: 'image/webp', size: 8 * 1024 * 1024 })).toBeNull()
        expect(erreurPhoto({ type: 'image/gif', size: 10 })).toBeNull()
        expect(erreurPhoto({ type: 'image/heic', size: 10 })).toMatch(/Format/)
        expect(erreurPhoto({ type: 'image/jpeg', size: 8 * 1024 * 1024 + 1 })).toMatch(/trop lourde/)
    })

    it('deplacer réordonne sans muter et ignore un indice hors liste', () => {
        const l = ['a', 'b', 'c']
        expect(deplacer(l, 2, 0)).toEqual(['c', 'a', 'b'])
        expect(deplacer(l, 0, 1)).toEqual(['b', 'a', 'c'])
        expect(deplacer(l, 0, 5)).toBe(l)
        expect(l).toEqual(['a', 'b', 'c'])
    })

    it('ajouterPuces découpe, retire les doublons, sans plafond de nombre', () => {
        expect(ajouterPuces(['Wi-Fi'], ' wi-fi, Climatisation ;\nEau chaude,, ')).toEqual(['Wi-Fi', 'Climatisation', 'Eau chaude'])
        // Kevin, 03/12 : caractéristiques sans limite (le plafond de 60 est levé pour les puces).
        expect(ajouterPuces([], Array.from({ length: 80 }, (_, i) => `p${i}`).join(','))).toHaveLength(80)
    })

    it('versSlug produit une adresse acceptée par nettoyerChamps', () => {
        expect(versSlug('  Vodun Days 2028 : l’édition ! ')).toBe('vodun-days-2028-l-edition')
        expect(versSlug('Été à Ouidah')).toBe('ete-a-ouidah')
    })

    it('capaciteAvecBus : places du circuit avant et après le bus saisi', () => {
        const cat = catalogueAlertes()
        const n1 = cat.navettes[0]
        const vs = cat.vehicules!
        // Nouveau bus de 18 places le 7 seulement.
        expect(capaciteAvecBus(n1, cat.evenement, vs, { navette_id: 'N1', places: 18, jours: ['2027-01-07'], actif: true }).map(x => [x.avant, x.apres]))
            .toEqual([[30, 30], [30, 48], [30, 30], [30, 30]])
        // Bus existant passé à 20 places.
        expect(capaciteAvecBus(n1, cat.evenement, vs, { id: 'B1', navette_id: 'N1', places: 20, jours: [], actif: true })[0]).toEqual({ jour: '2027-01-06', avant: 30, apres: 20 })
        // Premier bus d'un circuit sans bus : la fiche (20) cède la place aux bus.
        expect(capaciteAvecBus(cat.navettes[1], cat.evenement, vs, { navette_id: 'N2', places: 12, jours: [], actif: true })[0]).toEqual({ jour: '2027-01-06', avant: 20, apres: 12 })
    })
})
