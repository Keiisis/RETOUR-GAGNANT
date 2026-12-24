// ══════════════════════════════════════════════════════════════
//  Messages vocaux : règles communes (lib/messages-vocaux) et réponse de
//  l'équipe (api/support/agent_reply). Base simulée, aucun réseau.
// ══════════════════════════════════════════════════════════════
import { beforeEach, describe, expect, it, vi } from 'vitest'
import JSZip from 'jszip'
import type { SupabaseClient } from '@supabase/supabase-js'
import { NextRequest } from 'next/server'

const etat = vi.hoisted(() => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://exemple.supabase.co'
    process.env.SUPABASE_SERVICE_ROLE_KEY = 'cle-service-test'
    return { ajouts: [] as Record<string, unknown>[], colonnes: '', lignes: [] as Record<string, unknown>[] }
})

vi.mock('@supabase/supabase-js', () => ({
    createClient: () => ({
        from(table: string) {
            const q = {
                select: (c: string) => { if (table === 'chat_messages') etat.colonnes = c; return q },
                insert: (l: Record<string, unknown>) => { etat.ajouts.push(l); return q },
                eq: () => q,
                maybeSingle: async () => ({ data: { id: CONV }, error: null }),
                single: async () => ({ data: { id: 'c1', ...etat.ajouts.at(-1) }, error: null }),
                order: async () => ({ data: etat.lignes, error: null }),
            }
            return q
        },
    }),
}))
vi.mock('@/lib/api-auth', () => ({ verifyApiAuth: async () => ({ authenticated: true, userId: 'u1', role: 'agent' }) }))

import { POST } from '@/app/api/support/agent_reply/route'
import { GET } from '@/app/api/support/get_messages/route'
import { fillClientFolder } from '@/lib/backup/dossier-client'
import { cheminVocalValide, choisirFormat, dejaDepose, dureeCourte, estVocal, libelleVocal, reduireOnde } from '@/lib/messages-vocaux'

const CONV = '0b4f6c1e-3a2d-4c5b-9e8f-7a6b5c4d3e2f'
const AUTRE = '1b4f6c1e-3a2d-4c5b-9e8f-7a6b5c4d3e2f'
const VOCAL = { audio_path: `${CONV}/a_B-9.m4a`, audio_duree_ms: 12_400, audio_onde: [0, 50, 100] }

describe('règles communes', () => {
    it('libellé m:ss, en secondes entières écoulées', () => {
        expect([0, 999, 12_999, 60_000, 180_000, 600_000].map(dureeCourte)).toEqual(['0:00', '0:00', '0:12', '1:00', '3:00', '10:00'])
        expect(libelleVocal(12_400)).toBe('Message vocal (0:12)')
    })

    it('un vocal se reconnaît à son fichier, même si les colonnes manquent encore', () => {
        expect(estVocal(VOCAL)).toBe(true)
        expect(estVocal({ audio_path: null })).toBe(false)
        expect(estVocal({})).toBe(false)
    })

    it.each([`${CONV}/a.m4a`, `${CONV}/a.webm`, `${CONV}/a.ogg`, `${CONV}/${'x'.repeat(80)}.m4a`])('chemin accepté : %s', c => {
        expect(cheminVocalValide(c, CONV)).toBe(true)
        expect(cheminVocalValide(c, CONV.toUpperCase())).toBe(true)
    })

    it.each([
        `${AUTRE}/a.m4a`, `${CONV}/../${AUTRE}/a.m4a`, `../${CONV}/a.m4a`, `${CONV}/..m4a`, `/${CONV}/a.m4a`, `${CONV}//a.m4a`, `${CONV}/b/a.m4a`,
        `${CONV}/a.mp3`, `${CONV}/a.m4a.exe`, `${CONV}/a.m4a\n`, `${CONV}/é.m4a`, `${CONV}/${'x'.repeat(81)}.m4a`, `${CONV}/`, CONV, '', null, 7, [`${CONV}/a.m4a`],
    ])('chemin refusé : %s', c => {
        expect(cheminVocalValide(c, CONV)).toBe(false)
    })

    it('onde ramenée à 48 barres de 0 à 100, le plus fort de chaque tranche', () => {
        const longue = reduireOnde(Array.from({ length: 3000 }, (_, i) => i === 1500 ? 180 : 10))
        expect(longue).toHaveLength(48)
        expect(longue[24]).toBe(100)
        expect(longue.filter(n => n === 10)).toHaveLength(47)
        expect(reduireOnde([20, 80])).toEqual([...Array(24).fill(20), ...Array(24).fill(80)])
        expect(reduireOnde([])).toEqual(Array(48).fill(0))
        expect(reduireOnde([-5, NaN, 33.4], 3)).toEqual([0, 0, 33])
    })

    it('format : AAC d’abord, puis WebM, puis Ogg ; type déposé sans « codecs »', () => {
        expect(choisirFormat(() => true)).toEqual({ mimeType: 'audio/mp4;codecs=mp4a.40.2', contentType: 'audio/mp4', extension: 'm4a' })
        expect(choisirFormat(m => !m.includes('mp4'))).toEqual({ mimeType: 'audio/webm;codecs=opus', contentType: 'audio/webm', extension: 'webm' })
        expect(choisirFormat(m => m === 'audio/ogg')).toMatchObject({ contentType: 'audio/ogg', extension: 'ogg' })
        expect(choisirFormat(() => false)).toBeNull()
    })

    it('réessai : seul « déjà existant » vaut succès', () => {
        expect(dejaDepose({ statusCode: '409', message: 'Duplicate' })).toBe(true)
        expect(dejaDepose({ message: 'The resource already exists' })).toBe(true)
        expect(dejaDepose({ statusCode: '403', message: 'new row violates row-level security policy' })).toBe(false)
    })
})

