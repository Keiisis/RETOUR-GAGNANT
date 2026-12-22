/* Affichage d'un montant en francs CFA, comme la maquette : « 163 989 FCFA »
   (espace fine insécable U+202F entre les milliers, insécable U+00A0 avant
   l'unité, entier). Le montant vient TOUJOURS de la base ou de l'API : ces
   fonctions ne connaissent aucun prix. `null` = prix indisponible. */

import { localeActuelle } from './dates'

const SYMBOLES: Record<string, string> = { EUR: '€', USD: '$', GBP: '£' }

/** Montant dans SA devise (proposition en euros, etc.) ; franc CFA comme `formaterFcfa`. */
export function formaterMontant(montant: number | null | undefined, devise: string | null | undefined): string | null {
    const d = (devise || 'XOF').toUpperCase()
    if (d === 'XOF' || d === 'XAF') return formaterFcfa(montant)
    if (montant == null || !Number.isFinite(montant)) return null
    const n = new Intl.NumberFormat(localeActuelle(), { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(montant)
    return d === 'USD' ? `$${n}` : `${n} ${SYMBOLES[d] || d}`
}

export function formaterNombre(montant: number | null | undefined): string | null {
    if (montant == null || !Number.isFinite(montant)) return null
    const entier = String(Math.round(Math.abs(montant))).replace(/\B(?=(\d{3})+(?!\d))/g, ' ')
    return `${montant < 0 ? '−' : ''}${entier}`
}

export function formaterFcfa(montant: number | null | undefined): string | null {
    const n = formaterNombre(montant)
    return n == null ? null : `${n} FCFA`
}
