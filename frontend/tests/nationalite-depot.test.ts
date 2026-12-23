// ══════════════════════════════════════════════════════════════
//  TESTS — dépôt d'un dossier de nationalité, site et app à parité
//  (audit app 15/12/2026).
//
//  · L'analyse des pièces manquantes est lancée par le SERVEUR, une fois
//    par dossier créé ou complété, après la réponse : l'app, qui ne
//    l'appelait pas, reçoit le même e-mail que le site.
//  · Un échec de l'analyse ne touche pas le dossier (201).
//  · La demande est gratuite : un `payment_ref` est ignoré, le dossier
//    n'est jamais « payé ».
//  · /upload-url ne signe qu'un chemin tiré par le serveur.
//
//  Aucune base, aucun réseau, aucun e-mail réels : Supabase en mémoire,
//  fetch coupé, nodemailer remplacé. Valeurs de test uniquement.
// ══════════════════════════════════════════════════════════════
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { NextRequest } from 'next/server'

vi.hoisted(() => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://exemple.supabase.co'
    process.env.SUPABASE_SERVICE_ROLE_KEY = 'cle-service-test'
    process.env.NATIONALITY_RESUME_SECRET = 'secret-de-test-nationalite'
    process.env.NEXT_PUBLIC_SITE_URL = 'https://exemple.test'
})

type Ligne = Record<string, unknown>
type Courriel = { to: string; subject: string; html: string }
const etat = vi.hoisted(() => ({
    tables: {} as Record<string, Ligne[]>,
    courriels: [] as Courriel[],
    smtpEnPanne: false,
    apres: [] as Array<() => unknown>,
    cheminsSignes: [] as string[],
}))

