/* Commandes de la boutique : états d'expédition (orders.shipping_status) et de paiement
   (orders.payment_status, miroir de COMMANDE_PAIEMENT_STATUTS du site). Une seule source
   pour la liste et le suivi. Forme + mot (Statut), jamais la couleur seule. */
import type { EtatStatut } from '../components/g/Badge'
import { dateLongue } from './dates'
import { nomPiece } from './boutique'

export interface Commande {
    id: string
    amount: number | null
    currency: string
    payment_status: string
    transaction_id?: string | null
    cart_items: Array<{ title: string; quantity: number; unit_price?: number; price?: number }> | null
    product_title: string | null
    tracking_code: string | null
    tracking_carrier?: string | null
    tracking_url?: string | null
    shipping_status: string | null
    shipping_address?: string | null
    shipping_city?: string | null
    shipping_postal?: string | null
    shipping_country?: string | null
    shipping_notes?: string | null
    customer_name?: string | null
    customer_phone?: string | null
    shipped_at: string | null
    delivered_at: string | null
    created_at: string
}

export const EXPEDITION: Record<string, { libelle: string; etat: EtatStatut }> = {
    pending: { libelle: 'En attente', etat: 'attente' },
    preparing: { libelle: 'En préparation', etat: 'attente' },
    shipped: { libelle: 'Expédiée', etat: 'attente' },
    in_transit: { libelle: 'En transit', etat: 'attente' },
    delivered: { libelle: 'Livrée', etat: 'fait' },
    failed: { libelle: 'Échec de livraison', etat: 'erreur' },
    returned: { libelle: 'Retournée', etat: 'erreur' },
}
export const PAIEMENT_CLOS: Record<string, string> = { failed: 'Paiement échoué', abandoned: 'Abandonnée', refunded: 'Remboursée' }
const EN_COURS = ['pending', 'preparing', 'shipped', 'in_transit']

export const estEnCours = (c: Commande) => !PAIEMENT_CLOS[c.payment_status] && EN_COURS.includes(c.shipping_status || 'pending')
export const estLivree = (c: Commande) => c.shipping_status === 'delivered'

export function dateJour(iso: string | null | undefined, annee = false): string {
    if (!iso) return ''
    const d = new Date(iso)
    return Number.isNaN(d.getTime()) ? '' : dateLongue(d, { day: 'numeric', month: 'long', ...(annee ? { year: 'numeric' } : {}) })
}

/** Nom affiché d'une commande : la pièce, ou « Pièce + n autres ». */
export function titreCommande(c: Commande, t: (s: string) => string): string {
    const items = c.cart_items ?? []
    const premier = items[0]?.title || c.product_title || t('Commande boutique')
    const nom = nomPiece({ title: premier })
    return items.length > 1 ? `${nom} ${t('et')} ${items.length - 1} ${items.length > 2 ? t('autres') : t('autre')}` : nom
}

/** Statut lisible (forme + mot). */
export function statutCommande(c: Commande, t: (s: string) => string): { etat: EtatStatut; libelle: string } {
    if (PAIEMENT_CLOS[c.payment_status]) return { etat: 'erreur', libelle: t(PAIEMENT_CLOS[c.payment_status]) }
    if (c.payment_status === 'pending') return { etat: 'attente', libelle: t('Paiement en attente') }
    const e = EXPEDITION[c.shipping_status || 'pending'] ?? EXPEDITION.pending
    if (c.shipping_status === 'delivered' && c.delivered_at) return { etat: 'fait', libelle: `${t('Livrée le')} ${dateJour(c.delivered_at)}` }
    return { etat: e.etat, libelle: t(e.libelle) }
}
