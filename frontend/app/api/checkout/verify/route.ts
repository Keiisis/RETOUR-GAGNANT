import { NextResponse } from 'next/server'
import Stripe from 'stripe'
import { lireCommandeRevolut, depuisUnitesMineures, ETATS_PAYES } from '@/lib/revolut'
import { convertWithMargin } from '@/lib/currency-convert'
import { verifierPaystack, depuisSousUnitesPaystack, orderIdDepuisMetadata } from '@/lib/paystack'
import { verifierFlutterwaveParRef, verifierFlutterwaveParId, ETAT_PAYE_FLW } from '@/lib/flutterwave'
import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { rateLimit, getClientIp, rateLimitHeaders, VERIFY_LIMIT } from '@/lib/rate-limit'
import { sendInvoiceEmail } from '@/lib/send-invoice-email'
import { markClientConverted } from '@/lib/classement/track'
import { nextDocumentNumber } from '@/lib/document-numbering'
import { classifyProposalPayment } from '@/lib/proposal-classify'
import { toXOFStrict } from '@/lib/server-rates'
import { chargerTauxServeur, paiementStripeSuffisant } from '@/lib/stripe-montant'
import { montantsFacture } from '@/lib/lignes-commande'
import { createTicketForRegistration } from '@/lib/event-tickets'
import { envoyerBilletParEmail } from '@/lib/event-ticket-email'
import { usageHorsCommande, usagesTransaction, propositionReglee, libreOuAuClient, couvreDuXof } from '@/lib/mobile-paiement'
import { preuveFacultative, refusMobile } from '@/lib/mobile-auth'
import { detaillerMoyenPaiement } from '@/lib/moyen-paiement-detail'
import { confirmerPaiementSejour, etatSejourPaye, sejourApresSolde, ZONE_COMMANDE_SEJOUR } from '@/lib/sejours-paiement'
import { idCompteParEmail } from '@/lib/auth-lookup'
import { logWebhookFailure } from '@/lib/payment-integrity'
import { apresPaiementCommande, serviceDeLaCommande, statutsSoldables } from '@/lib/commande-apres-paiement'

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!
const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY!

const indisponible = () => NextResponse.json({ success: false, error: 'Vérification indisponible' }, { status: 503 })