describe('réponse de l’équipe', () => {
    beforeEach(() => { etat.ajouts = []; etat.colonnes = '' })
    const repondre = (corps: Record<string, unknown>) => POST(new NextRequest('https://exemple.test/api/support/agent_reply', {
        method: 'POST', body: JSON.stringify({ session_id: CONV, ...corps }),
    }))

    it('texte : enregistré comme avant, sans toucher aux colonnes audio', async () => {
        const r = await repondre({ content: '  Bonjour  ' })
        expect(r.status).toBe(200)
        expect(etat.ajouts).toEqual([{ conversation_id: CONV, role: 'agent', content: 'Bonjour' }])
        expect(etat.colonnes).toBe('id, conversation_id, role, content, created_at')
        expect((await repondre({ content: 'Bonjour', audio_path: null })).status).toBe(200)
        expect((await repondre({ content: '   ' })).status).toBe(400)
        expect((await repondre({})).status).toBe(400)
    })

    it('vocal : enregistré, texte recalculé par le serveur', async () => {
        const r = await repondre({ ...VOCAL, content: 'Virement reçu, merci', role: 'client' })
        expect(r.status).toBe(200)
        expect(etat.ajouts).toEqual([{ conversation_id: CONV, role: 'agent', content: 'Message vocal (0:12)', ...VOCAL }])
        expect((await r.json()).message).toMatchObject(VOCAL)
    })

    it.each<[string, Record<string, unknown>]>([
        ['fichier d’une autre conversation', { audio_path: `${AUTRE}/a.m4a` }],
        ['remontée de dossier', { audio_path: `${CONV}/../${AUTRE}/a.m4a` }],
        ['fichier manquant', { audio_path: null }],
        ['durée nulle', { audio_duree_ms: 0 }],
        ['durée absente', { audio_duree_ms: null }],
        ['durée trop longue', { audio_duree_ms: 600_001 }],
        ['durée non entière', { audio_duree_ms: 1000.5 }],
        ['durée en texte', { audio_duree_ms: '12000' }],
        ['onde trop longue', { audio_onde: Array(65).fill(1) }],
        ['onde hors limites', { audio_onde: [101] }],
        ['onde invalide', { audio_onde: 'x' }],
    ])('refusé (%s), rien n’est écrit', async (_, champs) => {
        expect((await repondre({ ...VOCAL, content: 'Bonjour', ...champs })).status).toBe(400)
        expect(etat.ajouts).toEqual([])
    })

    it('une conversation mal formée est refusée avant tout', async () => {
        expect((await repondre({ ...VOCAL, session_id: '../x' })).status).toBe(400)
        expect(etat.ajouts).toEqual([])
    })
})

describe('sauvegarde d’un client', () => {
    const base = { id: 'c1', conversation_id: CONV, role: 'client', content: 'Message vocal (0:12)', created_at: '2026-12-23T10:00:00Z' }
    const sauver = async (messages: Record<string, unknown>[]) => {
        const lus: string[] = []
        const sb = { storage: { from: (bucket: string) => ({ download: async (c: string) => {
            lus.push(`${bucket}/${c}`)
            return bucket === 'messages-vocaux' && c === VOCAL.audio_path ? { data: new Blob(['son']), error: null } : { data: null, error: { message: 'absent' } }
        } }) } } as unknown as SupabaseClient
        const zip = new JSZip()
        const bilan = await fillClientFolder(sb, zip, {
            id: 'u1', email: 'awa@exemple.test', nom: 'Awa', prenom: '', phone: '', ville: '', pays: '', created_at: null, hasAccount: true, profile: null, data: {},
            discussions: [{ thread: { id: CONV, sujet: 'Suivi' }, messages }],
        })
        const fiche = Object.keys(zip.files).find(f => f.endsWith('.html'))!
        return { lus, bilan, fichiers: Object.keys(zip.files), html: await zip.files[fiche].async('string') }
    }

    it('garde le message et son audio', async () => {
        const { fichiers, html } = await sauver([{ ...base, ...VOCAL }])
        expect(html).toContain('Message vocal (0:12)')
        expect(fichiers.filter(f => /Vocal du client.*\.m4a$/.test(f))).toHaveLength(1)
    })

    it('audio introuvable : nommé dans le bilan, le message reste', async () => {
        const { bilan, html } = await sauver([{ ...base, ...VOCAL, audio_path: `${CONV}/perdu.m4a` }])
        expect(html).toContain('Message vocal (0:12)')
        expect(JSON.stringify(bilan)).toContain('Vocal du client')
    })

    it('avant la migration (colonnes absentes) : rien à télécharger, rien ne casse', async () => {
        const { lus, html } = await sauver([base])
        expect(lus).toEqual([])
        expect(html).toContain('Message vocal (0:12)')
    })
})

describe('chat du site', () => {
    it('donne de quoi afficher un vocal, et aucune autre colonne', async () => {
        const base = { id: 'c1', conversation_id: CONV, role: 'agent', content: 'Message vocal (0:12)', created_at: '2026-12-23T10:00:00Z' }
        etat.lignes = [{ ...base, ...VOCAL, note_interne: 'x' }, base]
        const r = await GET(new Request(`https://exemple.test/api/support/get_messages?session_id=${CONV}`))
        expect((await r.json()).messages).toEqual([{ ...base, ...VOCAL }, base])
    })
})
