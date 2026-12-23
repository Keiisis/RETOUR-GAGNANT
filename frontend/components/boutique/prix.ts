// ══════════════════════════════════════════════════════════════
//  Prix de la boutique dans la devise choisie (01/12/2026).
//
//  Les prix sont saisis en FCFA. Dans une autre devise, le montant affiché
//  est la conversion au taux (convertCurrency), comme avant la refonte et
//  comme le récapitulatif du paiement (CartCheckoutModal). La marge de
//  conversion du paiement n'est pas affichée : choix de Kevin du 01/12/2026
//  (« ne rien changer »).
// ══════════════════════════════════════════════════════════════

import {
    type CurrencyCode, asCurrency, convertCurrency, formatPrice, getAllowedCurrencies,
} from '@/lib/currency'
import type { LangCode } from '@/lib/translation/constants'

/** Devises proposées : le FCFA (devise des prix) puis celles de la langue active. */
export function optionsDevise(lang: LangCode): CurrencyCode[] {
    return [...new Set<CurrencyCode>(['XOF', ...getAllowedCurrencies(lang)])]
}

/** Montant formaté dans `devise` ; hors FCFA, conversion au taux (sans marge). */
export function montantAffiche(montant: number, deviseMontant: string | null | undefined, devise: CurrencyCode): string {
    const source = asCurrency(deviseMontant)
    const xof = source === 'XOF' ? montant : convertCurrency(montant, source, 'XOF')
    return devise === 'XOF' ? formatPrice(xof, 'XOF') : formatPrice(convertCurrency(xof, 'XOF', devise), devise)
}

/** Prix principal dans la devise choisie, et « soit … » dans l'autre devise. */
export function prixAffiche(
    montant: number,
    deviseMontant: string | null | undefined,
    devise: CurrencyCode,
    options: CurrencyCode[],
): { principal: string; autre: string | null } {
    const autre = devise === 'XOF' ? options.find(o => o !== 'XOF') : 'XOF'
    return {
        principal: montantAffiche(montant, deviseMontant, devise),
        autre: autre ? montantAffiche(montant, deviseMontant, autre) : null,
    }
}
