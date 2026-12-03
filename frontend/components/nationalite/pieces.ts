// Liste des pièces du dossier de nationalité : ce que le visiteur a coché,
// mémorisé dans son navigateur (localStorage). Rien n'est coché d'avance.

export const CLE_PIECES = 'rgb-nationalite-pieces'

/** Lit la valeur mémorisée et ne garde que les pièces encore dans la liste. */
export function piecesPretes(memoire: string | null, ids: string[]): string[] {
    if (!memoire) return []
    try {
        const valeur: unknown = JSON.parse(memoire)
        if (!Array.isArray(valeur)) return []
        return ids.filter(id => valeur.includes(id))
    } catch {
        return []
    }
}

/** Coche ou décoche une pièce, dans l'ordre de la liste. */
export function basculer(pretes: string[], id: string, ids: string[]): string[] {
    const suivant = new Set(pretes)
    if (suivant.has(id)) suivant.delete(id)
    else suivant.add(id)
    return ids.filter(x => suivant.has(x))
}
