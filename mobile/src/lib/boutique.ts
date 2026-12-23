/* Boutique : affichage des pièces telles que la base les donne (table products).
   Les titres sont parfois saisis en capitales (« MASQUE COIFFURE AKUETE  Sculpture… ») :
   l'app n'affiche jamais de capitales, elle remet le nom en casse de titre et coupe
   le complément après le double espace. Aucun fait n'est changé. */
import { useCallback, useState } from 'react'
import type { BoutiqueProduct } from '../navigation/AppNavigator'
import { fetchWithTimeout } from './fetch'
import { aEnMemoire, avecMemoire, etatMemorise } from './memoire'

const API_BASE = process.env.EXPO_PUBLIC_API_URL || 'https://www.retourgagnantbenin.bj'
const CLE = 'boutique-produits'

/** Pièces de la boutique (GET /api/products), même mémoire pour la boutique et sa vitrine d'accueil. */
export function useProduits(fraicheurMs?: number) {
    const [produits, setProduits] = useState<BoutiqueProduct[]>(() => etatMemorise<BoutiqueProduct[]>(CLE, []))
    const [chargement, setChargement] = useState(() => !aEnMemoire(CLE))
    const [erreur, setErreur] = useState(false)
    const charger = useCallback(async () => {
        const r = await avecMemoire<BoutiqueProduct[]>(CLE, async () => {
            const res = await fetchWithTimeout(`${API_BASE}/api/products`, { timeoutMs: 10000 })
            if (!res.ok) throw new Error(`products HTTP ${res.status}`)
            const data = await res.json()
            return Array.isArray(data?.products) ? data.products as BoutiqueProduct[] : []
        }, liste => setProduits(liste), { fraicheurMs })
        setErreur(!r.ok)
        setChargement(false)
    }, [fraicheurMs])
    return { produits, chargement, erreur, charger }
}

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
