import { NextResponse } from 'next/server'
import { createErpInvoiceForOrder } from '@/lib/erp-invoice'
import { createClient } from '@supabase/supabase-js'
import { confirmerPaiementSejour } from '@/lib/sejours-paiement'
import { usageHorsCommande } from '@/lib/mobile-paiement'
import { toXOFStrict } from '@/lib/server-rates'
import { logWebhookFailure } from '@/lib/payment-integrity'
import { apresPaiementCommande, statutsSoldables } from '@/lib/commande-apres-paiement'

// Client SERVEUR (service role) : un webhook ne doit pas dépendre des règles
// d'accès de la clé publique du navigateur.
const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!)

/**
 * Relit la transaction chez FedaPay avec la clé secrète. Le corps du webhook
 * n'est pas signé : seul cet état fait foi, quel que soit le statut annoncé
 * (avant le 30/11/2026, un faux « declined » faisait échouer une commande).
 * null = clé absente ; status absent = FedaPay injoignable.
 */
async function verifierTransactionFedapay(transactionId: string): Promise<{ status?: string; amount?: number } | null> {
    const { data } = await supabase.from('settings').select('key, value').in('key', ['fedapay_secret_key', 'fedapay_sandbox'])
    const r: Record<string, string> = Object.fromEntries((data || []).map(s => [s.key, s.value]))
    if (!r.fedapay_secret_key) return null
    const apiBase = r.fedapay_sandbox === 'true' ? 'https://sandbox-api.fedapay.com' : 'https://api.fedapay.com'
    const res = await fetch(`${apiBase}/v1/transactions/${encodeURIComponent(transactionId)}`, {
        headers: { 'Authorization': `Bearer ${r.fedapay_secret_key}`, 'Content-Type': 'application/json' },
    })
    if (!res.ok) return {}
    const d = await res.json()
    const tx = d?.['v1/transaction'] || d?.v1?.transaction || d?.transaction || d
    return { status: tx?.status || d?.status, amount: tx?.amount }
}

