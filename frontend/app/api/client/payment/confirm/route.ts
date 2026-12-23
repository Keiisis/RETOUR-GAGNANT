import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import { createServerClient } from '@supabase/ssr'
import Stripe from 'stripe'
import { toXOFStrict } from '@/lib/server-rates'
import { paiementStripeSuffisant, chargerTauxServeur } from '@/lib/stripe-montant'
import { logWebhookFailure } from '@/lib/payment-integrity'
import { confirmDocumentPayment, resteDuDocument, sendDocumentPaymentEmails, transactionDuDocument, nonRattache, soldeRefuse, transactionAilleurs } from '@/lib/document-payment'

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!
const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
const supabase = createClient(supabaseUrl, process.env.SUPABASE_SERVICE_ROLE_KEY!)

// ══════════════════════════════════════════════════════════════
// POST /api/client/payment/confirm : confirme le paiement d'une FACTURE
//
// SÉCURITÉ (corrige un bypass de paiement) :
//   1. Identité dérivée de la SESSION (cookies), jamais du corps.
//   2. Vérification propriétaire : la facture doit appartenir au client connecté.
//   3. Vérification SERVEUR de la transaction auprès du prestataire (statut réussi
//      + montant) AVANT de marquer « payé ». Sans ça, on pouvait solder une
//      facture sans payer.
// ══════════════════════════════════════════════════════════════

// ── Identité vérifiée via la session Supabase (cookies) ──
async function getSessionUser(request: NextRequest): Promise<{ id: string; email: string } | null> {
    try {
        const supa = createServerClient(supabaseUrl, supabaseAnonKey, {
            cookies: { getAll: () => request.cookies.getAll(), setAll: () => {} },
        })
        const { data: { user } } = await supa.auth.getUser()
        if (!user) return null
        return { id: user.id, email: (user.email || '').toLowerCase() }
    } catch { return null }
}

async function getSettings(keys: string[]): Promise<Record<string, string>> {
    const { data } = await supabase.from('settings').select('key, value').in('key', keys)
    const m: Record<string, string> = {}
    for (const r of data || []) m[r.key] = r.value
    return m
}

interface VerifyResult { ok: boolean; reason: string; amount?: number; currency?: string }

/* Le montant encaissé (Stripe, PayPal) couvre-t-il le reste dû ? Comparaison en XOF par
   l'autorité serveur (toXOFStrict, table currencies), comme /api/checkout/verify
   et confirmDocumentPayment (tolérance 2 %). Jamais vrai par défaut : l'ancienne
   règle acceptait un montant absent et toute facture hors XOF, donc une facture
   en EUR se soldait avec un petit paiement. Stripe : unités mineures, même règle
   que verify (paiementStripeSuffisant). Montant absent ou taux inconnu = refus. */
async function amountOk(provider: string, v: VerifyResult, du: number, devise: string): Promise<boolean> {
    const montant = Number(v.amount)
    if (v.amount === undefined || v.amount === null || !Number.isFinite(montant) || montant <= 0) return false
    if (provider === 'stripe') {
        await chargerTauxServeur(supabase)
        return paiementStripeSuffisant(montant, String(v.currency || ''), du, devise)
    }
    const [recuXof, attenduXof] = await Promise.all([
        toXOFStrict(montant, v.currency || 'XOF'),
        toXOFStrict(du, devise || 'XOF'),
    ])
    if (recuXof === null || attenduXof === null || attenduXof <= 0) return false
    return recuXof >= Math.floor(attenduXof * 0.98)
}

async function verifyStripe(txId: string): Promise<VerifyResult> {
    const s = await getSettings(['stripe_secret_key'])
    if (!s.stripe_secret_key) return { ok: false, reason: 'stripe_config_missing' }
    const stripe = new Stripe(s.stripe_secret_key)
    const pi = await stripe.paymentIntents.retrieve(txId)
    return { ok: pi.status === 'succeeded', reason: pi.status, amount: pi.amount_received || pi.amount, currency: pi.currency }
}

