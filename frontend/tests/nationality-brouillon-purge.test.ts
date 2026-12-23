// ══════════════════════════════════════════════════════════════
//  PURGE DES BROUILLONS (> 30 jours) : jamais les pièces d'un dossier vivant.
//
//  Défaut corrigé : la demande était cherchée par e-mail en minuscules alors
//  que le formulaire garde l'e-mail tel que saisi. « Awa@… » : aucune demande
//  trouvée, passeport et actes supprimés 30 jours après le dépôt.
// ══════════════════════════════════════════════════════════════
import type { SupabaseClient } from '@supabase/supabase-js'
import { beforeEach, describe, expect, it } from 'vitest'
import { purgerBrouillons } from '@/lib/nationality-brouillon'

const PIECE = 'nat-1700-abc/passeport_0.pdf'
const JETON = 'a'.repeat(32)
const ANCIEN = new Date(Date.now() - 31 * 86_400_000).toISOString()

let fichiers: Map<string, { maj: string; contenu?: string }>
let demandes: { id: string; email: string; documents_uploaded: string[] | null }[]
let panne: boolean

const sb = {
    storage: {
        from: () => ({
            list: async () => ({ data: [...fichiers].filter(([c]) => c.startsWith('brouillons/')).map(([c, f]) => ({ name: c.slice(11), updated_at: f.maj })), error: null }),
            download: async (c: string) => ({ data: new Blob([fichiers.get(c)?.contenu ?? '']), error: null }),
            remove: async (cs: string[]) => { cs.forEach(c => fichiers.delete(c)); return { data: [], error: null } },
        }),
    },
    from: () => {
        let apres = ''
        let egal: (l: Record<string, unknown>) => boolean = () => true
        let page = 1
        const q = {
            select: () => q, order: () => q, limit: () => q,
            // Sert à rejouer l’ancien code, qui filtrait par e-mail et lisait tout d’un coup.
            eq: (c: string, v: string) => { egal = l => l[c] === v; page = 1000; return q },
            gt: (_: string, v: string) => { apres = v; return q },
            then: (ok: (r: unknown) => unknown, ko?: (e: unknown) => unknown) => Promise.resolve(panne
                ? { data: null, error: new Error('base indisponible') }
                // Une ligne par page : la lecture doit aller jusqu'au bout.
                : { data: demandes.filter(d => d.id > apres && egal(d)).slice(0, page), error: null }).then(ok, ko),
        }
        return q
    },
} as unknown as SupabaseClient

const brouillon = (maj: string, plus = {}) => ({ maj, contenu: JSON.stringify({ jeton: JETON, form: { email: 'Awa@exemple.test' }, documents: [`p:Passeport: ${PIECE}`], ...plus }) })

beforeEach(() => {
    panne = false
    demandes = [{ id: '1', email: 'x@exemple.test', documents_uploaded: null }]
    fichiers = new Map([[PIECE, { maj: ANCIEN, contenu: '' }], [`brouillons/${JETON}.json`, brouillon(ANCIEN)]])
})

describe('purge des brouillons', () => {
    it.each(['Awa@exemple.test', 'awa@exemple.test', 'corrigee@exemple.test'])('garde la pièce citée par une demande enregistrée avec « %s »', async email => {
        demandes.push({ id: '2', email, documents_uploaded: [`p:Passeport: ${PIECE}`] })
        expect(await purgerBrouillons(sb)).toEqual({ brouillons: 1, pieces: 0 })
        expect([...fichiers.keys()]).toEqual([PIECE])
    })

    it('supprime la pièce d’un formulaire abandonné, qu’aucune demande ne cite', async () => {
        expect(await purgerBrouillons(sb)).toEqual({ brouillons: 1, pieces: 1 })
        expect(fichiers.size).toBe(0)
    })

    it('demandes illisibles : rien n’est supprimé, l’erreur remonte', async () => {
        panne = true
        await expect(purgerBrouillons(sb)).rejects.toThrow('base indisponible')
        expect(fichiers.size).toBe(2)
    })

    it('ne touche ni un brouillon récent, ni les pièces d’un brouillon devenu dossier', async () => {
        fichiers.set(`brouillons/${JETON}.json`, brouillon(new Date().toISOString()))
        expect(await purgerBrouillons(sb)).toEqual({ brouillons: 0, pieces: 0 })
        fichiers.set(`brouillons/${JETON}.json`, brouillon(ANCIEN, { dossier_ref: 'RG-NAT-1' }))
        expect(await purgerBrouillons(sb)).toEqual({ brouillons: 1, pieces: 0 })
        expect([...fichiers.keys()]).toEqual([PIECE])
    })
})
