import { NextRequest, NextResponse } from 'next/server'
import { sendInvoiceEmail } from '@/lib/send-invoice-email'
import { fromHt, TVA_LABEL } from '@/lib/tax'
import { toXOFStrict } from '@/lib/server-rates'
import { getMobileUser, refusMobile, refusCompteSansEmail } from '@/lib/mobile-auth'
import { supabaseServeur as supabase } from '@/lib/supabase-serveur'
import { logWebhookFailure } from '@/lib/payment-integrity'
import { fraisLivraison, evaluerCoupon, COLONNES_COUPON, FRAIS_LIVRAISON_ZONE } from '@/lib/boutique-tarifs'
import {
    verifierKkiapay, montantCouvert, usagesTransaction, motifOuRien, estUuid,
} from '@/lib/mobile-paiement'

/* ════════════════════════════════════════════════════════════════════════════
   Mobile orders endpoint.
   - POST  : devis ; commande à payer AVANT le widget ({ a_payer }, 21/12) ;
             ancien parcours : commande après succès Kkiapay (verify + stock)
   - GET   : list current client's orders, detail (?order_id=), OR search by
             tracking_code (?tracking=xxx, public : le code fait office de secret)

   ⚠️ `orders` N'A PAS de colonne `client_id` (schéma PostgREST vérifié le
   2026-09-28). Cette route l'insérait et filtrait dessus : toute commande
   mobile échouait en 500 APRÈS encaissement, la liste « Mes commandes »
   aussi, et le détail répondait 404 (la garde de propriété lisait la même
   colonne absente). L'appartenance se fait donc par `customer_email`, pris
   sur le PROFIL rattaché au jeton, comparé sans jokers (motifEmailExact).

   Montant : mêmes règles que le web (/api/checkout) : barème de livraison
   par zone et coupon de lib/boutique-tarifs, TVA en sus sur les
   marchandises après remise, livraison hors TVA. `{ devis: true }` renvoie
   ce total AVANT paiement : l'application règle ce montant, jamais le sien.
   ════════════════════════════════════════════════════════════════════════════ */

interface CartItemPayload {
    product_id: string
    title?: string
    quantity: number
    unit_price?: number
}

interface ShippingPayload {
    address?: string | null
    city?: string | null
    postal?: string | null
    country?: string | null
    notes?: string | null
    /** Clé du barème FRAIS_LIVRAISON_ZONE (benin, afrique-ouest, europe…). */
    zone?: string | null
}

interface OrderBody {
    customer_name: string
    customer_phone: string
    customer_email?: string | null
    cart_items: CartItemPayload[]
    amount?: number
    transaction_id: string
    shipping?: ShippingPayload
    /** Identifiant rendu par /api/coupons/validate (comme coupon_id sur le web). */
    coupon_id?: string | null
    /** Vrai : calcul du total sans commande ni paiement. */
    devis?: boolean
    /** Vrai : commande `pending` créée AVANT le paiement ; rend { order_id, amount_xof }. */
    a_payer?: boolean
}

const CHAMPS_DETAIL = `
    id, customer_name, customer_email, customer_phone,
    amount, currency, payment_method, payment_status, transaction_id,
    cart_items, product_title, source,
    shipping_address, shipping_city, shipping_postal, shipping_country, shipping_notes,
    tracking_code, tracking_carrier, tracking_url, shipping_status,
    shipped_at, delivered_at, created_at, updated_at
`

const texte = (v: unknown, max = 300) => String(v ?? '').trim().slice(0, max)

