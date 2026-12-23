// ══════════════════════════════════════════════════════════════
//  Boutique : mise en forme des fiches produits et filtres (01/12/2026).
//
//  Module PUR (aucune dépendance React ni Supabase) : la page serveur
//  /boutique/[id] l'importe pour son titre, les tests aussi.
//  Rien n'est écrit en base : on change l'affichage, pas les données.
// ══════════════════════════════════════════════════════════════

import { typoFr } from '@/lib/titres-services'
import { FRAIS_LIVRAISON_ZONE } from '@/lib/boutique-tarifs'

/**
 * Casse de phrase sans perdre les capitales voulues.
 * Texte entièrement en capitales : tout en minuscules sauf la première lettre.
 * Texte mixte : seuls les mots écrits en capitales (« BOIS DE MELINA ») passent
 * en minuscules ; les mots déjà en casse normale restent tels quels.
 */
export function casseDePhrase(texte: string): string {
    const brut = (texte || '').trim().replace(/\s+/g, ' ')
    if (!brut) return ''
    const s = /\p{Ll}/u.test(brut)
        ? brut.replace(/[\p{L}’'-]{2,}/gu, mot => (/\p{Ll}/u.test(mot) ? mot : mot.toLocaleLowerCase('fr')))
        : brut.toLocaleLowerCase('fr')
    return s.charAt(0).toLocaleUpperCase('fr') + s.slice(1)
}

/**
 * Nom d'une pièce, tiré du titre saisi dans l'admin.
 * Les titres portent parfois une accroche après le nom, séparée par deux
 * espaces ou après un nom en capitales :
 * « LE PNEU SACRÉ  Sculpture artisanale béninoise » → « Le pneu sacré ».
 */
export function nomPiece(titre: string): string {
    const [avant] = (titre || '').trim().split(/\s{2,}/)
    const m = avant.match(/^((?:[^\p{Ll}\s]+\s+)*[^\p{Ll}\s]+)\s+\p{Lu}\p{Ll}/u)
    return typoFr(casseDePhrase(m ? m[1] : avant))
}

/** Description courte en casse de phrase, typographie française. */
export function descriptionPiece(texte: string | null | undefined): string {
    return typoFr(casseDePhrase(texte || ''))
}

// ─── Filtres du catalogue ─────────────────────────────────────────

export interface PieceFiltrable {
    title: string
    description: string
    price: number
    sale_price?: number | null
    category: string
    is_active: boolean
}

export type Tri = 'recent' | 'prix-croissant' | 'prix-decroissant'

/** Prix payé : le prix barré ne compte que s'il est inférieur au prix normal. */
export function prixUnitaire(p: { price: number; sale_price?: number | null }): number {
    return p.sale_price && p.sale_price < p.price ? p.sale_price : p.price
}

const sansAccents = (s: string) => s.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase()

/** Catégories présentes et leur nombre de pièces, dans l'ordre d'apparition. */
export function compterCategories(pieces: PieceFiltrable[]): { categorie: string; nombre: number }[] {
    const compte = new Map<string, number>()
    for (const p of pieces) {
        if (!p.is_active) continue
        compte.set(p.category, (compte.get(p.category) ?? 0) + 1)
    }
    return [...compte].map(([categorie, nombre]) => ({ categorie, nombre }))
}

/**
 * Pièces visibles : actives, de la catégorie choisie (null = toutes), dont le
 * nom ou la description contient la recherche (accents ignorés), triées.
 * « recent » garde l'ordre de l'API (dernières pièces ajoutées d'abord).
 */
export function filtrerPieces<P extends PieceFiltrable>(
    pieces: P[],
    { categorie, recherche, tri }: { categorie: string | null; recherche: string; tri: Tri },
): P[] {
    const q = sansAccents(recherche.trim())
    const vues = pieces.filter(p =>
        p.is_active
        && (categorie === null || p.category === categorie)
        && (!q || sansAccents(`${p.title} ${p.description}`).includes(q)),
    )
    if (tri === 'prix-croissant') return [...vues].sort((a, b) => prixUnitaire(a) - prixUnitaire(b))
    if (tri === 'prix-decroissant') return [...vues].sort((a, b) => prixUnitaire(b) - prixUnitaire(a))
    return vues
}

// ─── Livraison et paiement ────────────────────────────────────────

/** Zones montrées au client ; frais lus dans le barème serveur (lib/boutique-tarifs). */
const ZONES = [
    { zone: 'benin', libelle: 'Bénin' },
    { zone: 'afrique-ouest', libelle: 'Afrique de l’Ouest' },
    { zone: 'europe', libelle: 'Europe' },
    { zone: 'international', libelle: 'Reste du monde' },
]

export function fraisParZone(): { zone: string; libelle: string; frais: number }[] {
    return ZONES
        .filter(z => Object.prototype.hasOwnProperty.call(FRAIS_LIVRAISON_ZONE, z.zone))
        .map(z => ({ ...z, frais: FRAIS_LIVRAISON_ZONE[z.zone] }))
}

/**
 * Moyens de paiement réellement ouverts, d'après les réglages publics
 * (/api/settings/payment). Mêmes conditions que la liste des passerelles du
 * panier (CartCheckoutModal) : interrupteur actif ET clé publique présente.
 */
export function moyensPaiement(reglages: Record<string, string | undefined>): string[] {
    const pret = (nom: string, cle: string) => reglages[`${nom}_enabled`] === 'true' && !!reglages[cle]
    const kkiapay = pret('kkiapay', 'kkiapay_public_key')
    const fedapay = pret('fedapay', 'fedapay_public_key')
    const moyens: string[] = []
    if (kkiapay || fedapay) moyens.push('Mobile Money')
    if (kkiapay || fedapay || pret('stripe', 'stripe_public_key') || pret('zeyow', 'zeyow_redirect_url')) moyens.push('carte bancaire')
    if (pret('paypal', 'paypal_client_id')) moyens.push('PayPal')
    return moyens
}

/** « a », « a ou b », « a, b ou c ». */
export function listeOu(elements: string[]): string {
    if (elements.length < 2) return elements[0] ?? ''
    return `${elements.slice(0, -1).join(', ')} ou ${elements[elements.length - 1]}`
}
