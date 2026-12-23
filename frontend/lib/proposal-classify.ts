// ══════════════════════════════════════════════════════════════
//  CLASSIFICATION D'UN PAIEMENT DE PROPOSITION / LIEN DE PAIEMENT
//  AUTORITÉ UNIQUE et IDEMPOTENTE : appelée par TOUS les chemins de
//  succès (checkout/verify, webhooks via erp-invoice, proposal-paid).
//  Empêche les DOUBLONS : une proposition payée ne produit QU'UN seul
//  enregistrement comptable, dans la catégorie choisie à la création
//  du lien (marqueur [CAT:x] dans notes) :
//   - factures (défaut) : 1 facture (onglet Factures) + la commande
//     boutique redondante est supprimée
//   - boutique          : la commande reste (onglet Boutique), pas de facture
//   - paiements         : 1 encaissement direct (onglet Paiements) + commande supprimée
// ══════════════════════════════════════════════════════════════

import type { SupabaseClient } from '@supabase/supabase-js'
import { nextDocumentNumber } from './document-numbering'
import { sendDocumentPaymentEmails } from './document-payment'
import { sendEmail } from './email'
import { insertOnce, logWebhookFailure } from './payment-integrity'
import { refProposition } from './mobile-paiement'
import { fromHt, TVA_RATE } from './tax'

/* La commande d'origine. Les colonnes `transaction_id` et `client_id` existent
   en base mais manquaient à ce type : la facture de proposition ne portait donc
   ni la transaction (introuvable depuis l'application) ni le compte du client
   (paraphe impossible à apposer). */
type OrderLike = {
    id?: string
    amount?: number
    currency?: string
    transaction_id?: string | null
    payment_method?: string | null
    client_id?: string | null
    cart_items?: unknown
} | null | undefined

const SITE = process.env.NEXT_PUBLIC_SITE_URL || 'https://www.retourgagnantbenin.bj'
const CUR_SYM: Record<string, string> = { XOF: 'FCFA', EUR: '€', USD: '$', GBP: '£' }
const fmtMoney = (n: number, c: string) => `${Math.round(n).toLocaleString('fr-FR')} ${CUR_SYM[c] || c}`

/** Reçu de paiement léger (encaissement direct sans facture : catégorie « paiements »). */
async function sendSimplePaymentReceipt(email: string, name: string, libelle: string, montant: number, currency: string): Promise<void> {
    const esc = (s: unknown) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    await sendEmail({
        to: email,
        subject: `Reçu de paiement : ${libelle} : ${fmtMoney(montant, currency)}`,
        html: `
        <div style="font-family:'Segoe UI',Helvetica,Arial,sans-serif;max-width:600px;margin:0 auto;background:#fff;border:1px solid #e5e7eb;border-radius:14px;overflow:hidden">
          <div style="height:5px;background:linear-gradient(90deg,#008751 0 33%,#FCD116 33% 66%,#E8112D 66% 100%)"></div>
          <div style="background:linear-gradient(135deg,#006b40,#008751);padding:26px 32px;text-align:center">
            <h1 style="color:#fff;font-size:20px;font-weight:800;margin:0">Retour Gagnant Bénin</h1>
            <p style="color:#FCD116;font-size:11px;text-transform:uppercase;letter-spacing:3px;margin:6px 0 0;font-weight:700">Reçu de paiement</p>
          </div>
          <div style="padding:30px 34px;color:#1f2937;font-size:15px;line-height:1.8">
            <p>Cher(e) ${esc(name)},</p>
            <p>Nous accusons réception de votre paiement pour <strong>${esc(libelle)}</strong>. Merci de votre confiance.</p>
            <div style="background:#f0fdf6;border:1px solid rgba(0,135,81,0.2);border-radius:10px;padding:18px;text-align:center;margin:18px 0">
              <p style="margin:0;font-size:11px;font-weight:800;color:#047857;text-transform:uppercase;letter-spacing:.15em">Montant réglé</p>
              <p style="margin:6px 0 0;font-size:28px;font-weight:900;color:#008751">${esc(fmtMoney(montant, currency))}</p>
            </div>
            <p style="color:#6b7280;font-size:13px">Pour toute question, contactez-nous au +229 01 60 32 21 21.</p>
          </div>
          <div style="padding:14px 32px;background:#0d1117;text-align:center">
            <p style="margin:0;color:#6b7280;font-size:11px">Ce reçu vaut preuve de paiement : &copy; ${new Date().getFullYear()} Retour Gagnant Bénin : <a href="${SITE}" style="color:#008751;text-decoration:none">${SITE.replace('https://', '')}</a></p>
          </div>
        </div>`,
        context: 'proposal_payment_receipt',
        relatedId: email,
    })
}

