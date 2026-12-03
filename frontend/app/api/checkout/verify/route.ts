import { NextResponse } from 'next/server'
import Stripe from 'stripe'
import { lireCommandeRevolut, depuisUnitesMineures, ETATS_PAYES } from '@/lib/revolut'
import { convertWithMargin } from '@/lib/currency-convert'
import { verifierPaystack, depuisSousUnitesPaystack, orderIdDepuisMetadata } from '@/lib/paystack'
import { verifierFlutterwaveParRef, verifierFlutterwaveParId, ETAT_PAYE_FLW } from '@/lib/flutterwave'
import { createClient } from '@supabase/supabase-js'
import { rateLimit, getClientIp, rateLimitHeaders, VERIFY_LIMIT } from '@/lib/rate-limit'
import { sendInvoiceEmail } from '@/lib/send-invoice-email'
import { markClientConverted } from '@/lib/classement/track'
import { nextDocumentNumber } from '@/lib/document-numbering'
import { classifyProposalPayment } from '@/lib/proposal-classify'
import { toXOFStrict } from '@/lib/server-rates'
import { chargerTauxServeur, paiementStripeSuffisant } from '@/lib/stripe-montant'
import { TVA_RATE } from '@/lib/tax'
import { createTicketForRegistration } from '@/lib/event-tickets'
import { envoyerBilletParEmail } from '@/lib/event-ticket-email'
import { usagesTransaction } from '@/lib/mobile-paiement'
import { detaillerMoyenPaiement } from '@/lib/moyen-paiement-detail'
import { confirmerPaiementSejour, ZONE_COMMANDE_SEJOUR } from '@/lib/sejours-paiement'

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!
const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY!