async function verifyPaypal(orderId: string): Promise<VerifyResult> {
    const s = await getSettings(['paypal_client_id', 'paypal_client_secret', 'paypal_sandbox'])
    if (!s.paypal_client_id || !s.paypal_client_secret) return { ok: false, reason: 'paypal_config_missing' }
    const base = s.paypal_sandbox === 'true' ? 'https://api-m.sandbox.paypal.com' : 'https://api-m.paypal.com'
    const tok = await fetch(`${base}/v1/oauth2/token`, {
        method: 'POST',
        headers: {
            Authorization: `Basic ${Buffer.from(`${s.paypal_client_id}:${s.paypal_client_secret}`).toString('base64')}`,
            'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: 'grant_type=client_credentials',
    })
    if (!tok.ok) return { ok: false, reason: `paypal_token_${tok.status}` }
    const tokenData = await tok.json()
    const res = await fetch(`${base}/v2/checkout/orders/${orderId}`, { headers: { Authorization: `Bearer ${tokenData.access_token}` } })
    if (!res.ok) return { ok: false, reason: `paypal_http_${res.status}` }
    const d = await res.json()
    /* APPROVED : le client a accepté, rien n'est débité. Même COMPLETED ne suffit pas (capture
       refusée ou en attente) : seule compte la capture terminée, à son montant. */
    const capture = d?.purchase_units?.[0]?.payments?.captures?.[0]
    const montant = capture?.amount
    return {
        ok: d?.status === 'COMPLETED' && capture?.status === 'COMPLETED',
        reason: capture?.status || d?.status || 'unknown',
        amount: montant?.value !== undefined ? parseFloat(String(montant.value)) : undefined,
        currency: montant?.currency_code ? String(montant.currency_code).toUpperCase() : undefined,
    }
}

export async function POST(req: NextRequest) {
    try {
        const body = await req.json()
        const { doc_id, provider, transaction_id } = body

        if (!doc_id || !provider) {
            return NextResponse.json({ error: 'Paramètres manquants' }, { status: 400 })
        }

        // 1. Identité vérifiée (session) : jamais le corps
        const sessionUser = await getSessionUser(req)
        if (!sessionUser) return NextResponse.json({ error: 'Non authentifié' }, { status: 401 })

        // 2. Charger la facture
        const { data: doc } = await supabase
            .from('documents_financiers')
            .select('id, status, client_id, client_email, total, currency, type, payment_transaction_id')
            .eq('id', doc_id)
            .single()
        if (!doc) return NextResponse.json({ error: 'Document introuvable' }, { status: 404 })

        // Propriété : la facture appartient au client CONNECTÉ
        const owns = doc.client_id === sessionUser.id ||
            (doc.client_email || '').toLowerCase() === sessionUser.email
        if (!owns) return NextResponse.json({ error: 'Accès refusé' }, { status: 403 })

        if (doc.type !== 'facture') {
            return NextResponse.json({ error: 'Ce document n\'est pas une facture' }, { status: 400 })
        }
        // 3. Vérification serveur de la transaction auprès du prestataire
        if (!transaction_id) {
            return NextResponse.json({ error: 'transaction_id requis' }, { status: 400 })
        }
        /* Kkiapay, FedaPay : même confirmation que le portail, l'app et le webhook. Le montant
           exigé est le RESTE DÛ (l'ancien contrôle exigeait le total : après un acompte, le solde
           était refusé), et les refus suivent le contrat de /api/checkout/verify. */
        if (provider === 'kkiapay' || provider === 'fedapay') {
            const r = await confirmDocumentPayment({ docId: String(doc.id), provider, transactionId: String(transaction_id) })
            if (r.pending) return NextResponse.json({ success: false, pending: true }, { status: 202 })
            if (!r.success) return NextResponse.json({ success: false, error: r.error, code: r.code }, { status: r.status || 500 })
            return NextResponse.json({ success: true, already_paid: !!r.alreadyPaid })
        }
        /* Déjà payée : succès SEULEMENT si cette transaction lui est rattachée.
           Sinon le paiement (vérifié plus bas) n'est rattaché à rien : 409. */
        if (doc.status === 'paye') {
            const sienne = await transactionDuDocument(doc_id, doc.payment_transaction_id, String(transaction_id))
            if (sienne === null) return NextResponse.json({ error: 'Vérification indisponible' }, { status: 503 })
            if (sienne) return NextResponse.json({ success: true, already_paid: true })
        }
        // Transaction déjà consommée ailleurs (commande, billet, dossier, autre document…) : rien n'est réglé ici.
        const ailleurs = await transactionAilleurs(doc_id, String(transaction_id))
        if (ailleurs === null) return NextResponse.json({ error: 'Vérification indisponible' }, { status: 503 })
        if (ailleurs) {
            return NextResponse.json({ error: 'Transaction déjà utilisée pour un autre paiement.', code: 'TRANSACTION_DEJA_UTILISEE' }, { status: 409 })
        }
        let verify: VerifyResult
        switch (provider) {
            case 'stripe':  verify = await verifyStripe(transaction_id); break
            case 'paypal':  verify = await verifyPaypal(transaction_id); break
            default:
                return NextResponse.json({ error: 'Prestataire non supporté' }, { status: 400 })
        }

        if (!verify.ok) {
            console.warn(`[client/payment/confirm] Vérif échouée provider=${provider} raison=${verify.reason}`)
            return NextResponse.json({ error: `Paiement non confirmé (${verify.reason})` }, { status: 402 })
        }
        const du = await resteDuDocument(supabase, doc)
        if (!du) return NextResponse.json({ error: 'Vérification indisponible' }, { status: 503 })
        if (doc.status !== 'paye' && !(await amountOk(String(provider), verify, du.resteDevise, doc.currency))) {
            console.warn(`[client/payment/confirm] Montant divergent reste=${du.resteXOF} XOF prov=${verify.amount} ${verify.currency || ''}`)
            // Argent encaissé, rien de rattaché : trace pour régularisation.
            await logWebhookFailure(supabase, {
                provider: String(provider), eventType: 'document_montant_insuffisant', reference: String(transaction_id),
                payload: { document_id: doc_id, encaisse: verify.amount ?? null, devise: verify.currency ?? null, attendu_xof: du.resteXOF },
                error: 'Paiement vérifié chez le prestataire, montant inférieur au dû : facture non soldée, à régulariser.',
            })
            return NextResponse.json({ error: 'Montant encaissé insuffisant pour cette facture.', code: 'MONTANT_INCORRECT' }, { status: 400 })
        }
        if (doc.status === 'paye') {
            const r = await nonRattache(doc_id, String(provider), String(transaction_id), doc.status)
            return NextResponse.json({ error: r.error, code: r.code }, { status: r.status })
        }

        // 4. Marquer payé (garde atomique : uniquement si encore impayé)
        const { data: updated, error: updateError } = await supabase
            .from('documents_financiers')
            .update({
                status: 'paye',
                payment_provider: provider,
                payment_transaction_id: transaction_id,
                paid_at: new Date().toISOString(),
            })
            .eq('id', doc_id)
            .neq('status', 'paye')
            .select('id')

        if (updateError) {
            const r = await soldeRefuse(doc_id, String(provider), String(transaction_id), updateError)
            return NextResponse.json({ error: r.error, code: r.code }, { status: r.status })
        }
        if (!updated || updated.length === 0) {
            // Soldée entre-temps : succès seulement si c'est par CETTE transaction.
            const { data: relu } = await supabase
                .from('documents_financiers').select('status, payment_transaction_id').eq('id', doc_id).maybeSingle()
            if (relu?.status === 'paye' && relu.payment_transaction_id === transaction_id) {
                return NextResponse.json({ success: true, already_paid: true })
            }
            const r = await nonRattache(doc_id, String(provider), String(transaction_id), relu?.status)
            return NextResponse.json({ error: r.error, code: r.code }, { status: r.status })
        }

        // Garde atomique gagnée → alerte équipe + reçu client (fire-and-forget,
        // une seule fois : le webhook trouvera le document déjà payé).
        void sendDocumentPaymentEmails(doc_id, provider, transaction_id)

        return NextResponse.json({ success: true })
    } catch (err) {
        console.error('Erreur API client/payment/confirm:', err)
        return NextResponse.json({ error: err instanceof Error ? err.message : 'Erreur interne' }, { status: 500 })
    }
}
