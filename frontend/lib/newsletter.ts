/* Abonnés ajoutés à la main (panneaux Admin et Agent) : lecture d'un texte collé, une ou plusieurs adresses. */

export const MAX_ADRESSES = 500
export const MAX_TEXTE = 60_000

const ADRESSE = /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)*\.[a-z]{2,}$/

/**
 * Adresses d'un texte libre : lignes, virgules, points-virgules, « Nom <adresse> », colonnes d'un tableur.
 * Un mot sans @ est un nom, il est ignoré ; un mot qui ressemble à une adresse ratée est rendu dans `invalides`.
 */
export function lireAdresses(texte: string): { valides: string[]; invalides: string[] } {
    const valides = new Set<string>()
    const invalides = new Set<string>()
    for (const mot of texte.slice(0, MAX_TEXTE).toLowerCase().split(/[\s,;<>()[\]"«»]+/)) {
        const a = mot.replace(/^mailto:/, '').replace(/^[.:'’]+|[.:'’]+$/g, '')
        if (!a) continue
        if (a.length <= 254 && ADRESSE.test(a) && !/\.\.|\.@|@-|-\.|\.-/.test(a)) valides.add(a)
        else if (a.includes('@') || /\.[a-z]{2,}$/.test(a)) invalides.add(a)
    }
    return { valides: [...valides], invalides: [...invalides] }
}

export interface AbonneNewsletter {
    id: string
    email: string
    status: string
    source: string | null
    subscribed_at: string
}

/** Réponse de POST /api/agent/newsletter : le sort de chaque adresse envoyée. */
export interface AjoutAbonnes {
    ajoutees: string[]
    dejaInscrites: string[]
    /** Personnes désabonnées : jamais réinscrites par l'équipe, seulement par elles-mêmes depuis le site. */
    desabonnees: string[]
    invalides: string[]
}
