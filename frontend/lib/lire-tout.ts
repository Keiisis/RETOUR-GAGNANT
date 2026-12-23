import type { SupabaseClient } from '@supabase/supabase-js'

/**
 * Toutes les lignes d'une table (`colonnes` doit contenir `id`), jusqu'à une
 * page VIDE : le serveur peut plafonner une page sans le dire. Lève l'erreur de
 * la base si une page est illisible, jamais une liste partielle.
 */
export async function toutesLesLignes(sb: SupabaseClient, table: string, colonnes: string): Promise<Record<string, unknown>[]> {
    const lignes: Record<string, unknown>[] = []
    for (;;) {
        const page = sb.from(table).select(colonnes).order('id').limit(1000)
        const { data, error } = await (lignes.length ? page.gt('id', lignes[lignes.length - 1].id) : page)
        if (error) throw error
        if (!data?.length) return lignes
        lignes.push(...data as unknown as Record<string, unknown>[])
    }
}
