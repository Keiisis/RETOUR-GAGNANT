// ══════════════════════════════════════════════════════════════
//  Verrou par événement pour les réservations de séjours.
//
//  Problème : « contrôler les places puis insérer » en deux appels laisse
//  passer deux demandes simultanées sur la dernière place.
//  Solution : une ligne par événement dans `sejour_verrous`, prise par un
//  UPDATE conditionnel (detenu_jusqu < maintenant). Sous Postgres, deux
//  UPDATE concurrents sur la même ligne sont sérialisés : le second relit
//  la ligne après le premier et ne la prend plus. Le verrou est un bail
//  (BAIL_MS) : une fonction qui plante ne bloque pas l'événement.
// ══════════════════════════════════════════════════════════════
import crypto from 'crypto'
import type { SupabaseClient } from '@supabase/supabase-js'

export const BAIL_MS = 15_000
const EPOQUE = '1970-01-01T00:00:00.000Z'

/** Accès minimal à la table, injectable pour les tests. */
export interface StockageVerrou {
    /** Prend le verrou si libre ou expiré ; vrai si pris. */
    prendre(evenementId: string, jeton: string, jusqu: string, maintenant: string): Promise<boolean>
    /** Rend le verrou seulement s'il est encore à ce jeton. */
    rendre(evenementId: string, jeton: string): Promise<void>
}

export class VerrouOccupe extends Error {
    constructor() { super('Réservations très demandées en ce moment. Réessayez dans quelques secondes.') }
}

const pause = (ms: number) => new Promise(r => setTimeout(r, ms))

/**
 * Exécute `fn` en tenant le verrou de l'événement. Réessaie pendant
 * `attenteMaxMs` puis lève VerrouOccupe. Le verrou est toujours rendu.
 */
export async function avecVerrou<T>(
    stockage: StockageVerrou,
    evenementId: string,
    fn: () => Promise<T>,
    { attenteMaxMs = 5_000, horloge = () => Date.now() }: { attenteMaxMs?: number; horloge?: () => number } = {},
): Promise<T> {
    const jeton = crypto.randomUUID()
    const debut = horloge()
    let essai = 0
    for (;;) {
        const t = horloge()
        const pris = await stockage.prendre(evenementId, jeton, new Date(t + BAIL_MS).toISOString(), new Date(t).toISOString())
        if (pris) break
        if (horloge() - debut >= attenteMaxMs) throw new VerrouOccupe()
        await pause(Math.min(400, 50 * 2 ** essai++) + Math.floor(Math.random() * 50))
    }
    try {
        return await fn()
    } finally {
        await stockage.rendre(evenementId, jeton).catch(e => console.error('[sejours/verrou] rendre :', e))
    }
}

/** Stockage réel sur Supabase (clé serveur ; table fermée au public par RLS). */
export function stockageSupabase(db: SupabaseClient): StockageVerrou {
    return {
        async prendre(evenementId, jeton, jusqu, maintenant) {
            // La ligne doit exister : création idempotente, sans écraser un verrou tenu.
            const { error: e1 } = await db.from('sejour_verrous')
                .upsert({ evenement_id: evenementId, detenu_jusqu: EPOQUE }, { onConflict: 'evenement_id', ignoreDuplicates: true })
            if (e1) throw new Error(`verrou (création) : ${e1.message}`)
            const { data, error } = await db.from('sejour_verrous')
                .update({ detenu_jusqu: jusqu, jeton })
                .eq('evenement_id', evenementId)
                .lt('detenu_jusqu', maintenant)
                .select('evenement_id')
            if (error) throw new Error(`verrou (prise) : ${error.message}`)
            return Array.isArray(data) && data.length === 1
        },
        async rendre(evenementId, jeton) {
            const { error } = await db.from('sejour_verrous')
                .update({ detenu_jusqu: EPOQUE, jeton: null })
                .eq('evenement_id', evenementId)
                .eq('jeton', jeton)
            if (error) throw new Error(`verrou (rendu) : ${error.message}`)
        },
    }
}
