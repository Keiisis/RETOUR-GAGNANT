// ══════════════════════════════════════════════════════════════
//  Encaissement des FRAIS DE CONSTITUTION DE DOSSIER logement (site web).
//
//  Pendant du parcours mobile : le prospect est déjà enregistré
//  (/api/logements/lead), le client règle ensuite les frais. Ici on VÉRIFIE le
//  paiement côté serveur puis on ouvre le dossier « Logement » dans
//  dossier_tracking, visible en admin et pour l'agent habilité.
//
//  Le montant fait autorité côté SERVEUR : il est relu depuis page_sections,
//  jamais accepté depuis le client (sinon n'importe qui paierait 1 FCFA).
//
//  Le site crée désormais sa commande avant le widget (dossier-fee/checkout) et
//  passe par /api/checkout/verify. Route gardée pour les pages déjà ouvertes.
// ══════════════════════════════════════════════════════════════
import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import { guardPublicBody } from '@/lib/api-guard'
import { VERIFY_LIMIT } from '@/lib/rate-limit'
import { facturerPaiementService } from '@/lib/service-invoice'
import { idCompteParEmail } from '@/lib/auth-lookup'
import { verifierKkiapay, reponseNonConfirmee, usagesTransaction, factureDeCePaiement, appartientAuClient } from '@/lib/mobile-paiement'
import { verifyFedapay, nonConfirme } from '@/lib/document-payment'
import { toXOFStrict } from '@/lib/server-rates'
import { logWebhookFailure } from '@/lib/payment-integrity'

const supabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL || '',
    process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '',
)

const FALLBACK_FEE = { amount: 250, currency: 'EUR' }
/** Tolérance d'écart sur le montant encaissé (arrondis de passerelle). */
const TOLERANCE_XOF = 50

async function feeConfig(): Promise<{ amount: number; currency: string }> {
    const { data } = await supabase
        .from('page_sections').select('content')
        .eq('page', 'logement').eq('section_key', 'form_settings').maybeSingle()
    const c = (data?.content || {}) as Record<string, unknown>
    const amount = Number(c.dossier_amount)
    return {
        amount: isFinite(amount) && amount > 0 ? amount : FALLBACK_FEE.amount,
        currency: String(c.dossier_currency || FALLBACK_FEE.currency).toUpperCase(),
    }
}

