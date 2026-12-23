// ══════════════════════════════════════════════════════════════
//  LIGNES D'UNE COMMANDE : lecture unique (facture et stock)
//
//  `orders.cart_items` n'a pas la même forme selon l'origine :
//    panier du site : { product_id, product_title, quantity, unit_price }
//    application    : { product_id, title, quantity, unit_price, price }
//    services       : { title, quantity, price, service }
//    achat direct, événement, séjour : aucune ligne, tout est sur la commande.
//  Chaque lecteur devinait la sienne : une commande du site donnait une facture
//  à 0 FCFA HT, et son stock sortait en entier du premier article.
// ══════════════════════════════════════════════════════════════
import { TVA_RATE, roundMoney } from '@/lib/tax'

export interface CommandeALire {
    product_id?: string | null
    product_title?: string | null
    quantity?: number | null
    amount?: number | null
    currency?: string | null
    shipping_fee?: number | null
    shipping_zone?: string | null
    coupon_id?: string | null
    cart_items?: unknown
}

interface LigneBrute {
    product_id?: string | null; id?: string | null
    title?: string; product_title?: string; name?: string
    unit_price?: number; price?: number; sale_price?: number
    quantity?: number
}

/** `prix` : prix unitaire hors taxe. */
export interface LigneLue { produitId: string | null; titre: string; prix: number; quantite: number }

/** Hors taxe des marchandises réellement payé (total moins le port, moins la TVA). */
const htPaye = (o: CommandeALire) => ((Number(o.amount) || 0) - (Number(o.shipping_fee) || 0)) / (1 + TVA_RATE / 100)

export function lignesCommande(o: CommandeALire): LigneLue[] {
    const lignes = (Array.isArray(o.cart_items) ? o.cart_items : []) as LigneBrute[]
    if (lignes.length === 0) {
        const quantite = Number(o.quantity) || 1
        return [{ produitId: o.product_id || null, titre: o.product_title || '', prix: htPaye(o) / quantite, quantite }]
    }
    return lignes.map(l => {
        const prix = Number(l.price) || 0
        const solde = Number(l.sale_price) || 0
        return {
            produitId: l.product_id || l.id || null,
            titre: l.title || l.product_title || l.name || '',
            prix: l.unit_price != null ? Number(l.unit_price) || 0 : solde && solde < prix ? solde : prix,
            quantite: Number(l.quantity) || 1,
        }
    })
}

/**
 * Lignes et montants de la facture d'une commande payée.
 * sous_total (articles + port) − remise + total_tva = total payé.
 */
export function montantsFacture(o: CommandeALire, libelle: string) {
    const lignes = lignesCommande(o)
    const port = Number(o.shipping_fee) || 0
    const articles = lignes.reduce((s, l) => s + l.quantite * l.prix, 0)
    const remise = o.coupon_id ? Math.max(0, roundMoney(articles - htPaye(o), o.currency)) : 0
    return {
        items: [
            ...lignes.map(l => ({ description: l.titre || libelle, quantity: l.quantite, unit_price: l.prix, tva: TVA_RATE })),
            // Livraison : frais à part, hors TVA.
            ...(port > 0 ? [{
                description: `Frais de livraison${o.shipping_zone ? ` (${o.shipping_zone})` : ''}`,
                quantity: 1, unit_price: port, tva: 0,
            }] : []),
        ],
        sous_total: articles + port,
        // Déduite du montant payé : aucune dérive d'arrondi.
        total_tva: Math.max(0, Number(o.amount) - (articles + port - remise)),
        remise,
        total: o.amount,
    }
}
