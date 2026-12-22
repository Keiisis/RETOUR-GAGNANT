/* Contre-valeur en euros d'un montant en francs CFA, à la parité fixe du site
   (1 EUR = 655,957 XOF, lib/tarif). C'est un calcul, pas un taux du jour. */

import { localeActuelle } from './dates'
import { EUR_TO_XOF } from './tarif'

/** « 250,00 € » (espace insécable avant le symbole), ou null si le montant est inconnu. */
export function formaterEuros(xof: number | null | undefined): string | null {
    if (xof == null || !Number.isFinite(xof) || xof <= 0) return null
    const euros = (xof / EUR_TO_XOF).toLocaleString(localeActuelle(), { minimumFractionDigits: 2, maximumFractionDigits: 2 })
    return `${euros} €`
}

/** « soit 250,00 €, débité en francs CFA (XOF) », ou undefined si le montant est inconnu. */
export function phraseConversion(xof: number | null | undefined, t: (s: string) => string): string | undefined {
    const euros = formaterEuros(xof)
    return euros ? `${t('soit')} ${euros}, ${t('débité en francs CFA (XOF)')}` : undefined
}