/** Proposition réglée par cette transaction, retrouvée par son écriture comptable. */
async function propositionDeLaTransaction(db: SupabaseClient, transactionId: string) {
    const { usages, erreur } = await usagesTransaction(db, transactionId)
    return erreur ? { proposition: null, erreur } : propositionReglee(db, usages)
}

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
        const { order_id, transaction_id, proposal_id } = body
        // NOTE: `payment_method` du client est IGNORÉ : on utilise toujours celui en DB

        if (!order_id) {
            return NextResponse.json({ success: false, error: 'Missing order_id' }, { status: 400 })
        }
        /* Fenêtre de paiement refermée sans rendre de transaction : la page ne
           connaît que sa commande. Lecture seule : soldée entre-temps par le
           webhook, sinon rien n'est tranché. */
        if (!transaction_id) {
            const { data: o, error } = await supabase
                .from('orders').select('payment_status, shipping_zone').eq('id', order_id).maybeSingle()
            if (error && error.code !== '22P02') return indisponible()
            return o?.payment_status === 'completed'
                ? NextResponse.json({
                    success: true, message: 'Already verified',
                    ...(o.shipping_zone === ZONE_COMMANDE_SEJOUR ? { sejour: await etatSejourPaye(supabase, order_id) } : {}),
                })
                : NextResponse.json({ success: false, pending: true }, { status: 202 })
        }

        // ─── Récupérer la commande ───────────────────────────────────────────
        const { data: existingOrder, error: fetchError } = await supabase
            .from('orders')
            .select('payment_status, transaction_id, amount, payment_method, product_id, quantity, currency, cart_items, customer_email, shipping_zone, shipping_address')
            .eq('id', order_id)
            .single()

        /* Commande absente. Celle d'une proposition est supprimée dès sa
           classification (lib/proposal-classify) : le webhook, passé avant cet
           appel, a pu la solder. L'écriture comptable garde la transaction ; si
           elle règle une proposition du compte du jeton, c'est ce paiement.
           Sans jeton (page /p/[secret]/paiement) : seulement la proposition que
           la page nomme (`proposal_id`), réglée par CETTE transaction. */
        if (fetchError || !existingOrder) {
            console.error('Order fetch error:', fetchError?.message, '| order_id:', order_id)
            // Lecture en panne (ni « aucune ligne » ni identifiant mal formé) : à reprendre, pas un refus.
            if (fetchError && !['PGRST116', '22P02'].includes(fetchError.code)) return indisponible()
            const porteur = await preuveFacultative(request)
            if (porteur === 'invalide') return refusMobile(request, { success: false })
            if (porteur || proposal_id) {
                const { proposition, erreur } = await propositionDeLaTransaction(supabase, String(transaction_id))
                if (erreur) return indisponible()
                if (proposition && (porteur ? libreOuAuClient(proposition, porteur.id, porteur.email) : proposition.id === proposal_id)) {
                    return NextResponse.json({ success: true, message: 'Already verified' })
                }
            }
            return NextResponse.json({ success: false, code: 'COMMANDE_INTROUVABLE', error: 'Order not found' }, { status: 404 })
        }

        const estSejour = existingOrder.shipping_zone === ZONE_COMMANDE_SEJOUR
        /** Commande déjà soldée par CETTE transaction. Séjour : confirmation rejouée (idempotente) et état réel de la place. */
        const dejaVerifiee = async () => {
            await confirmerPaiementSejour(supabase, order_id)
            return NextResponse.json({
                success: true, message: 'Already verified',
                ...(estSejour ? { sejour: await etatSejourPaye(supabase, order_id) } : {}),
            })
        }
        /** Commande supprimée PENDANT cet appel : le webhook a-t-il réglé SA proposition avec cette transaction ? null = illisible. */
        const propositionSoldeeEntreTemps = async (): Promise<boolean | null> => {
            const { proposition, erreur } = await propositionDeLaTransaction(supabase, String(transaction_id))
            return erreur ? null : !!proposition && proposition.id === existingOrder.shipping_address
        }

        /* ─── Application : la commande doit être celle du compte du jeton ───
           `orders` n'a pas de client_id : le propriétaire est `customer_email`.
           Jeton refusé → 401 ; commande à un autre e-mail → 403 ; commande sans
           e-mail ET encore en attente → rattachée à l'e-mail du compte (une
           commande déjà payée ne change plus de propriétaire : sa facture et
           ses notifications iraient au premier porteur de son identifiant).
           Sans jeton : inchangé. */
        const preuve = await preuveFacultative(request)
        if (preuve === 'invalide') return refusMobile(request, { success: false })
        if (preuve) {
            if (!libreOuAuClient({ email: existingOrder.customer_email }, preuve.id, preuve.email)) {
                return NextResponse.json({ success: false, error: 'Commande non autorisée.' }, { status: 403 })
            }
            if (!String(existingOrder.customer_email || '').trim() && preuve.email && existingOrder.payment_status === 'pending') {
                await supabase.from('orders').update({ customer_email: preuve.email }).eq('id', order_id)
                existingOrder.customer_email = preuve.email
            }
        }

        // ─── Idempotence ─────────────────────────────────────────────────────
        if (
            existingOrder.payment_status === 'completed' &&
            existingOrder.transaction_id === transaction_id
        ) {
            // Le webhook a pu marquer la commande avant ce retour navigateur.
            return dejaVerifiee()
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
                { success: false, code: 'TRANSACTION_DEJA_UTILISEE', error: 'Transaction déjà utilisée pour une autre commande' },
                { status: 400 }
            )
        }

        /* Même transaction déjà consommée par un AUTRE parcours (billet
           d'événement, dossier, facture, nationalité, récap MyAfroOrigins) : le
           contrôle ci-dessus ne regardait que les commandes. Kkiapay et FedaPay
           ne lient pas la transaction à la commande : sans ce contrôle, les
           frais d'un dossier de l'app payaient aussi une commande boutique.
           À ce point la commande n'est pas encore payée avec cette transaction
           (l'idempotence plus haut a répondu), et rien ne lui est rattaché :
           le dossier Fa / Permis (lib/commande-apres-paiement) et la facture
           de la commande naissent après son passage « completed » (ici comme
           dans les webhooks). */
        {
            const { ailleurs, erreur } = await usageHorsCommande(supabase, String(transaction_id), String(order_id))
            if (erreur) {
                return NextResponse.json({ success: false, error: 'Vérification indisponible' }, { status: 503 })
            }
            if (ailleurs) {
                /* Webhook concurrent : il a pu passer CETTE commande « completed »
                   avec cette transaction, puis établir sa facture, entre notre
                   lecture et ici. C'est le paiement légitime : on répond comme
                   l'idempotence. */
                const { data: relue } = await supabase
                    .from('orders').select('payment_status, transaction_id').eq('id', order_id).maybeSingle()
                if (relue?.payment_status === 'completed' && relue.transaction_id === transaction_id) return dejaVerifiee()
                if (!relue) {
                    const soldee = await propositionSoldeeEntreTemps()
                    if (soldee === null) return indisponible()
                    if (soldee) return NextResponse.json({ success: true, message: 'Already verified' })
                }
                console.error(`[Verify] Transaction ${transaction_id} déjà utilisée (${ailleurs.table} ${ailleurs.id})`)
                return NextResponse.json(
                    { success: false, code: 'TRANSACTION_DEJA_UTILISEE', error: 'Transaction déjà utilisée pour un autre paiement' },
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

                /* Statuts documentés (README du SDK Node officiel) : SUCCESS,
                   FAILED, TRANSACTION_NOT_FOUND ; le tableau de bord connaît
                   aussi « En attente » (code API non documenté). Seul FAILED est
                   un échec définitif : tout autre statut peut précéder un débit
                   Mobile Money (validation sur le téléphone, propagation), donc
                   202 « en attente », jamais un refus que l'app traduirait en
                   annulation. Aucun statut du tout = Kkiapay n'a pas répondu
                   normalement : 502, à réessayer. */
                const statutKk = String(verifyData?.status || '')
                if (statutKk !== 'SUCCESS') {
                    console.warn('Kkiapay status non-SUCCESS:', statutKk || '(absent)', '| HTTP', verifyRes.status)
                    if (statutKk === 'FAILED') {
                        return NextResponse.json(
                            { success: false, code: 'PAIEMENT_REFUSE', error: 'Paiement refusé par Kkiapay.' },
                            { status: 400 }
                        )
                    }
                    if (!statutKk) {
                        return NextResponse.json(
                            { success: false, error: 'Kkiapay n’a pas répondu : vérification à reprendre.' },
                            { status: 502 }
                        )
                    }
                    return NextResponse.json({ success: false, pending: true }, { status: 202 })
                }

                // Vérification du montant Kkiapay. Fail-closed : sans montant
                // communiqué par Kkiapay, rien ne prouve que le dû est couvert.
                const montantKkiapay = Number(verifyData.amount)
                if (verifyData.amount === undefined || verifyData.amount === null || !Number.isFinite(montantKkiapay)) {
                    console.error('[Verify/Kkiapay] Montant absent de la réponse : refus', { transaction_id })
                    return NextResponse.json(
                        { success: false, error: 'Kkiapay n’a pas communiqué le montant : vérification impossible. Réessayez ou contactez le support.' },
                        { status: 502 }
                    )
                }
                if (!couvreDuXof(montantKkiapay, expectedXOF)) {
                    console.error('[Verify/Kkiapay] Montant insuffisant:', {
                        paid: verifyData.amount,
                        expectedXOF, currency: orderCurrency,
                    })
                    // Argent encaissé, rien de rattaché : trace pour régularisation.
                    await logWebhookFailure(supabase, {
                        provider: 'kkiapay', eventType: 'commande_montant_insuffisant', reference: String(transaction_id),
                        payload: { order_id, encaisse_xof: montantKkiapay, attendu_xof: expectedXOF },
                        error: 'Paiement Kkiapay vérifié, montant inférieur au dû : commande non soldée, à régulariser.',
                    })
                    return NextResponse.json(
                        { success: false, code: 'MONTANT_INCORRECT', error: 'Montant Kkiapay insuffisant' },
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
                                // Fail-closed : montant absent = aucune preuve que le dû est couvert.
                                if (txAmount === undefined || txAmount === null || !Number.isFinite(Number(txAmount))) {
                                    console.error('[Verify/FedaPay] Montant absent de la réponse : refus', { transaction_id })
                                    return NextResponse.json(
                                        { success: false, error: 'FedaPay n’a pas communiqué le montant : vérification impossible. Réessayez ou contactez le support.' },
                                        { status: 502 }
                                    )
                                }
                                const verifiedAmountXof = Number(txAmount)  // XOF direct, pas de /100
                                if (verifiedAmountXof < minXOF) {
                                    console.error('[Verify/FedaPay] Montant insuffisant:', {
                                        paid: verifiedAmountXof,
                                        expectedXOF, currency: orderCurrency,
                                    })
                                    return NextResponse.json(
                                        { success: false, code: 'MONTANT_INCORRECT', error: 'Montant FedaPay insuffisant' },
                                        { status: 400 }
                                    )
                                }
                                isVerified = true
                            } else if (verifiedStatus === 'declined' || verifiedStatus === 'canceled' || verifiedStatus === 'refunded') {
                                // Échecs définitifs (mêmes statuts que le webhook FedaPay).
                                return NextResponse.json(
                                    { success: false, code: 'PAIEMENT_REFUSE', error: `Paiement FedaPay non abouti (${verifiedStatus}).` },
                                    { status: 400 }
                                )
                            } else {
                                // pending ou statut non final : rien n'est refusé, à revérifier.
                                return NextResponse.json({ success: false, pending: true }, { status: 202 })
                            }
                        } else {
                            const errBody = await verifyRes.text()
                            console.warn(`FedaPay API ${verifyRes.status}: ${errBody.slice(0, 100)}`)
                            // 5xx : FedaPay indisponible, à réessayer ; 4xx : transaction inconnue de FedaPay.
                            return verifyRes.status >= 500
                                ? NextResponse.json(
                                    { success: false, error: 'FedaPay indisponible : vérification à reprendre.' },
                                    { status: 502 }
                                )
                                : NextResponse.json(
                                    { success: false, code: 'PAIEMENT_REFUSE', error: 'FedaPay: impossible de vérifier : réessayez ou contactez le support' },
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
                        { success: false, code: 'MONTANT_INCORRECT', error: 'Montant Stripe insuffisant' },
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
                                    { success: false, code: 'MONTANT_INCORRECT', error: 'Montant PayPal insuffisant' },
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
                        { success: false, code: 'MONTANT_INCORRECT', error: 'Montant Revolut insuffisant' },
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
                    return NextResponse.json({ success: false, code: 'MONTANT_INCORRECT', error: 'Montant Paystack insuffisant' }, { status: 400 })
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
                    return NextResponse.json({ success: false, code: 'MONTANT_INCORRECT', error: 'Montant Flutterwave insuffisant' }, { status: 400 })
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

        // ─── Mise à jour atomique : uniquement depuis un statut soldable ──
        // Garde atomique : une commande déjà complétée ou annulée n'est jamais
        // modifiée. « failed » est accepté : le webhook marque la commande
        // échouée dès qu'une PREMIÈRE tentative échoue, alors que le widget
        // laisse réessayer sur la même commande. « abandoned » aussi si elle est
        // encore honorable (lib/commande-apres-paiement). La transaction ici est
        // vérifiée chez le prestataire, au bon montant, et inutilisée ailleurs.
        const soldables = await statutsSoldables(supabase, order_id, existingOrder.payment_status)
        const { error: updateError, data: updatedRows } = await supabase
            .from('orders')
            .update({ payment_status: 'completed', transaction_id })
            .eq('id', order_id)
            .in('payment_status', soldables)
            .select('id')

        if (updateError) {
            console.error('Order update error:', updateError.message)
            return NextResponse.json(
                { success: false, error: 'Database update failed' },
                { status: 500 }
            )
        }

        /* Aucune ligne modifiée : succès SEULEMENT si la commande est payée
           avec CETTE transaction (webhook concurrent). Sinon (abandonnée,
           annulée, ou déjà payée par une autre transaction) le prestataire a
           encaissé sans que rien ne soit rattaché : on ne répond pas succès,
           et la trace part à l'équipe pour régularisation. */
        if (!updatedRows || updatedRows.length === 0) {
            const { data: relue } = await supabase
                .from('orders').select('payment_status, transaction_id').eq('id', order_id).maybeSingle()
            if (relue?.payment_status === 'completed' && relue.transaction_id === transaction_id) return dejaVerifiee()
            if (!relue) {
                const soldee = await propositionSoldeeEntreTemps()
                if (soldee === null) return indisponible()
                if (soldee) return NextResponse.json({ success: true, message: 'Already verified' })
            }
            console.error(`[Verify] Paiement ${transaction_id} vérifié mais commande ${order_id} non payable (${relue?.payment_status})`)
            await logWebhookFailure(supabase, {
                provider: String(method || 'inconnu'), eventType: 'verify_commande_non_payable', reference: String(transaction_id),
                payload: { order_id, payment_status: relue?.payment_status ?? null, transaction_commande: relue?.transaction_id ?? null },
                error: 'Paiement vérifié chez le prestataire, commande ni en attente ni payée par cette transaction : à régulariser.',
            })
            return NextResponse.json({
                success: false,
                code: 'COMMANDE_NON_PAYABLE',
                payment_status: relue?.payment_status ?? null,
                error: 'Paiement reçu, mais la commande n’est plus en attente. L’équipe est prévenue et régularise.',
            }, { status: 409 })
        }

        // Séjour : réservation « payee » + justificatif (idempotent, ne lève jamais) ; la
        // réponse dit si la place est confirmée ou à régulariser (échéance passée, place revendue).
        const confirmation = await confirmerPaiementSejour(supabase, order_id)
        const sejour = estSejour ? await sejourApresSolde(supabase, order_id, confirmation?.etat) : undefined
        /* Seul l'appelant qui a soldé la commande passe ici : stock, coupon et
           expédition de l'app, dossier Fa / Permis (ne lève jamais). */
        await apresPaiementCommande(supabase, order_id)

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
            // Liens de l'e-mail : adresse du site configurée, jamais l'en-tête Origin de l'appelant.
            const baseUrl = process.env.NEXT_PUBLIC_SITE_URL || 'https://www.retourgagnantbenin.bj'
            sendInvoiceEmail({
                orderId: order_id,
                toEmail: existingOrder.customer_email,
                baseUrl,
            }).catch(e => console.error('[checkout/verify] sendInvoiceEmail failed:', e))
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
                    // Fa, Permis, frais Logement : libellé du service, pas « Boutique en ligne ».
                    const sourceLabel = fullOrder.shipping_zone === ZONE_COMMANDE_SEJOUR
                        ? 'Séjour'
                        : isEvent ? 'Événement' : (serviceDeLaCommande(fullOrder.cart_items) ?? 'Boutique en ligne')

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
                       l'application ne pouvait la retrouver que par email.
                       L'adresse est celle du COMPTE d'authentification :
                       client_profiles.email est réécrivable par le client. */
                    const compteDuPayeur = fullOrder.customer_email
                        ? await idCompteParEmail(supabase, String(fullOrder.customer_email))
                        : null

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
                        ...montantsFacture(fullOrder, sourceLabel),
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

        return NextResponse.json({ success: true, ...(sejour ? { sejour } : {}) })
    } catch {
        return NextResponse.json(
            { success: false, error: 'Server error' },
            { status: 500 }
        )
    }
}