function fauxClient() {
    return {
        from(table: string) {
            const filtres: Array<(l: Ligne) => boolean> = []
            let maj: Ligne | null = null
            let ajout: Ligne[] | null = null
            const lignes = () => (etat.tables[table] ??= [])
            const executer = () => {
                if (ajout) {
                    const faites = ajout.map(v => ({ id: crypto.randomUUID(), ...v }))
                    lignes().push(...faites)
                    return faites
                }
                const res = lignes().filter(l => filtres.every(f => f(l)))
                if (maj) res.forEach(l => Object.assign(l, maj))
                return res
            }
            const q = {
                select() { return q },
                order() { return q },
                limit() { return q },
                update(v: Ligne) { maj = v; return q },
                insert(v: Ligne | Ligne[]) { ajout = Array.isArray(v) ? v : [v]; return q },
                eq(c: string, v: unknown) { filtres.push(l => l[c] === v); return q },
                gte(c: string, v: unknown) { filtres.push(l => String(l[c]) >= String(v)); return q },
                in(c: string, v: unknown[]) { filtres.push(l => v.includes(l[c])); return q },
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
        storage: {
            from() {
                return {
                    async createSignedUploadUrl(path: string) {
                        etat.cheminsSignes.push(path)
                        return { data: { path, token: `jeton-${path}` }, error: null }
                    },
                }
            },
        },
    }
}

vi.mock('@supabase/supabase-js', () => ({ createClient: () => fauxClient() }))
vi.mock('@/lib/waf', () => ({
    scanRequestBody: async (req: Request) => ({ body: await req.json(), rejection: null }),
}))
vi.mock('@/lib/api-guard', () => ({ guardPublic: () => null, flowKey: () => undefined, UPLOAD_LIMIT: {} }))
vi.mock('@/lib/groq', () => ({
    getGroqApiKey: () => '',
    customGroqFetch: async () => { throw new Error('IA coupée') },
    GROQ_MODEL: '',
}))
vi.mock('nodemailer', () => ({
    default: {
        createTransport: () => ({
            async sendMail(m: Courriel) {
                if (etat.smtpEnPanne) throw new Error('SMTP en panne (test)')
                etat.courriels.push(m)
            },
        }),
    },
}))
// `after` : la tâche est retenue ici, puis jouée par le test APRÈS la réponse.
vi.mock('next/server', async (importOriginal) => ({
    ...(await importOriginal<typeof import('next/server')>()),
    after: (tache: () => unknown) => { etat.apres.push(tache) },
}))

import { POST as deposer } from '@/app/api/nationality/route'
import { POST as completer } from '@/app/api/nationality/complete/route'
import { POST as signer } from '@/app/api/nationality/upload-url/route'
import { signResumeToken } from '@/lib/nationality-token'
import { DOC_SLOTS_DEFAUT } from '@/lib/nationality-docs'

const reseau = vi.fn(() => { throw new Error('réseau interdit dans ce test') })

const SMTP = [
    { key: 'smtp_host', value: 'smtp.exemple.test' },
    { key: 'smtp_port', value: '465' },
    { key: 'smtp_user', value: 'test@exemple.test' },
    { key: 'smtp_pass', value: 'mot-de-passe-test' },
]

beforeEach(() => {
    reseau.mockClear()
    vi.stubGlobal('fetch', reseau)
    etat.tables = { settings: SMTP.map(s => ({ ...s })) }
    etat.courriels = []
    etat.smtpEnPanne = false
    etat.apres = []
    etat.cheminsSignes = []
})

const DOSSIER = {
    nom: 'Test', prenom: 'Awa', email: 'awa@exemple.test', nationalite: 'France',
    documents_uploaded: ['identite: nat-1-abc/identite_0.pdf'],
    last_step_completed: 6, source: 'mobile',
}

const requete = (chemin: string, corps: unknown) => new NextRequest(`https://exemple.test${chemin}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin: 'https://exemple.test' },
    body: JSON.stringify(corps),
})

/** Joue les tâches `after` comme Next le fait une fois la réponse partie. */
async function jouerApres() {
    const taches = etat.apres.splice(0)
    return Promise.all(taches.map(t => t()))
}

const analyses = () => etat.courriels.filter(c => c.subject.startsWith('Documents manquants'))
const dossiers = () => etat.tables.nationality_applications ?? []

describe('cadre du test', () => {
    it('n’utilise que des valeurs de test, sans réseau ni messagerie réels', async () => {
        expect(process.env.SUPABASE_SERVICE_ROLE_KEY).toBe('cle-service-test')
        expect(() => fetch('https://exemple.test')).toThrow('réseau interdit')
        const nodemailer = (await import('nodemailer')).default
        await nodemailer.createTransport({}).sendMail({ to: 'x@exemple.test', subject: 'sonde', html: '' })
        expect(etat.courriels).toEqual([{ to: 'x@exemple.test', subject: 'sonde', html: '' }])
    })
})

describe('POST /api/nationality : analyse des pièces par le serveur', () => {
    it('crée le dossier (201) puis lance l’analyse une seule fois, après la réponse', async () => {
        const res = await deposer(requete('/api/nationality', DOSSIER))
        expect(res.status).toBe(201)
        const { reference } = await res.json()
        expect(reference).toMatch(/^RG-NAT-\d{4}-\d{4}$/)

        // Réponse partie : l'analyse est programmée, rien n'est encore envoyé.
        expect(etat.apres).toHaveLength(1)
        expect(analyses()).toHaveLength(0)

        const [resultat] = await jouerApres()
        expect(resultat).toEqual({ manquantes: DOC_SLOTS_DEFAUT.length - 1, emailEnvoye: true })
        expect(analyses()).toHaveLength(1)
        expect(analyses()[0].to).toBe(DOSSIER.email)
        expect(analyses()[0].subject).toContain(reference)
        expect(analyses()[0].html).toContain('Casier judiciaire')
        const ligne = dossiers().find(d => d.application_ref === reference)
        expect((ligne?.missing_docs as unknown[]).length).toBe(DOC_SLOTS_DEFAUT.length - 1)
        expect(ligne?.needs_recherche_ancestrale).toBe(true)
    })

    it('un renvoi du même dossier ne relance pas l’analyse', async () => {
        const premier = await (await deposer(requete('/api/nationality', DOSSIER))).json()
        await jouerApres()

        const res = await deposer(requete('/api/nationality', DOSSIER))
        expect(res.status).toBe(200)
        expect((await res.json()).reference).toBe(premier.reference)
        expect(etat.apres).toHaveLength(0)
        expect(dossiers()).toHaveLength(1)
        expect(analyses()).toHaveLength(1)
    })

    it('analyse en échec : le dossier est créé quand même (201), l’échec est journalisé', async () => {
        etat.smtpEnPanne = true
        const journal = vi.spyOn(console, 'error').mockImplementation(() => undefined)

        const res = await deposer(requete('/api/nationality', DOSSIER))
        expect(res.status).toBe(201)
        expect((await res.json()).success).toBe(true)
        expect(dossiers()).toHaveLength(1)

        const [resultat] = await jouerApres()
        expect(resultat).toBeNull()
        expect(journal.mock.calls.some(a => String(a[0]).includes('[nationality/analyse]'))).toBe(true)
        journal.mockRestore()
    })
})

describe('POST /api/nationality : demande gratuite', () => {
    it.each(['kkiapay', 'fedapay'])('payment_ref %s : ignoré, dossier « gratuit », jamais « payé »', async moyen => {
        const avertissement = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
        const res = await deposer(requete('/api/nationality', {
            ...DOSSIER,
            payment_method: moyen, payment_ref: 'TX-ANCIENNE-APP', payment_status: 'payé', amount: 125000,
        }))
        expect(res.status).toBe(201)

        const [ligne] = dossiers()
        expect(ligne.payment_status).toBe('gratuit')
        expect(ligne.payment_method).toBe('gratuit')
        expect(ligne.payment_ref).toBeNull()
        expect(ligne.amount).toBe(0)
        expect(String(ligne.admin_notes)).toContain('TX-ANCIENNE-APP')
        // Aucune vérification auprès d'un prestataire de paiement, aucun reçu.
        expect(reseau).not.toHaveBeenCalled()
        expect(etat.courriels.some(c => /paiement|reçu de/i.test(c.subject))).toBe(false)
        avertissement.mockRestore()
    })
})

describe('POST /api/nationality/complete : même analyse après complétion', () => {
    it('analyse une fois les pièces encore manquantes', async () => {
        etat.tables.nationality_applications = [{
            id: 'app-1', application_ref: 'RG-NAT-2026-1111', email: 'kofi@exemple.test',
            prenom: 'Kofi', nom: 'Test', documents_uploaded: [],
        }]
        const obligatoires = DOC_SLOTS_DEFAUT.filter(s => s.required).map(s => `${s.key}: nat-2-def/${s.key}_0.pdf`)

        const res = await completer(requete('/api/nationality/complete', {
            token: signResumeToken('app-1'), documents_uploaded: obligatoires,
        }))
        expect(res.status).toBe(200)
        expect(etat.apres).toHaveLength(1)

        await jouerApres()
        expect(analyses()).toHaveLength(1)
        expect(analyses()[0].to).toBe('kofi@exemple.test')
        const manquantes = dossiers()[0].missing_docs as Array<{ required: boolean }>
        expect(manquantes.length).toBe(DOC_SLOTS_DEFAUT.length - obligatoires.length)
        expect(manquantes.every(m => !m.required)).toBe(true)
    })
})

describe('POST /api/nationality/upload-url : chemin tiré par le serveur', () => {
    const signerPour = (corps: unknown) => signer(new Request('https://exemple.test/api/nationality/upload-url', {
        method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(corps),
    }))
    const FORME = /^nat-\d+-[a-z0-9]{1,6}\/[a-z0-9_-]{1,40}_\d+\.[a-z0-9]{1,8}$/

    it('refuse de sortir du dossier neuf : ni remontée, ni dossier imposé par le client', async () => {
        const res = await signerPour({
            folder: 'nat-victime',
            files: [
                { key: '../../nat-victime/identite', ext: 'pdf/../../x' },
                { key: 'identite', ext: 'PDF' },
            ],
        })
        expect(res.status).toBe(200)
        const { uploads } = await res.json() as { uploads: Array<{ path: string }> }
        expect(uploads).toHaveLength(2)
        for (const u of uploads) {
            expect(u.path).toMatch(FORME)
            expect(u.path).not.toContain('..')
        }
        const dossier = uploads[0].path.split('/')[0]
        expect(uploads.every(u => u.path.startsWith(`${dossier}/`))).toBe(true)
        expect(dossier).not.toBe('nat-victime')
        expect(etat.cheminsSignes).toEqual(uploads.map(u => u.path))

        // Un autre envoi reçoit un autre dossier : jamais celui d'un tiers.
        const autre = await (await signerPour({ files: [{ key: 'identite', ext: 'pdf' }] })).json()
        expect(autre.uploads[0].path.split('/')[0]).not.toBe(dossier)
        expect(reseau).not.toHaveBeenCalled()
    })

    it('refuse une demande vide ou de plus de 20 fichiers (400)', async () => {
        expect((await signerPour({ files: [] })).status).toBe(400)
        const trop = Array.from({ length: 21 }, () => ({ key: 'identite', ext: 'pdf' }))
        expect((await signerPour({ files: trop })).status).toBe(400)
        expect(etat.cheminsSignes).toHaveLength(0)
    })
})