export async function POST(request: Request) {
    try {
        // ═══ RATE LIMITING ════════════════════════════════════════════
        // Limite souple : le frontend peut légitimement appeler verify
        // plusieurs fois (polling en attente du webhook Zeyow, retry après
        // échec réseau). Limite à 20/min pour bloquer le flood automatisé.
        const clientIp = getClientIp(request)
        const rl = rateLimit(`verify:${clientIp}`, VERIFY_LIMIT)
        if (!rl.allowed) {
            return NextResponse.json(
                { success: false, error: 'Trop de tentatives. Veuillez patienter avant de réessayer.' },
                { status: 429, headers: rateLimitHeaders(rl) }
            )
        }

        if (!supabaseUrl || !supabaseServiceKey) {
            return NextResponse.json(
                { success: false, error: 'Configuration serveur manquante (SUPABASE_SERVICE_ROLE_KEY)' },
                { status: 503 }
            )
        }

        const supabase = createClient(supabaseUrl, supabaseServiceKey)

        const body = await request.json()
        const { order_id, transaction_id } = body
        // NOTE: `payment_method` du client est IGNORÉ : on utilise toujours celui en DB

        if (!order_id || !transaction_id) {
            return NextResponse.json(
                { success: false, error: 'Missing order_id or transaction_id' },
                { status: 400 }
            )
        }

        // ─── Récupérer la commande ───────────────────────────────────────────
        const { data: existingOrder, error: fetchError } = await supabase
            .from('orders')
            .select('payment_status, transaction_id, amount, payment_method, product_id, quantity, currency, cart_items, customer_email, shipping_zone')
            .eq('id', order_id)
            .single()

        if (fetchError || !existingOrder) {
            console.error('Order fetch error:', fetchError?.message, '| order_id:', order_id)
            return NextResponse.json({ success: false, error: 'Order not found' }, { status: 404 })
        }

        // ─── Idempotence ─────────────────────────────────────────────────────
        if (
            existingOrder.payment_status === 'completed' &&
            existingOrder.transaction_id === transaction_id
        ) {
            // Séjour : le webhook a pu marquer la commande avant ce retour
            // navigateur. Idempotent (sans effet si la réservation est déjà payée).
            await confirmerPaiementSejour(supabase, order_id)
            return NextResponse.json({ success: true, message: 'Already verified' })
        }

        // La méthode de paiement vient UNIQUEMENT de la DB : jamais du client
        const method = existingOrder.payment_method

        // ═══ MONTANT ATTENDU EN XOF ═══════════════════════════════════
        // Kkiapay / FedaPay / Zeyow encaissent en XOF. Comparer leur montant
        // au `order.amount` brut était FAUX dès que la commande n'est pas en
        // XOF : pour une commande de 337 EUR, on comparait 221 057 XOF à 337
        // → un paiement de 400 XOF passait le contrôle. On convertit donc
        // l'attendu en XOF avec les taux réels avant toute comparaison.
        const orderCurrency = (existingOrder.currency || 'XOF').toUpperCase()
        const expectedXOF = await toXOFStrict(Number(existingOrder.amount) || 0, orderCurrency)
        if (expectedXOF === null) {
            console.error(`[Verify] Taux ${orderCurrency} indisponible : vérification du montant impossible`)
            return NextResponse.json(
                { success: false, error: `Taux de change ${orderCurrency} indisponible : vérification impossible. Contactez le support.` },
                { status: 503 },
            )
        }
        // Tolérance 2% (arrondis de conversion et frais de la passerelle)
        const minXOF = Math.floor(expectedXOF * 0.98)

        // ─── Vérifier que transaction_id n'a pas déjà été utilisé pour une AUTRE commande ──
        // Empêche la réutilisation d'une transaction valide pour payer plusieurs commandes
        const { data: existingTx } = await supabase
            .from('orders')
            .select('id')
            .eq('transaction_id', transaction_id)
            .eq('payment_status', 'completed')
            .neq('id', order_id)
            .maybeSingle()

        if (existingTx) {
            console.error(
                `[Verify] Transaction ID réutilisée: ${transaction_id} déjà utilisée sur la commande ${existingTx.id}`
            )
            return NextResponse.json(
                { success: false, error: 'Transaction déjà utilisée pour une autre commande' },
                { status: 400 }
            )
        }

        /* Même transaction déjà consommée par un AUTRE parcours (billet
           d'événement, dossier nationalité, récap MyAfroOrigins) : le contrôle
           ci-dessus ne regardait que les commandes. Les dossiers ne comptent
           pas : Fa et Permis ouvrent leur dossier APRÈS cette vérification,
           avec la même référence. */
        {
            const { usages, erreur } = await usagesTransaction(supabase, String(transaction_id))
            if (erreur) {
                return NextResponse.json({ success: false, error: 'Vérification indisponible' }, { status: 503 })
            }
            // L'inscription web portée par CETTE commande (order_id) n'est pas « ailleurs ».
            const { data: regsDeLaCommande } = await supabase
                .from('event_registrations').select('id').eq('order_id', order_id)
            const siennes = new Set((regsDeLaCommande || []).map(r => String(r.id)))
            const ailleurs = usages.find(u =>
                (u.table === 'event_registrations' && !siennes.has(u.id))
                || u.table === 'nationality_applications' || u.table === 'myafro_recap_requests')
            if (ailleurs) {
                console.error(`[Verify] Transaction ${transaction_id} déjà utilisée (${ailleurs.table} ${ailleurs.id})`)
                return NextResponse.json(
                    { success: false, error: 'Transaction déjà utilisée pour un autre paiement' },
                    { status: 400 },
                )
            }
        }

        // ─── Charger les settings paiement ──────────────────────────────────
        const { data: settingsData } = await supabase
            .from('settings')
            .select('key, value')
            .in('key', [
                'kkiapay_sandbox', 'kkiapay_private_key', 'kkiapay_sandbox_private_key',
                'fedapay_secret_key', 'fedapay_sandbox',
                'stripe_secret_key',
                'paypal_client_id', 'paypal_client_secret', 'paypal_sandbox',
                'revolut_secret_key', 'revolut_sandbox', 'revolut_currency',
                'paystack_secret_key', 'paystack_currency',
                'flutterwave_secret_key', 'flutterwave_currency',
            ])

        const sm: Record<string, string> = {}
        for (const s of settingsData || []) sm[s.key] = s.value

        let isVerified = false

        // ─── KKIAPAY ─────────────────────────────────────────────────────────
        if (method === 'kkiapay') {
            try {
                const isSandbox = sm.kkiapay_sandbox === 'true'
                const privateKey = isSandbox
                    ? (sm.kkiapay_sandbox_private_key || sm.kkiapay_private_key || '')
                    : (sm.kkiapay_private_key || '')

                // Fail-closed : sans clé privée, impossible de vérifier auprès de Kkiapay
                if (!privateKey) {
                    return NextResponse.json(
                        { success: false, error: 'Kkiapay non configuré (clé privée manquante dans les settings admin)' },
                        { status: 503 }
                    )
                }

                const kkiapayBase = isSandbox
                    ? 'https://api-sandbox.kkiapay.me'
                    : 'https://api.kkiapay.me'

                // Charger aussi public_key et secret_key (le SDK officiel envoie les 3 headers)
                const { data: kkSettings } = await supabase
                    .from('settings')
                    .select('key, value')
                    .in('key', ['kkiapay_public_key', 'kkiapay_secret_key', 'kkiapay_sandbox_public_key'])

                const kkSm: Record<string, string> = {}
                for (const s of kkSettings || []) kkSm[s.key] = s.value
                const kkPublicKey = isSandbox
                    ? (kkSm.kkiapay_sandbox_public_key || kkSm.kkiapay_public_key)
                    : kkSm.kkiapay_public_key

                const verifyRes = await fetch(`${kkiapayBase}/api/v1/transactions/status`, {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json',
                        'x-api-key': kkPublicKey || '',
                        'x-private-key': privateKey,
                        'x-secret-key': kkSm.kkiapay_secret_key || '',
                    },
                    body: JSON.stringify({ transactionId: transaction_id }),
                })
                const verifyData = await verifyRes.json()
                console.log('Kkiapay verify response (HTTP', verifyRes.status, '):', JSON.stringify(verifyData).slice(0, 300))

                if (verifyData.status !== 'SUCCESS') {
                    console.warn('Kkiapay status non-SUCCESS:', verifyData.status)
                    return NextResponse.json(
                        { success: false, error: `Kkiapay: ${verifyData.message || verifyData.status || 'vérification échouée'}` },
                        { status: 400 }
                    )
                }

                // Vérification du montant Kkiapay
                if (verifyData.amount !== undefined && Number(verifyData.amount) < minXOF) {
                    console.error('[Verify/Kkiapay] Montant insuffisant:', {
                        paid: verifyData.amount,
                        expectedXOF, currency: orderCurrency,
                    })
                    return NextResponse.json(
                        { success: false, error: 'Montant Kkiapay insuffisant' },
                        { status: 400 }
                    )
                }

                isVerified = true
            } catch (e) {
                console.error('Kkiapay verification error', e)
                return NextResponse.json(
                    { success: false, error: 'Erreur de connexion à Kkiapay' },
                    { status: 502 }
                )
            }
        }

        // ─── FEDAPAY ─────────────────────────────────────────────────────────
        else if (method === 'fedapay') {
            try {
                const secretKey = sm.fedapay_secret_key
                const isSandbox = sm.fedapay_sandbox === 'true'
                const apiBase = isSandbox
                    ? 'https://sandbox-api.fedapay.com'
                    : 'https://api.fedapay.com'

                // Toujours passer par l'API FedaPay : ne JAMAIS utiliser le transaction_id
                // stocké en DB comme raccourci d'acceptation.
                // RAISON : le webhook stocke transaction_id même pour les paiements ÉCHOUÉS
                // (payment_status = 'failed'). Si on accepte le raccourci, un attaquant qui
                // paie 100 XOF pour une commande de 50 000 XOF (webhook marque 'failed' + stocke tx_id)
                // peut appeler verify avec ce tx_id et obtenir { success: true } sans payer réellement.
                if (secretKey) {
                    try {
                        const verifyRes = await fetch(`${apiBase}/v1/transactions/${transaction_id}`, {
                            headers: {
                                Authorization: `Bearer ${secretKey}`,
                                'Content-Type': 'application/json',
                            },
                        })
                        if (verifyRes.ok) {
                            const verifyData = await verifyRes.json()
                            const txObject = verifyData?.['v1/transaction'] || verifyData?.v1?.transaction || verifyData?.transaction || verifyData
                            const verifiedStatus =
                                txObject?.status
                                || verifyData?.status
                            console.log('FedaPay API verify : statut:', verifiedStatus, '| id:', transaction_id)
                            if (verifiedStatus === 'approved' || verifiedStatus === 'transferred') {
                                // ─── Vérification du montant FedaPay ─────────────────────────
                                // FedaPay stocke les montants en XOF directement (pas de centimes).
                                // Le franc CFA (XOF) n'a pas de sous-unité : 10 000 XOF = 10 000.
                                // CRITIQUE : ne jamais sauter cette vérification : un attaquant
                                // pourrait payer 100 XOF et valider une commande à 50 000 XOF.
                                const txAmount = txObject?.amount
                                if (txAmount !== undefined && txAmount !== null) {
                                    const verifiedAmountXof = txAmount  // XOF direct, pas de /100
                                    if (verifiedAmountXof < minXOF) {
                                        console.error('[Verify/FedaPay] Montant insuffisant:', {
                                            paid: verifiedAmountXof,
                                            expectedXOF, currency: orderCurrency,
                                        })
                                        return NextResponse.json(
                                            { success: false, error: 'Montant FedaPay insuffisant' },
                                            { status: 400 }
                                        )
                                    }
                                }
                                isVerified = true
                            } else {
                                return NextResponse.json(
                                    { success: false, error: `FedaPay statut: ${verifiedStatus || 'inconnu'}` },
                                    { status: 400 }
                                )
                            }
                        } else {
                            const errBody = await verifyRes.text()
                            console.warn(`FedaPay API ${verifyRes.status}: ${errBody.slice(0, 100)}`)
                            return NextResponse.json(
                                { success: false, error: 'FedaPay: impossible de vérifier : réessayez ou contactez le support' },
                                { status: 400 }
                            )
                        }
                    } catch (e) {
                        console.error('FedaPay API fallback error', e)
                        return NextResponse.json(
                            { success: false, error: 'Erreur de connexion à FedaPay' },
                            { status: 502 }
                        )
                    }
                } else {
                    // Fail-closed : sans clé secrète, impossible de vérifier auprès de FedaPay
                    console.error('[Verify/FedaPay] Clé secrète manquante : vérification impossible')
                    return NextResponse.json(
                        { success: false, error: 'Configuration FedaPay incomplète (clé secrète manquante dans les settings admin)' },
                        { status: 503 }
                    )
                }
            } catch (e) {
                console.error('Fedapay verification error', e)
                return NextResponse.json(
                    { success: false, error: 'Erreur vérification FedaPay' },
                    { status: 500 }
                )
            }
        }

        // ─── STRIPE ──────────────────────────────────────────────────────────
        else if (method === 'stripe') {
            try {
                const secretKey = sm.stripe_secret_key
                if (!secretKey) {
                    return NextResponse.json({ success: false, error: 'Stripe non configuré' }, { status: 503 })
                }

                const stripe = new Stripe(secretKey)
                const pi = await stripe.paymentIntents.retrieve(transaction_id)

                if (pi.status !== 'succeeded') {
                    return NextResponse.json(
                        { success: false, error: `Stripe PaymentIntent non abouti: ${pi.status}` },
                        { status: 400 }
                    )
                }

                // Vérification du montant Stripe (audit F3) : même règle que la création et le
                // webhook. L'ancienne comparaison mettait des centimes d'euro face à des FCFA
                // et rejetait tout paiement EUR/USD légitime.
                await chargerTauxServeur(supabase)
                const recu = pi.amount_received || pi.amount
                if (!paiementStripeSuffisant(recu, pi.currency, Number(existingOrder.amount), existingOrder.currency)) {
                    console.error('[Verify/Stripe] Montant insuffisant:', {
                        paid: recu,
                        devise: pi.currency,
                        commande: existingOrder.amount,
                        devise_commande: existingOrder.currency,
                    })
                    return NextResponse.json(
                        { success: false, error: 'Montant Stripe insuffisant' },
                        { status: 400 }
                    )
                }

                // Vérifier que ce PaymentIntent appartient bien à cette commande.
                // metadata.order_id est OBLIGATOIRE : toujours défini par checkout/stripe/route.ts.
                // Un PaymentIntent sans metadata.order_id = créé hors de notre système → rejet.
                if (!pi.metadata?.order_id || pi.metadata.order_id !== order_id) {
                    console.error('[Verify/Stripe] order_id metadata manquant ou incorrect:', {
                        pi_order_id: pi.metadata?.order_id,
                        requested_order_id: order_id,
                    })
                    return NextResponse.json(
                        { success: false, error: 'Transaction Stripe non associée à cette commande' },
                        { status: 400 }
                    )
                }

                isVerified = true
            } catch (e) {
                console.error('Stripe verification error', e)
                return NextResponse.json(
                    { success: false, error: 'Erreur de connexion à Stripe' },
                    { status: 502 }
                )
            }
        }

        // ─── PAYPAL ──────────────────────────────────────────────────────────
        else if (method === 'paypal') {
            if (
                existingOrder.payment_status === 'completed' &&
                existingOrder.transaction_id === transaction_id
            ) {
                isVerified = true
            } else {
                try {
                    if (sm.paypal_client_id && sm.paypal_client_secret) {
                        const base = sm.paypal_sandbox === 'true'
                            ? 'https://api-m.sandbox.paypal.com'
                            : 'https://api-m.paypal.com'

                        const tokenRes = await fetch(`${base}/v1/oauth2/token`, {
                            method: 'POST',
                            headers: {
                                'Content-Type': 'application/x-www-form-urlencoded',
                                Authorization: `Basic ${Buffer.from(`${sm.paypal_client_id}:${sm.paypal_client_secret}`).toString('base64')}`,
                            },
                            body: 'grant_type=client_credentials',
                        })
                        const tokenData = await tokenRes.json()

                        if (tokenData.access_token) {
                            const captureRes = await fetch(
                                `${base}/v2/payments/captures/${transaction_id}`,
                                {
                                    headers: { Authorization: `Bearer ${tokenData.access_token}` },
                                }
                            )
                            const captureData = await captureRes.json()

                            if (captureData.status !== 'COMPLETED') {
                                return NextResponse.json(
                                    { success: false, error: `PayPal capture non complétée: ${captureData.status}` },
                                    { status: 400 }
                                )
                            }

                            // Vérifier via custom_id que la capture appartient bien à cette commande.
                            // custom_id est OBLIGATOIRE : toujours défini par paypal/create/route.ts.
                            // Un custom_id absent ou non concordant = capture externe → rejet immédiat.
                            const captureCustomId =
                                captureData.custom_id ||
                                captureData.invoice_id
                            if (!captureCustomId || captureCustomId !== order_id) {
                                console.error('[Verify/PayPal] custom_id manquant ou incorrect:', {
                                    capture_order: captureCustomId,
                                    requested: order_id,
                                })
                                return NextResponse.json(
                                    { success: false, error: 'Capture PayPal non associée à cette commande' },
                                    { status: 400 }
                                )
                            }

                            // Vérification du montant PayPal, toutes devises (audit F3) : PayPal
                            // n'encaisse jamais en XOF, l'ancien contrôle « XOF seulement » ne
                            // s'appliquait donc à aucun paiement. Devise sans taux = refus.
                            const capturedCurrency = (captureData.amount?.currency_code || '').toUpperCase()
                            const capturedAmountValue = parseFloat(captureData.amount?.value || '0')
                            const capturedXOF = await toXOFStrict(capturedAmountValue, capturedCurrency)
                            if (capturedXOF === null || capturedXOF < minXOF) {
                                console.error('[Verify/PayPal] Montant insuffisant:', {
                                    paid: capturedAmountValue, capturedXOF,
                                    expectedXOF, currency: capturedCurrency,
                                })
                                return NextResponse.json(
                                    { success: false, error: 'Montant PayPal insuffisant' },
                                    { status: 400 }
                                )
                            }

                            isVerified = true
                        }
                    }
                } catch (e) {
                    console.error('PayPal verification error', e)
                    return NextResponse.json(
                        { success: false, error: 'Erreur de connexion à PayPal' },
                        { status: 502 }
                    )
                }
            }
        }

        // ─── ZEYOW ───────────────────────────────────────────────────────────
        // Zeyow utilise un flow de redirection. La confirmation se fait via
        // /api/checkout/zeyow/confirm (appelé par le browser après redirect).
        else if (method === 'zeyow') {
            if (existingOrder.payment_status === 'completed') {
                isVerified = true
            } else {
                return NextResponse.json(
                    { success: false, error: 'Zeyow: paiement non encore confirmé. Utilisez la page de retour Zeyow.' },
                    { status: 400 }
                )
            }
        }

        // ─── REVOLUT PAY ─────────────────────────────────────────────────────
        //  La commande Revolut est la SEULE source de vérité sur son état : on la
        //  relit chez eux, on ne croit pas le navigateur.
        else if (method === 'revolut') {
            try {
                if (!sm.revolut_secret_key) {
                    return NextResponse.json({ success: false, error: 'Revolut non configuré' }, { status: 503 })
                }

                const cfg = {
                    secretKey: sm.revolut_secret_key,
                    sandbox: sm.revolut_sandbox === 'true',
                    devise: (sm.revolut_currency || 'EUR').toUpperCase(),
                }
                const res = await lireCommandeRevolut(cfg, transaction_id)
                if (!res.ok || !res.data) {
                    return NextResponse.json(
                        { success: false, error: res.erreur || 'Commande Revolut introuvable' },
                        { status: 502 },
                    )
                }
                const cmd = res.data

                if (!ETATS_PAYES.has(String(cmd.state))) {
                    return NextResponse.json(
                        { success: false, error: `Paiement Revolut non abouti : ${cmd.state}` },
                        { status: 400 },
                    )
                }

                /* RATTACHEMENT. `merchant_order_data.reference` porte NOTRE
                   identifiant de commande, posé à la création. Sans ce contrôle,
                   n'importe quelle transaction Revolut valide — y compris celle
                   d'un autre client — validerait cette commande-ci. C'est
                   exactement le contrôle fait sur `metadata.order_id` chez Stripe. */
                const reference = cmd.merchant_order_data?.reference
                if (!reference || reference !== order_id) {
                    console.error('[Verify/Revolut] reference absente ou differente :', {
                        reference, attendu: order_id,
                    })
                    return NextResponse.json(
                        { success: false, error: 'Transaction Revolut non associée à cette commande' },
                        { status: 400 },
                    )
                }

                /* MONTANT. Revolut renvoie des unités mineures dans la devise
                   d'ENCAISSEMENT, qui n'est pas celle de la commande (le compte
                   ne tient pas le XOF). On recalcule donc l'attendu par la même
                   conversion qu'à la création, et on tolère 1 % d'écart : les
                   taux de change bougent entre la création et le paiement, et
                   refuser au centime près rejetterait des paiements légitimes. */
                const devisePayee = String(cmd.currency || cfg.devise).toUpperCase()
                const paye = depuisUnitesMineures(Number(cmd.amount) || 0, devisePayee)
                const deviseCommande = (existingOrder.currency || 'XOF').toUpperCase()
                const attendu = deviseCommande === devisePayee
                    ? Number(existingOrder.amount)
                    : convertWithMargin(Number(existingOrder.amount), deviseCommande, devisePayee)

                if (paye < attendu * 0.99) {
                    console.error('[Verify/Revolut] Montant insuffisant :', { paye, attendu, devisePayee })
                    return NextResponse.json(
                        { success: false, error: 'Montant Revolut insuffisant' },
                        { status: 400 },
                    )
                }

                isVerified = true
            } catch (e) {
                console.error('[Verify/Revolut] erreur :', e)
                return NextResponse.json(
                    { success: false, error: 'Erreur de connexion à Revolut' },
                    { status: 502 },
                )
            }
        }


        // ─── PAYSTACK ────────────────────────────────────────────────────────
        //  La transaction lue chez Paystack est la seule source de vérité.
        else if (method === 'paystack') {
            try {
                if (!sm.paystack_secret_key) {
                    return NextResponse.json({ success: false, error: 'Paystack non configuré' }, { status: 503 })
                }

                const res = await verifierPaystack({ secretKey: sm.paystack_secret_key }, transaction_id)
                if (!res.ok || !res.data) {
                    return NextResponse.json(
                        { success: false, error: res.erreur || 'Transaction Paystack introuvable' },
                        { status: 502 },
                    )
                }
                const tr = res.data

                if (tr.status !== 'success') {
                    return NextResponse.json(
                        { success: false, error: `Paiement Paystack non abouti : ${tr.status}` },
                        { status: 400 },
                    )
                }

                /* RATTACHEMENT. La référence EST notre identifiant de commande,
                   et `metadata.order_id` le double. Sans ce contrôle, n'importe
                   quelle transaction Paystack réussie — y compris celle d'un
                   autre client — validerait cette commande-ci. */
                const parMeta = orderIdDepuisMetadata(tr.metadata)
                if (tr.reference !== order_id && parMeta !== order_id) {
                    console.error('[Verify/Paystack] reference etrangere :', { ref: tr.reference, parMeta, attendu: order_id })
                    return NextResponse.json(
                        { success: false, error: 'Transaction Paystack non associée à cette commande' },
                        { status: 400 },
                    )
                }

                /* MONTANT. Paystack renvoie des sous-unités — et il exige ×100
                   MÊME pour le XOF, qui n'a pourtant pas de centimes. Diviser
                   par 100 est donc correct pour TOUTES ses devises : appliquer
                   ici la règle « zéro décimale » de Stripe ferait accepter un
                   paiement cent fois trop faible. */
                const devisePayee = String(tr.currency || '').toUpperCase()
                const paye = depuisSousUnitesPaystack(Number(tr.amount) || 0)
                const deviseCommande = (existingOrder.currency || 'XOF').toUpperCase()
                const attendu = deviseCommande === devisePayee
                    ? Number(existingOrder.amount)
                    : convertWithMargin(Number(existingOrder.amount), deviseCommande, devisePayee)

                if (paye < attendu * 0.99) {
                    console.error('[Verify/Paystack] Montant insuffisant :', { paye, attendu, devisePayee })
                    return NextResponse.json({ success: false, error: 'Montant Paystack insuffisant' }, { status: 400 })
                }

                isVerified = true
            } catch (e) {
                console.error('[Verify/Paystack] erreur :', e)
                return NextResponse.json({ success: false, error: 'Erreur de connexion à Paystack' }, { status: 502 })
            }
        }

        // ─── FLUTTERWAVE ─────────────────────────────────────────────────────
        else if (method === 'flutterwave') {
            try {
                if (!sm.flutterwave_secret_key) {
                    return NextResponse.json({ success: false, error: 'Flutterwave non configuré' }, { status: 503 })
                }
                const cfg = { secretKey: sm.flutterwave_secret_key }

                /* Deux chemins de lecture, et c'est délibéré : le retour
                   navigateur donne un `transaction_id` numérique, tandis qu'un
                   client revenu plus tard n'a que NOTRE référence. On tente
                   l'identifiant s'il en est un, sinon la référence. */
                const estId = /^\d+$/.test(String(transaction_id))
                const res = estId
                    ? await verifierFlutterwaveParId(cfg, transaction_id)
                    : await verifierFlutterwaveParRef(cfg, order_id)

                if (!res.ok || !res.data) {
                    return NextResponse.json(
                        { success: false, error: res.erreur || 'Transaction Flutterwave introuvable' },
                        { status: 502 },
                    )
                }
                const tr = res.data

                if (String(tr.status).toLowerCase() !== ETAT_PAYE_FLW) {
                    return NextResponse.json(
                        { success: false, error: `Paiement Flutterwave non abouti : ${tr.status}` },
                        { status: 400 },
                    )
                }

                // RATTACHEMENT : `tx_ref` porte notre identifiant de commande.
                if (String(tr.tx_ref) !== String(order_id)) {
                    console.error('[Verify/Flutterwave] tx_ref etranger :', { tx_ref: tr.tx_ref, attendu: order_id })
                    return NextResponse.json(
                        { success: false, error: 'Transaction Flutterwave non associée à cette commande' },
                        { status: 400 },
                    )
                }

                /* MONTANT. Flutterwave renvoie l'unité PRINCIPALE (pas de
                   sous-unités) : 1000 XOF vaut 1000. On compare donc
                   directement, sans division — le piège serait ici d'appliquer
                   par réflexe le ÷100 de Paystack. */
                const devisePayee = String(tr.currency || '').toUpperCase()
                const paye = Number(tr.amount) || 0
                const deviseCommande = (existingOrder.currency || 'XOF').toUpperCase()
                const attendu = deviseCommande === devisePayee
                    ? Number(existingOrder.amount)
                    : convertWithMargin(Number(existingOrder.amount), deviseCommande, devisePayee)

                if (paye < attendu * 0.99) {
                    console.error('[Verify/Flutterwave] Montant insuffisant :', { paye, attendu, devisePayee })
                    return NextResponse.json({ success: false, error: 'Montant Flutterwave insuffisant' }, { status: 400 })
                }

                isVerified = true
            } catch (e) {
                console.error('[Verify/Flutterwave] erreur :', e)
                return NextResponse.json({ success: false, error: 'Erreur de connexion à Flutterwave' }, { status: 502 })
            }
        }
        if (!isVerified) {
            return NextResponse.json(
                { success: false, error: 'Payment verification failed' },
                { status: 400 }
            )
        }

        // ─── Mise à jour atomique : uniquement si encore pending ────────────
        // La clause .eq('payment_status', 'pending') garantit qu'une commande
        // déjà complétée ou échouée ne peut pas être modifiée.
        const { error: updateError, data: updatedRows } = await supabase
            .from('orders')
            .update({ payment_status: 'completed', transaction_id })
            .eq('id', order_id)
            .eq('payment_status', 'pending') // Garde atomique : jamais modifier une commande déjà traitée
            .select('id')

        if (updateError) {
            console.error('Order update error:', updateError.message)
            return NextResponse.json(
                { success: false, error: 'Database update failed' },
                { status: 500 }
            )
        }

        // Aucune ligne modifiée = commande n'était pas pending (idempotence silencieuse)
        if (!updatedRows || updatedRows.length === 0) {
            await confirmerPaiementSejour(supabase, order_id)
            return NextResponse.json({ success: true, message: 'Already verified' })
        }

        // Séjour : réservation « payee » + justificatif (idempotent, ne lève jamais).
        await confirmerPaiementSejour(supabase, order_id)

        // ── Classement Client : passage automatique en « converti » ──
        if (existingOrder.customer_email) {
            markClientConverted({ email: existingOrder.customer_email, serviceLabel: 'Commande boutique', source: 'paiement' })
                .catch(() => {})
        }

        // ── Envoi email facture (best-effort, fire-and-forget) ──
        // Le trigger SQL crée déjà la ligne `invoices` quand payment_status passe
        // à 'completed'. On déclenche l'envoi sans bloquer la réponse.
        // EXCEPTION : une commande « proposition / lien de paiement » reçoit son
        // reçu RGB officiel (+ PDF) via classifyProposalPayment : on n'envoie
        // donc PAS ici l'email facture boutique (doublon / mauvais libellé).
        if (existingOrder.customer_email && existingOrder.shipping_zone !== 'proposal') {
            const baseUrl = request.headers.get('origin') || process.env.NEXT_PUBLIC_SITE_URL || 'https://www.retourgagnantbenin.bj'
            sendInvoiceEmail({
                orderId: order_id,
                toEmail: existingOrder.customer_email,
                baseUrl,
            }).catch(e => console.error('[checkout/verify] sendInvoiceEmail failed:', e))
        }

        // ─── Décrémenter le stock (Système Unifié + Héritage) ─────────────────
        const cartToProcess = Array.isArray(existingOrder.cart_items) && existingOrder.cart_items.length > 0
            ? existingOrder.cart_items
            : [{ id: existingOrder.product_id, quantity: existingOrder.quantity || 1 }];

        for (const item of cartToProcess) {
            const targetId = item.id || existingOrder.product_id;
            const targetQty = item.quantity || existingOrder.quantity || 1;

            if (!targetId) continue;

            // 1. Décrémentation Legacy (Ancienne table products, "silencieux" si échoue)
            try {
                await supabase.rpc('decrement_stock', {
                    p_id: targetId,
                    qty: targetQty,
                });
            } catch (e) {
                // Ignorer les erreurs (peut-être pas un produit legacy)
            }

            // 2. Décrémentation Nouveau Système (inventory_items + traceability)
            const { data: invItem } = await supabase
                .from('inventory_items')
                .select('id, track_inventory, current_stock')
                .eq('id', targetId)
                .maybeSingle();

            if (invItem && invItem.track_inventory) {
                const finalStock = Math.max(0, (invItem.current_stock || 0) - targetQty);
                
                // Mettre à jour la quantité
                await supabase
                    .from('inventory_items')
                    .update({ current_stock: finalStock })
                    .eq('id', invItem.id);
                
                // Écrire le mouvement immuable (audit)
                await supabase.from('inventory_movements').insert({
                    item_id: invItem.id,
                    movement_type: 'out_sale',
                    reference_type: 'orders',
                    quantity_changed: -targetQty,
                    stock_after: finalStock,
                    reference_id: order_id,
                    notes: `Vente E-Commerce (Ref: ${order_id.slice(0, 8).toUpperCase()}, Pmt: ${method})`
                });
            }
        }

        /* ─── Billet d'événement payé sur le SITE ─────────────────────────
           Trou verifie le 2026-08-21 : cette route etablissait bien la facture
           d'une place payee, mais n'emettait AUCUN billet — donc ni QR a
           presenter a l'entree, ni email. Seul l'evenement GRATUIT recevait un
           billet (dans /api/events/[id]/register). Un client qui payait sa
           place sur le site repartait donc les mains vides.

           Bloc autonome, volontairement HORS de la garde d'idempotence de la
           facture ci-dessous : si la facture existe deja, cette garde saute
           tout le bloc, et le billet ne serait jamais cree lors d'une reprise.
           `createTicketForRegistration` porte sa propre idempotence (il rend le
           billet existant), l'appel est donc sur a repeter. */
        try {
            const { data: regPayee } = await supabase
                .from('event_registrations')
                .select('id, event_id, ticket_type')
                .eq('order_id', order_id)
                .maybeSingle()

            if (regPayee?.id) {
                const { data: ev } = await supabase
                    .from('events').select('slug, title').eq('id', regPayee.event_id).maybeSingle()
                const billet = await createTicketForRegistration(supabase, {
                    registrationId: String(regPayee.id),
                    eventId: String(regPayee.event_id),
                    eventSlug: String(ev?.slug || ev?.title || 'RGB'),
                    ticketType: String(regPayee.ticket_type || 'standard'),
                })
                if (billet) {
                    const envoi = await envoyerBilletParEmail(supabase, String(regPayee.id))
                    if (!envoi.ok) console.error('[checkout/verify] billet non envoye :', envoi.erreur)
                }
            }
        } catch (e) {
            // Un billet en echec ne doit jamais invalider un paiement encaisse.
            console.error('[checkout/verify] emission du billet impossible :', e)
        }

        // ─── Auto-génération Facture ERP ─────────────────────────────────────
        // Après paiement vérifié, on crée automatiquement un document financier
        // de type "facture" avec statut "paye" dans la table documents_financiers.
        // Cela relie la boutique/événements au système de facturation ERP.
        try {
            // Garde d'idempotence : vérifier si une facture existe déjà pour cette commande
            const orderRef = order_id.slice(0, 8).toUpperCase()
            const { data: existingInvoice } = await supabase
                .from('documents_financiers')
                .select('id')
                .ilike('notes', `%${orderRef}%`)
                .maybeSingle()

            if (existingInvoice) {
                console.log(`[ERP] Facture déjà existante pour commande ${orderRef} : skip`)
            } else {
                // Récupérer les détails complets de la commande pour la facture
                const { data: fullOrder } = await supabase
                    .from('orders')
                    .select('*')
                    .eq('id', order_id)
                    .single()

                // Commande issue d'une proposition / lien de paiement : classification
                // UNIQUE et idempotente (facture / boutique / paiement selon la catégorie)
                // : surtout PAS de facture « Boutique en ligne » ici (source de doublons).
                if (fullOrder && fullOrder.shipping_zone === 'proposal') {
                    await classifyProposalPayment(supabase, String(fullOrder.shipping_address || ''), fullOrder)
                } else if (fullOrder) {
                    // Déterminer la source (boutique ou événement)
                    const { data: eventReg } = await supabase
                        .from('event_registrations')
                        .select('id, events(title)')
                        .eq('order_id', order_id)
                        .maybeSingle()

                    const isEvent = !!eventReg
                    const sourceLabel = fullOrder.shipping_zone === ZONE_COMMANDE_SEJOUR
                        ? 'Séjour'
                        : isEvent ? 'Événement' : 'Boutique en ligne'

                    // Construire les items de la facture depuis le panier
                    type CartItemRaw = {
                        title?: string
                        name?: string
                        price?: number
                        sale_price?: number
                        quantity?: number
                    }
                    const cartItems: CartItemRaw[] =
                        Array.isArray(fullOrder.cart_items) && fullOrder.cart_items.length > 0
                            ? fullOrder.cart_items
                            : [{
                                title: fullOrder.product_title || sourceLabel,
                                price: fullOrder.amount / (fullOrder.quantity || 1),
                                quantity: fullOrder.quantity || 1,
                            }]

                    // TVA EN SUS : prix produits HORS TAXE, TVA 18 % sur les marchandises.
                    const invoiceItems = cartItems.map((item: CartItemRaw) => ({
                        description: item.title || item.name || 'Article',
                        quantity: item.quantity || 1,
                        unit_price: (item.sale_price && item.sale_price < (item.price || 0))
                            ? item.sale_price
                            : (item.price || 0),
                        tva: TVA_RATE,
                    }))

                    const sousTotal = invoiceItems.reduce(
                        (sum: number, it: { quantity: number; unit_price: number }) =>
                            sum + it.quantity * it.unit_price, 0
                    )

                    // Frais de livraison en ligne séparée si > 0
                    const shippingFee = fullOrder.shipping_fee || 0
                    if (shippingFee > 0) {
                        invoiceItems.push({
                            description: `Frais de livraison${fullOrder.shipping_zone ? ` (${fullOrder.shipping_zone})` : ''}`,
                            quantity: 1,
                            unit_price: shippingFee,
                            tva: 0,
                        })
                    }

                    // Numéro de facture séquentiel officiel (compteur atomique)
                    const invoiceNumero = await nextDocumentNumber(supabase, 'facture')

                    // Récupérer le taux de change actuel pour le verrouillage
                    const orderCurrency = (fullOrder.currency || 'XOF').toUpperCase()
                    let invoiceExchangeRate = 1
                    if (orderCurrency !== 'XOF') {
                        const { data: curData } = await supabase
                            .from('currencies')
                            .select('exchange_rate_to_base')
                            .eq('code', orderCurrency)
                            .single()
                        if (curData) invoiceExchangeRate = Number(curData.exchange_rate_to_base)
                    }

                    /* `orders` ne porte pas de client_id : on retrouve le compte
                       par l'adresse du payeur. Sans cela, la facture n'etait
                       rattachee a personne — donc pas de paraphe appose, et
                       l'application ne pouvait la retrouver que par email. */
                    let compteDuPayeur: string | null = null
                    if (fullOrder.customer_email) {
                        const { data: profil } = await supabase
                            .from('client_profiles').select('id')
                            .eq('email', String(fullOrder.customer_email).toLowerCase().trim())
                            .maybeSingle()
                        compteDuPayeur = profil?.id || null
                    }

                    // Insérer la facture ERP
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
                        items: invoiceItems,
                        // sous_total = HT marchandises + livraison ; total_tva = TVA
                        // marchandises, dérivée du montant payé (sous_total + total_tva = total).
                        sous_total: sousTotal + shippingFee,
                        total_tva: Math.max(0, Number(fullOrder.amount) - (sousTotal + shippingFee)),
                        remise: 0,
                        total: fullOrder.amount,
                        status: 'paye',
                        paid_at: new Date().toISOString(),
                        /* La transaction en COLONNE, plus seulement dans les notes :
                           c'est par elle que l'application retrouve la facture du
                           règlement qu'elle vient d'effectuer, et c'est elle qui
                           empêche qu'un second circuit facture une deuxième fois
                           le même encaissement (cas du Permis de conduire, qui
                           ouvre aussi un dossier avec la même transaction). */
                        client_id: compteDuPayeur,
                        payment_transaction_id: transaction_id || null,
                        payment_provider: method || null,
                        // Moyen EXACT (carte / Mobile Money…) lu chez le prestataire
                        payment_method: (await detaillerMoyenPaiement(method, transaction_id)) || method || null,
                        notes: `Facture auto-générée : ${sourceLabel}\nCommande: ${orderRef}\nMéthode: ${method}\nTransaction: ${transaction_id}`,
                        conditions: 'Document généré automatiquement après paiement vérifié.',
                        validite: 'Acquittée',
                    })

                    console.log(`[ERP] Facture auto-générée: ${invoiceNumero} pour commande ${orderRef}`)
                }
            }
        } catch (erpErr) {
            // Non-bloquant : on ne veut pas faire échouer le verify si la facture échoue
            console.error('[ERP] Erreur auto-génération facture:', erpErr)
        }

        // ─── Notification email ──────────────────────────────────────────────
        try {
            const origin = process.env.NEXT_PUBLIC_SITE_URL || new URL(request.url).origin
            const notifUrl = `${origin}/api/notifications/order`
            console.log('[Verify] Envoi notification →', notifUrl, '| order_id:', order_id)
            const notifRes = await fetch(notifUrl, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ order_id, type: 'payment_success' }),
            })
            const notifBody = await notifRes.text()
            console.log('[Verify] Notification response:', notifRes.status, notifBody)
        } catch (notifErr) {
            console.error('[Verify] Notification email ERREUR:', notifErr)
        }

        return NextResponse.json({ success: true })
    } catch {
        return NextResponse.json(
            { success: false, error: 'Server error' },
            { status: 500 }
        )
    }
}
