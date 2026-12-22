/* Boutique : affichage des pièces telles que la base les donne (table products).
   Les titres sont parfois saisis en capitales (« MASQUE COIFFURE AKUETE  Sculpture… ») :
   l'app n'affiche jamais de capitales, elle remet le nom en casse de titre et coupe
   le complément après le double espace. Aucun fait n'est changé. */
import type { BoutiqueProduct } from '../navigation/AppNavigator'

const PETITS = new Set(['le', 'la', 'les', 'de', 'du', 'des', 'à', 'au', 'aux', 'et', 'sur', 'en', 'd', 'l'])

/** « MASQUE COIFFURE AKUETE » → « Masque Coiffure Akuete » ; un texte déjà en casse mixte reste tel quel. */
function remettreCasse(s: string): string {
    const lettres = s.replace(/[^A-Za-zÀ-ÿ]/g, '')
    if (!lettres || lettres !== lettres.toLocaleUpperCase('fr')) return s
    return s.toLocaleLowerCase('fr').split(' ').map((m, i) =>
        i > 0 && PETITS.has(m) ? m : m.charAt(0).toLocaleUpperCase('fr') + m.slice(1)).join(' ')
}

/** Mots isolés en capitales dans une phrase (« bois de MELINA ») : remis en casse de titre. */
function adoucir(s: string): string {
    return s.replace(/\b([A-ZÀ-Ý]{2,})\b/g, m => m.charAt(0) + m.slice(1).toLocaleLowerCase('fr'))
}

export function nomPiece(p: Pick<BoutiqueProduct, 'title'>): string {
    return remettreCasse((p.title || '').split(/\s{2,}/)[0].trim())
}

export function matierePiece(p: Pick<BoutiqueProduct, 'description'>): string {
    return adoucir((p.description || '').trim())
}

/** Description détaillée : seulement si la base en a une (sinon elle répéterait la matière). */
export function descriptionPiece(p: Pick<BoutiqueProduct, 'long_description'>): string {
    return adoucir((p.long_description || '').trim())
}

export const prixUnitaire = (p: Pick<BoutiqueProduct, 'price' | 'sale_price'>) =>
    p.sale_price && p.sale_price < p.price ? p.sale_price : p.price