// ─── GET : list client orders OR search by tracking_code ────────────────────
export async function GET(req: NextRequest) {
    try {
        const { searchParams } = new URL(req.url)
        const tracking = searchParams.get('tracking')
        const orderId = searchParams.get('order_id')

        // 1. Suivi par code (public) : le code fait office de secret.
        if (tracking) {
            const code = tracking.trim().toUpperCase().slice(0, 64)
            const { data: order, error } = await supabase
                .from('orders')
                .select(`
                    id, customer_name, amount, currency,
                    cart_items, product_title, payment_status,
                    shipping_city, shipping_country,
                    tracking_code, tracking_carrier, tracking_url, shipping_status,
                    shipped_at, delivered_at, created_at
                `)
                .eq('tracking_code', code)
                .maybeSingle()
            if (error) return NextResponse.json({ error: error.message }, { status: 500 })
            if (!order) return NextResponse.json({ found: false }, { status: 200 })

            const { data: events } = await supabase
                .from('order_tracking_events')
                .select('id, status, label, description, location, created_at')
                .eq('order_id', order.id)
                .order('created_at', { ascending: false })

            return NextResponse.json({ found: true, order, events: events || [] })
        }

        // Tout le reste exige l'identité dérivée du JETON (anti-IDOR).
        // Email du COMPTE d'authentification, jamais client_profiles.email (réécrivable).
        const compte = await getMobileUser(req)
        if (!compte) return refusMobile(req)
        const email = compte.email

        // 2. Détail : uniquement SA commande (sinon 404, sans rien révéler).
        if (orderId) {
            if (!estUuid(orderId) || !email) {
                return NextResponse.json({ error: 'Commande introuvable' }, { status: 404 })
            }
            const { data: order, error } = await supabase
                .from('orders')
                .select(CHAMPS_DETAIL)
                .eq('id', orderId)
                .ilike('customer_email', motifOuRien(email))
                .maybeSingle()
            if (error) return NextResponse.json({ error: error.message }, { status: 500 })
            if (!order) return NextResponse.json({ error: 'Commande introuvable' }, { status: 404 })

            const { data: events, error: evErr } = await supabase
                .from('order_tracking_events')
                .select('id, status, label, description, location, created_at')
                .eq('order_id', orderId)
                .order('created_at', { ascending: false })
            if (evErr) return NextResponse.json({ error: evErr.message }, { status: 500 })

            return NextResponse.json({ order, events: events || [] })
        }

        // 3. Liste : les commandes passées avec l'email du compte.
        if (!email) return NextResponse.json({ orders: [] })
        const { data: orders, error } = await supabase
            .from('orders')
            .select(`
                id, amount, currency, payment_method, payment_status, transaction_id,
                cart_items, product_title, source,
                tracking_code, tracking_carrier, shipping_status,
                shipped_at, delivered_at, created_at
            `)
            .ilike('customer_email', motifOuRien(email))
            // Paiement fermé sans rien lancer (commande à payer abandonnée) : pas une commande du client.
            .not('payment_status', 'in', '(abandoned,cancelled)')
            .order('created_at', { ascending: false })
            .limit(50)

        if (error) return NextResponse.json({ error: error.message }, { status: 500 })
        return NextResponse.json({ orders: orders || [] })
    } catch (e) {
        return NextResponse.json(
            { error: e instanceof Error ? e.message : 'Erreur serveur' },
            { status: 500 }
        )
    }
}

const estBenin = (pays: string) =>
    pays.normalize('NFD').replace(/[̀-ͯ]/g, '').trim().toLowerCase() === 'benin'

/* `price` (HT XOF) : lu par la facture de /api/checkout/verify et lib/erp-invoice. */
type Ligne = { product_id: string; title: string; quantity: number; unit_price: number; price: number; currency: string }
type Calcul =
    | { ok: false; status: number; error: string; code?: string }
    | {
        ok: true; lignes: Ligne[]; stocks: Map<string, number>
        sousTotalHt: number; remise: number; couponId: string | null; couponErreur: string | null
        tva: number; frais: number; zone: string; total: number
    }

/* Total d'une commande boutique, recalculé depuis la base : prix produits,
   barème de livraison et coupon de lib/boutique-tarifs (ceux de /api/checkout),
   TVA en sus sur les marchandises après remise, livraison ajoutée hors TVA.
   `dejaPaye` : l'argent est encaissé (ancienne app, qui n'envoie pas de zone) :
   zone absente = port à 0 et zone vide, la route prévient l'équipe. */