/**
 * Passe la proposition « payée ». Transition CONDITIONNELLE : seule la
 * première bascule rend une ligne, et seule elle envoie la confirmation de
 * voyage (jamais pour un lien de paiement : classifyProposalPayment envoie
 * déjà le reçu RGB). Appelée par le serveur au solde de la commande
 * (lib/commande-apres-paiement : verify, webhooks Kkiapay / FedaPay) et par
 * /api/ai/proposal-paid, après vérification d'une commande payée.
 * `montantPaye` : montant de la commande, affiché au client (sélection « à la carte » : pas le total).
 * Rend true au premier passage, false si déjà payée, null si l'écriture échoue.
 */
export async function marquerPropositionPayee(supabase: SupabaseClient, proposalId: string, montantPaye?: number | null): Promise<boolean | null> {
    const { data: bascule, error } = await supabase
        .from('ai_client_proposals')
        .update({ status: 'paid' })
        .eq('id', proposalId)
        .or('status.is.null,status.neq.paid')
        .select('id')
    if (error) {
        console.error('[marquerPropositionPayee]', proposalId, error.message)
        return null
    }
    if ((bascule || []).length === 0) return false

    try {
        const { data: proposal } = await supabase
            .from('ai_client_proposals')
            .select('client_email, client_name, destination, total_amount, currency, notes')
            .eq('id', proposalId)
            .maybeSingle()
        const email = String(proposal?.client_email || '').trim().toLowerCase()
        const lienDePaiement = String(proposal?.notes || '').startsWith('LIEN-PAIEMENT')
        if (proposal && !lienDePaiement && /^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+$/.test(email)) {
            const esc = (v: string) => v.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] as string))
            const devise = String(proposal.currency || 'XOF').toUpperCase()
            const paye = Number(montantPaye) || Number(proposal.total_amount) || 0
            const montant = devise === 'USD' ? `$${Math.round(paye).toLocaleString('fr-FR')}` : fmtMoney(paye, devise)
            const nom = esc(String(proposal.client_name || '').trim())
            const envoi = await sendEmail({
                to: email,
                subject: `Confirmation de réservation : Voyage ${proposal.destination || 'au Bénin'}`,
                context: 'proposal_travel_confirmation',
                relatedId: proposalId,
                html: `
                        <div style="font-family: system-ui, sans-serif; max-width: 600px; margin: 0 auto; background: #0f141e; color: white; border-radius: 16px; overflow: hidden;">
                            <div style="background: linear-gradient(135deg, #F59E0B, #D97706); padding: 32px; text-align: center;">
                                <h1 style="margin: 0; font-size: 28px; color: #0f141e; font-weight: 900;">Retour Gagnant</h1>
                                <p style="margin: 8px 0 0; color: #0f141e; opacity: 0.8; font-size: 14px;">Votre voyage est confirmé !</p>
                            </div>
                            <div style="padding: 32px;">
                                <h2 style="color: #F59E0B; font-size: 22px; margin-bottom: 8px;">Bonjour ${nom || 'cher client'} </h2>
                                <p style="color: #94a3b8; line-height: 1.8;">Nous avons bien reçu votre paiement pour votre voyage à <strong style="color: white;">${esc(String(proposal.destination || ''))}</strong>.</p>
                                <div style="background: rgba(255,255,255,0.05); border: 1px solid rgba(255,255,255,0.1); border-radius: 12px; padding: 24px; margin: 24px 0;">
                                    <p style="color: #94a3b8; margin: 0 0 4px; font-size: 12px; text-transform: uppercase; letter-spacing: 2px;">Montant payé</p>
                                    <p style="color: #F59E0B; font-size: 32px; font-weight: 900; margin: 0;">${montant}</p>
                                </div>
                                <p style="color: #94a3b8; line-height: 1.8;">Notre équipe va préparer tous les détails de votre séjour. Un agent vous contactera sous 24h pour finaliser les derniers arrangements.</p>
                                <p style="color: #64748b; font-size: 12px; margin-top: 32px; border-top: 1px solid rgba(255,255,255,0.05); padding-top: 16px;">© ${new Date().getFullYear()} Retour Gagnant : Voyages d'exception au Bénin</p>
                            </div>
                        </div>`,
            })
            if (!envoi.success) console.error('[marquerPropositionPayee] confirmation non envoyée :', proposalId)
        }
    } catch (e) {
        console.warn('[marquerPropositionPayee] confirmation non envoyée :', e instanceof Error ? e.message : e)
    }
    return true
}

