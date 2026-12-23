import { NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import { rateLimit, getClientIp, rateLimitHeaders, CHECKOUT_LIMIT } from '@/lib/rate-limit'
import { scanRequestBody } from '@/lib/waf'
import { ttcFromHt } from '@/lib/tax'
import { fraisLivraison, evaluerCoupon, COLONNES_COUPON } from '@/lib/boutique-tarifs'
import { toXOFStrict } from '@/lib/server-rates'
import { preuveFacultative, refusMobile, refusCompteSansEmail } from '@/lib/mobile-auth'
import { libreOuAuClient, motifOuRien } from '@/lib/mobile-paiement'

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!
const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY!

export async function POST(request: Request) {
    try {
        // ═══ RATE LIMITING ════════════════════════════════════════════
        // Appliqué avant toute opération coûteuse (DB, parsing body).
        // Protège contre : flood de création de commandes, épuisement du
        // stock par réservations massives, abus du système de coupons.
        const clientIp = getClientIp(request)
        const rl = rateLimit(`checkout:${clientIp}`, CHECKOUT_LIMIT)
        if (!rl.allowed) {
            return NextResponse.json(
                { error: 'Trop de tentatives. Veuillez patienter avant de réessayer.' },
                { status: 429, headers: rateLimitHeaders(rl) }
            )
        }

        if (!supabaseUrl || !supabaseServiceKey) {
            return NextResponse.json(
                { error: 'Configuration serveur manquante (SUPABASE_SERVICE_ROLE_KEY non définie sur Vercel)' },
                { status: 503 }
            )
        }

        const supabase = createClient(supabaseUrl, supabaseServiceKey)

        // ── WAF #2 : analyse structurelle du body (proto pollution / RCE / SSRF / DoS) ──
        const { body: scanned, rejection } = await scanRequestBody(request)
        if (rejection) return rejection
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const body = (scanned ?? {}) as any

        /* Application : commande au nom du compte du jeton (e-mail du compte,
           `orders` n'a pas de client_id) ; jeton refusé → 401. Site sans jeton : inchangé. */
        const preuve = await preuveFacultative(request)
        if (preuve === 'invalide') return refusMobile(request)
        if (preuve && !preuve.email) return refusCompteSansEmail()
        if (preuve) body.customer_email = preuve.email

        const {
            product_id,
            product_title,
            quantity,
            amount,
            customer_name,
            customer_email,
            customer_phone,
            payment_method,
            cart_items,
            coupon_id,
            shipping_country,
            shipping_address,
            shipping_zone,
            is_proposal,
            selected_item_ids,
        } = body

        // ═══ VALIDATION STRICTE DES ENTRÉES ══════════════════════
        if (!customer_name || !customer_phone || !payment_method || !amount) {
            return NextResponse.json(
                { error: 'Champs obligatoires manquants' },
                { status: 400 }
            )
        }

        // Montant: nombre positif, non nul, non flottant absurde
        const parsedAmount = typeof amount === 'number' ? amount : parseFloat(String(amount))
        if (isNaN(parsedAmount) || parsedAmount <= 0) {
            return NextResponse.json({ error: 'Montant invalide' }, { status: 400 })
        }

        // Méthode de paiement: liste blanche stricte.
        // Revolut, Paystack et Flutterwave ont chacun leur route de création
        // (app/api/checkout/<provider>) et leur vérification serveur dans
        // app/api/checkout/verify : sans eux ici, PaymentModal ne pouvait
        // jamais créer la commande et ces moyens étaient inutilisables.
        const ALLOWED_METHODS = ['kkiapay', 'fedapay', 'stripe', 'paypal', 'zeyow', 'revolut', 'paystack', 'flutterwave']
        if (!ALLOWED_METHODS.includes(payment_method)) {
            return NextResponse.json({ error: 'Méthode de paiement non autorisée' }, { status: 400 })
        }

        // Vérifier que la méthode est activée dans les settings admin
        const { data: methodSetting } = await supabase
            .from('settings')
            .select('value')
            .eq('key', `${payment_method}_enabled`)
            .maybeSingle()
        if (!methodSetting || methodSetting.value !== 'true') {
            return NextResponse.json(
                { error: `La méthode de paiement "${payment_method}" n'est pas disponible actuellement` },
                { status: 400 }
            )
        }

        // Quantité produit unique: entier strictement positif
        if (quantity !== undefined) {
            const parsedQty = parseInt(String(quantity), 10)
            if (isNaN(parsedQty) || parsedQty < 1 || parsedQty > 10000 || parsedQty !== parseFloat(String(quantity))) {
                return NextResponse.json({ error: 'Quantité invalide (entier entre 1 et 10 000)' }, { status: 400 })
            }
        }

        // Limite et validation du panier (anti-DoS + anti-injection de quantité)
        if (Array.isArray(cart_items)) {
            if (cart_items.length > 50) {
                return NextResponse.json({ error: 'Trop d\'articles dans le panier (max 50)' }, { status: 400 })
            }
            let totalCartQty = 0
            for (const item of cart_items) {
                const itemQty = parseInt(String(item.quantity), 10)
                if (isNaN(itemQty) || itemQty < 1 || itemQty > 10000 || itemQty !== parseFloat(String(item.quantity))) {
                    return NextResponse.json(
                        { error: `Quantité invalide pour un article du panier` },
                        { status: 400 }
                    )
                }
                item.quantity = itemQty // Normaliser en entier
                totalCartQty += itemQty
            }
            // Anti-DoS : quantité totale toutes lignes confondues
            if (totalCartQty > 1000) {
                return NextResponse.json(
                    { error: 'Quantité totale du panier trop élevée (max 1000 unités)' },
                    { status: 400 }
                )
            }
        }

        // ═══ VALIDATION DU MONTANT CÔTÉ SERVEUR ═══════════════════
        // JAMAIS faire confiance au montant envoyé par le client.
        // On recalcule le montant attendu depuis les prix en base de données.
        let expectedSubtotal = 0
        /* Lignes de la commande, au nom et au prix relus en base : la facture et le
           stock les lisent (lib/lignes-commande), jamais celles du navigateur. */
        const lignesPanier: { product_id: string; product_title: string; quantity: number; unit_price: number }[] = []
        // validatedAmount : montant réel à stocker en DB.
        // Initialisé au montant client, écrasé par le calcul serveur dès qu'on a des produits.
        let validatedAmount = parsedAmount
        // ── CAS SPÉCIAL : paiement d'une proposition IA ─────────────────────
        // Les propositions voyages sont signalées par le flag is_proposal.
        // Elles ne sont pas dans la table products → validation différente.
        const isProposalPayment = is_proposal === true

        // validatedShippingFee : recalculé serveur depuis le barème par zone
        // (lib/boutique-tarifs). Le `shipping_fee` envoyé par le navigateur est
        // ignoré : il pouvait valoir n'importe quoi entre 0 et 100 000.
        // Une proposition voyage n'a pas de livraison (son montant n'en inclut pas).
        const fraisZone = isProposalPayment ? 0 : fraisLivraison(shipping_zone)
        if (fraisZone === null) {
            return NextResponse.json({ error: 'Zone de livraison invalide' }, { status: 400 })
        }
        const validatedShippingFee = fraisZone

        // Déclaré ici pour être accessible dans le rollback de la création d'ordre
        const reservedItems: { product_id: string, quantity: number }[] = []

        // Sélection à la carte d'une proposition : détail des prestations choisies,
        // recalculé serveur et stocké dans cart_items pour la traçabilité compta
        let proposalSelection: { proposal_item_id: string; title: string; price: number }[] | null = null
        /* Devise de la commande : fixée par le SERVEUR, jamais celle du corps.
           Boutique : prix produits en XOF (barème et TVA calculés en XOF).
           Proposition : sa devise relue en base. Une devise choisie par le
           client changeait le taux appliqué par verify au montant dû. */
        let deviseCommande = 'XOF'

        if (isProposalPayment) {
            // Valider l'UUID de la proposition contre ai_client_proposals
            const proposalUuid = product_id
            const { data: proposal, error: propErr } = await supabase
                .from('ai_client_proposals')
                .select('id, total_amount, currency, status')
                .eq('id', proposalUuid)
                .maybeSingle()

            if (propErr || !proposal) {
                return NextResponse.json(
                    { error: 'Proposition introuvable ou expirée' },
                    { status: 400 }
                )
            }
            // Avec un jeton : la proposition doit être sans propriétaire ou à ce compte.
            if (preuve) {
                const { data: proprio, error: proprioErr } = await supabase
                    .from('ai_client_proposals').select('client_id, client_email').eq('id', proposalUuid).maybeSingle()
                if (proprioErr) return NextResponse.json({ error: 'Vérification indisponible' }, { status: 503 })
                if (!libreOuAuClient({ clientId: proprio?.client_id, email: proprio?.client_email }, preuve.id, preuve.email)) {
                    return NextResponse.json({ error: 'Proposition non autorisée.' }, { status: 403 })
                }
            }
            /* Proposition déjà réglée : un second encaissement serait un double
               paiement. Réglée = marquée « payée », OU une commande soldée existe
               déjà pour elle (proposition pas encore marquée : app tuée après le
               débit, webhook en cours). */
            const { data: soldees, error: errSoldees } = await supabase
                .from('orders').select('id')
                .eq('shipping_address', proposalUuid).eq('shipping_zone', 'proposal').eq('payment_status', 'completed')
                .limit(1)
            if (errSoldees) return NextResponse.json({ error: 'Vérification indisponible' }, { status: 503 })
            if (proposal.status === 'paid' || (soldees && soldees.length > 0)) {
                return NextResponse.json({ error: 'Cette proposition est déjà réglée.', code: 'DEJA_PAYEE' }, { status: 409 })
            }
            deviseCommande = String(proposal.currency || 'XOF').toUpperCase()

            // ── SÉLECTION À LA CARTE : le client a choisi certaines prestations.
            // Le total est TOUJOURS recalculé serveur depuis ai_proposal_items-// le montant envoyé par le client ne sert qu'au contrôle de cohérence.
            if (Array.isArray(selected_item_ids) && selected_item_ids.length > 0) {
                if (selected_item_ids.length > 100 || selected_item_ids.some((x: unknown) => typeof x !== 'string')) {
                    return NextResponse.json({ error: 'Sélection invalide' }, { status: 400 })
                }
                const { data: selItems } = await supabase
                    .from('ai_proposal_items')
                    .select('id, type, title, selling_price')
                    .eq('proposal_id', proposalUuid)
                    .in('id', selected_item_ids)

                const billable = (selItems || []).filter(
                    it => it.type !== 'hero' && it.type !== 'pricing' && Number(it.selling_price) > 0
                )
                if (billable.length !== selected_item_ids.length) {
                    return NextResponse.json(
                        { error: 'Sélection invalide : certaines prestations sont introuvables. Actualisez la page.' },
                        { status: 400 }
                    )
                }
                // TVA EN SUS : les selling_price sont HORS TAXE. Le client
                // paie le TTC (HT × 1,18). On valide le montant reçu contre le
                // TTC calculé serveur, et on stocke le TTC.
                const expectedHT = billable.reduce((s, it) => s + Number(it.selling_price), 0)
                const expectedTTC = ttcFromHt(expectedHT, proposal.currency)
                if (expectedTTC <= 0 || Math.abs(parsedAmount - expectedTTC) > 1) {
                    console.error(
                        `[Checkout/Proposal] Sélection : montant invalide : reçu: ${parsedAmount}, attendu TTC: ${expectedTTC}`
                    )
                    return NextResponse.json(
                        { error: 'Montant invalide pour cette sélection. Veuillez actualiser la page.' },
                        { status: 400 }
                    )
                }
                validatedAmount = expectedTTC
                proposalSelection = billable.map(it => ({
                    proposal_item_id: it.id, title: it.title, price: Number(it.selling_price),
                }))
            } else {
                // ── Proposition complète (comportement historique) ──
                // TVA EN SUS : total_amount est HORS TAXE ; le client paie le
                // TTC (× 1,18). Validation stricte contre le TTC serveur.
                const expectedTTC = ttcFromHt(Number(proposal.total_amount), proposal.currency)
                if (Math.abs(parsedAmount - expectedTTC) > 1) {
                    console.error(
                        `[Checkout/Proposal] Montant invalide : reçu: ${parsedAmount}, attendu TTC: ${expectedTTC}`
                    )
                    return NextResponse.json(
                        { error: 'Montant invalide pour cette proposition. Veuillez actualiser la page.' },
                        { status: 400 }
                    )
                }

                // Montant TTC calculé serveur, jamais celui du client
                validatedAmount = expectedTTC
            }

            // Les coupons boutique ne s'appliquent pas aux propositions voyage
            if (coupon_id) {
                return NextResponse.json(
                    { error: 'Les codes promo boutique ne sont pas applicables aux propositions voyage' },
                    { status: 400 }
                )
            }

            /* Application : une commande en attente de CE compte pour cette
               proposition, au même montant et par le même moyen, est
               réutilisée. Une seconde commande ouverte permettait un second
               débit si le premier se confirmait tard. */
            if (preuve) {
                const { data: enAttente, error: errAttente } = await supabase
                    .from('orders').select('id, amount, currency')
                    .eq('shipping_address', proposalUuid).eq('shipping_zone', 'proposal')
                    .eq('payment_status', 'pending').eq('payment_method', payment_method)
                    .ilike('customer_email', motifOuRien(preuve.email))
                    .order('created_at', { ascending: false }).limit(1).maybeSingle()
                if (errAttente) return NextResponse.json({ error: 'Vérification indisponible' }, { status: 503 })
                if (enAttente && Math.abs(Number(enAttente.amount) - validatedAmount) < 0.01
                    && String(enAttente.currency || 'XOF').toUpperCase() === deviseCommande) {
                    const amountXofAttente = await toXOFStrict(Number(enAttente.amount) || 0, deviseCommande)
                    if (amountXofAttente === null || amountXofAttente <= 0) {
                        return NextResponse.json({ error: 'Taux de change indisponible. Réessayez dans un instant.' }, { status: 503 })
                    }
                    return NextResponse.json({ order_id: enAttente.id, amount_xof: amountXofAttente })
                }
            }

            // Pas de stock à réserver pour une proposition (service, pas produit physique)
        } else {
            // ── CAS NORMAL : produit boutique ────────────────────────────────
            const itemsForPriceCheck = Array.isArray(cart_items) && cart_items.length > 0
                ? cart_items
                : (product_id ? [{ product_id, quantity: quantity || 1 }] : [])

            /* Commande hors proposition : chaque ligne doit désigner un produit,
               dont le prix est relu en base. Sans ligne produit, le montant du
               client était accepté tel quel : une commande de 100 XOF, payée,
               dispensait ensuite /api/mobile/dossiers de son contrôle de tarif. */
            if (itemsForPriceCheck.length === 0 || itemsForPriceCheck.some((it: { product_id?: unknown }) => !it?.product_id)) {
                return NextResponse.json(
                    { error: 'Commande sans article de la boutique : montant non vérifiable.', code: 'ARTICLE_REQUIS' },
                    { status: 400 }
                )
            }

            if (itemsForPriceCheck.length > 0) {
                for (const item of itemsForPriceCheck) {
                    if (!item.product_id) continue

                    const { data: prod } = await supabase
                        .from('products')
                        .select('title, price, sale_price, is_active')
                        .eq('id', item.product_id)
                        .single()

                    if (!prod || !prod.is_active) {
                        return NextResponse.json(
                            { error: `Produit introuvable ou inactif: ${item.product_id}` },
                            { status: 400 }
                        )
                    }

                    const unitPrice = (prod.sale_price && prod.sale_price < prod.price)
                        ? prod.sale_price
                        : prod.price

                    expectedSubtotal += unitPrice * (item.quantity || 1)
                    lignesPanier.push({ product_id: item.product_id, product_title: prod.title || '', quantity: item.quantity || 1, unit_price: unitPrice })
                }

                // Recalculer le coupon côté serveur si fourni : actif, non expiré,
                // usage restant, minimum de commande sur le sous-total SERVEUR.
                // Un coupon invalide est refusé (avant : remise 0 mais coupon
                // quand même rattaché à la commande et son compteur incrémenté).
                let serverCouponDiscount = 0
                if (coupon_id) {
                    const { data: coupon } = await supabase
                        .from('coupons')
                        .select(COLONNES_COUPON)
                        .eq('id', coupon_id)
                        .maybeSingle()

                    if (!coupon) {
                        return NextResponse.json({ error: 'Code promo invalide' }, { status: 400 })
                    }
                    const verdict = evaluerCoupon(coupon, expectedSubtotal)
                    if (!verdict.valide) {
                        return NextResponse.json({ error: verdict.erreur }, { status: 400 })
                    }
                    serverCouponDiscount = verdict.remise
                }

                // TVA EN SUS : les prix produits sont HORS TAXE, la TVA s'ajoute
                // sur les marchandises (après remise). La livraison est un frais
                // à part, ajouté hors TVA.
                const htGoods = Math.max(0, expectedSubtotal - serverCouponDiscount)
                const ttcGoods = ttcFromHt(htGoods, deviseCommande)
                const expectedTotal = ttcGoods + validatedShippingFee

                // Tolérance de 1 XOF pour les arrondis
                if (Math.abs(parsedAmount - expectedTotal) > 1) {
                    console.error(
                        `[Checkout] Montant invalide : reçu: ${parsedAmount}, attendu TTC: ${expectedTotal}` +
                        ` (HT marchandises: ${htGoods}, TVA incl., livraison: ${validatedShippingFee})`
                    )
                    return NextResponse.json(
                        { error: 'Montant invalide. Veuillez actualiser la page et réessayer.' },
                        { status: 400 }
                    )
                }

                // Stocker le montant calculé serveur (pas celui du client)
                validatedAmount = expectedTotal
            }

            // ═══ STOCK RESERVATION (Désactivé à la création) ═══════════════════════════
            // On ne réserve plus le stock à l'étape du checkout car cela crée des ruptures
            // de stock fantômes si le client abandonne la page de paiement Kkiapay/Fedapay.
            // Le stock sera décrémenté uniquement par le Webhook lors du succès du paiement.
            const itemsToReserve = cart_items && cart_items.length > 0
                ? cart_items
                : [{ product_id, quantity: quantity || 1 }]

            // Vérification simple du stock sans le décrémenter
            for (const item of itemsToReserve) {
                if (!item.product_id) continue;
                const { data: prod } = await supabase.from('products').select('stock').eq('id', item.product_id).single();
                if (prod && prod.stock < (item.quantity || 1)) {
                     return NextResponse.json({ error: `Stock insuffisant pour l'un des articles` }, { status: 409 })
                }
            }
        }

        // ═══ ORDER CREATION ═══════════════════════════════════════
        const { data, error } = await supabase
            .from('orders')
            .insert({
                product_id: isProposalPayment ? null : (product_id || null),
                product_title: product_title || '',
                quantity: quantity || 1,
                amount: validatedAmount, // Toujours le montant validé serveur, jamais celui du client
                currency: deviseCommande, // fixée serveur (voir plus haut), jamais le `currency` du corps
                customer_name,
                customer_email: customer_email || null,
                customer_phone,
                payment_method,
                payment_status: 'pending',
                cart_items: proposalSelection ?? lignesPanier,
                coupon_id: coupon_id || null,
                shipping_country: shipping_country || null,
                // Pour une proposition/lien de paiement : on marque la commande
                // (shipping_zone='proposal') et on garde le lien vers la proposition
                // (shipping_address = son id) : product_id a une FK vers products,
                // inutilisable ici. Permet la classification unique en aval.
                shipping_address: isProposalPayment ? String(product_id || '') : (shipping_address || null),
                shipping_zone: isProposalPayment ? 'proposal' : (shipping_zone || null),
                shipping_fee: validatedShippingFee, // Barème serveur par zone, jamais la valeur du client
            })
            .select('id, amount, currency')
            .single()

        if (error) {
            console.error('Order creation error:', error)
            return NextResponse.json(
                { error: `Erreur DB: ${error.message}` },
                { status: 500 }
            )
        }

        /* Proposition : montant à encaisser en XOF, calculé exactement comme
           /api/checkout/verify (toXOFStrict sur le montant et la devise relus
           de la commande, taux de la table currencies). L'application encaisse
           ce montant serveur. Sans taux, verify refuserait : la commande
           n'est pas laissée en attente. */
        let amountXof: number | null = null
        if (isProposalPayment) {
            amountXof = await toXOFStrict(Number(data.amount) || 0, String(data.currency || 'XOF').toUpperCase())
            if (amountXof === null || amountXof <= 0) {
                await supabase.from('orders').delete().eq('id', data.id)
                return NextResponse.json(
                    { error: 'Taux de change indisponible. Réessayez dans un instant.' },
                    { status: 503 }
                )
            }
        }

        // Incrémenter l'usage du coupon de façon atomique via RPC
        // Puis re-vérifier immédiatement que la limite n'est pas dépassée (anti-race condition).
        // Si deux requêtes simultanées ont toutes deux passé le check en mémoire, l'une d'elles
        // sera détectée ici et l'ordre sera annulé.
        if (coupon_id) {
            const { error: incrErr } = await supabase.rpc('increment_coupon_use', { c_id: coupon_id })

            if (incrErr) {
                // L'incrément a échoué (fonction SQL manquante ou erreur DB) : annuler la commande
                console.error('[Checkout] increment_coupon_use failed:', incrErr.message)
                await supabase.from('orders').delete().eq('id', data.id)
                return NextResponse.json(
                    { error: 'Erreur lors de l\'application du code promo. Veuillez réessayer.' },
                    { status: 500 }
                )
            }

            // Re-vérification post-incrément pour détecter le race condition
            const { data: couponCheck } = await supabase
                .from('coupons')
                .select('current_uses, max_uses')
                .eq('id', coupon_id)
                .single()

            if (couponCheck && couponCheck.current_uses > couponCheck.max_uses) {
                // Tenter d'annuler l'incrément (best-effort, erreur ignorée)
                const { error: decrErr } = await supabase.rpc('decrement_coupon_use', { c_id: coupon_id })
                if (decrErr) console.error('[Checkout] decrement_coupon_use failed:', decrErr.message)
                // Annuler la commande et libérer le stock
                await supabase.from('orders').delete().eq('id', data.id)
                return NextResponse.json(
                    { error: 'Ce code promo a atteint sa limite d\'utilisation. Veuillez réessayer sans coupon.' },
                    { status: 409 }
                )
            }
        }

        // Auto-create Nexus Tracker entry for order tracking
        // (Modifié : On ne crée plus le dossier_tracking ici. Il sera créé uniquement quand le paiement sera complété, via un trigger ou le webhook, pour éviter d'encombrer le dashboard avec des commandes non payées).
        /*
        const orderRef = `RG-CMD-${data.id.substring(0, 8).toUpperCase()}`
        const orderSteps = [
            { id: 1, label: 'Commande reçue', status: 'completed', date: new Date().toISOString().split('T')[0], note: 'Commande en ligne' },
            { id: 2, label: 'Confirmation de paiement', status: payment_method === 'kkiapay' || payment_method === 'fedapay' ? 'pending' : 'pending', date: null, note: '' },
            { id: 3, label: 'Préparation de la commande', status: 'pending', date: null, note: '' },
            { id: 4, label: 'Expédition / Livraison', status: 'pending', date: null, note: '' },
            { id: 5, label: 'Livré / Terminé', status: 'pending', date: null, note: '' },
        ]

        supabase.from('dossier_tracking').insert({
            num_dossier: orderRef,
            client_nom: customer_name,
            client_prenom: '',
            client_email: (customer_email || '').toLowerCase(),
            client_whatsapp: customer_phone || '',
            client_phone: customer_phone || '',
            service_type: 'Commande Boutique',
            service: 'boutique',
            statut: 'reception',
            etapes: orderSteps,
            progression: Math.round((1 / orderSteps.length) * 100),
            notes_internes: `Commande automatique.\nProduit: ${product_title || 'Panier'}\nMontant: ${validatedAmount} ${currency || 'XOF'}\nMéthode: ${payment_method}`,
        }).then(({ error: trackErr }) => {
            if (trackErr) console.error('[TRACKER] Boutique track error:', trackErr.message)
        })
        */

        return NextResponse.json(isProposalPayment ? { order_id: data.id, amount_xof: amountXof } : { order_id: data.id })
    } catch {
        return NextResponse.json(
            { error: 'Erreur serveur' },
            { status: 500 }
        )
    }
}
