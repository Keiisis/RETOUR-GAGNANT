/* Web (développement seulement) : expo-sqlite n'a pas de moteur WASM empaqueté ici,
   la base locale n'existe donc pas. Chaque ouverture échoue tout de suite : les
   dépôts le savent déjà (« la base locale n'est qu'un confort »), les écrans passent
   au réseau au lieu d'attendre une promesse qui ne se résoudrait jamais.
   Android et iOS utilisent base.ts. */

export function ouvrirBase(): Promise<never> {
    return Promise.reject(new Error('SQLite indisponible sur le web'))
}

export async function marquerSynchro(_cle: string): Promise<void> { /* sans base, rien à marquer */ }

export async function ageSynchro(_cle: string): Promise<number | null> { return null }

export async function oublierClient(_clientId?: string): Promise<void> { /* sans base, rien à effacer */ }

export function depuisChargeUtile<T>(ligne: { charge_utile: string } | null | undefined): T | null {
    if (!ligne?.charge_utile) return null
    try {
        return JSON.parse(ligne.charge_utile) as T
    } catch {
        return null
    }
}
