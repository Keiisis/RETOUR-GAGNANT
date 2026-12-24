// ══════════════════════════════════════════════════════════════
//  PURGE DES VOCAUX ORPHELINS : jamais un vocal encore dans un fil vivant.
// ══════════════════════════════════════════════════════════════
import type { SupabaseClient } from '@supabase/supabase-js'
import { beforeEach, describe, expect, it } from 'vitest'
import { purgerVocauxOrphelins } from '@/lib/vocaux-orphelins'

const conv = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const HIER = new Date(Date.now() - 25 * 3_600_000).toISOString()
const TANTOT = new Date(Date.now() - 23 * 3_600_000).toISOString()

let fichiers: Map<string, string>
let tables: { messages: { id: string }[]; chat_messages: { audio_path: string | null }[] }
let panne: string | null

const sb = {
    storage: {
        from: () => ({
            list: async (dossier: string, { limit, offset }: { limit: number; offset: number }) => {
                if (panne === 'stockage') return { data: null, error: new Error('stockage indisponible') }
                const entrees = dossier
                    ? [...fichiers].filter(([c]) => c.startsWith(`${dossier}/`)).map(([c, le]) => ({ name: c.split('/')[1], created_at: le }))
                    : [...new Set([...fichiers.keys()].map(c => c.split('/')[0]))].map(name => ({ name, created_at: null }))
                return { data: entrees.slice(offset, offset + limit), error: null }
            },
            remove: async (chemins: string[]) => { chemins.forEach(c => fichiers.delete(c)); return { data: [], error: null } },
        }),
    },
    from: (table: keyof typeof tables) => ({
        select: (colonne: string) => ({
            in: async (_: string, valeurs: string[]) => panne === table
                ? { data: null, error: new Error('base indisponible') }
                : { data: tables[table].filter(l => valeurs.includes((l as Record<string, string>)[colonne])), error: null },
        }),
    }),
} as unknown as SupabaseClient

beforeEach(() => {
    panne = null
    fichiers = new Map([[`${conv(1)}/cite.m4a`, HIER], [`${conv(1)}/jamais-parti.webm`, HIER], [`${conv(1)}/en-cours.m4a`, TANTOT], [`${conv(2)}/supprimee.m4a`, HIER]])
    tables = { messages: [{ id: conv(1) }], chat_messages: [{ audio_path: `${conv(1)}/cite.m4a` }, { audio_path: null }] }
})

describe('purge des vocaux orphelins', () => {
    it('efface la conversation supprimée et le vocal jamais parti, garde le reste', async () => {
        expect(await purgerVocauxOrphelins(sb)).toBe(2)
        expect([...fichiers.keys()]).toEqual([`${conv(1)}/cite.m4a`, `${conv(1)}/en-cours.m4a`])
    })

    it('conversation supprimée dont les lignes seraient restées : ses vocaux partent aussi', async () => {
        tables.chat_messages.push({ audio_path: `${conv(2)}/supprimee.m4a` })
        await purgerVocauxOrphelins(sb)
        expect(fichiers.has(`${conv(2)}/supprimee.m4a`)).toBe(false)
    })

    it.each(['messages', 'chat_messages', 'stockage'])('panne (%s) : rien n’est supprimé, l’erreur remonte', async p => {
        panne = p
        await expect(purgerVocauxOrphelins(sb)).rejects.toThrow('indisponible')
        expect(fichiers.size).toBe(4)
    })

    it('lit toutes les pages : 250 conversations, 250 vocaux dans la même', async () => {
        fichiers = new Map(); tables = { messages: [], chat_messages: [] }
        for (let i = 0; i < 250; i++) {
            fichiers.set(`${conv(i)}/a.m4a`, HIER); fichiers.set(`${conv(0)}/v${i}.m4a`, HIER)
            tables.messages.push({ id: conv(i) })
            tables.chat_messages.push({ audio_path: `${conv(i)}/a.m4a` }, { audio_path: `${conv(0)}/v${i}.m4a` })
        }
        expect(await purgerVocauxOrphelins(sb)).toBe(0)
        expect(fichiers.size).toBe(500)
    })
})
