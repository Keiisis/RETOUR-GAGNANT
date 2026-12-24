// ══════════════════════════════════════════════════════════════
//  Confirmation du paiement d'une inscription à un événement.
//
//  Partagée par PATCH /api/mobile/events (l'application) et le webhook
//  Kkiapay (branche `data.registration_id`) : sans ce filet, une place payée
//  dont l'application perdait la confirmation restait « pending ».
//  Règles : transaction vérifiée chez Kkiapay, neuve, couvrant le prix TTC
//  de CETTE place converti en XOF ; succès seulement si l'inscription est
//  réglée par cette transaction ; sinon trace pour l'équipe. Serveur uniquement.
// ══════════════════════════════════════════════════════════════
import type { SupabaseClient } from '@supabase/supabase-js'
import { facturerPaiementService } from '@/lib/service-invoice'
import { createTicketForRegistration } from '@/lib/event-tickets'
import { envoyerBilletParEmail } from '@/lib/event-ticket-email'
import { ttcFromHt } from '@/lib/tax'
import { toXOFStrict } from '@/lib/server-rates'
import { logWebhookFailure } from '@/lib/payment-integrity'
import { verifierKkiapay, montantCouvert, usagesTransaction, reponseNonConfirmee } from '@/lib/mobile-paiement'

export type TypeBillet = 'standard' | 'vip'

export interface EvenementPrix {
    price_standard: number | null
    price_vip: number | null
    currency: string | null
}

/** Prix d'une place : HT en devise de l'événement, TTC, et TTC en XOF (Kkiapay). */
export async function prixPlace(ev: EvenementPrix, type: TypeBillet) {
    const devise = String(ev.currency || 'XOF').toUpperCase()
    const ht = type === 'vip'
        ? Number(ev.price_vip || ev.price_standard || 0)
        : Number(ev.price_standard || 0)
    const ttc = ht > 0 ? ttcFromHt(ht, devise) : 0
    const ttcXof = ttc > 0 ? await toXOFStrict(ttc, devise) : 0
    return { devise, ht, ttc, ttcXof }
}

/**
 * Issue de la confirmation. `corps` et `status` : la réponse HTTP de la route.
 * `motif` : pour le webhook (trace ou non). `encaisse` : la transaction est
 * vérifiée chez Kkiapay (l'argent est arrivé).
 */
export interface IssueInscription {
    status: number
    corps: Record<string, unknown>
    motif: 'payee' | 'deja_payee' | 'introuvable' | 'non_payable' | 'devise' | 'indisponible'
        | 'transaction_utilisee' | 'non_confirme' | 'montant_insuffisant' | 'erreur'
    encaisse: boolean
}

const issue = (status: number, corps: Record<string, unknown>, motif: IssueInscription['motif'], encaisse = false): IssueInscription =>
    ({ status, corps, motif, encaisse })

/** 409 : paiement non rattaché à l'inscription (déjà réglée autrement). Trace si l'encaissement est vérifié. */
async function inscriptionNonPayable(db: SupabaseClient, regId: string, transactionId: string, statut: unknown, encaisse: boolean): Promise<IssueInscription> {
    if (encaisse) {
        await logWebhookFailure(db, {
            provider: 'kkiapay', eventType: 'inscription_non_payable', reference: transactionId,
            payload: { registration_id: regId, payment_status: statut ?? null },
            error: 'Paiement Kkiapay vérifié, inscription déjà réglée par une autre transaction : à régulariser.',
        })
    }
    return issue(409, {
        error: 'Paiement reçu, mais cette inscription est déjà réglée. L’équipe est prévenue et régularise.',
        code: 'COMMANDE_NON_PAYABLE',
    }, 'non_payable', encaisse)
}

/**
 * Règle l'inscription `registrationId` avec `transactionId`. Ne contrôle PAS
 * l'appartenance : l'appelant l'a fait (jeton) ou n'en a pas besoin (webhook,
 * transaction vérifiée au prix de cette place). `clientId` : compte à facturer
 * et à notifier, s'il est connu.
 */
