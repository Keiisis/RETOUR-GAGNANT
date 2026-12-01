// ══════════════════════════════════════════════════════════════
//  Catalogue des services, lu CÔTÉ SERVEUR (30/11/2026).
//
//  /services et l'accueil rendent la grille dans le HTML (lisible par
//  Google) ; la page est régénérée au plus une fois par heure
//  (`export const revalidate = 3600` dans la page), au lieu d'un appel
//  à /api/services et à la base à chaque visite.
//  Même requête que app/api/services/route.ts. Ne pas importer côté client.
// ══════════════════════════════════════════════════════════════
import { createClient } from '@supabase/supabase-js'

export type LigneService = Record<string, unknown>

export async function lireServices(): Promise<LigneService[]> {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL
    const cle = process.env.SUPABASE_SERVICE_ROLE_KEY
    if (!url || !cle) return []
    try {
        const { data, error } = await createClient(url, cle).from('services').select('*')
        if (error || !data) return []
        return data
            .filter(s => s.is_active !== false)
            .sort((a, b) => ((a.order_index ?? a.order ?? 0) as number) - ((b.order_index ?? b.order ?? 0) as number))
    } catch {
        // Base injoignable : la grille affiche sa liste de repli.
        return []
    }
}
