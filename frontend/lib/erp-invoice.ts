// ══════════════════════════════════════════════════════════════
//  FACTURE ERP AUTO : chemin webhook
//  Même logique que /api/checkout/verify (chemin navigateur) :
//  après un paiement confirmé par WEBHOOK (client ayant fermé la
//  page), on crée la facture documents_financiers → la compta ne
//  rate plus aucun paiement. Garde d'idempotence par référence de
//  commande : si verify ou un autre webhook l'a déjà créée, skip.
// ══════════════════════════════════════════════════════════════

import { createClient } from '@supabase/supabase-js'
import { nextDocumentNumber } from './document-numbering'
import { classifyProposalPayment } from './proposal-classify'
import { montantsFacture } from '@/lib/lignes-commande'
import { detaillerMoyenPaiement } from '@/lib/moyen-paiement-detail'
import { ZONE_COMMANDE_SEJOUR } from '@/lib/sejours-paiement'
import { idCompteParEmail } from '@/lib/auth-lookup'
import { serviceDeLaCommande } from '@/lib/commande-apres-paiement'

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || ''
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY || ''

export async function createErpInvoiceForOrder(opts: {
    orderId: string
    method: string
    transactionId: string
}): Promise<void> {
    const { orderId, method, transactionId } = opts
    const supabase = createClient(supabaseUrl, serviceKey)
    try {
        const orderRef = orderId.slice(0, 8).toUpperCase()
        const { data: existingInvoice } = await supabase
            .from('documents_financiers')
            .select('id')
            .ilike('notes', `%${orderRef}%`)
            .maybeSingle()
        if (existingInvoice) return

        const { data: fullOrder } = await supabase
            .from('orders').select('*').eq('id', orderId).single()
        if (!fullOrder) return

        // Commande issue d'une proposition / lien de paiement : classification
        // UNIQUE et idempotente (jamais de facture « Boutique » ici → anti-doublon).
        if (fullOrder.shipping_zone === 'proposal') {
            await classifyProposalPayment(supabase, String(fullOrder.shipping_address || ''), fullOrder)
            return
        }

        const { data: eventReg } = await supabase
            .from('event_registrations')
            .select('id')
            .eq('order_id', orderId)
            .maybeSingle()
        // Fa, Permis, frais Logement : libellé du service, pas « Boutique en ligne ».
        const sourceLabel = fullOrder.shipping_zone === ZONE_COMMANDE_SEJOUR
            ? 'Séjour'
            : eventReg ? 'Événement' : (serviceDeLaCommande(fullOrder.cart_items) ?? 'Boutique en ligne')

        // Meme regle que le chemin navigateur : le compte vient de l'adresse,
        // celle de son authentification (client_profiles.email est réécrivable).
        const compteDuPayeur = fullOrder.customer_email
            ? await idCompteParEmail(supabase, String(fullOrder.customer_email))
            : null

        const invoiceNumero = await nextDocumentNumber(supabase, 'facture')

        const orderCurrency = (fullOrder.currency || 'XOF').toUpperCase()
        let invoiceExchangeRate = 1
        if (orderCurrency !== 'XOF') {
            const { data: curData } = await supabase
                .from('currencies').select('exchange_rate_to_base').eq('code', orderCurrency).single()
            if (curData) invoiceExchangeRate = Number(curData.exchange_rate_to_base)
        }

        await supabase.from('documents_financiers').insert({
            type: 'facture',
            numero: invoiceNumero,
            client_nom: fullOrder.customer_name || 'Client',
            client_prenom: '',
            client_email: fullOrder.customer_email || '',
            client_phone: fullOrder.customer_phone || '',
            client_adresse: fullOrder.shipping_address || '',
            currency: orderCurrency,
            exchange_rate_applied: invoiceExchangeRate,
            ...montantsFacture(fullOrder, sourceLabel),
            status: 'paye',
            paid_at: new Date().toISOString(),
            // Même clé que le chemin navigateur : une transaction, une facture.
            client_id: compteDuPayeur,
            payment_transaction_id: transactionId || null,
            payment_provider: method || null,
            // Moyen EXACT (carte / Mobile Money…) lu chez le prestataire
            payment_method: (await detaillerMoyenPaiement(method, transactionId)) || method || null,
            notes: `Facture auto-générée : ${sourceLabel} (webhook)\nCommande: ${orderRef}\nMéthode: ${method}\nTransaction: ${transactionId}`,
            conditions: 'Document généré automatiquement après paiement vérifié.',
            validite: 'Acquittée',
        })
        console.log(`[ERP webhook] Facture auto-générée: ${invoiceNumero} pour commande ${orderRef}`)
    } catch (err) {
        // Non-bloquant : le webhook ne doit jamais échouer pour la facturation
        console.error('[ERP webhook] Erreur auto-génération facture:', err)
    }
}
