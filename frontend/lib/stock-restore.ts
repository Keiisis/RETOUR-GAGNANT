// ══════════════════════════════════════════════════════════════
//  STOCK D'UNE COMMANDE : sortie à la vente, retour au remboursement
//  Un seul mouvement pour les deux sens et pour les deux origines (site,
//  application) : le stock du produit (`products`), et l'inventaire
//  (`inventory_items`) avec mouvement tracé si l'article y est suivi.
//
//  Sortie : appelée une seule fois par commande, par apresPaiementCommande.
//  Retour : idempotent, une même commande n'est pas restituée deux fois.
// ══════════════════════════════════════════════════════════════

import type { SupabaseClient } from '@supabase/supabase-js'

import { lignesCommande, type CommandeALire } from '@/lib/lignes-commande'

/**
 * Ajoute `delta` au compteur et rend sa nouvelle valeur (null : ligne absente).
 * L'écriture ne passe que si la valeur lue est encore en base : deux ventes à la
 * même seconde retirent bien deux articles, la seconde relit et recommence.
 */
async function ajouter(db: SupabaseClient, table: string, colonne: string, id: string, delta: number): Promise<number | null> {
    for (let essai = 0; essai < 5; essai++) {
        const { data, error } = await db.from(table).select('*').eq('id', id).maybeSingle()
        if (error) throw new Error(`stock illisible (${table} ${id}) : ${error.message}`)
        if (!data) return null
        const lu = (data as Record<string, unknown>)[colonne]
        const apres = Math.max(0, (Number(lu) || 0) + delta)
        const maj = db.from(table).update({ [colonne]: apres }).eq('id', id)
        const { data: ecrit, error: e } = await (lu == null ? maj.is(colonne, null) : maj.eq(colonne, lu)).select('id')
        if (e) throw new Error(`stock non mis à jour (${table} ${id}) : ${e.message}`)
        if (ecrit?.length) return apres
    }
    throw new Error(`stock non mis à jour (${table} ${id}) : trop de ventes simultanées`)
}

/** Rend vrai si l'article est suivi à l'inventaire (mouvement tracé). */
async function bouger(db: SupabaseClient, orderId: string, produitId: string, delta: number, notes: string): Promise<boolean> {
    await ajouter(db, 'products', 'stock', produitId, delta)

    const { data: inv } = await db.from('inventory_items')
        .select('id, track_inventory').eq('id', produitId).maybeSingle()
    if (!inv?.track_inventory) return false
    const apres = await ajouter(db, 'inventory_items', 'current_stock', inv.id, delta)
    await db.from('inventory_movements').insert({
        item_id: inv.id,
        movement_type: delta < 0 ? 'out_sale' : 'in_return',
        reference_type: 'orders',
        quantity_changed: delta,
        stock_after: apres,
        reference_id: orderId,
        notes,
    })
    return true
}

/** Vente : chaque article de la commande baisse de SA quantité. Services, événements et séjours : aucun article, rien ne bouge. */
export async function retirerStock(db: SupabaseClient, order: CommandeALire & { id: string; payment_method?: string | null }) {
    for (const l of lignesCommande(order)) {
        if (l.produitId) {
            await bouger(db, order.id, l.produitId, -l.quantite,
                `Vente E-Commerce (Ref: ${order.id.slice(0, 8).toUpperCase()}, Pmt: ${order.payment_method || 'inconnu'})`)
        }
    }
}

export async function restoreStockForOrder(
    supabase: SupabaseClient,
    orderId: string,
    raison: 'annulation' | 'remboursement' = 'annulation',
): Promise<{ restored: number }> {
    let restored = 0
    try {
        const { data: order } = await supabase
            .from('orders')
            .select('id, product_id, quantity, cart_items, payment_status')
            .eq('id', orderId)
            .maybeSingle()
        if (!order) return { restored: 0 }

        // Idempotence : un retour déjà tracé pour cette commande ?
        const { data: deja } = await supabase
            .from('inventory_movements')
            .select('id')
            .eq('reference_id', orderId)
            .eq('movement_type', 'in_return')
            .limit(1)
        if (deja && deja.length > 0) return { restored: 0 }

        for (const l of lignesCommande(order)) {
            if (l.produitId && await bouger(supabase, orderId, l.produitId, l.quantite,
                `Retour en stock : ${raison} (Réf. ${orderId.slice(0, 8).toUpperCase()})`)) restored += l.quantite
        }
    } catch (e) {
        console.error('[restoreStockForOrder]', e instanceof Error ? e.message : e)
    }
    return { restored }
}
