import type { SupabaseClient } from '@supabase/supabase-js'
import { BUCKET_VOCAUX } from '@/lib/messages-vocaux'

const PAGE = 100
/** Valeurs par requête : l'adresse reste courte. */
const LOT = 50
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/

/**
 * Efface les vocaux que plus aucun message ne cite : conversation supprimée
 * par l'équipe, ou fichier déposé dont le message n'est jamais parti.
 *
 * Un jour de marge : un fichier se dépose juste avant son message, et l'app
 * redépose le fichier à chaque nouvel essai. Base illisible : l'erreur remonte,
 * rien n'est supprimé.
 */
export async function purgerVocauxOrphelins(sb: SupabaseClient): Promise<number> {
    const limite = Date.now() - 86_400_000
    const lister = async (dossier: string) => {
        const lus = []
        for (;;) {
            const { data, error } = await sb.storage.from(BUCKET_VOCAUX).list(dossier, { limit: PAGE, offset: lus.length })
            if (error) throw error
            lus.push(...data)
            if (data.length < PAGE) return lus
        }
    }
    /** Celles de `valeurs` qui existent encore dans la base. */
    const presentes = async (table: string, colonne: string, valeurs: string[]) => {
        const vues = new Set<string>()
        for (let i = 0; i < valeurs.length; i += LOT) {
            const { data, error } = await sb.from(table).select(colonne).in(colonne, valeurs.slice(i, i + LOT))
            if (error) throw error
            for (const l of data as unknown as Record<string, string>[]) vues.add(l[colonne])
        }
        return vues
    }

    const conversations = (await lister('')).map(d => d.name).filter(n => UUID.test(n))
    const vivantes = await presentes('messages', 'id', conversations)
    const anciens: string[] = []
    for (const c of conversations) {
        for (const f of await lister(c)) if (Date.parse(f.created_at) < limite) anciens.push(`${c}/${f.name}`)
    }
    const cites = await presentes('chat_messages', 'audio_path', anciens)
    const orphelins = anciens.filter(p => !cites.has(p) || !vivantes.has(p.split('/')[0]))

    for (let i = 0; i < orphelins.length; i += PAGE) {
        const { error } = await sb.storage.from(BUCKET_VOCAUX).remove(orphelins.slice(i, i + PAGE))
        if (error) throw error
    }
    return orphelins.length
}