export async function confirmerInscriptionPayee(
    db: SupabaseClient,
    o: { registrationId: string; transactionId: string; clientId: string | null },
): Promise<IssueInscription> {
    const { registrationId, transactionId, clientId } = o
    try {
        const { data: reg, error: regErr } = await db
            .from('event_registrations')
            .select('id, event_id, email, full_name, phone, amount_paid, payment_status, ticket_type, transaction_id')
            .eq('id', registrationId)
            .maybeSingle()
        if (regErr || !reg) return issue(404, { error: 'Inscription introuvable' }, 'introuvable')

        if (reg.payment_status === 'completed') {
            // Rejeu de la transaction qui a réglé CETTE inscription : succès idempotent.
            if (reg.transaction_id === transactionId) {
                return issue(200, { ok: true, message: 'Already paid', registration: { id: reg.id, payment_status: reg.payment_status, ticket_type: reg.ticket_type } }, 'deja_payee', true)
            }
            /* Inscription réglée autrement (autre transaction, ou sans
               transaction) : rien n'est rattaché, jamais un succès. Trace
               seulement si l'argent a vraiment été encaissé. */
            const v = await verifierKkiapay(db, transactionId)
            return inscriptionNonPayable(db, reg.id, transactionId, reg.payment_status, v.ok)
        }

        const { data: event, error: evErr } = await db
            .from('events').select('id, slug, title, price_standard, price_vip, currency').eq('id', reg.event_id).maybeSingle()
        if (evErr || !event) return issue(404, { error: 'Événement introuvable' }, 'introuvable')

        const prix = await prixPlace(event, reg.ticket_type === 'vip' ? 'vip' : 'standard')
        if (prix.ttcXof === null) {
            return issue(422, { error: 'Devise de l’événement non prise en charge.' }, 'devise')
        }

        const { usages, erreur } = await usagesTransaction(db, transactionId)
        if (erreur) return issue(503, { error: 'Vérification indisponible' }, 'indisponible')
        if (usages.some(u => !(u.table === 'event_registrations' && u.id === reg.id))) {
            return issue(409, { error: 'Transaction déjà utilisée' }, 'transaction_utilisee')
        }

        const verify = await verifierKkiapay(db, transactionId)
        if (!verify.ok) {
            // Refus 400 PAIEMENT_REFUSE, attente 202 { pending }, Kkiapay muet 502 : contrat de /api/checkout/verify.
            const r = reponseNonConfirmee(verify)
            return issue(r.status, r.corps, 'non_confirme')
        }
        if (!montantCouvert(verify.montant, Number(prix.ttcXof))) {
            // Argent encaissé, rien de rattaché : trace, que l'appel vienne de l'app ou du webhook.
            await logWebhookFailure(db, {
                provider: 'kkiapay', eventType: 'inscription_montant_insuffisant', reference: transactionId,
                payload: { registration_id: reg.id, encaisse_xof: verify.montant, attendu_xof: prix.ttcXof },
                error: 'Paiement Kkiapay vérifié, montant inférieur au prix de la place : inscription non réglée, à régulariser.',
            })
            return issue(400,
                { success: false, code: 'MONTANT_INCORRECT', error: `Montant encaissé insuffisant (${verify.montant} XOF pour ${prix.ttcXof} XOF). Référence : ${transactionId}` },
                'montant_insuffisant', true)
        }

        const { data: updated, error: updErr } = await db
            .from('event_registrations')
            .update({
                payment_status: 'completed',
                payment_method: 'kkiapay',
                transaction_id: transactionId,
                amount_paid: prix.ttc,
                currency: prix.devise,
            })
            .eq('id', registrationId)
            .neq('payment_status', 'completed')
            .select('id, payment_status, ticket_type')
            .maybeSingle()

        if (updErr) return issue(500, { error: updErr.message }, 'erreur', true)
        if (!updated) {
            // Réglée entre-temps : succès seulement si c'est par CETTE transaction.
            const { data: relue } = await db
                .from('event_registrations').select('payment_status, transaction_id').eq('id', registrationId).maybeSingle()
            if (relue?.payment_status === 'completed' && relue.transaction_id === transactionId) {
                return issue(200, { ok: true, message: 'Already paid', registration: { id: reg.id } }, 'deja_payee', true)
            }
            return inscriptionNonPayable(db, reg.id, transactionId, relue?.payment_status, true)
        }

        // Facture : établie par le seul appelant qui a réglé l'inscription.
        const [prenom, ...reste] = String(reg.full_name || '').split(' ')
        const r = await facturerPaiementService({
            transactionId,
            montantXof: verify.montant,
            libelle: `${event.title || 'Evenement'} : place ${reg.ticket_type === 'vip' ? 'VIP' : 'standard'}`,
            clientId,
            clientNom: reste.join(' ') || null,
            clientPrenom: prenom || null,
            clientEmail: reg.email || null,
            clientPhone: reg.phone || null,
            provider: 'kkiapay',
            source: 'Application mobile',
            reference: reg.id,
        }, db)
        if (!r.ok) {
            await logWebhookFailure(db, {
                provider: 'kkiapay', eventType: 'facture_non_creee', reference: transactionId,
                payload: { registration_id: reg.id, encaisse_xof: verify.montant, erreur: r.erreur },
                error: 'Place payée et confirmée, facture non établie : la créer à la main, sinon la vente manque en comptabilité.',
            })
        }

        const ticket = await createTicketForRegistration(db, {
            registrationId,
            eventId: reg.event_id,
            eventSlug: String(event.slug || event.title || 'RGB'),
            ticketType: String(reg.ticket_type || 'standard'),
        })
        if (ticket) {
            const envoi = await envoyerBilletParEmail(db, registrationId)
            if (!envoi.ok) console.error('[inscription-paiement] billet non envoye :', envoi.erreur)
        }

        if (clientId) {
            db.from('notifications').insert({
                user_id: clientId,
                title: 'Paiement confirmé !',
                body: `Votre paiement pour cet événement a été reçu. Réf : ${transactionId}.`,
                type: 'event',
                data: ticket ? { ticket_code: ticket.ticket_code } : null,
                is_read: false,
                created_at: new Date().toISOString(),
            }).then(() => null, () => null)
        }

        return issue(200, { ok: true, registration: updated, ticket }, 'payee', true)
    } catch (e) {
        return issue(500, { error: e instanceof Error ? e.message : 'Erreur serveur' }, 'erreur')
    }
}