export async function POST(request: NextRequest) {
    // Confirmation d'un paiement : la page redemande tant que rien n'est tranché (lib/verifier-paiement).
    const guard = await guardPublicBody(request, 'logements/dossier', VERIFY_LIMIT)
    if (guard.rejection) return guard.rejection
    const body = (guard.body || {}) as Record<string, unknown>

    const provider = String(body.payment_provider || '').trim().toLowerCase()
    const txId = String(body.payment_tx_id || '').trim()
    const leadId = String(body.lead_id || '').trim() || null
    const nom = String(body.nom || '').trim()
    const email = String(body.email || '').trim().toLowerCase()
    const telephone = String(body.telephone || '').trim()
    const logementNom = String(body.logement_nom || '').trim() || null

    if (!txId) return NextResponse.json({ error: 'Référence de paiement manquante.' }, { status: 400 })
    if (!nom || (!email && !telephone)) {
        return NextResponse.json({ error: 'Nom et un moyen de contact requis.' }, { status: 400 })
    }

    /* Preuve exigée : la transaction relue chez le prestataire. Le nom d'un autre
       prestataire n'en est pas une (il ouvrait un dossier « payé », facture
       comprise, avec une référence inventée). */
    if (provider !== 'kkiapay' && provider !== 'fedapay') {
        return NextResponse.json({ success: false, error: 'Ce moyen de paiement doit être confirmé par nos équipes.' }, { status: 402 })
    }

    const fee = await feeConfig()
    const expectedXof = await toXOFStrict(fee.amount, fee.currency)
    if (expectedXof === null) {
        return NextResponse.json({ success: false, error: `Taux ${fee.currency} indisponible : vérification à reprendre.` }, { status: 503 })
    }

    // Une transaction n'ouvre qu'un dossier, et seulement si elle n'a rien payé d'autre.
    const { usages, erreur } = await usagesTransaction(supabase, txId)
    if (erreur) return NextResponse.json({ success: false, error: 'Vérification indisponible' }, { status: 503 })
    const deja = usages.find(u => u.table === 'dossier_tracking' && u.serviceType === 'Logement')
    if (deja) {
        // Identifiant rendu au seul payeur : un tiers qui connaît la transaction n'apprend rien du dossier.
        return NextResponse.json({ success: true, already: true, ...(appartientAuClient(deja, null, email) ? { dossier_id: deja.id } : {}) })
    }
    // Facture admise : celle née de CE paiement (essai concurrent).
    if (usages.some(u => !(factureDeCePaiement(u, txId) && appartientAuClient(u, null, email)))) {
        return NextResponse.json({ success: false, code: 'TRANSACTION_DEJA_UTILISEE', error: 'Transaction déjà utilisée pour un autre paiement.' }, { status: 409 })
    }

    // Montant CONFIRMÉ par la passerelle : c'est lui qui sera facturé.
    // Même contrat que /api/checkout/verify : 400 PAIEMENT_REFUSE, 202 { pending }, 502.
    let encaisseXof = 0
    if (provider === 'kkiapay') {
        const v = await verifierKkiapay(supabase, txId)
        if (!v.ok) {
            const r = reponseNonConfirmee(v)
            return NextResponse.json(r.corps, { status: r.status })
        }
        encaisseXof = v.montant
    } else {
        const v = await verifyFedapay(txId)
        if (!v.ok) {
            const r = nonConfirme(v.reason)
            return NextResponse.json({ success: false, code: r.code, pending: r.pending, error: r.error }, { status: r.status })
        }
        encaisseXof = Number(v.amount) || 0
    }
    if (encaisseXof + TOLERANCE_XOF < expectedXof) {
        // Argent encaissé, aucun dossier ouvert : trace pour régularisation.
        await logWebhookFailure(supabase, {
            provider, eventType: 'logement_montant_insuffisant', reference: txId,
            payload: { lead_id: leadId, nom, email, telephone, encaisse_xof: encaisseXof, attendu_xof: expectedXof },
            error: 'Frais de dossier Logement encaissés sous le tarif : dossier non ouvert, à régulariser.',
        })
        return NextResponse.json(
            { success: false, code: 'MONTANT_INCORRECT', error: 'Montant encaissé inférieur aux frais de dossier.' },
            { status: 400 },
        )
    }

    const nowIso = new Date().toISOString()
    const { data: dossier, error } = await supabase
        .from('dossier_tracking')
        .insert({
            num_dossier: `DOS-${Date.now().toString(36).toUpperCase()}`,
            client_nom: nom,
            client_prenom: String(body.prenom || '').trim() || '',
            client_email: email || '',
            client_phone: telephone || '',
            service_type: 'Logement',
            statut: 'reception',
            progression: 10,
            etapes: [],
            source: 'web',
            transaction_id: txId,
            payment_method: provider,
            notes: [
                'Frais de constitution de dossier réglés.',
                logementNom ? `Bien visé : ${logementNom}.` : 'Aucun bien précis : projet à qualifier.',
                leadId ? `Prospect : ${leadId}.` : null,
            ].filter(Boolean).join(' '),
            created_at: nowIso,
            updated_at: nowIso,
        })
        .select('id')
        .single()

    if (error) {
        // Index unique par transaction : un essai précédent vient d'ouvrir ce dossier.
        if (error.code === '23505') return NextResponse.json({ success: true, already: true })
        console.error('[logements/dossier]', error)
        return NextResponse.json({ error: error.message }, { status: 500 })
    }

    /* FACTURE + REÇU PAR EMAIL : des frais de dossier encaissés sont une
       prestation vendue. Ce parcours ouvrait le dossier et s'arrêtait là —
       aucune facture en comptabilité, aucun justificatif pour le client.
       Idempotente par transaction (`payment_transaction_id`), non bloquante :
       des frais déjà réglés ne doivent pas être refusés si le SMTP tousse. */
    if (encaisseXof > 0) {
        // Rattachement au compte, si le payeur en a un : sans lui, la facture
        // n'apparaîtrait pas dans « Mes documents » de l'application. Compte
        // dont l'e-mail D'AUTHENTIFICATION est celui saisi (pas client_profiles.email).
        const compte = email ? await idCompteParEmail(supabase, email) : null
        const r = await facturerPaiementService({
            transactionId: txId,
            montantXof: encaisseXof,
            libelle: logementNom
                ? `Frais de constitution de dossier Logement — ${logementNom}`
                : 'Frais de constitution de dossier Logement',
            clientId: compte,
            clientNom: nom,
            clientPrenom: String(body.prenom || '').trim() || '',
            clientEmail: email,
            clientPhone: telephone,
            provider,
            source: 'Site web — Logement',
            reference: dossier.id,
        })
        if (!r.ok) {
            await logWebhookFailure(supabase, {
                provider, eventType: 'facture_non_creee', reference: txId,
                payload: { dossier_id: dossier.id, encaisse_xof: encaisseXof, erreur: r.erreur },
                error: 'Frais de dossier Logement payés, facture non établie : la créer à la main, sinon la vente manque en comptabilité.',
            })
        }
    }

    // Le prospect passe en « traité » : les frais sont réglés, le dossier est ouvert.
    if (leadId) {
        await supabase.from('logement_leads')
            .update({ statut: 'traite' }).eq('id', leadId)
            .then(() => undefined, () => undefined)
    }

    return NextResponse.json({ success: true, dossier_id: dossier.id })
}