// FedaPay sends webhook notifications via POST
export async function POST(request: Request) {
    try {
        // Lire order_id depuis query params (passé via callback_url) ou depuis le body
        const { searchParams } = new URL(request.url)
        const orderIdFromUrl = searchParams.get('order_id')

        const body = await request.json()

        // FedaPay webhook structure
        const entity = body?.entity || 'transaction'
        const eventData = body?.object || body

        // Only handle transaction events
        if (entity !== 'transaction') {
            return NextResponse.json({ ok: true, message: 'Event ignored' })
        }

        const transactionId = String(eventData?.id || '')
        const meta = eventData?.meta || eventData?.custom_metadata || {}
        // Priorité : query param > custom_metadata > meta
        const orderId = orderIdFromUrl || meta?.order_id || meta?.orderId

        if (!transactionId || !orderId) {
            console.warn('FedaPay webhook: transactionId ou orderId manquant', { transactionId, orderId, orderIdFromUrl })
            return NextResponse.json({ error: 'Missing transaction ID or order_id' }, { status: 400 })
        }

        // Fetch order
        const { data: order, error: fetchErr } = await supabase
            .from('orders')
            .select('*')
            .eq('id', orderId)
            .single()

        if (fetchErr || !order) {
            return NextResponse.json({ error: 'Order not found' }, { status: 404 })
        }

        // Vérifier que la commande est bien une commande FedaPay (non falsifiable : défini côté serveur)
        // Empêche d'utiliser cet endpoint pour manipuler des commandes d'autres gateways
        if (order.payment_method !== 'fedapay') {
            console.warn(`[FedaPay Webhook] Tentative sur commande ${orderId} (méthode: ${order.payment_method})`)
            return NextResponse.json({ error: 'Méthode de paiement incorrecte' }, { status: 400 })
        }

        // Idempotency check
        if (order.payment_status === 'completed') {
            return NextResponse.json({ ok: true, message: 'Already processed' })
        }

        const tx = await verifierTransactionFedapay(transactionId)
        if (!tx) {
            // Pas de clé secrète → impossible de vérifier → refus par sécurité
            console.error('[FedaPay Webhook] Clé secrète manquante : vérification impossible')
            return NextResponse.json({ error: 'Configuration FedaPay manquante' }, { status: 503 })
        }
        if (!tx.status) {
            // FedaPay injoignable : rien n'est modifié, FedaPay relivrera le webhook.
            return NextResponse.json({ error: 'Vérification FedaPay indisponible' }, { status: 502 })
        }
        const status = tx.status // 'approved', 'transferred', 'declined', 'canceled', 'refunded', 'pending'

        if (status === 'approved' || status === 'transferred') {
            // Fail-closed : sans montant relu chez FedaPay, rien n'est validé
            // (commande laissée en attente ; verify ou une relivraison trancheront).
            if (tx.amount === undefined || tx.amount === null || !Number.isFinite(Number(tx.amount))) {
                console.error('[FedaPay Webhook] Montant absent de la réponse FedaPay : commande non validée', { orderId, transactionId })
                return NextResponse.json({ error: 'Montant FedaPay indisponible' }, { status: 502 })
            }
            // Vérification du montant : FedaPay retourne le montant en XOF directement (zero-decimal).
            // Le dû est CONVERTI en XOF (même règle que /api/checkout/verify) : une commande
            // en EUR comparée brute se soldait avec le même nombre en XOF. Taux absent : 503,
            // FedaPay relivrera, la commande n'est pas touchée.
            const attenduXof = await toXOFStrict(Number(order.amount) || 0, order.currency || 'XOF')
            if (attenduXof === null) {
                console.error(`[FedaPay Webhook] Taux ${order.currency} indisponible : commande ${orderId} laissée en attente`)
                return NextResponse.json({ error: 'Taux de change indisponible' }, { status: 503 })
            }
            if (Number(tx.amount) < Math.floor(attenduXof * 0.98)) {
                console.error('[FedaPay Webhook] Montant incorrect:', { verifiedAmountXof: tx.amount, expectedXof: attenduXof })
                await supabase
                    .from('orders')
                    .update({ payment_status: 'failed', transaction_id: transactionId })
                    .eq('id', orderId)
                    .eq('payment_status', 'pending')
                return NextResponse.json({ ok: false, message: 'Montant FedaPay incorrect' })
            }

            // Anti-replay : vérifier que ce transactionId n'a pas déjà servi pour une autre commande complétée.
            // Empêche un attaquant de rejouer une transaction FedaPay valide via un faux webhook.
            const { data: existingTx } = await supabase
                .from('orders')
                .select('id')
                .eq('transaction_id', transactionId)
                .eq('payment_status', 'completed')
                .neq('id', orderId)
                .maybeSingle()

            if (existingTx) {
                console.error(`[FedaPay Webhook] Transaction ${transactionId} déjà utilisée : commande ${existingTx.id}`)
                // Garde atomique : ne pas écraser une commande déjà complétée (race condition)
                await supabase
                    .from('orders')
                    .update({ payment_status: 'failed', transaction_id: transactionId })
                    .eq('id', orderId)
                    .eq('payment_status', 'pending')
                return NextResponse.json({ ok: false, message: 'Transaction déjà utilisée pour une autre commande' })
            }

            // Même transaction déjà consommée ailleurs (dossier, facture, billet
            // d'une autre commande, nationalité, récap) : même règle que verify.
            const { ailleurs, erreur: errUsage } = await usageHorsCommande(supabase, transactionId, String(orderId))
            if (errUsage) return NextResponse.json({ error: 'Vérification indisponible' }, { status: 503 })
            if (ailleurs) {
                console.error(`[FedaPay Webhook] Transaction ${transactionId} déjà utilisée (${ailleurs.table} ${ailleurs.id})`)
                return NextResponse.json({ ok: false, message: 'Transaction déjà utilisée pour un autre paiement' })
            }

            // Garde atomique + vérification du résultat pour éviter la double-décrémentation du stock.
            // FedaPay peut re-livrer le même webhook. Deux livraisons simultanées peuvent toutes deux
            // passer le check en mémoire (payment_status !== 'completed') avant que l'une n'écrive.
            // Seule la livraison qui obtient 1 ligne mise à jour doit décrémenter le stock.
            const soldables = await statutsSoldables(supabase, String(orderId), order.payment_status)
            const { data: updatedOrder } = await supabase
                .from('orders')
                .update({
                    payment_status: 'completed',
                    transaction_id: transactionId,
                })
                .eq('id', orderId)
                // Même règle que verify : « failed » réessayé, « abandoned » encore honorable.
                .in('payment_status', soldables)
                .select('id')

            // Aucune ligne mise à jour : déjà traité par une autre livraison → ne pas décrémenter.
            // Sinon (commande abandonnée ou annulée entre-temps) : encaissement sans commande, tracé.
            if (!updatedOrder || updatedOrder.length === 0) {
                const { data: relue } = await supabase
                    .from('orders').select('payment_status, transaction_id').eq('id', orderId).maybeSingle()
                if (!(relue?.payment_status === 'completed' && relue.transaction_id === transactionId)) {
                    await logWebhookFailure(supabase, {
                        provider: 'fedapay', eventType: 'commande_non_payable', reference: transactionId,
                        payload: { order_id: orderId, payment_status: relue?.payment_status ?? null },
                        error: 'Paiement FedaPay confirmé, commande ni en attente ni payée par cette transaction : à régulariser.',
                    })
                    return NextResponse.json({ ok: false, message: 'Commande non payable : équipe prévenue' })
                }
                return NextResponse.json({ ok: true, message: 'Already processed (concurrent delivery)' })
            }

            // Suites d'une commande soldée : stock, coupon et expédition de l'app, dossier Fa / Permis.
            await apresPaiementCommande(supabase, String(orderId))

            // Send notification
            await fetch(`${process.env.NEXT_PUBLIC_SITE_URL || ''}/api/notifications/order`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ order_id: orderId, type: 'payment_success' }),
            }).catch(() => { })

            // Facture ERP → compta (idempotent : skip si verify l'a déjà créée)
            await createErpInvoiceForOrder({ orderId, method: 'fedapay', transactionId: String(transactionId ?? '') })
            // Séjour : réservation « payee » + justificatif (idempotent).
            await confirmerPaiementSejour(supabase, String(orderId))

            return NextResponse.json({ ok: true, message: 'Paiement confirmé' })
        }

        if (status === 'refunded') {
            await supabase
                .from('orders')
                .update({ payment_status: 'refunded', transaction_id: transactionId })
                .eq('id', orderId)
                .eq('payment_status', 'completed')
            return NextResponse.json({ ok: true, message: 'Remboursement enregistré' })
        }

        if (status !== 'declined' && status !== 'canceled') {
            // Transaction encore en attente chez FedaPay : rien à changer.
            return NextResponse.json({ ok: true, message: 'Transaction en attente' })
        }

        // declined / canceled : garde atomique : ne pas écraser une commande déjà complétée
        await supabase
            .from('orders')
            .update({ payment_status: 'failed', transaction_id: transactionId })
            .eq('id', orderId)
            .eq('payment_status', 'pending')

        return NextResponse.json({ ok: true, message: 'Payment failed/canceled' })
    } catch {
        return NextResponse.json({ error: 'Webhook processing error' }, { status: 500 })
    }
}
