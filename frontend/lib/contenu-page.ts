// ══════════════════════════════════════════════════════════════
// Contenu éditable des pages (table page_sections), lu CÔTÉ SERVEUR
// (01/12/2026).
//
// Avant : chaque page affichait son texte par défaut, puis le navigateur
// relisait page_sections et redessinait la page. Le titre principal (LCP)
// était donc peint deux fois, tard sur mobile, et Google lisait le texte par
// défaut au lieu de celui de l'admin.
// Maintenant : le HTML contient directement le texte de l'admin. Les pages
// exportent `revalidate = 60` : une modification faite dans l'admin est en
// ligne en moins d'une minute.
// Clé publique (anon) : ce contenu est public, la même lecture qu'avant.
// Ne pas importer côté client.
// ══════════════════════════════════════════════════════════════
import { createClient } from '@supabase/supabase-js'
import { mergeServiceLanding, type ServiceLandingContent } from '@/lib/content/serviceLanding'

export async function lireContenuPage<T extends object>(page: string): Promise<Partial<T> | null> {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL
    const cle = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
    if (!url || !cle) return null
    try {
        const { data, error } = await createClient(url, cle)
            .from('page_sections')
            .select('content')
            .eq('page', page)
            .eq('section_key', 'page_content')
            .eq('is_active', true)
            .limit(1)
        if (error || !data?.length) return null
        return (data[0].content as Partial<T>) ?? null
    } catch {
        // Base injoignable : la page garde son texte par défaut.
        return null
    }
}

/** Réglages publics (table settings) lus côté serveur : { clé: valeur }. */
export async function lireReglages(cles: string[]): Promise<Record<string, string>> {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL
    const cle = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
    if (!url || !cle) return {}
    try {
        const { data, error } = await createClient(url, cle).from('settings').select('key, value').in('key', cles)
        if (error || !data) return {}
        return Object.fromEntries(data.filter(r => typeof r.value === 'string' && r.value.trim()).map(r => [r.key, r.value as string]))
    } catch {
        return {}
    }
}

/**
 * Lignes publiques d'une table (clé anon : mêmes droits que la lecture faite
 * avant par le navigateur), lues côté serveur pour qu'elles soient dans le HTML.
 * [] si la base ne répond pas.
 */
export async function lireLignes<T>(table: string, colonnes: string, opts: { egal?: [string, unknown]; tri?: [string, boolean] } = {}): Promise<T[]> {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL
    const cle = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
    if (!url || !cle) return []
    try {
        let q = createClient(url, cle).from(table).select(colonnes)
        if (opts.egal) q = q.eq(opts.egal[0], opts.egal[1])
        if (opts.tri) q = q.order(opts.tri[0], { ascending: opts.tri[1] })
        const { data, error } = await q
        return error || !data ? [] : (data as T[])
    } catch {
        return []
    }
}

/** Contenu d'une page service : texte par défaut complété par celui de l'admin. */
export async function contenuService(page: string, defaut: ServiceLandingContent): Promise<ServiceLandingContent> {
    return mergeServiceLanding(defaut, await lireContenuPage<ServiceLandingContent>(page))
}