export function extractCategory(notes: string | null | undefined): 'factures' | 'boutique' | 'paiements' {
    const m = String(notes || '').match(/\[CAT:(\w+)\]/)
    const c = m?.[1]
    return c === 'boutique' || c === 'paiements' ? c : 'factures'
}

/** `reference` écrite quand la commande ne porte aucune transaction (et sur les lignes d'avant le 22/12/2026). */
const REFERENCE_SANS_TX = 'Lien de paiement'

/**
 * Retire la commande redondante, SEULEMENT si l'écriture comptable porte sa
 * transaction : après la suppression, cette écriture est la seule trace qui
 * empêche la transaction de resservir et que verify retrouve. Écriture sans
 * transaction : elle la reçoit. Écriture réglée par une AUTRE transaction :
 * second débit de la même proposition, la commande reste et l'équipe est prévenue.
 */
async function retirerCommande(
    supabase: SupabaseClient,
    order: OrderLike,
    proposalId: string,
    ecriture: { table: 'documents_financiers' | 'paiements_manuels'; colonne: 'payment_transaction_id' | 'reference'; id: string; tx: string | null },
): Promise<void> {
    if (!order?.id) return
    const tx = String(order.transaction_id || '').trim()
    if (tx && ecriture.tx !== tx) {
        const libre = !ecriture.tx || ecriture.tx === REFERENCE_SANS_TX
        const { error } = libre
            ? await supabase.from(ecriture.table).update({ [ecriture.colonne]: tx }).eq('id', ecriture.id)
            : { error: null }
        if (!libre || error) {
            await logWebhookFailure(supabase, {
                provider: String(order.payment_method || 'inconnu'),
                eventType: libre ? 'proposition_transaction_non_inscrite' : 'proposition_double_paiement', reference: tx,
                payload: { order_id: order.id, proposal_id: proposalId, ecriture: ecriture.id, transaction_ecriture: ecriture.tx },
                error: libre
                    ? `Transaction non inscrite sur l’écriture comptable, commande conservée. ${error?.message ?? ''}`
                    : 'Proposition déjà réglée par une autre transaction : second encaissement à régulariser, commande conservée.',
            })
            return
        }
    }
    await supabase.from('orders').delete().eq('id', order.id)
}

/** Écriture comptable refusée par la base : la commande soldée, seule preuve du paiement, est conservée. */
async function ecritureRefusee(supabase: SupabaseClient, order: OrderLike, proposalId: string, message: string): Promise<void> {
    console.error('[classifyProposalPayment]', message)
    await logWebhookFailure(supabase, {
        provider: String(order?.payment_method || 'inconnu'), eventType: 'proposition_non_comptabilisee',
        reference: String(order?.transaction_id || ''), payload: { order_id: order?.id ?? null, proposal_id: proposalId },
        error: `Proposition payée, écriture comptable non créée : à saisir à la main. ${message}`,
    })
}