async function calculerCommande(body: OrderBody, dejaPaye = false): Promise<Calcul> {
    /* Zone : sans elle (ancienne version de l'app, envoi en file), seul le
       Bénin se déduit du pays. Ailleurs, pas de zone = pas de commande : avant,
       toute livraison était gratuite, même en Europe. */
    const pays = texte(body.shipping?.country, 80)
    const zone = texte(body.shipping?.zone, 40) || (estBenin(pays) ? 'benin' : '')
    if (!zone && !dejaPaye) return { ok: false, status: 400, code: 'ZONE_REQUISE', error: 'Choisissez la zone de livraison.' }
    const frais = zone ? fraisLivraison(zone) : 0
    if (frais === null) return { ok: false, status: 400, code: 'ZONE_INVALIDE', error: 'Zone de livraison invalide' }
    // Livraison gratuite = Bénin : une adresse à l'étranger ne l'obtient pas.
    if (zone && frais === 0 && !estBenin(pays)) {
        return { ok: false, status: 400, code: 'ZONE_INCOHERENTE', error: 'La livraison gratuite est réservée au Bénin : choisissez la zone de votre pays.' }
    }

    // Prix EN BASE (jamais ceux du téléphone).
    const productIds = [...new Set(body.cart_items.map(c => c.product_id))]
    const { data: dbProducts, error: prodErr } = await supabase
        .from('products')
        .select('id, price, sale_price, currency, stock, is_active, title')
        .in('id', productIds)
    if (prodErr) return { ok: false, status: 500, error: prodErr.message }
    if (!dbProducts || dbProducts.length !== productIds.length) {
        return { ok: false, status: 400, error: 'Un ou plusieurs produits introuvables' }
    }

    let sousTotalHt = 0
    const lignes: Ligne[] = []
    for (const item of body.cart_items) {
        const p = dbProducts.find(d => d.id === item.product_id)
        if (!p) return { ok: false, status: 400, error: `Produit ${item.product_id} introuvable` }
        if (!p.is_active) return { ok: false, status: 400, error: `Produit "${p.title}" indisponible` }
        const qty = parseInt(String(item.quantity), 10)
        if (!Number.isFinite(qty) || qty < 1 || qty > 1000) {
            return { ok: false, status: 400, error: `Quantité invalide pour "${p.title}"` }
        }
        if (Number(p.stock) < qty) {
            return { ok: false, status: 400, error: `Stock insuffisant pour "${p.title}" (reste ${p.stock})` }
        }
        const unit = (p.sale_price && p.sale_price < p.price) ? Number(p.sale_price) : Number(p.price)
        const unitXof = await toXOFStrict(unit, p.currency || 'XOF')
        if (unitXof === null) {
            return { ok: false, status: 400, error: `Devise non prise en charge pour "${p.title}"` }
        }
        sousTotalHt += unitXof * qty
        lignes.push({ product_id: p.id, title: String(p.title || ''), quantity: qty, unit_price: unitXof, price: unitXof, currency: 'XOF' })
    }

    /* Coupon : même évaluation que le web, sur le sous-total SERVEUR. Un
       coupon devenu invalide n'est pas appliqué (le paiement est alors
       insuffisant et la commande refusée plus bas). */
    let remise = 0
    let couponId: string | null = null
    let couponErreur: string | null = null
    const cid = texte(body.coupon_id, 64)
    if (cid) {
        const { data: coupon } = estUuid(cid)
            ? await supabase.from('coupons').select(COLONNES_COUPON).eq('id', cid).maybeSingle()
            : { data: null }
        const verdict = coupon ? evaluerCoupon(coupon, sousTotalHt) : { valide: false as const, erreur: 'Code promo invalide' }
        if (verdict.valide) { remise = verdict.remise; couponId = cid } else couponErreur = verdict.erreur
    }

    const { tva, ttc } = fromHt(Math.max(0, sousTotalHt - remise), 'XOF')
    return {
        ok: true, lignes, stocks: new Map(dbProducts.map(p => [p.id, Number(p.stock)])),
        sousTotalHt, remise, couponId, couponErreur, tva, frais, zone, total: ttc + frais,
    }
}