export async function classifyProposalPayment(
    supabase: SupabaseClient,
    proposalId: string,
    order?: OrderLike,
): Promise<void> {
    if (!proposalId) return
    try {
        const { data: proposal } = await supabase
            .from('ai_client_proposals').select('*').eq('id', proposalId).single()
        if (!proposal) return

        const category = extractCategory(proposal.notes)
        const shortId = proposalId.slice(0, 12)

        // ── BOUTIQUE : la commande est l'enregistrement comptable, rien d'autre ──
        if (category === 'boutique') return

        // ── PAIEMENTS : encaissement direct (paiements_manuels) ──
        if (category === 'paiements') {
            const lireEncaissement = () => supabase
                .from('paiements_manuels').select('id, reference').ilike('notes', `%[PROP:${shortId}]%`).maybeSingle()
            let { data: encaissement } = await lireEncaissement()
            if (!encaissement) {
                const montant = Math.round(Number(order?.amount) || Number(proposal.total_amount) || 0)
                const ins = await insertOnce(supabase, 'paiements_manuels', {
                    document_id: null,
                    type: 'virement',
                    montant,
                    date_paiement: new Date().toISOString().slice(0, 10),
                    // La transaction, comme les encaissements en ligne des documents : elle ne peut plus resservir.
                    reference: order?.transaction_id || REFERENCE_SANS_TX,
                    notes: `[EXTERNE] ${proposal.destination || 'Paiement'} : ${proposal.client_name || ''} [PROP:${shortId}]`,
                }, refProposition(proposalId), { column: 'notes', pattern: `%[PROP:${shortId}]%` })
                if (ins.status === 'error') { await ecritureRefusee(supabase, order, proposalId, ins.message); return }
                encaissement = (await lireEncaissement()).data
                // Reçu de paiement au client (encaissement sans facture)
                if (ins.status === 'created' && proposal.client_email) {
                    try {
                        await sendSimplePaymentReceipt(
                            proposal.client_email,
                            proposal.client_name || 'Client',
                            proposal.destination || 'Paiement',
                            montant,
                            (proposal.currency || 'XOF').toUpperCase(),
                        )
                    } catch (mailErr) {
                        console.error('[classifyProposalPayment] reçu paiement échoué:', mailErr instanceof Error ? mailErr.message : mailErr)
                    }
                }
            }
            if (encaissement) await retirerCommande(supabase, order, proposalId, {
                table: 'paiements_manuels', colonne: 'reference', id: String(encaissement.id), tx: encaissement.reference || null,
            })
            return
        }

        // ── FACTURES (défaut) : une seule facture ERP ──
        const lireFacture = () => supabase
            .from('documents_financiers').select('id, payment_transaction_id').ilike('notes', `%Proposal: ${shortId}%`).maybeSingle()
        let { data: facture } = await lireFacture()
        if (!facture) {
            const { data: proposalItems } = await supabase
                .from('ai_proposal_items').select('*').eq('proposal_id', proposalId).order('order_index', { ascending: true })

            const currency = (proposal.currency || 'XOF').toUpperCase()

            // TVA EN SUS : selling_price est le prix HORS TAXE saisi par
            // l'agent. La TVA s'AJOUTE dessus (100 HT -> 118 TTC). C'est ce
            // que le client a payé (le checkout charge HT × 1,18) et ce que
            // le devis lui a présenté. La facture enregistre donc HT + TVA.
            type Prestation = { id?: string; type?: string; title?: string; location?: string; selling_price?: number; original_price?: number }
            const prestations = (proposalItems || []) as Prestation[]
            /* Proposition réglée « à la carte » : la commande porte les prestations
               choisies, au prix payé (/api/checkout). Facturer toute la proposition
               gonflait la recette, et la commande, seule trace du montant réel, est
               supprimée ensuite. */
            const choix = ((Array.isArray(order?.cart_items) ? order.cart_items : []) as { proposal_item_id?: string; title?: string; price?: number }[])
                .filter(l => l?.proposal_item_id)
            const facturables: Prestation[] = choix.length > 0
                ? choix.map(l => ({ ...prestations.find(it => it.id === l.proposal_item_id), title: l.title, selling_price: Number(l.price) || 0 }))
                : prestations.filter(it => it.type !== 'hero' && it.type !== 'pricing' && (it.selling_price || 0) > 0)

            const invoiceItems = facturables
                .map(it => ({
                    description: `${it.title || 'Prestation'}${it.location ? ` : ${it.location}` : ''}`,
                    quantity: 1,
                    unit_price: it.selling_price || 0,   // HT (prix saisi)
                    unit_cost: it.original_price || 0,
                    tva: TVA_RATE,
                }))
            if (invoiceItems.length === 0) {
                invoiceItems.push({
                    description: `${proposal.destination || 'Prestation'}`,
                    quantity: 1,
                    unit_price: Number(proposal.total_amount) || 0,
                    unit_cost: 0,
                    tva: TVA_RATE,
                })
            }

            // Base HT = somme des prestations (ou total_amount). La TVA s'ajoute :
            // fromHt garantit sous_total(HT) + total_tva = total(TTC) au centime.
            const htBase = facturables.reduce((s, it) => s + (it.selling_price || 0), 0)
                || Number(proposal.total_amount) || 0
            const { ht: sousTotal, tva: totalTva, ttc: totalTTC } = fromHt(htBase, currency)

            let exchangeRate = 1
            if (currency !== 'XOF') {
                const { data: cur } = await supabase.from('currencies').select('exchange_rate_to_base').eq('code', currency).single()
                if (cur) exchangeRate = Number(cur.exchange_rate_to_base)
            }
            const numero = await nextDocumentNumber(supabase, 'facture')
            const createdFacture = await insertOnce(supabase, 'documents_financiers', {
                type: 'facture',
                numero,
                client_nom: proposal.client_name || 'Client',
                client_prenom: '',
                client_email: proposal.client_email || '',
                client_phone: proposal.client_phone || '',
                client_adresse: '',
                currency,
                exchange_rate_applied: exchangeRate,
                items: invoiceItems,
                sous_total: sousTotal,
                total_tva: totalTva,
                remise: 0,
                total: totalTTC,
                status: 'paye',
                paid_at: new Date().toISOString(),
                client_id: order?.client_id || null,
                payment_transaction_id: order?.transaction_id || null,
                payment_provider: order?.payment_method || null,
                payment_method: order?.payment_method || null,
                notes: `Facture auto-générée : Lien de paiement / Proposition\nProposal: ${shortId.toUpperCase()}\nClient: ${proposal.client_name || 'N/A'}`,
                conditions: 'Document généré automatiquement après paiement.',
                validite: 'Acquittée',
            }, refProposition(proposalId), { column: 'notes', pattern: `%Proposal: ${shortId}%` })
            if (createdFacture.status === 'error') { await ecritureRefusee(supabase, order, proposalId, createdFacture.message); return }
            facture = (await lireFacture()).data

            // ── EMAIL : reçu RGB officiel + PDF de la facture au client, alerte
            //    équipe. Envoyé UNE seule fois (dans le bloc de création) : évite
            //    que le client ne reçoive que le reçu Kkiapay sans facture RGB.
            if (createdFacture.status === 'created' && createdFacture.id && proposal.client_email) {
                try {
                    await sendDocumentPaymentEmails(createdFacture.id, 'Lien de paiement', `PROP-${shortId.toUpperCase()}`)
                } catch (mailErr) {
                    console.error('[classifyProposalPayment] email facture échoué:', mailErr instanceof Error ? mailErr.message : mailErr)
                }
            }
        }
        // La commande boutique est redondante (la facture est l'enregistrement) → supprimée
        if (facture) await retirerCommande(supabase, order, proposalId, {
            table: 'documents_financiers', colonne: 'payment_transaction_id', id: String(facture.id), tx: facture.payment_transaction_id || null,
        })
    } catch (e) {
        console.error('[classifyProposalPayment]', e instanceof Error ? e.message : e)
    }
}