/* Colonnes communes à la commande à payer et à la commande née payée. */
function champsCommande(body: OrderBody, c: Extract<Calcul, { ok: true }>, email: string | null) {
    const shipping = body.shipping || {}
    return {
        customer_name: texte(body.customer_name, 200),
        customer_phone: texte(body.customer_phone, 40),
        customer_email: email,
        amount: c.total,
        currency: 'XOF',
        payment_method: 'kkiapay',
        cart_items: c.lignes,
        product_title: c.lignes.length === 1 ? c.lignes[0].title : `${c.lignes.length} articles`,
        quantity: c.lignes.reduce((s, l) => s + l.quantity, 0),
        source: 'mobile',
        shipping_address: texte(shipping.address) || null,
        shipping_city: texte(shipping.city, 120) || null,
        shipping_postal: texte(shipping.postal, 20) || null,
        shipping_country: texte(shipping.country, 80) || null,
        shipping_notes: texte(shipping.notes, 1000) || null,
        shipping_zone: c.zone || null,
        shipping_fee: c.frais,
        coupon_id: c.couponId,
    }
}

// ─── POST : devis, commande à payer, ou commande après paiement Kkiapay ─────
//   { devis: true }    → total, rien d'écrit.
//   { a_payer: true }  → commande `pending` au total SERVEUR, AVANT le widget :
//                        { order_id, amount_xof }. Le widget porte
//                        data.order_id ; /api/checkout/verify (ou le webhook
//                        Kkiapay si l'app perd la confirmation) la solde, puis
//                        lib/commande-apres-paiement fait coupon, stock et
//                        expédition une seule fois.
//   { transaction_id } → ancien parcours (commande née payée), gardé pour les
//                        versions installées et leur file de reprise.
export async function POST(req: NextRequest) {
    try {
        const body = (await req.json().catch(() => ({}))) as OrderBody
        const devis = body.devis === true
        const aPayer = !devis && body.a_payer === true

        // Identité : le jeton, jamais un client_id du corps. Sans jeton, commande
        // invitée (email saisi) : le paiement reste vérifié plus bas.
        const compte = await getMobileUser(req)
        if ((devis || aPayer) && !compte) return refusMobile(req)
        /* Compte sans e-mail : jamais de repli sur l'e-mail saisi (commande au
           compte, adresse d'un tiers). Refusé dès le devis, donc AVANT que
           l'application ne fasse payer. */
        if (compte && !compte.email) return refusCompteSansEmail()
        const emailCompte = compte?.email ?? ''

        const transactionId = texte(body.transaction_id, 128)
        if (!devis && !aPayer && !transactionId) {
            return NextResponse.json({ error: 'transaction_id manquant' }, { status: 400 })
        }
        if (!devis && (!texte(body.customer_name) || !texte(body.customer_phone))) {
            return NextResponse.json({ error: 'customer_name et customer_phone requis' }, { status: 400 })
        }
        if (!Array.isArray(body.cart_items) || body.cart_items.length === 0) {
            return NextResponse.json({ error: 'cart_items vide' }, { status: 400 })
        }
        if (body.cart_items.length > 50) {
            return NextResponse.json({ error: 'Trop d\'articles (max 50)' }, { status: 400 })
        }
        if (body.cart_items.some(c => !estUuid(c?.product_id))) {
            return NextResponse.json({ error: 'Produit invalide' }, { status: 400 })
        }

        // Devis : le total que l'application fera payer, rien d'écrit.
        if (devis) {
            const c = await calculerCommande(body)
            if (!c.ok) return NextResponse.json({ error: c.error, code: c.code }, { status: c.status })
            return NextResponse.json({
                devise: 'XOF',
                sous_total_ht: c.sousTotalHt,
                remise: c.remise,
                coupon_id: c.couponId,
                coupon_erreur: c.couponErreur,
                tva: c.tva,
                tva_label: TVA_LABEL,
                zone: c.zone,
                frais_livraison: c.frais,
                zones: FRAIS_LIVRAISON_ZONE,
                total: c.total,
            })
        }

        // Commande à payer : rien n'est décrémenté ni compté avant le paiement.
        if (aPayer) {
            const c = await calculerCommande(body)
            if (!c.ok) return NextResponse.json({ error: c.error, code: c.code }, { status: c.status })
            // Coupon refusé : jamais un autre total que celui que le client a vu.
            if (texte(body.coupon_id, 64) && !c.couponId) {
                return NextResponse.json({ error: c.couponErreur || 'Code promo invalide', code: 'COUPON_INVALIDE' }, { status: 400 })
            }
            const { data: order, error: orderErr } = await supabase
                .from('orders')
                .insert({ ...champsCommande(body, c, emailCompte), payment_status: 'pending' })
                .select('id')
                .single()
            if (orderErr || !order) {
                console.error('[mobile/orders] commande à payer non créée :', orderErr?.message)
                return NextResponse.json({ error: 'Commande non créée. Réessayez dans un instant.' }, { status: 500 })
            }
            return NextResponse.json({ order_id: order.id, amount_xof: c.total })
        }

        // Idempotence : rejeu de la même transaction (file de reprise mobile).
        const { data: existing, error: exErr } = await supabase
            .from('orders')
            .select('id, payment_status, customer_email')
            .eq('transaction_id', transactionId)
            .maybeSingle()
        if (exErr) return NextResponse.json({ error: exErr.message }, { status: 500 })
        if (existing) {
            const aLui = !emailCompte
                || String(existing.customer_email || '').trim().toLowerCase() === emailCompte
            if (existing.payment_status === 'completed' && aLui) {
                return NextResponse.json({ ok: true, order_id: existing.id, message: 'Already processed' })
            }
            return NextResponse.json({ error: 'Transaction déjà utilisée' }, { status: 409 })
        }

        // Transaction déjà consommée par un autre parcours (billet, dossier, facture…).
        const { usages, erreur: errUsage } = await usagesTransaction(supabase, transactionId)
        if (errUsage) return NextResponse.json({ error: 'Vérification indisponible' }, { status: 503 })
        if (usages.length > 0) {
            return NextResponse.json({ error: 'Transaction déjà utilisée' }, { status: 409 })
        }

        // Verify payment
        const verify = await verifierKkiapay(supabase, transactionId)
        if (!verify.ok) {
            return NextResponse.json(
                { error: `Paiement non confirmé (${verify.status})` },
                { status: 402 }
            )
        }

        // Argent encaissé : tout refus prévient l'équipe (une trace par transaction, la file de l'app rejoue).
        const tracer = (eventType: string, error: string, details: Record<string, unknown> = {}) => logWebhookFailure(supabase, {
            provider: 'kkiapay', eventType, reference: transactionId, error, unique: true,
            payload: { encaisse_xof: verify.montant, client: texte(body.customer_name, 200), telephone: texte(body.customer_phone, 40), ...details },
        })
        const nonEnregistree = (motif: string) => tracer('commande_mobile_non_enregistree',
            `Commande de l'application payée mais non enregistrée : ${motif.replace(/\.$/, '')}. Vérifier d'abord qu'elle n'existe pas (l'application réessaie seule), puis livrer ou rembourser.`,
            { articles: body.cart_items, pays: texte(body.shipping?.country, 80) })

        const c = await calculerCommande(body, true)
        if (!c.ok) {
            await nonEnregistree(c.error)
            return NextResponse.json({ error: `${c.error} Référence : ${transactionId}`, code: c.code }, { status: c.status })
        }
        const { lignes } = c

        /* Le MONTANT ENCAISSÉ par la passerelle doit couvrir le total TTC
           livraison comprise. L'ancien repli « au HT » est retiré : il laissait
           passer une commande réglée sans la TVA. */
        if (!montantCouvert(verify.montant, c.total)) {
            await nonEnregistree(`montant insuffisant (${verify.montant} XOF reçus pour ${c.total} XOF)`)
            return NextResponse.json(
                { error: `Montant encaissé insuffisant (${verify.montant} XOF pour ${c.total} XOF). Référence : ${transactionId}`, code: 'MONTANT_INSUFFISANT' },
                { status: 402 },
            )
        }
        const chargedAmount = c.total

        // L'email du COMPTE porte la commande (c'est lui qui la retrouve dans
        // « Mes commandes ») ; sans compte, l'email saisi.
        const emailSaisi = texte(body.customer_email, 254).toLowerCase() || null
        const emailCommande = emailCompte || emailSaisi
        const orderPayload = {
            ...champsCommande(body, c, emailCommande),
            payment_status: 'completed',
            transaction_id: transactionId,
            shipping_status: 'preparing',
        }
        const { data: order, error: orderErr } = await supabase
            .from('orders')
            .insert(orderPayload)
            .select('id')
            .single()

        if (orderErr || !order) {
            console.error('[mobile/orders] Insert error:', orderErr?.message)
            // 23505 : la même transaction vient d'être enregistrée par un envoi simultané, rien n'est perdu.
            if (orderErr?.code !== '23505') await nonEnregistree(`écriture refusée par la base (${orderErr?.message || 'erreur inconnue'})`)
            return NextResponse.json({ error: orderErr?.message || 'Erreur création commande' }, { status: 500 })
        }

        if (!c.zone) {
            await tracer('port_non_percu',
                'Port non perçu : commande payée depuis une ancienne version de l’application, sans zone de livraison. Fixer la zone et régler le port avec le client avant expédition.',
                { order_id: order.id, pays: texte(body.shipping?.country, 80), ville: texte(body.shipping?.city, 120) })
        }

        /* Usage du coupon, par la même fonction SQL que le web. Ici la commande
           est déjà PAYÉE : on ne l'annule pas si le compteur échoue, on le trace. */
        if (c.couponId) {
            const { error: incrErr } = await supabase.rpc('increment_coupon_use', { c_id: c.couponId })
            if (incrErr) console.error('[mobile/orders] increment_coupon_use :', c.couponId, incrErr.message)
        }

        // Stock decrement (quantités validées ci-dessus, pas celles du corps brut)
        for (const l of lignes) {
            const stock = c.stocks.get(l.product_id)
            if (stock === undefined) continue
            const { error: stockErr } = await supabase
                .from('products')
                .update({ stock: Math.max(0, stock - l.quantity) })
                .eq('id', l.product_id)
            if (stockErr) console.error('[mobile/orders] stock non décrémenté :', l.product_id, stockErr.message)
        }

        // Initial tracking event (preparation started)
        const { error: trkErr } = await supabase.from('order_tracking_events').insert({
            order_id: order.id,
            status: 'preparing',
            label: 'Commande en préparation',
            description: 'Votre commande a été confirmée et est en cours de préparation par notre équipe.',
        })
        if (trkErr) console.error('[mobile/orders] suivi initial non créé :', trkErr.message)

        // ── Envoi email facture (best-effort, ne bloque pas la réponse) ──
        // E-mail du COMPTE d'abord : la facture d'un compte ne part pas vers une adresse saisie.
        const destinataire = emailCompte || emailSaisi
        if (destinataire) {
            // Liens de l'e-mail : adresse du site configurée, jamais l'en-tête Origin de l'appelant.
            const baseUrl = process.env.NEXT_PUBLIC_SITE_URL || 'https://www.retourgagnantbenin.bj'
            sendInvoiceEmail({
                orderId: order.id,
                toEmail: destinataire,
                baseUrl,
            }).catch(e => console.error('[mobile/orders] sendInvoiceEmail failed:', e))
        }

        return NextResponse.json({ ok: true, order_id: order.id, amount: chargedAmount, currency: 'XOF' })
    } catch (e) {
        console.error('[mobile/orders] Exception:', e)
        return NextResponse.json(
            { error: e instanceof Error ? e.message : 'Erreur serveur' },
            { status: 500 }
        )
    }
}
